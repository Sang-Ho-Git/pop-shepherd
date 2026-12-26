// 데스크톱판 점검: 앱을 네 번 띄워 제목 화면·업적 호출·일시정지·세이브·종료를 확인한다.
//   node copy-game.cjs && node smoke.cjs   (화면이 없으면 xvfb-run -a node smoke.cjs)
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const electron = require("electron");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pangclub-smoke-"));
const file = (name) => path.join(dir, name);
let failed = 0;

function launch(label, env = { SMOKE_USER_DATA: dir }) {
  const r = spawnSync(electron, [__dirname, "--smoke", "--no-sandbox", "--lang=ko"], { env: { ...process.env, ...env }, encoding: "utf8", timeout: 90000 });
  const line = (r.stdout ?? "").split("\n").find((l) => l.startsWith("SMOKE {"));
  check(`${label}: 종료 버튼으로 정상 종료`, r.status === 0, `status ${r.status}\n${r.stdout}\n${r.stderr}`);
  return line ? JSON.parse(line.slice(6)) : {};
}

function check(label, ok, detail = "") {
  console.log(`${ok ? "통과" : "실패"} ${label}`);
  if (!ok) {
    failed++;
    if (detail) console.log(detail);
  }
}

const first = launch("처음 실행");
// 기본 창: 안쪽 1280×720, 화면이 작으면 작업 영역 안에서 최대. 어느 쪽이든 작업 영역을 넘지 않고 가운데
const near = (a, b) => Math.abs(a - b) <= 2;
const inArea = ({ outer: o, area: a }) => o.x >= a.x - 1 && o.y >= a.y - 1 && o.x + o.width <= a.x + a.width + 1 && o.y + o.height <= a.y + a.height + 1;
const opened = first.opened;
const wide = opened && (opened.content[0] >= 1280 || near(opened.outer.width, opened.area.width));
const tall = opened && (opened.content[1] >= 720 || near(opened.outer.height, opened.area.height));
check("기본 창: 안쪽 1280×720(또는 작업 영역 한계)이고 작업 영역 가운데", wide && tall && inArea(opened) && near(opened.outer.x - opened.area.x, (opened.area.width - opened.outer.width) / 2), JSON.stringify(opened));
console.log(`  · ${JSON.stringify(opened)}`);
check("제목: 종료가 있고 개발용 버튼이 없다", first.buttons?.includes("종료") && !first.buttons.includes("스테이지 시험") && !first.buttons.includes("테스트 설정"), JSON.stringify(first.buttons));
check("업적 호출·화면 콘솔 오류 없음", first.errors?.length === 0, JSON.stringify(first.errors));
check("포커스를 잃으면 일시정지", first.paused === true);

fs.copyFileSync(path.join(__dirname, "..", "tools", "saves", "meta2500.json"), file("save.json"));
const runs = JSON.parse(fs.readFileSync(file("save.json"), "utf8")).runs;
check("세이브 파일을 이어 읽는다", launch("파일 세이브").runs === runs);

fs.rmSync(file("save.json"));
const local = launch("파일 없이 저장소만");
check("저장소 세이브를 이어 읽고 파일을 다시 만든다", local.runs === runs && local.fileRuns === runs, JSON.stringify(local));

fs.writeFileSync(file("save.json"), "{깨진 파일");
const broken = launch("깨진 파일");
check("깨진 원본을 남기고 게임이 뜬다", broken.broken === "{깨진 파일" && broken.runs === runs, JSON.stringify(broken));

// 이름 바꾸기에 실패해 임시 파일만 새것으로 남은 경우
// 복사(copyFileSync)는 윈도우에서 원본의 수정 시각을 옮겨 온다. 게임처럼 새로 쓴다
fs.writeFileSync(file("save.json.tmp"), fs.readFileSync(path.join(__dirname, "..", "tools", "saves", "meta2500.json")));
fs.writeFileSync(file("save.json"), JSON.stringify({ ...JSON.parse(fs.readFileSync(file("save.json.tmp"), "utf8")), runs: 1 }));
fs.utimesSync(file("save.json"), new Date(Date.now() - 60000), new Date(Date.now() - 60000));
check("임시 파일이 더 새것이면 그것을 읽는다", launch("임시 파일").runs === runs);

// 직접 덮어쓰다 끊긴 본 파일: 임시 파일보다 새것이어도 깨졌으면 임시 파일을 읽는다
fs.writeFileSync(file("save.json.tmp"), fs.readFileSync(path.join(__dirname, "..", "tools", "saves", "meta2500.json")));
fs.utimesSync(file("save.json.tmp"), new Date(Date.now() - 60000), new Date(Date.now() - 60000));
fs.writeFileSync(file("save.json"), '{"version":');
check("잘린 본 파일 대신 온전한 임시 파일을 읽는다", launch("잘린 파일").runs === runs);

