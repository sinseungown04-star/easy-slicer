// Easy Slicer UI (웹 미리보기 버전) — 모델 미리보기 + 쉬운 설정 → 브라우저 안의 간단한 엔진(slicer-worker.js)
// 슬롯 A(기본)와 B(비교용)가 각자 설정·슬라이스 결과·미리보기를 가진다.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { ThreeMFLoader } from "three/addons/loaders/3MFLoader.js";
import { Rhino3dmLoader } from "three/addons/loaders/3DMLoader.js";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { GcodePreview, FEATURES } from "./gcode-preview.js";
import { parsePrompt, NAMES, KEY_NAMES } from "./auto-setup.js";
import { analyzeShape, riskOf, riskLevel, pct, compromise } from "./risk.js";
import { buildAdvancedPanel, loadProfiles, baseValues, sameValue, ADV_FIELDS } from "./advanced.js";
import { ic, fillIcons, ICON_URL } from "./icons.js";
fillIcons(document);
document.documentElement.style.setProperty("--ic-download", ICON_URL("download"));
document.documentElement.style.setProperty("--ic-download-white", ICON_URL("download", "white"));          // 저장 버튼 앞 (마스크)
document.documentElement.style.setProperty("--ic-sparkle-gray", ICON_URL("sparkle", "#8e8e93")); // 말로 설정 입력칸 안

const BED = 256; // Bambu Lab A1 출력 크기 256 x 256 x 256 mm
const $ = (id) => document.getElementById(id);

// ================= 3D 화면 =================
const view = $("view");
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(window.devicePixelRatio || 1);
view.prepend(renderer.domElement);
const camera = new THREE.PerspectiveCamera(40, 1, 1, 5000);
camera.up.set(0, 0, 1);
camera.position.set(BED * 0.5, -BED * 1.2, BED * 0.9);
const controls = new OrbitControls(camera, renderer.domElement); // A·B가 같은 카메라 → 자동 동기화
controls.target.set(BED / 2, BED / 2, 20);
controls.enableDamping = true;

function makeScene() {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x99a0aa, 1.8));
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(-1, -2, 3);
  scene.add(sun);
  // 화이트 무드: 밝은 회색 베드 + 옅은 격자
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(BED, BED), new THREE.MeshStandardMaterial({ color: 0xe9ecf0, roughness: 0.95 }));
  plate.position.set(BED / 2, BED / 2, -0.1);
  scene.add(plate);
  const grid = new THREE.GridHelper(BED, 16, 0xc3c9d1, 0xd6dae0);
  grid.rotation.x = Math.PI / 2;
  grid.position.set(BED / 2, BED / 2, 0);
  scene.add(grid);
  return scene;
}

// ================= 상태 =================
const slots = {};
for (const id of ["A", "B"]) {
  const scene = makeScene();
  const preview = new GcodePreview(scene, renderer);
  preview.group.visible = true;
  slots[id] = { id, scene, preview, opts: null, seq: 0, timer: null, result: null, error: null, busy: false };
}
let mode = "model";       // model | preview | compare
let editSlot = "A";       // 패널이 바꾸는 쪽
let current = null;       // 열린 모델 { name, ext, buffer, object, autoScale }
let unit = "auto";        // 모델 단위 (A·B 공통)
let viewZ = Infinity;     // 보고 있는 높이(mm). Infinity = 끝까지
let framedModel = null;   // 카메라를 맞춘 모델
let playing = false;

// ================= 화면 크기 / 렌더 루프 =================
function viewSize() { return { w: view.clientWidth, h: view.clientHeight }; }
function updateCamera() {
  const { w, h } = viewSize();
  const vw = mode === "compare" ? w / 2 : w;
  camera.aspect = vw / Math.max(1, h);
  camera.updateProjectionMatrix();
  slots.A.preview.setResolution(vw, h);
  slots.B.preview.setResolution(vw, h);
}
function resize() {
  const { w, h } = viewSize();
  renderer.setSize(w, h, false);
  updateCamera();
}
new ResizeObserver(resize).observe(view);
resize();

let lastT = performance.now();
function loop(t) {
  const dt = Math.min(0.1, (t - lastT) / 1000); lastT = t;
  if (playing) stepPlayback(dt);
  controls.update();
  const { w, h } = viewSize();
  if (mode === "compare") {
    renderer.setScissorTest(true);
    renderer.setViewport(0, 0, w / 2, h); renderer.setScissor(0, 0, w / 2, h);
    renderer.render(slots.A.scene, camera);
    renderer.setViewport(w / 2, 0, w / 2, h); renderer.setScissor(w / 2, 0, w / 2, h);
    renderer.render(slots.B.scene, camera);
    renderer.setScissorTest(false);
  } else {
    renderer.setViewport(0, 0, w, h);
    renderer.render(slots.A.scene, camera);
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// ================= 설정 버튼 =================
const segs = [...document.querySelectorAll(".seg[data-key]")];
const defaults = {};
segs.forEach((seg) => { if (seg.dataset.key !== "unit") defaults[seg.dataset.key] = seg.querySelector(".on").dataset.v; });
slots.A.opts = { ...defaults };

function reflectOpts() {
  const o = slots[editSlot].opts || slots.A.opts;
  segs.forEach((seg) => {
    const v = seg.dataset.key === "unit" ? unit : o[seg.dataset.key];
    seg.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === v));
    // 제목 오른쪽에 고른 칸의 자세한 값 (예: 품질 … 0.20mm) — 칸 안은 글자 하나로 깔끔하게
    const h = seg.previousElementSibling, sm = seg.querySelector("button.on small");
    if (h && h.tagName === "H3") h.dataset.val = sm ? sm.textContent : "";
  });
  document.querySelectorAll(".slots button").forEach((b) => b.classList.toggle("on", b.dataset.slot === editSlot));
  $("panel").classList.toggle("editing-b", mode === "compare" && editSlot === "B");
  renderAutoNow(o);
  advPanel.update(o);
  updateMiniCtrls();
  const n = Object.keys(o.adv || {}).length;
  const note = $("advNote");
  note.hidden = !n;
  if (n) note.innerHTML = `${ic("sliders")} 상세 설정에서 바꾼 항목 <b>${n}개</b>가 함께 적용돼요 (아래 버튼보다 우선) <button class="link" id="advGo">보기</button>`;
}

// ================= 비교 모드: A·B 각자의 작은 조작 창 =================
const MINI = [
  ["quality", "품질", [["fast", "빠르게"], ["normal", "보통"], ["fine", "정밀"]], "layers"],
  ["strength", "강도", [["low", "가볍게"], ["mid", "보통"], ["high", "튼튼"]], "cube"],
  ["support", "서포트", [["none", "없음"], ["plate", "바닥만"], ["auto", "전부"]], "pillars"],
  ["raft", "래프트", [["0", "안 함"], ["3", "3층"], ["5", "5층"]], "raft"],
  ["filament", "재료", [["PLA", "PLA"], ["PLA_Matte", "매트"], ["PETG", "PETG"]], "spool"],
  ["plate", "판", [["textured", "텍스처"], ["smooth", "스무스"], ["cool", "쿨"]], "plate"],
  ["adhesion", "브림", [["auto", "자동"], ["brim", "항상"], ["none", "안 함"]], "brim"],
];
// 작은 창 = 오른쪽 큰 패널을 줄인 것: [간단 | 상세] 탭, 손쉬운 사용, 말로 설정하기, 7가지 설정, 상세 설정 전체, 저장 버튼
const miniAdv = {};
for (const id of ["A", "B"]) {
  const body = $("ctrl" + id).querySelector(".mc-body");
  body.innerHTML = `
    <div class="mc-tabs"><button data-t="simple" class="on">${ic("grid")}간단</button><button data-t="detail">${ic("sliders")}상세</button></div>
    <div class="mc-simple">
      <div class="mc-h">손쉬운 사용</div>
      <div class="mc-presets">
        <button data-p="balance" title="실패 위험과 시간 사이 적당히">${ic("balance")}균형</button>
        <button data-p="safe" title="실패 위험이 가장 낮게">${ic("shield")}안전</button>
        <button data-p="speed" title="실패만 크게 안 나면 가장 빨리">${ic("bolt")}속도</button>
      </div>
      <input class="mc-prompt" type="text" placeholder="말로 설정 (예: 빨리, 튼튼하게)">
      <div class="auto-result mc-result" hidden></div>
      <div class="mc-h">설정</div>
      <div class="mc-rows"></div>
    </div>
    <div class="mc-detail detail-box" hidden></div>
    <button class="btn primary mc-save" disabled>${id} 저장</button>`;
  const rows = body.querySelector(".mc-rows"), res = body.querySelector(".mc-result");
  body.querySelectorAll(".mc-tabs button").forEach((b) => b.addEventListener("click", () => {
    body.querySelectorAll(".mc-tabs button").forEach((x) => x.classList.toggle("on", x === b));
    body.querySelector(".mc-simple").hidden = b.dataset.t !== "simple";
    body.querySelector(".mc-detail").hidden = b.dataset.t !== "detail";
  }));
  body.querySelectorAll(".mc-presets button").forEach((b) => b.addEventListener("click", () => {
    if (!current || !slots[id].opts) return;
    editSlot = id;
    applyAuto("", { policy: b.dataset.p, box: res });
  }));
  body.querySelector(".mc-prompt").addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.isComposing || !slots[id].opts) return;
    e.preventDefault();
    editSlot = id;
    applyAuto(e.target.value, { box: res });
  });
  body.querySelector(".mc-save").addEventListener("click", () => saveSlot(slots[id]));
  miniAdv[id] = buildAdvancedPanel(body.querySelector(".mc-detail"), (key, value) => onAdvChange(id, key, value), { compact: true });
  for (const [key, label, vals, icon] of MINI) {
    const row = document.createElement("div"); row.className = "mc-row";
    const lab = document.createElement("span"); lab.innerHTML = ic(icon) + label;
    const seg = document.createElement("div"); seg.className = "mc-seg"; seg.dataset.key = key;
    for (const [v, t] of vals) { const b = document.createElement("button"); b.dataset.v = v; b.textContent = t; seg.appendChild(b); }
    seg.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      const s = slots[id]; if (!s.opts || s.opts[key] === b.dataset.v) return;
      pushUndo();
      s.opts = { ...s.opts, [key]: b.dataset.v };
      editSlot = id;                       // 오른쪽 패널도 이쪽을 따라감
      clearPresetMark();
      res.hidden = true;
      scheduleSlice(id);
      reflectOpts();
    });
    row.append(lab, seg); rows.appendChild(row);
  }
}
// ---- 분할 버튼: 누르기 + 옆으로 끌어서 바꾸기 (iPhone처럼) ----
// 누른 채 좌우로 끌면 흰 손잡이가 손가락 아래 칸으로 따라가고, 손을 떼면 그 칸이 선택됨 (그 칸 click()과 똑같이 처리)
const SWIPE_SEGS = "#panel .seg:not(.preset), .mc-seg, .mc-tabs";
let swipe = null;   // { seg, start, x, moved, over }
function segBtnAt(seg, x) {
  const bs = [...seg.querySelectorAll(":scope > button")];
  let best = null, bd = Infinity;
  for (const b of bs) {
    const r = b.getBoundingClientRect(), d = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}
document.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  const b = e.target.closest("button"), seg = b && b.parentElement && b.parentElement.matches(SWIPE_SEGS) ? b.parentElement : null;
  if (!seg || b.disabled) return;
  swipe = { seg, start: b, x: e.clientX, moved: false, over: b };
});
window.addEventListener("pointermove", (e) => {
  if (!swipe) return;
  if (!swipe.moved && Math.abs(e.clientX - swipe.x) < 6) return;
  if (!swipe.moved) { swipe.moved = true; swipe.seg.classList.add("swiping"); }
  const b = segBtnAt(swipe.seg, e.clientX);
  if (b !== swipe.over) { if (swipe.over) swipe.over.classList.remove("peek"); swipe.over = b; b.classList.add("peek"); }
  e.preventDefault();
});
function endSwipe(commit) {
  if (!swipe) return;
  const { seg, start, over, moved } = swipe;
  swipe = null;
  seg.classList.remove("swiping");
  seg.querySelectorAll(".peek").forEach((x) => x.classList.remove("peek"));
  // 같은 칸에서 떼면 브라우저가 알아서 click → 여기선 다른 칸으로 옮겼을 때만 대신 눌러줌
  if (commit && moved && over && over !== start && !over.classList.contains("on")) over.click();
}
window.addEventListener("pointerup", () => endSwipe(true));
window.addEventListener("pointercancel", () => endSwipe(false));

