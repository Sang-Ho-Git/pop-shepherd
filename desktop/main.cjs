// 팡클럽 데스크톱판: 웹 빌드를 창에 띄우고, 세이브를 파일로도 남기고(스팀 클라우드용), 스팀 업적을 연결한다.
const { app, BrowserWindow, ipcMain, screen } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { readSave, writeSave, migrateSave } = require("./savefile.cjs");
const { centered, restore } = require("./window.cjs");

const SMOKE = process.argv.includes("--smoke"); // 점검: 화면·세이브·일시정지를 확인하고 종료 버튼으로 끝낸다 (smoke.cjs가 부른다)
// 점검은 진짜 세이브를 건드리지 않게 따로 준 폴더를 쓴다
if (SMOKE && process.env.SMOKE_APP_DATA) app.setPath("appData", process.env.SMOKE_APP_DATA);
if (SMOKE && process.env.SMOKE_USER_DATA) app.setPath("userData", process.env.SMOKE_USER_DATA);
else {
  // 저장 폴더는 영문으로 (스팀 클라우드 경로에 한글을 쓰지 않게). 제품 이름·창 제목은 한글 그대로다
  const dir = path.join(app.getPath("appData"), "PopClub");
  migrateSave(fs, path, path.join(app.getPath("appData"), app.getName()), dir);
  app.setPath("userData", dir);
}
const saveFile = () => path.join(app.getPath("userData"), "save.json");

// 두 번 켜면 두 창이 같은 세이브를 번갈아 덮어써 진행이 사라진다: 뒤에 켠 것은 끝내고 먼저 것을 앞으로
const first = app.requestSingleInstanceLock();
if (!first) app.quit();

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
  ev.returnValue = readSave(fs, saveFile());
});
ipcMain.on("save-write", (_ev, text) => {
  if (!writeSave(fs, saveFile(), String(text))) console.log("세이브 파일 쓰기 실패");
});
ipcMain.on("achieve", (_ev, id) => {
  try {
    if (steam && !steam.achievement.isActivated(String(id))) steam.achievement.activate(String(id));
  } catch (e) {
    console.log("업적 실패:", String(e));
  }
});
ipcMain.on("quit", () => app.quit());
// 읽지 못한 세이브 원문은 파일로도 남긴다 (다음 저장이 save.json을 덮어쓰기 전에)
ipcMain.on("save-broken", (_ev, text) => {
  try {
    fs.writeFileSync(path.join(app.getPath("userData"), "save.broken.json"), String(text));
  } catch (e) {
    console.log("깨진 세이브 남기기 실패:", String(e));
  }
});
ipcMain.on("toggle-fullscreen", (ev) => {
  const win = BrowserWindow.fromWebContents(ev.sender);
  if (win) win.setFullScreen(!win.isFullScreen());
});

