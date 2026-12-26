import type { Rng } from "./rng.ts";
import type { SpatialHash } from "../world/spatialHash.ts";

/** 젤리 4색 + 무지개(모든 색과 이어짐) + 회색(매치 불가) */
export type Color = "red" | "blue" | "yellow" | "green" | "rainbow" | "gray";
export const MATCH_COLORS = ["red", "blue", "yellow", "green"] as const;
export type MatchColor = (typeof MATCH_COLORS)[number];

/** 1.3 적 상태: 평소 → 발사 → 기절 → (팝 / 처치는 dead 플래그로 표시하고 그 틱에 제거) */
export type EnemyState = "walk" | "launched" | "stunned";

export type EnemyRank = "normal" | "elite" | "boss";

/** 엘리트·보스의 행동 상태 */
export interface BossState {
  ai: string;
  params: Record<string, number>;
  /** 1단계 / 2단계 (체력 절반 아래) */
  phase: 1 | 2;
  summonT: number;
  shiftT: number;
  /** 돌진 속도 (px/s) */
  dashX: number;
  dashY: number;
  /** 약점 색: 이 색 공을 직접 맞히면 큰 피해 (null이면 약점 공 없음, 돌갑옷) */
  weak: MatchColor | null;
  /** 그로기 남은 시간: 멈추고 패턴을 쓰지 않으며 받는 피해 ×RULES.boss.groggyMul */
  groggy: number;
  /** 보호막: 남은 쿠션 수 (0이면 없음). 공이 거친 쿠션 수만큼 깎인다 */
  shield: number;
  /** 월식 (보름달 방울): 남은 시간 동안 피해를 받지 않는다, 지금까지 지난 월식 수 */
  eclipse?: number;
  eclipses?: number;
  /** 다음 공격 패턴까지 남은 시간, 지금까지 쓴 패턴 수 (순서대로 돌린다) */
  atkCd: number;
  atkN: number;
  /** 돌진 남은 거리 (px), 돌진 중 몸통 피해 */
  dashLeft: number;
  dashDmg: number;
  /** 보호막 저절로 풀리기까지 남은 시간, 지금까지 친 보호막 수 */
  shieldT: number;
  shields: number;
}

/**
 * 바닥 경고 (보스·엘리트 공격 예고). t초 동안 경고만 보이고, 0이 되는 틱에 판정한다.
 * - circle: (x, y) 반지름 r 안이면 맞는다
 * - line: (x, y)에서 ang 방향 len 길이, 폭 2r (돌진 경로. 판정은 돌진하는 몸으로 한다)
 * - cone: (x, y)에서 ang ± spread, 길이 len (부채꼴 탄막 예고. 판정은 탄으로 한다)
 */
export interface Hazard {
  kind: "circle" | "line" | "cone";
  /** 무엇의 예고인지: slam(내려찍기), dash(돌진), fan(탄막), splash(물감 웅덩이), tongue(혀) */
  act: string;
  owner: number;
  x: number;
  y: number;
  r: number;
  ang: number;
  len: number;
  spread: number;
  t: number;
  total: number;
  dmg: number;
}

/** 보스 탄 (털뭉치·물감): 곧게 날아가 플레이어에 닿으면 피해, 울타리·바위에 닿으면 사라진다 */
export interface Shot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  t: number;
  dmg: number;
  color: Color;
}

export interface EnemyDef {
  id: string;
  name: string;
  radius: number;
  /** 날리는 힘 ÷ 질량 = 발사 속도 */
  mass: number;
  hp: number;
  /** 평소 상태 추적 속도 (px/s) */
  speed: number;
  contactDamage: number;
  /** 매치로 터뜨렸을 때 경험치 */
  xp: number;
  /** 일반 / 엘리트 / 보스. 엘리트·보스는 매치로 터지지 않고 곁의 팝에 피해를 입는다 */
  rank?: EnemyRank;
  /** 일반 적의 기믹: spiky(무기로 밀리지 않음), runner(가까이 오면 도망) */
  trait?: string;
  /** 엘리트·보스의 행동 (summoner, chameleon, armored, wool_giant, waltz, rainbow) */
  ai?: string;
  params?: Record<string, number>;
}

/** 무기 Lv4 이후 갈래가 날린 적에 붙이는 효과 */
export interface LaunchFx {
  /** 이 적에 부딪힌 다른 색 적을 기절시키는 시간 (s). 킥 강타 */
  stunOnHit?: number;
  /** 착지할 때 일으키는 작은 충격파 반경. 킥 강타 완성 */
  landShock?: number;
  /** 감속 계수 배율 (1보다 작으면 더 멀리 난다). 집중파 완성 */
  dampMul?: number;
  /** 다른 색 적을 뚫고 지나가는 남은 횟수. 올가미 투척 완성 */
  pierce?: number;
  /** 같은 색을 찾아가는 회전 속도 (rad/s). 킥 진화 핀볼 */
  homing?: number;
  /** 이미 뚫고 지나간 적 id (같은 적에 다시 부딪히지 않게) */
  pierced?: number[];
}