// ---- 설정 바꾸기 창 끌어서 옮기기 (A는 왼쪽 절반, B는 오른쪽 절반 안에서만) ----
// 위치는 그 절반 안에서의 비율로 기억 → 창 크기가 바뀌어도 같은 느낌의 자리. 더블클릭 = 원래 자리(카드 옆)
const ctrlPos = (() => { try { return JSON.parse(localStorage.getItem("easySlicer.ctrlPos")) || {}; } catch (e) { return {}; } })();
const ctrlRail = (() => { try { return JSON.parse(localStorage.getItem("easySlicer.ctrlRail")) || {}; } catch (e) { return {}; } })();   // 좁은 막대 모드
function saveCtrlPos() { try { localStorage.setItem("easySlicer.ctrlPos", JSON.stringify(ctrlPos)); } catch (e) { /* 무시 */ } }
function halfOf(id) { const w = view.clientWidth, h = view.clientHeight; return { x0: id === "A" ? 0 : w / 2, w: w / 2, h }; }
const DOCK_SNAP = 14;    // 바깥 벽에서 이만큼(px) 안으로 오면 달라붙음
const dockHint = document.createElement("div");
dockHint.className = "dock-hint"; dockHint.hidden = true;
view.appendChild(dockHint);
function placeCtrl(id) {
  const el = $("ctrl" + id), p = ctrlPos[id];
  const docked = !!(p && p.dock);
  el.classList.toggle("docked", docked);
  document.body.classList.toggle("dock-" + id.toLowerCase(), docked && mode === "compare");
  if (!p) {                                       // 원래 자리: 카드 옆(흐름 안)으로 돌려놓기
    if (el.parentElement !== $("col" + id)) { el.classList.remove("floating"); el.style.left = el.style.top = ""; $("col" + id).appendChild(el); }
    return;
  }
  if (el.parentElement !== view) { view.appendChild(el); el.classList.add("floating"); }
  if (docked) { el.style.left = el.style.top = ""; el.open = true; el.classList.remove("rail"); return; }
  el.classList.toggle("rail", !!ctrlRail[id]);   // 벽에 붙음: 크게 (위치는 CSS)
  const H = halfOf(id), cw = el.offsetWidth, ch = el.offsetHeight;
  const x = H.x0 + Math.min(Math.max(0, H.w - cw), Math.max(0, p.fx * (H.w - cw)));
  const y = Math.min(Math.max(0, H.h - ch), Math.max(0, p.fy * Math.max(1, H.h - ch)));
  el.style.left = x + "px"; el.style.top = y + "px";
}
function placeFloatingCtrls() { placeCtrl("A"); placeCtrl("B"); }
new ResizeObserver(() => { if (mode === "compare") placeFloatingCtrls(); }).observe(view);
for (const id of ["A", "B"]) {
  const el = $("ctrl" + id), sum = el.querySelector("summary");
  let drag = null, moved = false;
  // 움직임은 window에서 받음 (끌기 시작할 때 창이 카드 옆에서 화면 위로 옮겨지면 요소 기준 포인터 캡처가 풀리기 때문)
  const onMove = (e) => {
    if (!drag) return;
    if (!moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 4) return;   // 살짝 누른 건 접기/펼치기
    moved = true;
    if (ctrlPos[id] && ctrlPos[id].dock) {             // 벽에서 떼어냄 → 작은 창으로, 잡은 곳은 제목줄 앞쪽
      ctrlPos[id] = { fx: 0, fy: 0 }; placeCtrl(id);
      drag.dx = 60; drag.dy = 12;
    }
    const H = halfOf(id), cw = el.offsetWidth, ch = el.offsetHeight;
    const x = Math.min(Math.max(H.x0, e.clientX - drag.vx - drag.dx), H.x0 + Math.max(0, H.w - cw));
    const y = Math.min(Math.max(0, e.clientY - drag.vy - drag.dy), Math.max(0, H.h - ch));
    ctrlPos[id] = { fx: H.w > cw ? (x - H.x0) / (H.w - cw) : 0, fy: H.h > ch ? y / (H.h - ch) : 0 };
    placeCtrl(id);
    // 바깥 벽(A=왼쪽, B=오른쪽)에 닿으면 붙을 자리 미리 보여주기
    drag.near = id === "A" ? x - H.x0 <= DOCK_SNAP : x + cw >= H.x0 + H.w - DOCK_SNAP;
    dockHint.hidden = !drag.near;
    dockHint.classList.toggle("right", id === "B");
    dockHint.classList.toggle("slot-b", id === "B");
  };
  const end = () => {
    if (drag && moved && drag.near) { ctrlPos[id] = { dock: true }; placeCtrl(id); }
    dockHint.hidden = true;
    if (drag && moved) saveCtrlPos();
    drag = null;
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
  };
  sum.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();                                   // 글자 선택 방지
    const r = el.getBoundingClientRect(), v = view.getBoundingClientRect();
    drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, vx: v.left, vy: v.top, sx: e.clientX, sy: e.clientY };
    moved = false;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  });
  sum.addEventListener("click", (e) => { if (moved) { e.preventDefault(); moved = false; } });   // 끌었으면 접히지 않게
  sum.addEventListener("dblclick", (e) => { e.preventDefault(); delete ctrlPos[id]; saveCtrlPos(); placeCtrl(id); });
}

// ---- 좁은 막대 모드: 창 옆 작은 탭(‹ ›)으로 좁게 ↔ 넓게 ----
function saveRail() { try { localStorage.setItem("easySlicer.ctrlRail", JSON.stringify(ctrlRail)); } catch (e) { /* 무시 */ } }
function setRail(id, on) {
  const el = $("ctrl" + id);
  if (on && ctrlPos[id] && ctrlPos[id].dock) { ctrlPos[id] = { fx: id === "A" ? 0 : 1, fy: 0 }; saveCtrlPos(); }
  ctrlRail[id] = !!on; saveRail();
  el.classList.toggle("rail", !!on);
  if (on) el.open = true;
  if (mode === "compare") placeCtrl(id);
}
for (const id of ["A", "B"]) {
  const el = $("ctrl" + id);
  el.classList.toggle("rail", !!ctrlRail[id]);
  el.querySelector(".mc-edge").addEventListener("click", () => setRail(id, !el.classList.contains("rail")));
}

function updateMiniCtrls() {
  for (const id of ["A", "B"]) {
    const o = slots[id].opts; if (!o) continue;
    miniAdv[id].update(o);
    $("ctrl" + id).querySelectorAll(".mc-seg").forEach((seg) =>
      seg.querySelectorAll("button").forEach((b) => b.classList.toggle("on", String(o[seg.dataset.key] || (seg.dataset.key === "raft" ? "0" : "")) === b.dataset.v)));
  }
}

// ================= 상세 설정 =================
// 상세 설정 한 칸이 바뀜 → 그 슬롯(id)의 opts.adv에 반영. 오른쪽 패널(editSlot)과 비교 화면의 작은 창이 같이 씀
function onAdvChange(id, key, value) {
  editSlot = id;
  const slot = slots[id];
  if (!slot.opts) return;
  const adv = { ...(slot.opts.adv || {}) };          // 바꿀 때마다 새 객체 (되돌리기 기록이 안전하게)
  if (key === null) { if (!Object.keys(adv).length) return; for (const k of Object.keys(adv)) delete adv[k]; }
  else {
    const base = baseValues(slot.opts);
    const isBase = value === null || (base && sameValue(ADV_FIELDS[key], value, base[key]));
    if (isBase) { if (!(key in adv)) { reflectOpts(); return; } delete adv[key]; }
    else { if (adv[key] === value) return; adv[key] = value; }
  }
  pushUndo();
  slot.opts = { ...slot.opts, adv };
  clearPresetMark();
  scheduleSlice(id);
  reflectOpts();
}
const advPanel = buildAdvancedPanel($("detailBox"), (key, value) => onAdvChange(editSlot, key, value));
loadProfiles().then(() => reflectOpts()).catch(() => {});
$("advNote").addEventListener("click", (e) => { if (e.target.id === "advGo") setPanelMode("detail"); });

// 간단 설정 칸들과 같은 뜻으로 (실패 위험 계산용): 상세 설정이 서포트·브림·래프트를 덮어쓴 경우 반영
function effOpts(o) {
  const a = o.adv; if (!a) return o;
  const e = { ...o };
  const sup = a.enable_support, plateOnly = a.support_on_build_plate_only;
  if (sup === "0") e.support = "none";
  else if (sup === "1" || (plateOnly != null && o.support !== "none")) {
    const po = plateOnly != null ? plateOnly === "1" : o.support === "plate";
    e.support = po ? "plate" : "auto";
  }
  if (a.brim_type) e.adhesion = a.brim_type === "no_brim" ? "none" : a.brim_type === "auto_brim" ? "auto" : "brim";
  if (a.raft_layers != null) e.raft = Number(a.raft_layers) >= 5 ? "5" : Number(a.raft_layers) > 0 ? "3" : "0";
  return e;
}

segs.forEach((seg) => {
  seg.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    const key = seg.dataset.key, v = b.dataset.v;
    const cur = key === "unit" ? unit : slots[editSlot].opts[key];
    if (cur === v) return;              // 이미 선택된 버튼
    pushUndo();
    if (key === "unit") {
      unit = v; stlCache = null; applyScale();
      scheduleSlice("A"); if (slots.B.opts && (mode === "compare" || slots.B.result)) scheduleSlice("B");
    } else {
      slots[editSlot].opts = { ...slots[editSlot].opts, [key]: v };
      scheduleSlice(editSlot);
    }
    clearPresetMark();
    reflectOpts();
  });
});

document.querySelectorAll(".slots button").forEach((b) =>
  b.addEventListener("click", () => { editSlot = b.dataset.slot; reflectOpts(); refreshUI(); }));

