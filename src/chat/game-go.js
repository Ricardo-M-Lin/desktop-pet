/* ------------------------------------------------------------------ */
/* 围棋：规则（气、提子、禁入点、打劫、停一手、数子）与启发式 AI          */
/*                                                                     */
/* 棋盘：size × size 一维数组，0 空、1 黑、2 白。黑先。                   */
/* 数子：中国规则（子 + 空），白方贴目 komi（默认 7.5）。                  */
/* ------------------------------------------------------------------ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.GoEngine = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const BLACK = 1;
  const WHITE = 2;
  const EMPTY = 0;

  /* ---------------------------- 棋盘基础缓存 ---------------------------- */

  const INFO_CACHE = {};

  function getBoardInfo(size) {
    if (INFO_CACHE[size]) return INFO_CACHE[size];
    const n = size * size;
    const nbrs = new Array(n);
    const diag = new Array(n);
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const i = r * size + c;
        const a = [];
        if (r > 0) a.push((r - 1) * size + c);
        if (r < size - 1) a.push((r + 1) * size + c);
        if (c > 0) a.push(r * size + c - 1);
        if (c < size - 1) a.push(r * size + c + 1);
        nbrs[i] = a;
        const d = [];
        if (r > 0 && c > 0) d.push((r - 1) * size + c - 1);
        if (r > 0 && c < size - 1) d.push((r - 1) * size + c + 1);
        if (r < size - 1 && c > 0) d.push((r + 1) * size + c - 1);
        if (r < size - 1 && c < size - 1) d.push((r + 1) * size + c + 1);
        diag[i] = d;
      }
    }
    INFO_CACHE[size] = { size: size, n: n, nbrs: nbrs, diag: diag };
    return INFO_CACHE[size];
  }

  function createScratch(size) {
    const info = getBoardInfo(size);
    return {
      size: size,
      n: info.n,
      nbrs: info.nbrs,
      diag: info.diag,
      stoneMark: new Int32Array(info.n),
      libMark: new Int32Array(info.n),
      stamp: 0,
    };
  }

  const SCRATCH_CACHE = {};
  function getScratch(size) {
    if (!SCRATCH_CACHE[size]) SCRATCH_CACHE[size] = createScratch(size);
    return SCRATCH_CACHE[size];
  }

  function analyzeGroup(board, scratch, start) {
    const nbrs = scratch.nbrs;
    const stoneMark = scratch.stoneMark;
    const libMark = scratch.libMark;
    const stamp = ++scratch.stamp;
    const color = board[start];
    const stones = [start];
    const libs = [];
    stoneMark[start] = stamp;
    for (let i = 0; i < stones.length; i++) {
      const p = stones[i];
      const ns = nbrs[p];
      for (let j = 0; j < ns.length; j++) {
        const q = ns[j];
        const v = board[q];
        if (v === EMPTY) {
          if (libMark[q] !== stamp) {
            libMark[q] = stamp;
            libs.push(q);
          }
        } else if (v === color && stoneMark[q] !== stamp) {
          stoneMark[q] = stamp;
          stones.push(q);
        }
      }
    }
    return { stones: stones, libs: libs };
  }

  /**
   * 在 board 上直接尝试落子（会修改 board）。
   * 返回 { captured, capturedSingle, newKo, ownLibs, ownStones, ownLibList }；
   * 非法（占位、打劫、自杀）返回 null，并保证 board 恢复原状。
   */
  function tryPlayFast(board, scratch, idx, player, ko) {
    if (board[idx] !== EMPTY || idx === ko) return null;
    const nbrs = scratch.nbrs;
    const opp = 3 - player;
    const around = nbrs[idx];
    board[idx] = player;
    let captured = 0;
    let capturedSingle = -1;
    let capturedStones = null;

    for (let j = 0; j < around.length; j++) {
      const q = around[j];
      if (board[q] !== opp) continue;
      const group = analyzeGroup(board, scratch, q);
      if (group.libs.length === 0) {
        if (!capturedStones) capturedStones = [];
        for (let k = 0; k < group.stones.length; k++) {
          const s = group.stones[k];
          board[s] = EMPTY;
          capturedStones.push(s);
        }
        captured += group.stones.length;
        if (group.stones.length === 1) capturedSingle = group.stones[0];
      }
    }

    const own = analyzeGroup(board, scratch, idx);
    if (own.libs.length === 0) {
      board[idx] = EMPTY;
      if (capturedStones) {
        for (let k = 0; k < capturedStones.length; k++) board[capturedStones[k]] = opp;
      }
      return null;
    }

    let newKo = -1;
    if (
      captured === 1 &&
      own.stones.length === 1 &&
      own.libs.length === 1 &&
      own.libs[0] === capturedSingle
    ) {
      newKo = capturedSingle;
    }

    return {
      captured: captured,
      capturedSingle: capturedSingle,
      newKo: newKo,
      ownLibs: own.libs.length,
      ownLibList: own.libs,
      ownStones: own.stones.length,
    };
  }

  /* ------------------------------- 对局状态 ------------------------------- */

  function createState(size, komi) {
    size = Number(size) || 9;
    if ([9, 13, 19].indexOf(size) < 0) size = 9;
    return {
      size: size,
      komi: typeof komi === "number" ? komi : 7.5,
      board: new Uint8Array(size * size),
      toMove: BLACK,
      ko: -1,
      passes: 0,
      captures: [0, 0, 0],
      moveCount: 0,
      lastMove: -1,
      over: false,
      result: null,
      history: [],
    };
  }

  function snapshot(state) {
    return {
      board: state.board.slice(),
      toMove: state.toMove,
      ko: state.ko,
      passes: state.passes,
      captures: state.captures.slice(),
      moveCount: state.moveCount,
      lastMove: state.lastMove,
      over: state.over,
      result: state.result ? Object.assign({}, state.result) : null,
    };
  }

  function restore(state, snap) {
    state.board = snap.board;
    state.toMove = snap.toMove;
    state.ko = snap.ko;
    state.passes = snap.passes;
    state.captures = snap.captures;
    state.moveCount = snap.moveCount;
    state.lastMove = snap.lastMove;
    state.over = snap.over;
    state.result = snap.result;
  }

  function play(state, idx) {
    if (state.over) return { ok: false, reason: "over" };
    if (!Number.isInteger(idx) || idx < 0 || idx >= state.size * state.size) {
      return { ok: false, reason: "range" };
    }
    if (state.board[idx] !== EMPTY) return { ok: false, reason: "occupied" };
    if (idx === state.ko) return { ok: false, reason: "ko" };
    const scratch = getScratch(state.size);
    const snap = snapshot(state);
    const player = state.toMove;
    const res = tryPlayFast(state.board, scratch, idx, player, state.ko);
    if (!res) return { ok: false, reason: "suicide" };
    state.history.push(snap);
    state.captures[player] += res.captured;
    state.toMove = 3 - player;
    state.ko = res.newKo;
    state.passes = 0;
    state.moveCount += 1;
    state.lastMove = idx;
    return { ok: true, captured: res.captured, ko: res.newKo, capturedSingle: res.capturedSingle };
  }

  function pass(state) {
    if (state.over) return { ok: false, reason: "over" };
    state.history.push(snapshot(state));
    const player = state.toMove;
    state.passes += 1;
    state.ko = -1;
    state.toMove = 3 - player;
    state.moveCount += 1;
    if (state.passes >= 2) {
      state.over = true;
      state.result = score(state);
      return { ok: true, ended: true, result: state.result, player: player };
    }
    return { ok: true, ended: false, player: player };
  }

  function undo(state) {
    if (!state.history.length) return false;
    restore(state, state.history.pop());
    return true;
  }

  function isLegal(state, idx) {
    if (state.over) return false;
    const n = state.size * state.size;
    if (!Number.isInteger(idx) || idx < 0 || idx >= n) return false;
    if (state.board[idx] !== EMPTY || idx === state.ko) return false;
    const copy = state.board.slice();
    return !!tryPlayFast(copy, getScratch(state.size), idx, state.toMove, state.ko);
  }

  /* --------------------------------- 数子 --------------------------------- */

  function score(state) {
    const size = state.size;
    const n = size * size;
    const board = state.board;
    const nbrs = getBoardInfo(size).nbrs;
    let stonesBlack = 0;
    let stonesWhite = 0;
    for (let i = 0; i < n; i++) {
      if (board[i] === BLACK) stonesBlack++;
      else if (board[i] === WHITE) stonesWhite++;
    }
    let territoryBlack = 0;
    let territoryWhite = 0;
    let neutral = 0;
    const seen = new Uint8Array(n);
    const stack = [];
    for (let i = 0; i < n; i++) {
      if (board[i] !== EMPTY || seen[i]) continue;
      let touchBlack = false;
      let touchWhite = false;
      let count = 0;
      stack.length = 0;
      stack.push(i);
      seen[i] = 1;
      while (stack.length) {
        const p = stack.pop();
        count++;
        const ns = nbrs[p];
        for (let j = 0; j < ns.length; j++) {
          const q = ns[j];
          const v = board[q];
          if (v === EMPTY) {
            if (!seen[q]) {
              seen[q] = 1;
              stack.push(q);
            }
          } else if (v === BLACK) touchBlack = true;
          else if (v === WHITE) touchWhite = true;
        }
      }
      if (touchBlack && !touchWhite) territoryBlack += count;
      else if (touchWhite && !touchBlack) territoryWhite += count;
      else neutral += count;
    }
    const black = stonesBlack + territoryBlack;
    const whiteRaw = stonesWhite + territoryWhite;
    const white = whiteRaw + state.komi;
    const diff = black - white;
    return {
      black: black,
      white: white,
      whiteRaw: whiteRaw,
      komi: state.komi,
      diff: diff,
      winner: diff > 0 ? BLACK : diff < 0 ? WHITE : 0,
      stonesBlack: stonesBlack,
      stonesWhite: stonesWhite,
      territoryBlack: territoryBlack,
      territoryWhite: territoryWhite,
      neutral: neutral,
    };
  }

  /* --------------------------------- AI --------------------------------- */

  const WEIGHTS = {
    easy: { cap: 0.9, save: 0.65, atari: 0.5, noise: 10, lookahead: 0 },
    normal: { cap: 1, save: 1, atari: 1, noise: 2.5, lookahead: 0 },
    hard: { cap: 1.05, save: 1.05, atari: 1.05, noise: 0, lookahead: 1 },
  };

  function positionalValue(size, r, c) {
    const edge = Math.min(r, c, size - 1 - r, size - 1 - c);
    let v;
    if (size === 9) {
      const table = [-7, -1.5, 6, 5.5];
      v = table[Math.min(edge, 3)];
      if ((r === 2 || r === 6) && (c === 2 || c === 6)) v += 3.5; // 3-3
      if (r === 4 && c === 4) v += 3.2; // 天元
      if (((r === 2 || r === 6) && c === 4) || ((c === 2 || c === 6) && r === 4)) v += 1.5;
    } else if (size === 13) {
      const table = [-8, -2, 5.5, 7.5];
      v = table[Math.min(edge, 3)];
      const stars = [3, 6, 9];
      if (stars.indexOf(r) >= 0 && stars.indexOf(c) >= 0) v += 2.5;
    } else {
      const table = [-9, -2.5, 5, 8];
      v = table[Math.min(edge, 3)];
      const stars = [3, 9, 15];
      if (stars.indexOf(r) >= 0 && stars.indexOf(c) >= 0) v += 2.8;
      if (edge >= 4) v -= 0.55 * Math.min(edge - 3, 4);
    }
    return v;
  }

  function computeSaveMap(board, scratch, me) {
    const n = scratch.n;
    const map = {};
    const seen = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (board[i] !== me || seen[i]) continue;
      const g = analyzeGroup(board, scratch, i);
      for (let k = 0; k < g.stones.length; k++) seen[g.stones[k]] = 1;
      if (g.libs.length === 1) {
        const p = g.libs[0];
        map[p] = (map[p] || 0) + g.stones.length;
      }
    }
    return map;
  }

  /**
   * 评估在 idx 落子（当前行动方）。pos = {size, board, toMove, ko, moveCount}
   * 返回 null（非法）或 { score, captured, saved, ownLibs, ownStones }。
   */
  function evalPoint(pos, idx, saveMap, opening, scratch, weights) {
    const size = pos.size;
    const board = pos.board;
    const me = pos.toMove;
    const opp = 3 - me;
    const r = (idx / size) | 0;
    const c = idx % size;
    const ns = scratch.nbrs[idx];
    const ds = scratch.diag[idx];

    let ownAdj = 0;
    let enemyAdj = 0;
    for (let i = 0; i < ns.length; i++) {
      const v = board[ns[i]];
      if (v === me) ownAdj++;
      else if (v === opp) enemyAdj++;
    }
    let diagOwn = 0;
    let diagOpp = 0;
    for (let i = 0; i < ds.length; i++) {
      const v = board[ds[i]];
      if (v === me) diagOwn++;
      else if (v === opp) diagOpp++;
    }

    const next = board.slice();
    const res = tryPlayFast(next, scratch, idx, me, pos.ko);
    if (!res) return null;

    const captured = res.captured;
    const saved = saveMap[idx] || 0;
    let s = positionalValue(size, r, c);

    // 提子
    if (captured > 0) s += (25 + captured * 14) * weights.cap;

    // 救回自己被打吃的棋
    if (saved > 0) s += (6 + saved * 6) * weights.save;

    // 落子后的气
    if (res.ownLibs === 1) {
      if (captured === 0) s -= 15 + res.ownStones * 6.5;
      else s -= 2;
    } else if (res.ownLibs >= 3) {
      s += Math.min(res.ownLibs - 2, 4) * 0.55;
    }

    // 打吃对方（落子后相邻的对方棋块只剩 1 气）
    if (captured === 0) {
      let atariStones = 0;
      const keys = [];
      for (let i = 0; i < ns.length; i++) {
        const q = ns[i];
        if (next[q] !== opp) continue;
        const g = analyzeGroup(next, scratch, q);
        if (g.libs.length !== 1) continue;
        let key = g.stones[0];
        for (let k = 1; k < g.stones.length; k++) if (g.stones[k] < key) key = g.stones[k];
        if (keys.indexOf(key) >= 0) continue;
        keys.push(key);
        atariStones += g.stones.length;
      }
      if (atariStones > 0) s += (4 + atariStones * 2.5) * weights.atari;
    }

    // 不往自己的眼 / 自己的空里填子
    if (captured === 0 && saved === 0) {
      const allOrthOwn = ownAdj === ns.length;
      if (allOrthOwn && diagOpp === 0) {
        if (diagOwn === ds.length) s -= 90;
        else s -= 16;
      } else if (diagOpp === 0 && ownAdj >= ns.length - 1) {
        s -= 8;
      }
    }

    // 布局阶段：避免贴着已有的子下，鼓励展开
    if (opening) {
      let nearest = 999;
      for (let i = 0; i < board.length; i++) {
        if (!board[i]) continue;
        const rr = (i / size) | 0;
        const cc = i % size;
        const d = Math.abs(rr - r) + Math.abs(cc - c);
        if (d < nearest) nearest = d;
      }
      if (nearest < 999) {
        if (nearest >= 4) s += 3.5;
        else if (nearest === 3) s += 3;
        else if (nearest === 2) s += 1.2;
        else s -= 2.2;
      }
    } else {
      s += ownAdj * 0.8 - enemyAdj * 0.35;
    }

    return { score: s, captured: captured, saved: saved, ownLibs: res.ownLibs, ownStones: res.ownStones };
  }

  function makeSimPos(state, idx, me) {
    const next = state.board.slice();
    const res = tryPlayFast(next, getScratch(state.size), idx, me, state.ko);
    if (!res) return null;
    return {
      size: state.size,
      board: next,
      toMove: 3 - me,
      ko: res.newKo,
      moveCount: state.moveCount + 1,
    };
  }

  function bestScoreFor(pos, scratch, opening, weights, deadline) {
    const saveMap = computeSaveMap(pos.board, scratch, pos.toMove);
    const board = pos.board;
    let best = -Infinity;
    for (let i = 0; i < board.length; i++) {
      if (board[i] !== EMPTY || i === pos.ko) continue;
      if ((i & 63) === 0 && Date.now() > deadline) break;
      const r = evalPoint(pos, i, saveMap, opening, scratch, weights);
      if (r && r.score > best) best = r.score;
    }
    return best === -Infinity ? -8 : best;
  }

  /**
   * AI 选点。level: easy / normal / hard
   * 返回 { move: idx | -1, score, pass }
   */
  function chooseMove(state, level) {
    if (state.over) return { move: -1, score: 0, pass: true };
    level = WEIGHTS[level] ? level : "normal";
    const weights = WEIGHTS[level];
    const size = state.size;
    const scratch = getScratch(size);
    const board = state.board;
    const me = state.toMove;
    const opening = state.moveCount < (size <= 9 ? 14 : size <= 13 ? 18 : 24);
    const saveMap = computeSaveMap(board, scratch, me);
    const deadline = Date.now() + (level === "hard" ? (size <= 9 ? 450 : size <= 13 ? 750 : 1000) : 250);

    const candidates = [];
    for (let i = 0; i < board.length; i++) {
      if (board[i] !== EMPTY || i === state.ko) continue;
      const r = evalPoint(state, i, saveMap, opening, scratch, weights);
      if (!r) continue;
      let s = r.score;
      if (weights.noise > 0) s += (Math.random() * 2 - 1) * weights.noise;
      candidates.push({ idx: i, score: s, base: r.score });
    }

    if (!candidates.length) return { move: -1, score: -100, pass: true };
    candidates.sort((a, b) => b.score - a.score);

    let best = candidates[0];
    if (weights.lookahead && level === "hard") {
      const topK = Math.min(candidates.length, size <= 9 ? 6 : 5);
      const oppWeights = WEIGHTS.normal;
      let bestFinal = -Infinity;
      let usedLookahead = false;
      for (let i = 0; i < topK; i++) {
        const cand = candidates[i];
        if (Date.now() > deadline && usedLookahead) break;
        const next = makeSimPos(state, cand.idx, me);
        if (!next) continue;
        const oppBest = bestScoreFor(next, scratch, false, oppWeights, deadline + 250);
        const finalScore = cand.base - 0.85 * oppBest;
        usedLookahead = true;
        if (finalScore > bestFinal) {
          bestFinal = finalScore;
          best = cand;
        }
      }
    }

    // 没有值得下的点就停一手
    const passThreshold = level === "easy" ? -7 : -3;
    if (best.score < passThreshold && state.moveCount > (size <= 9 ? 10 : 16)) {
      return { move: -1, score: best.score, pass: true };
    }
    return { move: best.idx, score: best.score, pass: false };
  }

  return {
    BLACK: BLACK,
    WHITE: WHITE,
    EMPTY: EMPTY,
    getBoardInfo: getBoardInfo,
    createState: createState,
    play: play,
    pass: pass,
    undo: undo,
    isLegal: isLegal,
    score: score,
    chooseMove: chooseMove,
  };
});
