"use strict";

/**
 * A3 两方案对比的统一样例与基准脚本。
 *
 * 用法（在仓库根目录，两条实验分支上都可运行）：
 *   node scripts/bench-memory-search.cjs
 *
 * 只依赖 src/chat/memory-search.js 暴露的 matches(text, query)，
 * 因此 Plan A / Plan B 用同一份语料、同一组查询、同一台机器比较。
 */

const fs = require("node:fs");
const path = require("node:path");
const search = require("../src/chat/memory-search.js");

const CORPUS = [
  "我的名字叫林俊鑫，大家也可以叫我小林。",
  "我的生日是2007年3月12日。",
  "妈妈的生日是5月2日，我一定不能忘记。",
  "我喜欢吃草莓，尤其是冬天的时候。",
  "我不喜欢吃香菜和苦瓜。",
  "我喜欢猫，家里养了一只橘猫叫团子。",
  "我害怕打雷，也害怕一个人走夜路。",
  "我在学人工智能技术应用专业，今年大一。",
  "我住在深圳，周末经常去图书馆。",
  "我用 DeepSeek 写代码，也在学 Electron。",
  "我答应过要给老师看一份完整的工程证据链。",
  "绘梨衣，声线温柔，是我最喜欢的角色。",
  "我下周要准备《人机协同编程》的课堂演示。",
  "我每天早上七点起床，晚上十二点前睡觉。",
  "我对芒果过敏，吃了会起红疹。",
  "我的学号是20260101，班级是人工智能1班。",
  "我想学做饭，第一道菜想学番茄炒蛋。",
  "我最近在准备英语四级考试。",
  "我喜欢喝无糖乌龙茶，不喜欢太甜的饮料。",
  "我的电脑是 Windows 11，显卡是 RTX 4060。",
  "我养了一只橘猫，它叫团子，已经三岁了。",
  "我讨厌别人不守时，约好了就应该准时。",
  "我周末喜欢去深圳图书馆自习。",
  "我加入了学校的开源社团，负责文档整理。",
  "我最好的朋友叫陈浩，我们从初中就认识。",
  "我小时候在湖南长大，后来搬到深圳。",
  "我喜欢看科幻电影，《星际穿越》看了三遍。",
  "我每天都要喝一杯牛奶。",
  "我打算下学期参加人工智能训练师考试。",
  "我的 GitHub 账号是 Ricardo-M-Lin。",
  "我常用的聊天接口是 OpenAI 兼容的 baseUrl 加 API Key。",
  "我记住了：朋友聚会是周六下午三点，地点在学校门口。",
  "我最近在收集草莓蛋糕的做法。",
  "我喜欢吃草莓，也会做蛋糕。",
  "我下载了 DeepSeek 的模型列表，用来比较价格。",
  "我周三晚上有羽毛球社团活动。",
  "我答应帮室友带一份早餐。",
  "我最近在读《人月神话》。",
  "我把课程仓库命名为 desktop-pet。",
  "我相信把测试写清楚比多写功能更重要。",
];

const CASES = [
  { kind: "关键词", query: "草莓", expected: [3, 32, 33] },
  { kind: "大小写", query: "deepseek", expected: [9, 34] },
  { kind: "多关键词", query: "生日 妈妈", expected: [2] },
  { kind: "多关键词", query: "喜欢 草莓", expected: [3, 33] },
  { kind: "多关键词", query: "图书馆 深圳", expected: [8, 22] },
  { kind: "多关键词", query: "DeepSeek 代码", expected: [9] },
  { kind: "连续词", query: "草莓蛋糕", expected: [32] },
  { kind: "标点", query: "绘梨衣 声线", expected: [11] },
  { kind: "多关键词", query: "猫 团子", expected: [5, 20] },
  { kind: "错别字(容错)", query: "草莓蛋高", expected: [32], typo: true },
  { kind: "否定例", query: "区块链", expected: [] },
  { kind: "否定例", query: "榴莲", expected: [] },
  { kind: "多关键词", query: "芒果 过敏", expected: [14] },
  { kind: "关键词", query: "考试", expected: [17, 28] },
  { kind: "大小写", query: "github", expected: [29] },
  { kind: "多关键词", query: "草莓 蛋糕", expected: [32, 33] },
];

function matchIndexes(query) {
  const result = [];
  CORPUS.forEach((text, index) => {
    if (search.matches(text, query)) result.push(index);
  });
  return result;
}

function setDiff(a, b) {
  const bSet = new Set(b);
  return a.filter((x) => !bSet.has(x));
}

let expectedTotal = 0;
let hitTotal = 0;
let missTotal = 0;
let falsePositiveTotal = 0;
const perCase = [];

for (const item of CASES) {
  const actual = matchIndexes(item.query);
  const hits = actual.filter((x) => item.expected.includes(x));
  const misses = setDiff(item.expected, actual);
  const falsePositives = setDiff(actual, item.expected);
  expectedTotal += item.expected.length;
  hitTotal += hits.length;
  missTotal += misses.length;
  falsePositiveTotal += falsePositives.length;
  perCase.push({
    kind: item.kind,
    query: item.query,
    expected: item.expected,
    actual,
    misses,
    falsePositives,
    typo: Boolean(item.typo),
  });
}

// 性能：整组查询在全部语料上跑若干轮，取平均每轮耗时（含 matches 调用开销）
const PASSES = 3000;
const started = process.hrtime.bigint();
for (let pass = 0; pass < PASSES; pass += 1) {
  for (const item of CASES) {
    for (let i = 0; i < CORPUS.length; i += 1) {
      if (search.matches(CORPUS[i], item.query)) {
        // 与 UI 过滤等价：只关心是否命中
      }
    }
  }
}
const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;

const modulePath = path.join(__dirname, "..", "src", "chat", "memory-search.js");
const source = fs.readFileSync(modulePath, "utf8");
const codeLines = source.split(/\r?\n/).filter((line) => line.trim()).length;

const result = {
  implementation: process.env.BENCH_LABEL || require("../package.json").name,
  cases: CASES.length,
  corpus: CORPUS.length,
  expectedTotal,
  hitTotal,
  missTotal,
  falsePositiveTotal,
  typoCase: {
    query: perCase.find((x) => x.typo)?.query,
    matched: perCase.find((x) => x.typo)?.actual.includes(32) || false,
  },
  averageMsPerPass: Number((elapsedMs / PASSES).toFixed(3)),
  codeLinesNonEmpty: codeLines,
  perCase,
};

console.log(JSON.stringify(result, null, 2));
