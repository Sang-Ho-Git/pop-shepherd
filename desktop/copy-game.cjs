// 웹 빌드를 데스크톱 폴더로 복사한다 (패키지에 함께 넣기 위해)
const fs = require("node:fs");
const path = require("node:path");
fs.copyFileSync(path.join(__dirname, "..", "dist", "pop-shepherd.html"), path.join(__dirname, "game.html"));
