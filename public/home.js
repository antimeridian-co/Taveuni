// 내 비서 화면의 칸과 꾸미기. 칸마다 자리는 왼쪽(l), 오른쪽(r), 전체 폭(w)이고, 두 줄짜리 묶음과 전체 폭 칸이 차례로 놓인다.
import { tr } from './lang.js';
import { ic, art } from './ui.js';

const D = { on: false, tab: 'back', side: {}, was: {} }; let o = {};
export const wire = x => { o = x; };
export const decking = () => D.on;
export const deck = v => { if (v && !D.on) D.tab = 'back'; D.on = v; };
export const BLOCK = { days: tr`일정`, todo: tr`할 일`, sess: tr`다른 세션`, pc: tr`컴퓨터`, memo: tr`메모`, works: tr`결과물` };
const NONE = { works: tr`멤버가 만든 페이지와 문서` }; // 비었을 때 무엇이 오는 칸인지
const PLAIN = { list: [['days', 'l'], ['pc', 'l'], ['todo', 'r'], ['sess', 'r'], ['works', 'w']], back: '', face: 'm', mid: false };
const BACKS = [['', tr`흰색`], ['#f7f1e6', tr`모래색`], ['#fbece4', tr`살구색`], ['#e9f3ea', tr`풀색`], ['#e8f1fa', tr`하늘색`], ['#efecf9', tr`연보라색`], ['#e9e9ee', tr`회색`], ['#2f4a40', tr`짙은 녹색`], ['#2c3b52', tr`짙은 남색`], ['#5c3f3a', tr`짙은 갈색`]];
export const now = () => o.likes().home ?? PLAIN, has = k => now().list.some(x => x[0] === k);
const keep = more => { const h = { ...now(), ...more }; o.likes().home = h; o.set('home', h); o.draw(); };