export interface Enemy {
  id: number;
  kind: string;
  color: Color;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  mass: number;
  hp: number;
  speed: number;
  contactDamage: number;
  xp: number;
  state: EnemyState;
  /** 기절 남은 시간 */
  stunT: number;
  /** 연쇄 단계 (팝 충격파로 날아간 적만 1 이상) */
  chainDepth: number;
  /** 연쇄 인정 남은 시간. 0이 되면 chainDepth도 0 */
  chainT: number;
  /** 이번 발사에서 울타리에 튕긴 횟수 (쿠션샷 판정) */
  wallBounces: number;
  /** 같이 소환된 짝의 무리 번호 (첫 마리 id). RULES.cohesion.mode가 "flock"일 때 같이 걷는다 */
  groupId?: number;
  /** 플레이어 무기로 날린 적인지 (큐의 쓰리쿠션 판정용). 팝 충격파·휘슬·당구로 날아간 적은 false */
  shot: boolean;
  /** 무기 갈래가 이번 발사에 붙인 효과. 착지·기절하면 사라진다. */
  fx: LaunchFx | null;
  rank: EnemyRank;
  /** 일반 적의 기믹 (EnemyDef.trait) */
  trait: string | null;
  /** 마지막으로 이 적을 움직이거나 칠한 것 (무기 id, ball, whistle, chain:무기 …). 팝을 누가 일으켰는지 세는 데 쓴다 */
  cause: string | null;
  maxHp: number;
  /** 칠한 물감이 마르는 남은 시간 (s). 0보다 크면 매치에 끼지 않는다 */
  wetT: number;
  /** 회오리(색 공 규칙) 둔화: 남은 시간 (s)과 줄이는 비율 (0.4 = 40% 느리게, 1 = 멈춤) */
  slowT?: number;
  slowMul?: number;
  /** 같은 색 응집 끌림 벡터 (px/s, 틱마다 목표로 보간해 급하게 꺾이지 않게). RULES.cohesion.smooth일 때만 쓴다 */
  cohX?: number;
  cohY?: number;
  /** 회오리 칼날에 맞은 횟수 (7B 얼림이 몇 번째 일격인지 가리는 데 쓴다) */
  bladeHits?: number;
  /** 양몰이 개가 몰아세운 무리에 속해 있는 동안 (이 시각까지): 색 공으로 터뜨리면 보상 배율 (7B) */
  herdT?: number;
  boss: BossState | null;
  /** 우산 방울: 우산이 접혔는가 (색 공에 직접 맞음) */
  broken?: boolean;
  /** 물총 방울: 다음 발사까지, 조준 중 남은 시간과 겨눈 각도 */
  shootCd?: number;
  aimT?: number;
  aimAng?: number;
  /** 얼음 숨에 얼어 있는 남은 시간 (s). 얼어 있는 동안은 기절 상태로 멈춰 있다 */
  frozenT?: number;
  /** 얼어 있을 때 팝 충격파에 맞으면 적용되는 값: 날리는 힘 배율, 비행 배율, 같은 색을 찾아가는 회전 속도 */
  ice?: { boost: number; flight: number; homing?: number };
  dead: boolean;
  /** 번개 줄로 이어진 상태: 같은 id끼리 한 줄. 이 중 하나가 팝에 들면 나머지도 따라 터진다 (combat/pops.ts) */
  link?: WireLink;
  /** 별가루를 맞아 잠깐 무지개가 된 상태: 시간이 다 되면 원래 색으로 */
  star?: { t: number; color: Color };
}

export interface WireLink {
  id: number;
  /** 남은 시간 (s) */
  t: number;
  /** 줄을 이은 차례 (화면에서 선을 긋는 순서) */
  ord: number;
  /** 이을 때의 색 (칠해져 색이 바뀌면 줄에서 빠진다) */
  color: Color;
  weapon: WeaponInstance;
  /** 따라 터진 자리의 충격파 반경과 힘 */
  shock: number;
  knock: number;
}

/** 새순 화분의 꽃밭 */
export interface Flower {
  x: number;
  y: number;
  radius: number;
  /** 다 크기까지 남은 시간 (s)과 처음 값 (화면용) */
  grow: number;
  growTotal: number;
  /** 핀 뒤 남은 시간 (s) */
  t: number;
  weapon: WeaponInstance;
  /** 방울마다 마지막으로 붙잡은 시각 */
  caught: Map<number, number>;
  /** 다음에 붙잡을 때까지 남은 시간 (s) */
  cd: number;
}

/** 요요 알 하나 */
export interface YoyoHead {
  x: number;
  y: number;
  phase: "out" | "hang" | "back";
  /** 끝에서 도는 남은 시간 (s) */
  t: number;
  /** 던질 때 벌어진 각 (라디안): 조준에서 이만큼 비켜 간다 */
  spread: number;
  /** 던지는 목표 (플레이어 기준 상대 자리) */
  tx: number;
  ty: number;
  /** 적마다 마지막으로 친 시각 */
  hit: Map<number, number>;
}