// 창 상태 되살리기
const area = opened.area;
const state = (v) => fs.writeFileSync(file("window.json"), JSON.stringify(v));
const want = { x: area.x + 8, y: area.y + 8, width: 1000, height: 600 };
state({ bounds: want });
const back = launch("창 자리 저장").opened;
check("저장한 창 크기·위치를 되살린다", back && ["x", "y", "width", "height"].every((k) => near(back.outer[k], want[k])), JSON.stringify(back));
check("끝낼 때 창 상태를 남긴다", JSON.parse(fs.readFileSync(file("window.json"), "utf8")).bounds?.width >= 900);
state({ bounds: { x: 90000, y: 90000, width: 1000, height: 600 } });
const lost = launch("화면 밖 자리").opened;
check("저장한 자리가 화면 밖이면 기본 창", lost && inArea(lost) && lost.outer.width >= Math.min(1280, area.width) - 2, JSON.stringify(lost));
state({ bounds: want, fullScreen: true });
const full = launch("전체 화면 저장").opened;
check("전체 화면으로 끝냈으면 전체 화면으로 켠다", full?.fullScreen === true, JSON.stringify(full));
fs.rmSync(file("window.json"), { force: true });

// 두 번째 실행과 창 크기·전체 화면
const win = launch("두 번 실행", { SMOKE_USER_DATA: dir, SMOKE_SECOND: "1" });
check("두 번째 실행은 화면 없이 바로 끝나고 먼저 창에 알려진다", win.second?.status === 0 && !win.second.ran && win.second.seen, JSON.stringify(win.second));
// 최소 크기(960×540)는 바깥 크기로 지켜지고, 화면 안쪽은 캔버스가 꽉 채우며 가로로 넘치지 않는다
const fills = (v) => v.canvas[0] === v.inner[0] && v.canvas[1] === v.inner[1] && v.over === 0 && v.outer[0] >= 960 && v.outer[1] >= 540;
check("창 크기·전체 화면을 바꿔도 화면이 창을 채운다", win.sizes?.length === 5 && win.sizes.every(fills) && win.errors?.length === 0, [...(win.sizes ?? []).map((v) => JSON.stringify(v)), JSON.stringify(win.errors)].join("\n"));
// 통과해도 잰 값을 남긴다 (운영체제마다 안쪽 크기가 달라 기록이 필요하다)
for (const v of win.sizes ?? []) console.log(`  · ${JSON.stringify(v)}`);

// 새 화면들이 오류 없이 열린다 (완주한 적 있는 세이브라야 끝없는 밤·오늘의 도전·꾸미기가 보인다)
fs.rmSync(file("save.json.tmp"), { force: true });
fs.copyFileSync(path.join(__dirname, "..", "tools", "saves", "meta2500.json"), file("save.json"));
const shown = launch("새 화면", { SMOKE_USER_DATA: dir, SMOKE_SCREENS: "1" });
for (const [name, result] of Object.entries(shown.screens ?? {})) check(`화면: ${name}`, result === "ok", result);
check("화면 열 곳을 모두 열었고 콘솔 오류가 없다", Object.keys(shown.screens ?? {}).length === 10 && shown.errors?.length === 0, JSON.stringify(shown.errors));
check("--dev 없이는 화면 어디에도 개발 단추가 없다", !shown.buttons?.some((b) => /개발자 도구|스테이지 시험|테스트 설정/.test(b)), JSON.stringify(shown.buttons));

// 옛 한글 폴더의 세이브는 새 영문 폴더로 옮겨 오고, 옛 것은 남는다
const appData = fs.mkdtempSync(path.join(os.tmpdir(), "pangclub-appdata-"));
const oldFile = path.join(appData, "팡클럽", "save.json");
const newFile = path.join(appData, "PopClub", "save.json");
fs.mkdirSync(path.dirname(oldFile), { recursive: true });
fs.copyFileSync(path.join(__dirname, "..", "tools", "saves", "meta2500.json"), oldFile);
const moved = launch("옛 폴더에서 옮기기", { SMOKE_APP_DATA: appData });
check("옛 폴더의 세이브를 영문 폴더로 옮겨 읽고 옛 것은 남긴다", moved.runs === runs && fs.existsSync(newFile) && fs.existsSync(oldFile), JSON.stringify(moved));
// 새 폴더에 이미 있으면 옛 것으로 덮지 않는다
fs.writeFileSync(oldFile, JSON.stringify({ ...JSON.parse(fs.readFileSync(oldFile, "utf8")), runs: 99 }));
check("새 폴더 세이브가 있으면 옛 것으로 덮지 않는다", launch("다시 실행", { SMOKE_APP_DATA: appData }).runs === runs);
fs.rmSync(appData, { recursive: true, force: true });

fs.rmSync(dir, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
