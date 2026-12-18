# 팡클럽 데스크톱판 (Electron)

웹 빌드(`dist/pop-shepherd.html`)를 창에 띄운다. 게임 코드는 그대로이고, 여기에는 창·세이브 파일·스팀 연결만 있다.

```
cd desktop
npm install          # Electron (스팀까지 쓰려면 steamworks.js도 함께 깔린다)
npm start            # 웹 빌드 → 복사 → 실행
npm run smoke        # 점검: 창이 뜨고 세이브 파일이 써지는지 보고 끝낸다
npm run dist         # 윈도우·리눅스 폴더 빌드 (electron-builder)
```

- 세이브: 브라우저 저장소와 함께 `userData/save.json`에도 쓴다. 시작할 때 이 파일이 있으면 그것이 기준이다. 스팀 자동 클라우드에 이 파일을 등록하면 된다.
- 스팀: `desktop/steam_appid.txt`에 앱 ID 한 줄을 넣으면 붙는다. 없거나 스팀이 꺼져 있으면 스팀 없이 실행된다.
- 업적 API 이름(스팀웍스에 같은 이름으로 등록): `WIN_RUN`(첫 완주), `WIN_HARD`(하드 완주), `UNLOCK_<캐릭터 ID 대문자>`(예: `UNLOCK_CUE`).
- 키: F11 또는 Alt+Enter 전체 화면. 제목 화면에 종료 버튼이 생긴다.
- 아직 안 한 것: 실제 스팀 앱 ID로 업적·오버레이 확인, 설치 파일 서명, 아이콘.