/** 캐릭터 능력치 (기획서 v2 3. 능력치 체계) */
export interface CharacterStats {
  max_hp: number;
  move_speed: number;
  knock_power: number;
  cooldown: number;
  area: number;
  chain_radius: number;
  direct_dmg: number;
  pickup: number;
  armor: number;
  regen: number;
  /** 레어 드롭(색 폭탄) 확률 배율 가산: 확률 × (1 + luck) */
  luck: number;
  /** 우유병 드롭 확률 가산: 확률 × (1 + heal_find) */
  heal_find: number;
  /** 골드 획득 배율 증가 (영구 강화 알뜰) */
  gold_find: number;
  /** 무기로 날린 적이 울타리에서 속도를 덜 잃고(RULES.physics.elasticKeep) 튕기는 횟수 (패시브 탄성) */
  bounce: number;
  /** 짝마다 무지개 젤리가 함께 나올 확률 (패시브 무지개 잉크) */
  rainbow: number;
  /** 색 공 조준 보정 각도 (도). 180 이상이면 완전 자동 (패시브 길잡이 별) */
  aim_assist: number;
}

export interface PassiveDef {
  id: string;
  name: string;
  maxLevel: number;
  implemented: boolean;
  /** 색 공 규칙에서만 카드로 나온다 */
  ballOnly?: boolean;
  /** 이 캐릭터들만 카드로 얻는다 (없으면 모두) */
  chars?: string[];
  /** 레벨마다 더해지는 능력치 */
  perLevel: Partial<CharacterStats>;
  note: string;
}

export interface CharacterDef {
  id: string;
  name: string;
  startWeapon: string;
  /** 얻을 수 있는 무기 (전용 무기 포함). 없으면 모든 무기 */
  weaponPool?: string[];
  /** 고유 특성 id (예: three_cushion) */
  trait?: string;
  stats: CharacterStats;
  /** 캐릭터가 처음부터 가진 접촉 피해 감소 (0~1). 영구 강화의 감소와는 겹치지 않고 큰 쪽만 쓴다 */
  contactCut?: number;
}

export interface Player {
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  /** 마지막 이동 방향 (단위 벡터). 처음에는 오른쪽. */
  faceX: number;
  faceY: number;
  iframes: number;
  whistleCd: number;
  stats: CharacterStats;
  /** 캐릭터 기본 능력치 (패시브를 더하기 전) */
  baseStats: CharacterStats;
  /** 런 레벨 (경험치로 오름) */
  level: number;
  /** 보유 패시브와 레벨 */
  passives: Record<string, number>;
  /** 캐릭터 고유 특성 id */
  trait: string | null;
  /** 캐릭터 id (무기 풀·전용 패시브 판정) */
  charId: string;
  /** 정비 상점에 쓰는 골드 (스테이지를 넘어 이어진다) */
  gold: number;
  /** 이번 런에 상점에서 산 횟수 (가격 인상) */
  purchases: number;
  /** 상점의 방울막 덧대기로 오른 최대 체력 (스테이지를 넘어 이어진다) */
  bonusHp: number;
  /** 이 스테이지에만 걸리는 능력치 덤 (방울 나라 소식, 다음 스테이지로 이어지지 않는다) */
  stageBuff?: Partial<CharacterStats>;
  /** 이번 스테이지에 고른 반짝 카드 (같은 것이 다시 나오지 않게) */
  boons?: string[];
  /** 고른 '바로 팡' 카드: 다음 틱에 일어난다 */
  burst?: BurstId;
  /** 한계 돌파 카드를 고른 횟수 (능력치별, 스테이지를 넘어 이어진다) */
  surge: Partial<Record<SurgeStat, number>>;
  /** 남은 부활 횟수 (영구 강화 두 번째 기회) */
  revives: number;
  /** 영구 강화 당구 가지: 색 공 쿨다운 감소 비율 (0~1), 쿠션 보너스 배율 증가 (0이면 기본) */
  ballCooldownCut?: number;
  cushionBonusUp?: number;
  /** 영구 강화의 접촉 피해 감소 비율 (무기의 guard와 곱해진다) */
  contactCut?: number;
  /** 마지막으로 겨눈 방향(단위 벡터)과 그 시각 (부채 바람이 쓴다) */
  aim?: { x: number; y: number; t: number };
  /** 마지막으로 겨눈 자리 (경기장 좌표). 요요가 따라간다 */
  aimAt?: { x: number; y: number };
  dead: boolean;
}

/** 무기 동작 모듈 */
export type WeaponBehavior = "pulse" | "directional" | "zone" | "pull" | "projectile" | "orbit" | "wall";

