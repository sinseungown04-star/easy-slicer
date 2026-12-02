// G-code 미리보기: 레이어별 경로를 종류(벽/채움/서포트…)별 색으로 그리고,
// 레이어 슬라이더와 재생으로 "어떻게 쌓이는지" 보여준다.
import * as THREE from "three";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";

// 경로 종류: G-code의 "; FEATURE: 이름" → 화면 이름, 색, 겉면 여부
export const FEATURES = [
  { key: "Outer wall",            label: "바깥 벽",        color: 0xff8a3d, shell: true },
  { key: "Overhang wall",         label: "오버행 벽",      color: 0x4f7dff, shell: true },
  { key: "Inner wall",            label: "안쪽 벽",        color: 0xffd23f, shell: true },
  { key: "Top surface",           label: "윗면",           color: 0xff4d6d, shell: false },
  { key: "Bottom surface",        label: "바닥면",         color: 0x5aa9e6, shell: false },
  { key: "Internal solid infill", label: "내부 꽉 채움",   color: 0xc061cb, shell: false },
  { key: "Sparse infill",         label: "내부 채움",      color: 0x9b6bff, shell: false },
  { key: "Bridge",                label: "브리지",         color: 0x36c2b4, shell: false, also: ["Internal Bridge"] },
  { key: "Gap infill",            label: "틈 채움",        color: 0xf2f2f2, shell: false },
  { key: "Support",               label: "서포트",         color: 0x49c46b, shell: false, also: ["Support transition", "Support interface"] },
  { key: "Brim",                  label: "브림·스커트",    color: 0xa0a6ae, shell: false, also: ["Skirt"] },
  { key: "Prime tower",           label: "프라임 타워",    color: 0x8d6e63, shell: false },
  { key: "Custom",                label: "시작·끝 동작",   color: 0x7b8088, shell: false },
  { key: "Other",                 label: "기타",           color: 0xbdbdbd, shell: false },
  { key: "Travel",                label: "이동(출력 안 함)", color: 0x3fa7ff, shell: false, travel: true, hidden: true },
];
const FEATURE_INDEX = {};
FEATURES.forEach((f, i) => { FEATURE_INDEX[f.key] = i; (f.also || []).forEach((a) => (FEATURE_INDEX[a] = i)); });
const OTHER = FEATURE_INDEX["Other"], TRAVEL = FEATURE_INDEX["Travel"];

// ---------------- G-code 해석 ----------------
export function parseGcode(text) {
  const segs = FEATURES.map(() => ({ pos: [], gidx: [] }));
  const ends = [];               // 전역 순서별 노즐 끝 위치 (재생 시 노즐 표시용)
  const allPos = [], allFeat = []; // 전역 순서 그대로의 선분 (현재 층 강조용)
  const layers = [{ start: 0, z: 0 }]; // 0번 = 첫 레이어 전 준비 동작
  let x = 0, y = 0, z = 0, absXYZ = true, absE = false, eLast = 0;
  let feature = FEATURE_INDEX["Custom"];
  let g = 0;
  let pendingZ = null;

  const add = (fi, x0, y0, z0, x1, y1, z1) => {
    const s = segs[fi];
    s.pos.push(x0, y0, z0, x1, y1, z1);
    s.gidx.push(g++);
    ends.push(x1, y1, z1);
    allPos.push(x0, y0, z0, x1, y1, z1);
    allFeat.push(fi);
  };

  const lines = text.split("\n");
  for (let li = 0; li < lines.length; li++) {
    let line = lines[li];
    if (line.charCodeAt(0) === 59) { // ';' 주석 줄 = 표시 정보
      if (line.startsWith("; FEATURE: ")) {
        const name = line.slice(11).trim();
        feature = name in FEATURE_INDEX ? FEATURE_INDEX[name] : OTHER;
      } else if (line.startsWith("; CHANGE_LAYER")) {
        layers.push({ start: g, z: null });
      } else if (line.startsWith("; Z_HEIGHT: ")) {
        layers[layers.length - 1].z = parseFloat(line.slice(12));
      }
      continue;
    }
    const sc = line.indexOf(";");
    if (sc >= 0) line = line.slice(0, sc);
    line = line.trim();
    if (!line) continue;
    const parts = line.split(/\s+/);
    const cmd = parts[0].toUpperCase();
    if (cmd === "G90") { absXYZ = true; continue; }
    if (cmd === "G91") { absXYZ = false; continue; }
    if (cmd === "M82") { absE = true; continue; }
    if (cmd === "M83") { absE = false; continue; }
    if (cmd === "G92") {
      for (let k = 1; k < parts.length; k++) if (parts[k][0].toUpperCase() === "E") eLast = parseFloat(parts[k].slice(1)) || 0;
      continue;
    }
    if (cmd !== "G0" && cmd !== "G1" && cmd !== "G2" && cmd !== "G3") continue;

    let nx = x, ny = y, nz = z, e = null, I = 0, J = 0;
    for (let k = 1; k < parts.length; k++) {
      const p = parts[k], c = p[0].toUpperCase(), v = parseFloat(p.slice(1));
      if (Number.isNaN(v)) continue;
      if (c === "X") nx = absXYZ ? v : x + v;
      else if (c === "Y") ny = absXYZ ? v : y + v;
      else if (c === "Z") nz = absXYZ ? v : z + v;
      else if (c === "E") e = v;
      else if (c === "I") I = v;
      else if (c === "J") J = v;
    }
    let de = 0;
    if (e !== null) { de = absE ? e - eLast : e; if (absE) eLast = e; }
    const extruding = de > 0;
    const moved = nx !== x || ny !== y || nz !== z;
    if (moved) {
      const fi = extruding ? feature : TRAVEL;
      if (cmd === "G2" || cmd === "G3") {
        // 원호를 짧은 직선으로 나눔
        const cx = x + I, cy = y + J;
        const r = Math.hypot(x - cx, y - cy);
        let a0 = Math.atan2(y - cy, x - cx), a1 = Math.atan2(ny - cy, nx - cx);
        if (cmd === "G2") { if (a1 >= a0) a1 -= Math.PI * 2; } else { if (a1 <= a0) a1 += Math.PI * 2; }
        const sweep = a1 - a0;
        const n = Math.max(2, Math.min(64, Math.ceil(Math.abs(sweep) * r / 0.8)));
        let px = x, py = y, pz = z;
        for (let s = 1; s <= n; s++) {
          const a = a0 + (sweep * s) / n;
          const qx = s === n ? nx : cx + r * Math.cos(a), qy = s === n ? ny : cy + r * Math.sin(a);
          const qz = z + ((nz - z) * s) / n;
          add(fi, px, py, pz, qx, qy, qz);
          px = qx; py = qy; pz = qz;
        }
      } else {
        add(fi, x, y, z, nx, ny, nz);
      }
    }
    x = nx; y = ny; z = nz;
  }
  layers.forEach((L, i) => { if (L.z == null) L.z = i ? layers[i - 1].z : 0; });
  layers.push({ start: g, z: z }); // 끝 표시
  return { segs, ends: new Float32Array(ends), allPos: new Float32Array(allPos), allFeat: Uint8Array.from(allFeat), layers, total: g };
}

