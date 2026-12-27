"use strict";

/**
 * electron/lib/tts.cjs 中纯函数的离线测试。
 * 不启动任何语音进程、不访问网络。
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const tts = require("../electron/lib/tts.cjs");

test("normalizeVoice：合法音色保留，未知/空值回退到默认本机音色", () => {
  assert.equal(tts.normalizeVoice("zh-CN-XiaoxiaoNeural"), "zh-CN-XiaoxiaoNeural");
  assert.equal(tts.normalizeVoice("zh-CN-YunxiNeural"), "zh-CN-YunxiNeural");
  assert.equal(tts.normalizeVoice("local"), "local");
  assert.equal(tts.normalizeVoice("not-a-voice"), tts.DEFAULT_VOICE);
  assert.equal(tts.normalizeVoice(""), tts.DEFAULT_VOICE);
  assert.equal(tts.normalizeVoice(null), tts.DEFAULT_VOICE);
  assert.equal(tts.DEFAULT_VOICE, "local");
});

test("normalizeRate：夹紧到 -50~50 并四舍五入，非法值回退 0", () => {
  assert.equal(tts.normalizeRate(100), 50);
  assert.equal(tts.normalizeRate(-100), -50);
  assert.equal(tts.normalizeRate(12.6), 13);
  assert.equal(tts.normalizeRate(-12.6), -13);
  assert.equal(tts.normalizeRate("20"), 20);
  assert.equal(tts.normalizeRate("abc"), 0);
  assert.equal(tts.normalizeRate(undefined), 0);
  assert.equal(tts.normalizeRate(Infinity), 0);
});

test("prepare：去掉 Markdown 标记、图片与代码块，保留可朗读文字", () => {
  const source = "# 标题\n- 第一项 **加粗**\n`code` ![img](x.png) [链接](http://a)\n```js\nlet a = 1;\n```\n结束";
  const cleaned = tts.prepare(source);
  assert.equal(cleaned, "标题 第一项 加粗 code 链接 。 结束");
});

test("prepare：空值、纯空白与纯代码块不抛错", () => {
  assert.equal(tts.prepare(""), "");
  assert.equal(tts.prepare("   \n\t "), "");
  assert.equal(tts.prepare(null), "");
  assert.equal(tts.prepare("```\nonly code\n```"), "。");
});

test("localPaths：空路径返回 null，否则给出仓库与虚拟环境路径", () => {
  assert.equal(tts.localPaths(""), null);
  assert.equal(tts.localPaths(null), null);
  const result = tts.localPaths("D:/voice");
  assert.deepEqual(result, {
    root: "D:/voice",
    repo: path.join("D:/voice", "GPT-SoVITS"),
    python: path.join("D:/voice", ".venv", "Scripts", "python.exe"),
  });
});
