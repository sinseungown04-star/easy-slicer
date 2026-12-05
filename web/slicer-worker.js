// Easy Slicer 웹 미리보기 엔진 — 브라우저 안에서 도는 간단한 슬라이서.
// 목적: 화면에서 "어떻게 쌓이는지" 보여주기 (벽·채움·윗면/바닥면·서포트·브림·래프트).
// 실제 출력용이 아님: 프린터 시작/끝 코드, 온도, 리트랙션 등은 넣지 않는다.
// 결과 G-code는 gcode-preview.js가 읽는 형식(; CHANGE_LAYER / ; Z_HEIGHT / ; FEATURE)으로 만든다.
importScripts("https://cdn.jsdelivr.net/npm/clipper-lib@6.4.2/clipper.js");
const C = self.ClipperLib;
const S = 1000;                       // mm → 정수 좌표 (1 = 1µm)
const W = 0.42;                       // 선 폭 (mm)
const FIL_AREA = Math.PI * 0.875 * 0.875; // 1.75mm 필라멘트 단면적

const QUALITY = { fast: 0.28, normal: 0.2, fine: 0.12 };
const SPEED_MUL = { fast: 1.15, normal: 1, fine: 0.8 };
const STRENGTH = { low: [2, 0.10], mid: [3, 0.15], high: [4, 0.30] };
const DENSITY = { PLA: 1.26, PLA_Matte: 1.32, PETG: 1.25 };
// A1 표준 프리셋 근사 속도 (mm/s)
const SPEED = {
  "Outer wall": 200, "Inner wall": 300, "Sparse infill": 270, "Internal solid infill": 250,
  "Top surface": 200, "Bottom surface": 250, "Support": 150, "Support interface": 80, "Brim": 50, "Custom": 50,
};

// ---------------- Clipper 도우미 ----------------
const PFT = C.PolyFillType.pftNonZero;
function bool(type, a, b) {
  const c = new C.Clipper();
  if (a.length) c.AddPaths(a, C.PolyType.ptSubject, true);
  if (b.length) c.AddPaths(b, C.PolyType.ptClip, true);
  const out = new C.Paths();
  c.Execute(type, out, PFT, PFT);
  return out;
}
const union = (a, b) => (!a.length ? b : !b.length ? a : bool(C.ClipType.ctUnion, a, b));
const diff = (a, b) => (!a.length ? [] : !b.length ? a : bool(C.ClipType.ctDifference, a, b));
const inter = (a, b) => (!a.length || !b.length ? [] : bool(C.ClipType.ctIntersection, a, b));
function offset(paths, d) {
  if (!paths.length) return [];
  const co = new C.ClipperOffset(2, 0.02 * S);
  co.AddPaths(paths, C.JoinType.jtMiter, C.EndType.etClosedPolygon);
  const out = new C.Paths();
  co.Execute(out, d * S);
  return out;
}
const dropTiny = (paths, minArea) => paths.filter((p) => Math.abs(C.Clipper.Area(p)) > minArea * S * S);

// ---------------- STL 읽기 ----------------
function parseSTL(buf) {
  const dv = new DataView(buf);
  const n = dv.getUint32(80, true);
  const t = new Float32Array(n * 9);
  for (let i = 0; i < n; i++) {
    const off = 84 + i * 50 + 12;
    for (let k = 0; k < 9; k++) t[i * 9 + k] = dv.getFloat32(off + k * 4, true);
  }
  return t;
}

// ---------------- 한 높이에서 단면 자르기 ----------------
function sliceAt(t, list, z) {
  const segs = [];
  const P = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (const ti of list) {
    for (let k = 0; k < 9; k++) P[k] = t[ti * 9 + k];
    const pts = [];
    for (let e = 0; e < 3; e++) {
      let a = e * 3, b = ((e + 1) % 3) * 3;
      const az = P[a + 2], bz = P[b + 2];
      if ((az < z) === (bz < z)) continue;
      // 같은 모서리를 공유하는 두 삼각형이 똑같은 점을 얻도록 순서를 고정
      if (az > bz || (az === bz && (P[a] > P[b] || (P[a] === P[b] && P[a + 1] > P[b + 1])))) { const tmp = a; a = b; b = tmp; }
      const f = (z - P[a + 2]) / (P[b + 2] - P[a + 2]);
      pts.push(P[a] + (P[b] - P[a]) * f, P[a + 1] + (P[b + 1] - P[a + 1]) * f);
    }
    if (pts.length === 4) segs.push(pts);
  }
  // 선분 이어 붙여 닫힌 고리 만들기
  const key = (x, y) => Math.round(x * 1e4) + "," + Math.round(y * 1e4);
  const map = new Map();
  segs.forEach((s, i) => {
    for (const k of [key(s[0], s[1]), key(s[2], s[3])]) { const l = map.get(k); if (l) l.push(i); else map.set(k, [i]); }
  });
  const used = new Uint8Array(segs.length);
  const loops = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const s = segs[i];
    const loop = [{ X: Math.round(s[0] * S), Y: Math.round(s[1] * S) }, { X: Math.round(s[2] * S), Y: Math.round(s[3] * S) }];
    const startKey = key(s[0], s[1]);
    let endKey = key(s[2], s[3]);
    for (let guard = 0; guard < segs.length && endKey !== startKey; guard++) {
      const cand = map.get(endKey);
      let next = -1;
      if (cand) for (const c of cand) if (!used[c]) { next = c; break; }
      if (next < 0) break;
      used[next] = 1;
      const q = segs[next];
      const k0 = key(q[0], q[1]);
      const [nx, ny] = k0 === endKey ? [q[2], q[3]] : [q[0], q[1]];
      loop.push({ X: Math.round(nx * S), Y: Math.round(ny * S) });
      endKey = key(nx, ny);
    }
    if (loop.length >= 3) loops.push(loop);
  }
  let polys = C.Clipper.SimplifyPolygons(loops, C.PolyFillType.pftEvenOdd);
  polys = C.Clipper.CleanPolygons(polys, 0.005 * S);
  return dropTiny(polys, 0.05);
}