/** 밸런스 시트 한 줄 (LP 계산용 값 + 동작 파라미터) */
export interface WeaponLevel {
  lv: number | "evo";
  branch: string | null;
  knock: number;
  /** 보조 가치 (날리는 힘 등가) */
  support: number;
  /** 시트의 타격 수 가정값. 시뮬은 실측값을 따로 잰다. */
  targets: number;
  aim: number;
  cooldown: number;
  damage: number;
  /** 동작 모듈이 쓰는 값 (반경, 사거리, 지속 시간 등) */
  params: Record<string, number>;
  note: string;
}

export interface WeaponDef {
  id: string;
  name: string;
  behavior: WeaponBehavior;
  tags: string[];
  /** 이 무기의 동작 모듈이 구현되어 시뮬에 쓸 수 있는지 */
  /** 진화에 필요한 패시브 (Lv7에서 이 패시브를 가지고 있으면 진화 카드가 나온다) */
  evolvesWith?: string;
  /** 이 캐릭터들만 얻는 전용 무기 (없으면 공용) */
  chars?: string[];
  implemented: boolean;
  levels: WeaponLevel[];
}

export interface SpawnPhase {
  from: number;
  to: number;
  /** 무리 하나를 소환하는 간격 (s) */
  interval: number;
  /** 이 구간에 소환되는 적의 추적 속도 배율 (기본 1) */
  speedMul?: number;
  /** 이 구간에 나오는 색. 없으면 스테이지 colors 전체. 초반에 색 수를 줄여 짝이 맞을 기회를 늘린다. */
  colors?: MatchColor[];
}

export interface StageDef {
  id: string;
  name: string;
  duration: number;
  colors: MatchColor[];
  /** 무리 대신 회색 1마리가 나올 확률 */
  grayRatio: number;
  maxAlive: number;
  enemyHpMul: number;
  /** 접촉 피해 배율 (기본 1). 방어는 배율을 곱한 뒤에 빼므로, 배율이 오를수록 방어의 비중이 줄어든다. */
  contactMul?: number;
  /**
   * 클리어 조건. "survive"(기본): duration 동안 버틴 뒤 마무리 시간을 지나면 클리어.
   * "elites", "boss"는 엘리트·보스가 구현되면 쓴다.
   */
  clear?: "survive" | "elites" | "boss";
  /** 끝없는 밤의 스테이지 (한계 돌파 상한이 늘어난다) */
  endless?: boolean;
  /** 경험치·골드 배율 (기본 1). 끝없는 밤처럼 짧은 스테이지의 성장을 맞춘다 */
  xpMul?: number;
  /** 엘리트 체력 배율 (기본 1). 후반 스테이지 엘리트가 바로 녹지 않게 */
  eliteHpMul?: number;
  /** 보스 체력 배율 (오늘의 장난) */
  bossHpMul?: number;
  /** 짝으로 나오는 적 종류의 가중치 (젤리는 1). 예: { spiky: 0.15 } */
  mix?: Record<string, number>;
  /** 맵 기믹: 개울 (가로 띠, y부터 h 높이). 안에서는 걷는 속도가 느려진다 */
  streams?: { y: number; h: number }[];
  /** 맵 기믹: 돌풍. every초마다 duration초 동안 한 방향으로 분다 */
  wind?: { every: number; duration: number };
  /** 맵 기믹: 안개 (화면 전용. 플레이어 둘레만 보인다) */
  fog?: boolean;
  /** 맵 기믹: 바위 (길을 막고, 날아간 적은 울타리처럼 튕긴다) */
  rocks?: { x: number; y: number; r: number; bumper?: boolean }[];
  /** 무리 하나에 나오는 짝 수 [최소, 최대] (기본 RULES.spawn) */
  pairs?: number[];
  /** 정해진 시각에 나오는 엘리트 (시각 순) */
  elites?: { at: number; kind: string }[];
  /** 보스 (처치형 스테이지) */
  boss?: { at: number; kind: string; /** 끝없는 밤: 다른 보스에게서 빌려 와 섞는 공격 */ extra?: string[] };
  /** 정해진 시각의 짧은 사건: 화면 밖 사방에서 같은 종류의 방울이 pairs쌍 몰려온다 (시각 순) */
  events?: { at: number; enemy: string; pairs: number; name: string; sub: string }[];
  /** 끝없는 밤의 깊은 밤 (1: 30부터, 2: 40부터, 3: 50부터). 바닥 색이 달라진다 */
  night?: number;
  /** 함께 오는 두 번째 보스. 둘 다 터뜨려야 클리어 */
  twin?: string;
  /** 스테이지 시작 알림에 덧붙이는 글 (새 방울 소개) */
  note?: string;
  spawn: SpawnPhase[];
}

/** 한 판의 진행 상태: 진행 중 → 마무리 시간(소환 멈춤) → 클리어, 또는 사망으로 실패 */
export type StagePhase = "play" | "wrapup" | "cleared" | "failed";

export type BurstId = "paint" | "bombs" | "push";

