#!/usr/bin/env node
"use strict";

/**
 * Prepare the three local files needed by the native Cubism path:
 *
 *   src/chat/vendor/live2d/pixi.min.js
 *   src/chat/vendor/live2d/live2dcubismcore.min.js
 *   src/chat/vendor/live2d/cubism4.min.js
 *
 * Strategy:
 *   1. if a node_modules copy exists, copy it (works fully offline);
 *   2. otherwise try to download the pinned version;
 *   3. if neither works, print the exact URL and target path and exit 1.
 *
 * The script never creates placeholder model files. The call window keeps using
 * the layered rig until model3.json + a real .moc3 are exported from Cubism.
 *
 *   node scripts/fetch-live2d-runtime.mjs
 *   node scripts/fetch-live2d-runtime.mjs --check
 */

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const TARGET_DIR = path.join(ROOT, "src", "chat", "vendor", "live2d");

const TARGETS = [
  {
    file: "pixi.min.js",
    label: "PIXI 6.5.10 UMD",
    from: path.join(ROOT, "node_modules", "pixi.js", "dist", "pixi.min.js"),
    url: "https://cdn.jsdelivr.net/npm/pixi.js@6.5.10/dist/pixi.min.js",
    verify: (text) => text.includes("PIXI") && text.length > 200000,
  },
  {
    file: "live2dcubismcore.min.js",
    label: "Live2D Cubism Core",
    from: path.join(ROOT, "node_modules", "live2dcubismcore", "live2dcubismcore.min.js"),
    url: "https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js",
    verify: (text) => text.includes("Live2DCubismCore"),
  },
  {
    file: "cubism4.min.js",
    label: "pixi-live2d-display 0.4.0 (Cubism 4)",
    from: path.join(ROOT, "node_modules", "pixi-live2d-display", "dist", "cubism4.min.js"),
    url: "https://cdn.jsdelivr.net/npm/pixi-live2d-display@0.4.0/dist/cubism4.min.js",
    verify: (text) => text.includes("live2d") && text.length > 50000,
  },
];

const checkOnly = process.argv.includes("--check");

function readIfFile(file) {
  try {
    if (!fs.statSync(file).isFile()) return null;
    return fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

async function download(url) {
  if (typeof fetch !== "function") throw new Error("当前 Node 没有 fetch（需要 Node 18+）");
  const response = await fetch(url, { redirect: "follow" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

async function main() {
  fs.mkdirSync(TARGET_DIR, { recursive: true });
  const report = [];

  for (const target of TARGETS) {
    const targetPath = path.join(TARGET_DIR, target.file);
    const existing = readIfFile(targetPath);
    if (existing && target.verify(existing)) {
      report.push({ file: target.file, state: "already present", bytes: existing.length });
      continue;
    }

    const local = readIfFile(target.from);
    if (local && target.verify(local) && !checkOnly) {
      fs.writeFileSync(targetPath, local);
      report.push({ file: target.file, state: "copied from node_modules", bytes: local.length });
      continue;
    }

    if (checkOnly) {
      report.push({ file: target.file, state: "missing", hint: target.url });
      continue;
    }

    try {
      const text = await download(target.url);
      if (!target.verify(text)) throw new Error("下载内容校验失败（不是预期文件）");
      fs.writeFileSync(targetPath, text);
      report.push({ file: target.file, state: "downloaded", bytes: text.length, url: target.url });
    } catch (error) {
      report.push({
        file: target.file,
        state: "MISSING",
        hint: `${target.label}：${target.url} -> ${targetPath}`,
        error: String((error && error.message) || error),
      });
    }
  }

  console.log(JSON.stringify({ targetDir: TARGET_DIR, files: report }, null, 2));

  const missing = report.filter((item) => item.state === "missing" || item.state === "MISSING");
  if (missing.length) {
    console.log("");
    console.log("原生 Live2D 仍不可用：需要把上面 hint 里的文件放到 " + TARGET_DIR);
    console.log("分层 rig 不受影响，通话窗口会继续使用 10 层 PNG。");
    process.exitCode = 1;
  } else {
    console.log("");
    console.log("运行时文件齐全。原生模型仍需要 Cubism 导出的 model3.json + .moc3 + 贴图。");
  }
}

main().catch((error) => {
  console.error(String((error && error.stack) || error));
  process.exitCode = 1;
});
