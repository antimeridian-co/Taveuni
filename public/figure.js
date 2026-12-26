// 캐릭터. 몸은 미리 그려 둔 그림이고, 눈과 움직임은 화면에서 만든다.
// <ai-figure class="face busy" who="dev">: busy는 일하는 중, need는 사용자를 기다리는 중, big은 그림자까지 있는 큰 모습, play는 손으로 만질 수 있는 것.
// 유리구슬은 구르고 튀고, 떡은 늘어나고 출렁인다. 어느 쪽으로 보일지는 dress로 정한다.
import { cast, stock, version } from './cast.js';
import { SEED, read } from './roll.js';

const { sin, cos, abs, min, max, hypot, PI, random } = Math, mix = (a, b, k) => a + (b - a) * k, ease = x => { x = max(0, min(1, x)); return x * x * (3 - 2 * x); }, clamp = (v, m) => max(-m, min(m, v));
const calm = matchMedia('(prefers-reduced-motion: reduce)'), DOZE = 120e3;
const all = new Set(), art = {}, acts = {}, hand = { x: -1e4, y: -1e4, at: -1e4 };
let look = { all: 'g', who: {} }, used = performance.now(), clock = 0, woke = 0;
const wake = () => { const t = performance.now(); if (t - used > DOZE) { woke = t; } used = t; if (away) soon(); };
for (const t of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(t, wake, { passive: true, capture: true });
addEventListener('pointermove', e => { hand.x = e.clientX; hand.y = e.clientY; hand.at = performance.now(); soon(); }, { passive: true, capture: true });
document.documentElement.addEventListener('pointerleave', () => { hand.at = -1e4; });
for (const t of ['focus', 'blur', 'resize']) addEventListener(t, () => soon());

// 움직이는 것이 있을 때만 화면 속도대로 그린다. 일하는 얼굴은 1초에 30번, 쉬는 얼굴은 12번에서 20번까지 살핀다.
// 다른 창을 보고 있거나 5분 동안 쓰지 않으면 일하는 얼굴만 움직인다.
let slow = 0, turning = 0, nap = 0, away = false, lone = 0; // lone: 쉬는 얼굴이 혼자 움직인 때. 한 번에 하나만 움직인다
const soon = () => { if (!turning) { clearTimeout(nap); turning = requestAnimationFrame(frame); } };

// 유리구슬(g)과 떡(t). 사람마다 두 모습이 모두 있다.
export const kindOf = who => look.who[who] ?? look.all;
const skin = (who, kind) => { if (SEED.test(who)) return `${who}_${kind}`; const own = /^(me|mirror)/.test(who) ? 't' : 'g'; return kind === own ? who : `${who}_${kind}`; };
// 무작위 모습은 재료 그림의 크기와 눈 자리를 따른다
const bodyOf = (who, kind, name) => cast[name] ?? stock[read(who, kind)?.name];
export function dress(next) {
  const was = new Map([...all].map(f => [f, f.kind])); look = { all: next?.all === 't' ? 't' : 'g', who: next?.who ?? {} };
  for (const f of all) if (f.kind !== was.get(f)) f.change();
}
// 앱에서 생긴 일을 알린다. type 글을 쓰는 중, send 보냄, joy 끝남, sad 실패, no 되돌림
export const tell = (who, name) => { acts[who] = { name, t: performance.now() }; if (name !== 'type') for (const f of all) if (f.who === who) f.start(name); };
export const cheer = who => tell(who, 'joy');

// 그림은 처음 쓰일 때 한 번 읽는다. 도는 그림은 몸이 돌기 시작할 때 읽는다.
function picture(name) {
  if (!art[name] && name[0] === 'r' && !cast[name.replace('-turn', '')]) { art[name] = {}; import('./look.js').then(l => l.draw(name)).then(c => { art[name] = c; c.ready = true; for (const f of all) f.drawn = ''; soon(); }, () => setTimeout(() => delete art[name], 4000)); }
  if (!art[name]) { const i = art[name] = new Image(); i.src = `/cast/${name}.webp?${version}`; i.decode().then(() => { i.ready = true; for (const f of all) f.drawn = ''; soon(); }, () => setTimeout(() => delete art[name], 4000)); }
  return art[name].ready ? art[name] : null;
}

const LONG = { joy: 2600, sad: 2400, no: 900, send: 700, poke: 420, dizzy: 1700, hop: 620, spin: 1500, rock: 2200, wink: 420, peek: 2400, stretch: 2200, sag: 2600, wobble: 1100, drop: 900, wake: 900 };
const IDLE = { g: ['rock', 'spin', 'peek', 'wink', 'hop', 'peek'], t: ['stretch', 'sag', 'wobble', 'peek', 'wink', 'hop'] };

customElements.define('ai-figure', class extends HTMLElement {
  static observedAttributes = ['class', 'who', 'kind'];
  connectedCallback() {
    this.ariaHidden = 'true';
    this.seed ??= random() * 4000;
    // x, y는 제자리에서 벗어난 만큼(몸 너비가 1), s는 키의 늘어남, a는 속 무늬가 돈 만큼
    this.b ??= { x: 0, y: 0, vx: 0, vy: 0, s: 1, vs: 0, a: 0, va: 0, k: 0, vk: 0, gx: 0, gy: 0 };
    this.next ??= performance.now() + 3000 + random() * 9000;
    if (!this.cv) { this.append(this.cv = document.createElement('canvas')); this.addEventListener('pointerdown', this.grab); this.addEventListener('mousedown', e => { if (this.held) e.preventDefault(); }); }
    if (!all.has(this)) { all.add(this); if (this.big && !calm.matches) this.start('drop'); }
    this.paint(performance.now());
  }
  disconnectedCallback() { all.delete(this); }
  attributeChangedCallback() { this.who = this.getAttribute('who'); this.big = this.classList.contains('big'); this.play = this.big || this.classList.contains('play'); this.drawn = ''; soon(); }
  get kind() { return this.getAttribute('kind') ?? kindOf(this.who); }
  is() { return this.classList.contains('need') ? 'need' : this.classList.contains('busy') ? 'busy' : ''; }
  start(name) {
    const t = performance.now(), b = this.b, g = this.kind === 'g'; this.act = { name, t }; soon(); if (calm.matches) return;
    if (name === 'hop' || name === 'send') b.vy = -2.1; else if (name === 'joy') b.vy = -2.6; else if (name === 'spin') b.va = 1.1; else if (name === 'wobble') b.vk = 2.4;
    else if (name === 'poke') { if (g) { b.vy = -1.7; b.va = (random() < .5 ? -1 : 1) * .9; } else b.vs = -5.2; } else if (name === 'dizzy') { b.va = 2.6; b.vk = g ? 0 : 3; }
    else if (name === 'drop') { if (g) { b.x = -1.5; b.vx = 2.2; } else { b.y = -1; b.vy = 1; } } else if (name === 'wake') { b.vs = 2.4; b.vy = g ? -1.2 : 0; }
    if (name === 'spin' || name === 'dizzy') b.va *= this.seed % 2 < 1 ? 1 : -1;
  }
  change() { this.drawn = ''; soon(); if (calm.matches || !this.cv) return; this.b.s = .35; this.b.vs = 3; this.b.vy = -1.2; }
  // 손으로 누르고 끌고 놓기
  grab = e => {
    if (!this.play || e.button || calm.matches) return;
    const r = this.getBoundingClientRect(), W = r.width, x0 = e.clientX, y0 = e.clientY, bx = this.b.x, by = this.b.y; let moved = false, px = x0, py = y0, pt = performance.now(), vx = 0, vy = 0;
    this.held = { x: bx, y: by, press: 1 };
    const move = m => {
      const t = performance.now(), dt = max(8, t - pt) / 1000; vx = mix(vx, (m.clientX - px) / W / dt, .4); vy = mix(vy, (m.clientY - py) / W / dt, .4); px = m.clientX; py = m.clientY; pt = t;
      if (!moved && hypot(m.clientX - x0, m.clientY - y0) > 6) { moved = true; this.classList.add('held'); }
      if (moved) { const [l, r, top] = this.room ?? [-9, 9, -9]; this.held = { x: max(l, min(r, bx + (m.clientX - x0) / W)), y: max(top, by + (m.clientY - y0) / W), press: 0 }; }
    };
    const up = () => {
      for (const k of ['pointermove', 'pointerup', 'pointercancel']) removeEventListener(k, { pointermove: move, pointerup: up, pointercancel: up }[k]);
      this.held = null; this.classList.remove('held'); const t = performance.now();
      if (moved) { if (t - pt > 120) vx = vy = 0; const g = this.kind === 'g'; this.b.vx = clamp(vx, g ? 9 : 5); this.b.vy = clamp(vy, 7); if (g) this.free = t + min(2600, 500 + abs(vx) * 420); const stop = q => { q.preventDefault(); q.stopPropagation(); }; addEventListener('click', stop, true); setTimeout(() => removeEventListener('click', stop, true), 60); return; }
      if (this.act?.name === 'dizzy') return;
      this.pokes = (this.pokes ?? []).filter(p => t - p < 1800); this.pokes.push(t); this.start(this.pokes.length > 3 ? (this.pokes = [], 'dizzy') : 'poke');
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  };
  // 한 걸음. 빠르게 움직이면 2, 일하는 중이면 1, 쉬면 0
  step(t, dt) {
    const b = this.b, g = this.kind === 'g', st = this.is(), act = this.act && t - this.act.t < LONG[this.act.name] ? this.act.name : ''; this.now = act;
    if (this.act && !act) this.act = null;
    if (!act && !st && this.play && !this.held && t > this.next) { this.next = t + 5000 + random() * 9000; if (t - used < DOZE && t - lone > 7000) lone = t, this.start(IDLE[this.kind][random() * 6 | 0]); }
    const q = act ? (t - this.act.t) / LONG[act] : 0;
    let sT = 1, xT = 0, kT = 0, aT = this.big || st ? .02 : 0;
    if (st === 'busy') { const c = this.classList; if (g) aT = c.contains('thinking') ? .10 : c.contains('writing') ? .30 : .18; else { sT = 1 + (c.contains('writing') ? .07 : .035) * sin(t / (c.contains('writing') ? 170 : 330) + this.seed); kT = c.contains('thinking') ? .05 * sin(t / 700) : 0; } }
    if (act === 'rock') xT = .16 * sin(q * 4 * PI) * (1 - q); if (act === 'stretch') sT = 1 + .16 * sin(q * PI); if (act === 'sag') sT = 1 - .13 * sin(q * PI); if (act === 'no') xT = .10 * sin(q * 5 * PI); if (act === 'sad') sT = g ? 1 : .90;
    if (!st && !act && this.play && !g) sT += .012 * sin(t / 620 + this.seed);
    if (this.near && !this.held && !act) { if (g) b.va += this.sweep * 1.6 * dt; else kT += clamp((hand.x - this.cx) / this.w * .10, .07); }
    if (st === 'need' && b.y === 0 && b.vy === 0 && (t + this.seed) % 2900 < 40) b.vy = -2;
    const h = this.held;
    if (h?.press) sT = g ? .97 : .74;
    else if (h) { if (g) { b.vx = (h.x - b.x) / dt * .5; b.vy = (h.y - b.y) / dt * .5; b.x = mix(b.x, h.x, .5); b.y = mix(b.y, h.y, .5); } else { kT = clamp(h.x * .8, .75); sT = 1 + clamp(-h.y * .75, 1.1); sT = max(.45, sT); } }
    // 늘어남과 기울어짐은 용수철이다. 유리는 단단하고 떡은 무르다.
    const K = g ? 520 : 210, D = g ? 26 : 8.5; b.vs += ((sT - b.s) * K - b.vs * D) * dt; b.s = max(.35, b.s + b.vs * dt); b.vk += ((kT - b.k) * K * .8 - b.vk * D) * dt; b.k += b.vk * dt;
    if (!h || !g) {
      // 세로: 떨어져 바닥에 닿으면 튀거나 눌린다
      if (b.y < 0 || b.vy < 0) { b.vy += 11 * dt; b.y += b.vy * dt; if (b.y >= 0) { const v = b.vy; b.y = 0; b.vy = v > 1 ? -v * (g ? .42 : .12) : 0; b.vs -= v * (g ? .5 : 2.6); } } else if (b.y > 0) { b.y = max(0, b.y - 3 * dt); b.vy = 0; }
      // 가로: 구슬은 구르다가 제자리로 돌아온다
      const roll = g && t < this.free; b.vx += (roll ? -b.vx * .9 : (xT - b.x) * 26 - b.vx * 7) * dt; b.x += b.vx * dt;
      if (roll && this.room) { const [l, r] = this.room; if (b.x < l) { b.x = l; b.vx = abs(b.vx) * .7; b.vs -= 1; } if (b.x > r) { b.x = r; b.vx = -abs(b.vx) * .7; b.vs -= 1; } }
    }
    b.va += (aT - b.va) * min(1, dt * (act === 'spin' || act === 'dizzy' ? 1.1 : 2.6)); b.a += b.va * dt;
    return act || h || this.near || abs(b.x) + abs(b.y) + abs(b.vx) * .1 + abs(b.vy) * .1 + abs(b.s - 1) + abs(b.vs) * .05 + abs(b.k) + abs(b.vk) * .05 > .004 || abs(b.va - aT) > .03 ? 2 : st ? 1 : 0;
  }
  // 눈: c 눈꺼풀, x와 y 시선, z 크기, g 웃음, q 질끈, d 어질, l 처짐
  eyes(t) {
    const st = this.is(), act = this.now, b = (t + this.seed) % 4300, wink = b < 190 && !away ? sin(PI * b / 190) : 0, m = { c: wink, x: 0, y: 0, z: 1, g: 0, q: 0, d: 0, l: 0, one: 0 }, c = this.classList;
    if (calm.matches) return { ...m, c: st === 'busy' ? .2 : 0, g: +(act === 'joy') };
    if (this.held?.press || act === 'poke') m.q = 1; else if (act === 'dizzy') m.d = 1; else if (act === 'joy') { m.g = 1; m.z = 1.05; } else if (act === 'send' || act === 'wake' || this.held) m.z = 1.2;
    else if (act === 'sad') { m.l = 1; m.y = .3; m.c = .12; } else if (act === 'no') m.c = 1; else if (act === 'wink') m.one = 1; else if (act === 'sag') m.c = .45; else if (act === 'peek') { const q = (t - this.act.t) / LONG.peek; m.x = q < .42 ? -.7 * ease(q * 9) : .7 * ease((q - .42) * 9) * (1 - ease((q - .85) * 7)) - .7 * (1 - ease((q - .42) * 9)); }
    else if (st === 'need') m.z = 1.12;
    else if (st === 'busy') {
      if (c.contains('thinking')) { m.x = .45 * sin(t / 1500 + this.seed); m.y = -.5; m.c = max(wink, .06); }
      else { const line = c.contains('talking') || c.contains('writing') ? 900 : 1500, q = ((t + this.seed) % line) / line; m.x = q < .82 ? mix(-.55, .55, q / .82) : mix(.55, -.55, ease((q - .82) / .18)); m.y = .28; m.c = max(.14, wink); }
    } else {
      const nap = ease((t - used - DOZE) / 4000), typing = acts[this.who]?.name === 'type' && t - acts[this.who].t < 1600;
      if (typing) { m.x = .1 * sin(t / 240); m.y = .6; } else if (this.sees) { m.x = this.sees[0]; m.y = this.sees[1]; if (this.near) m.z = 1.1; }
      m.c = max(m.c, nap * (.66 + .2 * sin(t / 900)));
    }
    const G = this.b; G.gx = mix(G.gx, m.x, .22); G.gy = mix(G.gy, m.y, .22); m.x = G.gx; m.y = G.gy;
    return m;
  }
  paint(t) {
    const name = this.who && skin(this.who, this.kind), c = name && bodyOf(this.who, this.kind, name), cw = this.cv.clientWidth, z = Math.round(cw * devicePixelRatio), body = c && picture(name);
    if (!z || !body) return;
    const m = this.eyes(t), B = this.b, big = this.big, w = this.clientWidth, n = c.turn, at = n > 1 ? ((B.a % 1) + 1) % 1 * n : 0, still = !this.moving && !big;
    // 쉬고 있는 작은 얼굴은 눈이 바뀔 때만 다시 그린다.
    const now = still ? `${z} ${name} ${m.c.toFixed(2)} ${m.x.toFixed(2)} ${m.y.toFixed(2)} ${m.z}` : `${z} ${t}`;
    if (now === this.drawn) return;
    this.drawn = now;
    const turn = n > 1 && (at > .02 || !still) ? picture(`${name}-turn`) : null;
    if (this.cv.width !== z) this.cv.width = this.cv.height = z;
    const g = this.cv.getContext('2d'), [l, top, r, foot] = c.box, e = w * devicePixelRatio, pad = (z - e) / 2;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, z, z);
    g.imageSmoothingQuality = 'high';
    // 큰 모습은 그린 그대로 두고, 작은 얼굴은 몸이 칸에 꽉 차게 맞춘다. 그림판은 칸보다 넓어 뛸 자리가 있다.
    const u = big ? e * .98 : e / max(r - l, foot - top), ox = pad + (big ? e * .01 : e / 2 - u * (l + r) / 2), oy = pad + (big ? e * .03 : e / 2 - u * (top + foot) / 2);
    const gx = ox + u * (l + r) / 2, gy = oy + u * foot, W = u * (r - l), glass = this.kind === 'g', X = glass ? B.x * e : 0;
    const mx = glass ? B.x * w : 0, my = min(0, B.y) * w, far = abs(mx) + abs(my) > .3; if (far || this.moved) { this.style.transform = far ? `translate(${mx.toFixed(1)}px,${my.toFixed(1)}px)` : ''; this.moved = far; }
    if (big) {
      const up = max(0, -B.y), a = .3 / (1 + up * 5), q = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      q.addColorStop(0, `rgb(30 32 44 / ${a})`); q.addColorStop(.45, `rgb(30 32 44 / ${a * .42})`); q.addColorStop(1, 'rgb(30 32 44 / 0)');
      g.save(); g.translate(gx + u * .02, gy - u * .012 - min(0, B.y) * e); g.scale(W * .6 * (1 + up * .3) * (2 - min(1.4, B.s)), u * .055); g.fillStyle = q; g.beginPath(); g.arc(0, 0, 1, 0, 2 * PI); g.fill(); g.restore();
    }
    // 구슬은 미끄러지지 않고 굴러서, 움직인 만큼 몸이 돌고 제자리에 오면 바로 선다. 떡은 바닥에 붙은 채 기울고 늘어난다.
    const s = B.s, H = u * (foot - top), roll = glass ? X / (W / 2) : 0;
    g.translate(gx, gy); g.transform(1, 0, -B.k, 1, 0, 0); g.scale(1 / Math.sqrt(s), s);
    if (roll) { g.translate(0, -H / 2); g.rotate(roll); g.translate(0, H / 2); }
    g.translate(-gx, -gy);
    if (turn) {
      const p = turn.width / 8, i = at | 0, k = at - i, one = (j, a) => { g.globalAlpha = a; g.drawImage(turn, j % 8 * p, (j / 8 | 0) * p, p, p, ox, oy, u, u); };
      one(i, 1);
      if (k > .02) one((i + 1) % n, k);
      g.globalAlpha = 1;
    } else g.drawImage(body, ox, oy, u, u);
    const wide = big ? 1 : max(1, min(1.35, 1.5 - w / 100));
    c.eyes.forEach(([ex, ey, a, b], i) => {
      const rx = a * u * m.z * wide, ry = b * u * m.z * wide, x = ox + ex * u + m.x * rx * 1.15, y = oy + ey * u + m.y * ry * .8, side = i ? 1 : -1;
      g.fillStyle = g.strokeStyle = '#0b0a0d'; g.lineCap = g.lineJoin = 'round';
      if (m.g || (m.one && !i)) { g.lineWidth = rx * .62; g.beginPath(); g.ellipse(x, y + ry * .34, rx * 1.02, ry * .86, 0, PI * 1.1, PI * 1.9); g.stroke(); return; }
      if (m.q) { g.lineWidth = rx * .56; g.beginPath(); g.moveTo(x + side * rx * .8, y - ry * .62); g.lineTo(x - side * rx * .7, y); g.lineTo(x + side * rx * .8, y + ry * .62); g.stroke(); return; }
      if (m.d) { g.lineWidth = max(1, rx * .32); g.beginPath(); for (let k = 0; k < 40; k++) { const A = k / 40 * 4.4 * PI + t / 130 * side, R = k / 40 * rx * 1.35; g[k ? 'lineTo' : 'moveTo'](x + R * cos(A), y + R * sin(A)); } g.stroke(); return; }
      const lid = min(.86, m.c);
      g.save(); g.beginPath();
      if (m.l) { const d = ry * .8; g.moveTo(x - rx * 2, y - ry * .9 + (side < 0 ? d : 0)); g.lineTo(x + rx * 2, y - ry * .9 + (side < 0 ? 0 : d)); g.lineTo(x + rx * 2, y + ry * 3); g.lineTo(x - rx * 2, y + ry * 3); } else g.rect(x - rx * 2, y - ry + 2 * ry * lid, rx * 4, ry * 4);
      g.clip(); g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 2 * PI); g.fill();
      if (lid < .25 && w > 44) { g.fillStyle = 'rgb(255 255 255 / .8)'; g.beginPath(); g.ellipse(x - rx * .3, y - ry * .42, rx * .24, ry * .19, -.4, 0, 2 * PI); g.fill(); }
      g.restore();
    });
  }
});

