"use strict";

const BASE = "http://127.0.0.1:8890";
const query = new URLSearchParams(window.location.search);
const DEMO_MODE = query.get("demo") === "1";
const AUTOSTART = query.get("autostart") === "1";
const NAME_ONLY = /^[绘惠慧][梨里][衣依伊][啊呀]?$/u;
const LOOK_REQUEST = /^(?:[绘惠慧][梨里][衣依伊][啊呀]?)?(?:你)?看(?:这里|这儿|这边|我)$/u;

const els = {
  room: document.getElementById("room"),
  rig: document.getElementById("rig"),
  rigBody: document.getElementById("rig-body"),
  rigHead: document.getElementById("rig-head"),
  rigMouth: document.getElementById("rig-mouth"),
  rigSmile: document.getElementById("rig-smile"),
  lidLeft: document.getElementById("rig-lid-left"),
  lidRight: document.getElementById("rig-lid-right"),
  badge: document.getElementById("live2d-badge"),
  glow: document.getElementById("glow"),
  cameraCard: document.getElementById("camera-card"),
  cameraPreview: document.getElementById("camera-preview"),
  cameraPlaceholder: document.getElementById("camera-placeholder"),
  cameraLabel: document.getElementById("camera-label"),
  cameraBtn: document.getElementById("camera-btn"),
  demoBtn: document.getElementById("demo-btn"),
  actionSelect: document.getElementById("action-select"),
  status: document.getElementById("status"),
  dot: document.getElementById("dot"),
  userLine: document.getElementById("user-line"),
  replyLine: document.getElementById("reply-line"),
  hint: document.getElementById("hint"),
  hangup: document.getElementById("hangup"),
  fullscreenBtn: document.getElementById("fullscreen-btn"),
  startOverlay: document.getElementById("startoverlay"),
  startBtn: document.getElementById("startbtn"),
};

const STATUS_TEXT = {
  idle: "空闲",
  loading: "正在准备…",
  listening: "在听你说",
  thinking: "在想…",
  speaking: "说话中",
  stopped: "已结束",
  error: "出错了",
  waiting: "等待服务",
};

const character = new EriCharacter({
  rig: els.rig,
  rigBody: els.rigBody,
  rigHead: els.rigHead,
  mouthOverlay: els.rigMouth,
  smileOverlay: els.rigSmile,
  lidLeft: els.lidLeft,
  lidRight: els.lidRight,
});

let modelFailed = false;
const voice = {
  startRequested: false,
  startToken: 0,
  startPromise: null,
  starting: false,
  stopping: false,
  mouthTarget: 0,
  lastStateAt: 0,
  lastStatus: "",
  phaseSince: 0,
  restartTimer: null,
  restartAttempt: 0,
  errorStreak: 0,
  lastActionId: "",
};

let greeted = false;
let faceSeenFrom = null;
let lastFaceSample = 0;

function greetWhenFaceIsStable(result) {
  if (greeted || voice.stopping) return;
  if (!result.hasFace || result.held) {
    faceSeenFrom = null;
    return;
  }
  const now = performance.now();
  if (faceSeenFrom === null || now - lastFaceSample > 250) faceSeenFrom = now;
  lastFaceSample = now;
  if (now - faceSeenFrom >= 400) greeted = character.playReaction("greet");
}

