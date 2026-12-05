// 출력 실패 위험 분석 — 모델 모양 + 설정으로 "터질 확률"을 대략 추정한다.
// 숫자는 경험 규칙에 기반한 추정치(정확한 예측이 아님). 설정끼리 비교하고 위험한 곳을 찾는 용도.
import * as THREE from "three";

const OVERHANG_NZ = -0.71;   // 아랫면이 45°보다 더 눕혀 있으면 공중에 뜬 부분
const FLAT_NZ = -0.95;       // 거의 수평 천장 (다리처럼 걸치는 부분)

// root(모델)의 현재 놓인 상태 그대로 분석. reach = 바닥에서 서포트가 닿는지 광선으로 확인 (느림)
export function analyzeShape(root, { reach = true, samples = 160 } = {}) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const meshes = [];
  root.traverse((o) => { if (o.isMesh && o.visible) { meshes.push(o); box.union(new THREE.Box3().setFromObject(o, true)); } });
  const minZ = box.min.z;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), n = new THREE.Vector3();
  let total = 0, overhang = 0, flat = 0, contact = 0;
  const cMin = new THREE.Vector2(Infinity, Infinity), cMax = new THREE.Vector2(-Infinity, -Infinity);
  const ovTris = [];
  for (const o of meshes) {
    const pos = o.geometry.attributes.position, idx = o.geometry.index, m = o.matrixWorld;
    const count = idx ? idx.count : pos.count;
    for (let k = 0; k + 2 < count; k += 3) {
      a.fromBufferAttribute(pos, idx ? idx.getX(k) : k).applyMatrix4(m);
      b.fromBufferAttribute(pos, idx ? idx.getX(k + 1) : k + 1).applyMatrix4(m);
      c.fromBufferAttribute(pos, idx ? idx.getX(k + 2) : k + 2).applyMatrix4(m);
      n.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a));
      const len = n.length();
      if (len < 1e-12) continue;
      const area = len / 2, nz = n.z / len;
      total += area;
      const lo = Math.min(a.z, b.z, c.z) - minZ, hi = Math.max(a.z, b.z, c.z) - minZ;
      if (nz < -0.98 && hi < 0.3) {                       // 바닥에 닿는 면
        contact += area;
        cMin.set(Math.min(cMin.x, a.x, b.x, c.x), Math.min(cMin.y, a.y, b.y, c.y));
        cMax.set(Math.max(cMax.x, a.x, b.x, c.x), Math.max(cMax.y, a.y, b.y, c.y));
      } else if (nz < OVERHANG_NZ && lo > 0.4) {          // 공중에 뜬 아랫면
        overhang += area;
        if (nz < FLAT_NZ) flat += area;
        ovTris.push({ x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3, z: (a.z + b.z + c.z) / 3, area });
      }
    }
  }
  // 바닥에서만 서포트로 받칠 수 있는 비율: 뜬 면 아래로 광선을 쏴서 모델에 막히지 않으면 닿음
  let reachRatio = null;
  if (reach && ovTris.length) {
    ovTris.sort((p, q) => q.area - p.area);
    const step = Math.max(1, Math.floor(ovTris.length / samples));
    const ray = new THREE.Raycaster();
    const down = new THREE.Vector3(0, 0, -1);
    let ok = 0, all = 0;
    for (let i = 0; i < ovTris.length; i += step) {
      const t = ovTris[i];
      ray.set(new THREE.Vector3(t.x, t.y, t.z - 0.05), down);
      ray.far = Math.max(0, t.z - minZ - 0.3);
      const hit = ray.intersectObjects(meshes, false).length > 0;
      all += t.area; if (!hit) ok += t.area;
    }
    reachRatio = all ? ok / all : 1;
  }
  const size = box.getSize(new THREE.Vector3());
  const contactSize = contact > 0 ? { x: cMax.x - cMin.x, y: cMax.y - cMin.y } : { x: 0, y: 0 };
  return { total, overhang, flat, contact, contactSize, size, reach: reachRatio };
}