app.whenReady().then(() => {
  if (!first) return;
  // 화면 안쪽이 1280×720이 되게 (윈도우의 창 크기는 테두리·제목 줄을 포함해 안쪽이 1264×681이었다)
  const stateFile = path.join(app.getPath("userData"), "window.json");
  let stored = "";
  try {
    stored = fs.readFileSync(stateFile, "utf8");
  } catch {
    // 처음 켬
  }
  const saved = restore(stored, screen.getAllDisplays().map((d) => d.workArea));
  const area = screen.getPrimaryDisplay().workArea;
  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    useContentSize: true,
    backgroundColor: "#0b0d2a",
    autoHideMenuBar: true,
    icon: path.join(__dirname, "build", "icon.png"),
    show: !SMOKE,
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, sandbox: false, backgroundThrottling: false },
  });
  win.setMenu(null);
  // 저장해 둔 자리, 없으면 1280×720(안쪽)을 작업 영역 가운데에. 작은 화면에서는 작업 표시줄에 가리지 않게 줄인다
  win.setBounds(saved.bounds ?? centered(win.getBounds(), area));
  win.setMinimumSize(Math.min(960, area.width), Math.min(540, area.height));
  if (saved.maximized) win.maximize();
  if (saved.fullScreen) win.setFullScreen(true);
  win.on("close", () => {
    try {
      fs.writeFileSync(stateFile, JSON.stringify({ bounds: win.getNormalBounds(), maximized: win.isMaximized(), fullScreen: win.isFullScreen() }));
    } catch (e) {
      console.log("창 상태 남기기 실패:", String(e));
    }
  });
  // 전체 화면으로 켰으면 설정 화면의 표시도 맞게 (화면이 뜨기 전의 알림은 사라진다)
  win.webContents.on("did-finish-load", () => win.webContents.send("app-fullscreen", win.isFullScreen()));
  app.on("second-instance", () => {
    secondSeen = true;
    if (win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  win.webContents.on("before-input-event", (ev, input) => {
    if (input.type === "keyDown" && input.key === "F11") {
      win.setFullScreen(!win.isFullScreen());
      ev.preventDefault();
    }
  });
  // 다른 창으로 넘어가거나 최소화해도 화면 쪽에는 blur가 오지 않을 때가 있어(리눅스에서 확인) 창 상태를 알려 준다
  const tell = (channel, on) => () => {
    if (!win.isDestroyed()) win.webContents.send(channel, on);
  };
  win.on("blur", tell("app-focus", false));
  win.on("minimize", tell("app-focus", false));
  win.on("focus", tell("app-focus", true));
  win.on("enter-full-screen", tell("app-fullscreen", true));
  win.on("leave-full-screen", tell("app-fullscreen", false));
  // --dev 또는 POP_DEV: 개발용 단추(스테이지 시험·테스트 설정)를 보인다
  const dev = process.argv.includes("--dev") || !!process.env.POP_DEV;
  void win.loadFile(path.join(__dirname, "game.html"), dev ? { query: { dev: "1" } } : undefined);
  // 화면 점검은 판이 실제로 돌아야 해서 창을 띄운다 (숨긴 창은 프레임이 돌지 않는다)
  if (SMOKE && process.env.SMOKE_SCREENS) win.showInactive();
  if (SMOKE) smoke(win);
});

let secondSeen = false;

/** 점검: 두 번째 실행이 바로 끝나고 먼저 창에 알려지는가 */
function secondRun() {
  return new Promise((done) => {
    const child = require("node:child_process").spawn(process.execPath, [__dirname, "--smoke", "--no-sandbox", "--lang=ko"], { env: process.env });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    const timer = setTimeout(() => child.kill(), 15000);
    child.on("exit", (status) => {
      clearTimeout(timer);
      done({ status, ran: out.includes("SMOKE {"), seen: secondSeen });
    });
  });
}

/** 점검: 결과를 한 줄로 찍고, 게임의 종료 버튼을 눌러 끝낸다 */
function smoke(win) {
  const errors = [];
  win.webContents.on("console-message", (_ev, level, message) => {
    if (level >= 3) errors.push(message);
  });
  const run = (code) => win.webContents.executeJavaScript(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const button = (t) => [...document.querySelectorAll("#overlay button")].find((b) => b.textContent.includes(t)); ${code} })()`);
  setTimeout(() => {
    console.log("SMOKE 시간 초과", JSON.stringify(errors));
    app.exit(2);
  }, process.env.SMOKE_SCREENS ? 60000 : 30000);
  win.webContents.once("did-finish-load", async () => {
    try {
      const title = await run(`await wait(800);
        for (const id of ["WIN_RUN", "WIN_HARD", "UNLOCK_SHEPHERD", "UNLOCK_CUE", "UNLOCK_PALE", "UNLOCK_FROST", "UNLOCK_BOOMER", "UNLOCK_BREEZE", "UNLOCK_SPARK", "UNLOCK_SPROUT", "UNLOCK_YOYO", "UNLOCK_TWINKLE", "UNLOCK_PRANK", "UNLOCK_GULP", "UNLOCK_ECHO", "UNLOCK_STACK", "UNLOCK_THUMP", "CHAIN_6", "CHAIN_12", "LEVEL_40", "NO_HIT_STAGE", "FIRST_EVOLVE", "FIRST_BOSS", "MISSION_3", "POP_50000", "ELITE_100", "ALL_EVOLVE", "META_FULL", "ALL_WIN", "ALL_HARD_WIN", "STAR_FIVE", "STAR_ALL", "ENDLESS_20", "ENDLESS_25", "PRANK_3", "PRANK_ALL", "DAILY_FIRST", "DAILY_7", "WEEKLY_FIRST", "WEEKLY_GOLD", "WEEKLY_GOLD_4", "WEEKLY_STAMPS_10", "ENDLESS_30", "DECOR_ALL"]) window.popDesktop.achieve(id);
        return { title: document.title, buttons: [...document.querySelectorAll("#overlay button")].map((b) => b.textContent), runs: JSON.parse(localStorage.getItem("pop-shepherd-save-v1") ?? "null")?.runs ?? null };`);
      // 판을 시작한 뒤 창이 포커스를 잃으면 멈춰야 한다
      await run(`button("시작").click(); await wait(200); button("몽글").click(); await wait(500);`);
      win.emit("blur");
      const paused = await run(`await wait(300); return document.querySelector("#overlay").textContent.includes("PAUSE");`);
      // 새 화면들: 화면마다 다시 불러 눌러 가며 열고, 보여야 할 글이 있는지 본다
      const screens = {};
      if (process.env.SMOKE_SCREENS) {
        // 작은 점검 화면에서도 기본 창 크기로 본다
        win.setContentSize(1280, 720);
        for (const [name, steps, want, noScroll] of require("./smoke-screens.cjs")) {
          await new Promise((done) => {
            win.webContents.once("did-finish-load", done);
            win.webContents.reload();
          });
          screens[name] = await run(`await wait(600);
            const press = (t) => { const b = [...document.querySelectorAll("#overlay button")].find((x) => x.textContent.includes(t) && !x.disabled); if (!b) throw new Error("단추 없음: " + t); b.click(); };
            try {
              for (const s of ${JSON.stringify(steps)}) {
                if (s === "@esc") dispatchEvent(new KeyboardEvent("keydown", { code: "Escape", key: "Escape" }));
                else press(s);
                await wait(500);
              }
              // @play: 오버레이가 닫히고 HUD에 스테이지 표시가 있어야 한다
              if (${JSON.stringify(want)} === "@play") {
                await wait(900);
                const tag = document.querySelector("#hud .stage-tag")?.textContent ?? "";
                return document.querySelector("#overlay").hidden && tag.includes("STAGE") ? "ok" : "판이 아님: " + tag;
              }
              if (${JSON.stringify(!!noScroll)}) {
                const o = document.querySelector("#overlay");
                const over = Math.max(o.scrollHeight - o.clientHeight, Math.round(o.firstElementChild.getBoundingClientRect().bottom) - innerHeight);
                if (over > 0) return "스크롤 " + over + "px · 화면 안쪽 " + innerWidth + "×" + innerHeight;
              }
              const text = (document.querySelector("#overlay").textContent + " " + document.querySelector("#hud").textContent);
              return text.includes(${JSON.stringify(want)}) ? "ok" : "글 없음: " + text.slice(0, 80);
            } catch (e) { return String(e.message || e); }`);
        }
      }
      const area = screen.getDisplayMatching(win.getBounds()).workArea;
      const opened = { area, outer: win.getBounds(), content: win.getContentSize(), fullScreen: win.isFullScreen(), maximized: win.isMaximized() };
      const second = process.env.SMOKE_SECOND ? await secondRun() : null;
      // 창을 가장 작게·크게 바꾸고 전체 화면을 오가도 화면이 창을 따라온다.
      // 크기(outer)는 테두리·제목 줄까지라 화면 안쪽(inner)은 운영체제마다 다르다 (윈도우 960×540 → 944×501)
      const sizes = [];
      if (process.env.SMOKE_SECOND) {
        win.showInactive();
        const measure = async (step) => {
          const read = () => run(`const c = document.querySelector("canvas").getBoundingClientRect(); return { inner: [innerWidth, innerHeight], canvas: [Math.round(c.width), Math.round(c.height)], over: document.documentElement.scrollWidth - innerWidth };`);
          const since = Date.now();
          await run(`await wait(500);`);
          let v = await read();
          // 창 크기 변경은 비동기라 화면이 따라올 때까지 기다린다 (최대 5초)
          while ((v.canvas[0] !== v.inner[0] || v.canvas[1] !== v.inner[1]) && Date.now() - since < 5000) {
            await run(`await wait(200);`);
            v = await read();
          }
          sizes.push({ step, outer: win.getSize(), content: win.getContentSize(), fullScreen: win.isFullScreen(), ...v, waitedMs: Date.now() - since });
        };
        for (const [w, h] of [[960, 540], [1600, 900], [400, 300]]) {
          win.setSize(w, h);
          await measure(`${w}×${h}`);
        }
        win.setFullScreen(true);
        await measure("전체 화면");
        win.setFullScreen(false);
        await measure("전체 화면에서 돌아옴");
      }
      const file = fs.existsSync(saveFile()) ? fs.readFileSync(saveFile(), "utf8") : null;
      const broken = path.join(app.getPath("userData"), "save.broken.json");
      console.log("SMOKE", JSON.stringify({ ...title, paused, screens, errors, opened, second, sizes, fileRuns: file === null ? null : (safeRuns(file) ?? "깨짐"), broken: fs.existsSync(broken) ? fs.readFileSync(broken, "utf8") : null }));
      // 제목 화면으로 다시 열고 종료 버튼으로 앱이 닫히는지 본다 (안 닫히면 위의 시간 초과)
      win.webContents.once("did-finish-load", () => void run(`await wait(500); button("종료").click();`).catch(() => {}));
      win.webContents.reload();
    } catch (e) {
      console.log("SMOKE 실패", String(e));
      app.exit(1);
    }
  });
}

function safeRuns(text) {
  try {
    return JSON.parse(text).runs;
  } catch {
    return null;
  }
}
app.on("window-all-closed", () => app.quit());