// ================= 모델 불러오기 =================
const material = new THREE.MeshStandardMaterial({ color: 0x2a7de1, roughness: 0.5, metalness: 0.05 });
const RHINO_UNIT_TO_MM = { 1: 0.001, 2: 1, 3: 10, 4: 1000, 5: 1e6, 8: 25.4, 9: 304.8 };
function rhinoUnitScale(obj) {
  let u = obj.userData && obj.userData.settings && obj.userData.settings.modelUnitSystem;
  if (u && typeof u === "object" && "value" in u) u = u.value;
  if (typeof u === "string") {
    const map = { Millimeters: 2, Centimeters: 3, Meters: 4, Inches: 8, Feet: 9, Microns: 1 };
    const k = Object.keys(map).find((name) => u.includes(name));
    u = k ? map[k] : 2;
  }
  return RHINO_UNIT_TO_MM[u] || 1;
}

// 다른 컴퓨터로 옮겼을 때 흔한 문제 → 알아듣기 쉬운 안내
const ENGINE_MSG = {
  no_engine: "슬라이스 엔진(engine 폴더)이 없습니다. 검은 서버 창을 닫고 start.bat을 다시 실행하면 자동으로 받아옵니다 (인터넷 필요, 약 200MB, 처음 한 번).",
  engine_blocked: "Windows 보안 프로그램이 슬라이스 엔진 실행을 막았습니다. 검은 서버 창을 닫고 start.bat을 다시 실행해 보세요. 계속되면 백신에서 이 폴더를 예외로 추가해 주세요.",
};
// 웹 미리보기 버전: 서버 없이 브라우저 안의 간단한 엔진(slicer-worker.js)으로 미리보기만 만든다.
const workers = {};
let webReq = 0;
function webSlice(slot, stl, opts) {
  return new Promise((resolve) => {
    let w = workers[slot];
    if (w && w.pending.size) {          // 이전 계산이 아직 진행 중이면 멈추고 새로 시작
      w.terminate();
      for (const p of w.pending.values()) p({ ok: false, stale: true, error: "취소됨" });
      w = null;
    }
    if (!w) {
      w = workers[slot] = new Worker("./slicer-worker.js");
      w.pending = new Map();
      w.onmessage = (e) => {
        const d = e.data, p = w.pending.get(d.id);
        if (!p || d.progress != null) return;
        w.pending.delete(d.id); p(d);
      };
      w.onerror = (e) => {
        e.preventDefault();
        const msg = "미리보기 엔진을 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요." + (e.message ? " (" + e.message + ")" : "");
        for (const p of w.pending.values()) p({ ok: false, error: msg });
        w.pending.clear(); workers[slot] = null;
      };
    }
    const id = ++webReq;
    w.pending.set(id, resolve);
    w.postMessage({ id, stl, opts });
  });
}

function loadModel(file) {
  const ext = file.name.split(".").pop().toLowerCase();
  if (!["3dm", "stl", "obj", "3mf"].includes(ext)) { status("지원하지 않는 파일입니다 (.3dm .stl .obj .3mf)", true); return; }
  status("모델 불러오는 중…");
  resetSlices();
  file.arrayBuffer().then((buffer) => {
    const done = (object, autoScale = 1) => {
      const group = new THREE.Group();
      object.traverse((o) => { if (o.isMesh) o.material = material; });
      object.traverse((o) => { if ((o.isLine || o.isPoints) && o.parent) o.visible = false; }); // 곡선·점은 출력 불가
      group.add(object);
      // pivot = 사용자가 옮기고·돌리고·크기 바꾸는 바깥 그룹. group = 단위 맞춤 + 바닥 중심 정렬
      const pivot = new THREE.Group();
      pivot.add(group);
      pivot.position.set(BED / 2, BED / 2, 0);
      if (current) { tc.detach(); slots.A.scene.remove(current.pivot); }
      current = { name: file.name.replace(/\.[^.]+$/, ""), ext, buffer, object: group, pivot, autoScale, version: 0 };
      slots.A.scene.add(pivot);
      pivot.visible = mode === "model";
      $("drop").classList.add("hidden");
      stlCache = null;
      applyScale();
      controls.target.set(BED / 2, BED / 2, 20);
      $("scalePct").value = 100;
      $("toolbar").hidden = mode !== "model";
      clearUndo();                       // 새 모델은 기록을 새로 시작
      status("");
      scheduleSlice("A", 0);
      if (slots.B.opts) scheduleSlice("B", 0);
      refreshUI();
    };
    const fail = (e) => { console.error(e); status("파일을 읽지 못했습니다: " + (e.message || e), true); };
    try {
      if (ext === "stl") {
        const geo = new STLLoader().parse(buffer);
        geo.deleteAttribute("normal");  // 파일의 법선이 비어 있는 STL도 있어서 직접 계산
        geo.computeVertexNormals();
        done(new THREE.Mesh(geo, material));
      }
      else if (ext === "obj") done(new OBJLoader().parse(new TextDecoder().decode(buffer)));
      else if (ext === "3mf") done(new ThreeMFLoader().parse(buffer));
      else if (ext === "3dm") {
        const loader = new Rhino3dmLoader().setLibraryPath("../app/vendor/rhino3dm/");
        loader.parse(buffer.slice(0), (obj) => {
          let meshes = 0; obj.traverse((o) => { if (o.isMesh) meshes++; });
          if (!meshes) { fail(new Error("출력할 수 있는 형상(메시)이 없습니다. Rhino에서 음영 모드로 본 뒤 저장하거나, Mesh 명령으로 메시로 바꿔 저장해 주세요.")); return; }
          done(obj, rhinoUnitScale(obj));
        }, fail);
      }
    } catch (e) { fail(e); }
  });
}

function scaleFactor() {
  if (!current) return 1;
  return unit === "auto" ? current.autoScale : Number(unit);
}

// 메시들의 실제(월드) 범위
function worldBox() {
  const box = new THREE.Box3();
  current.pivot.updateMatrixWorld(true);
  current.object.traverse((o) => { if (o.isMesh && o.visible) box.union(new THREE.Box3().setFromObject(o, true)); });
  return box;
}

// 단위 적용: 모델을 pivot 기준 가운데·바닥(z=0)에 정렬
function applyScale() {
  if (!current) return;
  const g = current.object, s = scaleFactor();
  const pv = current.pivot;
  const keep = { p: pv.position.clone(), q: pv.quaternion.clone(), s: pv.scale.clone() };
  pv.position.set(0, 0, 0); pv.quaternion.identity(); pv.scale.set(1, 1, 1);
  g.scale.setScalar(s); g.position.set(0, 0, 0);
  const box = worldBox(), c = box.getCenter(new THREE.Vector3());
  g.position.set(-c.x, -c.y, -box.min.z);
  pv.position.copy(keep.p); pv.quaternion.copy(keep.q); pv.scale.copy(keep.s);
  dropToBed();
  updateModelInfo();
}

// 회전·크기 변경 후 바닥에 딱 붙임
function dropToBed() {
  const box = worldBox();
  if (!box.isEmpty()) current.pivot.position.z -= box.min.z;
  current.pivot.updateMatrixWorld(true);
}

function updateModelInfo() {
  const box = worldBox();
  const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const f = (v) => (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1));
  let warn = "";
  if (size.x > BED || size.y > BED || size.z > BED) warn = `<div class="warn">A1 출력 크기(256mm)보다 큽니다. 크기나 단위를 확인하세요.</div>`;
  else if (box.min.x < 0 || box.min.y < 0 || box.max.x > BED || box.max.y > BED) warn = `<div class="warn">베드 밖으로 나갔습니다. 안쪽으로 옮겨주세요.</div>`;
  else if (Math.max(size.x, size.y, size.z) < 2) warn = `<div class="warn">너무 작습니다(2mm 미만). 단위를 확인하세요.</div>`;
  const info = $("modelInfo");
  info.hidden = false;
  info.innerHTML = `<b></b><br>크기 ${f(size.x)} × ${f(size.y)} × ${f(size.z)} mm<br><span class="pos">위치 X ${f(c.x)} · Y ${f(c.y)} mm</span>${warn}`;
  info.querySelector("b").textContent = current.name;
  refreshSizeFields(size);
  updatePctField();
}

// ================= 정밀 크기 (가로·세로·높이를 cm/mm로) =================
let sizeUnit = 10; // 1칸 = 몇 mm (cm=10, mm=1)
let sizeLock = false; // false = 한 축만 (기본), true = 비율 유지
document.querySelectorAll("#sizeMode button").forEach((b) => b.addEventListener("click", () => {
  sizeLock = b.dataset.lock === "1";
  document.querySelectorAll("#sizeMode button").forEach((x) => x.classList.toggle("on", x === b));
}));
const SIZE_FIELDS = [["x", "sizeX"], ["y", "sizeY"], ["z", "sizeZ"]];

function refreshSizeFields(size = worldBox().getSize(new THREE.Vector3())) {
  for (const [ax, id] of SIZE_FIELDS) {
    const el = $(id);
    if (document.activeElement === el) continue;      // 입력 중인 칸은 건드리지 않음
    el.value = +(size[ax] / sizeUnit).toFixed(sizeUnit === 10 ? 2 : 1);
  }
}

// % 칸: 가로·세로·높이 배율이 같으면 %, 다르면 "개별"
function updatePctField() {
  if (!current) return;
  const s = current.pivot.scale, el = $("scalePct");
  const uniform = Math.abs(s.x - s.y) < 1e-6 && Math.abs(s.y - s.z) < 1e-6;
  el.value = uniform ? Math.round(s.x * 100) : "";
  el.placeholder = uniform ? "" : "개별";
}

// 회전된 모델에서 화면 기준 축(world axis)에 가장 가까운 모델 자체 축 찾기
function localAxisFor(axis) {
  const e = new THREE.Matrix4().makeRotationFromQuaternion(current.pivot.quaternion).elements;
  const row = { x: 0, y: 1, z: 2 }[axis];
  let best = 0, bv = -1;
  for (let j = 0; j < 3; j++) { const v = Math.abs(e[j * 4 + row]); if (v > bv) { bv = v; best = j; } }
  return best;
}

function setWorldSize(axis, targetMM) {
  if (!current || !(targetMM > 0)) { refreshSizeFields(); return; }
  const s0 = worldBox().getSize(new THREE.Vector3());
  if (s0[axis] < 1e-6 || Math.abs(s0[axis] - targetMM) < 1e-4) { refreshSizeFields(); return; }
  pushUndo();
  resizeAxis(axis, targetMM, sizeLock);
  modelChanged();
  frameBox(worldBox());   // 크기가 바뀌었으니 화면도 맞춤
}

// 한 축의 실제 길이를 targetMM으로 (lock = 나머지 축도 같은 비율로). 기록·재계산은 부르는 쪽에서.
function resizeAxis(axis, targetMM, lock) {
  const pv = current.pivot;
  const s0 = worldBox().getSize(new THREE.Vector3());
  keepCenter(() => {
    if (lock) {
      pv.scale.multiplyScalar(targetMM / s0[axis]);              // 비율 유지: 전체를 같은 비율로
    } else {
      const j = localAxisFor(axis);                               // 그 방향만
      for (let it = 0; it < 4; it++) {                            // 비스듬히 돌린 모델도 맞도록 몇 번 보정
        pv.updateMatrixWorld(true);
        const f = targetMM / worldBox().getSize(new THREE.Vector3())[axis];
        if (Math.abs(f - 1) < 1e-5) break;
        pv.scale.setComponent(j, pv.scale.getComponent(j) * f);
      }
    }
  });
}
$("fitBtn").addEventListener("click", () => { if (current) frameBox(worldBox()); });

