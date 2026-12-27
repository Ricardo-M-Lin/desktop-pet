/* ------------------------------------------------------------------ */
/* 对弈界面：中国象棋 / 围棋                                            */
/* 依赖 game-xiangqi.js（XiangqiEngine）与 game-go.js（GoEngine）        */
/* ------------------------------------------------------------------ */
(function () {
  "use strict";

  const XQ = window.XiangqiEngine;
  const GO = window.GoEngine;
  if (!XQ || !GO) {
    console.warn("对弈引擎脚本未加载");
    return;
  }

  const PREF_KEY = "eri.games.prefs.v1";
  const XQ_W = 332;
  const XQ_H = 370;
  const XQ_PAD_X = 32;
  const XQ_PAD_Y = 31;
  const XQ_CX = (XQ_W - XQ_PAD_X * 2) / 8;
  const XQ_CY = (XQ_H - XQ_PAD_Y * 2) / 9;
  const XQ_R = 14.4;

  const GO_CANVAS = 330;
  const GO_BLACK = GO.BLACK;
  const GO_WHITE = GO.WHITE;

  const XQ_CHARS = {
    red: { 1: "帥", 2: "仕", 3: "相", 4: "馬", 5: "車", 6: "炮", 7: "兵" },
    black: { 1: "將", 2: "士", 3: "象", 4: "馬", 5: "車", 6: "砲", 7: "卒" },
  };

  const RULES = {
    xiangqi: {
      title: "中国象棋 · 玩法",
      html:
        "<p><b>你执红先行，绘梨衣执黑。</b>点自己的棋子选中，再点发亮的落点即可走棋。</p>" +
        "<ul>" +
        "<li><em>帅 / 将</em>：九宫内走一步；双方将帅不能在同一列无子相隔（照面）。</li>" +
        "<li><em>仕 / 士</em>：九宫内斜走一步。</li>" +
        "<li><em>相 / 象</em>：走「田」，不过河，塞象眼不能走。</li>" +
        "<li><em>马</em>：走「日」，蹩马腿不能走。</li>" +
        "<li><em>车</em>：横竖任意步，不能越子。</li>" +
        "<li><em>炮</em>：走法同车；吃子必须隔一个棋子。</li>" +
        "<li><em>兵 / 卒</em>：只进不退，过河后可横走一步。</li>" +
        "</ul>" +
        "<p>被将死或无棋可走都算负。每步都可以悔棋，悔棋会退回你上一次走棋之前。</p>",
    },
    weiqi: {
      title: "围棋 · 玩法",
      html:
        "<p><b>你执黑先行，绘梨衣执白，白方贴 7.5 目。</b>点交叉点落子。</p>" +
        "<ul>" +
        "<li><em>气</em>：棋子上下左右相连的空点；整块棋没气就被提走。</li>" +
        "<li><em>禁入点</em>：落子后自己无气且不能提子的点不能下。</li>" +
        "<li><em>打劫</em>：刚提回一子的位置，不能立刻提回去。</li>" +
        "<li><em>停一手</em>：双方连续各停一手即结束，按中国规则数子（子 + 空）。</li>" +
        "</ul>" +
        "<p>点「认输」或双方停一手后，会按「棋子 + 围住的空点」数子，白棋另加贴目；终局时盘面上的棋子按活子计算，记得先把该提的子提干净。9 路适合快速来一盘，13 路、19 路更有棋盘感。</p>",
    },
  };

  const els = {};
  const ui = { view: "menu" };
  let prefs = { xqDiff: "normal", wqDiff: "normal", wqSize: 9 };
  let xq = null;
  let wq = null;

  const $ = (id) => document.getElementById(id);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function loadPrefs() {
    try {
      const raw = JSON.parse(localStorage.getItem(PREF_KEY) || "{}");
      if (raw && ["easy", "normal", "hard"].indexOf(raw.xqDiff) >= 0) prefs.xqDiff = raw.xqDiff;
      if (raw && ["easy", "normal", "hard"].indexOf(raw.wqDiff) >= 0) prefs.wqDiff = raw.wqDiff;
      if (raw && [9, 13, 19].indexOf(Number(raw.wqSize)) >= 0) prefs.wqSize = Number(raw.wqSize);
    } catch (e) {}
  }

  function savePrefs() {
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify(prefs));
    } catch (e) {}
  }

  /* ================================================================== */
  /* Canvas 工具                                                         */
  /* ================================================================== */

  function setupCanvas(canvas, w, h) {
    if (!canvas) return null;
    const dpr = clamp(window.devicePixelRatio || 1, 1, 2);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.setTransform(pw / w, 0, 0, ph / h, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return ctx;
  }

  function drawWood(ctx, w, h, light, mid, dark) {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, light);
    g.addColorStop(0.52, mid);
    g.addColorStop(1, dark);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.globalAlpha = 0.055;
    ctx.strokeStyle = "#6b3d1d";
    ctx.lineWidth = 1;
    for (let i = 0; i < 14; i++) {
      const y = ((i + 0.5) * h) / 14;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(
        w * 0.3,
        y + 4 * Math.sin(i * 1.7),
        w * 0.7,
        y - 4 * Math.cos(i * 1.1),
        w,
        y + 2 * Math.sin(i * 0.9)
      );
      ctx.stroke();
    }
    ctx.restore();

    const vg = ctx.createRadialGradient(
      w * 0.5,
      h * 0.42,
      Math.min(w, h) * 0.2,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.75
    );
    vg.addColorStop(0, "rgba(255,244,220,0.10)");
    vg.addColorStop(1, "rgba(70,35,12,0.16)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);
  }

  /* ================================================================== */
  /* 中国象棋                                                            */
  /* ================================================================== */

  function freshXiangqi() {
    return {
      board: XQ.createInitialBoard(),
      human: XQ.RED,
      ai: XQ.BLACK,
      turn: XQ.RED,
      selected: -1,
      destinations: [],
      lastMove: null,
      history: [],
      thinking: false,
      over: null,
      check: false,
      aiTimer: 0,
      aiToken: 0,
    };
  }

  const xqX = (c) => XQ_PAD_X + c * XQ_CX;
  const xqY = (r) => XQ_PAD_Y + r * XQ_CY;

  function drawXqMarkers(ctx) {
    const points = [
      [2, 1], [2, 7], [7, 1], [7, 7],
      [3, 0], [3, 2], [3, 4], [3, 6], [3, 8],
      [6, 0], [6, 2], [6, 4], [6, 6], [6, 8],
    ];
    const gap = 3;
    const len = 5;
    ctx.save();
    ctx.strokeStyle = "rgba(86,46,22,.78)";
    ctx.lineWidth = 1.05;
    ctx.lineCap = "butt";
    for (let p = 0; p < points.length; p++) {
      const r = points[p][0];
      const c = points[p][1];
      const x = xqX(c);
      const y = xqY(r);
      for (let sx = -1; sx <= 1; sx += 2) {
        for (let sy = -1; sy <= 1; sy += 2) {
          if (c === 0 && sx < 0) continue;
          if (c === 8 && sx > 0) continue;
          if (r === 0 && sy < 0) continue;
          if (r === 9 && sy > 0) continue;
          ctx.beginPath();
          ctx.moveTo(x + sx * gap, y + sy * (gap + len));
          ctx.lineTo(x + sx * gap, y + sy * gap);
          ctx.lineTo(x + sx * (gap + len), y + sy * gap);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  function drawXqPiece(ctx, x, y, piece) {
    const side = XQ.sideOf(piece);
    const type = XQ.typeOf(piece);
    const char = side === XQ.RED ? XQ_CHARS.red[type] : XQ_CHARS.black[type];
    const r = XQ_R;
    ctx.save();

    ctx.beginPath();
    ctx.arc(x + 0.8, y + 1.9, r, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(55,30,10,.32)";
    ctx.fill();

    const grad = ctx.createRadialGradient(x - r * 0.36, y - r * 0.42, r * 0.12, x, y, r);
    grad.addColorStop(0, "#fffaf0");
    grad.addColorStop(0.55, "#f3dfb9");
    grad.addColorStop(1, "#cda66c");
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = side === XQ.RED ? "rgba(122,38,30,.88)" : "rgba(42,30,24,.86)";
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x, y, r - 3.0, 0, Math.PI * 2);
    ctx.lineWidth = 1;
    ctx.strokeStyle = side === XQ.RED ? "rgba(170,52,40,.72)" : "rgba(44,32,26,.68)";
    ctx.stroke();

    ctx.font = '700 16.5px "STKaiti","KaiTi","STSong","SimSun","Microsoft YaHei",serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = side === XQ.RED ? "#a82721" : "#221812";
    ctx.fillText(char, x, y + 0.9);
    ctx.restore();
  }

  function xqRender() {
    if (!els.xqBoard || !xq) return;
    const ctx = setupCanvas(els.xqBoard, XQ_W, XQ_H);
    if (!ctx) return;

    drawWood(ctx, XQ_W, XQ_H, "#f4dfb2", "#ebcf99", "#d9b276");

    const x0 = xqX(0);
    const x1 = xqX(8);
    const y0 = xqY(0);
    const y1 = xqY(9);

    // 棋盘线
    ctx.save();
    ctx.strokeStyle = "rgba(88,48,24,.82)";
    ctx.lineWidth = 1.05;
    for (let r = 0; r < 10; r++) {
      ctx.beginPath();
      ctx.moveTo(x0, xqY(r));
      ctx.lineTo(x1, xqY(r));
      ctx.stroke();
    }
    for (let c = 0; c < 9; c++) {
      ctx.beginPath();
      if (c === 0 || c === 8) {
        ctx.moveTo(xqX(c), y0);
        ctx.lineTo(xqX(c), y1);
      } else {
        ctx.moveTo(xqX(c), y0);
        ctx.lineTo(xqX(c), xqY(4));
        ctx.moveTo(xqX(c), xqY(5));
        ctx.lineTo(xqX(c), y1);
      }
      ctx.stroke();
    }
    // 外框
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(78,40,18,.8)";
    ctx.strokeRect(x0 - 5, y0 - 5, x1 - x0 + 10, y1 - y0 + 10);
    // 九宫斜线
    ctx.lineWidth = 1.05;
    ctx.strokeStyle = "rgba(88,48,24,.82)";
    ctx.beginPath();
    ctx.moveTo(xqX(3), xqY(0));
    ctx.lineTo(xqX(5), xqY(2));
    ctx.moveTo(xqX(5), xqY(0));
    ctx.lineTo(xqX(3), xqY(2));
    ctx.moveTo(xqX(3), xqY(7));
    ctx.lineTo(xqX(5), xqY(9));
    ctx.moveTo(xqX(5), xqY(7));
    ctx.lineTo(xqX(3), xqY(9));
    ctx.stroke();
    ctx.restore();

    drawXqMarkers(ctx);

    // 楚河汉界
    ctx.save();
    ctx.fillStyle = "rgba(92,50,22,.66)";
    ctx.font = '600 18px "STKaiti","KaiTi","STSong","SimSun",serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const midY = (xqY(4) + xqY(5)) / 2;
    ctx.fillText("楚 河", xqX(2), midY + 1);
    ctx.fillText("汉 界", xqX(6), midY + 1);
    ctx.restore();

    // 上一步标记
    if (xq.lastMove) {
      const fromR = (xq.lastMove.from / 9) | 0;
      const fromC = xq.lastMove.from % 9;
      const toR = (xq.lastMove.to / 9) | 0;
      const toC = xq.lastMove.to % 9;
      ctx.save();
      ctx.fillStyle = "rgba(255,250,224,.36)";
      ctx.beginPath();
      ctx.arc(xqX(fromC), xqY(fromR), XQ_R + 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(xqX(toC), xqY(toR), XQ_R + 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 选中与落点提示
    if (xq.selected >= 0) {
      const sr = (xq.selected / 9) | 0;
      const sc = xq.selected % 9;
      ctx.save();
      ctx.strokeStyle = "rgba(28,122,88,.92)";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(xqX(sc), xqY(sr), XQ_R + 1.9, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < xq.destinations.length; i++) {
        const to = xq.destinations[i];
        const tr = (to / 9) | 0;
        const tc = to % 9;
        if (xq.board[to]) {
          ctx.strokeStyle = "rgba(28,122,88,.92)";
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(xqX(tc), xqY(tr), XQ_R + 2.2, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.fillStyle = "rgba(28,122,88,.8)";
          ctx.beginPath();
          ctx.arc(xqX(tc), xqY(tr), 4.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "rgba(255,250,232,.78)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(xqX(tc), xqY(tr), 4.6, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // 棋子
    for (let i = 0; i < 90; i++) {
      const p = xq.board[i];
      if (!p) continue;
      drawXqPiece(ctx, xqX(i % 9), xqY((i / 9) | 0), p);
    }

    // 被将军的将 / 帅
    if (xq.check) {
      const k = XQ.findKing(xq.board, xq.turn);
      if (k >= 0) {
        ctx.save();
        ctx.strokeStyle = "#d32f2f";
        ctx.lineWidth = 2.8;
        ctx.shadowColor = "rgba(211,47,47,.85)";
        ctx.shadowBlur = 9;
        ctx.beginPath();
        ctx.arc(xqX(k % 9), xqY((k / 9) | 0), XQ_R + 2.6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  function xqStatusText() {
    if (xq.over) {
      if (xq.over.reason === "resign") return "你认输了";
      if (xq.over.winner === xq.human) {
        return xq.over.reason === "checkmate" ? "将死！你赢了" : "对方无棋可走，你赢了";
      }
      return xq.over.reason === "checkmate" ? "被将死了…" : "无棋可走，惜败";
    }
    if (xq.thinking) return xq.check ? "将军！绘梨衣正在思考…" : "绘梨衣正在思考…";
    if (xq.turn === xq.human) return xq.check ? "你被将军了，快应将！" : "轮到你走棋";
    return xq.check ? "将军！" : "绘梨衣回合";
  }

  function xqUpdateUI() {
    if (!els.xqStatus || !xq) return;
    const warn =
      (xq.check && !xq.over) ||
      (xq.over && (xq.over.winner !== xq.human || xq.over.reason === "resign"));
    const good = !!(xq.over && xq.over.winner === xq.human && xq.over.reason !== "resign");
    els.xqStatus.textContent = xqStatusText();
    els.xqStatus.classList.toggle("warn", warn);
    els.xqStatus.classList.toggle("good", good);

    els.xqChipRed.classList.toggle("active", !xq.over && xq.turn === xq.human);
    els.xqChipBlack.classList.toggle("active", !xq.over && xq.turn === xq.ai);

    els.xqUndo.disabled = xq.thinking || !xq.history.length;
    els.xqResign.disabled = xq.thinking || !!xq.over;
    els.xqBoard.style.cursor =
      xq.over || xq.thinking || xq.turn !== xq.human ? "default" : "pointer";
    if (els.xqView) {
      const btns = els.xqView.querySelectorAll("[data-xq-diff]");
      for (let i = 0; i < btns.length; i++) {
        btns[i].classList.toggle("active", btns[i].dataset.xqDiff === prefs.xqDiff);
      }
    }
  }

  function xqShowResult() {
    if (!xq.over || !els.xqResult) return;
    let title = "对局结束";
    let sub = "";
    if (xq.over.reason === "resign") {
      title = "你认输了";
      sub = "她安静地把棋子收好，\n等你再来一盘。";
    } else if (xq.over.winner === xq.human) {
      title = xq.over.reason === "checkmate" ? "漂亮，将死了！" : "你赢了！";
      sub =
        xq.over.reason === "checkmate"
          ? "红方将死黑方，\n她输得心服口服。"
          : "黑方困毙无子可动，\n按象棋规则红方获胜。";
    } else {
      title = xq.over.reason === "checkmate" ? "被将死了…" : "惜败";
      sub =
        xq.over.reason === "checkmate"
          ? "绘梨衣将死了红方，\n再来一盘赢回来吧。"
          : "红方无子可动，\n按象棋规则黑方获胜。";
    }
    els.xqResult.innerHTML =
      '<div class="game-result-card">' +
      '<div class="game-result-title">' + title + "</div>" +
      '<div class="game-result-sub">' + sub + "</div>" +
      '<div class="game-result-actions">' +
      '<button class="result-btn primary" type="button" data-result-action="restart">再来一局</button>' +
      '<button class="result-btn" type="button" data-result-action="menu">返回大厅</button>' +
      "</div></div>";
    els.xqResult.hidden = false;
  }

  function xqHideResult() {
    if (!els.xqResult) return;
    els.xqResult.hidden = true;
    els.xqResult.innerHTML = "";
  }

  function xqHit(evt) {
    const rect = els.xqBoard.getBoundingClientRect();
    if (!rect.width || !rect.height) return -1;
    const x = ((evt.clientX - rect.left) / rect.width) * XQ_W;
    const y = ((evt.clientY - rect.top) / rect.height) * XQ_H;
    const c = Math.round((x - XQ_PAD_X) / XQ_CX);
    const r = Math.round((y - XQ_PAD_Y) / XQ_CY);
    if (r < 0 || r > 9 || c < 0 || c > 8) return -1;
    const dx = x - xqX(c);
    const dy = y - xqY(r);
    if (Math.hypot(dx, dy) > XQ_R + 5.5) return -1;
    return r * 9 + c;
  }

  function xqAfterMove() {
    xq.check = XQ.isKingInCheck(xq.board, xq.turn);
    const st = XQ.getStatus(xq.board, xq.turn);
    if (st.over) {
      xq.over = { winner: st.winner, reason: st.reason, check: st.check };
      xq.thinking = false;
      xqRender();
      xqUpdateUI();
      xqShowResult();
      return;
    }
    xqRender();
    xqUpdateUI();
    if (xq.turn === xq.ai) {
      xqScheduleAI();
    }
  }

  function xqHumanMove(move) {
    if (!xq || xq.thinking || xq.over || xq.turn !== xq.human) return false;
    const from = XQ.moveFrom(move);
    const to = XQ.moveTo(move);
    if (xq.board[from] === 0 || XQ.sideOf(xq.board[from]) !== xq.human) return false;
    const legal = XQ.getLegalMovesFrom(xq.board, from);
    if (legal.indexOf(to) < 0) return false;
    const cap = XQ.makeMove(xq.board, from, to);
    xq.history.push({ from: from, to: to, captured: cap });
    xq.lastMove = { from: from, to: to };
    xq.turn = xq.ai;
    xq.selected = -1;
    xq.destinations = [];
    xqAfterMove();
    return true;
  }

  function xqScheduleAI() {
    if (!xq || xq.over || xq.turn !== xq.ai) return;
    clearTimeout(xq.aiTimer);
    const token = ++xq.aiToken;
    const level = prefs.xqDiff;
    xq.thinking = true;
    xqUpdateUI();
    xqRender();
    xq.aiTimer = setTimeout(function () {
      if (!xq || token !== xq.aiToken || xq.over || xq.turn !== xq.ai) return;
      let move = -1;
      try {
        move = XQ.chooseMove(xq.board, xq.ai, { level: level });
      } catch (err) {
        console.error("象棋 AI 出错", err);
      }
      if (!xq || token !== xq.aiToken) return;
      xq.thinking = false;
      if (move < 0) {
        const st = XQ.getStatus(xq.board, xq.turn);
        xq.over = { winner: 1 - xq.turn, reason: st.reason || "stalemate", check: !!st.check };
        xqRender();
        xqUpdateUI();
        xqShowResult();
        return;
      }
      const from = XQ.moveFrom(move);
      const to = XQ.moveTo(move);
      const cap = XQ.makeMove(xq.board, from, to);
      xq.history.push({ from: from, to: to, captured: cap });
      xq.lastMove = { from: from, to: to };
      xq.turn = xq.human;
      xqAfterMove();
    }, 320);
  }

  function xqOnClick(evt) {
    if (!xq || xq.thinking || xq.over || xq.turn !== xq.human) return;
    const hit = xqHit(evt);
    if (hit < 0) return;
    const piece = xq.board[hit];
    if (piece && XQ.sideOf(piece) === xq.human) {
      if (xq.selected === hit) {
        xq.selected = -1;
        xq.destinations = [];
      } else {
        xq.selected = hit;
        xq.destinations = XQ.getLegalMovesFrom(xq.board, hit);
      }
      xqRender();
      return;
    }
    if (xq.selected >= 0 && xq.destinations.indexOf(hit) >= 0) {
      xqHumanMove(xq.selected * 128 + hit);
      return;
    }
    if (xq.selected >= 0) {
      xq.selected = -1;
      xq.destinations = [];
      xqRender();
    }
  }

  function xqNewGame() {
    if (xq) {
      clearTimeout(xq.aiTimer);
      xq.aiToken++;
    }
    xq = freshXiangqi();
    xqHideResult();
    xqRender();
    xqUpdateUI();
  }

  function xqUndo() {
    if (!xq || xq.thinking || !xq.history.length) return;
    clearTimeout(xq.aiTimer);
    xq.aiToken++;
    xq.over = null;
    xq.selected = -1;
    xq.destinations = [];
    xqHideResult();
    while (xq.history.length) {
      const h = xq.history.pop();
      XQ.undoMove(xq.board, h.from, h.to, h.captured);
      xq.turn = 1 - xq.turn;
      if (xq.turn === xq.human) break;
    }
    if (xq.history.length) {
      const last = xq.history[xq.history.length - 1];
      xq.lastMove = { from: last.from, to: last.to };
    } else {
      xq.lastMove = null;
    }
    xq.check = XQ.isKingInCheck(xq.board, xq.turn);
    xqRender();
    xqUpdateUI();
  }

  function xqResign() {
    if (!xq || xq.thinking || xq.over) return;
    if (!window.confirm("确定要向绘梨衣认输吗？")) return;
    clearTimeout(xq.aiTimer);
    xq.aiToken++;
    xq.thinking = false;
    xq.over = { winner: xq.ai, reason: "resign", check: false };
    xq.check = false;
    xq.selected = -1;
    xq.destinations = [];
    xqRender();
    xqUpdateUI();
    xqShowResult();
  }

  /* ================================================================== */
  /* 围棋                                                                */
  /* ================================================================== */

  function goPad(size) {
    return size === 9 ? 23 : size === 13 ? 20 : 17;
  }
  function goCell(size) {
    return (GO_CANVAS - 2 * goPad(size)) / (size - 1);
  }
  function goRadius(size) {
    return size === 9 ? 16.2 : size === 13 ? 11 : 7.5;
  }
  function goStars(size) {
    if (size === 9) return [[2, 2], [2, 6], [4, 4], [6, 2], [6, 6]];
    const s = size === 13 ? [3, 6, 9] : [3, 9, 15];
    const out = [];
    for (let i = 0; i < s.length; i++) {
      for (let j = 0; j < s.length; j++) out.push([s[i], s[j]]);
    }
    return out;
  }

  function freshWeiqi() {
    return {
      game: GO.createState(prefs.wqSize, 7.5),
      thinking: false,
      over: null,
      aiTimer: 0,
      aiToken: 0,
      hover: -1,
      notice: "",
      noticeTimer: 0,
    };
  }

  function drawGoBase(ctx, size) {
    drawWood(ctx, GO_CANVAS, GO_CANVAS, "#efd6a4", "#e2bf85", "#cfa464");
    const pad = goPad(size);
    const cell = goCell(size);
    const x0 = pad;
    const y0 = pad;
    const x1 = GO_CANVAS - pad;

    ctx.save();
    ctx.strokeStyle = "rgba(58,34,16,.82)";
    ctx.lineWidth = size === 19 ? 0.95 : 1.1;
    ctx.lineCap = "round";
    for (let i = 0; i < size; i++) {
      const p = pad + i * cell;
      ctx.beginPath();
      ctx.moveTo(x0, p);
      ctx.lineTo(x1, p);
      ctx.moveTo(p, y0);
      ctx.lineTo(p, x1);
      ctx.stroke();
    }
    ctx.lineWidth = size === 19 ? 1.5 : 1.8;
    ctx.strokeStyle = "rgba(50,28,12,.88)";
    ctx.strokeRect(x0, y0, x1 - x0, x1 - y0);

    // 星位
    const stars = goStars(size);
    const sr = clamp(cell * 0.12, 1.6, 2.9);
    ctx.fillStyle = "rgba(40,24,12,.9)";
    for (let i = 0; i < stars.length; i++) {
      const x = pad + stars[i][1] * cell;
      const y = pad + stars[i][0] * cell;
      ctx.beginPath();
      ctx.arc(x, y, sr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawGoStone(ctx, x, y, color, radius, alpha) {
    ctx.save();
    if (typeof alpha === "number") ctx.globalAlpha = alpha;

    ctx.beginPath();
    ctx.arc(x + radius * 0.12, y + radius * 0.2, radius, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(40,22,8,.3)";
    ctx.fill();

    const g = ctx.createRadialGradient(
      x - radius * 0.35,
      y - radius * 0.38,
      radius * 0.08,
      x,
      y,
      radius * 1.02
    );
    if (color === GO_BLACK) {
      g.addColorStop(0, "#6d6d72");
      g.addColorStop(0.35, "#2c2c30");
      g.addColorStop(1, "#050506");
    } else {
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.62, "#f3efe7");
      g.addColorStop(1, "#c9c0b0");
    }
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = color === GO_BLACK ? 0.8 : 0.9;
    ctx.strokeStyle = color === GO_BLACK ? "rgba(0,0,0,.55)" : "rgba(92,70,44,.55)";
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(
      x - radius * 0.32,
      y - radius * 0.36,
      radius * 0.28,
      radius * 0.16,
      -0.6,
      0,
      Math.PI * 2
    );
    ctx.fillStyle = color === GO_BLACK ? "rgba(255,255,255,.16)" : "rgba(255,255,255,.72)";
    ctx.fill();
    ctx.restore();
  }

  function wqRender() {
    if (!els.wqBoard || !wq) return;
    const g = wq.game;
    const size = g.size;
    const pad = goPad(size);
    const cell = goCell(size);
    const radius = goRadius(size);
    const ctx = setupCanvas(els.wqBoard, GO_CANVAS, GO_CANVAS);
    if (!ctx) return;

    drawGoBase(ctx, size);

    for (let i = 0; i < g.board.length; i++) {
      const v = g.board[i];
      if (!v) continue;
      const r = (i / size) | 0;
      const c = i % size;
      drawGoStone(ctx, pad + c * cell, pad + r * cell, v, radius);
    }

    const lm = g.lastMove;
    if (lm >= 0 && g.board[lm]) {
      const x = pad + (lm % size) * cell;
      const y = pad + ((lm / size) | 0) * cell;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(2.1, radius * 0.25), 0, Math.PI * 2);
      ctx.fillStyle = g.board[lm] === GO_BLACK ? "#ff9a9a" : "#d63c45";
      ctx.fill();
    }

    if (
      wq.hover >= 0 &&
      !wq.thinking &&
      !wq.over &&
      g.toMove === GO_BLACK &&
      g.board[wq.hover] === 0 &&
      GO.isLegal(g, wq.hover)
    ) {
      const x = pad + (wq.hover % size) * cell;
      const y = pad + ((wq.hover / size) | 0) * cell;
      drawGoStone(ctx, x, y, GO_BLACK, radius, 0.42);
    }
  }

  function wqStatusText() {
    if (wq.over) {
      if (wq.over.reason === "resign") return "你认输了";
      return "对局结束 · 已数子";
    }
    if (wq.thinking) return "绘梨衣正在思考…";
    if (wq.notice) return wq.notice;
    const g = wq.game;
    if (g.passes === 1) {
      return g.toMove === GO_WHITE ? "你停了一手，等绘梨衣…" : "绘梨衣停了一手，轮到你了";
    }
    return g.toMove === GO_BLACK ? "轮到你落子（黑）" : "绘梨衣回合";
  }

  function wqUpdateUI() {
    if (!els.wqStatus || !wq) return;
    const g = wq.game;
    const notice = !wq.thinking && !wq.over && !!wq.notice;
    const humanWin =
      wq.over && wq.over.reason !== "resign" &&
      ((g.result && g.result.winner === GO_BLACK) ||
        (wq.over.winner === GO_BLACK));
    const warn = notice || (wq.over && !humanWin);
    els.wqStatus.textContent = wqStatusText();
    els.wqStatus.classList.toggle("warn", warn);
    els.wqStatus.classList.toggle("good", !!humanWin);

    els.wqChipBlack.classList.toggle("active", !wq.over && !g.over && g.toMove === GO_BLACK);
    els.wqChipWhite.classList.toggle("active", !wq.over && !g.over && g.toMove === GO_WHITE);

    els.wqInfo.textContent =
      "提子 你 " + g.captures[GO_BLACK] + " · 她 " + g.captures[GO_WHITE];
    els.wqUndo.disabled = wq.thinking || !g.history.length;
    els.wqPass.disabled =
      wq.thinking || !!wq.over || g.over || g.toMove !== GO_BLACK;
    els.wqResign.disabled = wq.thinking || !!wq.over;
    els.wqBoard.style.cursor =
      wq.over || wq.thinking || g.toMove !== GO_BLACK ? "default" : "pointer";

    if (els.wqView) {
      const dbtns = els.wqView.querySelectorAll("[data-wq-diff]");
      for (let i = 0; i < dbtns.length; i++) {
        dbtns[i].classList.toggle("active", dbtns[i].dataset.wqDiff === prefs.wqDiff);
      }
      const sbtns = els.wqView.querySelectorAll("[data-wq-size]");
      for (let i = 0; i < sbtns.length; i++) {
        sbtns[i].classList.toggle("active", Number(sbtns[i].dataset.wqSize) === g.size);
      }
    }
  }

  function wqShowResult() {
    if (!wq.over || !els.wqResult) return;
    const g = wq.game;
    let title = "对局结束";
    let sub = "";
    let humanWin = false;
    if (wq.over.reason === "resign") {
      title = "你认输了";
      sub = "她把棋子轻轻收回棋盒，\n等你休息好了再来。";
    } else {
      const r = g.result || GO.score(g);
      humanWin = r.winner === GO_BLACK;
      title = r.winner === 0 ? "平分秋色" : humanWin ? "你赢了！" : "她赢了这盘";
      const whiteTxt = Number.isInteger(r.white) ? String(r.white) : r.white.toFixed(1);
      sub =
        "黑 " + r.black + " 目 · 白 " + whiteTxt + " 目\n" +
        "（白贴 " + r.komi + " 目，中国规则数子）\n" +
        (humanWin ? "黑棋守住了贴目，赢得漂亮。" : "白棋略胜一筹，再来一盘？");
    }
    els.wqResult.innerHTML =
      '<div class="game-result-card">' +
      '<div class="game-result-title">' + title + "</div>" +
      '<div class="game-result-sub">' + sub + "</div>" +
      '<div class="game-result-actions">' +
      '<button class="result-btn primary" type="button" data-result-action="restart">再来一局</button>' +
      '<button class="result-btn" type="button" data-result-action="menu">返回大厅</button>' +
      "</div></div>";
    els.wqResult.hidden = false;
  }

  function wqHideResult() {
    if (!els.wqResult) return;
    els.wqResult.hidden = true;
    els.wqResult.innerHTML = "";
  }

  function wqSetNotice(text) {
    if (!wq) return;
    const cur = wq;
    cur.notice = text;
    clearTimeout(cur.noticeTimer);
    cur.noticeTimer = setTimeout(function () {
      if (wq !== cur) return;
      cur.notice = "";
      wqUpdateUI();
    }, 2400);
    wqUpdateUI();
  }

  function wqHit(evt) {
    const rect = els.wqBoard.getBoundingClientRect();
    if (!rect.width || !rect.height) return -1;
    const g = wq.game;
    const size = g.size;
    const pad = goPad(size);
    const cell = goCell(size);
    const x = ((evt.clientX - rect.left) / rect.width) * GO_CANVAS;
    const y = ((evt.clientY - rect.top) / rect.height) * GO_CANVAS;
    const c = Math.round((x - pad) / cell);
    const r = Math.round((y - pad) / cell);
    if (r < 0 || r >= size || c < 0 || c >= size) return -1;
    const dx = x - (pad + c * cell);
    const dy = y - (pad + r * cell);
    if (Math.hypot(dx, dy) > cell * 0.64) return -1;
    return r * size + c;
  }

  function wqAfterMove() {
    if (!wq) return;
    const g = wq.game;
    wq.hover = -1;
    wq.notice = "";
    if (g.over) {
      wq.over = g.result || GO.score(g);
      wq.thinking = false;
      wqRender();
      wqUpdateUI();
      wqShowResult();
      return;
    }
    wqRender();
    wqUpdateUI();
    if (g.toMove === GO_WHITE) {
      wqScheduleAI();
    }
  }

  function wqHumanPlay(idx) {
    if (!wq || wq.thinking || wq.over || wq.game.over) return false;
    const g = wq.game;
    if (g.toMove !== GO_BLACK) return false;
    if (idx < 0 || idx >= g.board.length) return false;
    if (g.board[idx] !== 0) return false;
    const res = GO.play(g, idx);
    if (!res.ok) {
      if (res.reason === "ko") wqSetNotice("打劫：这里暂时不能立刻提回");
      else if (res.reason === "suicide") wqSetNotice("这里是禁入点（落子后无气）");
      else wqSetNotice("这里不能落子");
      return false;
    }
    wqAfterMove();
    return true;
  }

  function wqHumanPass() {
    if (!wq || wq.thinking || wq.over || wq.game.over) return false;
    const g = wq.game;
    if (g.toMove !== GO_BLACK) return false;
    GO.pass(g);
    wqAfterMove();
    return true;
  }

  function wqScheduleAI() {
    if (!wq || wq.over || wq.game.over || wq.game.toMove !== GO_WHITE) return;
    clearTimeout(wq.aiTimer);
    const token = ++wq.aiToken;
    const level = prefs.wqDiff;
    wq.thinking = true;
    wqUpdateUI();
    wqRender();
    wq.aiTimer = setTimeout(function () {
      if (!wq || token !== wq.aiToken || wq.over) return;
      const g = wq.game;
      if (g.over || g.toMove !== GO_WHITE) {
        wq.thinking = false;
        wqUpdateUI();
        return;
      }
      let choice = null;
      try {
        choice = GO.chooseMove(g, level);
      } catch (err) {
        console.error("围棋 AI 出错", err);
      }
      if (!wq || token !== wq.aiToken) return;
      wq.thinking = false;
      let res;
      if (!choice || choice.move === -1) {
        res = GO.pass(g);
      } else {
        res = GO.play(g, choice.move);
        if (!res.ok) res = GO.pass(g);
      }
      if (g.over) {
        wq.over = g.result || GO.score(g);
        wq.hover = -1;
        wqRender();
        wqUpdateUI();
        wqShowResult();
      } else {
        wq.hover = -1;
        wqRender();
        wqUpdateUI();
      }
    }, 340);
  }

  function wqOnClick(evt) {
    if (!wq || wq.thinking || wq.over || wq.game.toMove !== GO_BLACK) return;
    const hit = wqHit(evt);
    if (hit < 0) return;
    wqHumanPlay(hit);
  }

  function wqOnMove(evt) {
    if (!wq) return;
    const g = wq.game;
    if (wq.thinking || wq.over || g.toMove !== GO_BLACK) {
      if (wq.hover !== -1) {
        wq.hover = -1;
        wqRender();
      }
      return;
    }
    const hit = wqHit(evt);
    const next = hit >= 0 && g.board[hit] === 0 && hit !== g.ko && GO.isLegal(g, hit) ? hit : -1;
    if (next !== wq.hover) {
      wq.hover = next;
      wqRender();
    }
  }

  function wqOnLeave() {
    if (!wq || wq.hover === -1) return;
    wq.hover = -1;
    wqRender();
  }

  function wqNewGame() {
    if (wq) {
      clearTimeout(wq.aiTimer);
      clearTimeout(wq.noticeTimer);
      wq.aiToken++;
    }
    wq = freshWeiqi();
    wqHideResult();
    wqRender();
    wqUpdateUI();
  }

  function wqSetSize(size) {
    size = Number(size);
    if ([9, 13, 19].indexOf(size) < 0) return;
    if (size === (wq ? wq.game.size : prefs.wqSize)) return;
    prefs.wqSize = size;
    savePrefs();
    wqNewGame();
  }

  function wqUndo() {
    if (!wq || wq.thinking || !wq.game.history.length) return;
    clearTimeout(wq.aiTimer);
    clearTimeout(wq.noticeTimer);
    wq.aiToken++;
    wq.over = null;
    wq.notice = "";
    wq.hover = -1;
    wqHideResult();
    const g = wq.game;
    let popped = 0;
    while (g.history.length) {
      if (!GO.undo(g)) break;
      popped++;
      if (g.toMove === GO_BLACK) break;
    }
    wqRender();
    wqUpdateUI();
  }

  function wqResign() {
    if (!wq || wq.thinking || wq.over || wq.game.over) return;
    if (!window.confirm("确定要向绘梨衣认输吗？")) return;
    clearTimeout(wq.aiTimer);
    wq.aiToken++;
    wq.thinking = false;
    wq.over = { winner: GO_WHITE, reason: "resign" };
    wq.hover = -1;
    wqRender();
    wqUpdateUI();
    wqShowResult();
  }

  /* ================================================================== */
  /* 弹层与菜单                                                          */
  /* ================================================================== */

  function showRules(which) {
    const r = RULES[which];
    if (!r || !els.gameRules) return;
    els.rulesTitle.textContent = r.title;
    els.rulesBody.innerHTML = r.html;
    els.gameRules.hidden = false;
  }

  function hideRules() {
    if (els.gameRules) els.gameRules.hidden = true;
  }

  function showMenu() {
    ui.view = "menu";
    hideRules();
    if (els.gamesMenu) els.gamesMenu.hidden = false;
    if (els.xqView) els.xqView.hidden = true;
    if (els.wqView) els.wqView.hidden = true;
    if (els.gamesTitle) els.gamesTitle.textContent = "和绘梨衣对弈";
    if (els.gamesSub) els.gamesSub.textContent = "挑一盘，落子无悔";
    if (els.gamesShell) els.gamesShell.scrollTop = 0;
  }

  function openGame(which) {
    if (which !== "xiangqi" && which !== "weiqi") return;
    ui.view = which;
    hideRules();
    if (els.gamesMenu) els.gamesMenu.hidden = true;
    if (els.xqView) els.xqView.hidden = which !== "xiangqi";
    if (els.wqView) els.wqView.hidden = which !== "weiqi";
    if (els.gamesTitle) els.gamesTitle.textContent = "和绘梨衣对弈";
    if (els.gamesSub) {
      els.gamesSub.textContent =
        which === "xiangqi" ? "楚河汉界 · 你执红先走" : "黑白之间 · 你执黑先行";
    }
    if (els.gamesShell) els.gamesShell.scrollTop = 0;
    if (which === "xiangqi") {
      xqRender();
      xqUpdateUI();
    } else {
      wqRender();
      wqUpdateUI();
    }
  }

  function openGames() {
    if (!els.games) return;
    if (document.activeElement && typeof document.activeElement.blur === "function") {
      try {
        document.activeElement.blur();
      } catch (e) {}
    }
    els.games.hidden = false;
    showMenu();
  }

  function closeGames() {
    if (!els.games) return;
    if (!els.games.hidden) els.games.hidden = true;
    hideRules();
  }

  /* ================================================================== */
  /* 事件绑定                                                            */
  /* ================================================================== */

  function bindEvents() {
    // 顶部入口
    const btnGames = $("btn-games");
    if (btnGames) btnGames.addEventListener("click", openGames);
    if (els.gamesClose) els.gamesClose.addEventListener("click", closeGames);
    if (els.games) {
      els.games.addEventListener("click", function (evt) {
        if (evt.target === els.games) closeGames();
      });
    }

    // 菜单卡片
    if (els.gamesMenu) {
      els.gamesMenu.addEventListener("click", function (evt) {
        const card = evt.target.closest ? evt.target.closest(".game-card") : null;
        if (!card) return;
        openGame(card.dataset.game);
      });
    }

    // 返回大厅
    const xqBack = $("xiangqi-back");
    if (xqBack) xqBack.addEventListener("click", showMenu);
    const wqBack = $("weiqi-back");
    if (wqBack) wqBack.addEventListener("click", showMenu);

    // 中国象棋
    if (els.xqBoard) els.xqBoard.addEventListener("click", xqOnClick);
    if (els.xqNew) els.xqNew.addEventListener("click", xqNewGame);
    if (els.xqUndo) els.xqUndo.addEventListener("click", xqUndo);
    if (els.xqResign) els.xqResign.addEventListener("click", xqResign);
    if (els.xqRulesBtn) {
      els.xqRulesBtn.addEventListener("click", function () {
        showRules("xiangqi");
      });
    }
    if (els.xqResult) {
      els.xqResult.addEventListener("click", function (evt) {
        const btn = evt.target.closest ? evt.target.closest("[data-result-action]") : null;
        if (!btn) return;
        if (btn.dataset.resultAction === "restart") xqNewGame();
        else if (btn.dataset.resultAction === "menu") showMenu();
      });
    }
    if (els.xqView) {
      els.xqView.addEventListener("click", function (evt) {
        const btn = evt.target.closest ? evt.target.closest("[data-xq-diff]") : null;
        if (!btn) return;
        prefs.xqDiff = btn.dataset.xqDiff;
        savePrefs();
        xqUpdateUI();
      });
    }

    // 围棋
    if (els.wqBoard) {
      els.wqBoard.addEventListener("click", wqOnClick);
      els.wqBoard.addEventListener("pointermove", wqOnMove);
      els.wqBoard.addEventListener("pointerleave", wqOnLeave);
    }
    if (els.wqNew) els.wqNew.addEventListener("click", wqNewGame);
    if (els.wqUndo) els.wqUndo.addEventListener("click", wqUndo);
    if (els.wqPass) els.wqPass.addEventListener("click", wqHumanPass);
    if (els.wqResign) els.wqResign.addEventListener("click", wqResign);
    if (els.wqRulesBtn) {
      els.wqRulesBtn.addEventListener("click", function () {
        showRules("weiqi");
      });
    }
    if (els.wqResult) {
      els.wqResult.addEventListener("click", function (evt) {
        const btn = evt.target.closest ? evt.target.closest("[data-result-action]") : null;
        if (!btn) return;
        if (btn.dataset.resultAction === "restart") wqNewGame();
        else if (btn.dataset.resultAction === "menu") showMenu();
      });
    }
    if (els.wqView) {
      els.wqView.addEventListener("click", function (evt) {
        const dbtn = evt.target.closest ? evt.target.closest("[data-wq-diff]") : null;
        if (dbtn) {
          prefs.wqDiff = dbtn.dataset.wqDiff;
          savePrefs();
          wqUpdateUI();
          return;
        }
        const sbtn = evt.target.closest ? evt.target.closest("[data-wq-size]") : null;
        if (sbtn) wqSetSize(Number(sbtn.dataset.wqSize));
      });
    }

    // 规则浮层
    if (els.rulesClose) els.rulesClose.addEventListener("click", hideRules);
    if (els.gameRules) {
      els.gameRules.addEventListener("click", function (evt) {
        if (evt.target === els.gameRules) hideRules();
      });
    }

    // 键盘：Escape 逐层关闭（捕获阶段，优先于聊天窗快捷键）
    document.addEventListener(
      "keydown",
      function (evt) {
        if (!els.games || els.games.hidden) return;
        if (evt.key === "Escape") {
          evt.preventDefault();
          evt.stopImmediatePropagation();
          if (els.gameRules && !els.gameRules.hidden) hideRules();
          else if (ui.view !== "menu") showMenu();
          else closeGames();
        }
      },
      true
    );
  }

  function cacheEls() {
    [
      "games", "games-shell", "games-title", "games-sub", "games-close", "games-menu",
      "xiangqi-view", "weiqi-view",
      "xq-board", "xq-status", "xq-chip-red", "xq-chip-black", "xq-result",
      "xq-new", "xq-undo", "xq-resign", "xq-rules-btn",
      "wq-board", "wq-status", "wq-chip-black", "wq-chip-white", "wq-result",
      "wq-info", "wq-new", "wq-undo", "wq-pass", "wq-resign", "wq-rules-btn",
      "game-rules", "rules-title", "rules-body", "rules-close",
    ].forEach(function (id) {
      els[id.replace(/-([a-z])/g, function (_, ch) {
        return ch.toUpperCase();
      })] = $(id);
    });
    els.xqView = $("xiangqi-view");
    els.wqView = $("weiqi-view");
    els.xqRulesBtn = $("xq-rules-btn");
    els.wqRulesBtn = $("wq-rules-btn");
    els.btnGames = $("btn-games");
  }

  function init() {
    cacheEls();
    if (!els.games) return;
    loadPrefs();
    xq = freshXiangqi();
    wq = freshWeiqi();
    bindEvents();
    xqRender();
    wqRender();
    xqUpdateUI();
    wqUpdateUI();

    // 调试入口（供自动化测试和排查使用）
    window.__eriGames = {
      open: openGames,
      close: closeGames,
      showMenu: showMenu,
      openGame: openGame,
      showRules: showRules,
      hideRules: hideRules,
      prefs: function () {
        return prefs;
      },
      xiangqi: {
        state: function () { return xq; },
        newGame: xqNewGame,
        undo: xqUndo,
        resign: xqResign,
        render: xqRender,
        humanMove: function (from, to) {
          if (!xq || xq.thinking || xq.over || xq.turn !== xq.human) return false;
          return xqHumanMove(from * 128 + to);
        },
      },
      weiqi: {
        state: function () { return wq; },
        newGame: wqNewGame,
        undo: wqUndo,
        pass: wqHumanPass,
        resign: wqResign,
        render: wqRender,
        play: wqHumanPlay,
        setSize: wqSetSize,
      },
    };

    // 支持 ?panel=games 直接打开对弈（可选 &game=xiangqi|weiqi）
    setTimeout(function () {
      try {
        const params = new URLSearchParams(location.search);
        if (params.get("panel") === "games") {
          openGames();
          const g = params.get("game");
          if (g === "xiangqi" || g === "weiqi") openGame(g);
        }
      } catch (e) {}
    }, 900);
  }

  init();
})();
