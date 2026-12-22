"use strict";
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("home", {
  model: () => ipcRenderer.invoke("house:model"),
  ready: () => ipcRenderer.send("house:ready"),
  chat: () => ipcRenderer.send("house:chat"),
  leave: () => ipcRenderer.send("house:leave"),
  onReply: (callback) => { ipcRenderer.on("house:react", () => callback()); },
});
