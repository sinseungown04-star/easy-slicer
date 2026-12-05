// 상세 설정 — 일반 슬라이서(Bambu Studio·OrcaSlicer 등)에 있는 항목을 직접 바꾸는 패널.
// 값은 슬롯 설정(opts.adv = { 엔진키: "값" })에 저장되고, 서버가 간단 설정을 적용한 뒤 그 위에 덮어쓴다.
// 비어 있는 항목 = 간단 설정·프리셋 값 그대로.

// t: num(숫자) | pct(퍼센트 숫자, "15%"로 보냄) | sel(고르기) | bool(켜기/끄기)
export const ADV_SECTIONS = [
  { id: "quality", title: "품질 · 표면", fields: [
    { k: "layer_height", label: "레이어 높이", t: "num", unit: "mm", min: 0.06, max: 0.32, step: 0.02, tip: "한 층 두께. 얇을수록 매끈하지만 오래 걸림 (0.4 노즐: 0.08~0.28 권장)" },
    { k: "initial_layer_print_height", label: "첫 레이어 높이", t: "num", unit: "mm", min: 0.1, max: 0.35, step: 0.02, tip: "첫 층은 조금 두껍게 하면 바닥에 잘 붙음" },
    { k: "seam_position", label: "솔기(시작점) 위치", t: "sel", opts: [["aligned", "정렬 (한 줄로)"], ["nearest", "가장 가까운 곳"], ["back", "뒤쪽"], ["random", "무작위 (흩뿌림)"]], tip: "층마다 벽이 시작·끝나는 자국이 생기는 곳" },
    { k: "ironing_type", label: "다림질", t: "sel", opts: [["no ironing", "안 함"], ["top", "윗면 전부"], ["topmost", "맨 윗면만"], ["solid", "꽉 찬 면 전부"]], tip: "노즐로 윗면을 한 번 더 문질러 매끈하게 (시간 늘어남)" },
    { k: "fuzzy_skin", label: "퍼지 스킨 (거친 표면)", t: "sel", opts: [["none", "안 함"], ["external", "바깥 벽만"], ["all", "모든 벽"]], tip: "겉면을 일부러 오돌토돌하게 → 손자국·층 줄이 덜 보임" },
    { k: "enable_arc_fitting", label: "원호 출력 (G2/G3)", t: "bool", tip: "곡선을 짧은 직선 대신 원호 명령으로 → 파일이 작고 곡면이 부드러움" },
    { k: "elefant_foot_compensation", label: "코끼리 발 보정", t: "num", unit: "mm", min: 0, max: 1, step: 0.025, tip: "첫 층이 눌려 옆으로 퍼지는 만큼 안쪽으로 줄임" },
    { k: "xy_hole_compensation", label: "구멍 크기 보정", t: "num", unit: "mm", min: -1, max: 1, step: 0.05, tip: "+ 값이면 구멍이 커짐 (볼트·핀이 안 들어갈 때)" },
    { k: "xy_contour_compensation", label: "바깥 크기 보정", t: "num", unit: "mm", min: -1, max: 1, step: 0.05, tip: "+ 값이면 바깥 윤곽이 커짐 (조립 공차 맞출 때)" },
  ] },
  { id: "shell", title: "벽 · 윗면 · 바닥", fields: [
    { k: "wall_loops", label: "벽 개수", t: "num", unit: "겹", min: 1, max: 20, step: 1, tip: "바깥 벽 두께. 많을수록 튼튼 (간단 설정의 튼튼함이 기본값을 정함)" },
    { k: "top_shell_layers", label: "윗면 층 수", t: "num", unit: "층", min: 0, max: 30, step: 1 },
    { k: "bottom_shell_layers", label: "바닥면 층 수", t: "num", unit: "층", min: 0, max: 30, step: 1 },
    { k: "top_surface_pattern", label: "윗면 무늬", t: "sel", opts: [["monotonicline", "단방향 선"], ["monotonic", "단방향"], ["zig-zag", "지그재그"], ["concentric", "동심원"], ["hilbertcurve", "힐베르트 곡선"], ["archimedeanchords", "아르키메데스 나선"], ["octagramspiral", "팔각별 나선"]] },
    { k: "bottom_surface_pattern", label: "바닥면 무늬", t: "sel", opts: [["monotonic", "단방향"], ["monotonicline", "단방향 선"], ["zig-zag", "지그재그"], ["concentric", "동심원"], ["hilbertcurve", "힐베르트 곡선"], ["archimedeanchords", "아르키메데스 나선"], ["octagramspiral", "팔각별 나선"]] },
    { k: "wall_generator", label: "벽 생성 방식", t: "sel", opts: [["classic", "클래식 (일정한 폭)"], ["arachne", "아라크네 (가변 폭, 얇은 곳에 유리)"]] },
    { k: "wall_infill_order", label: "벽 출력 순서", t: "sel", opts: [["inner wall/outer wall/infill", "안쪽 벽 → 바깥 벽 → 채움"], ["outer wall/inner wall/infill", "바깥 벽 → 안쪽 벽 → 채움 (치수 정확)"], ["inner-outer-inner wall/infill", "안 → 바깥 → 안 → 채움"]] },
    { k: "detect_thin_wall", label: "얇은 벽 감지", t: "bool", tip: "벽 두 줄이 안 들어가는 얇은 부분도 한 줄로 출력" },
    { k: "only_one_wall_top", label: "맨 윗면은 벽 한 겹만", t: "bool" },
  ] },
  { id: "infill", title: "채움 (인필)", fields: [
    { k: "sparse_infill_density", label: "채움 밀도", t: "pct", unit: "%", min: 0, max: 100, step: 5, tip: "속을 얼마나 채울지. 15% 보통, 30% 이상 튼튼, 100% 꽉 참" },
    { k: "sparse_infill_pattern", label: "채움 무늬", t: "sel", opts: [["grid", "격자"], ["gyroid", "자이로이드 (모든 방향 튼튼)"], ["honeycomb", "벌집"], ["cubic", "큐빅"], ["adaptivecubic", "적응형 큐빅 (재료 절약)"], ["triangles", "삼각형"], ["tri-hexagon", "별 모양"], ["line", "선"], ["zig-zag", "지그재그"], ["lightning", "라이트닝 (윗면만 받침, 가장 빠름)"], ["3dhoneycomb", "3D 벌집"], ["concentric", "동심원"]] },
    { k: "infill_direction", label: "채움 방향", t: "num", unit: "°", min: 0, max: 360, step: 15 },
  ] },
  { id: "speed", title: "속도 · 가속도", fields: [
    { k: "outer_wall_speed", label: "바깥 벽", t: "num", unit: "mm/s", min: 10, max: 500, step: 10, tip: "느릴수록 겉면이 깔끔" },
    { k: "inner_wall_speed", label: "안쪽 벽", t: "num", unit: "mm/s", min: 10, max: 500, step: 10 },
    { k: "sparse_infill_speed", label: "채움", t: "num", unit: "mm/s", min: 10, max: 500, step: 10 },
    { k: "internal_solid_infill_speed", label: "꽉 찬 내부", t: "num", unit: "mm/s", min: 10, max: 500, step: 10 },
    { k: "top_surface_speed", label: "윗면", t: "num", unit: "mm/s", min: 10, max: 500, step: 10 },
    { k: "initial_layer_speed", label: "첫 레이어", t: "num", unit: "mm/s", min: 5, max: 200, step: 5, tip: "느릴수록 바닥에 잘 붙음" },
    { k: "bridge_speed", label: "다리(공중 직선)", t: "num", unit: "mm/s", min: 5, max: 200, step: 5 },
    { k: "support_speed", label: "서포트", t: "num", unit: "mm/s", min: 10, max: 400, step: 10 },
    { k: "travel_speed", label: "이동 (출력 안 할 때)", t: "num", unit: "mm/s", min: 50, max: 1000, step: 50 },
    { k: "default_acceleration", label: "기본 가속도", t: "num", unit: "mm/s²", min: 500, max: 12000, step: 500, tip: "낮추면 진동·울림 자국이 줄고 느려짐 (A1 최대 약 12000)" },
    { k: "enable_overhang_speed", label: "뜬 부분 감속", t: "bool", tip: "공중에 뜬 벽을 천천히 출력해 처짐을 줄임" },
  ] },
  { id: "support", title: "서포트", fields: [
    { k: "enable_support", label: "서포트 사용", t: "bool", tip: "간단 설정의 [서포트]보다 우선" },
    { k: "support_type", label: "종류", t: "sel", opts: [["tree(auto)", "나무형 (떼기 쉬움)"], ["normal(auto)", "일반형 (튼튼, 넓은 면)"]] },
    { k: "support_on_build_plate_only", label: "바닥에서만", t: "bool", tip: "모델 위에는 서포트를 세우지 않음" },
    { k: "support_threshold_angle", label: "서포트 기준 각도", t: "num", unit: "°", min: 0, max: 90, step: 5, tip: "이 각도보다 더 누운 면에 서포트 (클수록 서포트 많아짐)" },
    { k: "support_top_z_distance", label: "모델과 위쪽 간격", t: "num", unit: "mm", min: 0, max: 1, step: 0.02, tip: "크면 떼기 쉽고, 작으면 아랫면이 깔끔" },
    { k: "support_object_xy_distance", label: "모델과 옆 간격", t: "num", unit: "mm", min: 0, max: 3, step: 0.05 },
    { k: "support_interface_top_layers", label: "접촉면 층 수", t: "num", unit: "층", min: 0, max: 10, step: 1 },
  ] },
  { id: "adhesion", title: "바닥 붙임 · 브림 · 래프트", fields: [
    { k: "brim_type", label: "브림 종류", t: "sel", opts: [["auto_brim", "자동"], ["no_brim", "안 함"], ["outer_only", "바깥쪽"], ["outer_and_inner", "안팎 모두"], ["brim_ears", "귀 모양 (모서리만)"]], tip: "간단 설정의 [바닥 붙임]보다 우선" },
    { k: "brim_width", label: "브림 폭", t: "num", unit: "mm", min: 0, max: 30, step: 1 },
    { k: "brim_object_gap", label: "브림과 모델 간격", t: "num", unit: "mm", min: 0, max: 2, step: 0.05, tip: "크면 브림 떼기 쉬움" },
    { k: "raft_layers", label: "래프트 층 수", t: "num", unit: "층", min: 0, max: 10, step: 1, tip: "간단 설정의 [래프트]보다 우선" },
    { k: "skirt_loops", label: "스커트 (둘레 선)", t: "num", unit: "바퀴", min: 0, max: 10, step: 1, tip: "출력 전에 모델 둘레를 한 바퀴 그려 노즐을 준비" },
    { k: "skirt_distance", label: "스커트 거리", t: "num", unit: "mm", min: 0, max: 20, step: 1 },
  ] },
  { id: "temp", title: "온도 · 냉각 · 압출 (재료)", fields: [
    { k: "nozzle_temperature", label: "노즐 온도", t: "num", unit: "°C", min: 170, max: 300, step: 5 },
    { k: "nozzle_temperature_initial_layer", label: "노즐 온도 (첫 층)", t: "num", unit: "°C", min: 170, max: 300, step: 5 },
    { k: "bed_temperature", label: "베드 온도", t: "num", unit: "°C", min: 0, max: 100, step: 5, tip: "고른 플레이트 기준 값 (A1 최대 100°C)" },
    { k: "fan_min_speed", label: "냉각팬 최소", t: "num", unit: "%", min: 0, max: 100, step: 5 },
    { k: "fan_max_speed", label: "냉각팬 최대", t: "num", unit: "%", min: 0, max: 100, step: 5 },
    { k: "overhang_fan_speed", label: "뜬 부분 냉각팬", t: "num", unit: "%", min: 0, max: 100, step: 5 },
    { k: "close_fan_the_first_x_layers", label: "처음 팬 끄는 층 수", t: "num", unit: "층", min: 0, max: 10, step: 1 },
    { k: "slow_down_layer_time", label: "층 최소 시간", t: "num", unit: "초", min: 0, max: 60, step: 1, tip: "작은 층은 이 시간보다 빨리 끝나지 않게 감속 (식을 시간)" },
    { k: "filament_flow_ratio", label: "압출 비율 (유량)", t: "num", unit: "배", min: 0.8, max: 1.2, step: 0.01, tip: "과압출이면 낮추고, 틈이 보이면 높임" },
    { k: "filament_max_volumetric_speed", label: "최대 체적 속도", t: "num", unit: "mm³/s", min: 2, max: 40, step: 1, tip: "노즐이 녹일 수 있는 최대량 → 속도 상한" },
  ] },
  { id: "retract", title: "후퇴 (리트랙션) · Z 들기", fields: [
    { k: "filament_retraction_length", label: "후퇴 길이", t: "num", unit: "mm", min: 0, max: 5, step: 0.1, tip: "이동 전에 필라멘트를 당겨 실(거미줄)이 안 생기게" },
    { k: "filament_retraction_speed", label: "후퇴 속도", t: "num", unit: "mm/s", min: 5, max: 80, step: 5 },
    { k: "filament_z_hop", label: "Z 들기 높이", t: "num", unit: "mm", min: 0, max: 2, step: 0.1, tip: "이동할 때 노즐을 살짝 들어 긁힘 방지" },
  ] },
  { id: "special", title: "특수 모드", fields: [
    { k: "spiral_mode", label: "꽃병 모드 (나선)", t: "bool", tip: "벽 한 겹을 나선으로 계속 올림 · 속 채움·윗면 없음 (화병·전등갓)" },
  ] },
];
export const ADV_FIELDS = Object.fromEntries(ADV_SECTIONS.flatMap((s) => s.fields.map((f) => [f.k, f])));