for (const [ax, id] of SIZE_FIELDS) {
  $(id).addEventListener("change", (e) => setWorldSize(ax, Number(e.target.value) * sizeUnit));
  $(id).addEventListener("keydown", (e) => { if (e.key === "Enter") e.target.blur(); });
}
document.querySelectorAll(".sp-unit button").forEach((b) => b.addEventListener("click", () => {
  sizeUnit = Number(b.dataset.u);
  document.querySelectorAll(".sp-unit button").forEach((x) => x.classList.toggle("on", x === b));
  document.querySelectorAll(".size-panel .u").forEach((u) => (u.textContent = sizeUnit === 10 ? "cm" : "mm"));
  for (const [, id] of SIZE_FIELDS) $(id).step = sizeUnit === 10 ? "0.1" : "1";
  refreshSizeFields();
}));
function toggleSizePanel(open = $("sizePanel").hidden) {
  $("sizePanel").hidden = !open;
  $("sizeBtn").classList.toggle("on", open);
  if (open && current) refreshSizeFields();
}
$("sizeBtn").addEventListener("click", () => toggleSizePanel());
$("sizeClose").addEventListener("click", () => toggleSizePanel(false));

// ================= 모델 선택 · 이동 · 회전 · 크기 =================
const tc = new TransformControls(camera, renderer.domElement);
tc.setSize(0.9);
tc.setMode("translate");
tc.showZ = false;                       // 이동은 바닥 위에서만 (높이는 자동)
tc.rotationSnap = THREE.MathUtils.degToRad(15);
slots.A.scene.add(tc.getHelper());
let dragStart = null;
tc.addEventListener("dragging-changed", (e) => {
  controls.enabled = !e.value;          // 모델을 잡고 있을 때는 화면 회전 멈춤
  if (e.value) { dragStart = snapshot(); return; }
  if (dragStart && transformDiffers(dragStart, snapshot())) pushUndo(dragStart); // 실제로 움직였을 때만 기록
  dragStart = null;
  modelChanged();
});
tc.addEventListener("objectChange", () => { if (current) updateModelInfo(); });

function setTool(t) {
  tc.setMode(t);
  tc.showX = tc.showY = true;
  tc.showZ = t === "rotate";
  document.querySelectorAll("#toolbar [data-tool]").forEach((b) => b.classList.toggle("on", b.dataset.tool === t));
}

function select(on) {
  if (!current) return;
  if (on) tc.attach(current.pivot); else tc.detach();
  material.emissive.setHex(on ? 0x0b3d22 : 0x000000);
  $("toolbar").classList.toggle("selected", on);
}

// 모델이 바뀜 → 바닥에 붙이고, 정보 갱신, 미리보기 다시 계산
function modelChanged() {
  if (!current) return;
  dropToBed();
  updateModelInfo();
  current.version++;
  stlCache = null;
  scheduleSlice("A");
  if (slots.B.opts) scheduleSlice("B");
}

// 클릭으로 선택 (드래그로 화면 돌린 것과 구분)
const ray = new THREE.Raycaster(), pointer = new THREE.Vector2();
let downAt = null;
renderer.domElement.addEventListener("pointerdown", (e) => { downAt = { x: e.clientX, y: e.clientY, onGizmo: tc.axis !== null }; });
renderer.domElement.addEventListener("pointerup", (e) => {
  if (!downAt || mode !== "model" || !current) return;
  const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
  if (moved > 4 || downAt.onGizmo) return;
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(pointer, camera);
  const hit = ray.intersectObject(current.object, true).some((h) => h.object.isMesh && h.object.visible);
  select(hit);
});

document.querySelectorAll("#toolbar [data-tool]").forEach((b) => b.addEventListener("click", () => { setTool(b.dataset.tool); select(true); }));
// 회전·크기를 바꿔도 모델이 베드 위 같은 자리(가로·세로 중심)에 있도록
function keepCenter(change) {
  const c0 = worldBox().getCenter(new THREE.Vector3());
  change();
  current.pivot.updateMatrixWorld(true);
  const c1 = worldBox().getCenter(new THREE.Vector3());
  current.pivot.position.x += c0.x - c1.x;
  current.pivot.position.y += c0.y - c1.y;
}
document.querySelectorAll("#toolbar [data-rot]").forEach((b) => b.addEventListener("click", () => {
  if (!current) return;
  const axis = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) }[b.dataset.rot];
  pushUndo();
  keepCenter(() => current.pivot.rotateOnWorldAxis(axis, Math.PI / 2));
  modelChanged();
}));
$("scalePct").addEventListener("change", (e) => {
  if (!current) return;
  const v = Math.max(1, Math.min(1000, Number(e.target.value) || 100));
  e.target.value = v;
  if (Math.abs(current.pivot.scale.x - v / 100) < 1e-9) return;
  pushUndo();
  keepCenter(() => current.pivot.scale.setScalar(v / 100));
  modelChanged();
  frameBox(worldBox());
});
$("centerBtn").addEventListener("click", () => {
  if (!current) return;
  const c = worldBox().getCenter(new THREE.Vector3());
  pushUndo();
  current.pivot.position.x += BED / 2 - c.x;
  current.pivot.position.y += BED / 2 - c.y;
  modelChanged();
});
$("resetBtn").addEventListener("click", () => {
  if (!current) return;
  pushUndo();
  current.pivot.rotation.set(0, 0, 0);
  current.pivot.scale.set(1, 1, 1);
  $("scalePct").value = 100;
  current.pivot.position.set(BED / 2, BED / 2, 0);
  modelChanged();
});
window.addEventListener("keydown", (e) => {
  if (mode !== "model" || !current || e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
  const k = e.key.toLowerCase();
  if (k === "g") { setTool("translate"); select(true); }
  else if (k === "r") { setTool("rotate"); select(true); }
  else if (k === "escape") select(false);
});

// 엔진에 보낼 모양(메시) — .3mf 프로젝트 파일은 버전 문제로 원본 대신 STL로 변환. A·B 공용 캐시.
let stlCache = null;
// 모델을 베드 위에 놓인 위치·방향·크기 그대로 내보냄 (서버는 자동 배치를 하지 않음)
function exportForSlicing() {
  const s = scaleFactor();
  if (stlCache && stlCache.model === current && stlCache.scale === s && stlCache.version === current.version) return stlCache.data;
  const meshes = new THREE.Group();
  current.pivot.updateMatrixWorld(true);
  current.object.traverse((o) => {
    if (o.isMesh && o.visible) meshes.add(new THREE.Mesh(o.geometry.clone().applyMatrix4(o.matrixWorld)));
  });
  const data = { ext: "stl", body: new STLExporter().parse(meshes, { binary: true }).buffer };
  stlCache = { model: current, scale: s, version: current.version, data };
  return data;
}

// ================= 자동 슬라이싱 (슬롯별) =================
function resetSlices() {
  for (const s of Object.values(slots)) {
    clearTimeout(s.timer); s.seq++; s.result = null; s.error = null; s.busy = false;
    s.preview.clear();
  }
  stopPlayback();
  viewZ = Infinity;
  framedModel = null;
  setMode("model");
}

function scheduleSlice(id, delay = 400) {
  if (!current) return;
  const s = slots[id];
  clearTimeout(s.timer);
  const seq = ++s.seq;   // 진행 중이던 이전 계산은 무시됨
  s.result = null; s.error = null; s.busy = true;
  s.timer = setTimeout(() => runSlice(id, seq), delay);
  refreshUI();
}

async function runSlice(id, seq) {
  const s = slots[id], model = current;
  try {
    const wb = worldBox();
    if (wb.min.x < 0 || wb.min.y < 0 || wb.max.x > BED || wb.max.y > BED || wb.max.z - wb.min.z > BED)
      throw new Error("모델이 베드(256×256mm) 밖으로 나가 있어요. [모델] 탭에서 안쪽으로 옮기거나 [가운데로]를 눌러주세요.");
    const { ext, body } = exportForSlicing();
    const o = s.opts;
    // 웹 엔진에 반영되는 상세 설정: 서포트·브림·래프트(effOpts) + 레이어 높이·벽 개수·채움 밀도
    const e = effOpts(o), a = o.adv || {};
    const j = await webSlice(id, body, {
      quality: e.quality, strength: e.strength, support: e.support,
      filament: e.filament, plate: e.plate, adhesion: e.adhesion, raft: e.raft || "0",
      layerHeight: a.layer_height, walls: a.wall_loops, density: a.sparse_infill_density,
    });
    if (seq !== s.seq) return;
    if (!j.ok) throw new Error(j.error);
    const gcode = j.gcode;
    delete j.gcode;
    if (playing) stopPlayback();
    s.preview.load(gcode);
    s.result = j;
    s.busy = false;
    onSliceLoaded(id, model);
  } catch (e) {
    if (seq !== s.seq) return;
    s.busy = false; s.error = e.message;
    refreshUI();
  }
}

function onSliceLoaded(id, model) {
  const s = slots[id];
  s.preview.setShellOpacity(1 - $("shellOpacity").value / 100);
  s.preview.setHighlight($("highlight").checked);
  for (const [fi, hidden] of legendHidden) s.preview.setFeatureVisible(fi, !hidden);
  buildLegend();
  if (framedModel !== model) {       // 이 모델의 첫 결과: 카메라 맞추고 미리보기로 전환
    framedModel = model;
    frameBox(s.preview.printBounds());
    if (mode === "model") setMode(id === "A" ? "preview" : mode);
  }
  applyView();
  refreshUI();
}

// ================= 높이(레이어) 보기 — A·B 같은 높이로 동기화 =================
const activeSlots = () => (mode === "compare" ? [slots.A, slots.B] : [slots.A]).filter((s) => s.preview.data);
const maxZ = () => Math.max(0, ...activeSlots().map((s) => s.preview.topZ()));

function applyView() {
  for (const s of activeSlots()) {
    const p = s.preview, N = p.data.layers.length - 2;
    p.showLayer(viewZ === Infinity ? N : p.layerAtZ(viewZ));
  }
  updateSlider();
}

function updateSlider() {
  const sl = $("layer"), act = activeSlots();
  if (!act.length) { $("layerText").textContent = ""; return; }
  if (mode === "compare") {
    const mz = maxZ(), z = viewZ === Infinity ? mz : Math.min(viewZ, mz);
    sl.max = 1000; sl.value = mz ? Math.round((z / mz) * 1000) : 1000;
    const part = (s) => {
      if (!s.preview.data) return `${s.id} 계산 중`;
      const N = s.preview.data.layers.length - 2;
      const L = viewZ === Infinity ? N : s.preview.layerAtZ(viewZ);
      return `${s.id} ${L}/${N}층`;
    };
    $("layerText").textContent = `높이 ${z.toFixed(2)} mm · ${part(slots.A)} · ${part(slots.B)}`;
  } else {
    const p = slots.A.preview, layers = p.data.layers, N = layers.length - 2;
    const L = viewZ === Infinity ? N : p.layerAtZ(viewZ);
    sl.max = N; sl.value = L;
    $("layerText").textContent = L === 0 ? "준비 동작 (예열·노즐 청소)" : `레이어 ${L} / ${N} · 높이 ${layers[L].z.toFixed(2)} mm`;
  }
}

$("layer").addEventListener("input", (e) => {
  stopPlayback();
  const v = Number(e.target.value);
  if (mode === "compare") viewZ = v >= 1000 ? Infinity : (v / 1000) * maxZ();
  else {
    const layers = slots.A.preview.data.layers, N = layers.length - 2;
    viewZ = v >= N ? Infinity : layers[v].z;
  }
  applyView();
});

// ← → : 한 층씩 (비교 모드에서는 둘 중 얇은 층 기준)
function stepLayer(dir) {
  const act = activeSlots(); if (!act.length) return;
  stopPlayback();
  if (mode === "compare") {
    const zs = [...new Set(act.flatMap((s) => s.preview.data.layers.slice(1, -1).map((l) => +l.z.toFixed(3))))].sort((a, b) => a - b);
    const cur = viewZ === Infinity ? zs[zs.length - 1] : viewZ;
    const next = dir > 0 ? zs.find((z) => z > cur + 1e-6) : [...zs].reverse().find((z) => z < cur - 1e-6);
    viewZ = next === undefined ? (dir > 0 ? Infinity : 0) : next;
    if (dir > 0 && next === zs[zs.length - 1]) viewZ = Infinity;
  } else {
    const p = slots.A.preview, layers = p.data.layers, N = layers.length - 2;
    const L = Math.max(0, Math.min(N, (viewZ === Infinity ? N : p.layerAtZ(viewZ)) + dir));
    viewZ = L >= N ? Infinity : layers[L].z;
  }
  applyView();
}

window.addEventListener("keydown", (e) => {
  if (mode === "model" || !activeSlots().length) return;
  if (e.target.tagName === "SELECT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "INPUT" && e.target.type !== "range") return;
  if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); stepLayer(e.key === "ArrowRight" ? 1 : -1); }
  else if (e.key === " ") { e.preventDefault(); $("play").click(); }
});