const perception = typeof window.EriCameraPerception === "function"
  ? new window.EriCameraPerception({
      video: els.cameraPreview,
      fps: 12,
      onPerception(result) {
        if (!result) return;
        greetWhenFaceIsStable(result);
        if (!result.hasFace) {
          // 感知丢脸后立即把控制权交回鼠标，避免角色停在最后一个摄像头姿态。
          els.cameraLabel.textContent = "本机画面 · 未识别";
          sendCameraContext(result, true);
          character.setLook(0, 0, 0, "mouse");
          return;
        }
        els.cameraLabel.textContent = "本机画面 · 已识别";
        sendCameraContext(result, true);
        character.setLook(result.yaw, result.pitch, result.roll, "camera");
      },
    })
  : null;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchWithTimeout(url, options = {}, timeout = 1500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

const cameraContext = { lastAt: 0, lastKey: "" };

function sendCameraContext(result, enabled = true) {
  const hasFace = Boolean(enabled && result && result.hasFace);
  const yaw = Number(result && result.yaw) || 0;
  const direction = !hasFace ? "center" : yaw < -0.25 ? "left" : yaw > 0.25 ? "right" : "center";
  const payload = {
    enabled: Boolean(enabled),
    hasFace,
    direction,
    blink: Boolean(hasFace && result && result.blink),
  };
  const key = JSON.stringify(payload);
  const now = performance.now();
  // 方向改变立即发送；同一状态最多每 4 秒续一次，避免把每帧数据变成请求洪水。
  if (key === cameraContext.lastKey && now - cameraContext.lastAt < 4000) return;
  if (now - cameraContext.lastAt < 900) return;
  cameraContext.lastAt = now;
  cameraContext.lastKey = key;
  try {
    fetch(BASE + "/camera-context", {
      method: "POST",
      cache: "no-store",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).catch(() => {});
  } catch {}
}

/* -------------------------------------------------------------------- */
/* 状态提示                                                              */
/* -------------------------------------------------------------------- */

let connected = false;
let failures = 0;
let polling = false;
let demoHintShown = false;
let demoMouthUntil = 0;

function setHint(text) {
  if (els.hint.textContent !== text) els.hint.textContent = text;
}

function clearVoiceRestart() {
  if (voice.restartTimer) {
    clearTimeout(voice.restartTimer);
    voice.restartTimer = null;
  }
}

function scheduleVoiceRestart(reason, { delay, stopWorker = false } = {}) {
  if (DEMO_MODE || !voice.startRequested || voice.stopping || voice.starting || voice.restartTimer) return;
  const backoff = Math.min(8000, 900 * Math.pow(2, Math.min(voice.restartAttempt, 3)));
  voice.restartAttempt += 1;
  setHint(reason);
  voice.restartTimer = setTimeout(async () => {
    if (stopWorker) await stopVoice();
    voice.restartTimer = null;
    if (!voice.startRequested || voice.stopping) return;
    startVoice();
  }, delay ?? backoff);
}

function setStatus(status, level) {
  const label = STATUS_TEXT[status] || status || "空闲";
  els.status.textContent = label;
  els.dot.className =
    "dot" + (status === "speaking" ? " live" : status === "thinking" || status === "loading" ? " think" : "");
  els.glow.style.opacity = String(0.42 + Math.min(0.5, (Number(level) || 0) * 0.5));
}

function reactToVoiceTurn(state, status, previousStatus) {
  if (!voice.startRequested || voice.stopping || !state?.running || state.asr_ready === false) return;
  if (status !== "thinking" && status !== "speaking") return;
  const action = state.action;
  if (action && typeof action.id === "string") {
    if (voice.lastActionId !== action.id && character.playReaction(action.name)) {
      voice.lastActionId = action.id;
    }
    return;
  }
  // 快速回复可能在两次轮询之间跨过 thinking。
  const newTurn = (status === "thinking" && previousStatus !== "thinking") ||
    (status === "speaking" && previousStatus === "listening");
  if (!newTurn || typeof state.user !== "string") return;
  const utterance = state.user.replace(/[\p{P}\s]+/gu, "");
  if (!utterance) return;
  const asksForAttention = NAME_ONLY.test(utterance) || LOOK_REQUEST.test(utterance);
  character.playReaction(asksForAttention ? "attention" : "nod");
}

function render(state) {
  connected = true;
  failures = 0;
  voice.lastStateAt = performance.now();
  const status = (state && state.status) || "idle";
  const now = performance.now();
  const previousStatus = voice.lastStatus;
  if (previousStatus !== status) voice.phaseSince = now;
  voice.lastStatus = status;
  if (status === "error") voice.errorStreak += 1;
  else if (status !== "thinking" && status !== "speaking") voice.errorStreak = 0;
  const level = Math.max(0, Math.min(1, Number(state && state.level) || 0));
  const asrReady = !state || state.asr_ready !== false;
  let displayStatus = status;
  if (!asrReady && (status === "loading" || status === "listening")) displayStatus = "loading";
  if (!voice.startRequested && status === "stopped" && !voice.stopping) displayStatus = "idle";
  setStatus(displayStatus, level);
  character.setConversationPhase(voice.startRequested ? displayStatus : "idle");

  if (state && state.user) els.userLine.textContent = "你：" + state.user;
  if (state && state.reply) els.replyLine.textContent = state.reply;
  else if (status === "thinking" && previousStatus !== "thinking") els.replyLine.textContent = "";
  reactToVoiceTurn(state, status, previousStatus);

  const mouthTarget = status === "speaking" ? level : 0;
  voice.mouthTarget = mouthTarget;
  character.setMouth(mouthTarget);

  if (!asrReady) setHint("正在准备识别模型，请稍候…");
  else if (status === "listening") setHint("说话就行，她听完会接话");
  else if (status === "speaking") setHint("她说话时你开口，她会停下来");
  else if (status === "thinking") setHint("她在想怎么回你");
  else if (status === "loading") setHint("正在准备语音服务…");
  else if (status === "error") setHint((state && state.reply) || "语音服务暂时出错，正在恢复…");
  else if (status === "stopped" && !voice.startRequested) setHint("点「开始通话」连接语音服务");
  else if (status === "stopped") setHint("通话已结束");
  else setHint(connected ? "" : "等待语音服务…");

  if (voice.startRequested && !voice.starting && !voice.stopping && !state.running &&
      (status === "stopped" || status === "idle" || (status === "error" && voice.errorStreak >= 2))) {
    scheduleVoiceRestart(
      status === "error" ? "这一轮没有完成，正在重新连接语音服务…" : "语音服务已停止，正在自动恢复…",
    );
  }
  // thinking/speaking 长时间没有回到 listening，通常是 TTS/LLM worker 卡住。
  // 只在回复阶段触发，避免用户安静等待时误重启麦克风。
  const phaseAge = voice.phaseSince ? now - voice.phaseSince : 0;
  if (voice.startRequested && !voice.starting && !voice.stopping && state.running &&
      (status === "thinking" || status === "speaking") && phaseAge > 20000) {
    scheduleVoiceRestart("回复超时，正在重新连接语音服务…", { delay: 250, stopWorker: true });
  }
}

function renderOffline() {
  connected = false;
  character.setConversationPhase("idle");
  character.setMouth(0);
  voice.mouthTarget = 0;
  if (voice.startRequested) {
    setStatus("waiting", 0);
    setHint("语音服务未启动或暂时掉线，正在自动重试…");
    scheduleVoiceRestart("语音服务未响应，正在自动重试…");
  } else {
    setStatus("idle", 0);
    setHint("语音服务未运行：角色、摄像头和全屏仍可演示");
  }
}

function renderDemo() {
  setStatus("idle", 0);
  if (!demoHintShown) {
    demoHintShown = true;
    setHint("演示模式：不连接语音服务，点「口型预览」看张嘴");
  }
}

async function getState() {
  const response = await fetchWithTimeout(BASE + "/state", { cache: "no-store" }, 1500);
  if (!response.ok) throw new Error("bad status");
  return response.json();
}

async function tick() {
  if (DEMO_MODE) {
    renderDemo();
    return;
  }
  if (polling || voice.starting || voice.stopping) return;
  const token = voice.startToken;
  polling = true;
  try {
    const state = await getState();
    if (token === voice.startToken && !voice.stopping) render(state);
  } catch {
    if (token === voice.startToken && !voice.stopping) {
      failures += 1;
      if (failures >= 2) renderOffline();
    }
  } finally {
    polling = false;
  }
}

async function pollVoiceState() {
  await tick();
  if (!voice.stopping) {
    setTimeout(pollVoiceState, voice.lastStatus === "speaking" ? 85 : 235);
  }
}

/* -------------------------------------------------------------------- */
/* 摄像头                                                                */
/* -------------------------------------------------------------------- */

const camera = { stream: null, token: 0, pending: false };

function stopTracks(stream) {
  try {
    for (const track of (stream && stream.getTracks && stream.getTracks()) || []) track.stop();
  } catch {}
}

function cameraErrorMessage(error) {
  const name = error && error.name;
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "权限被拒绝 · Windows 设置 → 隐私 → 摄像头";
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") return "未检测到可用摄像头";
  if (name === "NotReadableError") return "摄像头被其他程序占用";
  return "摄像头不可用" + (name ? "（" + name + "）" : "");
}

function setCameraUi(state, message) {
  const live = state === "live";
  els.cameraCard.classList.toggle("is-live", live);
  els.cameraCard.classList.toggle("is-denied", state === "denied");
  els.cameraPreview.classList.toggle("hidden", !live);
  els.cameraPlaceholder.classList.toggle("hidden", live);
  els.cameraLabel.textContent = live ? "本机画面" : "";
  els.cameraBtn.textContent = live ? "关闭摄像头" : "摄像头";
  els.cameraBtn.setAttribute("aria-pressed", live ? "true" : "false");

  const title = els.cameraPlaceholder.querySelector(".camera-placeholder-title");
  const desc = els.cameraPlaceholder.querySelector(".camera-placeholder-hint");
  if (state === "denied") {
    if (title) title.textContent = "摄像头不可用";
    if (desc) desc.textContent = message || "请检查系统摄像头权限";
  } else if (state === "requesting") {
    if (title) title.textContent = "正在请求摄像头…";
    if (desc) desc.textContent = "请在系统弹窗中允许访问";
  } else {
    if (title) title.textContent = "摄像头未开启";
    if (desc) desc.textContent = "点上方「摄像头」或按 C";
  }
}

function disableCamera() {
  faceSeenFrom = null;
  sendCameraContext({ hasFace: false }, false);
  if (perception) perception.stop();
  camera.token += 1;
  camera.pending = false;
  stopTracks(camera.stream);
  camera.stream = null;
  if (els.cameraPreview.srcObject) {
    try {
      els.cameraPreview.srcObject = null;
    } catch {}
  }
  setCameraUi("idle");
  setHint("摄像头已关闭");
}

async function enableCamera() {
  if (camera.pending) return;
  if (camera.stream) {
    disableCamera();
    return;
  }
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
    setCameraUi("denied", "此环境不支持摄像头");
    return;
  }

  const token = ++camera.token;
  camera.pending = true;
  setCameraUi("requesting");

  let request;
  try {
    request = navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
      audio: false,
    });
  } catch (error) {
    camera.pending = false;
    setCameraUi("denied", cameraErrorMessage(error));
    return;
  }

  // 超时后迟到的流必须主动关闭，否则摄像头指示灯会一直亮
  request
    .then((stream) => {
      if (token !== camera.token) stopTracks(stream);
    })
    .catch(() => {});

  let stream;
  try {
    stream = await Promise.race([
      request,
      new Promise((_, reject) => {
        setTimeout(() => reject(Object.assign(new Error("camera timeout"), { name: "TimeoutError" })), 8000);
      }),
    ]);
  } catch (error) {
    camera.pending = false;
    if (token !== camera.token) return;
    const message = error && error.name === "TimeoutError" ? "摄像头响应超时" : cameraErrorMessage(error);
    setCameraUi("denied", message);
    setHint("摄像头不可用：" + message);
    return;
  }

  camera.pending = false;
  if (token !== camera.token) {
    stopTracks(stream);
    return;
  }

  camera.stream = stream;
  els.cameraPreview.srcObject = stream;
  for (const track of stream.getVideoTracks ? stream.getVideoTracks() : []) {
    try {
      track.addEventListener("ended", () => {
        if (camera.stream === stream) disableCamera();
      });
    } catch {}
  }
  try {
    await els.cameraPreview.play();
  } catch {}
  if (token !== camera.token) return;
  setCameraUi("live");
  if (perception) perception.start(els.cameraPreview);
  if (!voice.startRequested) setHint("摄像头已连接；鼠标移动可以带动她看向你");
}

