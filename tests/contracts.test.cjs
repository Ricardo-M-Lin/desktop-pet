"use strict";

/**
 * 契约一致性测试：防止 docs/CONTRACTS.md、schemas/ 与真实代码漂移。
 * 只读源码文本与 JSON，不需要启动 Electron。
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), "utf8");

test("schemas/ 下 4 个 JSON Schema 都能解析且声明 draft 2020-12", () => {
  const names = ["settings.schema.json", "chat.schema.json", "shihai-fact.schema.json", "shihai-loop.schema.json"];
  for (const name of names) {
    const schema = JSON.parse(read("schemas", name));
    assert.equal(schema.$schema, "https://json-schema.org/draft/2020-12/schema", name);
    assert.ok(schema.title && schema.type, `${name} 应有 title 与 type`);
  }
});

test("settings.schema.json 的字段与 chat-backend.cjs 的 DEFAULT_SETTINGS 完全一致", () => {
  const backend = read("electron", "chat-backend.cjs");
  const start = backend.indexOf("const DEFAULT_SETTINGS = {");
  const end = backend.indexOf("};", start);
  assert.ok(start > 0 && end > start, "应能从源码找到 DEFAULT_SETTINGS");
  const codeKeys = [...backend.slice(start, end).matchAll(/^\s{2}([A-Za-z0-9_]+):/gm)].map((m) => m[1]);
  const schema = JSON.parse(read("schemas", "settings.schema.json"));
  const schemaKeys = Object.keys(schema.properties);
  assert.ok(codeKeys.length >= 20, `解析到的 DEFAULT_SETTINGS 字段过少：${codeKeys.length}`);
  assert.deepEqual([...schemaKeys].sort(), [...codeKeys].sort());
  assert.deepEqual([...schema.required].sort(), [...codeKeys].sort());
});

test("settings.schema.json 的 voiceId 枚举与 tts.cjs 的 VOICES + local 一致", () => {
  const tts = read("electron", "lib", "tts.cjs");
  const start = tts.indexOf("const VOICES = [");
  const end = tts.indexOf("];", start);
  assert.ok(start > 0 && end > start);
  const ids = ["local", ...[...tts.slice(start, end).matchAll(/\bid:\s*"([^"]+)"/g)].map((m) => m[1])];
  const schema = JSON.parse(read("schemas", "settings.schema.json"));
  assert.deepEqual([...schema.properties.voiceId.enum].sort(), [...new Set(ids)].sort());
});

test("chat.schema.json 的错误码枚举覆盖 api.cjs 与 chat-backend.cjs 实际使用的错误码", () => {
  const schema = JSON.parse(read("schemas", "chat.schema.json"));
  const allowed = new Set(schema.$defs.chatErrorEvent.properties.code.enum);
  const api = read("electron", "lib", "api.cjs");
  const apiCodes = [...api.matchAll(/new ApiError\([^,\n]+,\s*"([a-z_]+)"/g)].map((m) => m[1]);
  assert.ok(apiCodes.length >= 6, `应提取到多个 ApiError code，实际 ${apiCodes.length}`);
  for (const code of apiCodes) assert.ok(allowed.has(code), `api.cjs 使用了未登记的 code: ${code}`);

  const backend = read("electron", "chat-backend.cjs");
  const chatStart = backend.slice(backend.indexOf('ipcMain.on("chat:start"'), backend.indexOf('ipcMain.on("chat:abort"'));
  const backendCodes = [...chatStart.matchAll(/code:\s*"([a-z_]+)"/g)].map((m) => m[1]);
  assert.ok(backendCodes.includes("no_key"));
  for (const code of backendCodes) assert.ok(allowed.has(code), `chat:start 使用了未登记的 code: ${code}`);
});

test("所有 preload 暴露的 IPC 通道都在 docs/CONTRACTS.md 中有记录", () => {
  const docs = read("docs", "CONTRACTS.md");
  const files = ["preload.cjs", "chat-preload.cjs", "call-preload.cjs", "house-preload.cjs"];
  const channels = new Set();
  for (const file of files) {
    const text = read("electron", file);
    for (const m of text.matchAll(/ipcRenderer\.(?:invoke|send|on)\(\s*["']([^"']+)["']/g)) channels.add(m[1]);
    for (const m of text.matchAll(/subscribe\(\s*["']([^"']+)["']/g)) channels.add(m[1]);
  }
  assert.ok(channels.size >= 25, `从 preload 提取到的通道过少：${channels.size}`);
  for (const channel of channels) {
    assert.ok(docs.includes(channel), `docs/CONTRACTS.md 缺少通道：${channel}`);
  }
});

test("识海维护上限常量与 docs/CONTRACTS.md 中的说明一致", () => {
  const shihai = require("../electron/lib/shihai-maintenance.cjs");
  const docs = read("docs", "CONTRACTS.md");
  assert.equal(shihai.CONFIG.factsKeep, 800);
  assert.equal(shihai.CONFIG.factsKeepDeep, 550);
  assert.equal(shihai.CONFIG.loopsKeep, 160);
  for (const text of ["factsKeep=800", "factsKeepDeep=550", "loopsKeep=160"]) {
    assert.ok(docs.includes(text), `docs/CONTRACTS.md 应写明 ${text}`);
  }
});