/** 레벨업 카드 */
export type Card =
  | { kind: "weaponUp"; id: string; /** Lv3 → Lv4에서 고르는 갈래 */ branch?: string }
  | { kind: "evolve"; id: string }
  | { kind: "gold" }
  | { kind: "newWeapon"; id: string }
  | { kind: "passiveUp"; id: string }
  | { kind: "newPassive"; id: string }
  | { kind: "heal" }
  /** 상점 전용: 최대 체력을 올린다 (빌드가 다 찬 뒤 골드를 쓸 곳) */
  | { kind: "vigor" }
  /** 한계 돌파: 빌드가 꽉 찬 뒤 레벨업에서 나오는, 끝없이 쌓이는 작은 능력치 카드 */
  | { kind: "surge"; stat: SurgeStat }
  /** 반짝 카드: 이번 스테이지가 끝날 때까지만 크게 걸리는 효과 (한계 돌파와 함께 나온다) */
  | { kind: "boon"; id: string }
  /** 빌드가 꽉 찬 뒤의 '바로 팡' 카드: 고르면 그 자리에서 한 번 일어난다 */
  | { kind: "burst"; id: BurstId };

export type SurgeStat = "knock_power" | "area" | "chain_radius" | "move_speed";

export interface Input {
  moveX: number;
  moveY: number;
  whistle: boolean;
  /** 색 공 조준점 (월드 좌표). 없으면 바라보는 방향 */
  aimX?: number;
  aimY?: number;
  /** 색 공 던지기 (색 공 규칙일 때만) */
  throwBall?: boolean;
  /** 지금 공과 다음 공 바꾸기 (누르는 순간 한 번) */
  swapBall?: boolean;
}

export const NO_INPUT: Input = { moveX: 0, moveY: 0, whistle: false };

export interface WeaponInstance {
  /** 저금통에 모인 방울 수 */
  charge?: number;
  /** 방울 갑옷의 다음 겹까지 모인 연쇄 팝 수 */
  chained?: number;
  def: WeaponDef;
  level: WeaponLevel;
  cd: number;
  fires: number;
  /** 발사로 맞힌 적 수 합계 (실측 타격 수 = hits / fires) */
  hits: number;
  /** 회오리: 칼날 각도, 이번 회전에 흐른 시간, 적마다 마지막으로 맞은 시각 */
  angle?: number;
  spin?: number;
  lastHit?: Map<number, number>;
  /** 회오리(색 공 규칙): 이번 바퀴에 친 적 수 (cap까지) */
  bite?: number;
  /** 양몰이 개: 개마다 지금 자리와 맡은 무리 중심 (화면용), 마지막 무리 계산 시각 */
  dogs?: { x: number; y: number; cx: number; cy: number; color: MatchColor; r: number }[];
  herdAt?: number;
  herdClusters?: { color: MatchColor; x: number; y: number; ids: Set<number>; n: number; r: number }[];
  /** 이동 울타리: 마지막으로 발사 횟수를 센 시각 */
  hurdleAt?: number;
  /** 요요: 지금 나가 있는 알들 */
  yoyos?: YoyoHead[];
}

/** 반사벽 한 장 (선분) */
export interface Wall {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  t: number;
  weapon: WeaponInstance;
  /** 튕길 때 속도 배율 (가속 벽) */
  boost: number;
  /** 튕긴 방향을 가장 가까운 같은 색 쪽으로 보정 (7A, 진화) */
  aimAssist: boolean;
  /** 벽에 부딪힐 때 작은 충격파 반경 (7B) */
  shock: number;
  /** 플레이어가 들고 다니는 울타리 (이동 울타리). 막 던진 공은 지나가고, 돌아오는 공만 튕긴다 */
  carried?: boolean;
}

export type DelayedEffect =
  /** 플레이어 자리에서 다시 나가는 충격파 (이중파) */
  | { kind: "pulse"; t: number; weapon: WeaponInstance; radius: number; knock: number; coneDeg: number | null }
  /** 고정 지점의 작은 충격파 (착지 충격파) */
  | { kind: "shock"; t: number; x: number; y: number; radius: number; knock: number }
  /** 폭죽 통: t초 뒤 (x, y)에서 터진다 (total = 도화선 전체 시간, 화면용) */
  | { kind: "cracker"; t: number; total: number; weapon: WeaponInstance; x: number; y: number; radius: number; knock: number }
  /** 부채 바람의 다음 부채질 */
  | { kind: "fan"; t: number; weapon: WeaponInstance }
  /** 별가루: t초 뒤 적 id에게 별이 떨어진다 (x, y는 화면용으로 따라간다) */
  | { kind: "star"; t: number; total: number; weapon: WeaponInstance; id: number; x: number; y: number }
  /** 메아리 나팔: t초 뒤 플레이어 자리에서 ang 쪽으로 메아리 공 */
  | { kind: "echo"; t: number; weapon: WeaponInstance; ang: number; color: MatchColor };