// 설정 o = { quality, strength, support, filament, plate, adhesion }
export function riskOf(sh, o) {
  const F = [];
  const add = (id, label, r, tip) => { if (r > 0.005) F.push({ id, label, r: Math.min(0.9, r), tip }); };

  // 1) 공중에 뜬 부분
  if (sh.overhang > 20) {
    const s = Math.max(Math.min(1, sh.overhang / 400), Math.min(1, sh.flat / 150));
    const reach = sh.reach == null ? 0.5 : sh.reach;
    const r = o.support === "none" ? 0.08 + 0.62 * s
      : o.support === "plate" ? 0.03 + 0.6 * s * (1 - reach)
      : 0.02 + 0.04 * s;
    add("overhang", "공중에 뜬 부분이 처지거나 무너짐", r,
      o.support === "none" ? "서포트를 켜거나 뜬 부분이 적게 눕혀 놓기" : o.support === "plate" ? "모델 위에 얹히는 뜬 부분은 [필요한 곳 전부]가 필요" : "");
  }
  // 2) 바닥에서 떨어짐 · 넘어짐
  const acArea = Math.max(sh.contact, 0.01);
  const slender = sh.size.z / Math.sqrt(acArea);
  let st = 0;
  if (slender > 2.5) st += Math.min(0.55, 0.07 * (slender - 2.5));
  if (acArea < 30) st += 0.18 * (1 - acArea / 30);
  st *= o.adhesion === "brim" ? 0.35 : o.adhesion === "auto" ? 0.75 : 1.15;
  const raft = Number(o.raft || 0);
  if (raft) st *= raft >= 5 ? 0.3 : 0.4;                       // 래프트: 넓은 받침 위에 올라가서 잘 붙음
  add("stick", "바닥에서 떨어지거나 넘어짐", st, acArea < 30 ? "바닥에 닿는 면이 너무 작아요 — 넓은 면이 아래로 가게, 또는 래프트" : "브림(바닥 테두리)이나 래프트 켜기");
  // 3) 뒤틀림 (큰 바닥)
  const L = Math.max(sh.contactSize.x, sh.contactSize.y);
  if (L > 100) {
    let r = 0.03 + 0.0012 * (L - 100);
    if (o.filament === "PETG") r *= 0.8;
    if (o.adhesion === "brim") r *= 0.5; else if (o.adhesion === "auto") r *= 0.8;
    if (Number(o.raft || 0)) r *= 0.6;
    add("warp", "큰 바닥의 모서리가 들뜸(뒤틀림)", r, "브림이나 래프트 켜기, 판을 깨끗이 닦기");
  }
  // 4) PETG + 스무스 판 = 너무 세게 붙어 판이 뜯길 수 있음
  if (o.filament === "PETG" && o.plate === "smooth") add("petgSmooth", "PETG가 스무스 판에 너무 세게 붙음", 0.12, "텍스처 PEI를 쓰거나 풀(접착제)을 바르기");
  // 5) 작은 모델을 빠르게
  const maxDim = Math.max(sh.size.x, sh.size.y, sh.size.z);
  if (maxDim < 25 && o.quality === "fast") add("tiny", "작은 모델을 빠르게 → 모양이 뭉개짐", 0.08 + 0.004 * (25 - maxDim), "품질 [보통] 이상");
  // 6) 가늘고 높은데 약하게
  if (slender > 4 && o.strength === "low") add("weak", "가늘고 약해서 부러질 수 있음", 0.06, "튼튼함 [보통] 이상");

  F.sort((p, q) => q.r - p.r);
  const total = 1 - F.reduce((acc, f) => acc * (1 - f.r), 1);
  return { total, factors: F };
}

export const riskLevel = (t) => (t < 0.1 ? { name: "낮음", cls: "low" } : t < 0.25 ? { name: "보통", cls: "mid" } : { name: "높음", cls: "high" });
export const pct = (t) => `${Math.round(t * 100)}%`;

