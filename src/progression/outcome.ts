/**
 * 판이 끝날 때의 도달 스테이지와 완주 여부.
 * cleared: 지금 스테이지를 깼지만 상점·다음 스테이지로 넘어가기 전 (클리어 연출 중에 판을 접을 수 있다).
 */
export function runOutcome(stageIndex: number, stages: number, won: boolean, cleared: boolean): { reached: number; won: boolean } {
  const reached = stageIndex + (won || cleared ? 1 : 0);
  return { reached, won: won || reached >= stages };
}
