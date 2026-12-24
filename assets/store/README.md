# 상점 이미지

스팀 상점과 라이브러리에 올릴 그림이다. **게임 빌드에는 들어가지 않는다.**

> **올리기 전에 스팀웍스 문서의 그래픽 자산(상점·라이브러리·업적) 항목에서 크기와 형식을 다시 확인할 것.**
> 아래 캡슐·라이브러리 크기는 검색으로 확인한 값이고, 공식 문서를 직접 열어 보지는 못했다. 업적 아이콘 크기도 확인이 필요하다.

| 파일 | 크기 | 쓰이는 곳 |
| --- | --- | --- |
| capsule_header.jpg | 920×430 | 상점 헤더 캡슐 |
| capsule_small.jpg | 462×174 | 상점 작은 캡슐. 로고가 거의 가득 (184×69, 120×45로 줄여도 읽힌다) |
| capsule_main.jpg | 1232×706 | 상점 메인 캡슐 |
| capsule_vertical.jpg | 748×896 | 상점 세로 캡슐 |
| library_capsule.jpg | 600×900 | 라이브러리 캡슐 |
| library_header.jpg | 920×430 | 라이브러리 헤더 (상점 헤더와 같은 그림) |
| library_hero.jpg | 3840×1240 | 라이브러리 히어로. 글자·로고 없음 |
| library_logo.png | 1280×560 | 라이브러리 로고 (투명) |
| logo.png | 1280×560 | 로고 원본 (투명) |
| app_icon.jpg | 184×184 | 앱 아이콘 |
| keyart.webp | 1920×1080 | 대표 그림. 글자 없음 |
| achievements/*.jpg | 256×256 | 업적 아이콘. `_locked`는 미달성 |

## 업적

이름은 게임이 부르는 ID와 같다 (`web/main.ts`의 `desktop.achieve`).

| ID | 조건 |
| --- | --- |
| WIN_RUN | 런 완주 |
| WIN_HARD | 하드 모드 런 완주 |
| UNLOCK_SHEPHERD / UNLOCK_CUE / UNLOCK_PALE | 뽀글 / 통통 / 알록 해금 |

몽글은 처음부터 열려 있어 해금 업적이 없다. 하드 모드로 완주하면 WIN_HARD만 불린다 (WIN_RUN은 따로 불리지 않는다).

## 다시 굽기

    node tools/build-store.mjs                 # 전부
    node tools/build-store.mjs capsule logo    # 이름이 이 글자로 시작하는 것만
    node tools/build-art.mjs keyart            # 대표 그림

구도(로고·주인공·방울 자리)는 `tools/build-store.mjs`의 `LAYOUT`에 크기마다 따로 있다. 주인공과 풍경 원화는 `tools/build-art.mjs`의 것을 같이 쓴다.
로고 글자는 게임에 들어 있는 Jua(SIL Open Font License 1.1)의 윤곽선을 바탕으로 그렸다.