export interface Totem {
  x: number;
  y: number;
  radius: number;
  color: Color;
  t: number;
  pullSpeed: number;
  /** 지속 시간 동안 한 번이라도 끌어당긴 적 id (실측 타격 수) */
  pulled: Set<number>;
  /** 이 토템을 세운 무기. 새로 끌린 적마다 hits를 올린다. */
  weapon: WeaponInstance | null;
  /** 압축 매치 (Lv4B) */
  contact?: boolean;
  /** 압축 팝이 충격파를 일으킴 (Lv7B) */
  popShock?: boolean;
  /** 모든 색을 끌어와 이 색으로 칠함 (진화) */
  prism?: boolean;
  /** 색 웅덩이: 안의 적을 초당 paintRate마리씩 이 색으로 칠한다 (paintAcc는 누적) */
  paintRate?: number;
  paintAcc?: number;
  /** 색 웅덩이: 이 색이 아닌 모든 색을 칠함 (진화) / 느려지는 정도 / 칠한 무리가 붙으면 바로 팝 (예전 규칙) */
  paintAll?: boolean;
  slow?: number;
  instantPop?: boolean;
}

export interface Milk {
  x: number;
  y: number;
  /** 남은 시간 (s) */
  t: number;
}

export interface Bomb {
  x: number;
  y: number;
  color: MatchColor;
}

export type GameEvent =
  | { type: "pop"; ids: number[]; size: number; color: Color; chainDepth: number; xp: number; cushion: boolean; cushions: number; x: number; y: number; by?: string }
  | { type: "kill"; id: number; xp: number }
  | { type: "bounce"; a: number; b: number }
  | { type: "stick"; a: number; b: number }
  /** 화면 표시용 (11/26 연쇄 가시화, 시뮬 상태는 바꾸지 않음): 같은 색에 부딪혔지만 무리가 모자라 붙기만 함. chain: 팝 충격파로 날아간 연쇄 가능 적이었는지 */
  | { type: "chain-miss"; id: number; x: number; y: number; size: number; need: number; color: MatchColor; chain: boolean }
  /** 화면 표시용: 연쇄 가능 적이 다른 색·회색에 맞아 튕김 (연쇄가 이어지지 않은 이유) */
  | { type: "chain-bounce"; id: number; x: number; y: number }
  | { type: "bomb-drop"; color: MatchColor; x: number; y: number }
  | { type: "bomb-pickup"; color: MatchColor; count: number }
  | { type: "milk-drop"; x: number; y: number }
  | { type: "milk-pickup"; heal: number; hp: number }
  | { type: "elite-spawn"; kind: string; id: number }
  | { type: "boss-spawn"; kind: string; id: number }
  | { type: "boss-phase"; id: number; phase: 2 }
  | { type: "special-hit"; id: number; damage: number; hp: number }
  /** 약점 색 공 직격 (cushions: 공이 거친 쿠션 수) */
  | { type: "weak-hit"; id: number; damage: number; cushions: number; x: number; y: number }
  | { type: "groggy"; id: number; why: "crash" | "shield" }
  | { type: "shield-up"; id: number; need: number }
  | { type: "eclipse"; id: number }
  | { type: "eclipse-end"; id: number }
  | { type: "burst"; id: BurstId; x: number; y: number; radius: number }
  | { type: "shield-chip"; id: number; left: number }
  | { type: "telegraph"; act: string; id: number }
  | { type: "hazard-hit"; act: string; damage: number }
  | { type: "special-killed"; id: number; kind: string; rank: EnemyRank }
  | { type: "chest-drop"; kind: "elite" | "boss"; x: number; y: number }
  | { type: "chest-pickup"; kind: "elite" | "boss"; x: number; y: number; count: number }
  | { type: "chest-open"; kind: "elite" | "boss"; evolved: string[]; picked: string[] }
  | { type: "gold-pickup"; amount: number }
  | { type: "ball-throw"; color: MatchColor }
  /** 번개 줄을 타고 따라 터짐 (pts: 터진 자리들) */
  /** 바꿔치기: 두 방울이 자리를 바꿨다 */
  | { type: "swap"; ax: number; ay: number; bx: number; by: number }
  /** 볼주머니: from 자리의 방울들을 삼켜 (x, y) 쪽으로 뿜었다 */
  | { type: "gulp"; from: { x: number; y: number }[]; x: number; y: number; boss?: { x: number; y: number } }
  | { type: "echo"; x: number; y: number }
  /** 저금통이 다 차서 (x, y) 둘레 radius의 무리를 터뜨렸다 */
  | { type: "bank"; x: number; y: number; radius: number }
  /** 방울 갑옷 한 겹이 대신 맞고 깨졌다 (left = 남은 겹) */
  | { type: "armor-break"; x: number; y: number; radius: number; left: number }
  /** 별가루가 떨어진 자리 */
  | { type: "star-land"; x: number; y: number }
  | { type: "zap"; color: MatchColor; pts: { x: number; y: number }[] }
  | { type: "ball-miss"; x: number; y: number }
  | { type: "ball-cushion"; x: number; y: number; n: number }
  | { type: "ball-swap" }
  | { type: "wind-start"; dx: number; dy: number }
  | { type: "ball-bounce"; id: number; x: number; y: number }
  | { type: "ball-stick"; id: number; x: number; y: number }
  /** ids: 이번 발사로 맞힌(날리거나 끌어당긴) 적 */
  | { type: "fire"; weapon: string; hits: number; ids: number[] }
  | { type: "whistle"; hits: number }
  /** 화면 표시용: 폭죽이 터진 자리, 부채 바람이 분 방향 */
  | { type: "blast"; x: number; y: number; radius: number }
  | { type: "gust"; x: number; y: number; dx: number; dy: number; range: number; coneDeg: number }
  | { type: "player-hit"; damage: number; hp: number }
  | { type: "player-dead" }
  | { type: "player-revive" }
  | { type: "evolve"; weapon: string }
  | { type: "wrapup-start" }
  | { type: "level-up"; level: number; picked: string }
  | { type: "stage-clear"; vanished: number }
  | { type: "stall" }
  | { type: "stage-event"; name: string; sub: string }
  | { type: "incident"; what: "altar-open" | "altar-taken" | "altar-gone" | "parade" }
  /** 우산 방울의 우산이 접힘 / 쌍둥이가 갈라짐 / 물총 발사 */
  | { type: "guard-break"; id: number; x: number; y: number }
  | { type: "split"; x: number; y: number; color: Color }
  | { type: "squirt"; x: number; y: number };

