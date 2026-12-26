# 팡클럽 데스크톱판 (Electron)

웹 빌드(`dist/pop-shepherd.html`)를 창에 띄운다. 게임 코드는 그대로이고, 여기에는 창·세이브 파일·스팀 연결만 있다.

```
cd desktop
npm install          # Electron (스팀까지 쓰려면 steamworks.js도 함께 깔린다)
npm start            # 웹 빌드 → 복사 → 실행
npm run smoke        # 점검: 앱을 띄워 제목 화면·세이브·일시정지·종료를 확인한다 (화면이 없으면 xvfb-run -a node smoke.cjs)
npm run dist:linux   # 리눅스 AppImage (desktop/dist/)
npm run dist:win     # 윈도우 설치 프로그램 + zip (윈도우에서, 또는 아래 GitHub 작업으로)
```

- 세이브: 브라우저 저장소와 함께 `userData/save.json`에도 쓴다. 시작할 때 이 파일이 있으면 그것이 기준이다. 스팀 자동 클라우드에 이 파일을 등록하면 된다. 임시 파일에 쓰고 바꿔치기하며, 실패하면 바로 덮어쓰고 남은 임시 파일은 다음에 켤 때 더 새것이면 쓴다. 깨진 세이브는 원본을 따로 남기고 새로 시작한다.
- 세이브 위치 (Electron `userData`, 폴더 이름은 `package.json`의 `productName` "팡클럽"):
  - 윈도우 `%APPDATA%\팡클럽\save.json`, 리눅스 `~/.config/팡클럽/save.json` (`XDG_CONFIG_HOME`이 있으면 그 아래).
  - 스팀 자동 클라우드를 켤 때 스팀웍스에 넣을 값(안): 루트 `WinAppDataRoaming`, 하위 폴더 `팡클럽`, 패턴 `save.json`. 리눅스는 루트 `LinuxXdgConfigHome`에 같은 하위 폴더. 한글 폴더 이름을 스팀이 그대로 받는지는 확인하지 않았다. 안 되면 `main.cjs`에서 `app.setPath("userData", …)`로 영문 폴더를 정하고 옛 파일을 옮겨야 한다.
  - `save.broken.json`(읽지 못한 원본)은 클라우드 패턴에 넣지 않는다.
- 설정의 "세이브 · 내보내기/가져오기"로 글이나 파일로 옮길 수 있다 (웹판과 데스크톱판 공용). 가져오면 `save.json`도 같이 바뀐다.
- 스팀: `desktop/steam_appid.txt`에 앱 ID 한 줄을 넣으면 붙는다. 없거나 스팀이 꺼져 있으면 스팀 없이 실행된다.
- 업적: 34개. API 이름(스팀웍스에 같은 이름으로 등록)과 조건은 `docs/achievements.md`.
- 키: F11 또는 Alt+Enter 전체 화면. 제목 화면에 종료 버튼이 생긴다.
- 아이콘: `build/icon.png`(512). 상점 바로가기 아이콘과 같은 그림이고 `tools/build-store.mjs`가 굽는다.
- 설치 파일: 리눅스 AppImage는 여기서 만들어 실행까지 확인했다. 윈도우는 `.github/workflows/desktop.yml`이 만든다 (Actions에서 "데스크톱 빌드"를 손으로 돌리거나 `desktop-v0.1.0` 같은 태그를 올린다. 결과는 그 실행의 Artifacts에 붙는다).
- 아직 안 한 것: 실제 스팀 앱 ID로 업적·오버레이 확인, 윈도우 설치 파일 실행 확인, 코드 서명(없으면 윈도우가 "알 수 없는 게시자" 경고를 띄운다).
