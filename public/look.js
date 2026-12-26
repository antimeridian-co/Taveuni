// 무작위 모습을 그린다. 미리 그려 둔 재료 그림(mix)에 고른 색을 넣는다.
// 재료 그림은 네 칸이다. 위 왼쪽부터 색 자리 하나, 둘, 셋이 보이는 만큼, 마지막은 빛과 정해진 색.
import { version } from './cast.js';
import { read } from './roll.js';

const { max, min, log2, round } = Math, LIN = Float32Array.from({ length: 256 }, (_, i) => 2 * (i / 255) ** 2.2), GAM = Uint8ClampedArray.from({ length: 4097 }, (_, i) => { const v = i / 4096; return round(255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055)); });
const gam = v => GAM[v <= 0 ? 0 : v >= 1 ? 4096 : v * 4096 | 0];
// 유리의 밝고 어두움. 밝은 빛이 하얗게 날아가지 않게 누른다
const LOG = Float32Array.from({ length: 1025 }, (_, i) => { const x = i / 1024, a = x * x, b = a * a; return 15.5 * b * a - 40.14 * b * x + 31.96 * b - 6.868 * a * x + .4298 * a + .1191 * x - .00232; }), curve = v => { const x = (log2(max(v, 1e-6)) + 12.47393) / 16.5; return LOG[x <= 0 ? 0 : x >= 1 ? 1024 : x * 1024 | 0]; };
function glass(r, g, b, D, i) {
  const x = curve(.8424791 * r + .0784336 * g + .0792237 * b), y = curve(.0423282 * r + .8784686 * g + .0791661 * b), z = curve(.0423757 * r + .0784336 * g + .879143 * b);
  let R = 1.196879 * x - .0980209 * y - .0990297 * z, G = -.0528969 * x + 1.1519031 * y - .0989612 * z, B = -.0529716 * x - .0980435 * y + 1.1510737 * z; const l = .2126 * R + .7152 * G + .0722 * B, up = v => { v = l + (v - l) * 1.22; return 255 * max(0, v) ** 1.12; };
  D[i] = up(R); D[i + 1] = up(G); D[i + 2] = up(B);
}
function food(r, g, b, D, i) {
  r *= .946; g *= .946; b *= .946;
  const x = min(r, g, b), o = x < .08 ? x - 6.25 * x * x : .04; r -= o; g -= o; b -= o; const p = max(r, g, b);
  if (p > .76) { const n = 1 - .0576 / (p + .24 - .76), k = n / p, q = 1 - 1 / (.15 * (p - n) + 1); r = r * k * (1 - q) + n * q; g = g * k * (1 - q) + n * q; b = b * k * (1 - q) + n * q; }
  D[i] = gam(r); D[i + 1] = gam(g); D[i + 2] = gam(b);
}
const load = async f => { const r = await fetch(`/mix/${f}.webp?${version}`); if (!r.ok) throw new Error(f); return createImageBitmap(await r.blob()); }, rest = () => new Promise(ok => setTimeout(ok));
// name은 r…_g, r…_t, r…_g-turn. 도는 그림은 한 번 만들면 이 기기에 넣어 두고 다시 쓴다.
export async function draw(name) {
  const [, seed, kind, turn = ''] = name.match(/^(\w+)_([gt])(-turn)?$/) ?? [], l = seed && read(seed, kind); if (!l) throw new Error(name);
  const key = `/look/${version}/${name}`, box = turn && globalThis.caches ? await caches.open('look').catch(() => null) : null, had = await box?.match(key); if (had) return createImageBitmap(await had.blob());
  const src = await load(l.name + turn), W = src.width / 2, H = src.height / 2, step = turn ? 80 : H, cv = new OffscreenCanvas(W, H), out = cv.getContext('2d'), way = kind === 'g' ? glass : food, [A, B, C] = l.inks, tmp = new OffscreenCanvas(src.width, step * 2).getContext('2d', { willReadFrequently: true });
  // 한꺼번에 하면 화면이 멈칫하므로 띠로 나누어 칠한다
  for (let y0 = 0; y0 < H; y0 += step) {
    const h = min(step, H - y0); tmp.clearRect(0, 0, src.width, step * 2); tmp.drawImage(src, 0, y0, src.width, h, 0, 0, src.width, h); tmp.drawImage(src, 0, H + y0, src.width, h, 0, step, src.width, h);
    const S = tmp.getImageData(0, 0, src.width, step + h).data, img = out.createImageData(W, h), D = img.data, row = src.width * 4, low = step * row;
    for (let y = 0; y < h; y++) for (let x = 0, i = y * W * 4, p = y * row, q = p + W * 4, u = p + low, v = u + W * 4; x < W; x++, i += 4, p += 4, q += 4, u += 4, v += 4) {
      const a = S[p + 3]; if (!a) continue; const m = LIN[S[p]], n = LIN[S[q]], o = LIN[S[u]];
      way(LIN[S[v]] + m * A[0] + n * B[0] + o * C[0], LIN[S[v + 1]] + m * A[1] + n * B[1] + o * C[1], LIN[S[v + 2]] + m * A[2] + n * B[2] + o * C[2], D, i); D[i + 3] = a;
    }
    out.putImageData(img, 0, y0); if (turn) await rest();
  }
  src.close(); if (box) cv.convertToBlob({ type: 'image/webp', quality: .86 }).then(b => box.put(key, new Response(b))).catch(() => { /* 넣어 두지 못하면 다음에 다시 만든다 */ });
  return createImageBitmap(cv);
}