export interface Chest {
  x: number;
  y: number;
  kind: "elite" | "boss";
}

export interface GoldPouch {
  x: number;
  y: number;
  amount: number;
  t: number;
}

export interface Stats {
  /** 팝 이벤트 수 */
  pops: number;
  /** 연쇄의 시작이 된 팝 (chainDepth 0) 수 */
  rootPops: number;
  /** 색 폭탄으로 일어난 팝 (매치가 아니며 rootPops에도 들어 있다) */
  bombPops: number;
  /** 큰 팝(RULES.record.bigPop마리 이상) 수, 연쇄가 RULES.record.longChain단계에 닿은 횟수 */
  bigPops: number;
  longChains: number;
  /** 이번 스테이지에 떨어진 색 폭탄 수 (스테이지당 상한) */
  bombDrops: number;
  /** 마무리 시간에 터뜨린 적 수 */
  wrapUpPopped: number;
  /** 회오리 칼날에 지워진 적 수 (색 공 규칙, 점수 없음) */
  /** 클리어할 때 남은 적에게서 받은 경험치 */
  /** 마무리 시간이 끝날 때 남아서 사라진 적 수 */
  vanished: number;
  elitesSpawned: number;
  elitesKilled: number;
  bossSpawned: number;
  bossKilled: number;
  /** 보스를 쓰러뜨린 시각 (s). 없으면 0 */
  bossKilledAt: number;
  chestsOpened: number;
  ballsThrown: number;
  ballPops: number;
  /** 쿠션을 한 번 이상 거친 색 공 팝, 세 번 이상 거친 팝 (쓰리쿠션) */
  cushionPops: number;
  threeCushions: number;
  /** 터진 적 수를 일으킨 쪽별로 (연쇄는 처음 일으킨 쪽 몫) */
  popsBy: Record<string, number>;
  /** 받은 접촉 피해 합계, 그중 엘리트·보스에게 받은 것 */
  damageTaken: number;
  damageFromSpecial: number;
  /** 보스·엘리트 공격(경고 판정·탄·돌진)으로 받은 피해, 약점 공 직격 수, 그로기 수 */
  damageFromAttacks: number;
  weakHits: number;
  groggies: number;
  /** 진화한 무기 수 */
  evolutions: number;
  /** 엘리트·보스가 팝으로 입은 피해 합계, 그런 팝의 수 */
  specialDamage: number;
  specialHits: number;
  /** 보스가 입은 피해의 출처 (11/26): 약점 색 공 직격, 곁의 팝, 그로기 중(직격·팝 모두) */
  bossDmgWeak: number;
  bossDmgPop: number;
  bossDmgGroggy: number;
  goldDropped: number;
  goldPicked: number;
  milkDrops: number;
  milkPicked: number;
  /** 우유로 회복한 체력 합 */
  healed: number;
  poppedEnemies: number;
  killedEnemies: number;
  /** 적 종류별로 쓰러뜨린 수 (도감) */
  defeated: Record<string, number>;
  maxChain: number;
  xp: number;
  spawned: number;
  alivePeak: number;
  stalls: number;
  /** 팝 없이 지난 시간. 터뜨릴 적이 3마리 이상 있을 때만 흐른다. */
  stallTimer: number;
  /** 무기 발사로 직접 피해를 준 횟수 */
  directHits: number;
}

/** 화면에서 사람이 고를 선택지: 레벨업 카드 또는 보물 상자 강화 */
export interface PendingChoice {
  kind: "levelup" | "chest";
  cards: Card[];
  /** 레벨업이면 오른 레벨 */
  level?: number;
}

