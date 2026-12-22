"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("eriCall", {
  toggleFullscreen: () => ipcRenderer.invoke("call:toggle-fullscreen"),
  exitFullscreen: () => ipcRenderer.invoke("call:exit-fullscreen"),
  isFullscreen: () => ipcRenderer.invoke("call:is-fullscreen"),
  close: () => ipcRenderer.invoke("call:close"),
  onFullscreenChange(callback) {
    const listener = (_event, active) => callback(Boolean(active));
    ipcRenderer.on("call:fullscreen-changed", listener);
    return () => ipcRenderer.removeListener("call:fullscreen-changed", listener);
  },
});
