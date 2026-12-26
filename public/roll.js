// 무작위 모습. 글자 열다섯 자에 유리구슬 하나와 떡 하나를 함께 적는다. 서버와 화면이 같이 쓴다.
// r, 구슬 무늬 한 자, 구슬 색 셋(세 자씩), 떡 종류 한 자, 떡의 색 셋(한 자씩)
export const SEED = /^r[0-9a-z][0-9a-f]{9}[0-9a-z][A-Za-z]{3}$/;
const ABC = '0123456789abcdefghijklmnopqrstuvwxyz', { min, max, cos, sin, PI, round } = Math;

// 구슬 무늬. 차례가 글자에 묶여 있으므로 새 무늬는 끝에만 붙인다.
export const MARBLES = ['swirl', 'vane', 'lace', 'band', 'helix', 'agate', 'beads', 'candy', 'aurora', 'cloud', 'speck', 'dot', 'net', 'drill', 'confetti', 'orbit', 'stack', 'bubble', 'foil', 'full'];

// 떡에 실제로 쓰는 재료의 색
export const FOOD = {
  w: 'f8f3ea', s: '86964f', d: '6f8142', h: 'e9b650', c: 'f3d47c', p: 'f1bcbc', r: 'e59aa2', y: 'a98cb4', u: 'c08a62', o: 'e6cfa6', j: 'c8883e', t: 'b06f30', b: 'a4602c', // 흰쌀, 쑥, 진한 쑥, 호박, 치자, 분홍, 오미자, 자색고구마, 수수, 찹쌀, 조청, 진한 조청, 약식
  K: 'f6d29a', P: '63403a', C: 'f0cd7c', B: '4a4244', N: 'efdd9f', G: 'a3ad62', S: 'e4cb9a', W: 'f6efe2', // 콩가루, 팥, 카스테라, 흑임자, 녹두, 쑥가루, 참깨, 코코넛
  e: '3a2a30', D: '8c3029', L: '5d7a35', M: '486a34', Q: 'c98836', Z: 'e0b35c', // 검은콩, 대추, 잎, 진한 잎, 호박, 밤
  F: 'd9527f', A: '9c2f2a', Y: 'e9bb45', V: '9a6fb0', E: 'f1a58c', // 꽃: 진달래, 대추, 국화, 제비꽃, 살구
};
// 떡 종류와 거기에 어울리는 재료. 차례가 글자에 묶여 있다.
export const RICE = [
  ['injeolmi', 'w', 'KKKCGN', 'w'], ['chapssal', 'wwpsyo', 'P', 'w'], ['songpyeon', 'wspycr', '=', 'w'], ['wheel', 'wdpcsy', '=', 'w'], ['bloom', 'wdpcry', '=', 'w'], ['lattice', 'wdphsy', '=', 'w'],
  ['rainbow', 'prcyh', 'schyp', 'cshpy'], ['siru', 'wwshp', 'PPNK', 'w'], ['seolgi', 'wwpcsyh', 'w', 'AFYVE'], ['kong', 'wwsph', 'eeDZ', 'w'], ['gyeongdan', 'w', 'KCPGNW', 'w'], ['sesame', 'o', 'SSB', 'w'],
  ['juak', 'jjt', 'w', 'AFYE'], ['leaf', 'wwpc', 'LM', 'w'], ['jeung', 'wpcrysh', 'w', 'AFYVE'], ['garae', 'w', 'w', 'w'], ['yaksik', 'bbt', 'Z', 'w'], ['mixed', 'wwsp', 'e', 'w'], ['hwajeon', 'wwpcs', 'w', 'FFYVE'], ['pumpkin', 'h', 'Q', 'w'],
];

export const line = h => [0, 2, 4].map(i => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
// 밝기, 짙기, 빛깔(도)로 색을 만든다. 화면에 없는 색이면 짙기를 낮춘다
function lch(L, C, h) {
  for (; ; C -= .008) {
    const a = max(0, C) * cos(h * PI / 180), b = max(0, C) * sin(h * PI / 180), l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
    const v = [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s];
    if (C <= 0 || v.every(x => x > -.002 && x < 1.002)) return v.map(x => round(max(0, min(1, x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055)) * 15).toString(16)).join('');
  }
}
const angle = h => ((h % 360) + 360) % 360;
// 노랑과 갈색은 어두우면 탁해 보이므로 밝게만 쓴다
const tint = (h, L, C) => { h = angle(h); if (h > 20 && h < 125) { L = max(L, h < 45 ? .62 : h < 75 ? .72 : .82); C = max(C, h < 45 ? .13 : .11); } return lch(L, C, h); };
const PLANS = [ // 서로 어울리는 색 셋
  (h, u) => [tint(h, .60, .17), tint(h + 24 + 22 * u, .80, .11), tint(h - 20, .40, .13)],
  (h, u) => [tint(h, .62, .17), tint(h + 165 + 30 * u, .72, .15), tint(h + 8, .92, .04)],
  (h, u) => [tint(h, .66, .15), tint(h + 120, .74, .13), tint(h + 240, .62 + .1 * u, .14)],
  (h, u) => [tint(h, .84, .08), tint(h + 40 + 40 * u, .86, .08), tint(h + 200, .66, .14)],
  (h, u) => [tint(h, .42, .13), tint(h + 30, .72, .14), tint(70 + 20 * u, .84, .13)],
  (h, u) => [tint(h, .58, .19), tint(h, .93, .03), tint(h + 150 + 60 * u, .44, .11)],
  (h, u) => [tint(h, .74, .14), tint(h + 60, .70, .15), tint(h - 60 * (.5 + u), .55, .17)],
];
// 여럿을 한꺼번에. 무늬와 떡 종류가 겹치지 않게 뽑는다
export function rolls(n) { const L = []; for (let i = 0; L.length < n && i < 4000; i++) { const r = roll(); if (!L.some(x => x[1] === r[1] || x[11] === r[11])) L.push(r); } return L; }
export function roll(rand = Math.random) {
  const one = l => l[rand() * l.length | 0], m = rand() * MARBLES.length | 0, k = rand() * RICE.length | 0, [, a, b, c] = RICE[k], A = one(a); let B = b === '=' ? A : one(b), C = one(c);
  if (RICE[k][0] === 'rainbow') { while (B === A) B = one(b); while (C === A || C === B) C = one(c); }
  return `r${ABC[m]}${one(PLANS)(rand() * 360, rand()).join('')}${ABC[k]}${A}${B}${C}`;
}
// 적어 둔 것을 푼다. kind는 g 유리구슬, t 떡
export function read(seed, kind) {
  if (!SEED.test(seed)) return null;
  if (kind === 'g') { const n = MARBLES[ABC.indexOf(seed[1])]; return n ? { name: `m_${n}`, inks: [2, 5, 8].map(i => line([...seed.slice(i, i + 3)].map(x => x + x).join(''))) } : null; }
  const n = RICE[ABC.indexOf(seed[11])]?.[0], inks = [...seed.slice(12)].map(x => FOOD[x]); return n && inks.every(Boolean) ? { name: `r_${n}`, inks: inks.map(line) } : null;
}
