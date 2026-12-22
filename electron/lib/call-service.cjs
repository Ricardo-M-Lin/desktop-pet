"use strict";

const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { setTimeout: delay } = require("node:timers/promises");
const children = require("./children.cjs");

const CALL_DIR = process.env.ERI_CALL_DIR || "C:\\Users\\linjunxin\\Documents\\GPT-SoVITS";
const CALL_SERVER_PORT = 8890;
let startup = null;

function isReady() {
  return new Promise((resolve) => {
    const request = http.get(
      { host: "127.0.0.1", port: CALL_SERVER_PORT, path: "/health", timeout: 800 },
      (response) => {
        response.resume();
        resolve(response.statusCode === 200);
      },
    );
    request.on("error", () => resolve(false));
    request.on("timeout", () => {
      request.destroy();
      resolve(false);
    });
  });
}

async function startService() {
  if (await isReady()) return true;
  const python = path.join(CALL_DIR, ".venv", "Scripts", "python.exe");
  const script = path.join(CALL_DIR, "call_server.py");
  if (!fs.existsSync(python) || !fs.existsSync(script)) return false;

  const child = spawn(python, [script], {
    cwd: CALL_DIR, detached: true, stdio: "ignore", windowsHide: true,
  });
  let exited = false;
  const markExited = () => { exited = true; };
  child.once("error", markExited);
  child.once("exit", markExited);
  children.track(child);
  child.unref();

  const deadline = Date.now() + 90000;
  while (!exited && Date.now() < deadline) {
    await delay(500);
    if (await isReady()) return true;
  }
  return false;
}

function ensureCallServer() {
  if (process.env.ERI_DEMO_MODE === "1") return Promise.resolve(false);
  startup ??= startService().finally(() => { startup = null; });
  return startup;
}

module.exports = { CALL_SERVER_PORT, ensureCallServer };
