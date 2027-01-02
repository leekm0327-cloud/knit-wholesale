// 근무표에서 직원마다 고정 색을 갖게 하기 위한 팔레트.
// 니트커피 기준색 #647e5e (세이지 그린)에서 파생한 같은 계열 색들이며,
// id 순서가 아니라 값에 따라 안정적으로 배정된다.
// 색이 '사람'을 가리키므로, 옆칸과 헷갈리지 않을 만큼은 벌려 둔다.
// 다만 채도는 낮게 유지해 세이지 톤에서 벗어나지 않게 한다.
const PALETTE = [
  { bg: "#d3dfcd", fg: "#3a5a31" }, // 세이지
  { bg: "#d2dee2", fg: "#33525f" }, // 블루그레이
  { bg: "#e3e5d3", fg: "#5b5a2b" }, // 카키
  { bg: "#e8ddd6", fg: "#6e5040" }, // 토프
  { bg: "#cfe0d9", fg: "#29564a" }, // 청록
  { bg: "#dcd9e0", fg: "#4c4658" }, // 라벤더그레이
  { bg: "#c2cfc3", fg: "#2f4a30" }, // 짙은 세이지
  { bg: "#e6e2d7", fg: "#6a5c3e" }, // 모래
];

export function staffColor(staffId: number): { bg: string; fg: string } {
  if (!staffId) return { bg: "transparent", fg: "inherit" };
  return PALETTE[Math.abs(staffId) % PALETTE.length];
}

// 본사 월간 근무표의 '찻잎과 원두' 색(2027-01-02 대표 결정). 직원 앱은 위 색을 그대로 쓴다.
const TEA_AND_BEANS = [
  { bg: "#d3dfae", fg: "#3a4313" },
  { bg: "#93a468", fg: "#1b2107" },
  { bg: "#edd3a4", fg: "#553a0c" },
  { bg: "#c39a70", fg: "#2a1706" },
  { bg: "#6b4630", fg: "#ffffff" },
  { bg: "#55602f", fg: "#ffffff" },
  { bg: "#e3b79c", fg: "#4d2510" },
  { bg: "#a8a48c", fg: "#23210f" },
];
const LINEN = { bg: "#eee9df", fg: "#51483a" };

/** 재직 중인 직원 순서대로 나눠 8명까지 색이 겹치지 않는다. 대표와 퇴사한 직원은 옅은 색이다. */
export function rosterColors(staff: { id: number; active: number; staffRole: string }[]) {
  const people = staff.filter(s => s.active === 1 && s.staffRole !== "owner").sort((a, b) => a.id - b.id);
  const colors = new Map(people.map((s, i) => [s.id, TEA_AND_BEANS[i % TEA_AND_BEANS.length]]));
  return (id: number) => colors.get(id) ?? LINEN;
}
