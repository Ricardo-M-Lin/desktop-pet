"use strict";

/**
 * 识海维护：自动整理长期记忆。
 *
 * 规则（同时会写进 识海/rules.md 让使用者看得到）：
 *   - 每周一次「小清」：去重、清掉过期又不重要的事实、把事实总量收进上限
 *   - 每月一次「大清」：在周清基础上再压一次总量，裁剪时间线，清掉过期的已完成事项
 *   - 重要程度按「置信度 + 关键词 + 新鲜度 + 是否置顶」算分，低于阈值才清
 *   - 被清掉的内容不会直接丢：先归档到 识海/backups/ 下
 *   - 使用者可以在记忆面板里手动清理，或点「立即整理」马上跑一次
 *
 * 只依赖 node:fs，不改动聊天逻辑本身。
 */

const fs = require("node:fs");
const path = require("node:path");

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const MONTH_MS = 30 * 24 * 60 * 60 * 1000;

// 保留规模：比早期版本放大，避免动不动就把记得的事清掉
const CONFIG = {
  factsKeep: 800, // facts.json 保留上限（原来 300）
  factsKeepDeep: 550, // 大清后的上限
  loopsKeep: 160, // 未完成事项上限（原来 100）
  weeklyMinAgeDays: 14, // 小清只动「超过两周且分数低」的
  weeklyScoreCut: 0.28,
  monthlyMinAgeDays: 7,
  monthlyScoreCut: 0.38,
  timelineKeepLines: 120,
  archiveKeep: 12, // backups 目录里最多留 12 份归档
};

const STATE_FILE = ".maintenance.json";

const IMPORTANT_HINT = /(记住|重要|别忘|一定要|生日|名字|叫|住|约定|答应|承诺|家人|喜欢|讨厌|害怕|习惯|过敏|工作|在做|目标|计划)/;

const RULES_VERSION = 3;

function rulesText() {
  return [
    "# 识海规则（自动整理）",
    "",
    "这份文件由程序自动维护，说明「记忆会怎么被整理」。",
    "",
    "## 什么时候整理",
    "- **每周一次小清**：合并重复、清掉「两周以上且不重要」的旧事实、把事实总量收进上限。",
    "- **每月一次大清**：在小清之后再压一次总量，裁剪时间线、清掉过期的已完成事项。",
    "- 桌宠启动时和打开对话窗时会检查一次，到点就自动跑；也可以随时手动点「立即整理」。",
    "",
    "## 什么会被保留",
    "每条记忆按下面几项算一个重要性分数：",
    "- 置信度（记录当时的可信程度）",
    "- 关键词：出现「记住 / 重要 / 生日 / 名字 / 约定 / 家人 / 喜欢 / 讨厌 / 计划」这类词会加权",
    "- 新鲜度：越久远分数越低",
    "- 置顶（手动标记为重要的永远保留）",
    "",
    "分数低于阈值的才会被清掉；**重要的事即使很旧也会留着**。",
    "",
    "## 清理不会真的丢",
    `被清掉的内容会先归档到 \`backups/\` 目录（最多保留 ${CONFIG.archiveKeep} 份），需要的话可以翻回去。`,
    "",
    "## 保留规模",
    `- 事实最多保存 ${CONFIG.factsKeep} 条（大清后 ${CONFIG.factsKeepDeep} 条）`,
    `- 未完成事项最多 ${CONFIG.loopsKeep} 条`,
    `- 时间线最多 ${CONFIG.timelineKeepLines} 行`,
    "",
    "## 你可以自己动手",
    "- 在记忆面板里逐条删除",
    "- 点「立即整理」马上跑一次小清；长按/再点一次是维护选项",
    "- 点「清空记忆」把事实和未完成事项一起清掉（同样会先归档）",
    "",
    "## 不会被记录的内容",
    "密码、身份证、银行卡、手机号、验证码这类敏感信息一律不写入识海。",
    "",
  ].join("\n");
}

function nowStamp(now = Date.now()) {
  const d = new Date(now);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function readText(file) {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return "";
  }
}