// ---------------- 줄 채우기 (스캔라인) ----------------
// 영역(구멍 포함)을 angle 방향 평행선으로 채움. 지그재그 순서의 선분 목록 [x0,y0,x1,y1] (mm)
function scanFill(paths, angle, spacing, phase = 0) {
  if (!paths.length) return [];
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const edges = [];
  let vmin = Infinity, vmax = -Infinity;
  for (const p of paths) {
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      const ax = a.X / S, ay = a.Y / S, bx = b.X / S, by = b.Y / S;
      const u0 = ax * ca + ay * sa, v0 = -ax * sa + ay * ca;
      const u1 = bx * ca + by * sa, v1 = -bx * sa + by * ca;
      if (v0 === v1) continue;
      edges.push(v0 < v1 ? [v0, v1, u0, u1, v0, v1] : [v1, v0, u1, u0, v1, v0]);
      vmin = Math.min(vmin, v0, v1); vmax = Math.max(vmax, v0, v1);
    }
  }
  edges.sort((a, b) => a[0] - b[0]);
  const out = [];
  let ei = 0, active = [], row = 0;
  for (let v = Math.ceil((vmin - phase) / spacing) * spacing + phase + 1e-6; v < vmax; v += spacing) {
    while (ei < edges.length && edges[ei][0] <= v) active.push(edges[ei++]);
    active = active.filter((e) => e[1] > v);
    const xs = [];
    for (const e of active) xs.push(e[2] + ((v - e[0]) * (e[3] - e[2])) / (e[1] - e[0]));
    xs.sort((a, b) => a - b);
    const rowSegs = [];
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const ua = xs[k] + 0.05, ub = xs[k + 1] - 0.05;
      if (ub - ua < 0.3) continue;
      rowSegs.push([ua, ub]);
    }
    if (row++ % 2) rowSegs.reverse().forEach((s) => s.reverse());
    for (const [ua, ub] of rowSegs) out.push([ua * ca - v * sa, ua * sa + v * ca, ub * ca - v * sa, ub * sa + v * ca]);
  }
  return out;
}

// ---------------- G-code 쓰기 ----------------
class Writer {
  constructor() { this.out = []; this.x = 0; this.y = 0; this.feat = ""; this.len = {}; this.travel = 0; this.volume = 0; this.h = 0.2; this.firstLayer = true; }
  feature(name) { if (name !== this.feat) { this.out.push("; FEATURE: " + name); this.feat = name; } }
  moveTo(x, y) {
    const d = Math.hypot(x - this.x, y - this.y);
    if (d < 0.01) return;
    this.travel += d;
    this.out.push(`G0 X${x.toFixed(3)} Y${y.toFixed(3)}`);
    this.x = x; this.y = y;
  }
  lineTo(x, y) {
    const d = Math.hypot(x - this.x, y - this.y);
    if (d < 0.01) return;
    const vol = d * W * this.h;
    this.volume += vol;
    const k = this.firstLayer ? "__first" : this.feat;
    this.len[k] = (this.len[k] || 0) + d;
    this.out.push(`G1 X${x.toFixed(3)} Y${y.toFixed(3)} E${(vol / FIL_AREA).toFixed(5)}`);
    this.x = x; this.y = y;
  }
  loops(paths, name) {
    if (!paths.length) return;
    this.feature(name);
    for (const p of paths) {
      if (p.length < 2) continue;
      this.moveTo(p[0].X / S, p[0].Y / S);
      for (let i = 1; i < p.length; i++) this.lineTo(p[i].X / S, p[i].Y / S);
      this.lineTo(p[0].X / S, p[0].Y / S);
    }
  }
  lines(segs, name) {
    if (!segs.length) return;
    this.feature(name);
    for (const s of segs) { this.moveTo(s[0], s[1]); this.lineTo(s[2], s[3]); }
  }
  layer(z, h) {
    this.h = h;
    this.out.push("; CHANGE_LAYER", "; Z_HEIGHT: " + z.toFixed(3), `G0 Z${z.toFixed(3)}`);
    this.feat = "";
  }
}