/* -------------------------------------------------------------------- */
/* 全屏                                                                  */
/* -------------------------------------------------------------------- */

let fullscreenActive = false;

function applyFullscreen(active) {
  fullscreenActive = Boolean(active) || Boolean(document.fullscreenElement);
  document.documentElement.classList.toggle("is-fullscreen", fullscreenActive);
  els.fullscreenBtn.textContent = fullscreenActive ? "退出全屏" : "全屏";
  els.fullscreenBtn.title = fullscreenActive ? "退出全屏（Esc）" : "进入全屏（F）";
  els.fullscreenBtn.setAttribute("aria-pressed", fullscreenActive ? "true" : "false");
}

async function toggleFullscreen() {
  try {
    if (window.eriCall && typeof window.eriCall.toggleFullscreen === "function") {
      applyFullscreen(await window.eriCall.toggleFullscreen());
      return;
    }
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch (error) {
    setHint("全屏切换失败：" + ((error && error.message) || error));
  }
}

async function exitFullscreen() {
  try {
    if (window.eriCall && typeof window.eriCall.exitFullscreen === "function") {
      applyFullscreen(await window.eriCall.exitFullscreen());
      return;
    }
    if (document.fullscreenElement) await document.exitFullscreen();
  } catch {}
}

/* -------------------------------------------------------------------- */
/* 交互                                                                  */
/* -------------------------------------------------------------------- */

function normalizeLook(event) {
  if (perception && perception.isTracking()) return;
  if (event.target instanceof Element && event.target.closest(".topbar, .camera-card, .startoverlay")) return;
  const rect = els.room.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  // 半身 V2 的眼睛位于画布高度约 36%。
  const y = (event.clientY - rect.top - rect.height * 0.358) / (rect.height * 0.5);
  character.setLook(Math.max(-1, Math.min(1, x)), Math.max(-1, Math.min(1, y)), 0, "mouse");
}

async function stopVoice() {
  if (DEMO_MODE) return true;
  let stopped = false;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetchWithTimeout(BASE + "/stop", {
        method: "POST",
        cache: "no-store",
        keepalive: true,
      }, 1200);
      if (response.ok) {
        stopped = true;
        break;
      }
    } catch {}
    await sleep(180);
  }
  return stopped;
}

