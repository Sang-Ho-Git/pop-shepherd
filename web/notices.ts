/** 화면 아래 한 줄 안내 */
export interface Notice {
  text: string;
  t: number;
  /** 업적 알림 (다 못 보여 주면 다시 띄운다) */
  toast?: boolean;
}

/** 이만큼 넘게 남았으면 못 읽은 것으로 본다 (s) */
const UNREAD = 1.5;

/** 다음 스테이지가 시작돼 지워지는 안내 중 다시 띄워야 하는 것의 글 (없으면 null) */
export function interruptedToast(hint: Notice | null): string | null {
  return hint?.toast && hint.t > UNREAD ? hint.text : null;
}

/** 조작 안내가 지금 떠 있는 것을 덮어도 되는지 (업적·선물 알림은 다 보여 준다) */
export function tutorialMayShow(hint: Notice | null): boolean {
  return !hint?.toast;
}

/** 판이 끝날 때 결과 화면이 알려 주던 것 */
export interface RunNews {
  gift: number;
  unlocked: string[];
  weapons?: string[];
  achieved: string[];
}

/** "접고 다시 하기"로 결과 화면을 건너뛸 때 다음 판에서 띄울 알림 */
export function restartNotices(n: RunNews): string[] {
  return [
    ...(n.gift > 0 ? [`첫 판 선물 +${n.gift} 코인`] : []),
    ...(n.unlocked.length > 0 ? [`새로 열림: ${n.unlocked.join(", ")}`] : []),
    ...(n.weapons?.length ? [`새 무기: ${n.weapons.join(", ")}`] : []),
    ...(n.achieved.length > 0 ? [`업적 달성: ${n.achieved.join(", ")}`] : []),
  ];
}