// ---------------- 미리보기 ----------------
export class GcodePreview {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);
    this.objects = [];
    this.shellOpacity = 0.08;
    this.hiddenFeatures = new Set(FEATURES.map((f, i) => (f.hidden ? i : -1)).filter((i) => i >= 0));
    this.progress = 0;
    this.data = null;
    this.highlight = true;   // 현재 층은 밝게, 아래층은 어둡게
    this.overlay = null;
    this.overlayLayer = -1;
    this.resolution = new THREE.Vector2(1, 1);

    const nozzle = new THREE.Mesh(new THREE.ConeGeometry(1.6, 4, 16), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x444444 }));
    nozzle.rotation.x = -Math.PI / 2; // 뾰족한 쪽이 아래(-Z)로
    nozzle.geometry.translate(0, -2, 0);
    this.nozzle = nozzle;
    this.group.add(nozzle);
  }

  load(text) {
    this.clear();
    const data = parseGcode(text);
    this.data = data;
    const size = this.resolution;
    data.segs.forEach((s, fi) => {
      if (!s.gidx.length) { this.objects.push(null); return; }
      const f = FEATURES[fi];
      const geo = new LineSegmentsGeometry();
      geo.setPositions(new Float32Array(s.pos));
      const mat = new LineMaterial({
        color: this.baseColor(fi), worldUnits: true, linewidth: f.travel ? 0.15 : 0.42,
        transparent: f.shell || f.travel, opacity: f.shell ? this.shellOpacity : f.travel ? 0.5 : 1,
        depthWrite: !(f.shell || f.travel),
      });
      mat.resolution.set(size.x, size.y);
      const obj = new LineSegments2(geo, mat);
      obj.renderOrder = f.shell ? 2 : f.travel ? 3 : 1;
      obj.userData = { fi, gidx: Uint32Array.from(s.gidx) };
      obj.visible = !this.hiddenFeatures.has(fi);
      this.group.add(obj);
      this.objects.push(obj);
    });
    this.setProgress(data.total);
    return data;
  }

  clear() {
    this.objects.forEach((o) => { if (o) { this.group.remove(o); o.geometry.dispose(); o.material.dispose(); } });
    this.objects = [];
    this.disposeOverlay();
    this.data = null;
  }

  baseColor(fi) {
    const f = FEATURES[fi];
    return new THREE.Color(f.color).multiplyScalar(this.highlight && !f.travel ? 0.4 : 1);
  }

  disposeOverlay() {
    if (this.overlay) { this.group.remove(this.overlay); this.overlay.geometry.dispose(); this.overlay.material.dispose(); }
    this.overlay = null; this.overlayLayer = -1;
  }

  // 현재 층의 선분만 밝은 색으로 따로 그림
  buildOverlay(L) {
    this.disposeOverlay();
    const d = this.data, a = d.layers[L].start, b = d.layers[L + 1].start;
    const pos = [], col = [], gidx = [], c = new THREE.Color();
    for (let i = a; i < b; i++) {
      const fi = d.allFeat[i];
      if (FEATURES[fi].travel || this.hiddenFeatures.has(fi)) continue;
      for (let k = 0; k < 6; k++) pos.push(d.allPos[i * 6 + k]);
      c.set(FEATURES[fi].color);
      col.push(c.r, c.g, c.b, c.r, c.g, c.b);
      gidx.push(i);
    }
    this.overlayLayer = L;
    if (!gidx.length) return;
    const geo = new LineSegmentsGeometry();
    geo.setPositions(new Float32Array(pos));
    geo.setColors(new Float32Array(col));
    const mat = new LineMaterial({ vertexColors: true, worldUnits: true, linewidth: 0.44 });
    mat.resolution.copy(this.resolution);
    const o = new LineSegments2(geo, mat);
    o.renderOrder = 4;
    o.userData = { gidx: Uint32Array.from(gidx) };
    this.overlay = o;
    this.group.add(o);
  }

  setHighlight(on) {
    this.highlight = on;
    this.objects.forEach((o) => o && o.material.color.copy(this.baseColor(o.userData.fi)));
    this.disposeOverlay();
    this.setProgress(this.progress);
  }

  // 실제 출력물 범위 (시작·끝 동작과 이동 제외) — 카메라 맞춤용
  printBounds() {
    const box = new THREE.Box3();
    if (!this.data) return box;
    const skip = new Set([FEATURE_INDEX["Custom"], TRAVEL]);
    this.data.segs.forEach((s, fi) => {
      if (skip.has(fi)) return;
      const p = s.pos, v = new THREE.Vector3();
      for (let i = 0; i < p.length; i += 3) box.expandByPoint(v.set(p[i], p[i + 1], p[i + 2]));
    });
    return box;
  }

  featureCounts() {
    return this.data ? this.data.segs.map((s) => s.gidx.length) : [];
  }

  setResolution(w, h) {
    this.resolution.set(w, h);
    this.objects.forEach((o) => o && o.material.resolution.set(w, h));
    if (this.overlay) this.overlay.material.resolution.set(w, h);
  }

  setFeatureVisible(fi, on) {
    if (on) this.hiddenFeatures.delete(fi); else this.hiddenFeatures.add(fi);
    const o = this.objects[fi]; if (o) o.visible = on;
    this.disposeOverlay();
    this.setProgress(this.progress);
  }

  setShellOpacity(v) {
    this.shellOpacity = v;
    this.objects.forEach((o) => {
      if (!o || !FEATURES[o.userData.fi].shell) return;
      o.material.opacity = v;
      o.material.transparent = v < 1;
      o.material.depthWrite = v >= 1;
      o.material.needsUpdate = true;
    });
  }

  // 전역 진행도(지금까지 출력된 선분 수)까지만 그림
  setProgress(p) {
    if (!this.data) return;
    p = Math.max(0, Math.min(this.data.total, Math.floor(p)));
    this.progress = p;
    const countBelow = (a, limit) => { // a: 오름차순 → 이진 탐색
      let lo = 0, hi = a.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < limit) lo = m + 1; else hi = m; }
      return lo;
    };
    // 강조 모드: 아래층(어둡게)은 현재 층 시작 전까지, 현재 층은 overlay로 밝게
    const L = this.layerOf(p);
    const cut = this.highlight ? this.data.layers[L].start : p;
    for (const o of this.objects) {
      if (!o) continue;
      o.geometry.instanceCount = countBelow(o.userData.gidx, FEATURES[o.userData.fi].travel ? p : cut);
    }
    if (this.highlight) {
      if (this.overlayLayer !== L) this.buildOverlay(L);
      if (this.overlay) this.overlay.geometry.instanceCount = countBelow(this.overlay.userData.gidx, p);
    } else if (this.overlay) this.disposeOverlay();
    const e = this.data.ends, i = Math.max(0, p - 1) * 3;
    if (e.length) this.nozzle.position.set(e[i], e[i + 1], e[i + 2]);
    this.nozzle.visible = p > 0 && p < this.data.total;
  }

  // 레이어 L까지 다 출력된 상태로 보기
  showLayer(L) {
    const layers = this.data.layers;
    L = Math.max(0, Math.min(layers.length - 2, L));
    this.setProgress(layers[L + 1].start);
    return L;
  }

  // 높이 z(mm)까지 쌓인 마지막 레이어 번호
  layerAtZ(z) {
    const layers = this.data.layers;
    let L = 0;
    for (let i = 1; i < layers.length - 1; i++) { if (layers[i].z <= z + 1e-6) L = i; else break; }
    return L;
  }

  topZ() {
    const layers = this.data.layers;
    return layers.length > 2 ? layers[layers.length - 2].z : 0;
  }

  layerOf(p) {
    const L = this.data.layers;
    let lo = 0, hi = L.length - 2;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (L[m].start < p) lo = m; else hi = m - 1; }
    return lo;
  }
}