// ---- 칸 놓기
// 이어진 반 폭 칸들이 한 묶음이다. [{ l: [], r: [] } | { w: 칸 }]
const groups = list => { const g = []; for (const [k, at] of list) { if (at === 'w') g.push({ w: k }); else { if (!g.at(-1)?.l) g.push({ l: [], r: [] }); g.at(-1)[at].push(k); } } return g; };
const flat = g => g.flatMap(x => (x.w ? [[x.w, 'w']] : [...x.l.map(k => [k, 'l']), ...x.r.map(k => [k, 'r'])]));
// make: 칸마다 내용을 그리는 함수. 보일 것이 없는 칸은 꾸밀 때만 이름을 보인다.
export function blocks(make) {
  const blk = (k, at) => {
    const kids = [make[k]?.()].flat().filter(Boolean); if (!kids.length && !D.on) return null;
    const name = BLOCK[k], wide = at === 'w', bar = D.on ? `<div class="bar4"><span class="grip4" title="${tr`끌어서 옮기기`}">${ic('grip')}</span><button type="button" class="icon" data-wide="${k}" aria-label="${wide ? tr`절반 너비` : tr`전체 너비`}" title="${wide ? tr`절반 너비` : tr`전체 너비`}">${ic(wide ? 'half' : 'wide')}</button><button type="button" class="icon" data-off="${k}" aria-label="${tr`빼기`}" title="${tr`빼기`}">${ic('x')}</button></div>` : '';
    return { k, html: `<div class="blk" data-b="${k}" data-at="${at}"${D.on ? ` tabindex="0" aria-label="${name}"` : ''}>${bar}<div class="in4"${D.on ? ' inert' : ''}></div></div>`, kids: { ':scope > .in4': kids.length ? kids : [{ k: 'no', html: `<section class="sec"><h3>${name}</h3><p class="sub">${NONE[k] ?? tr`없음`}</p></section>` }] } };
  };
  return groups(now().list).map((x, n) => {
    if (x.w) return blk(x.w, 'w'); const l = x.l.map(k => blk(k, 'l')).filter(Boolean), r = x.r.map(k => blk(k, 'r')).filter(Boolean); if (!l.length && !r.length) return null;
    return { k: `b${n}`, html: `<div class="board${x.l.length && x.r.length && (!l.length || !r.length) ? ' one' : ''}"><div></div><div></div></div>`, kids: { ':scope > :first-child': l, ':scope > :last-child': r } };
  }).filter(Boolean);
}
const near = '.board, .blk', box4 = () => D.box, at4 = k => box4().querySelector(`.blk[data-b="${k}"]`), rect = q => q.getBoundingClientRect();
// 자리가 바뀌기 전의 위치를 적어 두었다가, 바뀐 뒤 거기서부터 움직여 보인다.
const snap = () => { D.from = new Map([...box4().querySelectorAll('.blk')].map(q => [q.dataset.b, rect(q)])); };
const put1 = (list, k) => { D.from ?? snap(); D.show = k; keep({ list }); };
// 폭을 바꿔도 그 칸은 있던 높이에 남는다. 위에 있던 칸은 위에, 아래에 있던 칸은 아래에 둔다.
function wide(k) {
  const g = groups(now().list), i = g.findIndex(x => x.w === k);
  if (i >= 0) { const side = D.side[k] ?? ([g[i - 1], g[i + 1]].reduce((n, x) => n + (x?.l ? x.l.length - x.r.length : 0), 0) > 0 ? 'r' : 'l'); g[i] = { l: [], r: [], [side]: [k] }; }
  else {
    const j = g.findIndex(x => x.l?.includes(k) || x.r?.includes(k)), a = g[j].l.includes(k) ? 'l' : 'r', b = a === 'l' ? 'r' : 'l', n = g[j][a].indexOf(k), top = rect(at4(k)).top, up = x => { const z = rect(at4(x)); return z.top + z.height / 2 < top; };
    D.side[k] = a; g.splice(j, 1, { [a]: g[j][a].slice(0, n), [b]: g[j][b].filter(up) }, { w: k }, { [a]: g[j][a].slice(n + 1), [b]: g[j][b].filter(x => !up(x)) });
  }
  put1(flat(g), k);
}
function off(k) { const was = now(), n = was.list.findIndex(x => x[0] === k); if (n < 0) return; if (document.activeElement === at4(k)) D.focus = (was.list[n + 1] ?? was.list[n - 1])?.[0] ?? ''; D.was[k] = [n, was.list[n][1]]; D.tab = 'list'; put1(was.list.filter(x => x[0] !== k)); o.toast(tr`${BLOCK[k]} 숨김`, () => { snap(); keep(was); }); }
function add(k) {
  const list = [...now().list], back = D.was[k]; if (back) { list.splice(Math.min(back[0], list.length), 0, [k, back[1]]); return put1(list, k); }
  const g = groups(list), last = g.findLast(x => x.l); if (k === 'works') g.push({ w: k }); else if (last) last[last.l.length > last.r.length ? 'r' : 'l'].push(k); else g.unshift({ l: [k], r: [] }); put1(flat(g), k);
}
// 화살표로도 옮긴다. 위아래는 차례, 왼쪽과 오른쪽은 자리다.
function step(k, key) {
  const g = groups(now().list), i = g.findIndex(x => x.w === k || x.l?.includes(k) || x.r?.includes(k)), x = g[i]; if (!x) return;
  const up = key === 'ArrowUp', side = x.w ? '' : x.l.includes(k) ? 'l' : 'r', to = i + (up ? -1 : 1);
  if (key === 'ArrowLeft' || key === 'ArrowRight') { const s = key === 'ArrowLeft' ? 'l' : 'r'; if (!side || side === s) return; const n = x[side].indexOf(k); x[side].splice(n, 1); x[s].splice(Math.min(n, x[s].length), 0, k); }
  else if (side) { const l = x[side], n = l.indexOf(k), m = n + (up ? -1 : 1); if (l[m]) [l[n], l[m]] = [l[m], l[n]]; else { l.splice(n, 1); const far = up ? i - 2 : i + 2; if (g[far]?.l) g[far][side][up ? 'push' : 'unshift'](k); else if (g[to]) g.splice(up ? to : to + 1, 0, { l: side === 'l' ? [k] : [], r: side === 'r' ? [k] : [] }); else l.splice(n, 0, k); } }
  else { if (!g[to]) return; [g[i], g[to]] = [g[to], g[i]]; }
  put1(flat(g), k); D.focus = k;
}
// 화면을 다시 그린 뒤에 부른다.
export function after(box) {
  if (D.from) {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!still) for (const q of box.querySelectorAll('.blk')) { const a = D.from.get(q.dataset.b), z = rect(q), x = a && a.left - z.left, y = a && a.top - z.top; if (!a) q.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 }); else if (Math.abs(x) + Math.abs(y) > 1) q.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2, .8, .2, 1)' }); }
    if (D.show) at4(D.show)?.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' }); D.from = null; D.show = '';
  }
  if (D.focus) { at4(D.focus)?.focus({ preventScroll: true }); D.focus = ''; }
}

