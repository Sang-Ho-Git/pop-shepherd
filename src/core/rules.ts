/**
 * 코어 규칙 명세 v1 (구조 트리 1.x, 5.3).
 * 설계 문서 "팡클럽 구조 트리와 로드맵"의 "코어 규칙 명세" 탭과 같은 값이다.
 * 값을 바꾸면 문서도 함께 고친다.
 */
export const RULES = {
  /** 판 기록(해금 과제)의 기준: 한 번에 이 수 이상이면 큰 팝, 연쇄가 이 단계까지 이어지면 긴 연쇄 */
  record: { bigPop: 8, longChain: 8 },
  /** 5.3 고정 틱: 초당 60틱. 렌더링 속도와 무관하게 시뮬레이션은 이 간격으로만 진행한다. */
  tickHz: 60,

  /** 기준 화면과 아레나 크기 (px). 아레나는 울타리로 둘러싸인 직사각형. */
  view: { w: 1280, h: 720 },
  arena: { w: 1920, h: 1080 },

  /** 1.1 조작 */
  player: {
    radius: 16,
    /** 이동속도 160px/s × 캐릭터 move_speed */
    baseSpeed: 160,
    /** 접촉 피해를 받은 뒤 무적 시간 (s) */
    iframes: 0.5,
    /** 부활할 때 체력 비율과 무적 시간 */
    reviveHpFrac: 0.5,
    reviveIframes: 2,
    /**
     * 접촉 피해 방식: "worst" = 닿은 적 중 가장 센 한 마리, "sum" = 닿은 적마다 (방어는 마리마다 적용).
     * "sum"은 평균 체력은 거의 바꾸지 않고 포위됐을 때만 치명적이 된다 (시뮬: 사망 0 → 3/30, 체력 57 → 56%).
     */
    contactMode: "sum" as "worst" | "sum",
  },

  /** 1.1 액티브 버튼 "휘슬": 대형 충격파. 직접 피해 없음, 연쇄 단계 0. */
  whistle: { radius: 360, knock: 500, cooldown: 60 },

  /** 1.2 물리 */
  physics: {
    /** 발사 상태 지수 감속 계수 (1/s). 비행 거리 = (v0 - launchEndSpeed) / damping */
    damping: 2.5,
    /** 이 속도 아래로 떨어지면 발사 상태가 끝난다 (px/s) */
    launchEndSpeed: 120,
    /** 접촉 판정 여유: 두 원 사이 거리 ≤ 반지름 합 + contactSlack */
    contactSlack: 4,
    /** "부딪침"으로 인정하는 최소 접근 속도 (px/s). 이미 붙어 있는 적끼리 함께 밀릴 때는 매치가 일어나지 않는다. */
    impactSpeed: 60,
    /** 다른 색 충돌의 반발 계수 (0 = 완전 비탄성, 1 = 완전 탄성) */
    restitution: 0.3,
    /** 발사된 적이 울타리에 튕길 때 남는 속도 비율 */
    wallRestitution: 0.8,
    /** 탄성 패시브·핀볼로 튕길 때 남는 속도 비율. 11/25 전에는 1(잃지 않음)이라 고레벨에서 너무 멀리 튀었다 (사용자 실플레이 피드백) */
    elasticKeep: 0.92,
    /** 평소 상태 적끼리 겹침 해소 비율 (틱당) */
    separation: 0.5,
    /** 다른 색 충돌로 멈춘 적의 기절 시간 (s) */
    stunTime: 0.5,
  },

  /**
   * 1.3 같은 색 응집: 평소 상태 적은 radius 안의 같은 색 쪽으로 speed만큼 끌린다 (추적 속도에 더해짐).
   * 뒤섞인 덩어리가 시간이 지나며 색 조각으로 나뉘어, 날려서 맞출 목표가 생긴다. 0이면 끈다.
   * mode "flock" (11/25 시험안, 기본 아님): 개별 끌림 대신 같이 소환된 짝이 한 무리로 같은 방향으로 걷는다 (대형 유지).
   *   무리 중심에서 flockLeave(px) 넘게 떨어진 적(날아갔다 내려앉은 적 등)이나 색이 바뀐 적은 무리를 떠나 혼자 걷는다.
   * smooth (11/25 가다듬기, 기본): 이웃 방향 단위벡터를 항상 같은 세기로 더하면 붙은 뒤에도 방향이 틱마다 뒤집혀 비비는 움직임이 생긴다.
   *   ① 이미 닿은 같은 색 이웃은 끌지 않는다 (떨어진 이웃은 그대로 끈다) ② 닿은 거리에서 ramp(px)에 걸쳐 0 → 1로 세지는 거리 가중 (가까울수록 약하게)
   *   ③ 끌림 벡터를 틱마다 목표로 blend 비율만큼만 따라가게 보간 (급하게 꺾이지 않음). false면 예전 동작.
   */
  cohesion: { radius: 130, speed: 35, mode: "pull" as "pull" | "flock", flockLeave: 70, smooth: true, ramp: 25, blend: 0.3 },

  /**
   * 큐 고유 특성 "쓰리쿠션": 큐의 무기로 날린 적에 맞아 날아간 적(캐롬)도 쿠션을 거친 샷으로 친다.
   * 울타리 쿠션과 함께, 쿠션을 거친 팝은 경험치 +50%, 팝 충격파 반경 +30% (쿠션 마스터).
   * 다른 색을 벽처럼 반사하는 안은 쿠션 팝이 판당 1.9회뿐이라 버렸다. 캐롬은 판당 약 20회.
   */
  threeCushion: { xpBonus: 0.5, shockBonus: 0.3 },

  /** 1.4 충돌 매치, 1.5 매치 보상 */
  match: {
    minSize: 3,
    /** 이 크기 이상이면 팝 충격파. 4에서 3으로 내려 연쇄 기회를 늘렸다 (막힘 조정, 시뮬 확인). */
    shockwaveMin: 3,
    /** 이 크기 이상이면 색 폭탄 드롭 */
    bombMin: 5,
    /** 팝 충격파 반경 = base + perExtra × (크기 - shockwaveMin), 캐릭터 chain_radius 배율 적용 */
    shockRadiusBase: 90,
    shockRadiusPerExtra: 15,
    /** 450에서 800으로 올림: 무기 충격파를 세게 하면 색 조각이 흩어져 연쇄가 줄어서, 연쇄를 일으키는 쪽을 함께 올렸다 (시뮬 확인). */
    shockKnock: 800,
    /**
     * 색 폭탄은 레어 아이템이다 (판당 20~30개가 떨어지던 것을 스테이지당 1~3개로).
     * 5마리 매치 8%, 6마리 이상 15%, 연쇄 2단계 이상이면 2배, 행운 1당 +100%. 스테이지당 최대 2개.
     * 드물어진 만큼 효과는 주운 자리 기준 화면 전체 (흔할 때는 다음 매치 재료까지 쓸어 버려 연쇄를 망쳤다).
     */
    bombChance5: 0.08,
    bombChance6: 0.15,
    bombChainMul: 2,
    bombMaxPerStage: 2,
    /** 플레이어가 폭탄을 줍는 거리 (중심 간) */
    bombPickupRange: 40,
  },

  /** 1.5 연쇄 */
  chain: {
    /** 팝 충격파에 날아간 적이 이 시간 안에 일으킨 팝만 연쇄로 인정 (s) */
    window: 1.0,
    /** 연쇄 단계마다 경험치 배율 ×1.5 */
    xpPerStep: 1.5,
    /** 배율을 셀 때 연쇄 단계 상한 (×1.5^8 ≈ 25.6). 보스 팝 피해 배율에도 쓴다 */
    maxDepth: 8,
  },

  /**
   * 스테이지 안 회복: 연쇄 2번째 팝부터(단계 1 이상) 우유병이 떨어진다. 잘 플레이한 보상으로만 회복된다.
   * 확률 × (1 + heal_find). 주우면 최대 체력의 healFrac 회복, lifetime초 뒤 사라짐.
   */
  /** lateFrom 스테이지부터 드롭 확률 ×lateDropMul, 회복량 ×lateHealMul (11/26: 후반이 너무 쉬워짐) */
  heal: { minChainDepth: 1, dropChance: 0.15, healFrac: 0.08, lifetime: 20, pickupRange: 40, lateFrom: 10, lateDropMul: 0.6, lateHealMul: 0.7 },

  /**
   * 스테이지 클리어 (생존형): duration이 끝나면 wrapUpSeconds 동안 소환이 멈춘 "마무리 시간".
   * 그사이 팝의 경험치는 +wrapUpXpBonus. 마무리 시간이 끝나면 남은 적은 사라지고 클리어.
   * 남은 적은 벌이 아니라 놓친 보상이다 (짝 안 맞는 잔챙이 때문에 막히지 않는다).
   */
  /** 엘리트·보스 (기획: 보스·엘리트·드롭 탭) */
  boss: {
    /** 팝 피해 = 터진 적 수 × 이 값 × 연쇄 배율, 약점 색이면 ×weakMul */
    popDamagePerEnemy: 12,
    weakMul: 2,
    /** 보스가 살아 있는 동안 일반 소환 간격 배율 */
    spawnSlowdown: 3,
    /** 소환한 졸개가 서는 거리 (보스 반지름 바깥) */
    summonGap: 30,
    /** 엘리트가 받는 출현 구간 속도 배율의 상한 (보스는 받지 않는다) */
    eliteSpeedCap: 1.3,
    /** 처치형 스테이지의 안전 시간 제한 (시뮬이 끝나지 않는 것을 막는다) */
    hardLimit: 900,
    /** 그로기 동안 받는 피해 배율 (팝·약점 공 모두). 그로기 중에는 어느 색 공을 맞혀도 약점 직격으로 친다 */
    groggyMul: 1.5,
    /** 약점 공 직격 피해의 쿠션 보너스: 1 + 쿠션 수(최대 3) × 이 값 */
    weakCushionBonus: 0.5,
    /** 보호막은 이 시간이 지나면 저절로 풀린다 (그로기 없이). 못 깨도 판이 멈추지 않게 */
    shieldTimeout: 25,
    /** 공격 피해 배율 (기준: 적 params.hit × 스테이지 contactMul) */
    attackMul: { slam: 1, dash: 1, fan: 0.45, splash: 0.9, tongue: 0.8, rain: 0.5, ring: 0.4, waltz: 0.5, spotlight: 0.5 } as Record<string, number>,
    /** 탄: 반지름, 속도(px/s), 수명(s) */
    shotRadius: 11,
    shotSpeed: 360,
    shotLife: 2.2,
  },
  /**
   * 페인트 총 조정. 11/21 시뮬: 칠하고 밀어 넣으면 페인트 혼자 팝의 56~62%를 일으켜 플레이어 몫이 없었다.
   * 그래서 밀지 않고(push false), 색 공 규칙에서는 지금 든 공 색으로 칠한다(toBall). 판을 깔고 마무리는 플레이어가 한다.
   * push: 칠한 적을 옆 무리 쪽으로 밀어 부딪히게 하는지
   * dry: 칠한 적이 매치에 끼지 못하는 시간 (s, 물감이 마르는 중)
   * toBall: 색 공 규칙에서 옆 무리 색 대신 지금 든 공 색으로 칠한다
   */
  paint: { push: false, dry: 0, toBall: true },
  /** 반사벽: 동시에 서 있는 벽 수 상한 (넘으면 오래된 벽부터 사라진다). 진화 만화경이 삼각형을 겹겹이 세워 화면을 덮던 문제 */
  /** front·ballPass: 비교 실험용 (front = 예전처럼 플레이어 앞에 세움, ballPass = 공이 벽을 지나감). 게임에서는 둘 다 false */
  /** oneSet: 새 벽을 세우면 같은 무기의 이전 벽을 치움 (11/24) */
  /** areaCap: 벽 길이에 반영하는 무기 범위(area) 보너스 상한 (11/25: 프리즘 렌즈·영구 강화·캐릭터 범위가 곱해져 만화경 한 장이 500px을 넘어 화면을 가로질렀다) */
  wall: { maxActive: 99, oneSet: true, front: false, ballPass: false, areaCap: 1.2 },
  /** 자석 토템 영역 반경에 반영하는 무기 범위(area) 보너스 상한 (11/25: 범위 보너스가 크면 영역이 화면 절반을 덮었다. 반사벽 wall.areaCap과 같은 값) */
  totem: { areaCap: 1.2 },
  /** 일반 적 기믹 */
  traits: {
    runnerFlee: 220,
    /** 돌방울: 무리에 끼어 터지면 팝 충격파가 이만큼 커진다 */
    heavyShock: 1.35,
    /** 우산 방울: 이 거리 안의 일반 방울은 우산이 멀쩡한 동안 매치 무리에 끼지 않는다 */
    guardRadius: 80,
    /** 물총 방울: 이 거리에서 멈추고, back 안으로 들어오면 천천히 물러난다 */
    sniperStay: 340,
    sniperBack: 210,
    /** 물총: 쏘는 간격, 조준선이 보이는 시간, 탄 속도·반지름·수명, 피해(스테이지 닿는 피해 배율 적용 전), 쏠 수 있는 거리 */
    sniperEvery: 4.5,
    sniperAim: 1.0,
    shotSpeed: 230,
    shotRadius: 9,
    shotLife: 2.4,
    shotDamage: 4,
    sniperRange: 520,
    /** 동시에 살아 있을 수 있는 수 (넘으면 말랑 방울이 대신 나온다) */
    cap: { sniper: 6, guard: 3, split: 16 } as Record<string, number>,
  },
  /** 맵 기믹: 개울 안 걷는 속도 배율, 안개 시야 반경 (화면) */
  terrain: { streamSlow: 0.6, fogRadius: 380, windWalk: 45, windLaunch: 650, bumperBoost: 1.3, bumperKick: 380, bumperMax: 950 },
  /** 색 공 던지기 (실험 규칙). 당구공처럼 굴러가며 느려지고, 쿠션(울타리·바위·반사벽)에서 튕긴다 */
  ball: {
    /** 던질 때 속도 (px/s), 이보다 느려지면 멈춰 사라지는 속도, 공 반지름 */
    speed: 1400,
    minSpeed: 200,
    radius: 12,
    /** 쿠션 없이 곧게 굴러가는 거리 (px). 감속은 여기서 정한다: 속도가 거리에 비례해 준다 */
    range: 750,
    cooldown: 0.45,
    /** 쿠션 한 번 튕길 때 남는 속도 (큐는 쓰리쿠션 특성으로 덜 잃는다), 범퍼는 오히려 빨라진다 */
    railKeep: 0.9,
    cueRailKeep: 0.97,
    bumperBoost: 1.15,
    /** 다른 색·엘리트·보스에 맞으면 당구공처럼 맞고 튕긴다 (적은 살짝 밀리기만). 남는 속도 */
    carom: true,
    caromKeep: 0.7,
    /** 큐(쓰리쿠션 특성): 다른 색에 맞고 튕기는 것도 쿠션으로 센다 (당구의 캐롬) */
    cueCaromCushion: true,
    /** 색 공 규칙의 킥: 찬 적을 이동 방향 ±kickAim° 안의 가장 가까운 같은 색 쪽으로 보낸다. 0이면 끔. 60°로 재 보니 양치기 16→14/72, 큐 14→11/36이라 끔 */
    kickAim: 0,
    /** 색 공 규칙에서 킥 쿨다운 배율. 킥이 같은 색 무리를 흩뜨려 양치기·큐가 약했다: ×1.5로 72판 완주 양치기 16 → 36, 큐 22 → 44 */
    kickCooldownMul: 1.5,
    /** 다른 색에 맞았을 때 살짝 밀어내는 거리 (px). 날리지 않는다 */
    nudge: 10,
    /** 쿠션 수별 팝 보너스 (경험치·골드 +). 0·1·2·3쿠션 이상 */
    cushionBonus: [0, 0.3, 0.6, 1.2],
    /** 공 색 고르기: 근처에 같은 색끼리 닿은 짝 하나당 가중치 */
    pairWeight: 3,
    /** 근처(600px)에 그 색 일반 적이 없을 때 가중치 (11/24 전에는 1). 적이 아예 없으면 모든 색이 같다 */
    absentWeight: 0.15,
    /**
     * 색 공 규칙의 회오리 (11/24): 튕기지 않고 둔화·누적 삭제. minPeriod = 회전 주기 하한 (s, 무적 오라 방지),
     * rehit = 같은 적을 다시 칠 수 있기까지 (s), legacy = 예전처럼 튕기기 (비교 실험용)
     */
    orbit: { minPeriod: 0.6, rehit: 0.8, legacy: false },
    /** 모자라서 붙은 공 젤리가 멈춰 있는 시간 (s) */
    stickStun: 1.5,
  },
  /** 드롭 (보물 상자, 골드 주머니) */
  drops: { pickupRange: 70, goldLifetime: 20, chestPicksElite: 1, chestPicksBoss: 3, chestHealFrac: 0.15, /** 꽉 찬 빌드의 상자: 체력이 이 비율 이상이면 회복 대신 골드 */ chestGoldAbove: 0.8, chestGold: 25 },
  /**
   * 스테이지 클리어: 목표(시간·보스·엘리트)를 이루면 바로 클리어하고 남은 적은 사라진다.
   * wrapUpSeconds: 예전 "마무리 시간" (소환이 멈추고 팝 경험치 +wrapUpXpBonus). 11/24에 0으로 없앰 —
   *   시간제한 스테이지에서 10초 추가는 플레이 시간만 늘린다는 피드백. 클리어 때 남은 적은 경험치 없이 사라진다
   *   (11/24~11/29에는 남은 적 경험치를 clearXpRatio로 줬으나, 빙빙 돌며 피하기만 해도 경험치가 생겨 11/30에 없앴다).
   *   clearPickupMul: 클리어 때 바닥 골드·상자·우유병은 줍는 거리의 이 배수 안에 있는 것만 챙긴다 (11/26 피드백).
   */
  stage: { wrapUpSeconds: 0, wrapUpXpBonus: 0.5, clearPickupMul: 1.1, betweenHeal: 0 },

  /**
   * 2.1 런 안 성장. 레벨 L에서 L+1까지 필요한 경험치 = base + growth × (L - 1).
   * 카드 3장 중 1장. 가중치는 기획서 v2 (보유 무기 강화 35, 보유 패시브 강화 25, 새 무기 20, 새 패시브 20).
   * 고를 것이 없으면 채움 카드 (체력 회복).
   */
  /** lateFrom 레벨부터 레벨마다 lateGrowth씩 더 (11/25: 스테이지 6~14 레벨업이 너무 잦음). tools/growth.ts로 잰다 */
  xp: { base: 80, growth: 4, lateFrom: 20, lateGrowth: 20 },
  cards: {
    count: 3,
    /** 11/30 무기 슬롯 6 → 4 (캐릭터 전용 무기 + 무기 풀 6종: 6칸이면 후반에 결국 풀을 다 쓴다) */
    weaponSlots: 4,
    passiveSlots: 6,
    /** 봇: 이 스테이지부터 이동 속도 패시브(가벼운 발굽)를 진화 짝만큼 높게 친다 */
    botSpeedFrom: 8,
    weights: { weaponUp: 35, passiveUp: 25, newWeapon: 20, newPassive: 20 },
    /** 채움 카드(뽑을 카드가 없을 때)의 회복 비율. 11/26: 0.3 → 0.1 (빌드가 꽉 찬 뒤 레벨업마다 30%씩 회복해 후반이 너무 쉬웠다) */
    fillerHealFrac: 0.1,
    /** 한계 돌파 카드 한 장의 증가량 (패시브 한 레벨의 절반쯤)과 능력치별 상한 횟수. 12/5 */
    surge: { knock_power: 0.04, area: 0.04, chain_radius: 0.05, move_speed: 0.03 },
    surgeMax: 10,
    /**
     * 반짝 카드: 이번 스테이지 끝까지만 걸리는 큰 효과 (12/5). 한계 돌파(작지만 끝까지 남는다)와 맞바꾸는 선택.
     * cushion은 능력치가 아니라 쿠션 보너스 배율(+1 = 두 배)이고 색 공 규칙에서만 나온다.
     */
    boons: {
      rainbow: { rainbow: 0.2 },
      echo: { chain_radius: 0.3 },
      bombs: { luck: 2 },
      gale: { move_speed: 0.2 },
      wide: { area: 0.2 },
      heavy: { knock_power: 0.25 },
      quick: { cooldown: 0.12 },
      cushion: {},
    } as Record<string, Partial<Record<"rainbow" | "chain_radius" | "luck" | "move_speed" | "area" | "knock_power" | "cooldown", number>>>,
    boonCushionUp: 1,
    /**
     * '바로 팡' 카드 (12/26): 빌드가 꽉 차면 레벨업이 작은 덤 고르기뿐이라, 체력이 minHp 이상이면 회복 대신 그 자리에서 일어나는 카드를 낸다.
     * paint = 가까운 방울 count마리를 지금 공 색으로, bombs = 둘레에 색 폭탄 count개, push = 큰 밀어내기 (입바람 세기 × knockMul, 연쇄 없음)
     */
    burst: { minHp: 0.6, paint: { radius: 380, count: 14 }, bombs: { count: 3, dist: 140 }, push: { radius: 460, knockMul: 1.5 } },
    /** Lv5 이상 무기의 진화 짝 패시브 카드 가중치 배율 */
    partnerMul: 2,
    /** 짝 무기가 캐릭터의 무기 풀에 없는 패시브 카드의 가중치 배율 (11/30) */
    deadPartnerMul: 0.5,
  },

  /**
   * 하드 모드 (12/4, 완주 1번에 열림): 방울 체력(엘리트·보스 포함)과 닿는 피해·보스 공격 피해에 배율을 곱하고, 코인을 더 준다.
   * 규칙은 같고 숫자만 세다. 값은 봇 측정으로 잡은 첫 값이라 사람 플레이로 다시 맞춰야 한다 (docs/2026-12-04-해금-하드모드.md).
   */
  /**
   * 방울 나라 소식: 스테이지 2부터(보스 제외) chance 확률로 그 스테이지에만 걸리는 좋은 일.
   * 12/5: 화면에서만 걸리던 것을 시뮬에도 넣었다 (실시간 하드 완주가 시뮬보다 훨씬 높았다).
   */
  news: {
    chance: 0.4,
    list: {
      rainbow: { rainbow: 0.12 },
      gold: { gold_find: 0.5 },
      lucky: { luck: 1 },
      light: { move_speed: 0.12 },
      echo: { chain_radius: 0.2 },
    } as Record<string, Partial<Record<"rainbow" | "gold_find" | "luck" | "move_speed" | "chain_radius", number>>>,
  },
  /** 도전 카드: 상점에서 다음 스테이지에 걸 수 있는 위험과 보상 (안 골라도 된다) */
  /**
   * 오늘의 장난 (src/progression/pranks.ts). bonus = 코인 몫, 켠 것끼리 더하고 maxBonus에서 멈춘다.
   * 몫은 봇 측정(docs/2026-12-26-주말-작업.md 할 일 26)의 완주율 하락에 맞춰 잡는다
   */
  pranks: {
    maxBonus: 1,
    /** 겹쳐 켤 때 각 장난의 세기 (켠 수 1~6). 효과가 곱해져 둘만 켜도 완주가 막히던 것을 막는다 */
    stack: [1, 0.5, 0.36, 0.28, 0.23, 0.19],
    /** 오늘의 도전은 고른 장난이 아니라 주어지는 장난이라 세기를 덜어 낸다 */
    dailyPower: 0.4,
    list: {
      swift: { bonus: 0.15, speedMul: 1.75 },
      prickly: { bonus: 0.2, contactMul: 3 },
      bare: { bonus: 0.2, iframeMul: 0.5 },
      dry: { bonus: 0.1, hpMul: 0.5 },
      pockets: { bonus: 0.1, slots: 1 },
      bigshot: { bonus: 0.1, hpMul: 2, damageMul: 6 },
    },
  },
  dare: { tough: { hpMul: 1.3 }, spicy: { contactMul: 1.3 }, spicyGold: 80, fromStage: 3 },
  /** 갈림길 (src/progression/fork.ts): after스테이지를 깬 뒤, 다음 stages개 스테이지에 걸린다 */
  fork: { after: [5, 10], stages: 5, minRuns: 3, crowd: { intervalMul: 0.8, contactMul: 1.08, goldMul: 1.3 }, pact: { hpMul: 0.9, gold: 120 } },
  /** 하드 모드 배율. 앞 earlyStages개 스테이지는 early 값을 쓰고 속도 배율은 걸지 않는다 */
  hard: {
    enemyHpMul: 1.85, earlyEnemyHpMul: 1.7, contactMul: 1.85, earlyContactMul: 1.3, speedMul: 1.07, earlyStages: 5, coinMul: 2,
    /** 하드에서 유독 쉽거나 어려운 캐릭터의 방울 체력·접촉 피해에 더 곱한다 (6스테이지부터, 일반 모드에는 없다) */
    charMul: { pale: 1.07, cue: 0.95, yoyo: 0.93 } as Record<string, number>,
  },

  /**
   * 판 안의 작은 사건 (src/combat/incidents.ts): fromStage~toStage의 보스가 아니고 소식이 없는 스테이지에서 chance로 하나.
   * at = 스테이지 길이에서의 시점. 제단: 원 안에 holdSeconds 서 있으면 받아들인다 (가시 떼 swarmPairs쌍, 깨면 엘리트 상자 하나).
   * 무지개 소풍: 무지개 방울 parade마리가 한쪽에서 줄지어 온다
   */
  incidents: { fromStage: 6, toStage: 14, chance: 0.3, at: 0.35, altar: { life: 15, radius: 56, holdSeconds: 1.5, dist: 230, swarmPairs: 8 }, parade: 10 },

  /** 끝없는 밤 (src/progression/endless.ts) */
  endless: {
    /** 1~15스테이지 길이 배율, 16부터의 스테이지 길이 (s), 경험치·골드 배율 */
    timeScale: 0.6,
    stageSeconds: 75,
    xpMul: 1.5,
    /** 16스테이지의 기준값과 스테이지마다 곱해지는 값 */
    hpMul: 2.0,
    hpPerStage: 1.19,
    contactMul: 3.0,
    contactPerStage: 1.14,
    eliteHpMul: 4,
    bossHpMul: 1.4,
    bossHpPerStage: 1.14,
    intervals: [1.0, 0.85, 0.7, 0.55],
    intervalPerStage: 0.95,
    minInterval: 0.3,
    speed: 2.4,
    speedPerStage: 0.07,
    speedCap: 3.6,
    /**
     * late.from스테이지를 넘으면 오름폭을 거의 멈춘다 (25 = 총총 해금까지는 위 값 그대로. 1 아래면 조금씩 누그러진다).
     * late.until을 넘으면 다시 위의 처음 오름폭으로 올라, 아주 깊은 밤(50)은 드문 기록으로 남는다.
     */
    late: { from: 25, until: 36, hpPerStage: 1.0, contactPerStage: 0.96, bossHpPerStage: 0.93, intervalPerStage: 1, speedPerStage: 0 },
    bossEvery: 5,
    /** 섞여 나올 수 있는 적과 가중치 (말랑 방울은 1) */
    kinds: ["spiky", "runner", "stone", "twin", "squirt", "umbrella"],
    mixWeight: { spiky: 0.2, runner: 0.2, stone: 0.14, twin: 0.16, squirt: 0.08, umbrella: 0.07 } as Record<string, number>,
    /** 한계 돌파를 고를 수 있는 횟수 (보통은 cards.surgeMax) */
    surgeMax: 30,
    /** 코인: 15스테이지까지 몫의 배율, 그 뒤 스테이지당, 그 뒤 몫의 상한 */
    coinScale: 0.6,
    coinPerExtra: 10,
    extraCap: 200,
  },

  /** 1.6 막힘 방지 */
  antiStall: {
    /** 직접 피해로 처치하면 매치 처치 경험치의 20% */
    directKillXpRatio: 0.2,
    /** 이 시간 동안 팝이 없으면 "막힘" 1회 (s) */
    stallSeconds: 10,
  },

  /** 1.7 출현 보정 */
  spawn: {
    /** 플레이어 기준 소환 고리 반경 (화면 밖) */
    ringMin: 760,
    ringMax: 860,
    /**
     * 한 번에 소환하는 짝의 수. 짝 = 같은 색 2마리. 한 웨이브 안의 짝들은 가능한 한 서로 다른 색.
     * 같은 색 3마리 이상으로 소환하면 소환되자마자 완성된 매치 대상이 되어 몰이 퍼즐이 사라진다 (시뮬 확인).
     */
    pairsMin: 2,
    pairsMax: 3,
    pairSize: 2,
    /** 필드에 1~2마리만 남은 색 (짝이 안 맞는 색)의 선택 가중치. 나머지 색은 1. */
    orphanWeight: 3,
    /** 웨이브 중심에서 짝까지의 거리 */
    waveRadius: 45,
    /** 웨이브 중심을 아레나 가장자리에서 띄우는 여유 (웨이브 반경 45 + 짝 반폭 14 + 젤리 반지름 14 + 여유) */
    edgeMargin: 80,
  },
} as const;

export const DT = 1 / RULES.tickHz;

/** 발사 상태 틱당 감속 배율 */
export const DAMP_PER_TICK = Math.exp(-RULES.physics.damping * DT);
