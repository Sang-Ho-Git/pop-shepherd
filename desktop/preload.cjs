// 게임 페이지에 데스크톱 기능을 내준다 (window.popDesktop)
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("popDesktop", {
  /** 시작할 때 파일에 있던 세이브 (없으면 null) */
  initialSave: ipcRenderer.sendSync("save-read"),
  saveWritten: (text) => ipcRenderer.send("save-write", text),
  achieve: (id) => ipcRenderer.send("achieve", id),
  quit: () => ipcRenderer.send("quit"),
});