// ---------- 타협: 요청과 안전 사이에서 가장 좋은 조합 찾기 ----------
const CHOICES = {
  support: ["none", "plate", "auto"],
  adhesion: ["auto", "brim", "none"],
  plate: ["textured", "smooth", "cool"],
  quality: ["fast", "normal", "fine"],
  strength: ["low", "mid", "high"],
  raft: ["0", "3", "5"],
};
// 사용자가 말한 값에서 벗어날 때의 "부담" (클수록 잘 안 바꿈)
const ORDER = { quality: ["fast", "normal", "fine"], strength: ["low", "mid", "high"] };
function deviation(key, from, to) {
  if (from === to) return 0;
  if (ORDER[key]) return Math.abs(ORDER[key].indexOf(from) - ORDER[key].indexOf(to)) === 1 ? 0.12 : 0.3;
  if (key === "support") return (from === "none" && to === "plate") || (from === "plate" && to === "none") ? 0.08 : from === "plate" || to === "plate" ? 0.05 : 0.15;
  if (key === "adhesion") return to === "auto" || from === "auto" ? 0.05 : 0.12;
  if (key === "raft") return from === "0" || to === "0" ? 0.1 : 0.04;
  return 0.1;
}
// 설정 자체의 부담 (위험이 같으면 간단한 쪽: 서포트·브림은 시간·뒷정리가 늘어남)
const SIDE = { support: { none: 0, plate: 0.012, auto: 0.022 }, adhesion: { auto: 0, none: 0.002, brim: 0.008 },
  raft: { 0: 0, 3: 0.025, 5: 0.035 } };   // 래프트는 시간·재료가 늘고 바닥면이 거칠어져서 브림보다 부담이 큼

// 출력 시간 부담 (속도 우선에서 사용) — 대략적인 상대값
const TIME = { quality: { fast: 0, normal: 0.12, fine: 0.34 }, strength: { low: 0, mid: 0.05, high: 0.13 },
  support: { none: 0, plate: 0.05, auto: 0.08 }, raft: { 0: 0, 3: 0.06, 5: 0.09 }, adhesion: { auto: 0, none: 0, brim: 0.01 } };

// shapes: [{ shape, rotCost, label }] (방향 후보), base = 지금 설정, req = 사용자가 말한 값들
// policy: literal (내 말대로) | balance (균형) | safe (안전 우선) | speed (속도 우선: 실패만 크게 안 나면 가장 빨리)
export function compromise(shapes, base, req, policy) {
  const devMul = policy === "safe" ? 0.06 : 1;
  const speed = policy === "speed";
  const keys = Object.keys(CHOICES);
  let best = null;
  const combos = [];
  (function rec(i, cur) {
    if (i === keys.length) { combos.push({ ...cur }); return; }
    const k = keys[i];
    const fixed = policy === "literal" && k in req;
    const opts = fixed ? [req[k]] : CHOICES[k];
    for (const v of opts) { cur[k] = v; rec(i + 1, cur); }
  })(0, { filament: req.filament || base.filament });
  for (const s of shapes) {
    for (const c of combos) {
      const r = riskOf(s.shape, c);
      let cost = (speed ? 0.6 : 1) * r.total + s.rotCost;
      if (speed) cost += 0.0006 * s.shape.size.z;               // 낮게 놓을수록 층이 적어 빠름
      for (const k of keys) {
        cost += (SIDE[k] ? SIDE[k][c[k]] : 0);
        if (speed && TIME[k]) cost += TIME[k][c[k]];
        if (k in req) cost += devMul * deviation(k, req[k], c[k]);
        else if (c[k] !== base[k]) cost += k === "support" || k === "adhesion" ? 0.01 : k === "plate" ? 0.03 : 0.05;
      }
      if (!best || cost < best.cost - 1e-9) best = { cost, opts: { ...base, ...c }, risk: r, shapeIdx: shapes.indexOf(s) };
    }
  }
  return best;
}