async function startVoice() {
  if (DEMO_MODE || voice.stopping) return false;
  if (voice.startPromise) return voice.startPromise;
  voice.startRequested = true;
  const token = ++voice.startToken;
  voice.starting = true;
  setStatus("loading", 0);
  els.status.textContent = "正在连接…";
  setHint("正在连接语音服务…");

  const promise = (async () => {
    let attempt = 0;
    while (voice.startRequested && !voice.stopping && token === voice.startToken) {
      attempt += 1;
      try {
        const response = await fetchWithTimeout(BASE + "/start", {
          method: "POST",
          cache: "no-store",
          body: JSON.stringify({ video_actions: !character.reducedMotion && !modelFailed }),
        }, 1800);
        if (response.ok) {
          const payload = await response.json().catch(() => null);
          if (!voice.startRequested || voice.stopping || token !== voice.startToken) {
            await stopVoice();
            return false;
          }
          if (payload?.stop_pending) {
            await sleep(100);
            continue;
          }
          if (payload?.started === false && payload.running === false) {
            throw new Error("call worker did not start");
          }
          voice.restartAttempt = 0;
          voice.errorStreak = 0;
          if (payload?.running && payload.status) render(payload);
          else setHint("语音服务已连接，等待识别…");
          return true;
        }
      } catch {}
      if (attempt === 2) setHint("语音服务未启动，正在等待…");
      else if (attempt % 8 === 0) setHint("语音服务仍未就绪，继续重试…");
      await sleep(Math.min(1500, 150 * 2 ** Math.min(attempt - 1, 4)));
    }
    return false;
  })();

  voice.startPromise = promise;
  try {
    return await promise;
  } finally {
    voice.starting = false;
    voice.startPromise = null;
    if (voice.startRequested && !voice.stopping) tick();
  }
}