// ---------- 기본값 (프리셋 + 간단 설정) — 서버의 매핑표와 같게 ----------
const SIMPLE = {
  strength: { low: { wall_loops: "2", sparse_infill_density: "10%" }, mid: { wall_loops: "3", sparse_infill_density: "15%" }, high: { wall_loops: "4", sparse_infill_density: "30%" } },
  support: { none: { enable_support: "0" }, auto: { enable_support: "1", support_type: "tree(auto)", support_on_build_plate_only: "0" }, plate: { enable_support: "1", support_type: "tree(auto)", support_on_build_plate_only: "1" } },
  adhesion: { auto: { brim_type: "auto_brim" }, brim: { brim_type: "outer_only" }, none: { brim_type: "no_brim" } },
};
const BED_KEY = { textured: "textured_plate_temp", smooth: "hot_plate_temp", cool: "cool_plate_temp" };
const profiles = {};
let loading = null;
export function loadProfiles() {
  if (loading) return loading;
  const names = ["process_fast", "process_normal", "process_fine", "filament_PLA", "filament_PLA_Matte", "filament_PETG", "machine_A1"];
  loading = Promise.all(names.map((n) => fetch(`../profiles/${n}.json`).then((r) => r.json()).then((j) => { profiles[n] = j; })));
  return loading;
}
const first = (v) => (Array.isArray(v) ? v[0] : v);
export function baseValues(o) {
  const proc = profiles["process_" + o.quality], fil = profiles["filament_" + o.filament], mach = profiles.machine_A1;
  if (!proc || !fil || !mach) return null;
  const b = {};
  for (const k of Object.keys(ADV_FIELDS)) {
    const v = first(proc[k] !== undefined ? proc[k] : fil[k]);
    if (v !== undefined) b[k] = String(v);
  }
  Object.assign(b, SIMPLE.strength[o.strength], SIMPLE.support[o.support], SIMPLE.adhesion[o.adhesion], { raft_layers: String(o.raft || "0") });
  b.bed_temperature = String(first(fil[BED_KEY[o.plate]]));
  // 재료에 값이 없으면(nil) 프린터 기본값을 씀
  const nil = (k, mk) => { if (!b[k] || b[k] === "nil") b[k] = String(first(mach[mk])); };
  nil("filament_retraction_length", "retraction_length");
  nil("filament_retraction_speed", "retraction_speed");
  nil("filament_z_hop", "z_hop");
  return b;
}