// ================= 재생 =================
function stopPlayback() { playing = false; $("play").textContent = "▶"; }
$("play").addEventListener("click", () => {
  if (!activeSlots().length) return;
  if (playing) { stopPlayback(); return; }
  if (mode === "compare") {
    if (viewZ === Infinity || viewZ >= maxZ()) viewZ = 0;
  } else {
    const p = slots.A.preview, layers = p.data.layers;
    if (viewZ === Infinity || p.progress >= p.data.total) p.setProgress(0);
    else p.setProgress(layers[p.layerAtZ(viewZ)].start);
  }
  playing = true; $("play").textContent = "❚❚";
});

function stepPlayback(dt) {
  const secondsPerLayer = Number($("speed").value);
  if (mode === "compare") {
    // 높이를 일정 속도로 올림 (0.2mm 한 층을 secondsPerLayer초에)
    viewZ = (viewZ === Infinity ? 0 : viewZ) + (0.2 / secondsPerLayer) * dt;
    if (viewZ >= maxZ()) { viewZ = Infinity; stopPlayback(); }
    applyView();
    return;
  }
  // 단일 미리보기: 노즐이 한 층 안에서 움직이는 순서까지 재생
  const p = slots.A.preview, d = p.data; if (!d) return;
  const L = p.layerOf(p.progress + 1);
  const segsInLayer = Math.max(1, d.layers[L + 1].start - d.layers[L].start);
  p.setProgress(p.progress + Math.max(1, (segsInLayer / secondsPerLayer) * dt));
  const nowL = p.layerOf(p.progress);
  viewZ = d.layers[nowL].z;
  const N = d.layers.length - 2;
  $("layer").max = N; $("layer").value = nowL;
  $("layerText").textContent = nowL === 0 ? "준비 동작 (예열·노즐 청소)" : `레이어 ${nowL} / ${N} · 높이 ${d.layers[nowL].z.toFixed(2)} mm`;
  if (p.progress >= d.total) { viewZ = Infinity; stopPlayback(); }
}

// ================= 경로 종류 / 보기 옵션 (A·B 공통) =================
const legendHidden = new Map(FEATURES.map((f, i) => [i, !!f.hidden]));
function buildLegend() {
  const counts = FEATURES.map((_, i) => Object.values(slots).reduce((n, s) => n + (s.preview.data ? s.preview.featureCounts()[i] : 0), 0));
  const rows = $("legendRows");
  rows.innerHTML = "";
  FEATURES.forEach((f, i) => {
    if (!counts[i]) return;
    const row = document.createElement("label");
    row.className = "row";
    const cb = document.createElement("input");
    cb.type = "checkbox"; cb.checked = !legendHidden.get(i);
    cb.addEventListener("change", () => {
      legendHidden.set(i, !cb.checked);
      Object.values(slots).forEach((s) => s.preview.data && s.preview.setFeatureVisible(i, cb.checked));
    });
    const sw = document.createElement("span");
    sw.className = "sw"; sw.style.background = "#" + f.color.toString(16).padStart(6, "0");
    const name = document.createElement("span"); name.textContent = f.label + (f.shell ? " ·겉면" : "");
    row.append(cb, sw, name);
    rows.appendChild(row);
  });
}
$("shellOpacity").addEventListener("input", (e) => Object.values(slots).forEach((s) => s.preview.setShellOpacity(1 - e.target.value / 100)));
$("highlight").addEventListener("change", (e) => Object.values(slots).forEach((s) => s.preview.data && s.preview.setHighlight(e.target.checked)));

function frameBox(box) {
  if (box.isEmpty()) return;
  const c = box.getCenter(new THREE.Vector3());
  const r = Math.max(10, box.getSize(new THREE.Vector3()).length() / 2);
  // 세로·가로 시야 중 좁은 쪽 기준 (비교 모드는 화면이 반이라 가로가 좁음)
  const vHalf = (camera.fov * Math.PI) / 360;
  const hHalf = Math.atan(Math.tan(vHalf) * camera.aspect);
  const dist = (r / Math.sin(Math.min(vHalf, hHalf))) * (mode === "compare" ? 1.45 : 1.5); // 비교 모드는 카드 자리만큼 여유
  camera.position.copy(c).add(new THREE.Vector3(0.55, -1, 0.75).normalize().multiplyScalar(dist));
  if (mode === "compare") { c.z += r * 0.45; camera.position.z += r * 0.45; } // 시점을 올려 모델을 화면 아래쪽으로 → 위쪽 카드와 덜 겹침
  controls.target.copy(c);
  controls.target.copy(c);
  controls.update();
}

// ================= 탭 (모델 / 미리보기 / 비교) =================
function setMode(m) {
  if (m === "compare" && !slots.B.opts) {
    // B 처음 열 때: A를 복사하고 품질만 바꿔서 바로 차이가 보이게
    slots.B.opts = { ...slots.A.opts, quality: slots.A.opts.quality === "fine" ? "fast" : "fine" };
    scheduleSlice("B", 0);
  }
  if (m === "compare" && current && !slots.B.result && !slots.B.busy) scheduleSlice("B", 0);
  const reframe = (m === "compare") !== (mode === "compare") && slots.A.preview.data;
  mode = m;
  if (m !== "compare") editSlot = "A";
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.mode === m));
  document.body.classList.toggle("previewing", m !== "model");
  document.body.classList.toggle("comparing", m === "compare");
  $("legend").hidden = m === "model";
  $("player").hidden = m === "model";
  $("divider").hidden = m !== "compare";
  $("slotPick").hidden = m !== "compare";
  $("panel").hidden = m === "compare";    // 비교 화면은 A·B 각자의 작은 창으로 조작 (오른쪽 큰 패널 숨김)
  if (m === "compare") $("legend").open = false;
  slots.A.preview.group.visible = m !== "model";
  if (current) current.pivot.visible = m === "model";
  $("toolbar").hidden = m !== "model" || !current;
  if (m !== "model") select(false);
  if (m === "model") stopPlayback();
  updateCamera();
  if (reframe) frameBox(slots.A.preview.printBounds());
  reflectOpts();
  if (activeSlots().length) applyView();
  refreshUI();
}
document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => {
  const m = b.dataset.mode;
  if (m !== "model" && !current) { status("먼저 모델 파일을 열어주세요."); return; }
  setMode(m);
}));

// ================= 패널 / 버튼 / 카드 갱신 =================
function refreshUI() {
  const A = slots.A, B = slots.B, cmp = mode === "compare";
  $("busyA").hidden = !A.busy || cmp;   // 비교 모드에서는 카드에 "계산 중" 표시
  $("busyB").hidden = true;
  $("tabPreview").classList.toggle("waiting", !A.preview.data);
  $("tabCompare").classList.toggle("waiting", !current);

  const s = cmp ? slots[editSlot] : A;
  const r = s.result;
  $("result").hidden = !r;
  $("result").classList.toggle("stale", s.busy);
  if (r) {
    $("rTime").textContent = r.time || "-";
    $("rGrams").textContent = r.grams != null ? `${r.grams} g` : "-";
    $("rLayers").textContent = r.layers ? `${r.layers}층 (${r.layerHeight}mm)` : "-";
    const rk = riskNow(s.opts), el = $("rRisk");
    if (rk) {
      const lv = riskLevel(rk.total);
      el.innerHTML = `<span class="lv ${lv.cls}">약 ${pct(rk.total)} · ${lv.name}</span>`;
      el.title = rk.factors.length ? "위험 요인 (추정)\n" + rk.factors.map((f) => `· ${f.label} ${pct(f.r)}${f.tip ? " → " + f.tip : ""}`).join("\n") : "눈에 띄는 위험 요인이 없어요";
    } else el.textContent = "-";
  }
  updateSupportAsk(s);
  const btn = $("slice"), tag = cmp ? `${s.id} ` : "";
  btn.disabled = true;   // 웹 미리보기 버전: 출력 파일 저장 없음
  btn.dataset.done = r ? "1" : "";
  btn.textContent = r ? `${tag}미리보기 완료 ✓ (웹 버전은 보기 전용)`
    : !current ? "모델을 열어주세요"
    : s.busy ? `${tag}미리보기 계산 중…`
    : s.error ? `${tag}계산 실패 — 설정을 바꿔 다시 시도` : "모델을 열어주세요";
  btn.classList.toggle("slot-b-btn", cmp && s.id === "B");
  if (s.error) status(`${tag}미리보기 계산 실패: ${s.error}`, true);
  else if ($("status").classList.contains("err")) status("");

  $("colA").hidden = $("colB").hidden = !cmp;
  $("ctrlA").hidden = $("ctrlB").hidden = !cmp;   // 옮겨서 따로 떠 있을 때도 같이 숨김
  $("recBar").hidden = !cmp;
  updateRec();
  if (cmp) placeFloatingCtrls();
  for (const x of [A, B]) {               // 작은 창의 저장 버튼 · 제목줄의 실패 위험
    const rk = x.result && x.opts ? riskNow(x.opts) : null, mr = $("ctrl" + x.id).querySelector(".mc-risk");
    mr.className = "mc-risk" + (rk ? " lv " + riskLevel(rk.total).cls : "");
    mr.textContent = rk ? `위험 ${pct(rk.total)}` : x.busy ? "계산 중" : "";
    const b = $("ctrl" + x.id).querySelector(".mc-save");
    b.disabled = true;   // 웹 미리보기 버전: 저장 없음
    b.textContent = x.result ? `${x.id} 미리보기 완료 ✓` : x.busy ? `${x.id} 계산 중…` : x.error ? `${x.id} 계산 실패` : `${x.id} 미리보기`;
    b.title = x.error || "";
  }
  if (cmp) renderCards();
  if (activeSlots().length) updateSlider();
}

