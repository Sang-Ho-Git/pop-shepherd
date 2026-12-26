// 창 크기·위치 계산과 저장 (Electron 없이 시험할 수 있게 뺐다). 크기는 테두리·제목 줄까지인 바깥 크기다.
// 작업 영역(workArea)은 작업 표시줄을 뺀 화면이고 배율이 반영된 값이다.

/** 사각형을 작업 영역 안으로: 크면 줄이고 밖으로 나가면 민다 */
function fit(rect, area) {
  const width = Math.min(rect.width, area.width);
  const height = Math.min(rect.height, area.height);
  const clamp = (v, from, room) => Math.min(Math.max(v, from), from + room);
  return { x: clamp(rect.x, area.x, area.width - width), y: clamp(rect.y, area.y, area.height - height), width, height };
}

/** 처음 창: 원하는 바깥 크기를 작업 영역 가운데에 (넘치면 줄인다) */
function centered(size, area) {
  const width = Math.min(size.width, area.width);
  const height = Math.min(size.height, area.height);
  return { x: area.x + Math.round((area.width - width) / 2), y: area.y + Math.round((area.height - height) / 2), width, height };
}

/**
 * 저장해 둔 창 상태를 지금 화면들에 맞춰 되살린다. 못 읽거나 어느 화면에도 (100×50 넘게) 걸치지 않으면
 * bounds는 null (기본 창을 쓴다). 전체 화면·최대화는 위치와 상관없이 되살린다.
 */
function restore(text, areas) {
  let v;
  try {
    v = JSON.parse(text);
  } catch {
    v = null;
  }
  const state = { bounds: null, maximized: v?.maximized === true, fullScreen: v?.fullScreen === true };
  const b = v?.bounds;
  if (!b || ![b.x, b.y, b.width, b.height].every(Number.isFinite) || b.width < 200 || b.height < 150) return state;
  const overlap = (a) => [Math.min(b.x + b.width, a.x + a.width) - Math.max(b.x, a.x), Math.min(b.y + b.height, a.y + a.height) - Math.max(b.y, a.y)];
  const area = areas.find((a) => {
    const [w, h] = overlap(a);
    return w >= 100 && h >= 50;
  });
  if (area) state.bounds = fit(b, area);
  return state;
}

module.exports = { fit, centered, restore };
