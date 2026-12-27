"use strict";

const { app } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

// Each launch has its own local mailbox. Only fixed event names cross the boundary.
module.exports = function unityHouse({ onVisible, onChat, onExit }) {
  const base = app.isPackaged ? process.resourcesPath : path.resolve(__dirname, "..");
  const folder = path.join(base, "unity-house");
  const exe = path.join(folder, "SakuraVilla.exe");
  let current = null;

  function send(name) {
    if (!current) return false;
    try {
      fs.writeFileSync(path.join(current.dir, name), "");
      return true;
    } catch { return false; }
  }

  function poll(session) {
    if (session !== current) return;
    const exists = name => fs.existsSync(path.join(session.dir, name));
    if (!session.ready && exists("ready")) session.ready = true;
    const visible = session.ready && !exists("minimized");
    if (session.visible !== visible) {
      session.visible = visible;
      onVisible(visible);
    }
    if (exists("chat")) {
      try { fs.unlinkSync(path.join(session.dir, "chat")); } catch { return; }
      onChat();
    }
  }

  function launch() {
    if (current) return send("focus");
    if (process.platform !== "win32" ||
        ![exe, path.join(folder, "UnityPlayer.dll"), path.join(folder, "SakuraVilla_Data","globalgamemanagers")].every(p => fs.existsSync(p))) return false;
    let dir;
    try {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), "eri-villa-"));
      const child = spawn(exe, ["-screen-fullscreen", "0", "-logFile", path.join(app.getPath("userData"), "villa-player.log")], {
        cwd: folder, stdio: "ignore", windowsHide: false,
        env: { ...process.env, ERI_HOUSE_SESSION: dir },
      });
      const session = current = { dir, ready: false, visible: false };
      const timer = setInterval(() => poll(session), 200);
      const finish = () => {
        if (current !== session) return;
        clearInterval(timer);
        current = null;
        fs.rm(dir, { recursive: true, force: true, maxRetries: 3 }, () => {});
        onExit(session.ready);
      };
      child.once("error", finish);
      child.once("exit", finish);
      child.unref();
      return true;
    } catch {
      if (dir) fs.rmdir(dir, () => {});
      return false;
    }
  }

  return {
    launch,
    running: () => !!current,
    active: () => !!current?.visible,
    focus: () => send("focus"),
    react: () => send("react"),
    shutdown: () => send("quit"),
  };
};