// ---- 끌어 옮기기. 끄는 동안에는 칸의 이름표만 따라다니고 다른 칸은 움직이지 않는다. 놓일 자리에 줄을 긋고, 놓을 때 한 번에 옮긴다.
// 놓을 수 있는 자리: { y, a, z: 줄의 높이와 양 끝, i: 묶음의 차례, side·j: 그 안의 자리, same: 지금 자리 }
function spots(b) {
  const rows = [...box4().children].filter(q => q.matches(near)), at = rows.findIndex(q => q.contains(b)), all = rect(box4()), gap = (a, c) => (a && c ? (rect(a).bottom + rect(c).top) / 2 : a ? rect(a).bottom + 9 : rect(c).top - 9), out = [];
  if (b.dataset.at === 'w') { for (let i = 0; i <= rows.length; i++) out.push({ y: gap(rows[i - 1], rows[i]), a: all.left, z: all.right, i, same: i === at || i === at + 1 }); return out; }
  rows.forEach((q, i) => {
    if (q.matches('.board')) for (const [n, side] of ['l', 'r'].entries()) { const col = q.children[n], c = rect(col), kids = [...col.children], own = kids.indexOf(b); for (let j = 0; j <= kids.length; j++) out.push({ y: kids.length ? gap(kids[j - 1], kids[j]) : rect(q).top + 12, a: c.left, z: c.right, i, side, j, same: own >= 0 && (j === own || j === own + 1) }); }
    else { const c = rect(q), m = (c.left + c.right) / 2; for (const [side, a, z] of [['l', c.left, m - 12], ['r', m + 12, c.right]]) { if (!rows[i - 1]?.matches('.board')) out.push({ y: gap(rows[i - 1], q), a, z, i, side }); if (!rows[i + 1]?.matches('.board')) out.push({ y: gap(q, rows[i + 1]), a, z, i: i + 1, side }); } }
  });
  return out;
}
function land(k, s) {
  const g = groups(now().list), i = g.findIndex(x => x.w === k || x.l?.includes(k) || x.r?.includes(k));
  if (g[i].w) { const [x] = g.splice(i, 1); g.splice(s.i > i ? s.i - 1 : s.i, 0, x); return put1(flat(g), k); }
  const own = g[i].l.includes(k) ? 'l' : 'r', n = g[i][own].indexOf(k); g[i][own].splice(n, 1);
  if (s.j === undefined) g.splice(s.i, 0, { l: [], r: [], [s.side]: [k] }); else g[s.i][s.side].splice(s.i === i && s.side === own && s.j > n ? s.j - 1 : s.j, 0, k);
  put1(flat(g), k);
}
export function hands(box) {
  D.box = box;
  box.addEventListener('click', e => { if (!D.on) return; const b = e.target.closest('button'); if (!b) return; const d = b.dataset; if (d.wide) wide(d.wide); else if (d.off) off(d.off); else return; e.stopPropagation(); });
  box.addEventListener('keydown', e => { const b = D.on && e.target.classList?.contains('blk') && e.target; if (!b) return; if (e.key.startsWith('Arrow')) { e.preventDefault(); step(b.dataset.b, e.key); } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); off(b.dataset.b); } });
  box.addEventListener('pointerdown', e => {
    const b = D.on && e.button === 0 && e.target.closest('.blk'); if (!b || e.target.closest('button') || (e.pointerType !== 'mouse' && !e.target.closest('.grip4'))) return;
    e.preventDefault(); b.focus({ preventScroll: true });
    let ghost = null, line = null, spot = null, x = e.clientX, y = e.clientY, roll = 0;
    const place = () => {
      const v = rect(o.scroll), far = s => Math.max(s.a - x, 0, x - s.z); spot = spots(b).sort((p, q) => far(p) - far(q) || Math.abs(p.y - y) - Math.abs(q.y - y))[0];
      line.hidden = !spot || spot.same || spot.y < v.top - 4 || spot.y > v.bottom + 4; if (!line.hidden) { line.style.width = `${spot.z - spot.a}px`; line.style.transform = `translate(${spot.a}px, ${spot.y - 2}px)`; }
    };
    const move = q => {
      if (q.pointerType === 'mouse' && !(q.buttons & 1)) return end(false); // 창 밖에서 단추를 놓은 경우
      x = q.clientX; y = q.clientY;
      if (!ghost) {
        if (Math.hypot(x - e.clientX, y - e.clientY) < 5) return;
        for (const g of document.querySelectorAll('.ghost4, .line4')) g.remove();
        ghost = document.createElement('div'); ghost.className = 'ghost4'; ghost.innerHTML = `${ic('grip')}<b>${BLOCK[b.dataset.b]}</b>`;
        line = document.createElement('div'); line.className = 'line4'; document.body.append(line, ghost); b.classList.add('held4');
      }
      ghost.style.transform = `translate(${x - 22}px, ${y - 21}px)`; place();
      // 보이는 곳의 위아래 끝에 가까울수록 빨리 넘긴다.
      const s = rect(o.scroll), v = y < s.top + 60 ? (y - s.top - 60) / 5 : y > s.bottom - 60 ? (y - s.bottom + 60) / 5 : 0; clearInterval(roll); if (v) roll = setInterval(() => { o.scroll.scrollTop += Math.max(-16, Math.min(16, v)); place(); }, 16);
    };
    const end = q => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); removeEventListener('blur', lost); removeEventListener('keydown', esc, true); clearInterval(roll); if (!ghost) return;
      const from = rect(ghost); ghost.remove(); line.remove(); b.classList.remove('held4'); if (q === false || q.type === 'pointercancel' || !spot || spot.same) return;
      snap(); D.from.set(b.dataset.b, from); land(b.dataset.b, spot);
    };
    const lost = () => end(false);
    const esc = q => { if (q.key === 'Escape') { q.preventDefault(); q.stopPropagation(); end(false); } };
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end); addEventListener('blur', lost); addEventListener('keydown', esc, true);
  });
}