async function hangup() {
  if (voice.stopping) return;
  voice.stopping = true;
  clearVoiceRestart();
  voice.startRequested = false;
  voice.startToken += 1;
  els.hangup.disabled = true;
  els.hangup.textContent = "挂断中…";
  disableCamera();
  character.destroy();
  await stopVoice();
  if (window.eriCall && typeof window.eriCall.close === "function") {
    try {
      await window.eriCall.close();
      return;
    } catch {}
  }
  window.close();
}

function begin() {
  els.startBtn.addEventListener("click", () => {
    els.startBtn.disabled = true;
    els.startBtn.textContent = "正在开始…";
    els.startOverlay.classList.add("hidden");
    voice.startRequested = true;
    startVoice();
    if (!camera.stream) enableCamera();
  });
  if (AUTOSTART) els.startBtn.click();
}

function startDemoMouthPreview() {
  if (!DEMO_MODE) return;
  els.demoBtn.hidden = false;
  els.demoBtn.addEventListener("click", () => {
    demoMouthUntil = performance.now() + 4500;
    els.demoBtn.disabled = true;
    setHint("演示口型：张嘴 / 闭合循环");
  });
  setInterval(() => {
    const now = performance.now();
    if (now < demoMouthUntil) {
      character.setMouth(0.12 + 0.88 * Math.abs(Math.sin(now / 95)));
      return;
    }
    if (demoMouthUntil) {
      demoMouthUntil = 0;
      character.setMouth(0);
      els.demoBtn.disabled = false;
      setHint("演示模式：不连接语音服务，点「口型预览」看张嘴");
    }
  }, 70);
}

