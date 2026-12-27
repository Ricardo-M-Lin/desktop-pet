/* ------------------------------------------------------------------ */
/* 中国象棋：规则、合法着生成、局面评估、Alpha-Beta 搜索                 */
/*                                                                     */
/* 棋盘：10 行 × 9 列，行 0 在上（黑方底线），行 9 在下（红方底线）。      */
/* 棋子：红 1..7，黑 9..15（第 3 位是黑方标记）；type = piece & 7         */
/* 走法用整数打包：from * 128 + to                                     */
/* ------------------------------------------------------------------ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.XiangqiEngine = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const RED = 0;
  const BLACK = 1;
  const KING = 1;
  const ADVISOR = 2;
  const ELEPHANT = 3;
  const HORSE = 4;
  const ROOK = 5;
  const CANNON = 6;
  const PAWN = 7;
  const BLACK_FLAG = 8;
  const SIZE = 90;
  const MOVE_SHIFT = 7;
  const MOVE_MASK = 127;
  const ROOT_PACK = 16384;
  const INF = 1e9;
  const MATE = 100000;

  const PIECE_VALUE = [0, 10000, 200, 200, 400, 900, 450, 100];

  /* ---------------------------- 棋子与棋盘 ---------------------------- */

  function makePiece(side, type) {
    return side === BLACK ? type | BLACK_FLAG : type;
  }
  function sideOf(piece) {
    return piece & BLACK_FLAG ? BLACK : RED;
  }
  function typeOf(piece) {
    return piece & 7;
  }
  function moveFrom(m) {
    return m >> MOVE_SHIFT;
  }
  function moveTo(m) {
    return m & MOVE_MASK;
  }

  function createInitialBoard() {
    const b = new Uint8Array(SIZE);
    const back = [ROOK, HORSE, ELEPHANT, ADVISOR, KING, ADVISOR, ELEPHANT, HORSE, ROOK];
    for (let c = 0; c < 9; c++) {
      b[c] = back[c] | BLACK_FLAG;
      b[81 + c] = back[c];
    }
    b[2 * 9 + 1] = CANNON | BLACK_FLAG;
    b[2 * 9 + 7] = CANNON | BLACK_FLAG;
    b[7 * 9 + 1] = CANNON;
    b[7 * 9 + 7] = CANNON;
    for (const c of [0, 2, 4, 6, 8]) {
      b[3 * 9 + c] = PAWN | BLACK_FLAG;
      b[6 * 9 + c] = PAWN;
    }
    return b;
  }

  function cloneBoard(b) {
    return Uint8Array.from(b);
  }

  /* ------------------------------ 走法生成 ------------------------------ */

  const ORTHO = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const HORSE_STEPS = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];

  function inBoard(r, c) {
    return r >= 0 && r < 10 && c >= 0 && c < 9;
  }

  function pushMoves(b, from, out) {
    const p = b[from];
    if (!p) return;
    const side = sideOf(p);
    const type = typeOf(p);
    const r = (from / 9) | 0;
    const c = from % 9;

    if (type === KING) {
      const lo = side === RED ? 7 : 0;
      const hi = side === RED ? 9 : 2;
      for (let k = 0; k < 4; k++) {
        const nr = r + ORTHO[k][0];
        const nc = c + ORTHO[k][1];
        if (nr < lo || nr > hi || nc < 3 || nc > 5) continue;
        const to = nr * 9 + nc;
        const q = b[to];
        if (!q || sideOf(q) !== side) out.push(from * 128 + to);
      }
      return;
    }

    if (type === ADVISOR) {
      const lo = side === RED ? 7 : 0;
      const hi = side === RED ? 9 : 2;
      for (let k = 0; k < 4; k++) {
        const nr = r + DIAG[k][0];
        const nc = c + DIAG[k][1];
        if (nr < lo || nr > hi || nc < 3 || nc > 5) continue;
        const to = nr * 9 + nc;
        const q = b[to];
        if (!q || sideOf(q) !== side) out.push(from * 128 + to);
      }
      return;
    }

    if (type === ELEPHANT) {
      const homeRow = side === RED ? 5 : 4;
      for (let k = 0; k < 4; k++) {
        const dr = DIAG[k][0] * 2;
        const dc = DIAG[k][1] * 2;
        const nr = r + dr;
        const nc = c + dc;
        if (!inBoard(nr, nc)) continue;
        if (side === RED ? nr < homeRow : nr > homeRow) continue;
        if (b[(r + DIAG[k][0]) * 9 + (c + DIAG[k][1])]) continue;
        const to = nr * 9 + nc;
        const q = b[to];
        if (!q || sideOf(q) !== side) out.push(from * 128 + to);
      }
      return;
    }

    if (type === HORSE) {
      for (let k = 0; k < 8; k++) {
        const dr = HORSE_STEPS[k][0];
        const dc = HORSE_STEPS[k][1];
        const nr = r + dr;
        const nc = c + dc;
        if (!inBoard(nr, nc)) continue;
        const legR = r + (dr === 2 ? 1 : dr === -2 ? -1 : 0);
        const legC = c + (dc === 2 ? 1 : dc === -2 ? -1 : 0);
        if (b[legR * 9 + legC]) continue;
        const to = nr * 9 + nc;
        const q = b[to];
        if (!q || sideOf(q) !== side) out.push(from * 128 + to);
      }
      return;
    }

    if (type === ROOK) {
      for (let k = 0; k < 4; k++) {
        const dr = ORTHO[k][0];
        const dc = ORTHO[k][1];
        let nr = r + dr;
        let nc = c + dc;
        while (nr >= 0 && nr < 10 && nc >= 0 && nc < 9) {
          const to = nr * 9 + nc;
          const q = b[to];
          if (!q) {
            out.push(from * 128 + to);
          } else {
            if (sideOf(q) !== side) out.push(from * 128 + to);
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
      return;
    }

    if (type === CANNON) {
      for (let k = 0; k < 4; k++) {
        const dr = ORTHO[k][0];
        const dc = ORTHO[k][1];
        let nr = r + dr;
        let nc = c + dc;
        let jumped = false;
        while (nr >= 0 && nr < 10 && nc >= 0 && nc < 9) {
          const to = nr * 9 + nc;
          const q = b[to];
          if (!q) {
            if (!jumped) out.push(from * 128 + to);
          } else if (!jumped) {
            jumped = true;
          } else {
            if (sideOf(q) !== side) out.push(from * 128 + to);
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
      return;
    }

    if (type === PAWN) {
      const forward = side === RED ? -1 : 1;
      const nr = r + forward;
      if (nr >= 0 && nr < 10) {
        const to = nr * 9 + c;
        const q = b[to];
        if (!q || sideOf(q) !== side) out.push(from * 128 + to);
      }
      const crossed = side === RED ? r <= 4 : r >= 5;
      if (crossed) {
        for (const dc of [-1, 1]) {
          const nc = c + dc;
          if (nc < 0 || nc > 8) continue;
          const to = r * 9 + nc;
          const q = b[to];
          if (!q || sideOf(q) !== side) out.push(from * 128 + to);
        }
      }
    }
  }

  function generatePseudoMoves(b, side) {
    const out = [];
    for (let from = 0; from < SIZE; from++) {
      const p = b[from];
      if (p && sideOf(p) === side) pushMoves(b, from, out);
    }
    return out;
  }

  function makeMove(b, from, to) {
    const captured = b[to];
    b[to] = b[from];
    b[from] = 0;
    return captured;
  }

  function undoMove(b, from, to, captured) {
    b[from] = b[to];
    b[to] = captured;
  }

  /* ------------------------------ 将军判断 ------------------------------ */

  function findKing(b, side) {
    const king = side === RED ? KING : KING | BLACK_FLAG;
    const r0 = side === RED ? 7 : 0;
    const r1 = side === RED ? 9 : 2;
    for (let r = r0; r <= r1; r++) {
      for (let c = 3; c <= 5; c++) {
        const idx = r * 9 + c;
        if (b[idx] === king) return idx;
      }
    }
    return -1;
  }

  function isSquareAttacked(b, sq, bySide) {
    const r = (sq / 9) | 0;
    const c = sq % 9;
    const rook = bySide === RED ? ROOK : ROOK | BLACK_FLAG;
    const cannon = bySide === RED ? CANNON : CANNON | BLACK_FLAG;
    const king = bySide === RED ? KING : KING | BLACK_FLAG;
    const horse = bySide === RED ? HORSE : HORSE | BLACK_FLAG;
    const pawn = bySide === RED ? PAWN : PAWN | BLACK_FLAG;

    // 车、炮、将帅照面
    for (let k = 0; k < 4; k++) {
      const dr = ORTHO[k][0];
      const dc = ORTHO[k][1];
      let nr = r + dr;
      let nc = c + dc;
      let first = null;
      while (nr >= 0 && nr < 10 && nc >= 0 && nc < 9) {
        const p = b[nr * 9 + nc];
        if (p) {
          if (!first) {
            if (p === rook) return true;
            if (p === king) {
              if (dr !== 0) return true; // 将帅照面（同列无子）
              if (Math.abs(nc - c) === 1) return true; // 横一步
            }
            first = p;
          } else {
            if (p === cannon) return true;
            break;
          }
        }
        nr += dr;
        nc += dc;
      }
    }

    // 马
    for (let k = 0; k < 8; k++) {
      const hr = r + HORSE_STEPS[k][0];
      const hc = c + HORSE_STEPS[k][1];
      if (!inBoard(hr, hc)) continue;
      if (b[hr * 9 + hc] !== horse) continue;
      const tr = r - hr;
      const tc = c - hc;
      const legR = hr + (tr === 2 ? 1 : tr === -2 ? -1 : 0);
      const legC = hc + (tc === 2 ? 1 : tc === -2 ? -1 : 0);
      if (!b[legR * 9 + legC]) return true;
    }

    // 兵 / 卒
    if (bySide === RED) {
      // 红兵向上（行号减小）
      if (r + 1 < 10 && b[(r + 1) * 9 + c] === pawn) return true;
      if (r <= 4) {
        if (c - 1 >= 0 && b[r * 9 + c - 1] === pawn) return true;
        if (c + 1 < 9 && b[r * 9 + c + 1] === pawn) return true;
      }
    } else {
      // 黑卒向下（行号增大）
      if (r - 1 >= 0 && b[(r - 1) * 9 + c] === pawn) return true;
      if (r >= 5) {
        if (c - 1 >= 0 && b[r * 9 + c - 1] === pawn) return true;
        if (c + 1 < 9 && b[r * 9 + c + 1] === pawn) return true;
      }
    }
    return false;
  }

  function isKingInCheck(b, side) {
    const k = findKing(b, side);
    if (k < 0) return true;
    return isSquareAttacked(b, k, 1 - side);
  }

  /* ------------------------------ 合法着 ------------------------------ */

  function getAllLegalMoves(b, side) {
    const pseudo = generatePseudoMoves(b, side);
    const legal = [];
    for (let i = 0; i < pseudo.length; i++) {
      const m = pseudo[i];
      const from = m >> MOVE_SHIFT;
      const to = m & MOVE_MASK;
      const cap = makeMove(b, from, to);
      if (!isKingInCheck(b, side)) legal.push(m);
      undoMove(b, from, to, cap);
    }
    return legal;
  }

  function getLegalMovesFrom(b, from) {
    const p = b[from];
    if (!p) return [];
    const side = sideOf(p);
    const pseudo = [];
    pushMoves(b, from, pseudo);
    const legal = [];
    for (let i = 0; i < pseudo.length; i++) {
      const to = pseudo[i] & MOVE_MASK;
      const cap = makeMove(b, from, to);
      if (!isKingInCheck(b, side)) legal.push(to);
      undoMove(b, from, to, cap);
    }
    return legal;
  }

  function getStatus(b, side) {
    const legal = getAllLegalMoves(b, side);
    const check = isKingInCheck(b, side);
    if (!legal.length) {
      return {
        over: true,
        winner: 1 - side,
        reason: check ? "checkmate" : "stalemate",
        check,
        legal,
      };
    }
    return { over: false, check, legal };
  }

  /* ------------------------------ 局面评估 ------------------------------ */

  const PST_HORSE = [
    [4, 8, 12, 12, 14, 12, 12, 8, 4],
    [8, 14, 20, 24, 24, 24, 20, 14, 8],
    [12, 20, 28, 32, 34, 32, 28, 20, 12],
    [12, 22, 30, 36, 38, 36, 30, 22, 12],
    [10, 22, 30, 36, 38, 36, 30, 22, 10],
    [10, 20, 28, 34, 36, 34, 28, 20, 10],
    [8, 16, 24, 28, 30, 28, 24, 16, 8],
    [6, 12, 18, 22, 24, 22, 18, 12, 6],
    [2, 8, 12, 16, 18, 16, 12, 8, 2],
    [0, 2, 6, 8, 10, 8, 6, 2, 0],
  ];
  const PST_ROOK = [
    [8, 10, 12, 14, 14, 14, 12, 10, 8],
    [10, 12, 14, 16, 16, 16, 14, 12, 10],
    [8, 10, 12, 14, 14, 14, 12, 10, 8],
    [8, 10, 12, 14, 14, 14, 12, 10, 8],
    [8, 10, 12, 14, 14, 14, 12, 10, 8],
    [6, 8, 10, 12, 12, 12, 10, 8, 6],
    [4, 6, 8, 10, 10, 10, 8, 6, 4],
    [2, 4, 6, 8, 10, 8, 6, 4, 2],
    [0, 2, 4, 6, 8, 6, 4, 2, 0],
    [0, 0, 2, 4, 6, 4, 2, 0, 0],
  ];
  const PST_CANNON = [
    [4, 4, 6, 8, 8, 8, 6, 4, 4],
    [4, 6, 8, 10, 10, 10, 8, 6, 4],
    [6, 8, 10, 12, 14, 12, 10, 8, 6],
    [4, 6, 8, 12, 12, 12, 8, 6, 4],
    [4, 6, 8, 10, 12, 10, 8, 6, 4],
    [2, 4, 6, 8, 10, 8, 6, 4, 2],
    [0, 2, 4, 6, 8, 6, 4, 2, 0],
    [2, 4, 6, 8, 8, 8, 6, 4, 2],
    [0, 2, 4, 4, 6, 4, 4, 2, 0],
    [0, 0, 0, 2, 2, 2, 0, 0, 0],
  ];
  const PST_ADVISOR = [
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 8, 0, 0, 0, 0],
    [0, 0, 0, 2, 0, 2, 0, 0, 0],
  ];
  const PST_ELEPHANT = [
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 5, 0, 0, 0, 5, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [2, 0, 0, 0, 8, 0, 0, 0, 2],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 2, 0, 0, 0, 2, 0, 0],
  ];
  const PSTS = [null, null, PST_ADVISOR, PST_ELEPHANT, PST_HORSE, PST_ROOK, PST_CANNON, null];

  function pawnBonus(side, row, col) {
    const rr = side === RED ? row : 9 - row;
    if (rr >= 5) return 0;
    let v = 10 + (4 - rr) * 8 + 8;
    if (col >= 2 && col <= 6) v += 4;
    if (rr <= 2) v += 10;
    return v;
  }

  function evaluate(b) {
    let score = 0;
    for (let i = 0; i < SIZE; i++) {
      const p = b[i];
      if (!p) continue;
      const side = sideOf(p);
      const type = typeOf(p);
      let val = PIECE_VALUE[type];
      if (type === PAWN) {
        val += pawnBonus(side, (i / 9) | 0, i % 9);
      } else if (PSTS[type]) {
        const row = side === RED ? (i / 9) | 0 : 9 - ((i / 9) | 0);
        val += PSTS[type][row][i % 9];
      }
      score += side === RED ? val : -val;
    }
    return score;
  }

  /* ------------------------------- AI 搜索 ------------------------------- */

  function captureScore(b, m) {
    const to = m & MOVE_MASK;
    const cap = b[to];
    if (!cap) return 0;
    return PIECE_VALUE[typeOf(cap)] * 16 - PIECE_VALUE[typeOf(b[m >> MOVE_SHIFT])];
  }

  function search(b, side, depth, alpha, beta, ply, ctx) {
    if (ctx.stopped) return 0;
    if ((++ctx.nodes & 511) === 0 && Date.now() > ctx.deadline) {
      ctx.stopped = true;
      return 0;
    }
    if (depth <= 0) return quiesce(b, side, alpha, beta, ply, ctx);

    const pseudo = generatePseudoMoves(b, side);
    const caps = [];
    const quiets = [];
    for (let i = 0; i < pseudo.length; i++) {
      const m = pseudo[i];
      const from = m >> MOVE_SHIFT;
      const to = m & MOVE_MASK;
      const cap = makeMove(b, from, to);
      const legal = !isKingInCheck(b, side);
      const capType = cap ? typeOf(cap) : 0;
      undoMove(b, from, to, cap);
      if (!legal) continue;
      if (cap) caps.push((capType * 16 - typeOf(b[from]) + 128) * ROOT_PACK + m);
      else quiets.push(m);
    }
    if (!caps.length && !quiets.length) return -MATE + ply;

    caps.sort((x, y) => y - x);
    let best = -INF;
    for (let i = 0; i < caps.length; i++) {
      const m = caps[i] & (ROOT_PACK - 1);
      const from = m >> MOVE_SHIFT;
      const to = m & MOVE_MASK;
      const cap = makeMove(b, from, to);
      const score = -search(b, 1 - side, depth - 1, -beta, -alpha, ply + 1, ctx);
      undoMove(b, from, to, cap);
      if (ctx.stopped) return 0;
      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (alpha >= beta) return best;
    }
    for (let i = 0; i < quiets.length; i++) {
      const m = quiets[i];
      const from = m >> MOVE_SHIFT;
      const to = m & MOVE_MASK;
      const cap = makeMove(b, from, to);
      const score = -search(b, 1 - side, depth - 1, -beta, -alpha, ply + 1, ctx);
      undoMove(b, from, to, cap);
      if (ctx.stopped) return 0;
      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (alpha >= beta) return best;
    }
    return best;
  }

  function quiesce(b, side, alpha, beta, ply, ctx) {
    if (ctx.stopped) return 0;
    if ((++ctx.nodes & 511) === 0 && Date.now() > ctx.deadline) {
      ctx.stopped = true;
      return 0;
    }
    const stand = side === RED ? evaluate(b) : -evaluate(b);
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    if (ply > 26) return alpha;

    const pseudo = generatePseudoMoves(b, side);
    const caps = [];
    for (let i = 0; i < pseudo.length; i++) {
      const m = pseudo[i];
      const to = m & MOVE_MASK;
      if (!b[to]) continue;
      const from = m >> MOVE_SHIFT;
      const movingType = typeOf(b[from]);
      const capType = typeOf(b[to]);
      const cap = makeMove(b, from, to);
      const legal = !isKingInCheck(b, side);
      undoMove(b, from, to, cap);
      if (legal) caps.push((capType * 16 - movingType + 128) * ROOT_PACK + m);
    }
    caps.sort((x, y) => y - x);
    for (let i = 0; i < caps.length; i++) {
      const m = caps[i] & (ROOT_PACK - 1);
      const from = m >> MOVE_SHIFT;
      const to = m & MOVE_MASK;
      const cap = makeMove(b, from, to);
      const score = -quiesce(b, 1 - side, -beta, -alpha, ply + 1, ctx);
      undoMove(b, from, to, cap);
      if (ctx.stopped) return 0;
      if (score >= beta) return score;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }

  function rootScore(b, m) {
    const to = m & MOVE_MASK;
    const cap = b[to];
    if (!cap) return 0;
    return PIECE_VALUE[typeOf(cap)] * 16 - PIECE_VALUE[typeOf(b[m >> MOVE_SHIFT])];
  }

  /**
   * 选着。level: easy / normal / hard
   * 返回打包走法；无合法着时返回 -1。
   */
  function chooseMove(board, side, options) {
    options = options || {};
    const level = options.level || "normal";
    const legal = getAllLegalMoves(board, side);
    if (!legal.length) return -1;
    if (legal.length === 1) return legal[0];

    const cfg =
      level === "easy"
        ? { maxDepth: 2, timeMs: 160, noise: 70, fullWindow: true }
        : level === "hard"
          ? { maxDepth: 6, timeMs: 1400, noise: 0, fullWindow: false }
          : { maxDepth: 4, timeMs: 850, noise: 12, fullWindow: false };

    const start = Date.now();
    const rootMoves = legal.slice().sort((a, b) => rootScore(board, b) - rootScore(board, a));
    let bestMove = rootMoves[0];
    let bestScore = 0;
    let lastScores = null;

    for (let depth = 1; depth <= cfg.maxDepth; depth++) {
      const ctx = { nodes: 0, deadline: start + cfg.timeMs, stopped: false };
      const idx = rootMoves.indexOf(bestMove);
      if (idx > 0) {
        rootMoves.splice(idx, 1);
        rootMoves.unshift(bestMove);
      }
      let alpha = -INF;
      let localBest = null;
      let localScore = -INF;
      const scores = [];
      let aborted = false;
      for (let i = 0; i < rootMoves.length; i++) {
        const m = rootMoves[i];
        const from = m >> MOVE_SHIFT;
        const to = m & MOVE_MASK;
        const cap = makeMove(board, from, to);
        let score;
        if (cfg.fullWindow) {
          score = -search(board, 1 - side, depth - 1, -INF, INF, 1, ctx);
        } else {
          score = -search(board, 1 - side, depth - 1, -INF, -alpha, 1, ctx);
        }
        undoMove(board, from, to, cap);
        if (ctx.stopped) {
          aborted = true;
          break;
        }
        if (cfg.fullWindow) scores.push({ m: m, score: score });
        if (score > localScore) {
          localScore = score;
          localBest = m;
        }
        if (score > alpha) alpha = score;
      }
      if (!aborted && localBest !== null) {
        bestMove = localBest;
        bestScore = localScore;
        lastScores = cfg.fullWindow ? scores : null;
        if (typeof options.debug === "function") {
          options.debug({ depth: depth, bestMove: bestMove, bestScore: bestScore, nodes: ctx.nodes, elapsed: Date.now() - start });
        }
        if (Math.abs(bestScore) >= MATE - 2000) break;
      }
      if (aborted) break;
      if (Date.now() - start > cfg.timeMs * 0.55) break;
    }

    if (level === "easy" && lastScores && lastScores.length) {
      let max = -INF;
      for (let i = 0; i < lastScores.length; i++) {
        if (lastScores[i].score > max) max = lastScores[i].score;
      }
      const pool = lastScores.filter((x) => max - x.score <= cfg.noise);
      if (pool.length) bestMove = pool[Math.floor(Math.random() * pool.length)].m;
    }
    return bestMove;
  }

  return {
    RED: RED,
    BLACK: BLACK,
    KING: KING,
    ADVISOR: ADVISOR,
    ELEPHANT: ELEPHANT,
    HORSE: HORSE,
    ROOK: ROOK,
    CANNON: CANNON,
    PAWN: PAWN,
    SIZE: SIZE,
    createInitialBoard: createInitialBoard,
    cloneBoard: cloneBoard,
    sideOf: sideOf,
    typeOf: typeOf,
    makePiece: makePiece,
    moveFrom: moveFrom,
    moveTo: moveTo,
    pushMoves: pushMoves,
    generatePseudoMoves: generatePseudoMoves,
    getAllLegalMoves: getAllLegalMoves,
    getLegalMovesFrom: getLegalMovesFrom,
    makeMove: makeMove,
    undoMove: undoMove,
    findKing: findKing,
    isSquareAttacked: isSquareAttacked,
    isKingInCheck: isKingInCheck,
    getStatus: getStatus,
    evaluate: evaluate,
    chooseMove: chooseMove,
  };
});
