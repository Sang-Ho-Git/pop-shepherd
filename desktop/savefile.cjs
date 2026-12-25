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

/** 시작할 때 쓸 세이브 글 (없으면 null). 임시 파일이 본 파일보다 새것이고 온전한 JSON이면 그것 */
function readSave(fs, file) {
  const main = read(fs, file);
  const tmp = read(fs, file + ".tmp");
  if (tmp && isJson(tmp.text) && (!main || tmp.time > main.time)) return tmp.text;
  return main ? main.text : null;
}

module.exports = { writeSave, readSave };