function fmtTime(sec) {
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (h ? h + "h " : "") + (h || m ? m + "m " : "") + s + "s";
}

// ---------------- 슬라이스 ----------------
function slice(buf, o, progress) {
  const t = parseSTL(buf);
  const n = t.length / 9;
  if (!n) throw new Error("모델에 면이 없습니다.");
  let minZ = Infinity, maxZ = -Infinity;
  for (let i = 2; i < t.length; i += 3) { minZ = Math.min(minZ, t[i]); maxZ = Math.max(maxZ, t[i]); }
  for (let i = 2; i < t.length; i += 3) t[i] -= minZ;  // 바닥에 붙이기
  const H = maxZ - minZ;
  if (H < 0.1) throw new Error("모델 높이가 너무 낮습니다.");

  const lhOv = Number(o.layerHeight);
  const lh = lhOv >= 0.04 && lhOv <= 0.4 ? lhOv : QUALITY[o.quality] || 0.2;   // 상세 설정: 레이어 높이
  let [walls, density] = STRENGTH[o.strength] || STRENGTH.mid;
  const wOv = parseInt(o.walls, 10); if (wOv >= 1 && wOv <= 20) walls = wOv;             // 상세 설정: 벽 개수
  const dOv = parseFloat(o.density); if (dOv >= 0 && dOv <= 100) density = dOv / 100;    // 상세 설정: 채움 밀도 (%)
  const topN = Math.max(3, Math.ceil(0.9 / lh)), botN = Math.max(3, Math.ceil(0.6 / lh));
  const raftN = Number(o.raft) || 0, raftH = 0.3, zOff = raftN * raftH;

  // 레이어 높이 목록 (첫 층 0.2mm)
  const zs = [];
  let zz = Math.min(0.2, H);
  zs.push(zz);
  while (H - zz > lh * 0.3) { zz = Math.min(zz + lh, H); zs.push(zz); }
  const L = zs.length;
  if (L > 3000) throw new Error("레이어가 너무 많습니다. 모델 크기를 확인해 주세요.");

  // 삼각형을 1mm 높이 칸으로 나눠 두기
  const bins = [];
  for (let i = 0; i < n; i++) {
    const z0 = Math.min(t[i * 9 + 2], t[i * 9 + 5], t[i * 9 + 8]), z1 = Math.max(t[i * 9 + 2], t[i * 9 + 5], t[i * 9 + 8]);
    for (let b = Math.floor(z0); b <= Math.floor(z1); b++) (bins[b] || (bins[b] = [])).push(i);
  }
  const model = [];
  for (let i = 0; i < L; i++) {
    const h = i ? zs[i] - zs[i - 1] : zs[0];
    const zc = zs[i] - h / 2 + 1e-5;
    model.push(sliceAt(t, bins[Math.floor(zc)] || [], zc));
    if (i % 20 === 0) progress(0.4 * i / L);
  }

  // 서포트 영역 (위에서 아래로)
  const support = new Array(L).fill(null).map(() => []);
  if (o.support === "plate" || o.support === "auto") {
    const allow = Math.max(W * 0.5, lh / Math.tan((30 * Math.PI) / 180) * 0.6);
    const need = model.map((m, i) => (i === 0 ? [] : dropTiny(diff(m, offset(model[i - 1], allow)), 1.5)));
    const gap = 0.35;
    let below = null;
    if (o.support === "plate") { below = []; let acc = []; for (let i = 0; i < L; i++) { acc = union(acc, model[i]); below.push(acc); } }
    let Sx = [];
    for (let j = L - 1; j >= 0; j--) {
      if (j + 2 < L && need[j + 2].length) Sx = union(Sx, offset(need[j + 2], 0.6));
      if (!Sx.length) continue;
      if (o.support === "auto") Sx = diff(Sx, model[j]);
      support[j] = dropTiny(diff(Sx, offset(below ? below[j] : model[j], gap)), 1);
      if (j % 20 === 0) progress(0.4 + 0.2 * (L - j) / L);
    }
  }

  // 브림
  let brim = [];
  const area0 = model[0].reduce((a, p) => a + Math.abs(C.Clipper.Area(p)), 0) / (S * S);
  const wantBrim = raftN === 0 && (o.adhesion === "brim" || (o.adhesion !== "none" && (area0 < 400 || H > 4 * Math.sqrt(Math.max(area0, 1)))));
  if (wantBrim) for (let k = 0; k < 12; k++) brim.push(...offset(union(model[0], support[0]), W * (k + 0.5)));

  // ---- G-code 만들기 ----
  const g = new Writer();
  g.out.push("; Easy Slicer web preview (not for printing)", "G90", "M83");
  g.feature("Custom");                     // 준비 동작: 앞쪽 노즐 청소 선
  g.out.push("G0 Z0.3"); g.moveTo(20, 2); g.lineTo(120, 2);

  // 래프트
  if (raftN) {
    const base = offset(union(model[0], support[0]), 2);
    for (let r = 0; r < raftN; r++) {
      const z = raftH * (r + 1);
      g.layer(z, raftH); g.firstLayer = r === 0;
      const top = r === raftN - 1;
      g.loops(base, "Support");
      g.lines(scanFill(offset(base, -W), (r % 2 ? 0 : Math.PI / 2), top ? 0.6 : 2.0), top ? "Support interface" : "Support");
    }
  }

  const sparseAngle = (i) => (i % 2 ? -Math.PI / 4 : Math.PI / 4);
  for (let i = 0; i < L; i++) {
    const h = i ? zs[i] - zs[i - 1] : zs[0];
    g.layer(zs[i] + zOff, h);
    g.firstLayer = i === 0 && raftN === 0;
    const m = model[i];
    if (i === 0 && brim.length) g.loops(brim.reverse(), "Brim");
    if (support[i].length) {
      g.loops(support[i], "Support");
      g.lines(scanFill(offset(support[i], -W), i % 2 ? 0 : Math.PI / 2, 2.5), "Support");
    }
    // 벽: 안쪽부터, 바깥 벽은 마지막
    const wallLoops = [];
    for (let k = 0; k < walls; k++) wallLoops.push(offset(m, -(W / 2 + k * W)));
    for (let k = walls - 1; k >= 1; k--) g.loops(wallLoops[k], "Inner wall");
    g.loops(wallLoops[0], "Outer wall");

    // 채움 영역
    const inf = offset(m, -(walls * W - W * 0.15));
    if (inf.length) {
      let aboveAll = i + 1 < L ? model[i + 1] : [];
      for (let k = 2; k <= topN && aboveAll.length; k++) aboveAll = i + k < L ? inter(aboveAll, model[i + k]) : [];
      let belowAll = i > 0 ? model[i - 1] : [];
      for (let k = 2; k <= botN && belowAll.length; k++) belowAll = i - k >= 0 ? inter(belowAll, model[i - k]) : [];
      const topR = diff(inf, aboveAll), botR = diff(inf, belowAll);
      const solid = union(topR, botR);
      const topSurf = dropTiny(diff(inf, i + 1 < L ? model[i + 1] : []), 0.3);
      const botSurf = i === 0 ? inf : dropTiny(diff(inf, model[i - 1]), 0.3);
      const internal = dropTiny(diff(solid, union(topSurf, botSurf)), 0.3);
      const sparse = dropTiny(diff(inf, solid), 0.3);
      const ang = i % 2 ? -Math.PI / 4 : Math.PI / 4;
      g.lines(scanFill(botSurf, ang, W), "Bottom surface");
      g.lines(scanFill(internal, ang, W), "Internal solid infill");
      if (density > 0) g.lines(scanFill(sparse, sparseAngle(i), W / density), "Sparse infill");
      if (i !== 0) g.lines(scanFill(diff(topSurf, botSurf), ang, W), "Top surface");
    }
    if (i % 10 === 0) progress(0.6 + 0.4 * i / L);
  }

  // 시간·재료 추정
  const mul = SPEED_MUL[o.quality] || 1;
  let sec = 0;
  for (const [k, len] of Object.entries(g.len)) sec += len / (k === "__first" ? 50 : (SPEED[k] || 200) * mul);
  sec = sec * 1.6 + g.travel / 500 + (L + raftN) * 0.6 + 90;  // 가감속·층 이동·시작 준비 대략 반영
  const grams = (g.volume / 1000) * (DENSITY[o.filament] || 1.26);
  return { gcode: g.out.join("\n"), time: fmtTime(sec), grams: Math.round(grams * 100) / 100, layers: L, layerHeight: String(lh) };
}

self.onmessage = (e) => {
  const { id, stl, opts } = e.data;
  try {
    let last = 0;
    const r = slice(stl, opts, (p) => { const now = Date.now(); if (now - last > 200) { last = now; self.postMessage({ id, progress: p }); } });
    self.postMessage({ id, ok: true, ...r });
  } catch (err) {
    self.postMessage({ id, ok: false, error: (err && err.message) || String(err) });
  }
};