// ---- 실패 위험이 높으면 "서포트를 자동으로 만들까요?" ----
const ASK_AT = 0.25;        // 이 이상이면 물어봄 (결과 칸의 "높음" 기준과 같음)
const ASK_GAIN = 0.08;      // 서포트로 최소 이만큼은 줄어야 물어봄
const SUP_NAME = { plate: "바닥에서만", auto: "필요한 곳 전부" };
function supportSuggestion(s) {
  if (!current || !s.result || s.busy || !s.opts) return null;
  const cur = riskNow(s.opts);
  if (!cur || cur.total < ASK_AT) return null;
  const eff = effOpts(s.opts);
  if (eff.support === "auto") return null;                       // 이미 전부 켜져 있음
  let best = null;
  for (const v of ["plate", "auto"]) {
    if (v === eff.support) continue;
    const r = riskOf(shapeCache.shape, { ...eff, support: v });
    if (!best || r.total < best.risk.total - 0.005) best = { v, risk: r };   // 같으면 간단한 '바닥에서만'
  }
  if (!best || cur.total - best.risk.total < ASK_GAIN) return null;
  return { cur, best };
}
function updateSupportAsk(s) {
  const box = $("supportAsk");
  const sug = supportSuggestion(s);
  const dismissed = current && current.askNo && current.askNo[s.id] === current.version;
  box.hidden = !sug || dismissed;
  if (box.hidden) return;
  const top = sug.cur.factors[0];
  $("supportAskText").innerHTML = `${ic("warn", "warn-ic")} ${mode === "compare" ? s.id + " " : ""}실패 위험이 <b>${pct(sug.cur.total)}</b>로 높아요` +
    (top ? `<div class="why">가장 큰 원인: ${esc(top.label)}</div>` : "") +
    `서포트를 자동으로 만들까요? <span class="why">(${SUP_NAME[sug.best.v]} → 약 ${pct(sug.best.risk.total)})</span>`;
  box.dataset.slot = s.id; box.dataset.v = sug.best.v;
}
$("supportYes").addEventListener("click", () => {
  const s = slots[$("supportAsk").dataset.slot], v = $("supportAsk").dataset.v;
  if (!s || !s.opts || !current) return;
  const before = riskNow(s.opts);
  pushUndo();
  const adv = { ...(s.opts.adv || {}) };
  delete adv.enable_support; delete adv.support_on_build_plate_only;   // 상세 설정이 서포트를 끄고 있었다면 풀어줌
  s.opts = { ...s.opts, support: v, adv };
  clearPresetMark();
  $("supportAsk").hidden = true;
  reflectOpts();
  scheduleSlice(s.id, 0);
  status(`서포트(${SUP_NAME[v]})를 켰어요 · 실패 위험 ${pct(before.total)} → 약 ${pct(riskNow(s.opts).total)} · 마음에 안 들면 Ctrl+Z`);
});
$("supportNo").addEventListener("click", () => {
  const id = $("supportAsk").dataset.slot;
  if (current) { current.askNo = current.askNo || {}; current.askNo[id] = current.version; }   // 모델을 옮기거나 돌리기 전까지 다시 안 물어봄
  $("supportAsk").hidden = true;
});

$("slice").addEventListener("click", () => saveSlot(mode === "compare" ? slots[editSlot] : slots.A));
function saveSlot(s) {
  if (!s || !s.result) return;
  const a = document.createElement("a");
  a.href = s.result.download; a.download = s.result.fileName;
  document.body.appendChild(a); a.click(); a.remove();
}

