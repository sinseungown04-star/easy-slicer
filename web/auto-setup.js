// 자동 설정 — 사용자가 적은 문장(한국어)을 읽어서 설정·크기·방향으로 바꿔준다.
// 인터넷·AI 서비스 없이 이 컴퓨터 안에서 규칙(낱말 사전)으로 해석한다.

// ---------- 표시용 이름 ----------
export const NAMES = {
  quality: { fast: "빠르게 (0.28mm)", normal: "보통 (0.20mm)", fine: "정밀하게 (0.12mm)" },
  strength: { low: "가볍게 (벽2 · 채움10%)", mid: "보통 (벽3 · 채움15%)", high: "튼튼하게 (벽4 · 채움30%)" },
  support: { none: "없음", plate: "바닥에서만", auto: "필요한 곳 전부" },
  filament: { PLA: "PLA", PLA_Matte: "PLA 매트", PETG: "PETG" },
  plate: { textured: "텍스처 PEI", smooth: "스무스 PEI", cool: "쿨 플레이트" },
  adhesion: { auto: "자동", brim: "항상", none: "안 함" },
  raft: { 0: "안 함", 3: "깔기 (3층)", 5: "두껍게 (5층)" },
};
export const KEY_NAMES = { quality: "품질", strength: "튼튼함", support: "서포트", raft: "래프트", filament: "재료", plate: "플레이트", adhesion: "브림" };

// ---------- 낱말 사전 (띄어쓰기를 지운 문장에서 찾음) ----------
// 문자열 = 그대로 포함되면 맞음, 정규식 = 패턴
const DICT = {
  quality: {
    fine: ["정밀", "꼼꼼", "매끄", "매끈", "깔끔", "고품질", "퀄리티", "디테일", "세밀", "섬세", "예쁘", "예쁜", "이쁘", "이쁜",
      "곱게", "정교", "고해상", "피규어", "선물", "결이좋", "결좋", "줄안보", "층안보", "레이어안보", "잘나오", "완성도", "고급"],
    fast: ["빨리", "빠르", "빠른", "급해", "급하", "급한", "시간없", "시간이없", "금방", "짧게", "얼른", "후딱", "테스트",
      "시제품", "프로토", "대충", "초안", "확인용", "연습", "간단히"],
    normal: ["적당", "무난", "보통품질", "품질보통", "중간품질"],
  },
  strength: {
    high: ["튼튼", "단단", /(?<![에])강하/, /(?<![에])강한/, /(?<![에])강도/, /(?<![에])강하게/, "견고", "내구", "튼실", "하중", "버티", "힘받",
      "부러지지", "깨지지", "안부러", "안깨", "기능성", "부품", "실용", "공구", "브라켓", "거치대", "고리", "후크", "조립", "오래쓰", "매일쓰"],
    low: ["가볍", "가벼", "아끼", "아껴", "절약", "재료적게", "필라멘트적게", "싸게", "저렴", "장식", "관상", "모형", "시제품",
      "테스트", "대충", "확인용", "연습"],
    mid: ["적당히튼튼", "보통강도", "강도보통", "중간강도"],
  },
  support: {
    none: [/(서포트|써포트|지지대|받침대?)(는|도|가|를|을)?(없|빼|안|말|필요없|x)/, /(없이|빼고|말고|안쓰고).{0,2}(서포트|써포트|지지대)/, "노서포트", "nosupport"],
    plate: ["바닥에서만", "바닥만", "바닥서포트", "바닥에만"],
    auto: ["서포트", "써포트", "지지대", "받침", "공중", "떠있", "뜬부분", "뜬곳", "돌출", "오버행", "튀어나", "처지", "쳐지"],
  },
  filament: {
    PLA_Matte: ["매트", "무광", "광택없", "반짝이지않", "무광택", "matte"],
    PETG: ["petg", "펫지", "피이티지", "야외", "밖에둘", "밖에서", "바깥", "햇빛", "햇볕", "자외선", "열에강", "더위", "뜨거", "고온", "차안",
      "차량", "여름", "물에", "방수", "식기", "유연", "충격"],
    PLA: [/pla(?!매트|matte|te)/, "일반재료", "기본재료"],
  },
  plate: {
    smooth: ["스무스", "smooth", "바닥면매끈", "바닥매끈", "유광바닥", "바닥을매끈", "바닥면을매끈"],
    cool: ["쿨플레이트", "coolplate"],
    textured: ["텍스처", "텍스쳐", "textured", "오돌"],
  },
  raft: {
    0: [/(래프트|라프트|raft)(는|도|가|를|을)?(없|빼|안|말|필요없|x)/, /(없이|빼고|말고).{0,2}(래프트|라프트|raft)/],
    5: [/(래프트|라프트|raft).{0,4}(두껍|두툼|많이|5층|다섯)/, /(두껍|두툼)게?.{0,3}(래프트|라프트|깔)/],
    3: ["래프트", "라프트", "raft", "밑에깔", "아래에깔", "아래깔", "바닥에깔", "밑에레이어", "아래레이어", "받침층", "밑판"],
  },
  adhesion: {
    none: [/브림(은|도|을|를)?(없|빼|안|말|필요없|x)/, /(없이|빼고|말고).{0,2}브림/],
    brim: ["브림", "brim", "잘붙", "안떨어", "떨어지지", "들뜨", "들뜸", "휘어", "휨", "뒤틀", "와핑", "warp", "넘어지지"],
  },
};
// "~할 필요 없어", "~안 해도 돼" 같은 부정 → 반대쪽으로
const NEG_AFTER = /^.{0,5}(필요없|필요는없|필요가없|안해도|않아도|상관없|괜찮|없어도|신경안|신경쓰지)/;
const OPPOSITE = {
  quality: { fine: "fast", fast: "fine" },
  strength: { high: "low", low: "high" },
};