// 값 비교: 숫자는 숫자로 ("0.20" = "0.2", "15%" = "15")
const num = (s) => Number(String(s).replace("%", ""));
export function sameValue(f, a, b) {
  if (a == null || b == null) return a == b;
  if (f.t === "num" || f.t === "pct") return Math.abs(num(a) - num(b)) < 1e-9;
  return String(a) === String(b);
}

// ---------- 패널 ----------
// onChange(key, valueOrNull) — null = 기본값으로
// compact = 비교 화면의 작은 창용 (도움말 없음, 분류는 처음에 모두 접힘)
export function buildAdvancedPanel(root, onChange, { compact = false } = {}) {
  root.innerHTML = `
    <div class="adv-top">
      <input class="adv-search" type="search" placeholder="🔍 설정 찾기${compact ? "" : " (예: 온도, 브림, 속도)"}">
      <div class="adv-sum"><span class="adv-count"></span><button class="adv-reset-all link">모두 기본값으로</button></div>
      ${compact ? "" : `<p class="adv-help">처음 값은 <b>간단 설정</b>에서 고른 것을 따라요. 바꾼 칸은 <span class="adv-mark">초록색</span>으로 표시되고 ↺ 로 되돌릴 수 있어요.</p>`}
    </div>`;
  const rows = {};
  ADV_SECTIONS.forEach((sec, si) => {
    const d = document.createElement("details");
    d.className = "adv-sec"; d.open = !compact && si < 2; d.dataset.sec = sec.id;
    d.innerHTML = `<summary>${sec.title}<span class="adv-n"></span></summary>`;
    for (const f of sec.fields) {
      const row = document.createElement("div");
      row.className = "adv-row"; row.dataset.k = f.k;
      const lab = document.createElement("span"); lab.className = "al"; lab.textContent = f.label;
      if (f.tip) { const t = document.createElement("span"); t.className = "tip"; t.textContent = "?"; t.title = f.tip; lab.append(" ", t); }
      let input;
      if (f.t === "sel") {
        input = document.createElement("select");
        for (const [v, l] of f.opts) { const op = document.createElement("option"); op.value = v; op.textContent = l; input.appendChild(op); }
      } else if (f.t === "bool") {
        input = document.createElement("input"); input.type = "checkbox"; input.className = "sw-in";
      } else {
        input = document.createElement("input"); input.type = "number"; input.min = f.min; input.max = f.max; input.step = f.step;
      }
      input.addEventListener("change", () => {
        let v;
        if (f.t === "bool") v = input.checked ? "1" : "0";
        else if (f.t === "sel") v = input.value;
        else {
          if (input.value === "") { onChange(f.k, null); return; }
          let n = Number(input.value);
          if (!Number.isFinite(n)) { onChange(f.k, null); return; }
          n = Math.min(f.max, Math.max(f.min, n));
          v = f.t === "pct" ? `${+n.toFixed(2)}%` : String(+n.toFixed(4));
        }
        onChange(f.k, v);
      });
      input.addEventListener("keydown", (e) => { if (e.key === "Enter") input.blur(); });
      const unit = document.createElement("em"); unit.className = "au"; unit.textContent = f.unit || "";
      const reset = document.createElement("button"); reset.className = "ar"; reset.textContent = "↺"; reset.title = "기본값으로";
      reset.addEventListener("click", () => onChange(f.k, null));
      const hint = document.createElement("div"); hint.className = "ah";
      row.append(lab, input, unit, reset, hint);
      d.appendChild(row);
      rows[f.k] = { row, input, hint, f, sec: d };
    }
    root.appendChild(d);
  });
  root.querySelector(".adv-reset-all").addEventListener("click", () => onChange(null, null));
  root.querySelector(".adv-search").addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase();
    root.querySelectorAll(".adv-sec").forEach((d) => {
      let any = false;
      d.querySelectorAll(".adv-row").forEach((r) => {
        const f = ADV_FIELDS[r.dataset.k];
        const hit = !q || (f.label + " " + (f.tip || "") + " " + d.querySelector("summary").textContent + " " + f.k).toLowerCase().includes(q);
        r.hidden = !hit; any = any || hit;
      });
      d.hidden = !any;
      if (q && any) d.open = true;
    });
  });

  // 지금 슬롯 설정을 화면에 반영
  function update(opts) {
    const base = baseValues(opts) || {};
    const adv = opts.adv || {};
    let n = 0;
    const perSec = new Map();
    for (const [k, r] of Object.entries(rows)) {
      const has = k in adv, v = has ? adv[k] : base[k];
      const f = r.f;
      if (document.activeElement !== r.input) {
        if (f.t === "bool") r.input.checked = v === "1" || v === "true";
        else if (f.t === "sel") r.input.value = v != null ? v : f.opts[0][0];
        else r.input.value = v != null ? num(v) : "";
      }
      r.row.classList.toggle("changed", has);
      if (has) { n++; perSec.set(r.sec, (perSec.get(r.sec) || 0) + 1); }
      const bv = base[k];
      r.hint.textContent = has && bv != null ? `기본값 ${f.t === "bool" ? (bv === "1" ? "켜짐" : "꺼짐") : f.t === "sel" ? (f.opts.find((o) => o[0] === bv) || [bv, bv])[1] : num(bv) + (f.unit ? " " + f.unit : "")}` : "";
    }
    root.querySelectorAll(".adv-sec").forEach((d) => { const c = perSec.get(d) || 0; d.querySelector(".adv-n").textContent = c ? ` · ${c}개 바꿈` : ""; });
    root.querySelector(".adv-count").textContent = n ? `바꾼 항목 ${n}개` : "모두 기본값";
    root.querySelector(".adv-reset-all").hidden = !n;
  }
  return { update };
}
