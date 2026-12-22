"use strict";

/**
 * electron/lib/shihai-maintenance.cjs 的功能测试。
 *
 * 所有用例都在系统临时目录里创建独立的「识海」目录，不碰真实记忆数据。
 * 覆盖正常清理、重复/包含去重、置顶与重要事实保护、空值/损坏文件、
 * 周清/月清调度、归档与手动清空。
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const shihai = require("../electron/lib/shihai-maintenance.cjs");

const NOW = Date.parse("2026-12-22T12:00:00");
const DAY = 24 * 60 * 60 * 1000;

function makeDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shihai-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function writeJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2), "utf8");
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function stamp(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function approx(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `expected ${expected}, got ${actual}`);
}

test("scoreFact：无效输入为 0，置信度/关键词/新鲜度/置顶按规则加权", () => {
  assert.equal(shihai.scoreFact(null, NOW), 0);
  assert.equal(shihai.scoreFact("x", NOW), 0);
  assert.equal(shihai.scoreFact({}, NOW), 0);
  assert.equal(shihai.scoreFact({ content: "" }, NOW), 0);

  approx(shihai.scoreFact({ content: "普通记录", created: stamp(NOW - 1 * DAY) }, NOW), 0.68);
  approx(shihai.scoreFact({ content: "普通记录", created: stamp(NOW - 45 * DAY) }, NOW), 0.42);
  approx(shihai.scoreFact({ content: "普通记录", created: stamp(NOW - 100 * DAY) }, NOW), 0.28);
  approx(shihai.scoreFact({ content: "记住 我的生日", created: stamp(NOW - 1 * DAY) }, NOW), 0.98);
  assert.equal(shihai.scoreFact({ content: "记住 生日", confidence: 0.9, pinned: true, created: stamp(NOW) }, NOW), 1.5);
});

test("runWeekly：去重、清掉低分旧事实，保留置顶与重要事实，并归档被删内容", (t) => {
  const dir = makeDir(t);
  writeJson(path.join(dir, "facts.json"), [
    { content: "我喜欢猫。", confidence: 0.5, created: stamp(NOW - 2 * DAY) },
    { content: "我喜欢猫", confidence: 0.9, pinned: true, created: stamp(NOW - 2 * DAY) },
    { content: "今天天气一般", confidence: 0.1, created: stamp(NOW - 51 * DAY) },
    { content: "记住 妈妈的生日是5月2日", confidence: 0.6, created: stamp(NOW - 82 * DAY) },
  ]);
  writeJson(path.join(dir, "open_loops.json"), []);

  const report = shihai.runWeekly(dir, NOW);
  assert.equal(report.kind, "weekly");
  assert.deepEqual(report.before, { facts: 4, loops: 0 });
  assert.deepEqual(report.after, { facts: 2, loops: 0 });
  assert.equal(report.removedFacts, 2);
  assert.equal(report.removedLoops, 0);

  const facts = readJson(path.join(dir, "facts.json"));
  assert.equal(facts.length, 2);
  assert.ok(facts.some((f) => f.content === "我喜欢猫" && f.pinned === true));
  assert.ok(facts.some((f) => f.content.includes("妈妈的生日")));

  assert.ok(report.archive.startsWith("pruned-") && report.archive.endsWith("-weekly.json"));
  const archived = readJson(path.join(dir, "backups", report.archive));
  assert.equal(archived.kind, "weekly");
  assert.equal(archived.facts.length, 2);
  assert.ok(archived.facts.some((f) => f.content === "今天天气一般"));

  const state = readJson(path.join(dir, ".maintenance.json"));
  assert.equal(state.lastWeekly, NOW);
  assert.deepEqual(state.lastReport.after, { facts: 2, loops: 0 });
});

test("runWeekly：短句被更长的包含句合并，保留信息量更大的那条", (t) => {
  const dir = makeDir(t);
  writeJson(path.join(dir, "facts.json"), [
    { content: "我喜欢吃草莓", confidence: 0.6, created: stamp(NOW - 2 * DAY) },
    { content: "其实我喜欢吃草莓蛋糕", confidence: 0.6, created: stamp(NOW - 2 * DAY) },
  ]);
  const report = shihai.runWeekly(dir, NOW);
  assert.equal(report.before.facts, 2);
  assert.equal(report.after.facts, 1);
  assert.equal(report.removedFacts, 1);
  const facts = readJson(path.join(dir, "facts.json"));
  assert.equal(facts[0].content, "其实我喜欢吃草莓蛋糕");
});

test("runWeekly：已完成超过 30 天的事项被清理，未完成与新完成事项保留", (t) => {
  const dir = makeDir(t);
  writeJson(path.join(dir, "open_loops.json"), [
    { content: "很久前完成的事", status: "done", created: stamp(NOW - 82 * DAY) },
    { content: "刚完成的事", status: "done", created: stamp(NOW - 7 * DAY) },
    { content: "还挂着的事", status: "open", created: stamp(NOW - 300 * DAY) },
  ]);
  const report = shihai.runWeekly(dir, NOW);
  assert.equal(report.before.loops, 3);
  assert.equal(report.after.loops, 2);
  assert.equal(report.removedLoops, 1);
  const loops = readJson(path.join(dir, "open_loops.json"));
  assert.deepEqual(loops.map((l) => l.content).sort(), ["刚完成的事", "还挂着的事"].sort());
});

test("runWeekly：空目录或缺文件不抛错，生成空数组；损坏的 JSON 回退为空", (t) => {
  const dir = makeDir(t);
  const emptyReport = shihai.runWeekly(dir, NOW);
  assert.deepEqual(emptyReport.before, { facts: 0, loops: 0 });
  assert.deepEqual(emptyReport.after, { facts: 0, loops: 0 });
  assert.equal(emptyReport.removedFacts, 0);
  assert.equal(emptyReport.archive, "");
  assert.deepEqual(readJson(path.join(dir, "facts.json")), []);
  assert.deepEqual(readJson(path.join(dir, "open_loops.json")), []);

  fs.writeFileSync(path.join(dir, "facts.json"), "not-json{{{", "utf8");
  fs.writeFileSync(path.join(dir, "open_loops.json"), "{broken", "utf8");
  const corruptReport = shihai.runWeekly(dir, NOW);
  assert.deepEqual(corruptReport.before, { facts: 0, loops: 0 });
  assert.deepEqual(readJson(path.join(dir, "facts.json")), []);
});

test("runMonthly：按月清理、裁剪时间线到 120 行，并同时刷新 lastWeekly", (t) => {
  const dir = makeDir(t);
  const timeline = Array.from({ length: 130 }, (_, i) => `line-${i}`).join("\n");
  fs.writeFileSync(path.join(dir, "timeline.md"), timeline, "utf8");
  writeJson(path.join(dir, "facts.json"), [
    { content: "普通旧事", confidence: 0.2, created: stamp(NOW - 20 * DAY) },
    { content: "记住 重要旧事", confidence: 0.7, created: stamp(NOW - 200 * DAY) },
  ]);
  writeJson(path.join(dir, "open_loops.json"), []);

  const report = shihai.runMonthly(dir, NOW);
  assert.equal(report.kind, "monthly");
  assert.equal(report.after.facts, 1);
  assert.equal(report.removedFacts, 1);

  const lines = fs.readFileSync(path.join(dir, "timeline.md"), "utf8").split("\n");
  assert.equal(lines.length, 120);
  assert.equal(lines[0], "line-10");
  assert.equal(lines[119], "line-129");

  const state = readJson(path.join(dir, ".maintenance.json"));
  assert.equal(state.lastMonthly, NOW);
  assert.equal(state.lastWeekly, NOW);
});

test("maybeRun：首次运行只记录时间不清数据；之后按 7 天/30 天到期触发", (t) => {
  const dir = makeDir(t);
  const oldLowFact = { content: "普通旧事", confidence: 0.1, created: stamp(NOW - 100 * DAY) };
  writeJson(path.join(dir, "facts.json"), [oldLowFact]);

  const seeded = shihai.maybeRun(dir, NOW);
  assert.equal(seeded.seeded, true);
  assert.equal(seeded.ran, null);
  assert.equal(readJson(path.join(dir, "facts.json")).length, 1, "首次运行不应立即清数据");
  assert.ok(fs.existsSync(path.join(dir, "rules.md")));
  const state0 = readJson(path.join(dir, ".maintenance.json"));
  assert.equal(state0.lastWeekly, NOW);
  assert.equal(state0.lastMonthly, NOW);

  const notDue = shihai.maybeRun(dir, NOW + 1 * DAY);
  assert.equal(notDue.ran, null);

  const weekly = shihai.maybeRun(dir, NOW + 8 * DAY);
  assert.equal(weekly.ran, "weekly");
  assert.equal(weekly.report.removedFacts, 1);
  assert.equal(readJson(path.join(dir, "facts.json")).length, 0);

  const monthly = shihai.maybeRun(dir, NOW + 38 * DAY);
  assert.equal(monthly.ran, "monthly");
  assert.equal(monthly.report.kind, "monthly");
});

test("clearAll：先归档再清空，归档数量超过 12 份时只保留最近 12 份", (t) => {
  const dir = makeDir(t);
  const backupDir = path.join(dir, "backups");
  fs.mkdirSync(backupDir, { recursive: true });
  for (let i = 0; i < 14; i += 1) {
    fs.writeFileSync(path.join(backupDir, `pruned-20260101-0000${String(i).padStart(2, "0")}-manual.json`), "{}", "utf8");
  }
  writeJson(path.join(dir, "facts.json"), [{ content: "一条事实" }]);
  writeJson(path.join(dir, "open_loops.json"), [{ content: "一件事", status: "open" }]);

  const result = shihai.clearAll(dir, NOW);
  assert.equal(result.ok, true);
  assert.match(result.archive, /^pruned-.*-manual\.json$/);

  assert.deepEqual(readJson(path.join(dir, "facts.json")), []);
  assert.deepEqual(readJson(path.join(dir, "open_loops.json")), []);
  const backups = fs.readdirSync(backupDir).filter((n) => n.startsWith("pruned-"));
  assert.equal(backups.length, 12);
  assert.ok(backups.includes(result.archive), "最新一份归档必须保留");
  const archived = readJson(path.join(backupDir, result.archive));
  assert.equal(archived.kind, "manual-clear");
  assert.equal(archived.facts.length, 1);
  assert.equal(archived.loops.length, 1);
});

test("stats：统计事实条数、未完成事项和保留上限", (t) => {
  const dir = makeDir(t);
  writeJson(path.join(dir, "facts.json"), [{ content: "a" }, { content: "b" }]);
  writeJson(path.join(dir, "open_loops.json"), [
    { content: "x", status: "open" },
    { content: "y", status: "done" },
  ]);
  const info = shihai.stats(dir, NOW);
  assert.equal(info.facts, 2);
  assert.equal(info.loops, 1);
  assert.equal(info.factsKeep, 800);
  assert.equal(info.factsKeepDeep, 550);
  assert.equal(info.loopsKeep, 160);
});
