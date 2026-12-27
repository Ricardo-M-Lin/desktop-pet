"use strict";

/**
 * electron/lib/api.cjs 的离线功能测试。
 *
 * 不联网、不需要 API Key：所有上游响应都由 fetchImpl 注入。
 * 覆盖正常路径、空值/边界输入、上游错误与中断路径。
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const { ApiError, maskKey, normalizeBaseUrl, streamChat, listModels } = require("../electron/lib/api.cjs");

function jsonResponse(status, body) {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

/** 把 SSE 文本切成很小的块，故意让中文的多字节字符跨 chunk，验证解码逻辑 */
function sseResponse(events, chunkSize = 1024) {
  const text = events.map((event) => (typeof event === "string" ? event : `data: ${JSON.stringify(event)}\n\n`)).join("");
  const bytes = new TextEncoder().encode(text);
  const stream = new ReadableStream({
    start(controller) {
      for (let i = 0; i < bytes.length; i += chunkSize) controller.enqueue(bytes.slice(i, i + chunkSize));
      controller.close();
    },
  });
  return new Response(stream, { status: 200, headers: { "content-type": "text/event-stream; charset=utf-8" } });
}

const CHAT_ARGS = {
  baseUrl: "https://example.test/v1/",
  apiKey: "sk-test-key",
  model: "test-model",
  messages: [{ role: "user", content: "你好" }],
};

test("normalizeBaseUrl 去除首尾空白和末尾斜杠", () => {
  assert.equal(normalizeBaseUrl("  https://example.test/v1///  "), "https://example.test/v1");
  assert.equal(normalizeBaseUrl(""), "");
  assert.equal(normalizeBaseUrl(null), "");
});

test("maskKey 对空值、短 key、长 key 的处理", () => {
  assert.equal(maskKey(""), "");
  assert.equal(maskKey(null), "");
  assert.equal(maskKey("1234567890"), "••••••");
  assert.equal(maskKey("12345678901"), "1234••••••••8901");
});

test("streamChat：缺少必要参数时抛出对应错误码", async () => {
  const cases = [
    [{ ...CHAT_ARGS, apiKey: "" }, "no_key"],
    [{ ...CHAT_ARGS, baseUrl: "" }, "no_base_url"],
    [{ ...CHAT_ARGS, model: "" }, "no_model"],
    [{ ...CHAT_ARGS, messages: [] }, "no_messages"],
  ];
  for (const [args, code] of cases) {
    await assert.rejects(() => streamChat(args), (error) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.code, code);
      return true;
    });
  }
});

test("streamChat：上游忽略 stream 直接返回 JSON 时也能解析，并夹紧参数", async () => {
  let captured = null;
  const deltas = [];
  const result = await streamChat({
    ...CHAT_ARGS,
    temperature: 9,
    maxTokens: 1,
    onDelta: (piece) => deltas.push(piece),
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return jsonResponse(200, {
        model: "upstream-model",
        choices: [{ message: { content: "你好呀", reasoning_content: "先想一下" } }],
      });
    },
  });

  assert.equal(captured.url, "https://example.test/v1/chat/completions");
  assert.equal(captured.options.method, "POST");
  assert.equal(captured.options.headers.Authorization, "Bearer sk-test-key");
  const body = JSON.parse(captured.options.body);
  assert.equal(body.model, "test-model");
  assert.equal(body.temperature, 2, "temperature 应被夹紧到 2");
  assert.equal(body.max_tokens, 32, "max_tokens 应被夹紧到 32");
  assert.equal(body.stream, true);
  assert.deepEqual(deltas, ["你好呀"]);
  assert.deepEqual(result, { content: "你好呀", reasoning: "先想一下", model: "upstream-model" });
});

test("streamChat：解析被切碎在不同 chunk 里的 SSE 流（中文跨字节边界）", async () => {
  const deltas = [];
  const result = await streamChat({
    ...CHAT_ARGS,
    onDelta: (piece) => deltas.push(piece),
    fetchImpl: async () =>
      sseResponse(
        [
          { model: "m-1", choices: [{ delta: { reasoning_content: "思考" } }] },
          { model: "m-1", choices: [{ delta: { content: "你" } }] },
          { model: "m-2", choices: [{ delta: { content: "好" } }] },
          "data: [DONE]\n\n",
        ],
        5,
      ),
  });

  assert.deepEqual(deltas, ["你", "好"]);
  assert.equal(result.content, "你好");
  assert.equal(result.reasoning, "思考");
  assert.equal(result.model, "m-2");
});

test("streamChat：模型只返回思考过程时提示 empty 错误", async () => {
  await assert.rejects(
    () =>
      streamChat({
        ...CHAT_ARGS,
        fetchImpl: async () =>
          sseResponse([{ choices: [{ delta: { reasoning_content: "只有思考" } }] }, "data: [DONE]\n\n"]),
      }),
    (error) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.code, "empty");
      assert.match(error.message, /只返回了思考过程/);
      return true;
    },
  );
});