function readJson(file, fallback) {
  try {
    const raw = fs.readFileSync(file, "utf8").trim();
    if (!raw) return fallback;
    const data = JSON.parse(raw);
    return data;
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  try {
    fs.writeFileSync(file, JSON.stringify(data, null, 2), "utf8");
    return true;
  } catch {
    return false;
  }
}

function parseStamp(value) {
  if (!value) return 0;
  const t = Date.parse(String(value).replace(" ", "T"));
  return Number.isFinite(t) ? t : 0;
}

/** 重要性打分：0~1 之间，越高越值得留 */
function scoreFact(fact, now = Date.now()) {
  if (!fact || typeof fact !== "object") return 0;
  const content = String(fact.content || "");
  if (!content) return 0;
  let score = Number.isFinite(fact.confidence) ? Number(fact.confidence) : 0.6;
  if (fact.pinned) score += 1;
  if (IMPORTANT_HINT.test(content)) score += 0.3;
  const created = parseStamp(fact.created);
  if (created) {
    const ageDays = (now - created) / 86400000;
    if (ageDays > 90) score -= 0.32;
    else if (ageDays > 30) score -= 0.18;
    else if (ageDays < 3) score += 0.08;
  }
  return Math.max(0, Math.min(1.5, score));
}

function normalize(text) {
  return String(text || "")
    .replace(/[\s，。！？、,.!?~～…·:：;；"'“”‘’()（）\[\]【】]/g, "")
    .toLowerCase();
}

/** 去重：同一件事说两遍只留信息量更大的那条 */
function dedupeFacts(facts, now) {
  const kept = [];
  const removed = [];
  const seen = new Map();
  for (const fact of facts) {
    const key = normalize(fact?.content);
    if (!key) {
      removed.push(fact);
      continue;
    }
    const existing = seen.get(key);
    if (existing) {
      // 完全相同：留分数高的
      if (scoreFact(fact, now) > scoreFact(existing, now)) {
        const idx = kept.indexOf(existing);
        if (idx >= 0) kept[idx] = fact;
        seen.set(key, fact);
        removed.push(existing);
      } else {
        removed.push(fact);
      }
      continue;
    }
    // 包含关系（短句被长句覆盖）
    let merged = false;
    for (const [otherKey, otherFact] of seen) {
      if (otherKey.length >= 4 && (key.includes(otherKey) || otherKey.includes(key))) {
        if (key.length > otherKey.length) {
          const idx = kept.indexOf(otherFact);
          if (idx >= 0) kept[idx] = fact;
          seen.delete(otherKey);
          seen.set(key, fact);
          removed.push(otherFact);
        } else {
          removed.push(fact);
        }
        merged = true;
        break;
      }
    }
    if (merged) continue;
    seen.set(key, fact);
    kept.push(fact);
  }
  return { kept, removed };
}

/** 按分数+年龄淘汰，再压总量 */
function pruneFacts(facts, now, { minAgeDays, scoreCut, keep }) {
  const removed = [];
  const alive = [];
  for (const fact of facts) {
    const score = scoreFact(fact, now);
    const created = parseStamp(fact?.created);
    const ageDays = created ? (now - created) / 86400000 : 999;
    const keepIt = Boolean(fact?.pinned) || fact?.important === true;
    if (!keepIt && ageDays >= minAgeDays && score < scoreCut) {
      removed.push(fact);
      continue;
    }
    if (!keepIt && score < scoreCut * 0.6) {
      removed.push(fact);
      continue;
    }
    alive.push(fact);
  }
  // 超出上限时按分数从低到高淘汰（置顶的永远留下）
  if (alive.length > keep) {
    const ranked = alive
      .map((fact, index) => ({ fact, index, score: scoreFact(fact, now), pinned: Boolean(fact?.pinned) }))
      .sort((a, b) => (a.pinned === b.pinned ? a.score - b.score : a.pinned ? 1 : -1));
    const drop = new Set();
    for (const item of ranked) {
      if (alive.length - drop.size <= keep) break;
      if (item.pinned) continue;
      drop.add(item.index);
    }
    const survivors = [];
    alive.forEach((fact, index) => {
      if (drop.has(index)) removed.push(fact);
      else survivors.push(fact);
    });
    return { kept: survivors, removed };
  }
  return { kept: alive, removed };
}

function pruneLoops(loops, now, keep) {
  const removed = [];
  const alive = [];
  for (const loop of loops) {
    if (!loop || typeof loop !== "object") {
      removed.push(loop);
      continue;
    }
    const done = loop.status && loop.status !== "open";
    const created = parseStamp(loop.created);
    const ageDays = created ? (now - created) / 86400000 : 0;
    if (done && ageDays > 30) {
      removed.push(loop);
      continue;
    }
    alive.push(loop);
  }
  if (alive.length > keep) {
    const extra = alive.slice(0, alive.length - keep);
    extra.forEach((x) => removed.push(x));
    return { kept: alive.slice(-keep), removed };
  }
  return { kept: alive, removed };
}

function trimFile(file, keepLines) {
  const text = readText(file);
  if (!text) return false;
  const lines = text.split(/\r?\n/);
  if (lines.length <= keepLines) return false;
  try {
    fs.writeFileSync(file, lines.slice(-keepLines).join("\n"), "utf8");
    return true;
  } catch {
    return false;
  }
}

function archive(dir, label, payload) {
  try {
    const backupDir = path.join(dir, "backups");
    fs.mkdirSync(backupDir, { recursive: true });
    const file = path.join(backupDir, `pruned-${nowStamp()}-${label}.json`);
    fs.writeFileSync(file, JSON.stringify(payload, null, 2), "utf8");
    // 只留最近 N 份
    const files = fs
      .readdirSync(backupDir)
      .filter((name) => name.startsWith("pruned-") && name.endsWith(".json"))
      .sort();
    while (files.length > CONFIG.archiveKeep) {
      const old = files.shift();
      try {
        fs.unlinkSync(path.join(backupDir, old));
      } catch {}
    }
    return path.basename(file);
  } catch {
    return "";
  }
}

function loadState(dir) {
  const state = readJson(path.join(dir, STATE_FILE), {}) || {};
  return {
    lastWeekly: Number(state.lastWeekly) || 0,
    lastMonthly: Number(state.lastMonthly) || 0,
    lastReport: state.lastReport || null,
    rulesVersion: Number(state.rulesVersion) || 0,
  };
}

function saveState(dir, state) {
  writeJson(path.join(dir, STATE_FILE), state);
}

/** 把规则写进识海，使用者打开文件就能看到 */
function ensureRules(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, "rules.md");
    const state = loadState(dir);
    const current = readText(file);
    const next = rulesText();
    if (current.trim() === next.trim() && state.rulesVersion === RULES_VERSION) return false;
    fs.writeFileSync(file, next, "utf8");
    state.rulesVersion = RULES_VERSION;
    saveState(dir, state);
    return true;
  } catch {
    return false;
  }
}

function runWeekly(dir, now = Date.now()) {
  const factsFile = path.join(dir, "facts.json");
  const loopsFile = path.join(dir, "open_loops.json");
  const facts = readJson(factsFile, []);
  const loops = readJson(loopsFile, []);
  const before = {
    facts: Array.isArray(facts) ? facts.length : 0,
    loops: Array.isArray(loops) ? loops.length : 0,
  };

  const deduped = dedupeFacts(Array.isArray(facts) ? facts : [], now);
  const pruned = pruneFacts(deduped.kept, now, {
    minAgeDays: CONFIG.weeklyMinAgeDays,
    scoreCut: CONFIG.weeklyScoreCut,
    keep: CONFIG.factsKeep,
  });
  const loopsResult = pruneLoops(Array.isArray(loops) ? loops : [], now, CONFIG.loopsKeep);

  writeJson(factsFile, pruned.kept);
  writeJson(loopsFile, loopsResult.kept);

  const removedFacts = [...deduped.removed, ...pruned.removed];
  const removedLoops = loopsResult.removed;
  let archiveName = "";
  if (removedFacts.length || removedLoops.length) {
    archiveName = archive(dir, "weekly", {
      at: new Date(now).toISOString(),
      kind: "weekly",
      facts: removedFacts,
      loops: removedLoops,
    });
  }

  const state = loadState(dir);
  state.lastWeekly = now;
  state.lastReport = {
    kind: "weekly",
    at: now,
    before,
    after: { facts: pruned.kept.length, loops: loopsResult.kept.length },
    removedFacts: removedFacts.length,
    removedLoops: removedLoops.length,
    archive: archiveName,
  };
  saveState(dir, state);
  return state.lastReport;
}

function runMonthly(dir, now = Date.now()) {
  const factsFile = path.join(dir, "facts.json");
  const loopsFile = path.join(dir, "open_loops.json");
  const facts = readJson(factsFile, []);
  const loops = readJson(loopsFile, []);
  const before = {
    facts: Array.isArray(facts) ? facts.length : 0,
    loops: Array.isArray(loops) ? loops.length : 0,
  };

  const deduped = dedupeFacts(Array.isArray(facts) ? facts : [], now);
  const pruned = pruneFacts(deduped.kept, now, {
    minAgeDays: CONFIG.monthlyMinAgeDays,
    scoreCut: CONFIG.monthlyScoreCut,
    keep: CONFIG.factsKeepDeep,
  });
  const loopsResult = pruneLoops(Array.isArray(loops) ? loops : [], now, Math.floor(CONFIG.loopsKeep * 0.75));

  writeJson(factsFile, pruned.kept);
  writeJson(loopsFile, loopsResult.kept);
  trimFile(path.join(dir, "timeline.md"), CONFIG.timelineKeepLines);

  const removedFacts = [...deduped.removed, ...pruned.removed];
  const removedLoops = loopsResult.removed;
  let archiveName = "";
  if (removedFacts.length || removedLoops.length) {
    archiveName = archive(dir, "monthly", {
      at: new Date(now).toISOString(),
      kind: "monthly",
      facts: removedFacts,
      loops: removedLoops,
    });
  }

  const state = loadState(dir);
  state.lastMonthly = now;
  state.lastWeekly = now; // 大清也顺带算一次小清
  state.lastReport = {
    kind: "monthly",
    at: now,
    before,
    after: { facts: pruned.kept.length, loops: loopsResult.kept.length },
    removedFacts: removedFacts.length,
    removedLoops: removedLoops.length,
    archive: archiveName,
  };
  saveState(dir, state);
  return state.lastReport;
}

/** 到点自动跑；返回本次是否真的整理了 */
function maybeRun(dir, now = Date.now()) {
  try {
    ensureRules(dir);
    const state = loadState(dir);
    // 第一次跑（老版本升级上来没有记录）：只记时间，不立刻清，避免一升级就砍掉旧记忆
    if (!state.lastWeekly && !state.lastMonthly) {
      state.lastWeekly = now;
      state.lastMonthly = now;
      saveState(dir, state);
      return { ran: null, report: null, seeded: true };
    }
    const monthlyDue = now - (state.lastMonthly || 0) >= MONTH_MS;
    const weeklyDue = now - (state.lastWeekly || 0) >= WEEK_MS;
    if (monthlyDue) return { ran: "monthly", report: runMonthly(dir, now) };
    if (weeklyDue) return { ran: "weekly", report: runWeekly(dir, now) };
    return { ran: null, report: state.lastReport };
  } catch (error) {
    return { ran: null, report: null, error: String(error && error.message ? error.message : error) };
  }
}

/** 手动清空：先归档再清 */
function clearAll(dir, now = Date.now()) {
  try {
    const factsFile = path.join(dir, "facts.json");
    const loopsFile = path.join(dir, "open_loops.json");
    const facts = readJson(factsFile, []);
    const loops = readJson(loopsFile, []);
    const archiveName = archive(dir, "manual", {
      at: new Date(now).toISOString(),
      kind: "manual-clear",
      facts: Array.isArray(facts) ? facts : [],
      loops: Array.isArray(loops) ? loops : [],
    });
    writeJson(factsFile, []);
    writeJson(loopsFile, []);
    return { ok: true, archive: archiveName };
  } catch {
    return { ok: false, archive: "" };
  }
}

function stats(dir, now = Date.now()) {
  const facts = readJson(path.join(dir, "facts.json"), []);
  const loops = readJson(path.join(dir, "open_loops.json"), []);
  const state = loadState(dir);
  return {
    facts: Array.isArray(facts) ? facts.length : 0,
    loops: Array.isArray(loops) ? loops.filter((x) => x && x.status === "open").length : 0,
    factsKeep: CONFIG.factsKeep,
    factsKeepDeep: CONFIG.factsKeepDeep,
    loopsKeep: CONFIG.loopsKeep,
    lastWeekly: state.lastWeekly || 0,
    lastMonthly: state.lastMonthly || 0,
    lastReport: state.lastReport || null,
    nextWeekly: (state.lastWeekly || 0) + WEEK_MS,
    nextMonthly: (state.lastMonthly || 0) + MONTH_MS,
  };
}

module.exports = {
  CONFIG,
  WEEK_MS,
  MONTH_MS,
  scoreFact,
  rulesText,
  ensureRules,
  runWeekly,
  runMonthly,
  maybeRun,
  clearAll,
  stats,
};
