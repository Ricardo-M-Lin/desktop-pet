"use strict";

const { app, BrowserWindow, dialog, ipcMain } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "..");
const chatUrl = pathToFileURL(path.join(root, "src", "chat", "index.html")).href;

function fromChat(event) {
  return event.senderFrame === event.sender.mainFrame &&
    event.sender.getURL().split(/[?#]/)[0] === chatUrl;
}

module.exports = function createHouseController({ getPet, openChat }) {
  let hiddenChat = null;
  let pendingChat = null;
  const villa = require("./unity-house.cjs")({
    onVisible(visible) {
      if (visible) {
        tuckChat(pendingChat);
        pendingChat = null;
      }
      syncPet();
    },
    onChat() {
      if (app.__eriQuitting) return;
      hiddenChat = null;
      openChat();
    },
    onExit(wasReady) {
      if (app.__eriQuitting) return;
      pendingChat = null;
      syncPet();
      if (hiddenChat && !hiddenChat.isDestroyed()) hiddenChat.showInactive();
      hiddenChat = null;
      if (!wasReady) {
        dialog.showErrorBox(
          "晴庭启动失败",
          "樱花宅邸 · 晴庭没有成功启动，请检查 unity-house 运行文件是否完整。桌面角色已恢复。"
        );
      }
    },
  });
  app.on("before-quit", () => villa.shutdown());

  function active() {
    return villa.active();
  }

  function syncPet() {
    if (app.__eriQuitting) return;
    const pet = getPet();
    if (!pet || pet.isDestroyed()) return;
    if (active()) pet.hide();
    else if (!pet.isVisible()) pet.showInactive();
  }

  function focus() {
    if (villa.running()) return villa.focus();
    return false;
  }

  function tuckChat(chat) {
    if (chat && !chat.isDestroyed() && chat.isVisible() && !chat.isMinimized()) {
      hiddenChat = chat;
      chat.hide();
    }
  }

  function open(chat = null) {
    chat ??= BrowserWindow.getAllWindows().find(w => w.webContents.getURL().split(/[?#]/)[0] === chatUrl);
    if (villa.launch()) {
      if (villa.active()) tuckChat(chat);
      else pendingChat = chat;
      return true;
    }
    if (villa.running()) return false;
    dialog.showErrorBox(
      "暂时打不开樱花宅邸 · 晴庭",
      "没有找到晴庭运行文件（unity-house）。请确认桌宠目录中的 unity-house 文件夹完整。桌面角色与对话仍可正常使用。"
    );
    return false;
  }

  ipcMain.handle("house:open", event => fromChat(event) && open(BrowserWindow.fromWebContents(event.sender)));
  // 只传递回复完成事件，聊天原文和语音配置留在原对话模块。
  ipcMain.on("house:reply", event => {
    if (!fromChat(event) || !active()) return;
    villa.react();
  });
  return { open, focus, active };
};