/* -------------------------------------------------------------------- */
/* 事件绑定                                                              */
/* -------------------------------------------------------------------- */

els.hangup.addEventListener("click", hangup);
els.fullscreenBtn.addEventListener("click", toggleFullscreen);
els.cameraBtn.addEventListener("click", enableCamera);
els.actionSelect.addEventListener("change", () => {
  const name = els.actionSelect.value;
  els.actionSelect.value = "";
  if (name) character.playReaction(name);
});
window.addEventListener("pointermove", normalizeLook, { passive: true });

window.addEventListener("keydown", (event) => {
  const key = String(event.key || "").toLowerCase();
  if (key === "escape") {
    if (fullscreenActive) {
      event.preventDefault();
      exitFullscreen();
    }
    return;
  }
  if (key === "f") {
    event.preventDefault();
    toggleFullscreen();
  } else if (key === "c") {
    event.preventDefault();
    enableCamera();
  }
});

document.addEventListener("fullscreenchange", () => {
  applyFullscreen(Boolean(document.fullscreenElement));
});

if (window.eriCall && typeof window.eriCall.onFullscreenChange === "function") {
  window.eriCall.onFullscreenChange((active) => applyFullscreen(active));
}
if (window.eriCall && typeof window.eriCall.isFullscreen === "function") {
  window.eriCall.isFullscreen().then(applyFullscreen).catch(() => {});
}

window.addEventListener("beforeunload", () => {
  const needsStop = !voice.stopping && voice.startRequested && !DEMO_MODE;
  voice.stopping = true;
  clearVoiceRestart();
  voice.startRequested = false;
  voice.startToken += 1;
  disableCamera();
  character.destroy();
  if (needsStop) {
    fetch(BASE + "/stop", { method: "POST", keepalive: true }).catch(() => {});
  }
});

/* -------------------------------------------------------------------- */
/* 启动                                                                  */
/* -------------------------------------------------------------------- */

if (DEMO_MODE) {
  els.startOverlay.classList.remove("hidden");
  const desc = els.startOverlay.querySelector(".startdesc");
  if (desc) desc.textContent = "演示模式：不连接语音服务，点开始后可直接展示角色与摄像头";
  els.demoBtn.hidden = false;
}

pollVoiceState();
begin();
startDemoMouthPreview();
character.start().then(() => {
  els.badge.classList.add("hidden");
  els.actionSelect.disabled = !character.supportsReactions();
}).catch((error) => {
  modelFailed = true;
  els.badge.textContent = "半身 V2 加载失败";
  els.badge.title = String((error && error.message) || error);
});

window.__eriCallDebug = {
  character,
  mode: () => character.getDebugState(),
  rig: () => character.getDebugState(),
  setLook: (x, y, roll = 0, source = "mouse") => character.setLook(x, y, roll, source),
  setMouth: (value) => character.setMouth(value),
  forceBlink: (progress) => character.forceBlink(progress),
  holdBlink: (progress) => character.holdBlink(progress),
  toggleFullscreen,
  toggleCamera: enableCamera,
  disableCamera: () => disableCamera(),
  perception: perception ? {
    state: () => perception.getState(),
    start: () => perception.start(els.cameraPreview),
    stop: () => perception.stop(),
    analyzeFrame: (source) => perception.analyzeFrame(source),
  } : null,
  voice: {
    state: () => ({
      startRequested: voice.startRequested,
      starting: voice.starting,
      stopping: voice.stopping,
      status: voice.lastStatus,
      mouth: character.mouth,
      mouthTarget: voice.mouthTarget,
    }),
    start: startVoice,
    stop: stopVoice,
  },
  cameraState: () => ({
    pending: camera.pending,
    hasStream: Boolean(camera.stream),
    width: els.cameraPreview.videoWidth,
    height: els.cameraPreview.videoHeight,
    label: els.cameraLabel.textContent,
    perception: perception ? perception.getState() : null,
  }),
  isFullscreen: () => fullscreenActive,
  applyFullscreen,
  setStatus,
};
