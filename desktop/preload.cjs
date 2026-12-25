// 게임 페이지에 데스크톱 기능을 내준다 (window.popDesktop)
const { contextBridge, ipcRenderer } = require("electron");
let fullscreen = false;
ipcRenderer.on("app-fullscreen", (_ev, on) => {
  fullscreen = on;
});
contextBridge.exposeInMainWorld("popDesktop", {
  /** 시작할 때 파일에 있던 세이브 (없으면 null) */
  initialSave: ipcRenderer.sendSync("save-read"),
  saveWritten: (text) => ipcRenderer.send("save-write", text),
  achieve: (id) => ipcRenderer.send("achieve", id),
  quit: () => ipcRenderer.send("quit"),
  backupBroken: (text) => ipcRenderer.send("save-broken", text),
  toggleFullscreen: () => ipcRenderer.send("toggle-fullscreen"),
  isFullscreen: () => fullscreen,
  onFocus: (cb) => ipcRenderer.on("app-focus", (_ev, on) => cb(on)),
  onFullscreen: (cb) => ipcRenderer.on("app-fullscreen", (_ev, on) => cb(on)),
});