// ---- 선수 카드 ----
const LABEL = {
  quality: { fast: "빠르게", normal: "보통", fine: "정밀" },
  strength: { low: "가볍게", mid: "보통 강도", high: "튼튼" },
  support: { none: "서포트 없음", plate: "바닥 서포트", auto: "서포트" },
  filament: { PLA: "PLA", PLA_Matte: "PLA 매트", PETG: "PETG" },
};
const QUA = { fast: 62, normal: 78, fine: 93 };
const STR = { low: 58, mid: 74, high: 90 };
function seconds(t) {
  if (!t) return null;
  let s = 0; const m = { d: 86400, h: 3600, m: 60, s: 1 };
  t.replace(/(\d+)\s*([dhms])/g, (_, n, u) => { s += Number(n) * m[u]; });
  return s || null;
}
function cardStats(s, other) {
  const o = s.opts, r = s.result, ro = other.result;
  const st = { QUA: QUA[o.quality], STR: Math.min(99, STR[o.strength] + (o.filament === "PETG" ? 4 : 0)) };
  const t = r && seconds(r.time), to = ro && seconds(ro.time);
  const g = r && r.grams, go = ro && ro.grams;
  st.SPD = t ? Math.max(30, Math.round(99 * Math.min(t, to || t) / t)) : null;
  st.ECO = g ? Math.max(30, Math.round(99 * Math.min(g, go || g) / g)) : null;
  const vals = Object.values(st).filter((v) => v != null);
  st.OVR = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
  return { st, t, g, layers: r && r.layers };
}
// ---- 추천: [속도] [안전] [품질] 중 하나를 고르면 더 나은 쪽 카드에 빛 ----
let recPick = null;   // speed | safe | quality | null
const REC_NAME = { speed: "속도", safe: "안전", quality: "품질" };
document.querySelectorAll("#recBar button").forEach((b) => b.addEventListener("click", () => {
  recPick = recPick === b.dataset.r ? null : b.dataset.r;   // 다시 누르면 끔
  updateRec();
}));
const fmtSec = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}시간 ${Math.round((s % 3600) / 60)}분` : s >= 60 ? `${Math.floor(s / 60)}분 ${s % 60}초` : `${s}초`);
// 품질 점수 (작을수록 좋음): 실제 레이어 높이 → 다림질 → 바깥 벽 속도
function qualityKey(s) {
  const adv = s.opts.adv || {}, base = baseValues(s.opts) || {};
  const iron = (adv.ironing_type || base.ironing_type || "no ironing") !== "no ironing";
  const wallSpd = Number(adv.outer_wall_speed || base.outer_wall_speed || 200);
  return { lh: Number(s.result.layerHeight), iron, wallSpd };
}
function recommend(kind) {
  const A = slots.A, B = slots.B;
  if (!A.result || !B.result || A.busy || B.busy) return { wait: true };
  if (kind === "speed") {
    const a = seconds(A.result.time), b = seconds(B.result.time);
    if (!a || !b) return { wait: true };
    if (Math.abs(a - b) <= Math.max(a, b) * 0.02) return { tie: true, msg: `시간이 거의 같아요 (${fmtSec(a)} · ${fmtSec(b)})` };
    const w = a < b ? "A" : "B";
    return { win: w, msg: `${w}가 ${fmtSec(Math.abs(a - b))} 더 빨라요 (${fmtSec(Math.min(a, b))} vs ${fmtSec(Math.max(a, b))})` };
  }
  if (kind === "safe") {
    const a = riskNow(A.opts), b = riskNow(B.opts);
    if (!a || !b) return { wait: true };
    if (Math.abs(a.total - b.total) < 0.01) return { tie: true, msg: `실패 위험이 비슷해요 (A ${pct(a.total)} · B ${pct(b.total)})` };
    const w = a.total < b.total ? "A" : "B", top = (w === "A" ? b : a).factors[0];
    return { win: w, msg: `${w}의 실패 위험이 더 낮아요 (${pct(Math.min(a.total, b.total))} vs ${pct(Math.max(a.total, b.total))})${top ? ` · 다른 쪽은 ‘${top.label}’` : ""}` };
  }
  const a = qualityKey(A), b = qualityKey(B);
  if (Math.abs(a.lh - b.lh) > 1e-6) {
    const w = a.lh < b.lh ? "A" : "B";
    return { win: w, msg: `${w}의 층이 더 얇아 표면이 매끈해요 (${Math.min(a.lh, b.lh)}mm vs ${Math.max(a.lh, b.lh)}mm)` };
  }
  if (a.iron !== b.iron) { const w = a.iron ? "A" : "B"; return { win: w, msg: `층 높이는 같고 ${w}는 다림질을 해서 윗면이 매끈해요` }; }
  if (Math.abs(a.wallSpd - b.wallSpd) > 1) { const w = a.wallSpd < b.wallSpd ? "A" : "B"; return { win: w, msg: `층 높이는 같고 ${w}의 바깥 벽을 더 천천히 출력해 겉면이 깔끔해요` }; }
  return { tie: true, msg: `품질 설정이 거의 같아요 (층 ${a.lh}mm)` };
}
function updateRec() {
  document.querySelectorAll("#recBar button").forEach((b) => b.classList.toggle("on", b.dataset.r === recPick));
  const r = recPick && mode === "compare" ? recommend(recPick) : null;
  for (const id of ["A", "B"]) {
    const card = $("card" + id), lit = !!(r && (r.win === id || r.tie));   // 꼭 true/false (undefined면 toggle이 뒤집힘)
    card.classList.toggle("rec-glow", lit);
    card.classList.toggle("rec-soft", !!(lit && r.tie));
    if (lit && !r.tie) card.dataset.rec = `${REC_NAME[recPick]} 추천`; else delete card.dataset.rec;
  }
  const m = $("recMsg");
  m.hidden = !recPick;
  if (recPick) m.textContent = !r || r.wait ? "A·B 계산이 끝나면 추천해요…" : `${REC_NAME[recPick]} 기준 · ${r.msg}`;
}

// 카드 맨 아래 "실패 위험" 줄: 낮은 쪽이 이김(초록), 마우스를 올리면 원인
function riskLine(rk, ork, win) {
  if (!rk) return `<div class="risk-line"><span>실패 위험</span><b>-</b></div>`;
  const lv = riskLevel(rk.total);
  const a = Math.round(rk.total * 100), b = ork ? Math.round(ork.total * 100) : null;
  const tip = rk.factors.length ? "위험 요인 (추정)\n" + rk.factors.map((f) => `· ${f.label} ${pct(f.r)}${f.tip ? " → " + f.tip : ""}`).join("\n") : "눈에 띄는 위험 요인이 없어요";
  return `<div class="risk-line ${win(a, b, true)}" title="${esc(tip)}"><span>실패 위험</span>
    <span class="rl-bar"><i class="${lv.cls}" style="width:${Math.max(2, a)}%"></i></span><b class="lv ${lv.cls}">${a}% ${lv.name}</b></div>`;
}
function renderCards() {
  const a = cardStats(slots.A, slots.B), b = cardStats(slots.B, slots.A);
  const rkOf = (s) => (s.opts && s.result ? riskNow(s.opts) : null);   // 실패 위험 (추정)
  a.rk = rkOf(slots.A); b.rk = rkOf(slots.B);
  const win = (x, y, lowerBetter) => (x == null || y == null || x === y ? "" : (lowerBetter ? x < y : x > y) ? "win" : "lose");
  const fmtT = (s) => (s == null ? "-" : s >= 3600 ? `${Math.floor(s / 3600)}시간 ${Math.round((s % 3600) / 60)}분` : `${Math.floor(s / 60)}분 ${s % 60}초`);
  for (const [s, me, ot] of [[slots.A, a, b], [slots.B, b, a]]) {
    const el = $("card" + s.id), o = s.opts;
    if (!o) { el.innerHTML = ""; continue; }
    const row = (k, label, v, ov) => `
      <div class="stat ${win(v, ov)}"><span class="k">${k}</span><span class="lbl">${label}</span>
        <span class="bar"><i style="width:${v == null ? 0 : v}%"></i></span><span class="v">${v == null ? "--" : v}</span></div>`;
    el.classList.toggle("busy-card", s.busy);
    el.innerHTML = `
      <div class="card-top">
        <div class="ovr ${win(me.st.OVR, ot.st.OVR)}">${me.st.OVR == null ? "--" : me.st.OVR}<small>OVR</small></div>
        <div class="who"><span class="tag ${s.id === "B" ? "b" : ""}">${s.id}</span>
          <div class="name">${LABEL.quality[o.quality]} · ${LABEL.strength[o.strength]}</div>
          <div class="sub">${LABEL.filament[o.filament]} · ${LABEL.support[o.support]}${o.adv && Object.keys(o.adv).length ? ` · 상세 ${Object.keys(o.adv).length}` : ""}</div></div>
      </div>
      ${row("SPD", "속도", me.st.SPD, ot.st.SPD)}
      ${row("QUA", "품질", me.st.QUA, ot.st.QUA)}
      ${row("STR", "강도", me.st.STR, ot.st.STR)}
      ${row("ECO", "절약", me.st.ECO, ot.st.ECO)}
      <div class="raw">
        <div class="${win(me.t, ot.t, true)}"><span>시간</span><b>${fmtT(me.t)}</b></div>
        <div class="${win(me.g, ot.g, true)}"><span>필라멘트</span><b>${me.g == null ? "-" : me.g + "g"}</b></div>
        <div><span>레이어</span><b>${me.layers || "-"}층</b></div>
      </div>
      ${riskLine(me.rk, ot.rk, win)}
      ${s.busy ? '<div class="card-busy"><span class="spin"></span>계산 중…</div>' : ""}
      ${s.error ? '<div class="card-busy err">계산 실패</div>' : ""}`;
  }
}

function status(text, err) { const s = $("status"); s.textContent = text; s.classList.toggle("err", !!err); }

// ================= 자동 설정 (글로 적은 요청 → 설정·크기·방향) =================
let panelMode = "simple";       // simple = 간단 설정(버튼·손쉬운 사용·말로 설정), detail = 상세 설정(모든 항목)
let autoChanged = new Set();    // 마지막 자동 설정이 바꾼 항목 (요약에서 강조)
let autoPolicy = "balance";     // literal = 내 말대로, balance = 균형, safe = 안전 우선, speed = 속도 우선
const POLICY = { literal: "내 말대로", balance: "균형", safe: "안전 우선", speed: "속도 우선" };
// 자동으로 시험해 볼 방향 6가지 (지금 방향 기준)
const ORIENTS = [[0, 0], [1, 1], [1, -1], [1, 2], [0, 1], [0, -1]].map(([ax, k]) =>
  new THREE.Quaternion().setFromAxisAngle(ax ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), (k * Math.PI) / 2));
const OPT_KEYS = ["quality", "strength", "support", "raft", "filament", "plate", "adhesion"];
const AXIS_NAME = { x: "가로", y: "세로", z: "높이" };
const fmtLen = (mm) => (mm >= 10 ? `${+(mm / 10).toFixed(1)}cm` : `${+mm.toFixed(1)}mm`);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function setPanelMode(m) {
  panelMode = m;
  $("simpleBox").hidden = m !== "simple";
  $("detailBox").hidden = m !== "detail";
  document.querySelectorAll("#setMode button").forEach((b) => b.classList.toggle("on", b.dataset.m === m));
  try { localStorage.setItem("easySlicer.panelMode", m); } catch (e) { /* 저장 못 해도 괜찮음 */ }
}

// 손쉬운 사용: 버튼 한 번으로 균형 / 안전 우선 / 속도 우선
function clearPresetMark() { document.querySelectorAll("#presetPick button").forEach((b) => b.classList.remove("on")); }
document.querySelectorAll("#presetPick button").forEach((b) => b.addEventListener("click", () => {
  const box = $("presetResult");
  if (!current) {
    box.hidden = false; box.classList.add("none");
    box.innerHTML = `<b class="h">먼저 모델을 열어주세요</b>모델 모양을 보고 맞추는 기능이에요.`;
    return;
  }
  applyAuto("", { policy: b.dataset.p, box });
  document.querySelectorAll("#presetPick button").forEach((x) => x.classList.toggle("on", x === b));
}));

function renderAutoNow(o) {
  const el = $("autoNow");
  el.innerHTML = "";
  for (const k of OPT_KEYS) {
    const sp = document.createElement("span");
    const em = document.createElement("em"); em.textContent = KEY_NAMES[k];
    sp.append(em, NAMES[k][o[k]].replace(/\s*\(.*\)$/, ""));
    sp.classList.toggle("changed", autoChanged.has(k));
    el.appendChild(sp);
  }
}

// raw = 적은 문장 ("" = 손쉬운 사용 버튼: 요청 없이 정책만), opt.policy = 정책 강제, opt.box = 결과 표시할 곳
function applyAuto(raw, opt = {}) {
  const text = raw.trim();
  const preset = !!opt.policy && !text;
  if (!text && !preset) { $("autoText").focus(); return; }
  const p = text ? parsePrompt(text) : { opts: {}, why: {}, notes: [], size: null, orient: null, center: false, safety: false };
  const box = opt.box || $("autoResult");
  box.hidden = false;
  if (!preset && !Object.keys(p.opts).length && !p.size && !p.orient && !p.center && !p.safety) {   // 알아들은 게 없음 → 아무것도 안 바꿈
    box.classList.add("none");
    box.innerHTML = `<b class="h">무슨 뜻인지 잘 모르겠어요 🤔</b>
      이런 말을 알아들어요: <i>빨리</i> · <i>예쁘게</i> · <i>튼튼하게</i> · <i>재료 아끼게</i> · <i>서포트 없이</i> ·
      <i>PETG</i> · <i>무광</i> · <i>높이 10cm</i> · <i>2배</i> · <i>눕혀서</i> · <i>가운데로</i>
      <div class="note">설정은 바꾸지 않았어요.</div>`;
    return;
  }
  const slot = slots[editSlot];
  const before = snapshot();
  const policy = opt.policy || (p.safety ? "safe" : autoPolicy);
  let next = { ...slot.opts, ...p.opts };
  let shape0 = null, finalShape = null, riskBefore = null, best = null;
  const lines = [];   // { tag, k, v, why }
  const notes = [...p.notes];
  let moved = false;

  if (current) {
    const pv = current.pivot;
    const size = () => worldBox().getSize(new THREE.Vector3());
    // 1) 방향: 눕히기(가장 낮게) / 세우기(가장 높게)
    if (p.orient) {
      const q0 = pv.quaternion.clone();
      const rots = [new THREE.Quaternion(),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2)];
      let best = 0, bestH = null;
      rots.forEach((r, i) => {
        pv.quaternion.multiplyQuaternions(r, q0); pv.updateMatrixWorld(true);
        const h = size().z;
        if (bestH === null || (p.orient === "flat" ? h < bestH - 0.01 : h > bestH + 0.01)) { bestH = h; best = i; }
      });
      pv.quaternion.copy(q0); pv.updateMatrixWorld(true);
      const word = p.orient === "flat" ? "눕히기" : "세우기";
      if (best === 0) lines.push({ k: "방향", v: `${word} — 이미 그렇게 놓여 있어요` });
      else {
        keepCenter(() => pv.quaternion.multiplyQuaternions(rots[best], q0));
        dropToBed();
        moved = true;
        lines.push({ k: "방향", v: `${word} (높이 ${fmtLen(size().z)})` });
      }
    }
    // 2) 크기
    if (p.size) {
      const axes = p.size.sizes.filter((s) => s.axis !== "long");
      const several = axes.length > 1;     // 가로·세로·높이를 여러 개 말하면 각각 따로
      for (const s of p.size.sizes) {
        if (s.axis === "long") {
          const d = size(), ax = d.x >= d.y && d.x >= d.z ? "x" : d.y >= d.z ? "y" : "z";
          resizeAxis(ax, s.mm, true);
          lines.push({ k: "크기", v: `가장 긴 쪽(${AXIS_NAME[ax]})을 ${fmtLen(s.mm)}로 · 비율 유지` });
        } else {
          const lock = !(s.only || several);
          resizeAxis(s.axis, s.mm, lock);
          lines.push({ k: "크기", v: `${AXIS_NAME[s.axis]} ${fmtLen(s.mm)}${lock ? " · 비율 유지" : " (그 방향만)"}` });
        }
        moved = true;
      }
      if (p.size.factor && p.size.factor > 0) {
        const f = p.size.factor;
        keepCenter(() => pv.scale.multiplyScalar(f));
        moved = true;
        lines.push({ k: "크기", v: `${+(f * 100).toFixed(0)}%로 (${f > 1 ? "키움" : "줄임"})` });
      }
      if (p.size.fit) {
        const d = size(), f = Math.min(250 / d.x, 250 / d.y, 250 / d.z);
        keepCenter(() => pv.scale.multiplyScalar(f));
        moved = true;
        lines.push({ k: "크기", v: `베드에 들어가는 최대 크기 (가장 긴 쪽 ${fmtLen(Math.max(d.x, d.y, d.z) * f)})` });
      }
      // 너무 커지면 베드에 맞게 줄임
      const d = size();
      if (d.x > BED || d.y > BED || d.z > BED) {
        const f = Math.min(250 / d.x, 250 / d.y, 250 / d.z);
        keepCenter(() => pv.scale.multiplyScalar(f));
        notes.push("A1 베드(25.6cm)보다 커져서 들어가도록 줄였어요");
      }
    }
    // 3) 모델 분석 → 실패 위험이 가장 낮은 조합 찾기 (사용자 요청과 타협)
    const q0 = pv.quaternion.clone();
    const userFixedShape = !!p.orient || (p.size && p.size.sizes.some((s) => s.axis !== "long"));
    const rots = policy !== "literal" && !userFixedShape ? ORIENTS : [ORIENTS[0]];
    const shapes = rots.map((r, i) => {
      pv.quaternion.multiplyQuaternions(r, q0); pv.updateMatrixWorld(true);
      return { shape: analyzeShape(current.object), rotCost: i === 0 ? 0 : policy === "safe" ? 0.01 : 0.06, q: pv.quaternion.clone() };
    });
    pv.quaternion.copy(q0); pv.updateMatrixWorld(true);
    shape0 = shapes[0].shape;
    riskBefore = riskOf(shape0, { ...slot.opts, ...p.opts });          // 요청 그대로라면
    best = compromise(shapes, slot.opts, p.opts, policy);
    finalShape = shapes[best.shapeIdx].shape;
    next = best.opts;
    if (best.shapeIdx !== 0) {
      keepCenter(() => pv.quaternion.copy(shapes[best.shapeIdx].q));
      dropToBed();
      moved = true;
      const r0 = riskOf(shape0, next).total;
      lines.push({ tag: "auto", k: "방향", v: "더 안전한 방향으로 돌림", why: `같은 설정에서 이 방향이 실패 위험 ${pct(r0)} → ${pct(best.risk.total)}` });
    }
    // 4) 위치: 요청했거나 베드 밖으로 나갔으면 가운데로
    pv.updateMatrixWorld(true);
    const wb = worldBox(), c = wb.getCenter(new THREE.Vector3());
    const out = wb.min.x < 0 || wb.min.y < 0 || wb.max.x > BED || wb.max.y > BED;
    if (p.center || out) {
      pv.position.x += BED / 2 - c.x; pv.position.y += BED / 2 - c.y;
      moved = true;
      if (p.center) lines.push({ tag: "req", k: "위치", v: "베드 가운데로" });
      else notes.push("베드 밖으로 나가서 가운데로 옮겼어요");
    }
    if (moved) dropToBed();
  } else if (p.size || p.orient || p.center) {
    notes.push("모델을 열면 크기·방향도 맞추고 실패 위험도 분석해 드려요");
  }

  // 설정마다: 요청 그대로 / 타협 / 자동 — 이유와 함께
  const optLines = [];
  for (const k of OPT_KEYS) {
    const asked = k in p.opts, changed = next[k] !== slot.opts[k];
    // 이 항목만 원래(요청/지금) 값이었다면 위험이 얼마나 컸을지
    const gain = (alt) => (finalShape ? riskOf(finalShape, { ...next, [k]: alt }).total - best.risk.total : 0);
    const factor = (alt) => {
      if (!finalShape) return null;
      const was = riskOf(finalShape, { ...next, [k]: alt }).factors;
      const d = was.map((f) => ({ f, d: f.r - ((best.risk.factors.find((x) => x.id === f.id) || { r: 0 }).r) })).sort((a, b) => b.d - a.d)[0];
      return d && d.d > 0.005 ? d.f.label : null;
    };
    if (asked && next[k] === p.opts[k]) {
      optLines.push({ tag: "req", k: KEY_NAMES[k], v: NAMES[k][next[k]], why: p.why[k], same: !changed });
    } else if (asked) {
      const g = gain(p.opts[k]), fl = factor(p.opts[k]);
      optLines.push({ tag: "mix", k: KEY_NAMES[k], v: `${NAMES[k][p.opts[k]]} → ${NAMES[k][next[k]]}`,
        why: `${p.why[k] || "요청"}였지만 ${fl ? `‘${fl}’ 위험 때문에` : "실패 위험 때문에"} 바꿨어요 (위험 −${pct(Math.max(0, g))})` });
    } else if (changed) {
      const g = gain(slot.opts[k]), fl = factor(slot.opts[k]);
      optLines.push({ tag: "auto", k: KEY_NAMES[k], v: NAMES[k][next[k]],
        why: g > 0.005 ? `${fl ? `‘${fl}’ 줄이려고` : "실패 위험 줄이려고"} (위험 −${pct(g)})`
          : policy === "speed" ? "속도 우선이라 더 빠른 쪽으로 (실패 위험은 거의 그대로)" : "모델을 보니 필요 없어서 (시간·뒷정리 절약)" });
    }
  }
  lines.unshift(...optLines);
  if (best) for (const f of best.risk.factors) if (f.r >= 0.05 && f.tip) lines.push({ tag: "warn", k: "주의", v: f.label, why: `${pct(f.r)} · ${f.tip}` });

  // 반영
  autoChanged = new Set(OPT_KEYS.filter((k) => next[k] !== slot.opts[k]));
  const optsChanged = autoChanged.size > 0;
  if (optsChanged || moved) pushUndo(before);
  slot.opts = next;
  reflectOpts();
  if (moved) { modelChanged(); frameBox(worldBox()); }
  else if (optsChanged) scheduleSlice(editSlot);
  refreshUI();

  // 결과 표시
  box.classList.remove("none");
  const TAG = { req: "요청", mix: "타협", auto: "자동", warn: "주의" };
  const slotTag = mode === "compare" ? `${editSlot} ` : "";
  let meter = "";
  if (best) {
    const a = riskBefore.total, b = best.risk.total, lv = riskLevel(b);
    meter = `<div class="risk-meter">
      <div class="rm-top"><span>실패 위험 <small>(추정)</small></span>
        <span>${Math.abs(a - b) >= 0.005 ? `<s>${pct(a)}</s> → ` : ""}<b class="lv ${lv.cls}">${pct(b)} ${lv.name}</b></span></div>
      <div class="rm-bar"><i class="was" style="width:${Math.round(a * 100)}%"></i><i class="now ${lv.cls}" style="width:${Math.round(b * 100)}%"></i></div>
      <div class="rm-sub">${Math.abs(a - b) >= 0.005 ? `${preset ? "원래 설정" : "요청 그대로"} ${pct(a)} → 조정 후 ${pct(b)} · ` : ""}${POLICY[policy]} 모드${p.safety && !opt.policy ? " (‘알아서/안전’이라고 해서)" : ""}</div>
    </div>`;
  }
  const head = preset ? `✓ ${slotTag}${POLICY[policy]}으로 맞췄어요` : `✓ ${slotTag}이렇게 맞췄어요`;
  if (preset && !lines.length) lines.push({ tag: "auto", k: "설정", v: `지금 설정이 이미 ${POLICY[policy]}에 맞아요` });
  box.innerHTML = `<b class="h">${head}</b>${meter}<ul class="al">` +
    lines.map((l) => `<li><span class="t ${l.tag || "req"}">${TAG[l.tag || "req"]}</span><span class="k">${esc(l.k)}</span> ${esc(l.v)}` +
      `${l.same ? " <span class=\"why\">(이미 그렇게 돼 있어요)</span>" : ""}${l.why ? `<div class="why">${esc(l.why)}</div>` : ""}</li>`).join("") + "</ul>" +
    notes.map((n) => `<div class="note">· ${esc(n)}</div>`).join("") +
    `<div class="note">마음에 안 들면 ↶ 되돌리기 (Ctrl+Z) · 위험 %는 모양과 설정으로 계산한 대략적인 값이에요</div>`;
}

document.querySelectorAll("#setMode button").forEach((b) => b.addEventListener("click", () => setPanelMode(b.dataset.m)));
$("autoGo").addEventListener("click", () => applyAuto($("autoText").value));
$("autoText").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); applyAuto(e.target.value); }
});
document.querySelectorAll("#autoChips button").forEach((b) => b.addEventListener("click", () => {
  $("autoText").value = b.textContent; applyAuto(b.textContent);
}));
function setPolicy(v) {
  autoPolicy = v;
  document.querySelectorAll("#autoPolicy button").forEach((b) => b.classList.toggle("on", b.dataset.p === v));
  try { localStorage.setItem("easySlicer.policy", v); } catch (e) { /* 무시 */ }
}
document.querySelectorAll("#autoPolicy button").forEach((b) => b.addEventListener("click", () => setPolicy(b.dataset.p)));
try {
  const pm = localStorage.getItem("easySlicer.panelMode");
  if (pm === "detail") setPanelMode("detail");
  else if (pm === "auto") $("autoBox").open = true;          // 예전 "자동 설정"을 쓰던 사람 → 말로 설정하기를 펼쳐 둠
  const pol = localStorage.getItem("easySlicer.policy"); if (pol) setPolicy(pol);
} catch (e) { /* 무시 */ }

// 지금 설정의 실패 위험 (수동·자동 모두 결과 칸에 표시). 모양 분석은 모델이 바뀔 때만 다시 함
let shapeCache = null;
function riskNow(opts) {
  if (!current || !opts) return null;
  const key = `${current.version}|${scaleFactor()}`;
  if (!shapeCache || shapeCache.model !== current || shapeCache.key !== key) {
    current.pivot.updateMatrixWorld(true);
    shapeCache = { model: current, key, shape: analyzeShape(current.object) };
  }
  return riskOf(shapeCache.shape, effOpts(opts));
}

// ================= 파일 열기 / 끌어다 놓기 =================
$("file").addEventListener("change", (e) => { if (e.target.files[0]) loadModel(e.target.files[0]); e.target.value = ""; });
let dragDepth = 0;
window.addEventListener("dragenter", (e) => { e.preventDefault(); dragDepth++; document.body.classList.add("dragging"); });
window.addEventListener("dragleave", () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove("dragging"); } });
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => {
  e.preventDefault(); dragDepth = 0; document.body.classList.remove("dragging");
  if (e.dataTransfer.files[0]) loadModel(e.dataTransfer.files[0]);
});

reflectOpts();
refreshUI();

// ================= 되돌리기 / 다시 실행 =================
// 기록 대상: 모델 위치·방향·크기, A·B 설정, 모델 단위
const undoStack = [], redoStack = [];

function snapshot() {
  return {
    model: current,
    pos: current ? current.pivot.position.clone() : null,
    quat: current ? current.pivot.quaternion.clone() : null,
    scale: current ? current.pivot.scale.clone() : null,
    A: { ...slots.A.opts },
    B: slots.B.opts ? { ...slots.B.opts } : null,
    unit,
  };
}
function transformDiffers(a, b) {
  return !a.pos || !b.pos || !a.pos.equals(b.pos) || !a.quat.equals(b.quat) || !a.scale.equals(b.scale);
}
function pushUndo(snap = snapshot()) {
  if (!current) return;
  undoStack.push(snap);
  if (undoStack.length > 100) undoStack.shift();
  redoStack.length = 0;
  updateUndoButtons();
}
function clearUndo() { undoStack.length = 0; redoStack.length = 0; updateUndoButtons(); }
function updateUndoButtons() {
  $("undoBtn").disabled = !undoStack.length;
  $("redoBtn").disabled = !redoStack.length;
}

function restore(s) {
  if (!current || s.model !== current) return;
  const now = snapshot();
  current.pivot.position.copy(s.pos);
  current.pivot.quaternion.copy(s.quat);
  current.pivot.scale.copy(s.scale);
  $("scalePct").value = Math.round(s.scale.x * 100);
  slots.A.opts = { ...s.A };
  if (s.B) slots.B.opts = { ...s.B };
  const unitChanged = unit !== s.unit;
  unit = s.unit;
  if (unitChanged) { stlCache = null; applyScale(); }
  reflectOpts();
  if (unitChanged || transformDiffers(now, s)) { modelChanged(); return; } // 모델이 바뀜 → A·B 모두 다시 계산
  if (JSON.stringify(now.A) !== JSON.stringify(s.A)) scheduleSlice("A");
  if (s.B && JSON.stringify(now.B) !== JSON.stringify(s.B)) scheduleSlice("B");
}

function undo() {
  if (!undoStack.length || !current) return;
  redoStack.push(snapshot());
  restore(undoStack.pop());
  updateUndoButtons();
}
function redo() {
  if (!redoStack.length || !current) return;
  undoStack.push(snapshot());
  restore(redoStack.pop());
  updateUndoButtons();
}
$("undoBtn").addEventListener("click", undo);
$("redoBtn").addEventListener("click", redo);
window.addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey)) return;
  if (e.target.tagName === "INPUT" && e.target.type === "number" || e.target.tagName === "TEXTAREA") return; // 글자 칸 안에서는 글자 되돌리기
  const k = e.key.toLowerCase();
  if (k === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
  else if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); redo(); }
});

// 개발·테스트용 참조 (콘솔에서 확인할 때 사용)
window.__easySlicer = { camera, tc, slots, applyAuto, parsePrompt, worldBox: () => worldBox(), get current() { return current; } };
