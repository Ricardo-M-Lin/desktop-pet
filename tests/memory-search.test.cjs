"use strict";

/**
 * 识海搜索（方案 A）单元测试：规范化、多关键词 AND、过滤与页面接线。
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const search = require("../src/chat/memory-search.js");

test("normalizeText：忽略大小写、空白与常见中英文标点", () => {
  assert.equal(search.normalizeText("  Hello，世界！ "), "hello世界");
  assert.equal(search.normalizeText("《人机协同编程》"), "人机协同编程");
  assert.equal(search.normalizeText("DeepSeek\t写代码\n"), "deepseek写代码");
  assert.equal(search.normalizeText(null), "");
});

test("splitQuery：按空白拆分并规范化；空值/纯空白/纯标点返回空数组", () => {
  assert.deepEqual(search.splitQuery("  草莓   蛋糕 "), ["草莓", "蛋糕"]);
  assert.deepEqual(search.splitQuery("DeepSeek， 代码"), ["deepseek", "代码"]);
  assert.deepEqual(search.splitQuery(""), []);
  assert.deepEqual(search.splitQuery("   "), []);
  assert.deepEqual(search.splitQuery("，。！？"), []);
  assert.deepEqual(search.splitQuery(null), []);
});

test("matches：空查询命中所有记忆；单关键词忽略大小写与标点", () => {
  assert.equal(search.matches("我喜欢吃草莓。", ""), true);
  assert.equal(search.matches("我用 DeepSeek 写代码。", "deepseek"), true);
  assert.equal(search.matches("我用 DeepSeek 写代码。", "DEEPSEEK"), true);
  assert.equal(search.matches("绘梨衣，声线温柔。", "绘梨衣声线"), true);
  assert.equal(search.matches("我不喜欢吃香菜。", "草莓"), false);
});

test("matches：多个关键词需要全部命中（AND），与顺序无关", () => {
  const text = "妈妈的生日是5月2日。";
  assert.equal(search.matches(text, "生日 妈妈"), true);
  assert.equal(search.matches(text, "妈妈 生日"), true);
  assert.equal(search.matches(text, "生日 爸爸"), false);
  assert.equal(search.matches(text, "生日 5月2日"), true);
});

test("matches：不做模糊匹配，分开出现的词不会被拼成连续关键词命中", () => {
  assert.equal(search.matches("我喜欢吃草莓，也会做蛋糕。", "草莓蛋糕"), false);
  assert.equal(search.matches("我喜欢吃草莓，也会做蛋糕。", "草莓 蛋糕"), true);
  assert.equal(search.matches("我最近在收集草莓蛋糕的做法。", "草莓蛋糕"), true);
  assert.equal(search.matches("我最近在收集草莓蛋糕的做法。", "草莓蛋高"), false);
});

test("filter：同时支持对象数组（默认取 content）与字符串数组，非法输入返回空数组", () => {
  const facts = [
    { content: "我喜欢吃草莓。" },
    { content: "我不喜欢吃香菜。" },
    { content: "我周末去草莓园。" },
  ];
  assert.deepEqual(search.filter(facts, "草莓").map((f) => f.content), ["我喜欢吃草莓。", "我周末去草莓园。"]);
  assert.equal(search.filter(facts, "").length, 3);
  assert.deepEqual(search.filter(["第一行 草莓", "第二行 蛋糕"], "草莓"), ["第一行 草莓"]);
  assert.deepEqual(search.filter(null, "草莓"), []);
  assert.deepEqual(search.filter(undefined, ""), []);
});

test("接线：index.html 在 app.js 之前加载 memory-search.js，app.js 使用统一搜索入口", () => {
  const root = path.join(__dirname, "..");
  const html = fs.readFileSync(path.join(root, "src", "chat", "index.html"), "utf8");
  const app = fs.readFileSync(path.join(root, "src", "chat", "app.js"), "utf8");
  const searchAt = html.indexOf("./memory-search.js");
  const appAt = html.indexOf("./app.js");
  assert.ok(searchAt > 0, "index.html 应加载 memory-search.js");
  assert.ok(appAt > searchAt, "memory-search.js 必须在 app.js 之前加载");
  assert.match(app, /window\.EriMemorySearch/);
  assert.match(app, /MEMORY_SEARCH\.matches/);
});
