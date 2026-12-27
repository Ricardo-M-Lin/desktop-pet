const path = require("node:path");
const http = require("node:http");
const fs = require("node:fs");
const { app, BrowserWindow, Menu, screen, dialog, protocol } = require("electron");
const { CALL_SERVER_PORT, ensureCallServer } = require("./lib/call-service.cjs");

protocol.registerSchemesAsPrivileged([
  {
    scheme: "eri",
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
]);
// The development Electron bundle is inside a user workspace whose Windows
// ACL does not grant AppContainer read access. Keep the renderer unsandboxed
// so the local prototype can start without changing system ACLs.
function isWritableDir(directory) {
  try {
    fs.mkdirSync(directory, { recursive: true });
    fs.accessSync(directory, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

// 便携模式只认「exe 同级（或开发根目录）的 portable.txt」，并且 data 目录必须可写。
// 安装版不再附带 portable.txt / demo-mode.txt，避免把设置写进 Program Files。
function detectPortableRoot() {
  const exeDir = path.dirname(process.execPath);
  const candidates = [];
  if (process.env.PORTABLE_EXECUTABLE_DIR) candidates.push(process.env.PORTABLE_EXECUTABLE_DIR);
  candidates.push(exeDir);
  if (!app.isPackaged) candidates.push(path.resolve(__dirname, ".."));
  for (const candidate of candidates) {
    try {
      if (!fs.existsSync(path.join(candidate, "portable.txt"))) continue;
      if (!isWritableDir(path.join(candidate, "data"))) continue;
      return candidate;
    } catch {}
  }
  return null;
}

try {
  const portableRoot = detectPortableRoot();
  if (portableRoot) {
    const dataDir = path.join(portableRoot, "data");
    app.setPath("userData", dataDir);
    process.env.ERI_MEMORY_DIR = path.join(dataDir, "识海");
    process.env.ERI_PORTABLE = "1";
  }
} catch {}

try {
  const demoMarkers = [path.join(path.dirname(process.execPath), "demo-mode.txt")];
  if (!app.isPackaged) demoMarkers.push(path.resolve(__dirname, "..", "demo-mode.txt"));
  if (demoMarkers.some((file) => fs.existsSync(file))) process.env.ERI_DEMO_MODE = "1";
} catch {}

app.commandLine.appendSwitch("no-sandbox");
// 让网页上的「启动桌宠」按钮能唤起本机应用
try { app.setAsDefaultProtocolClient("eripet"); } catch {}
// Give this Electron app its own user-data/instance-lock namespace so other
// Electron applications on the desktop cannot block the pet from starting.
app.setName("绘梨衣桌宠");
const idleLayout = require("../assets/idle-layout.json");
const walkLeftLayout = require("../assets/walk-left-layout.json");
const walkRightLayout = require("../assets/walk-right-layout.json");
const turnRightLeftLayout = require("../assets/turn-right-left-layout.json");
const turnLeftRightLayout = require("../assets/turn-left-right-layout.json");

let petWindow;
const house = require("./house-window.cjs")({
  getPet: () => petWindow,
  openChat: () => openChatWindow(false),
});
let autoWalkTimer;
let petMode = "idle";
let autoDirection = -1;
let autoPauseUntil = 0;
let idleUntil = 0;
let expectedPosition;
let turningUntil = 0;
const turnDurationMs = 2250;
let fixedIdle = false;
const baseDisplayWidth = Math.max(
  idleLayout.displayWidth,
  walkLeftLayout.displayWidth,
  walkRightLayout.displayWidth,
  turnRightLeftLayout.displayWidth,
  turnLeftRightLayout.displayWidth,
);
const basePadding = idleLayout.padding;
const baseWindowWidth = baseDisplayWidth + basePadding * 2;
const baseWindowHeight = idleLayout.displayHeight + basePadding * 2;


/* 她在说话时，桌宠停下来、站定，不打断 */
let petSpeaking = false;

function pollCallState() {
  const req = http.get(
    { host: "127.0.0.1", port: CALL_SERVER_PORT, path: "/state", timeout: 800 },
    (res) => {
      let body = "";
      res.on("data", (c) => { body += c; });
      res.on("end", () => {
        try {
          const st = JSON.parse(body);
          petSpeaking = st.status === "speaking";
        } catch {}
      });
    },
  );
  req.on("error", () => { petSpeaking = false; });
  req.on("timeout", () => { req.destroy(); petSpeaking = false; });
}

function shapeForLayout(layout) {
  const offsetX = Math.round((baseDisplayWidth - layout.displayWidth) / 2);
  return layout.shape.map((rect) => ({ ...rect, x: rect.x + offsetX }));
}

function layoutForMode(mode) {
  if (mode === "walk-left") return walkLeftLayout;
  if (mode === "walk-right") return walkRightLayout;
  if (mode === "turn-right-left") return turnRightLeftLayout;
  if (mode === "turn-left-right") return turnLeftRightLayout;
  return idleLayout;
}

function setPetMode(mode) {
  if (!petWindow || petMode === mode) return;
  petMode = mode;
  const layout = layoutForMode(mode);
  petWindow.setShape(shapeForLayout(layout));
  petWindow.webContents.send("desktop-pet:state", mode);
}

function startTurn(nextDirection) {
  autoDirection = nextDirection;
  turningUntil = Date.now() + turnDurationMs;
  // The turn clip already starts with the current side profile and contains
  // its own front-facing phase. Switch directly to it so a separate idle
  // frame cannot flash between walking and turning.
  setPetMode(nextDirection > 0 ? "turn-left-right" : "turn-right-left");
}

function parkInIdle(workArea, width) {
  if (!petWindow || petWindow.isDestroyed()) return;
  fixedIdle = true;
  autoPauseUntil = 0;
  idleUntil = 0;
  expectedPosition = undefined;
  setPetMode("idle");
  const x = workArea.x + workArea.width - width - 24;
  const y = workArea.y + workArea.height - baseWindowHeight - 24;
  petWindow.setPosition(Math.max(workArea.x, x), Math.max(workArea.y, y));
}

function resumeAutoWalk() {
  fixedIdle = false;
  autoDirection = -1;
  autoPauseUntil = Date.now() + 300;
  idleUntil = 0;
  expectedPosition = undefined;
}

function startAutoWalk(workArea, width) {
  clearInterval(autoWalkTimer);
  autoPauseUntil = Date.now() + 1000;
  autoWalkTimer = setInterval(() => {
    if (!petWindow || petWindow.isDestroyed()) return;
    if (house.active()) return;
    if (petSpeaking) {
      setPetMode("idle");
      return;
    }
    const [x, y] = petWindow.getPosition();

    if (expectedPosition && (Math.abs(x - expectedPosition[0]) > 3 || Math.abs(y - expectedPosition[1]) > 3)) {
      autoPauseUntil = Date.now() + 1800;
      expectedPosition = undefined;
      idleUntil = Date.now() + 300;
      setPetMode("idle");
    }

    if (fixedIdle) {
      if (petMode !== "idle") setPetMode("idle");
      expectedPosition = undefined;
      return;
    }

    if (Date.now() < autoPauseUntil) return;

    if (petMode === "turn-left-right" || petMode === "turn-right-left") {
      if (Date.now() >= turningUntil) {
        // The last turn frame is already the outgoing side profile. Continue
        // directly into the matching walking loop without a front-pose flash.
        setPetMode(autoDirection < 0 ? "walk-left" : "walk-right");
      }
      return;
    }

    const minX = workArea.x + 12;
    const maxX = workArea.x + workArea.width - width - 12;
    if (x <= minX && autoDirection < 0) {
      startTurn(1);
      return;
    } else if (x >= maxX && autoDirection > 0) {
      startTurn(-1);
      return;
    }

    if (Date.now() < idleUntil) return;

    setPetMode(autoDirection < 0 ? "walk-left" : "walk-right");
    const nextX = x + autoDirection;
    expectedPosition = [nextX, y];
    petWindow.setPosition(nextX, y);
  }, 33);
}

function openChatWindow(withCall = false) {
  // 对话窗现在直接跑在桌宠进程里，不再启动第二个 Electron
  const chat = require("./chat-backend.cjs");
  chat.createChatWindow();
  if (withCall) chat.openCallWindow();
}


// 通话窗、对话窗都是 file:// 页面。媒体和 Live2D 资源统一走 eri://，
// 由主进程用 fs 读取：这样打包进 app.asar 也能工作，视频还能拿到 Range。
const ERI_MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".webm": "video/webm",
  ".mp4": "video/mp4",
  ".moc3": "application/octet-stream",
  ".woff2": "font/woff2",
};

const ERI_ROOTS = {
  // 兼容旧地址：eri://asset/eri_call_bust/model3.json
  asset: path.resolve(__dirname, "../src/chat/assets/live2d"),
  media: path.resolve(__dirname, "../src/assets"),
  vendor: path.resolve(__dirname, "../src/chat/vendor"),
};

async function serveEriFile(root, request) {
  const requestUrl = new URL(request.url);
  let relativePath;
  try {
    relativePath = decodeURIComponent(requestUrl.pathname);
  } catch {
    return new Response("Invalid eri URL", { status: 400 });
  }
  relativePath = relativePath.replace(/^\/+/, "").replace(/\0/g, "");
  const filePath = path.resolve(root, relativePath);
  const relative = path.relative(root, filePath);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    return new Response("Invalid eri resource", { status: 403 });
  }

  let stat;
  try {
    stat = await fs.promises.stat(filePath);
  } catch {
    return new Response("Not found", { status: 404 });
  }
  if (!stat.isFile()) return new Response("Not found", { status: 404 });

  const type = ERI_MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream";
  const headers = {
    "Content-Type": type,
    "Accept-Ranges": "bytes",
    // 导出模型后刷新页面就能拿到新文件，不要缓存旧 moc3
    "Cache-Control": "no-cache",
  };

  const rangeHeader = request.headers.get("range");
  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (match) {
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
      if (Number.isFinite(start) && Number.isFinite(end) && start <= end && start < stat.size) {
        const handle = await fs.promises.open(filePath, "r");
        try {
          const length = end - start + 1;
          const buffer = Buffer.alloc(length);
          await handle.read(buffer, 0, length, start);
          return new Response(buffer, {
            status: 206,
            headers: {
              ...headers,
              "Content-Range": `bytes ${start}-${end}/${stat.size}`,
              "Content-Length": String(length),
            },
          });
        } finally {
          await handle.close();
        }
      }
    }
  }

  const body = request.method === "HEAD" ? null : await fs.promises.readFile(filePath);
  return new Response(body, {
    headers: { ...headers, "Content-Length": String(stat.size) },
  });
}

function registerEriProtocol() {
  protocol.handle("eri", async (request) => {
    try {
      const host = new URL(request.url).hostname;
      const root = ERI_ROOTS[host];
      if (!root) return new Response("Unknown eri resource", { status: 404 });
      return await serveEriFile(root, request);
    } catch (error) {
      return new Response("eri resource error: " + (error && error.message ? error.message : error), {
        status: 500,
      });
    }
  });
}


function createPetWindow() {
  const { workArea } = screen.getPrimaryDisplay();
  const width = baseWindowWidth;
  const height = baseWindowHeight;

  petWindow = new BrowserWindow({
    width,
    height,
    x: Math.max(workArea.x, workArea.x + workArea.width - width - 24),
    y: Math.max(workArea.y, workArea.y + workArea.height - height - 24),
    frame: false,
    thickFrame: false,
    transparent: true,
    backgroundColor: "#00000000",
    hasShadow: false,
    alwaysOnTop: true,
    resizable: false,
    minWidth: 1,
    minHeight: 1,
    movable: true,
    maximizable: false,
    minimizable: false,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  const applyWindowShape = () => {
    if (petWindow && (process.platform === "win32" || process.platform === "linux")) {
      // The union of the animation's alpha masks keeps every frame visible.
      // Points outside the character region pass through to the desktop.
      const layout = layoutForMode(petMode);
      petWindow.setShape(shapeForLayout(layout));
    }
  };
  petWindow.on("resize", applyWindowShape);

  petWindow.setMenu(null);
  const contextMenu = Menu.buildFromTemplate([
    { label: "待机（右下角，不自动走动）", click: () => parkInIdle(workArea, width) },
    { label: "恢复自动行走", click: resumeAutoWalk },
    { label: "进入樱花宅邸 · 晴庭", click: () => house.open() },
    { label: "打开绘梨衣对话", click: () => openChatWindow(false) },
    { label: "视频通话", click: () => openChatWindow(true) },
    { type: "separator" },
    { label: "退出", click: () => app.quit() },
  ]);
  let menuOpen = false;
  const showContextMenu = () => {
    if (petWindow && !petWindow.isDestroyed() && !menuOpen) {
      menuOpen = true;
      contextMenu.popup({ window: petWindow, callback: () => { menuOpen = false; } });
    }
  };

  // Windows treats the character's native drag region as a title bar.
  petWindow.on("system-context-menu", (event) => {
    event.preventDefault();
    showContextMenu();
  });
  petWindow.webContents.on("context-menu", showContextMenu);

  petWindow.loadFile(path.join(__dirname, "../src/index.html"));
  setInterval(pollCallState, 800);
  petWindow.once("ready-to-show", () => {
    applyWindowShape();
    if (!house.active()) petWindow.show();
    startAutoWalk(workArea, width);
  });
  petWindow.on("closed", () => {
    clearInterval(autoWalkTimer);
    autoWalkTimer = undefined;
    petWindow = undefined;
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", (_event, argv) => {
    const viaProtocol = Array.isArray(argv) && argv.some((a) => String(a).startsWith("eripet://"));
    if (argv.includes("--house")) { house.open(); return; }
    if (!viaProtocol && house.focus()) return;
    if (petWindow && !house.active()) {
      petWindow.show();
      petWindow.focus();
    }
    if (viaProtocol) {
      try { openChatWindow(false); } catch {}
    }
  });
  app.whenReady().then(() => {
    registerEriProtocol();
    createPetWindow();
    ensureCallServer().catch(() => {});
    // 调试入口：--chat 直接开对话窗，--call 再开视频通话
    // 从网页点「启动桌宠」时，系统会用 eripet:// 唤起应用
    const viaProtocol = process.argv.some((a) => String(a).startsWith("eripet://"));
    if (viaProtocol) {
      setTimeout(() => { try { openChatWindow(false); } catch {} }, 900);
    }
    if (process.argv.includes("--house")) {
      house.open();
    } else if (process.argv.includes("--call")) {
      openChatWindow(true);
    } else if (process.argv.includes("--chat")) {
      setTimeout(() => {
        openChatWindow(false);
      }, 800);
    }
  });
}

// 退出时把桌宠拉起的后台服务一起收掉，退出后不在后台留 python 进程。
// 只清理本进程登记过的子进程，用户自己启动的服务不受影响。
let shutdownCleanupDone = false;
app.on("before-quit", () => {
  // 标记「正在退出」：聊天窗的 close 处理看到这个标记就不再拦截，
  // 否则 app.quit() 会被它 preventDefault 挡住，程序退不干净。
  app.__eriQuitting = true;
  if (shutdownCleanupDone) return;
  shutdownCleanupDone = true;
  try {
    require("./lib/children.cjs").killAll();
  } catch {}
});

app.on("window-all-closed", () => app.quit());
