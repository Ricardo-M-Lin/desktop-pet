"use strict";

/**
 * 视频通话半身 V2 模型的静态验收。
 *
 * 只做可复现的静态检查：不启动 Electron、不联网、不写回仓库。
 * 任何一项 fail 都会让退出码为 1。
 *
 *   node scripts/validate-live2d-call.js
 *   node scripts/validate-live2d-call.js --json
 */

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const jsonOnly = process.argv.includes("--json");

const CALL_ROOT = path.join(ROOT, "src", "chat");
const LAYER_ROOT = path.join(CALL_ROOT, "assets", "live2d", "eri_call_bust_v2");
const MANIFEST_PATH = path.join(LAYER_ROOT, "eri-layer-manifest.json");
const CALL_HTML = path.join(CALL_ROOT, "call.html");
const CALL_CSS = path.join(CALL_ROOT, "call.css");
const CALL_JS = path.join(CALL_ROOT, "call.js");
const CHARACTER_JS = path.join(CALL_ROOT, "character.js");
const PRELOAD = path.join(ROOT, "electron", "call-preload.cjs");
const BACKEND = path.join(ROOT, "electron", "chat-backend.cjs");
const MAIN = path.join(ROOT, "electron", "main.cjs");
const PACKAGE = path.join(ROOT, "package.json");
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: Boolean(ok), detail: detail === undefined ? "" : String(detail) });
  return Boolean(ok);
}

function readText(file) {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return "";
  }
}

function pngSize(file) {
  try {
    const buffer = fs.readFileSync(file);
    if (buffer.length < 24) return null;
    const signature = buffer.subarray(0, 8).toString("hex");
    if (signature !== "89504e470d0a1a0a") return null;
    const chunk = buffer.subarray(12, 16).toString("ascii");
    if (chunk !== "IHDR") return null;
    return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
  } catch {
    return null;
  }
}