// ---- 바탕. 글자가 잘 보이지 않는 색이나 사진 위에서는 모든 글을 흰 판에 올린다.
const lum = h => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; };
export function dress(main, home, back) {
  const h = back ? { ...now(), back } : now(), pic = home && h.back === 'pic', hex = home && h.back.startsWith('#') ? h.back : '', deep = pic || (!!hex && (lum(hex) + .05) / (lum('#60626b') + .05) < 4.5);
  main.classList.toggle('dyed', !!hex || pic); main.classList.toggle('deep', deep); main.classList.toggle('decking', home && D.on);
  const s = pic ? `url(/back/${h.pic}.jpg)` : hex; if (main._back !== s) { main._back = s; main.style.background = pic ? `#fff ${s} center / cover` : hex; }
}

// ---- 꾸미기 판. 한 번에 한 가지만 보여, 고치는 화면을 가리지 않는다.
const tap = (on, attr, name) => `<button type="button" ${attr} aria-pressed="${on}">${name}</button>`, seg = (name, list) => `<div class="seg" role="group" aria-label="${name}">${list.join('')}</div>`;
const PANE = {
  back() {
    const h = now(), hex = h.back.startsWith('#') && !BACKS.some(b => b[0] === h.back) ? h.back : '';
    return `<div class="dk1"><div class="inks" role="group" aria-label="${tr`배경`}">${BACKS.map(([c, n]) => `<button type="button" data-back1="${c}" aria-pressed="${h.back === c}" aria-label="${n}" title="${n}" style="--c:${c || '#fff'}"></button>`).join('')}<label class="ink4${hex ? ' on' : ''}" title="${tr`색 고르기`}" style="--c:${hex || '#fff'}">${hex ? '' : ic('plus')}<input type="color" data-hue value="${hex || '#e8f1fa'}" aria-label="${tr`색 고르기`}"></label></div>${h.pic ? `<button type="button" class="pic4" data-back1="pic" aria-pressed="${h.back === 'pic'}" aria-label="${tr`사진`}" title="${tr`사진`}" style="background-image:url(/back/${h.pic}.jpg)"></button>` : ''}<label class="chip2 up4">${ic('image')}${h.pic ? tr`사진 바꾸기` : tr`사진`}<input type="file" data-photo accept="image/*"></label>${h.pic ? `<button type="button" class="chip2" data-nopic>${tr`사진 지우기`}</button>` : ''}</div>`;
  },
  face() {
    const h = now(), mine = o.art(), kind = o.kind();
    return `<div class="dk1">${seg(tr`모양`, o.kinds.map(([k, n]) => tap(kind === k, `data-dress="${k}" data-for="sec"`, n)))}${seg(tr`크기`, [['', tr`숨김`], ['s', tr`작게`], ['m', tr`보통`], ['l', tr`크게`]].map(([k, n]) => tap(h.face === k, `data-face1="${k}"`, n)))}${seg(tr`위치`, [[0, tr`왼쪽`], [1, tr`가운데`]].map(([k, n]) => tap(+h.mid === k, `data-mid="${k || ''}"`, n)))}</div>${o.looks('sec', o.arts, mine)}`;
  },
  list: () => `<div class="dk1">${Object.entries(BLOCK).map(([k, n]) => `<button type="button" class="chip2" data-put="${k}" aria-pressed="${has(k)}">${n}</button>`).join('')}</div>`,
};
export const tray = () => `<div class="dk2">${seg(tr`꾸미기`, [['back', tr`배경`], ['face', tr`캐릭터`], ['list', tr`배치`]].map(([k, n]) => tap(D.tab === k, `data-tab4="${k}"`, n)))}<div class="two1"><button type="button" class="btn" data-plain>${tr`기본값으로`}</button><button type="button" class="btn pri" data-act="deck">${tr`완료`}</button></div></div>${PANE[D.tab]()}`;
// 큰 사진은 화면에 맞는 크기로 줄여 보낸다. 원본은 건드리지 않고, 찍은 곳 같은 정보도 함께 빠진다.
async function photo(file) {
  try {
    const b = await createImageBitmap(file), z = Math.min(1, 2400 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * z); c.height = Math.round(b.height * z);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height); o.send('backdrop', { data: c.toDataURL('image/jpeg', .86).split(',')[1] });
  } catch { o.toast(tr`사진을 읽지 못했습니다.`); }
}
export function press(d) {
  if ('back1' in d) keep({ back: d.back1 }); else if ('face1' in d) keep({ face: d.face1 }); else if ('mid' in d) keep({ mid: !!d.mid });
  else if (d.tab4) D.tab = d.tab4; else if (d.put) (has(d.put) ? off : add)(d.put);
  else if ('nopic' in d) o.send('backdrop'); else if ('plain' in d) { const was = now(); snap(); keep(PLAIN); o.toast(tr`기본값으로 되돌렸습니다`, () => { snap(); keep(was); }); } else return false;
  return true;
}
// 색을 고르는 동안에는 바탕만 바꿔 보이고, 고르고 나면 저장한다.
export const trying = (t, main) => { if ('hue' in t.dataset) dress(main, true, t.value.toLowerCase()); };
export function changed(t) { if ('hue' in t.dataset) keep({ back: t.value.toLowerCase() }); else if ('photo' in t.dataset && t.files[0]) { photo(t.files[0]); t.value = ''; } else return false; return true; }
