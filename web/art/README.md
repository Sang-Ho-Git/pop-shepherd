# 그림 파일

게임이 불러 쓰는 배경·물건 그림이다. `npm run build:web` 때 한 파일(html) 안에 같이 들어간다.

| 파일 | 쓰이는 곳 | 크기 | 기준 |
| --- | --- | --- | --- |
| floor1~3.webp | 경기장 바닥 (스테이지 1~5, 6~10, 11~15) | 1440×810 | 경기장 전체. 어둡고 옅게 (방울이 주인공) |
| menu.webp | 메뉴 배경 | 1920×1080 | 화면을 덮게 잘라 쓴다 |
| block.webp | 블록(바위) | 300×300 | 팔각 블록, 투명 배경 |
| bumper.webp | 꽃 범퍼 | 300×300 | 가운데 기준으로 돈다 |
| cherry / coin / bomb.webp | 회복, 골드, 폭탄 | 128~160 | 투명 배경 |
| chest / chest-boss.webp | 상자 | 260×210 | 투명 배경 |
| post.webp | 울타리 모서리 기둥 | 128×128 | |
| shadow.webp | 물건 그림자 | 128×64 | 번진 타원 |
| hero-*.webp | 판 안 주인공 (shepherd 뽀글, cue 통통, olly 몽글, pale 알록, frost 꽁꽁, boomer 펑펑, breeze 살랑, spark 파직, sprout 새록, yoyo 빙글, twinkle 총총, prank 까불) | 176×176 | 몸 가운데 (88, 103), 몸 반지름 56 = 충돌 반지름. 오른쪽을 보는 모습. **얼굴은 비워 둔다** (render.ts의 drawHero가 바라보는 쪽으로 눈·입·볼을 그린다) |
| portrait-*.webp | 캐릭터 선택 화면 초상 | 360×270 | 배경까지 꽉 찬 그림. 잠긴 캐릭터는 CSS로 어둡게 |
| keg.webp | 펑펑의 폭죽 통 | 144×144 | 통 가운데 (폭의 0.5, 0.56). 심지 불꽃은 게임이 덧그린다 |
| ice.webp | 언 방울의 얼음 껍질 | 128×128 | 방울 위에 얹는다. 가운데를 비워 방울 색과 표식이 보이게 한다 |
| boss-*.webp | 보스 장식과 얼굴 (wool_giant 솜사탕 거인, moon_bubble 보름달 방울, rainbow_shepherd 무지개 대왕) | 288×288 | 몸 반지름 80, 몸 가운데 (폭의 0.5, 폭의 0.56). 아래 참고 |
| elite-*.webp | 엘리트 장식과 얼굴 (chief_jelly 대장, chameleon 변덕, armored 갑옷) | 180×180 | 몸 반지름 50, 몸 가운데는 보스와 같은 비율 |
| floor4.webp | 끝없는 밤 바닥 (16스테이지부터) | 1440×810 | 다른 바닥처럼 경기장 전체에 늘려 쓴다 |
| charm-*.webp | 색 방울에 얹는 장식 (stone 돌, twin 쌍둥이, baby 아기, umbrella 우산, umbrella-broken 접힌 우산) | 160×160 | 몸 가운데 (80, 102), 몸 반지름 48 (render.ts의 CHARM_ART). 눈과 입 표식 자리는 비운다 |
| charm-squirt.webp | 물총 (겨누는 쪽으로 돌린다. 그림은 오른쪽을 겨눈 모습) | 120×99 | 원화 160×132에서 몸 가운데 (-34, 60), 몸 반지름 98 (GUN_ART) |
| altar.webp, blade.webp, cotton.webp, drop.webp, glove.webp | 위험 제단, 회오리 칼날, 보스의 솜사탕 뭉치, 물총알, 바꿔치기의 마술 장갑 | 240, 128, 96, 108×72, 96 | 제단의 촛불은 render.ts가 그린다. 물총알은 오른쪽을 향하고 기준점은 (0.667, 0.5) |
| icons.webp | 무기 11·패시브 11·도전 카드 2·그 밖 8·영구 강화 항목 29·나중에 더한 캐릭터 12명의 무기 12와 강화 36·바로 팡 카드 3·갈림길 3 (카드, HUD, 상점, 상자, 일시정지, 영구 강화) | 640×1200 | 80px 칸 8×15 (끝의 두 칸은 비어 있다). 차례는 build-art.mjs의 ICON_ORDER = web/art.ts의 ICONS. 무기는 파란 네모, 패시브는 분홍 동그라미, 도전은 주황 팔각, 그 밖은 청록 동그라미. HUD에서 20px로 보인다. 진화 표시(금테·별)는 CSS |

보스·엘리트 그림에는 **몸 색을 넣지 않는다.** 몸 색은 게임 규칙이라(맞는 색 공, 색 바뀜, 색약 보조) 색 몸통과 색 표식은 render.ts가 칠하고, 그 위에 색 중립 장식만 얹는다. 몸통 아래쪽(표식 자리)은 비워 둔다.

게임에 넣지 않는 그림: `assets/store/keyart.webp` (1920×1080, 스팀 캡슐 바탕. 글자 없음, 로고는 가운데 위 달 자리에 얹는다). 같은 도구가 굽지만 web/art.ts에는 연결하지 않는다.

## 다시 굽기

지금 그림은 `tools/build-art.mjs` 안의 벡터 원화를 구운 것이다.

    node tools/build-art.mjs && npm run build:web

일부만 다시 구울 때는 이름을 붙인다: `node tools/build-art.mjs block coin`

바닥 세 장은 타일 모양과 가운데 문양이 다르다: 1 팔각+마름모와 별빛, 2 벌집과 꽃, 3 마름모와 물결.
게임에서는 타일 한 칸이 화면에서 130~170px로 크게 보인다. 볼록한 명암, 둥근 타일, 박힌 원판은 물건이나 구멍처럼 읽히므로 넣지 않는다.
가운데 문양은 얇은 선으로만 그린다. 밝기는 평균 39~45(0~255)쯤으로 어둡게 둔다.

## 다른 그림으로 바꾸기 (AI 그림, 외주 그림)

같은 이름·같은 비율의 webp로 바꿔 넣고 `npm run build:web`만 돌리면 된다 (물건은 투명 배경, 물건이 그림 가운데에 꽉 차게).
이때 `tools/build-art.mjs`를 다시 돌리면 덮어쓰이므로, 바꾼 그림은 그 도구의 목록(ASSETS)에서 빼 둔다.

이미지 생성 도구에 넣을 글 예시:

- 바닥: "top-down 2D game arena floor, dark navy night candy playground, soft rounded glossy tiles, faint court lines and a star emblem in the center, very dark and low contrast, stylized casual game art, orthographic view from directly above, no characters, no text, 16:9"
- 물건: "single game item icon, glossy candy style, thick dark navy outline, soft highlights, centered, transparent background, casual arcade game art" + 물건 이름 (octagonal jelly gem block / pink flower bumper / pair of cherries / gold star coin / round black bomb / purple treasure chest with gold bands)

## 압축

게임에 들어가는 그림은 png로 구운 뒤 `tools/webp.mjs`(→ `tools/webp.py`, `python3`와 `pip install pillow` 필요)로 압축한다. 브라우저가 바로 굽는 것보다 같은 품질에서 6%쯤 작다. 품질 값은 `tools/build-art.mjs`의 `ASSETS`, 업적 시트는 `tools/build-badges.mjs`에 있다. 이미 구운 webp를 다시 압축하지 말고 늘 원화에서 다시 굽는다.