function findAll(ts, word) {
  const hits = [];
  if (typeof word === "string") {
    let i = ts.indexOf(word);
    while (i >= 0) { hits.push({ i, len: word.length, text: word }); i = ts.indexOf(word, i + word.length); }
  } else {
    const re = new RegExp(word.source, "g");
    let m;
    while ((m = re.exec(ts))) { hits.push({ i: m.index, len: m[0].length, text: m[0] }); if (!m[0].length) re.lastIndex++; }
  }
  return hits;
}

// 한 항목(예: 품질)에 대해 어느 값이 몇 번 언급됐는지 센다
function scoreKey(ts, key) {
  const score = {}, why = {};
  const used = []; // 이미 다른 낱말에 쓰인 글자 범위 (예: "서포트없이"의 "서포트"를 또 세지 않음)
  const overlaps = (h) => used.some((u) => h.i < u.i + u.len && u.i < h.i + h.len);
  // 숫자 이름(래프트 0/3/5)은 객체 순서가 바뀌므로 "없이 → 두껍게 → 그냥" 순서로 직접 지정
  const order = key === "raft" ? ["0", "5", "3"] : Object.keys(DICT[key]);
  for (const val of order) {
    const words = DICT[key][val];
    for (const w of words) {
      for (const h of findAll(ts, w)) {
        if (overlaps(h)) continue;
        used.push(h);
        let target = val;
        const negated = NEG_AFTER.test(ts.slice(h.i + h.len));
        if (negated) { target = OPPOSITE[key] && OPPOSITE[key][val]; if (!target) continue; }
        score[target] = (score[target] || 0) + 1;
        if (!why[target]) why[target] = `‘${h.text}’` + (negated ? " → 필요 없다고 해서" : "");
      }
    }
  }
  return { score, why };
}

// ---------- 숫자 (크기) ----------
const KNUM = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5 };
function toMM(n, u, notes) {
  u = (u || "").trim();
  if (/^(mm|밀리|미리)/.test(u)) return n;
  if (/^(cm|센치|센티|씨엠)/.test(u)) return n * 10;
  if (/^(m|미터)$/.test(u)) return n * 1000;
  if (/^(inch|인치)/.test(u)) return n * 25.4;
  // 단위가 없으면: 25.6 이하면 cm, 그보다 크면 mm 로 봄
  const mm = n <= 25.6 ? n * 10 : n;
  notes.push(`단위가 없어서 ${n}${n <= 25.6 ? "cm" : "mm"}로 봤어요`);
  return mm;
}