// 같은 화면의 구슬과 떡은 서로 부딪힌다. 굴린 것이 닿으면 밀려났다가 돌아온다.
function bump(list) {
  for (const f of list) if (f.held && !f.held.press || abs(f.b.vx) > 1.2) for (const o of list) {
    if (o === f || o.held) continue;
    const dx = (o.cx + o.b.x * o.w) - (f.cx + f.b.x * f.w), dy = (o.cy + o.b.y * o.w) - (f.cy + f.b.y * f.w), d = hypot(dx, dy), R = (o.w + f.w) * .47;
    if (d >= R || !d) continue; const v = max(1.6, abs(f.b.vx) * .8), side = dx < 0 ? -1 : 1;
    o.b.vx = side * v; o.b.vy = min(o.b.vy, -1.1); o.free = performance.now() + 260; if (o.kind === 't') o.b.vk += side * 3; if (!f.held) f.b.vx *= -.45; o.act = { name: 'send', t: performance.now() };
  }
}

// 보이는 캐릭터만 그린다.
function frame(t) {
  turning = 0; const gap = min(.1, max(.001, (t - clock) / 1000)), tiny = t - slow > 75, was1 = away; clock = t; if (tiny) slow = t;
  const seen = [], fresh = t - hand.at < 2500; away = !fresh && (!document.hasFocus() || t - used > 300e3); let big = false;
  if (away !== was1) for (const f of all) f.drawn = '';
  for (const f of all) {
    if (!f.moving && !f.big && !tiny && f.drawn || away && f.drawn && !f.moving && !f.act && !f.is()) continue;
    if (!f.checkVisibility()) continue;
    const r = f.getBoundingClientRect(); if (r.bottom < -40 || r.top > innerHeight + 40 || !r.width) continue;
    f.w = r.width; f.cx = r.left + r.width / 2 - (f.moved && f.kind === 'g' ? f.b.x * f.w : 0); f.cy = r.top + r.height / 2 - (f.moved ? min(0, f.b.y) * f.w : 0); seen.push(f); big ||= f.big;
    const dx = hand.x - f.cx, dy = hand.y - f.cy, d = hypot(dx, dy), reach = f.play ? 520 : 90, was = f.px ?? hand.x; f.px = hand.x;
    f.near = f.play && fresh && d < f.w * .62; f.sweep = clamp((hand.x - was) / f.w / gap, 6); f.sees = fresh && d < reach ? [clamp(dx / (f.w * .9), .85), clamp(dy / (f.w * .9), .8)] : null;
    if (f.play) { const a = f.closest('.scroll, .main, .work')?.getBoundingClientRect(); f.room = a && [(a.left + f.w * .5 - f.cx) / f.w, (a.right - f.w * .5 - f.cx) / f.w, min(0, (a.top + f.w * .52 - f.cy) / f.w)]; }
    if (woke && f.play && t - woke < 60 && !f.act) f.start('wake');
  }
  bump(seen.filter(f => f.play)); let pace = 0;
  for (const f of seen) { f.moving = 0; if (!calm.matches) for (let q = gap; q > .0005; q -= .034) f.moving = f.step(t, min(.034, q)); pace = max(pace, f.moving); f.paint(t); }
  if (pace > 1) soon(); else if (!turning) { clearTimeout(nap); nap = setTimeout(soon, pace ? 33 : away ? 1000 : big ? 50 : 80); }
}
soon();