function fileExists(file) {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

function main() {
  /* ------------------------------------------------------------------ */
  /* 1. 分层清单                                                         */
  /* ------------------------------------------------------------------ */
  let manifest = null;
  try {
    manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
  } catch (error) {
    check("manifest readable", false, error.message);
  }

  if (manifest) {
    check("manifest readable", true, path.relative(ROOT, MANIFEST_PATH));
    check("manifest type is layered-rig", manifest.type === "layered-rig", manifest.type);
    check(
      "manifest canvas 846x580",
      manifest.canvas && manifest.canvas.width === 846 && manifest.canvas.height === 580,
      manifest.canvas && `${manifest.canvas.width}x${manifest.canvas.height}`,
    );
    check(
      "manifest headPivot in range",
      Array.isArray(manifest.headPivot) && manifest.headPivot.every((value) => value >= 0 && value <= 1),
      JSON.stringify(manifest.headPivot),
    );
    check(
      "manifest mouth.open box",
      Boolean(manifest.mouth && manifest.mouth.open && manifest.mouth.open.width > 0),
      JSON.stringify(manifest.mouth && manifest.mouth.open),
    );

    const layers = Array.isArray(manifest.layers) ? manifest.layers : [];
    check("manifest has 21 layers", layers.length === 21, `${layers.length} layers`);

    const roles = new Set(layers.map((layer) => layer.role));
    check("manifest has body", roles.has("body"));
    check("manifest has face", roles.has("face"));
    check("manifest has two eyes", roles.has("eye_left") && roles.has("eye_right"));
    check("manifest has mouth", roles.has("mouth"));
    const skullRoles = ["back_hair", "hair", "headwear", "face"];
    check("front and rear of head share the neck pivot", skullRoles.every((role) => {
      const layer = layers.find((item) => item.role === role);
      return manifest.requiredRoles?.includes(role) && layer?.group === "head" &&
        Array.isArray(layer.pivot) && layer.pivot.length === 2 &&
        layer.pivot.every((value, index) => value === manifest.headPivot?.[index]);
    }));

    let missing = [];
    let wrongSize = [];
    let badPivot = [];
    for (const layer of layers) {
      const file = path.join(LAYER_ROOT, layer.file || "");
      if (!fileExists(file)) {
        missing.push(layer.file);
        continue;
      }
      const size = pngSize(file);
      if (!size || size.width !== 846 || size.height !== 580) {
        wrongSize.push(`${layer.file}:${size ? `${size.width}x${size.height}` : "not-png"}`);
      }
      if (layer.pivot && !layer.pivot.every((value) => value >= 0 && value <= 1)) {
        badPivot.push(layer.id);
      }
      if (layer.group && !["head", "body"].includes(layer.group)) {
        badPivot.push(`${layer.id}:${layer.group}`);
      }
    }
    check("all layer files exist", missing.length === 0, missing.join(", "));
    check("all layers are 846x580 PNG", wrongSize.length === 0, wrongSize.join(", "));
    check("all pivots/groups valid", badPivot.length === 0, badPivot.join(", "));
    check("layered eyes enabled", manifest.features?.layeredEyes === true);
    for (const side of ["left", "right"]) {
      const { x, upper, lower, closed } = manifest.eyes?.[side]?.aperture ?? {};
      const valid = Array.isArray(x) && x.length >= 3 &&
        [upper, lower, closed].every((points) => Array.isArray(points) && points.length === x.length) &&
        x.every((point, i) => point > (x[i - 1] ?? 0) && point < 846 &&
          upper[i] >= 0 && upper[i] <= closed[i] && closed[i] <= lower[i] && lower[i] < 580);
      check(`${side} eye aperture has aligned open and closed curves`, valid);
    }

  }

  const mouthOpen = path.join(LAYER_ROOT, manifest?.mouth?.openImage || "mouth_open.png");
  const mouthSize = pngSize(mouthOpen);
  check("open-mouth asset exists", Boolean(mouthSize), path.relative(ROOT, mouthOpen));
  check(
    "open-mouth asset 30x20",
    Boolean(mouthSize && mouthSize.width === 30 && mouthSize.height === 20),
    mouthSize ? `${mouthSize.width}x${mouthSize.height}` : "missing",
  );

  /* ------------------------------------------------------------------ */
  /* 2. 通话页接线                                                       */
  /* ------------------------------------------------------------------ */
  const html = readText(CALL_HTML);
  const css = readText(CALL_CSS);
  const callJs = readText(CALL_JS);
  const characterJs = readText(CHARACTER_JS);
  const preload = readText(PRELOAD);
  const backend = readText(BACKEND);
  const mainSource = readText(MAIN);
  const pkg = (() => {
    try {
      return JSON.parse(readText(PACKAGE));
    } catch {
      return {};
    }
  })();

  check("call.html loaded by backend", backend.includes('"call.html"'));
  check("call.html has start overlay", html.includes('id="startoverlay"'));
  check("call.html has camera card", html.includes('id="camera-card"'));
  check("call.html has fullscreen button", html.includes('id="fullscreen-btn"'));
  check("call.html has one V2 model entry", html.includes('data-rig="bustV2"') && !/rig-select|live2d-canvas|id="avatar"/.test(html));
  check("call.html has layered rig groups", html.includes('id="rig-body"') && html.includes('id="rig-head"'));
  check("call.html has lid overlays", html.includes('id="rig-lid-left"') && html.includes('id="rig-lid-right"'));
  check("call.html loads character.js", html.includes('src="./character.js"'));
  check("call.html has action selector and smile overlay", html.includes('id="action-select"') && html.includes('id="rig-smile"'));
  check(
    "call.html CSP allows eri model assets and camera playback",
    /img-src[^;]*eri:/.test(html) && /connect-src[^;]*eri:/.test(html) && /media-src[^;]*blob:/.test(html),
  );
  check("call.html no legacy 10-layer preview element", !html.includes('id="live2d-preview"'));

  check("call.css has rig head pivot", css.includes(".rig-head") && css.includes("51.72%"));
  check("call.css has lid overlay", css.includes(".rig-lid"));
  check("character loads the V2 mouth texture", characterJs.includes("manifest.mouth.openImage"));
  check(
    "call.css has no stale blink keyframes",
    !css.includes("@keyframes live2d-blink") && !css.includes('animation-delay: 0.05s'),
  );

  check("call.js has Esc fullscreen exit", /"escape"/.test(callJs) && callJs.includes("exitFullscreen"));
  check("call.js has camera toggle", callJs.includes("enableCamera") && callJs.includes("disableCamera"));
  check("call.js has permission error mapping", callJs.includes("NotAllowedError"));
  check("call.js closes via IPC bridge", callJs.includes("eriCall.close"));
  check("character.js has layered renderer", characterJs.includes("_applyRig"));
  check("character.js has blink controller", characterJs.includes("_tickBlink") && characterJs.includes("holdBlink"));
  check("renderer loads only V2", characterJs.includes("eri_call_bust_v2") && !/eri_call_bust\/|eri_call_fullbody|switchRig/.test(characterJs));
  check("call.js keeps a single model", !/rigSelect|query\.get\("rig"\)|switchRig/.test(callJs));
  check("call-preload exposes exitFullscreen", preload.includes("call:exit-fullscreen"));
  check("call-preload exposes close", preload.includes("call:close"));

  /* ------------------------------------------------------------------ */
  /* 3. 主进程 / 权限 / 全屏                                             */
  /* ------------------------------------------------------------------ */
  check("backend scopes permission request handler", backend.includes("setPermissionRequestHandler"));
  check("backend sets permission check handler", backend.includes("setPermissionCheckHandler"));
  check("backend clears handlers on close", backend.includes("setPermissionRequestHandler(null)"));
  check("backend has call:exit-fullscreen", backend.includes('ipcMain.handle("call:exit-fullscreen"'));
  check("backend has call:close", backend.includes('ipcMain.handle("call:close"'));
  check("backend does not optimistically emit fullscreen", !backend.includes('event.sender.send("call:fullscreen-changed", active)'));
  check("backend blocks navigation in call window", backend.includes('"will-navigate"'));
  check("opening the call window ensures the voice server", /function openCallWindow\(\)\s*\{\s*ensureCallServer\(\)/.test(backend));

  check("eri protocol has media root", mainSource.includes("media: path.resolve"));
  check("eri protocol has vendor root", mainSource.includes("vendor: path.resolve"));
  check("eri protocol reads via fs (asar-safe)", mainSource.includes("fs.promises.readFile"));
  check("eri protocol supports Range", mainSource.includes("Content-Range"));
  check("eri protocol no net.fetch", !mainSource.includes("net.fetch"));
  check("main.cjs no dead call-window block", !mainSource.includes("CALL_DIR") && !mainSource.includes("function openCallWindow"));
  check("portable detection uses PORTABLE_EXECUTABLE_DIR", mainSource.includes("PORTABLE_EXECUTABLE_DIR"));

  const buildFiles = (pkg.build && pkg.build.files) || [];
  const extraFiles = (pkg.build && pkg.build.extraFiles) || [];
  check("installer does not ship portable.txt", !buildFiles.includes("portable.txt") && !JSON.stringify(extraFiles).includes("portable.txt"));
  check("installer does not ship demo-mode.txt", !buildFiles.includes("demo-mode.txt") && !JSON.stringify(extraFiles).includes("demo-mode.txt"));

  const failed = results.filter((item) => !item.ok);
  const payload = {
    ok: failed.length === 0,
    summary: { total: results.length, failed: failed.length },
    checks: results,
  };

  if (jsonOnly) {
    console.log(JSON.stringify(payload, null, 2));
  } else {
    for (const item of results) {
      const mark = item.ok ? "PASS" : "FAIL";
      console.log(`${mark}  ${item.name}${item.detail ? "  -> " + item.detail : ""}`);
    }
    console.log("");
    console.log(`半身 V2: ${manifest ? manifest.layers.length : 0} layers, mouth asset ${mouthSize ? "ok" : "missing"}`);

    console.log(`result: ${failed.length === 0 ? "OK" : failed.length + " FAILED"}`);
  }

  process.exitCode = failed.length === 0 ? 0 : 1;
}

main();