function parseSize(t, notes) {
  // t = 소문자, 띄어쓰기 유지
  const UNIT = "(mm|cm|센치미터|센티미터|센치|센티|씨엠|밀리미터|밀리|미리|인치|inch|m(?![a-z])|미터)?";
  const NUM = "(\\d+(?:\\.\\d+)?)";
  const axisWords = [
    ["z", "높이|키(?!링)|z축|z"], ["y", "세로|깊이|y축|y"], ["x", "가로|폭|너비|x축|x"], ["long", "길이|크기|사이즈|긴\\s*쪽|긴\\s*변|최대\\s*길이"],
  ];
  const sizes = [];
  for (const [axis, words] of axisWords) {
    const re = new RegExp(`(?<![a-z])(${words})\\s*(만|는|를|을|가|이|은)?\\s*${NUM}\\s*${UNIT}(?!\\s*(배|%|퍼센트|프로|\\d|\\.))\\s*(만)?`, "g");
    let m;
    while ((m = re.exec(t))) {
      const mm = toMM(Number(m[3]), m[4], notes);
      const only = m[2] === "만" || m[6] === "만" || /^\s*(으로|로)?\s*만/.test(t.slice(m.index + m[0].length));
      sizes.push({ axis, mm, only, at: m.index, end: m.index + m[0].length });
    }
  }
  // 축 이름 없이 "10cm로" → 가장 긴 쪽
  const reLoose = new RegExp(`${NUM}\\s*(mm|cm|센치미터|센티미터|센치|센티|씨엠|밀리미터|밀리|미리|인치|inch)`, "g");
  let m;
  while ((m = reLoose.exec(t))) {
    if (sizes.some((s) => m.index >= s.at && m.index < s.end)) continue;
    sizes.push({ axis: "long", mm: toMM(Number(m[1]), m[2], notes), only: false });
  }

  let factor = null, fit = false;
  const mul = t.match(/(\d+(?:\.\d+)?)\s*배/) || t.match(/(한|두|세|네|다섯)\s*배/);
  if (mul) factor = KNUM[mul[1]] || Number(mul[1]);
  if (/절반|반으로|반\s*크기|반만/.test(t)) factor = 0.5;
  const pct = [...t.matchAll(/(\d+(?:\.\d+)?)\s*(%|퍼센트|프로)/g)].filter((p) => !/(채움|인필|infill|내부|속)\s*\S{0,3}\s*$/.test(t.slice(0, p.index)));
  if (pct.length) factor = Number(pct[0][1]) / 100;
  if (/조금\s*(더\s*)?크게|약간\s*크게|살짝\s*크게/.test(t)) factor = 1.2;
  if (/조금\s*(더\s*)?작게|약간\s*작게|살짝\s*작게/.test(t)) factor = 0.8;
  if (/최대한\s*크게|제일\s*크게|가장\s*크게|베드\s*(에\s*)?(가득|꽉)|꽉\s*차게|최대\s*크기/.test(t)) fit = true;

  // 채움(인필) %
  let infill = null;
  const inf = t.match(/(채움|인필|infill|내부|속)\S{0,3}\s*(\d+)\s*(%|퍼센트|프로)/);
  if (inf) infill = Number(inf[2]);
  return { sizes, factor, fit, infill };
}

// ---------- 문장 해석 ----------
export function parsePrompt(text) {
  const t = text.toLowerCase();
  const ts = t.replace(/\s+/g, "");
  const out = { opts: {}, why: {}, notes: [], size: null, orient: null, center: false, mentioned: new Set() };

  for (const key of Object.keys(DICT)) {
    const { score, why } = scoreKey(ts, key);
    const vals = Object.keys(score);
    if (!vals.length) continue;
    out.mentioned.add(key);
    let pick;
    if (key === "support") pick = score.none ? "none" : score.plate ? "plate" : "auto";       // "없이"가 가장 확실
    else if (key === "adhesion") pick = score.none ? "none" : "brim";
    else if (key === "raft") pick = score["0"] ? "0" : score["5"] ? "5" : "3";
    else if (key === "filament") pick = score.PLA_Matte ? "PLA_Matte" : score.PETG ? "PETG" : "PLA";
    else if (key === "quality" && score.fine && score.fast) { pick = "normal"; out.why[key] = `${why.fine} + ${why.fast} → 둘 다 원해서 중간으로`; }
    else if (key === "strength" && score.high && score.low) {
      // 튼튼함을 따로 말했으면 튼튼함 우선, "테스트/시제품"처럼 품질 낱말과 겹치는 것만 있으면 중간
      pick = score.high >= score.low ? "high" : "mid";
      out.why[key] = `${why.high} + ${why.low}`;
    } else pick = vals.sort((a, b) => score[b] - score[a])[0];
    out.opts[key] = pick;
    if (key === "support" && pick === "none") out.why[key] = "‘서포트 없이’";
    if (key === "adhesion" && pick === "none") out.why[key] = "‘브림 없이’";
    if (key === "raft" && pick === "0") out.why[key] = "‘래프트 없이’";
    if (!out.why[key]) out.why[key] = why[pick];
  }

  const size = parseSize(t, out.notes);
  if (size.infill != null && !out.mentioned.has("strength")) {
    out.opts.strength = size.infill <= 12 ? "low" : size.infill <= 22 ? "mid" : "high";
    out.why.strength = `채움 ${size.infill}% → 가장 가까운 단계`;
    out.mentioned.add("strength");
  }
  if (size.sizes.length || size.factor || size.fit) out.size = size;

  if (/눕혀|눕게|누워|누운|뉘어|납작|낮게\s*놓|넘어뜨/.test(ts)) out.orient = "flat";
  else if (/세워|세운|세우|서\s*있|서있|똑바로|높게\s*세/.test(ts)) out.orient = "upright";
  if (/가운데|중앙|중간에\s*놓|가운데로/.test(ts)) out.center = true;
  // "알아서 / 안전하게 / 실패 없게" → 이번에는 안전 우선으로
  if (/알아서|안전하게|안전하|실패없|실패안|실패하지|안터지|안망|망하지|망치지|무조건성공|성공하게|확실하게/.test(ts)) out.safety = true;
  return out;
}
