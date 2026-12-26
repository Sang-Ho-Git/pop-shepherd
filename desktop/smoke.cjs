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
  const r = spawnSync(electron, [__dirname, "--smoke", "--no-sandbox", "--lang=ko"], { env: { ...process.env, ...env }, encoding: "utf8", timeout: 60000 });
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
