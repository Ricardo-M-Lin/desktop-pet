"use strict";

const { app, BrowserWindow, dialog, ipcMain, screen } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "..");
const model = path.join(root, "assets", "sakura-basic", "Sakura.glb");
const page = path.join(root, "src", "house", "index.html");
const chatUrl = pathToFileURL(path.join(root, "src", "chat", "index.html")).href;

function fromChat(event) {
  return event.senderFrame === event.sender.mainFrame &&
    event.sender.getURL().split(/[?#]/)[0] === chatUrl;
}

module.exports = function createHouseController({ getPet, openChat }) {
  let room = null;
  let ready = false;
  let hiddenChat = null;
  function active() {
    return !!room && !room.isDestroyed() && room.isVisible() && !room.isMinimized() && ready;
  }
  function syncPet() {
    if (app.__eriQuitting) return;
    const pet = getPet();
    if (!pet || pet.isDestroyed()) return;
    if (active()) pet.hide();
    else if (!pet.isVisible()) pet.showInactive();
  }
  function focus() {
    if (!room || room.isDestroyed()) return false;
    if (room.isMinimized()) room.restore();
    room.show();
    room.focus();
    syncPet();
    return true;
  }
  function tuckChat(chat) {
    if (chat && !chat.isDestroyed() && chat.isVisible() && !chat.isMinimized()) {
      hiddenChat = chat;
      chat.hide();
    }
  }
  function open(chat = null) {
    chat ??= BrowserWindow.getAllWindows().find(w => w.webContents.getURL().split(/[?#]/)[0] === chatUrl);
    if (focus()) {
      if (ready) tuckChat(chat);
      return true;
    }
    if (!fs.existsSync(model) || !fs.existsSync(page)) {
      dialog.showErrorBox("暂时打不开樱花宅邸", "没有找到小屋文件，请检查本机的基础版资源。桌面角色仍可使用。");
      return false;
    }
    const display = screen.getDisplayMatching(getPet()?.getBounds() || screen.getPrimaryDisplay().workArea);
    const area = display.workArea;
    const width = Math.min(1280, Math.round(area.width * .9));
    const height = Math.min(840, Math.round(area.height * .9));
    const win = new BrowserWindow({
      width, height, minWidth: Math.min(810,width), minHeight: Math.min(540,height),
      x: area.x + Math.floor((area.width - width) / 2), y: area.y + Math.floor((area.height - height) / 2),
      title: "绘梨衣 · 樱花宅邸", show: false, autoHideMenuBar: true,
      backgroundColor: "#f4e9e1", icon: path.join(root,"assets","icon.ico"),
      webPreferences: {
        preload: path.join(__dirname, "house-preload.cjs"),
        nodeIntegration: false, contextIsolation: true, sandbox: true,
        backgroundThrottling: true, spellcheck: false,
      },
    });
    room = win;
    ready = false;
    win.setMenu(null);
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", event => event.preventDefault());
    win.on("minimize", syncPet);
    win.on("restore", syncPet);
    win.on("show", syncPet);
    win.on("hide", syncPet);
    win.on("closed", () => {
      if (room !== win) return;
      room = null;
      ready = false;
      syncPet();
      if (!app.__eriQuitting && hiddenChat && !hiddenChat.isDestroyed()) hiddenChat.showInactive();
      hiddenChat = null;
    });
    const fail = () => {
      if (room !== win || win.isDestroyed() || app.__eriQuitting) return;
      win.destroy();
      dialog.showErrorBox("小屋启动失败", "请检查本地模型和显卡的 WebGL 支持。桌面角色已恢复。");
    };
    win.webContents.on("render-process-gone", fail);
    win.webContents.on("did-start-loading", () => { ready = false; syncPet(); });
    win.webContents.ipc.on("house:ready", () => {
      if (room !== win) return;
      ready = true;
      if (!win.isVisible() && !win.isMinimized()) win.show();
      if (active()) tuckChat(chat);
      chat = null;
      syncPet();
    });
    win.webContents.ipc.handle("house:model", async () => {
      const bytes = await fs.promises.readFile(model);
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    });
    win.webContents.ipc.on("house:chat", () => {
      hiddenChat = null;
      openChat();
    });
    win.webContents.ipc.on("house:leave", () => win.close());
    win.webContents.once("did-finish-load", () => {
      if (!win.isDestroyed() && !win.isMinimized()) {
        win.show();
        if (ready && chat) tuckChat(chat);
        syncPet();
      }
    });
    win.loadFile(page).catch(fail);
    return true;
  }

  ipcMain.handle("house:open", event => fromChat(event) && open(BrowserWindow.fromWebContents(event.sender)));
  // 只传递回复完成事件，聊天原文和语音配置留在原对话模块。
  ipcMain.on("house:reply", event => {
    if (fromChat(event) && active()) room.webContents.send("house:react");
  });
  return { open, focus, active };
};

