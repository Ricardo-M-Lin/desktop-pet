"use strict";

/**
 * 识海记忆搜索（方案 A：规范化 + 多关键词 AND）。
 *
 * - 忽略大小写、空白与常见中英文标点；
 * - 用空格分隔多个关键词，所有关键词都出现在同一条记忆里才算命中（AND）；
 * - 不做模糊匹配：宁可少命中，也不把不相关的记忆搜出来。
 *
 * 浏览器里作为普通 <script> 加载后挂到 window.EriMemorySearch；
 * Node 测试里可 require("../src/chat/memory-search.js")。
 */
(function initMemorySearch() {
  const PUNCTUATION = /[\s\u3000，。！？、,.!?~～…·:：;；"'“”‘’()（）\[\]【】《》〈〉「」『』]/g;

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

  function matches(text, query) {
    const needles = splitQuery(query);
    if (!needles.length) return true;
    const haystack = normalizeText(text);
    return needles.every((needle) => haystack.includes(needle));
  }

  function filter(items, query, pick) {
    const get = typeof pick === "function" ? pick : (item) => (item && typeof item === "object" ? item.content : item);
    const list = Array.isArray(items) ? items : [];
    return list.filter((item) => matches(get(item), query));
  }

  const api = { normalizeText, splitQuery, matches, filter };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.EriMemorySearch = api;
})();