export interface Game {
  /** 이 스테이지에 걸린 방울 나라 소식 (RULES.news.list의 id) */
  news?: string;
  rng: Rng;
  tick: number;
  time: number;
  arena: { w: number; h: number };
  player: Player;
  enemies: Enemy[];
  nextId: number;
  weapons: WeaponInstance[];
  totems: Totem[];
  bombs: Bomb[];
  milks: Milk[];
  /** 반사벽 */
  walls: Wall[];
  /** 화면에 보이는 월드 크기. 화면판이 매 프레임 넣는다 (세로 화면 등). 시뮬은 RULES.view 그대로 */
  view: { w: number; h: number };
  /** 돌풍 상태: 지금 부는 방향(단위 벡터), 남은 시간, 다음 돌풍까지 */
  wind: { dx: number; dy: number; t: number; cd: number };
  /** 색 공 규칙 (실험). 켜져 있으면 ball이 있다 */
  ballMode: boolean;
  /** 아직 해금하지 않은 무기 id: 카드·상자·상점에 새 무기로 나오지 않는다 (시뮬 기본은 빈 목록) */
  lockedWeapons: string[];
  ball: { current: MatchColor; next: MatchColor; cd: number; /** 마지막으로 던진 때·쪽·색 (메아리 나팔) */ lastThrow?: { t: number; ang: number; color: MatchColor } } | null;
  /** 날아가는 색 공 */
  /** 굴러가는 색 공. bounces = 거친 쿠션 수, lastHit = 마지막으로 맞고 튕긴 적 (바로 또 맞지 않게) */
  balls: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    color: MatchColor;
    travel: number;
    bounces: number;
    lastHit: number;
    /** 무기가 쏜 보조 공 (브레이크 샷): 팝 기록에 쓸 무기 id, 3쿠션 이상 보상 배율, 쿠션마다 같은 색 쪽으로 꺾는 각도(라디안) */
    by?: string;
    xpMul?: number;
    steer?: number;
  }[];
  /** 엘리트·보스가 떨어뜨린 보물 상자 */
  chests: Chest[];
  /** 이번 스테이지에서 주워 모아 둔 상자 (스테이지가 끝난 뒤 정비 상점 앞에서 연다. 죽으면 사라진다) */
  held: ("elite" | "boss")[];
  /** 팝 자리에 떨어진 골드 주머니 */
  golds: GoldPouch[];
  /** 보스·엘리트 공격 예고와 탄 */
  hazards: Hazard[];
  shots: Shot[];
  /** 마무리 시간이 시작된 시각 */
  wrapUpAt: number;
  stage: StageDef | null;
  phase: StagePhase;
  spawnTimer: number;
  enemyDefs: Record<string, EnemyDef>;
  grid: SpatialHash;
  /** 우산이 멀쩡한 우산 방울들 (rebuildGrid가 채운다) */
  guards: Enemy[];
  /** 이 스테이지의 작은 사건 (없으면 없음). x·y·left·hold는 제단이 선 뒤에 쓴다 */
  incident?: { kind: "altar" | "parade"; at: number; x: number; y: number; left: number; hold: number; state: "wait" | "open" | "done" };
  /** 지난 스테이지 사건 수 */
  eventsDone: number;
  /** 레벨업 카드 고르기 (없으면 기본 봇 규칙) */
  chooseCard: ((cards: Card[], g: Game) => number) | null;
  /** true면 레벨업·상자 선택을 choices에 쌓고 멈춘다 (화면에서 사람이 고른다). false면 봇 규칙으로 바로 고른다 */
  manualChoices: boolean;
  /** 사람이 골라야 할 선택지 (앞에서부터). 비어 있지 않으면 진행을 멈춘다 */
  choices: PendingChoice[];
  /** 화면 모드: true면 레벨업 창을 띄우기 전이라 시뮬을 멈추지 않고 계속 돈다 (연쇄가 끝나길 기다리는 동안). 시뮬은 안 쓴다. */
  choiceWait: boolean;
  /** Lv4 갈래 선택 창 (null이면 봇 규칙) */
  chooseBranch: ((w: WeaponInstance, g: Game) => "A" | "B") | null;
  /** 레벨업 사용 여부. 무기 구성을 고정해 재는 측정(M1 시뮬, 보정)에서는 끈다. */
  leveling: boolean;
  events: GameEvent[];
  stats: Stats;
  /** 지연 효과 (이중파, 착지 충격파) */
  effects: DelayedEffect[];
  /** 오늘의 장난: 우유가 안 나온다, 무기 칸 수 */
  noMilk?: boolean;
  noRegen?: boolean;
  hpMul?: number;
  /** 갈림길: 골드 배율 */
  goldMul?: number;
  iframeMul?: number;
  bare?: boolean;
  specialMul?: number;
  weaponSlots?: number;
  /** 새순 화분의 꽃밭 */
  flowers: Flower[];
  /** 번개 줄 번호 (다음에 쓸 값) */
  nextWire: number;
}
