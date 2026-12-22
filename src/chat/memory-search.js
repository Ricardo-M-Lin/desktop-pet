"use strict";

/**
 * 识海记忆搜索（方案 B：规范化 + 字符二元组模糊匹配）。
 *
 * - 忽略大小写、空白与常见中英文标点；
 * - 用空格分隔多个关键词，每个关键词都要命中（AND）；
 * - 关键词命中方式：先尝试连续子串；不命中时，用字符二元组重叠率
 *   （查询的 bigram 有多少比例出现在记忆文本中）>= 0.6 视为模糊命中，
 *   并按相关度从高到低返回。
 * - 优点：能容忍少量错别字或词序变化；缺点：可能把分开出现的词误当成一个词。
 *
 * 浏览器里作为普通 <script> 加载后挂到 window.EriMemorySearch；
 * Node 测试里可 require("../src/chat/memory-search.js")。
 */
(function initMemorySearch() {
  const PUNCTUATION = /[\s\u3000，。！？、,.!?~～…·:：;；"'“”‘’()（）\[\]【】《》〈〉「」『』]/g;
  const FUZZY_THRESHOLD = 0.6;

  function normalizeText(value) {
    return String(value == null ? "" : value).replace(PUNCTUATION, "").toLowerCase();
  }

  function splitQuery(query) {
    return String(query == null ? "" : query)
      .trim()
      .split(/\s+/)
      .map(normalizeText)
      .filter(Boolean);
  }

  function bigrams(text) {
    const chars = Array.from(text);
    if (chars.length < 2) return chars.slice();
    const grams = [];
    for (let i = 0; i < chars.length - 1; i += 1) grams.push(chars[i] + chars[i + 1]);
    return grams;
  }

  function overlapCoefficient(haystack, needle) {
    const grams = bigrams(needle);
    if (!grams.length) return 0;
    const pool = new Set(bigrams(haystack));
    let hit = 0;
    for (const gram of grams) if (pool.has(gram)) hit += 1;
    return hit / grams.length;
  }

  function tokenScore(haystack, token) {
    if (haystack.includes(token)) return 1;
    if (token.length < 2) return 0;
    const overlap = overlapCoefficient(haystack, token);
    return overlap >= FUZZY_THRESHOLD ? overlap : 0;
  }

  /** 相关度：0 表示不命中，1 表示所有关键词都连续命中的理想情况 */
  function score(text, query) {
    const needles = splitQuery(query);
    if (!needles.length) return 1;
    const haystack = normalizeText(text);
    let total = 0;
    for (const needle of needles) {
      const part = tokenScore(haystack, needle);
      if (part <= 0) return 0;
      total += part;
    }
    return total / needles.length;
  }

  function matches(text, query) {
    return score(text, query) > 0;
  }

  function filter(items, query, pick) {
    const get = typeof pick === "function" ? pick : (item) => (item && typeof item === "object" ? item.content : item);
    const list = Array.isArray(items) ? items : [];
    if (!splitQuery(query).length) return list.slice();
    return list
      .map((item, index) => ({ item, index, relevance: score(get(item), query) }))
      .filter((entry) => entry.relevance > 0)
      .sort((a, b) => b.relevance - a.relevance || a.index - b.index)
      .map((entry) => entry.item);
  }

  const api = { normalizeText, splitQuery, bigrams, score, matches, filter };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.EriMemorySearch = api;
})();
