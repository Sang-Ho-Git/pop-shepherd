# 상점 이미지

스팀 상점과 라이브러리에 올릴 그림이다. **게임 빌드에는 들어가지 않는다.**

> 크기와 형식은 **2026-12-24에 스팀웍스 공식 문서와 대조했다** (partner.steamgames.com/doc/store/assets 의 standard, libraryassets, features/achievements/ach_guide).

지킬 것:
- 캡슐에는 게임 제목 말고 다른 글(인용문, 홍보 문구)을 넣지 않는다.
- 라이브러리 히어로는 png이고 글자·로고가 없어야 한다. 창 크기가 바뀌어도 안 잘리는 **안전 영역은 가운데 860×380** (반크기 1920×620 기준. 원본에서는 가운데 1720×760, x 1060~2780, y 240~1000)이다. 주인공 얼굴은 모두 그 안에 둔다.
- 라이브러리 로고는 투명 png, 너비 1280 또는 높이 720.
- 작은 캡슐에서 184×69와 120×45가 자동으로 만들어진다. 그 크기에서도 제목이 읽혀야 한다.
- 업적 아이콘은 256×256 png.
- 스크린샷은 1920×1080 이상. `screenshots/`(한국어)·`screenshots-en/`(영어)에 13장씩 (판 안 7, 레벨업 카드, 도감, 오늘의 도전, 캐릭터 선택(열네 명 모두 열린 화면), 총총 별가루, 까불 바꿔치기). `node tools/screenshots.mjs --out <폴더>`로 후보를 다시 찍어 고른다.

| 파일 | 크기 | 쓰이는 곳 |
| --- | --- | --- |
| capsule_header.jpg | 920×430 | 상점 헤더 캡슐 |
| capsule_small.jpg | 462×174 | 상점 작은 캡슐. 로고가 거의 가득 (184×69, 120×45로 줄여도 읽힌다) |
| capsule_main.jpg | 1232×706 | 상점 메인 캡슐 |
| capsule_vertical.jpg | 748×896 | 상점 세로 캡슐 |
| library_capsule.jpg | 600×900 | 라이브러리 캡슐 |
| library_header.jpg | 920×430 | 라이브러리 헤더 (상점 헤더와 같은 그림) |
| library_hero.png | 3840×1240 | 라이브러리 히어로. 글자·로고 없음 |
| library_logo.png | 1280×560 | 라이브러리 로고 (투명) |
| logo.png | 1280×560 | 로고 원본 (투명) |
| app_icon.jpg | 184×184 | 앱 아이콘 |
| shortcut_icon.png | 256×256 | 바로가기 아이콘 (앱 아이콘과 같은 그림) |
| page_background.jpg | 1438×810 | 상점 페이지 배경 (선택 항목). 어둡고 잔잔하게, 글자·로고 없음 |
| keyart.webp | 1920×1080 | 대표 그림. 글자 없음 |
| achievements/*.png | 256×256 | 업적 아이콘. `_locked`는 미달성 |

## 업적

36개. ID·이름·설명·조건·아이콘에 그릴 것은 `docs/achievements.md`에 있다. 이름은 게임이 부르는 ID와 같다 (`src/progression/achievements.ts`).
36개 모두 `<ID>.png`와 `<ID>_locked.png`가 있다. 미달성(`_locked`)은 같은 그림을 어두운 회색으로 구운 것이다.
몽글은 처음부터 열려 있어 해금 업적이 없다. 하드 모드로 완주하면 WIN_RUN과 WIN_HARD가 함께 불린다.

## 다시 굽기

    node tools/build-store.mjs                 # 전부
    node tools/build-store.mjs capsule logo    # 이름이 이 글자로 시작하는 것만
    node tools/build-art.mjs keyart            # 대표 그림

열네 주인공이 다 나오는 것: 대표 그림, 헤더, 메인 캡슐, 라이브러리 히어로. 좁은 세로 캡슐과 라이브러리 캡슐에는 넷(세로: 파직·총총·몽글·펑펑, 라이브러리: 통통·까불·몽글·뽀글)과 보스 보름달 방울만 크게 넣었고, 작은 캡슐에는 로고만 있다.
주인공이 줄지어 나오는 대표 그림, 헤더, 메인 캡슐, 라이브러리 히어로는 아직 열두 명이다 (후룩·야호는 다시 그려야 함). 좁은 세로 캡슐과 라이브러리 캡슐에는 넷(세로: 파직·총총·몽글·펑펑, 라이브러리: 통통·까불·몽글·뽀글)과 보스 보름달 방울만 크게 넣었고, 작은 캡슐에는 로고만 있다.
구도(로고·주인공·방울 자리)는 `tools/build-store.mjs`의 `LAYOUT`에 크기마다 따로 있다. 주인공과 풍경 원화는 `tools/build-art.mjs`의 것을 같이 쓴다.
로고 글자는 게임에 들어 있는 Jua(SIL Open Font License 1.1)의 윤곽선을 바탕으로 그렸다.

## 영어판 (12/26)
- `node tools/build-store.mjs --en` → `en/`: 영어 제목이 들어간 로고·캡슐·라이브러리 표지 8장. 제목은 임시 "Pop Club" (확정 전). 대표 그림·라이브러리 히어로·배경·아이콘은 글자가 없어 같은 것을 쓴다. 글자 윤곽선은 `tools/logo-latin.mjs` (제목이 바뀌면 다시 뽑아야 한다).
- `node tools/screenshots.mjs --lang en` → `screenshots-en/`. 13장씩 있다 (12/26 빌드, 열두 명 때 찍은 것. 선택 화면은 다시 찍어야 함).

## 예고 영상 초안

| 파일 | 언어 | 길이 | 해상도 | 크기 | 소리 |
| --- | --- | --- | --- | --- | --- |
| `trailer/trailer-ko.webm` | 한국어 | 39초 | 1920×1080, 30fps (VP9) | 8.7MB | **없음** |
| `trailer/trailer-en.webm` | 영어 | 39초 | 1920×1080, 30fps (VP9) | 8.7MB | **없음** |

- 장면: 제목 → 초반 연쇄 → 쿠션 → 레벨업 카드 → 상자 진화 → 보름달 월식 → 끝없는 밤 → 캐릭터 선택.
- 다시 만들기: `npm run build:web && node tools/trailer.mjs --lang ko|en` (ffmpeg 필요, 하나에 6~7분). 게임 시계를 1/30초씩 넘기며 한 장씩 찍어 GPU 없이도 끊기지 않고, 난수를 고정해 같은 장면이 나온다. 장면 주소·길이는 파일 안 `SCENES` 표에서 고친다. 저장소 용량을 위해 화면이 크게 바뀐 때만 다시 넣는다.
- 스팀에 올리기 전에: mp4 변환(`ffmpeg -i trailer-ko.webm -c:v libx264 -crf 18 -pix_fmt yuv420p trailer-ko.mp4`), 배경 음악, 끝 화면(제목·출시일).
