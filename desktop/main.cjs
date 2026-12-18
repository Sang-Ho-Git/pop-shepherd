// 팡클럽 데스크톱판: 웹 빌드를 창에 띄우고, 세이브를 파일로도 남기고(스팀 클라우드용), 스팀 업적을 연결한다.
const { app, BrowserWindow, ipcMain } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const SMOKE = process.argv.includes("--smoke"); // 점검: 창이 뜨고 세이브 파일이 써지는지 보고 끝낸다
const saveFile = () => path.join(app.getPath("userData"), "save.json");

// 스팀: steam_appid.txt(앱 ID 한 줄)가 있고 steamworks.js가 깔려 있고 스팀이 켜져 있을 때만 붙는다. 없으면 그냥 논다.
let steam = null;
try {
  const idFile = path.join(__dirname, "steam_appid.txt");
  if (fs.existsSync(idFile)) {
    const sw = require("steamworks.js");
    steam = sw.init(Number(fs.readFileSync(idFile, "utf8").trim()));
    sw.electronEnableSteamOverlay();
  }
} catch (e) {
  console.log("스팀 없이 실행:", String(e && e.message ? e.message : e));
}

ipcMain.on("save-read", (ev) => {
  try {
    ev.returnValue = fs.readFileSync(saveFile(), "utf8");
  } catch {
    ev.returnValue = null;
  }
});
ipcMain.on("save-write", (_ev, text) => {
  try {
    // 쓰다 꺼져도 깨지지 않게 임시 파일에 쓰고 바꿔치기한다
    fs.writeFileSync(saveFile() + ".tmp", String(text));
    fs.renameSync(saveFile() + ".tmp", saveFile());
  } catch (e) {
    console.log("세이브 파일 쓰기 실패:", String(e));
  }
});
ipcMain.on("achieve", (_ev, id) => {
  try {
    if (steam && !steam.achievement.isActivated(String(id))) steam.achievement.activate(String(id));
  } catch (e) {
    console.log("업적 실패:", String(e));
  }
});
ipcMain.on("quit", () => app.quit());

app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 960,
    minHeight: 540,
    backgroundColor: "#0b0d2a",
    autoHideMenuBar: true,
    icon: path.join(__dirname, "build", "icon.png"),
    show: !SMOKE,
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, sandbox: false, backgroundThrottling: false },
  });
  win.setMenu(null);
  win.webContents.on("before-input-event", (ev, input) => {
    if (input.type === "keyDown" && input.key === "F11") {
      win.setFullScreen(!win.isFullScreen());
      ev.preventDefault();
    }
  });
  void win.loadFile(path.join(__dirname, "game.html"));
  if (SMOKE) {
    win.webContents.once("did-finish-load", async () => {
      const r = await win.webContents.executeJavaScript(`(async () => { await new Promise((r) => setTimeout(r, 800)); const d = window.popDesktop; d.saveWritten(localStorage.getItem("pop-shepherd-save-v1") ?? '{"smoke":true}'); return { title: document.title, desktop: !!d, quitButton: [...document.querySelectorAll("button")].some((b) => b.textContent === "종료") }; })()`);
      await new Promise((r) => setTimeout(r, 300));
      console.log("SMOKE", JSON.stringify(r), "세이브 파일", fs.existsSync(saveFile()));
      app.quit();
    });
  }
});
app.on("window-all-closed", () => app.quit());
