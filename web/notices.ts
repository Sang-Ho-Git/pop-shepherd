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
