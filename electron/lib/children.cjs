"use strict";

/**
 * 后台子进程登记表。
 *
 * 桌宠会拉起几个独立的后台服务（GPT-SoVITS 的 api_v2.py / svc_tts.pyw /
 * call_server.py）。它们都是 detached + unref 启动的，好处是不占住主进程，
 * 坏处是主进程退出后它们会继续留在后台。
 *
 * 这里只登记「本进程真的拉起过」的子进程；退出时按 pid 连同子进程一起收掉。
 * 用户自己手动启动的服务不会被登记，也不会被误杀。
 */

const { execFileSync } = require("node:child_process");

const pids = new Set();

function track(child) {
  try {
    if (child && typeof child.pid === "number" && child.pid > 0) {
      pids.add(child.pid);
      child.once?.("exit", () => pids.delete(child.pid));
    }
  } catch {}
  return child;
}

function list() {
  return [...pids];
}

function killAll() {
  const targets = [...pids];
  pids.clear();
  const killed = [];
  for (const pid of targets) {
    try {
      if (process.platform === "win32") {
        // /T 连同这个服务的子进程一起结束，/F 强制
        execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], {
          windowsHide: true,
          stdio: "ignore",
          timeout: 4000,
        });
      } else {
        try {
          process.kill(-pid, "SIGTERM");
        } catch {
          process.kill(pid, "SIGTERM");
        }
      }
      killed.push(pid);
    } catch {
      // 进程可能已经自己退出了，忽略
    }
  }
  return killed;
}

module.exports = { track, list, killAll };
