// 세이브 파일 쓰기·읽기 (fs를 받아서 테스트할 수 있게 뺐다)
// 쓰기: 임시 파일에 쓰고 이름을 바꾼다. 윈도우에서 백신·클라우드가 파일을 잡고 있으면 이름 바꾸기가 실패할 수 있어
// 그때는 본 파일에 바로 덮어쓴다. 그것도 실패하면 임시 파일이 남고, 다음에 켤 때 더 새것이면 그것을 쓴다.

function writeSave(fs, file, text) {
  const tmp = file + ".tmp";
  try {
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, file);
    return true;
  } catch {
    try {
      fs.writeFileSync(file, text);
    } catch {
      return false;
    }
    try {
      fs.unlinkSync(tmp);
    } catch {
      // 남아 있어도 본 파일이 더 새것이다
    }
    return true;
  }
}

function read(fs, file) {
  try {
    return { text: fs.readFileSync(file, "utf8"), time: fs.statSync(file).mtimeMs };
  } catch {
    return null;
  }
}

function isJson(text) {
  try {
    return typeof JSON.parse(text) === "object";
  } catch {
    return false;
  }
}

/**
 * 시작할 때 쓸 세이브 글 (없으면 null). 임시 파일이 온전한 JSON이고, 본 파일이 없거나 더 낡았거나 깨졌으면 그것.
 * (본 파일에 바로 덮어쓰다 끊기면 잘린 본 파일이 임시 파일보다 새것으로 남는다)
 */
function readSave(fs, file) {
  const main = read(fs, file);
  const tmp = read(fs, file + ".tmp");
  if (tmp && isJson(tmp.text) && (!main || tmp.time > main.time || !isJson(main.text))) return tmp.text;
  return main ? main.text : null;
}

/**
 * 옛 저장 폴더(한글 이름)에서 새 폴더로 옮겨 온다. 새 폴더에 세이브가 이미 있으면 아무것도 하지 않는다.
 * 옛 것은 지우지 않는다. 설정(음량·키·색 보정)이 든 브라우저 저장소 폴더도 새 쪽에 없으면 복사한다.
 */
function migrateSave(fs, path, oldDir, newDir) {
  if (path.resolve(oldDir) === path.resolve(newDir)) return false;
  const file = path.join(newDir, "save.json");
  if (fs.existsSync(file) || fs.existsSync(file + ".tmp")) return false;
  const text = readSave(fs, path.join(oldDir, "save.json"));
  if (text === null) return false;
  try {
    fs.mkdirSync(newDir, { recursive: true });
    const from = path.join(oldDir, "Local Storage");
    const to = path.join(newDir, "Local Storage");
    if (fs.existsSync(from) && !fs.existsSync(to)) fs.cpSync(from, to, { recursive: true });
  } catch {
    // 설정을 못 옮겨도 세이브는 옮긴다
  }
  return writeSave(fs, file, text);
}

module.exports = { writeSave, readSave, migrateSave };