test("streamChat：上游 401 转为可读错误并保留状态码与 detail", async () => {
  await assert.rejects(
    () =>
      streamChat({
        ...CHAT_ARGS,
        fetchImpl: async () => jsonResponse(401, { error: { message: "invalid api key" } }),
      }),
    (error) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.code, "http_error");
      assert.equal(error.status, 401);
      assert.equal(error.detail, "invalid api key");
      assert.match(error.message, /API Key 无效或已过期（401）/);
      return true;
    },
  );
});

test("streamChat：上游 500 返回纯文本时给出服务不可用提示，detail 截断到 500 字", async () => {
  const longText = "x".repeat(800);
  await assert.rejects(
    () => streamChat({ ...CHAT_ARGS, fetchImpl: async () => jsonResponse(500, longText) }),
    (error) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.status, 500);
      assert.equal(error.detail.length, 500);
      assert.match(error.message, /上游服务暂时不可用（500）/);
      return true;
    },
  );
});

test("streamChat：网络失败转为 network 错误", async () => {
  await assert.rejects(
    () =>
      streamChat({
        ...CHAT_ARGS,
        fetchImpl: async () => {
          throw new TypeError("fetch failed");
        },
      }),
    (error) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.code, "network");
      assert.match(error.message, /网络连接失败/);
      return true;
    },
  );
});

test("streamChat：请求超时与主动停止分别返回 timeout 和 aborted", async () => {
  const timeoutController = new AbortController();
  timeoutController.abort(Object.assign(new Error("timeout"), { code: "timeout" }));
  await assert.rejects(
    () =>
      streamChat({
        ...CHAT_ARGS,
        signal: timeoutController.signal,
        fetchImpl: async () => {
          throw Object.assign(new Error("aborted"), { name: "AbortError" });
        },
      }),
    (error) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.code, "timeout");
      assert.match(error.message, /请求超时/);
      return true;
    },
  );

  const stopController = new AbortController();
  stopController.abort();
  await assert.rejects(
    () =>
      streamChat({
        ...CHAT_ARGS,
        signal: stopController.signal,
        fetchImpl: async () => {
          throw Object.assign(new Error("aborted"), { name: "AbortError" });
        },
      }),
    (error) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.code, "aborted");
      return true;
    },
  );
});

test("streamChat：JSON 响应不是合法 JSON 时报 bad_response", async () => {
  await assert.rejects(
    () => streamChat({ ...CHAT_ARGS, fetchImpl: async () => jsonResponse(200, "not-json") }),
    (error) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.code, "bad_response");
      return true;
    },
  );
});

test("listModels：过滤非对话模型、去重并保留顺序", async () => {
  let captured = null;
  const models = await listModels({
    baseUrl: "https://example.test/v1/",
    apiKey: "sk-test-key",
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return jsonResponse(200, {
        data: [
          { id: " deepseek-chat " },
          { id: "text-embedding-3-small" },
          { id: "dall-e-3" },
          { id: "deepseek-chat" },
          { id: "DeepSeek-V4" },
          { id: "" },
          { nope: true },
          "gpt-4o-mini",
          "whisper-1",
          "tts-1",
        ],
      });
    },
  });

  assert.equal(captured.url, "https://example.test/v1/models");
  assert.equal(captured.options.headers.Authorization, "Bearer sk-test-key");
  assert.deepEqual(models, ["deepseek-chat", "DeepSeek-V4", "gpt-4o-mini"]);
});

test("listModels：兼容裸数组响应；缺少参数或响应损坏时报错", async () => {
  const asArray = await listModels({
    baseUrl: "https://example.test/v1",
    apiKey: "k",
    fetchImpl: async () => jsonResponse(200, ["model-a", { id: "model-b" }]),
  });
  assert.deepEqual(asArray, ["model-a", "model-b"]);

  await assert.rejects(
    () => listModels({ baseUrl: "", apiKey: "k", fetchImpl: async () => jsonResponse(200, {}) }),
    (error) => error instanceof ApiError && error.code === "no_base_url",
  );
  await assert.rejects(
    () => listModels({ baseUrl: "https://example.test/v1", apiKey: "", fetchImpl: async () => jsonResponse(200, {}) }),
    (error) => error instanceof ApiError && error.code === "no_key",
  );
  await assert.rejects(
    () => listModels({ baseUrl: "https://example.test/v1", apiKey: "k", fetchImpl: async () => jsonResponse(200, "oops") }),
    (error) => error instanceof ApiError && error.code === "bad_response",
  );
  await assert.rejects(
    () =>
      listModels({
        baseUrl: "https://example.test/v1",
        apiKey: "k",
        fetchImpl: async () => jsonResponse(403, { message: "forbidden" }),
      }),
    (error) => error instanceof ApiError && error.code === "http_error" && error.status === 403,
  );
  await assert.rejects(
    () =>
      listModels({
        baseUrl: "https://example.test/v1",
        apiKey: "k",
        fetchImpl: async () => {
          throw new TypeError("getaddrinfo ENOTFOUND example.test");
        },
      }),
    (error) => error instanceof ApiError && error.code === "network",
  );
});
