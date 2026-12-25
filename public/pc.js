// 이 컴퓨터. 자원과 세션을 그린다. 요약, 저장 공간, 프로그램은 care.js에 있다.
import { tr, place, lang } from './lang.js';
import { ic } from './ui.js';
import { esc } from './words.js';
import { el, put, rows, canvas, hm, hms, gb, pct, ago, span, tip } from './draw.js';
import * as care from './care.js';

const box = document.querySelector('#pc'), ALL = [['keep', tr`요약`], ['use', tr`자원`], ['disk', tr`저장 공간`], ['apps', tr`프로그램`], ['net', tr`기기`], ['dev', tr`개발`], ['sess', tr`세션`]];
const LOGS = [['sess', tr`목록`], ['hands', tr`조작`], ['day', tr`토큰`]];
const BLUE = '#1f6fcf', PALE = '#9dc8f7', REST = '#cfd1d8', APP = '#e6a94a', INK = '#1b1c20', SUB = '#60626b', LINE = '#e9e9ed';
let TABS = ALL, tab = '', send = null, note = () => {}, logs = LOGS, past = [], M = {}, sort = localStorage.pcSort || 'mem', hover = null, log = localStorage.pcLog || 'sess', can = false, card = null;
const man = n => n.toLocaleString(place, n >= 10000 ? { notation: 'compact', maximumFractionDigits: n < 1e6 && lang !== 'ko' ? 0 : 1 } : {}), dirName = d => d.replace(/^[A-Z]--/, '').replace(/^Users-[^-]+-+/, '') || d;

export const head = t => `<div><h1>${tr`이 컴퓨터`}</h1><div class="end"><div class="seg" role="group" aria-label="${tr`보기`}">${TABS.map(([k, n]) => `<button type="button" data-pc="${k}" aria-pressed="${k === t}">${n}</button>`).join('')}</div></div></div>`;
const view = () => (tab === 'sess' ? log : tab), eye = () => ({ keep: 'use', sess: 'use', disk: 'near', apps: 'near', net: 'near', dev: 'ports' })[view()] ?? view(); // 지금 받아 볼 값
export function show(t, s, say) { if (t === tab) return; const was = tab; tab = t; send = s; note = say; care.wire(s, say, draw, e => M.ports ? ports(e, M.ports) : put(e, `<p class="wait">${tr`읽는 중`}</p>`)); if (!t) { if (was) send('watch', {}); return; } start(); }
function start() { card = null; box.replaceChildren(); hover = null; send('watch', { tab: eye() }); if (can) care.begin(tab); draw(); }
// 이 기기에서 할 수 있는 것만 보인다.
export function setup(meter, tends) { can = tends; TABS = ALL.filter(([k]) => (k === 'use' ? meter : ['keep', 'disk', 'apps', 'net', 'dev'].includes(k) ? tends : true)); logs = LOGS.filter(([k]) => (k === 'hands' ? meter : true)); if (!logs.some(l => l[0] === log)) log = logs[0][0]; }
export const wishes = () => (can ? care.wishes() : []), first = m => care.first(m);
export const tabOf = k => (TABS.some(t => t[0] === k) ? k : TABS[0][0]);
export function sessions(list) { M.sess = { list }; if (view() === 'sess') draw(); }
export function again() { if (tab) { send('watch', { tab: eye() }); if (can) care.begin(tab); } }
export function take(m) {
  if (m.t === 'pcPast') { past = m.past; return true; }
  if (m.t === 'pc') { if (m.point[0] !== past.at(-1)?.[0]) past.push(m.point); if (past.length > 300) past.shift(); M.use = m; if (['use', 'keep', 'sess'].includes(view())) draw(); return true; }
  if (m.t === 'pulse') { M.soon = m; if (tab === 'keep' && !M.use) draw(); return true; }
  if (['hands', 'day', 'ports'].includes(m.t)) { M[m.t] = m; if (eye() === m.t) draw(); return true; }
  if (m.t === 'quit') { ending(m); return true; }
  return care.take(m);
}
const DRAW = { keep: v => care.keep(v, M.use, M.soon), sess, use, hands, day, disk: v => care.disk(v), apps: v => care.apps(v), dev: v => care.dev(v), net: v => care.net(v) };
export const power = p => { care.power(p); if (tab === 'keep') draw(); }, warn = how => care.warn(how), seek = q => care.seek(q);
function draw() {
  if (document.hidden || !tab) return; const k = view(), none = ['sess', 'use', 'hands', 'day'].includes(k) && !M[k], key = none ? `${k}…` : k;
  let v = box.lastElementChild; if (v?.dataset.v !== key) { v = el('div', 'pcs', none ? `<p class="wait">${tr`읽는 중`}</p>` : ''); v.dataset.v = key; box.replaceChildren(...(tab === 'sess' && logs.length > 1 ? [el('div', 'pcs top1')] : []), v); }
  if (tab === 'sess' && logs.length > 1) put(box.firstElementChild, `<div class="seg" role="group">${logs.map(([l, n]) => `<button type="button" data-log="${l}" aria-pressed="${l === log}">${n}</button>`).join('')}</div>`);
  if (!none) DRAW[k](v, M[k]);
}
box.addEventListener('click', e => {
  const b = e.target.closest('button'); if (b?.dataset.log) { log = localStorage.pcLog = b.dataset.log; return start(); }
  if (b?.dataset.care === 'see') { const l = care.wishes().find(s => s.key === b.dataset.v)?.look; if (l) document.querySelector(`#head [data-pc=${care.aim(l)}]`)?.click(); return; }
  if (b?.dataset.care) { if (b.dataset.care in ACT) return void ACT[b.dataset.care](b.dataset.v, b); care.press(b); }
});
box.addEventListener('input', e => care.typing(e.target));
box.addEventListener('pointermove', e => { const t = e.target.closest('[data-tip]'); if (t) tip(e, t.dataset.tip); }); box.addEventListener('pointerout', e => { if (e.target.closest('[data-tip]')) tip(); });

// ---- 세션. 답을 마치고 멈춘 것이 사용자가 볼 차례다.
function sess(v, m) {
  if (!v.firstChild) v.append(el('div', 'sum1'), el('div', 'trio')); const T = v.children[1];
  const now = Date.now(), U = new Map((M.use?.s ?? []).map(s => [s.id, s])), run = m.list.filter(s => s.busy), rest = m.list.filter(s => !s.busy && now - s.since < 86400_000), old = m.list.filter(s => !s.busy && now - s.since >= 86400_000), say = ms => { const n = Math.max(1, Math.floor(ms / 60000)); return n < 1440 ? span(n) : tr`${Math.floor(n / 1440)}일`; };
  if (!m.list.length) { put(v.firstChild, `<p class="wait">${tr`세션 없음`}</p>`); return T.replaceChildren(); }
  const G = [['rest', tr`끝남`, rest, s => tr`${say(now - s.since)} 전`], ['run', tr`작업 중`, run, s => tr`${say(now - s.since)}째`], ['old', tr`하루 이상 지남`, old, s => tr`${say(now - s.since)} 전`]], mem = [...U.values()].reduce((n, s) => n + s.all[1], 0);
  put(v.firstChild, `<dl>${G.map(g => `<div><dt>${g[1]}</dt><dd>${tr`${g[2].length}개`}</dd></div>`).join('')}${mem ? `<div><dt>${tr`메모리`}</dt><dd>${gb(mem)}</dd></div>` : ''}</dl>`);
  rows(T, G.filter(g => g[2].length).map(g => ({ key: g[0], g })), () => el('section', '', '<h3></h3><div></div>'), (e, { g }) => { put(e.firstChild, g[1]); rows(e.children[1], g[2].map(s => ({ key: s.id, s })), () => el('div', 'r4', '<i></i><b></b><span class="t"></span><span class="hd"></span><span class="mm"></span><span class="sub"></span>'), (r, { s }) => {
    const u = U.get(s.id), H = [...new Map((u?.hands ?? []).map(h => [h.name, h])).values()]; r.children[0].className = `dot${s.busy ? ' on' : g[0] === 'rest' ? ' due' : ''}`; put(r.children[1], esc(s.name)); put(r.children[2], esc(s.dir)); put(r.children[3], H.slice(0, 2).map(h => `<span class="chip1${h.now ? ' now' : ''}">${esc(h.name)}</span>`).join('') + (H.length > 2 ? `<span class="t">${tr`외 ${H.length - 2}개`}</span>` : '')); put(r.children[4], u ? gb(u.all[1]) : ''); put(r.children[5], g[3](s)); }); });
}

// ---- 자원
// 자원마다 막대 하나. 누가 얼마나 차지하는지 칸으로 나눈다. 파랑은 세션, 노랑은 그 밖의 프로그램, 회색은 윈도우나 맥이다.
const KINDS = [[tr`프로세서`, 1, () => 100, pct], [tr`메모리`, 3, m => m.total, gb], [tr`그래픽`, 5, () => 100, pct], [tr`그래픽 메모리`, 7, m => m.room, gb]], MAC = /Mac/.test(navigator.platform), OS = MAC ? tr`맥` : tr`윈도우`;
const MARK = `<p class="keys"><span><i style="background:${BLUE}"></i>${tr`세션과 조작 중인 프로그램`}</span><span><i style="background:${APP}"></i>${tr`다른 프로그램`}</span><span><i style="background:${REST}"></i>${OS}</span><span><i class="empty"></i>${tr`여유`}</span></p>`;
// 이름만으로 알 수 없는 시스템 항목의 설명
const WHAT = {
  [tr`Windows 서비스`]: tr`네트워크, 업데이트, 소리 같은 윈도우 기본 기능입니다.`, [tr`압축된 메모리`]: tr`메모리가 모자랄 때 윈도우가 압축해 둔 내용입니다. 프로그램을 끄면 줄어듭니다.`, [tr`Windows 보안`]: tr`파일 검사입니다. 검사가 끝나면 줄어듭니다.`,
  [tr`Windows 화면`]: tr`창과 화면 표시에 씁니다. 창과 모니터가 많으면 늘어납니다.`, [tr`Windows 관리 서비스`]: tr`프로그램에 컴퓨터 상태를 알려 주는 기능입니다.`, [tr`파일 탐색기`]: tr`바탕 화면, 작업 표시줄, 폴더 창입니다.`, [tr`보안 영역`]: tr`로그인 정보를 보호하는 기능입니다.`,
  '#core': tr`윈도우와 드라이버가 쓰는 메모리입니다. 컴퓨터를 다시 시작하면 줄어듭니다.`, '#share': tr`여러 프로그램이 같이 쓰는 메모리입니다. 프로그램을 끄면 줄어듭니다.`, '#sys': tr`사용량이 적은 시스템 항목의 합계입니다.`, '#app': tr`사용량이 적은 프로그램의 합계입니다.`, '#odd': MAC ? tr`맥에서는 프로그램별 그래픽 사용량을 알 수 없습니다.` : tr`잠깐 실행된 프로그램과 장치의 사용량입니다.`,
  [tr`맥 화면`]: tr`창과 화면 표시에 씁니다. 창과 모니터가 많으면 늘어납니다.`, [tr`Spotlight 색인`]: tr`파일 검색 준비입니다. 끝나면 줄어듭니다.`, [tr`iCloud 동기화`]: tr`파일을 iCloud와 맞춥니다.`, [tr`맥 보안`]: tr`새 프로그램과 파일을 검사합니다.`, [tr`사진 분석`]: tr`사진 앱의 얼굴과 사물 인식입니다. 끝나면 멈춥니다.`,
};
let lit = null; const wide = new Set(), back = () => (past.length <= 60 ? 60 : past.length <= 120 ? 120 : 300); // 추이는 잰 만큼만 넓힌다
function light(v, k) { lit = k; v.classList.toggle('lit', !!k); for (const e of v.querySelectorAll('[data-who]')) e.classList.toggle('on', !!k && e.dataset.who === k); }
const label = a => (a.title ? `${a.name} ${a.title}` : a.name);
function parts(m, i, top) { // 막대 하나의 칸. 너무 작은 것은 같은 종류끼리 묶는다
  const small = top * .012, sum = l => l.reduce((n, x) => n + x.v, 0), S = m.s.filter(s => s.all[i] > 0).sort((a, b) => b.all[i] - a.all[i]), big = S.filter(s => s.all[i] >= small), tiny = S.filter(s => s.all[i] < small), list = big.map(s => ({ key: s.id, who: s.id, name: s.name, v: s.all[i] }));
  if (tiny.length) list.push({ key: '.', name: tr`세션 ${tiny.length}개`, v: tiny.reduce((n, s) => n + s.all[i], 0), k: '' });
  const used = m.point[KINDS[i][1] + 1], mine = sum(list), scale = mine > used ? used / mine : 1, room = used - mine * scale, out = [];
  for (const sys of [false, true]) { const G = m.rest.filter(a => !!a.sys === sys).sort((a, b) => b.use[i] - a.use[i]), more = sys ? m.more.sys : m.more.app, low = G.filter(a => a.use[i] < small), v = more.use[i] + low.reduce((n, a) => n + a.use[i], 0), n = more.n + low.filter(a => a.use[i] > 0).length; out.push(...G.filter(a => a.use[i] >= small).map(a => ({ key: a.k, k: a.k, cls: sys ? 'sys' : 'app', name: label(a), pic: a.pic, v: a.use[i] }))); if (v > small * .5) out.push({ key: sys ? '#sys' : '#app', k: sys ? '#sys' : '#app', cls: sys ? 'sys' : 'app', name: sys ? tr`기타 시스템` : tr`기타 프로그램 ${n}개`, v }); }
  const left = room - sum(out); if (i === 1 && left > small) { const core = Math.min(left, m.pool ?? 0); if (core > small * .5) out.push({ key: '#core', k: '#core', cls: 'sys', name: tr`${OS} 커널`, v: core }); if (left - core > small * .5) out.push({ key: '#share', k: '#share', cls: 'sys', name: tr`공유 메모리`, v: left - core }); } else if (left > small) out.push({ key: '#odd', k: '#odd', cls: 'sys', name: MAC && i === 2 ? tr`전체` : tr`기타`, v: left });
  const o = sum(out), cut = o > room && o ? Math.max(0, room) / o : 1; return [...list.map(x => ({ ...x, w: x.v * scale })), ...out.map(x => ({ ...x, w: x.v * cut }))];
}
// 끄기와 속도 낮추기. 창을 닫으라고 먼저 전하므로, 저장하지 않은 것이 있으면 그 프로그램이 묻는다.
const state = new Map(), find = k => M.use?.rest.find(a => a.k === k), HERE = /Edg\//.test(navigator.userAgent) ? 'Edge' : /Chrome\//.test(navigator.userAgent) ? 'Chrome' : /Safari\//.test(navigator.userAgent) ? 'Safari' : '';
const ask1 = (k, m = {}) => send('care', { op: 'quit', k, ...m });
async function end(k, force) {
  const a = find(k); if (!a) return; const mine = a.name === HERE ? tr` Taveuni 창도 닫힙니다.` : '';
  if (force || mine || !a.win) { if (!await care.sure({ title: tr`${label(a)} 끌까요?`, body: `${force || !a.win ? tr`저장하지 않은 내용은 사라집니다.` : tr`저장하지 않은 내용이 있으면 프로그램이 먼저 묻습니다.`}${mine}`, go: tr`끄기`, bad: force || !a.win })) return; if (!a.win) force = true; }
  state.set(k, 'going'); ask1(k, { force: !!force }); draw();
}
function ending(m) { const a = find(m.k), name = a ? label(a) : ''; if (m.state === 'gone') { state.delete(m.k); card = null; note(tr`${name || tr`프로그램`} 꺼짐`); } else if (m.state === 'no') { state.delete(m.k); note(m.why); } else state.set(m.k, m.state); draw(); }
const ACT = { quit: k => end(k), kill: k => end(k, true), front: k => send('care', { op: 'show', k }), leave: k => { state.delete(k); draw(); }, slow: k => { send('care', { op: 'slow', k, on: true }); note(tr`${label(find(k))} 속도 낮춤`); }, fast: k => send('care', { op: 'slow', k, on: false }), info: k => { card = card === k ? null : k; draw(); }, stop: async pid => { const g = M.ports.list.find(x => String(x.pid) === pid); if (await care.sure({ title: tr`localhost:${g.ports[0]} 서버를 끌까요?`, list: [[g.what || g.name, gb(g.use[1])]], go: tr`끄기`, bad: true })) send('care', { op: 'stop', pid: +pid }); } };
const B = (c, k, text, cls = '') => `<button type="button" class="btn ${cls}" data-care="${c}" data-v="${esc(k)}">${text}</button>`;
function deeds(a, both = true) {
  if (!a.can) return ''; const s = state.get(a.k); if (s === 'going') return `<span class="t">${tr`닫는 중`}</span>`;
  if (s === 'asks') return `<span class="t">${tr`저장 확인 중`}</span>${B('front', a.k, tr`창 보기`)}${B('kill', a.k, tr`저장 안 하고 끄기`)}`; if (s === 'back') return `<span class="t">${tr`창은 닫힘, 실행 중`}</span>${B('kill', a.k, tr`강제로 끄기`)}`;
  return `${both && a.use[0] > 2 || a.slow ? B(a.slow ? 'fast' : 'slow', a.k, a.slow ? tr`원래 속도로` : tr`속도 낮추기`) : ''}${B('quit', a.k, tr`끄기`)}`;
}
// 창 없이 도는 개발 도구는 다른 세션이 쓰는 중일 수 있어 줄일 것으로 올리지 않는다
const TOOLS1 = /^(git.*|bash|sh|zsh|cmd|powershell|pwsh|node|python.*|java|deno|bun|cargo|rustc|dotnet|conhost|care|명령 .*|windows (명령|powershell).*)$/i;
// 거의 찬 자원을 많이 쓰는데 지금 앞에 두고 쓰지 않는 프로그램
function relief(m) {
  const tight = KINDS.map(([n, i, top], j) => [j, m.point[i + 1] / top(m), n]).filter(x => x[1] > .8), list = m.rest.filter(a => a.can && (!a.front || state.has(a.k)) && a.name !== HERE && !a.brief && (a.win || !TOOLS1.test(a.name))), score = a => tight.reduce((n, [j]) => n + a.use[j] / KINDS[j][2](m), 0);
  return { tight, list: tight.length ? list.map(a => [a, score(a)]).filter(([a, s]) => s > .015 || state.has(a.k)).sort((a, b) => b[1] - a[1]).slice(0, 5).map(x => x[0]) : list.filter(a => state.has(a.k)) };
}
function unused(a, m) { const t = m.point[0], from = a.seen || m.since, d = t - from; return a.front ? '' : a.seen ? tr`${ago(d)} 사용` : d > 600_000 ? tr`${span(Math.floor(d / 60000))} 동안 사용 안 함` : ''; }
function use(v, m) {
  if (!v.firstChild) {
    v.append(el('div', 'four'), el('div', 'below1', MARK), el('section', 'fixes'), el('section', 'tbl'), el('section', 'tbl')); if (matchMedia('(max-width: 860px)').matches) v.firstChild.classList.add('thin');
    for (const [name] of KINDS) { const c = el('div', 'one', `<div class="lab"><h3>${name}</h3><p></p></div><div class="bar2"></div><canvas role="img"></canvas>`); v.firstChild.append(c); const cv = c.lastChild; cv.onpointermove = e => { hover = Math.round((e.offsetX / cv.clientWidth) * (back() - 1)) - (back() - past.length); use(v, M.use); }; cv.onpointerleave = () => { hover = null; use(v, M.use); }; }
    const cols = ['name', 'cpu', 'mem', 'gpu', 'vram'], names = [tr`세션`, tr`프로세서`, tr`메모리`, tr`그래픽`, tr`그래픽 메모리`], th = first => `<div class="r th">${cols.map((c, i) => `<button type="button" data-sort="${c}">${i ? names[i] : first}${ic('down')}</button>`).join('')}</div>`;
    v.children[3].innerHTML = `${th(tr`세션`)}<div class="body"></div><button type="button" class="more" data-fold="idle"></button><div class="body idle"></div>`;
    v.children[4].innerHTML = `${th(tr`프로그램`)}<div class="body"></div><button type="button" class="more" data-fold="rest"></button><div class="body"></div>`;
    v.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.sort) sort = localStorage.pcSort = b.dataset.sort; else { const k = b.dataset.fold; if (!k) return; wide.has(k) ? wide.delete(k) : wide.add(k); } use(v, M.use); });
    v.addEventListener('pointerover', e => { const w = e.target.closest('[data-who]')?.dataset.who ?? null; if (w !== lit) light(v, w); }); v.addEventListener('pointerleave', () => light(v, null));
  }
  const at = hover === null ? past.length - 1 : Math.max(0, Math.min(past.length - 1, hover)), p = past[at] ?? m.point;
  KINDS.forEach(([name, i, top, f], n) => {
    const c = v.firstChild.children[n], max = top(m); c.hidden = !max; if (!max) return; const all = p[i + 1], full = all / max, bar = c.children[1], W = bar.clientWidth;
    put(c.firstChild.lastChild, `<b class="${full > .9 ? 'hot' : ''}">${f(all)}</b>${max > 100 ? `<span>/ ${gb(max)}</span>` : ''}${full > .9 ? `<span class="hot">${tr`부족`}</span>` : ''}`);
    rows(bar, parts(m, n, max), x => { const e = el(x.k ? 'button' : 'div', `sg ${x.cls ?? ''}`, '<span></span>'); if (x.k) { e.type = 'button'; e.dataset.care = 'info'; e.dataset.v = x.k; } if (x.who) e.dataset.who = x.who; e.onpointermove = q => tip(q, e._t); e.onpointerleave = () => tip(); return e; }, (e, x) => { const w = (x.w / max) * W; e.style.width = `${(x.w / max) * 100}%`; e._t = `${x.name} ${f(x.v)}`; if (x.k) e.setAttribute('aria-label', e._t); const no = x.name.match(/^\d{1,3}(?=\s)/)?.[0], i1 = x.pic && w > 27 ? `<img src="/icon/${x.pic}.png" alt="">` : '', s = i1 && w < 78 ? i1 : no && w > 38 && w < 110 ? `<em>${no}</em>` : w > 64 ? `${i1}<em>${esc(x.name)}</em>${w > 130 ? `<b>${f(x.v)}</b>` : ''}` : ''; put(e.firstChild, s); });
    const cv = c.lastChild; cv.setAttribute('aria-label', tr`${name} 지난 ${back() / 60}분, 지금 ${f(all)}, 세션 ${f(p[i])}`);
    canvas(cv, (g, w, H) => {
      const N = back(), x = k => ((k + N - past.length) / (N - 1)) * w, y = q => H - (Math.min(q, max) / max) * (H - 2); g.fillStyle = '#f4f4f7'; g.beginPath(); g.roundRect(0, 0, w, H, 6); g.fill(); g.save(); g.clip();
      for (const [j, col] of [[i + 1, REST], [i, BLUE]]) { g.beginPath(); g.moveTo(x(0), H); past.forEach((q, k) => g.lineTo(x(k), y(q[j]))); g.lineTo(x(past.length - 1), H); g.fillStyle = col; g.fill(); } g.restore();
      if (hover !== null) { const X = x(at); g.strokeStyle = INK; g.lineWidth = 1; g.beginPath(); g.moveTo(X, 0); g.lineTo(X, H); g.stroke(); }
    });
  });
  put(v.children[1].lastChild.nodeName === 'SPAN' ? v.children[1].lastChild : v.children[1].appendChild(el('span', 'when')), hover === null ? tr`지난 ${back() / 60}분` : hms(p[0]));

  // 눌러 본 칸의 설명과 줄이는 방법
  const X = v.children[2], R1 = relief(m), c1 = card && (find(card) ?? (card[0] === '#' ? { k: card, name: { '#core': tr`${OS} 커널`, '#share': tr`공유 메모리`, '#sys': tr`기타 시스템`, '#app': tr`기타 프로그램`, '#odd': MAC ? tr`전체` : tr`기타` }[card], use: { '#sys': m.more.sys, '#app': m.more.app }[card]?.use, names: { '#sys': m.more.sys, '#app': m.more.app }[card]?.names } : null));
  if (X.childElementCount !== 2) X.replaceChildren(el('div'), el('div'));
  put(X.firstChild, c1 ? `<div class="card1">${c1.sys || card[0] === '#' ? '' : care.pic(c1.pic)}<div class="tx"><b>${esc(label(c1))}</b><span>${esc([WHAT[c1.name] ?? WHAT[card] ?? (c1.sys ? tr`${OS} 시스템 항목입니다.` : c1.n > 1 ? tr`프로세스 ${c1.n}개` : unused(c1, m)), c1.names?.length ? tr`${c1.names.join(', ')} 등` : '', card === '#core' && m.up > 2 * 86400 ? tr`마지막 시작 ${Math.floor(m.up / 86400)}일 전` : ''].filter(Boolean).join(' '))}</span>${c1.use ? `<p class="uses">${KINDS.map(([n, , , f], i) => (c1.use[i] ? `<span>${n} <b>${f(c1.use[i])}</b></span>` : '')).join('')}</p>` : ''}</div><div class="deeds">${deeds(c1)}</div><button type="button" class="icon" data-care="info" data-v="${esc(card)}" aria-label="${tr`닫기`}">${ic('x')}</button></div>` : '');
  const F = X.lastChild; if (!R1.list.length) put(F, ''); else { if (!F.firstChild || F._h === '') { F._h = null; F.replaceChildren(el('h3'), el('div', 'al')); } put(F.firstChild, R1.tight.length ? tr`${R1.tight.map(x => x[2]).join(', ')} 줄이기` : tr`사용량 줄이기`); rows(F.lastChild, R1.list.map(a => ({ key: a.k, a })), () => el('div', 'ar'), (e, { a }) => put(e, `${care.pic(a.pic)}<div class="tx"><b>${esc(label(a))}</b><span>${[...(R1.tight.length ? R1.tight.map(([j, , n]) => (a.use[j] >= .5 ? `${n} ${KINDS[j][3](a.use[j])}` : '')) : []), unused(a, m), a.slow ? tr`속도 낮춤` : ''].filter(Boolean).join(', ')}</span></div><div class="deeds">${deeds(a)}</div>`)); }

  for (const b of v.querySelectorAll('[data-sort]')) b.setAttribute('aria-pressed', b.dataset.sort === sort);
  const col = { cpu: 0, mem: 1, gpu: 2, vram: 3 }[sort], by = (a, b) => (col === undefined ? a.name.localeCompare(b.name, place) : b.all[col] - a.all[col]);
  // 세션 아래에 조작하는 프로그램을 붙인다. 세션이 실행한 것은 펼쳤을 때만 보인다.
  const line = s => { const hands = s.hands.filter(h => (h.use && h.mine) || h.now || m.point[0] - h.last < 180_000).map(h => ({ key: s.id + h.k, kid: 1, hand: 1, name: h.name, sub: h.title, all: h.use, now: h.now, how: `${h.what}, ${ago(h.now ? 0 : m.point[0] - h.last)}`, mouse: m.screen?.id === s.id && m.screen.k === h.k })), made = s.made.filter(g => g.use[1] > 80 || g.use[0] > 1).map(g => ({ key: `${s.id}+${g.name}`, kid: 1, name: g.name, sub: g.n > 1 ? tr`프로세스 ${g.n}개` : '', all: g.use, made: 1 })); return [{ key: s.id, who: s.id, s, name: s.name, sub: s.dir, all: s.all, busy: s.busy, kids: made.length }, ...[...hands, ...(wide.has(s.id) ? made : [])].map(k => ({ ...k, who: s.id }))]; };
  const active = s => s.busy || s.hands.some(h => h.now || h.mine), on = m.s.filter(active).sort(by), idle = m.s.filter(s => !active(s)).sort(by), T = v.children[3], R = v.children[4], fold = (b, k, name, sum) => { const o = wide.has(k); b.setAttribute('aria-expanded', o); put(b, `${ic(o ? 'down' : 'right')}${name}<span>${gb(sum)}</span>`); return o; }, paint = (e, x) => fillRow(e, x, m);
  T.hidden = !m.s.length; rows(T.children[1], on.flatMap(line), row, paint);
  T.children[2].hidden = !idle.length; const a = fold(T.children[2], 'idle', tr`대기 중인 세션 ${idle.length}개`, idle.reduce((u, s) => u + s.all[1], 0)); T.children[3].hidden = !a; rows(T.children[3], a ? idle.flatMap(line) : [], row, paint);
  const row1 = a => ({ key: a.k, a, name: a.name, sub: a.title || (a.n > 1 ? tr`프로세스 ${a.n}개` : ''), all: a.use, out: a.sys ? 1 : 2 }), sum1 = (n, x, k) => ({ key: k, name: n, sub: tr`프로세스 ${x.n}개`, all: x.use, out: k === '#sys' ? 1 : 2 }), A1 = m.rest.filter(a => !a.sys).map(row1), S1 = m.rest.filter(a => a.sys).map(row1);
  if (m.more.app.n) A1.push(sum1(tr`기타 프로그램`, m.more.app, '#app')); if (m.more.sys.n) S1.push(sum1(tr`기타 시스템`, m.more.sys, '#sys')); rows(R.children[1], A1.sort((a, b) => (a.key[0] === '#') - (b.key[0] === '#') || by(a, b)), row, paint);
  const o = fold(R.children[2], 'rest', tr`${OS} 시스템`, S1.reduce((n, x) => n + x.all[1], 0)); rows(R.lastChild, o ? S1.sort(by) : [], row, paint); if (lit) light(v, lit);
}
const cell = '<div class="c"><span></span><div class="bar1"><i></i><i></i></div></div>', row = x => { const e = el('div', `r${x.kid ? ' kid' : ''}${x.hand ? ' hand' : ''}`, `<div class="nm"></div>${cell.repeat(4)}`); if (x.who) e.dataset.who = x.who; return e; };
function fillRow(e, x, m) {
  put(e.children[0], `${x.s ? `<i class="dot${x.busy ? ' on' : ''}" title="${x.busy ? tr`작업 중` : tr`대기 중`}"></i>` : ''}${x.kids ? `<button type="button" data-fold="${esc(x.s.id)}" aria-expanded="${wide.has(x.s.id)}"><b>${esc(x.name)}</b>${ic(wide.has(x.s.id) ? 'down' : 'right')}</button>` : `${x.a && !x.a.sys ? care.pic(x.a.pic) : ''}<b>${esc(x.name)}</b>`}${x.sub ? `<span class="t">${esc(x.sub)}</span>` : ''}${x.how ? `<span class="chip1${x.now ? ' now' : ''}">${esc(x.how)}</span>` : ''}${x.mouse ? `<span class="chip1">${tr`마우스와 키보드`}</span>` : ''}${x.a?.can ? `<span class="deeds">${deeds(x.a, false)}</span>` : ''}`);
  if (!x.all) { for (const c of [...e.children].slice(1)) { put(c.firstChild, ''); c.lastElementChild.hidden = true; } return; }
  const top = [100, m.total, 100, m.room], own = x.s ? x.s.own : x.kid && !x.made ? [0, 0, 0, 0] : x.all;
  x.all.forEach((q, i) => { const c = e.children[i + 1], b = c.lastElementChild, a = Math.min(100, (Math.min(own[i], q) / top[i]) * 100); put(c.firstChild, i % 2 ? gb(q) : pct(q)); c.firstChild.className = q < .05 ? 'z' : ''; b.hidden = false; b.children[0].style.cssText = `width:${a}%;background:${x.out === 1 ? '#b4b6bf' : x.out ? APP : BLUE}`; b.children[1].style.cssText = `width:${Math.max(0, Math.min(100 - a, (q / top[i]) * 100 - a))}%;background:${PALE}`; });
}

// ---- 조작
const HANDS = `<p class="keys"><span><i style="background:${BLUE}"></i>${tr`조작`}</span><span><i style="background:${PALE}"></i>${tr`보기`}</span><span><i class="hatch"></i>${tr`대기`}</span></p>`;
function hands(v, m) {
  if (!v.firstChild) { v.append(el('div', 'hold'), el('div', 'below1', HANDS), el('div', 'lanes')); }
  if (!m.ready && !m.list.length) return put(v.children[0], `<p class="wait">${tr`기록을 읽는 중`}</p>`);
  const s = m.screen, wait = m.list.flatMap(h => h.lanes).filter(l => l.on && l.what === tr`대기` && m.at - l.last < 300_000);
  put(v.children[0], `<h3>${tr`마우스와 키보드`}</h3><p class="who2">${s ? `<i class="dot on"></i><b>${esc(s.name)}</b><span>${esc(s.what)}, ${ago(s.on ? 0 : m.at - s.last)}</span>` : `<b>${tr`조작하는 세션 없음`}</b>`}</p>${wait.length ? `<p class="who2 w"><i class="hatch"></i><b>${[...new Set(wait.map(l => esc(l.name)))].join(', ')}</b><span>${tr`대기 중`}</span></p>` : ''}`);
  const order = [...m.list].sort((a, b) => !!b.use - !!a.use || Math.max(...b.lanes.map(l => l.last)) - Math.max(...a.lanes.map(l => l.last)));
  rows(v.children[2], [{ key: '^', axis: 1 }, ...order.map(h => ({ key: h.k, h }))], x => (x.axis ? el('div', 'axis', '<canvas></canvas>') : el('section', 'prog', '<header></header><div></div>')), (e, x) => {
    if (x.axis) return canvas(e.firstChild, (g, w, h) => { g.font = '12px ' + getComputedStyle(document.body).fontFamily; g.fillStyle = SUB; g.textBaseline = 'middle'; const step = w < 420 ? 1200_000 : 600_000; for (let t = Math.ceil(m.from / step) * step; t < m.at - step * .35; t += step) { const X = ((t - m.from) / 3600_000) * w; g.textAlign = X < 18 ? 'left' : 'center'; g.fillText(hm(t), X, h / 2); } g.textAlign = 'right'; g.fillText(tr`지금`, w, h / 2); });
    const { h } = x, both = h.lanes.filter(l => l.on && l.n && m.at - l.last < 600_000).length > 1 && h.name !== 'Chrome';
    put(e.children[0], `<b>${esc(h.name)}</b>${h.title ? `<span class="t">${esc(h.title)}</span>` : ''}${h.front ? `<span class="chip1">${tr`활성 창`}</span>` : ''}${both ? `<span class="chip1">${tr`세션 2개가 사용`}</span>` : ''}<span class="uses">${h.use ? `<span>${tr`프로세서`} <b>${pct(h.use[0])}</b></span><span>${tr`메모리`} <b>${gb(h.use[1])}</b></span><span>${tr`그래픽`} <b>${pct(h.use[2])}</b></span>` : h.name === tr`화면 전체` || h.name.startsWith('Claude') ? '' : `<span>${tr`꺼짐`}</span>`}</span>`);
    rows(e.children[1], h.lanes.sort((a, b) => a.name.localeCompare(b.name, place)).map(l => ({ key: l.id, l })), () => el('div', 'lane', '<span class="ln"></span><canvas></canvas><span class="lt"></span>'), (r, { l }) => {
      put(r.children[0], esc(l.name)); put(r.children[2], `${esc(l.what)}, <b class="${l.now ? 'now' : ''}">${l.now ? tr`지금` : ago(m.at - l.last)}</b>`);
      const c = r.children[1]; c._l = l; c._m = m; c.setAttribute('role', 'img'); c.setAttribute('aria-label', tr`${l.name}, 조작 ${l.n}번, 마지막 ${hm(l.last)}`);
      canvas(c, (g, w, H) => { g.fillStyle = '#f4f4f7'; g.beginPath(); g.roundRect(0, 0, w, H, 4); g.fill(); g.save(); g.clip(); for (const kind of [0, 2, 1]) for (const [a, b, k] of l.ev) { if (k !== kind) continue; const X = Math.max(0, ((a - m.from) / 3600_000) * w), W = Math.max(2, ((b - Math.max(a, m.from)) / 3600_000) * w); if (k === 2) { g.strokeStyle = '#7b7d87'; g.lineWidth = 1; for (let q = X; q < X + Math.max(W, 5); q += 3) { g.beginPath(); g.moveTo(q, H - 3); g.lineTo(q + 5, 3); g.stroke(); } } else { g.fillStyle = k ? BLUE : PALE; g.fillRect(X, 3, W, H - 6); } } g.restore(); });
      c.onpointermove ??= ev => { const { _l: l, _m: m } = c, t = m.from + (ev.offsetX / c.clientWidth) * 3600_000, near = l.ev.reduce((a, b) => { const d = e => (t < e[0] ? e[0] - t : t > e[1] ? t - e[1] : 0); return !a || d(b) < d(a) ? b : a; }, null); if (near) tip(ev, `${hms(near[0])}${near[1] - near[0] > 1000 ? `–${hms(near[1])}` : ''} ${[tr`보기`, tr`조작`, tr`대기`][near[2]]}`); }; c.onpointerleave ??= () => tip();
    });
  });
}

// ---- 하루
const RAMP = ['#cce3fd', '#9dc8f7', '#6aabf1', '#338ced', '#1b64be', '#0e3d7e'], STEP = [0, 5000, 15000, 30000, 60000, 100000];
function day(v, m) {
  if (!v.firstChild) v.append(el('div', 'sum1'), el('div', 'below1', `<p class="keys ramp"><span>${tr`10분당 토큰`}</span>${RAMP.map((c, i) => `<span><i style="background:${c}"></i>${i ? `${man(STEP[i])}${i === 5 ? tr` 이상` : ''}` : tr`적음`}</span>`).join('')}</p>`), el('div', 'days'));
  if (!m.ready && !m.list.length) return put(v.children[0], `<p class="wait">${tr`기록을 읽는 중`}</p>`);
  const now = Math.min(143, Math.floor((m.at - m.from) / 600_000)), all = m.list.map(d => ({ ...d, name: d.name || tr`이름 없는 세션`, act: Object.keys(d.bins).filter(n => d.bins[n]).length * 10 })), G = new Map(); for (const d of all) (G.get(dirName(d.dir)) ?? G.set(dirName(d.dir), []).get(dirName(d.dir))).push(d);
  const total = all.reduce((n, d) => n + d.tokens, 0), at = Array.from({ length: now + 1 }, (_, n) => all.filter(d => d.bins[n]).length), most = Math.max(...at);
  put(v.children[0], `<dl><div><dt>${tr`24시간 토큰`}</dt><dd>${man(total)}</dd></div><div><dt>${tr`세션`}</dt><dd>${tr`${all.length}개`}</dd></div><div><dt>${tr`최대 동시 작업`}</dt><dd>${tr`${most}개`}<span>${hm(m.from + at.indexOf(most) * 600_000)}</span></dd></div></dl>`);
  const list = [...G].map(([k, l]) => [k, l.sort((a, b) => b.tokens - a.tokens)]).sort((a, b) => b[1].reduce((n, d) => n + d.tokens, 0) - a[1].reduce((n, d) => n + d.tokens, 0));
  rows(v.children[2], [{ key: '^', axis: 1 }, ...list.flatMap(([k, l]) => [{ key: `# ${k}`, title: k }, ...l.map(d => ({ key: d.id, d }))])], x => (x.axis ? el('div', 'axis', '<canvas></canvas>') : x.title ? el('h3', '', esc(x.title)) : el('div', 'lane', '<span class="ln"></span><canvas></canvas><span class="lt"></span>')), (e, x) => {
    if (x.axis) return canvas(e.firstChild, (g, w, h) => { g.font = '12px ' + getComputedStyle(document.body).fontFamily; g.fillStyle = SUB; g.textBaseline = 'middle'; const step = w < 420 ? 6 : 3; for (let t = new Date(m.from).setMinutes(0, 0, 0) + 3600_000; t < m.at - (w < 420 ? 7200_000 : 4500_000); t += 3600_000) { const H = new Date(t).getHours(), X = ((t - m.from) / 86400_000) * w; if (H % step) continue; g.textAlign = X < 18 ? 'left' : 'center'; g.fillText(H ? tr`${H}시` : tr`자정`, X, h / 2); } g.textAlign = 'right'; g.fillText(tr`지금`, w, h / 2); });
    if (!x.d) return; const { d } = x; put(e.children[0], `${d.busy ? `<i class="dot on" title="${tr`작업 중`}"></i>` : ''}${esc(d.name)}`); put(e.children[2], `<b>${man(d.tokens)}</b>${span(d.act)}`);
    const c = e.children[1]; c._d = d; canvas(c, (g, w, h) => { const W = w / 144; g.fillStyle = '#f4f4f7'; g.beginPath(); g.roundRect(0, 0, w, h, 4); g.fill(); g.save(); g.clip(); for (const [n, q] of Object.entries(d.bins)) if (q) { g.fillStyle = RAMP[STEP.findLastIndex(s => q >= s)]; g.fillRect(n * W, 0, Math.max(1, W - (W > 5 ? 1 : 0)), h); } g.restore(); });
    c.onpointermove ??= ev => { const n = Math.floor((ev.offsetX / c.clientWidth) * 144), q = c._d.bins[n]; tip(ev, `${hm(m.from + n * 600_000)}–${hm(m.from + (n + 1) * 600_000)} ${q ? tr`${q.toLocaleString(place)} 토큰` : tr`없음`}`); }; c.onpointerleave ??= () => tip();
  });
}

// ---- 서버
function ports(v, m) {
  if (!v.querySelector('.ports')) v.replaceChildren(el('section', 'tbl ports', `<div class="r th"><span>${tr`주소`}</span><span>${tr`프로그램`}</span><span>${tr`세션`}</span><span>${tr`실행 시간`}</span><span>${tr`메모리`}</span><span></span></div><div class="body"></div><p class="wait" hidden>${tr`실행 중인 서버 없음`}</p>`));
  const S = v.firstChild; S.lastChild.hidden = !!m.list.length; const born = b => { const d = new Date(b - 11644473600000), t = Date.now() - d; return t < 3600_000 ? tr`${Math.max(1, Math.floor(t / 60000))}분` : t < 86400_000 ? tr`${Math.floor(t / 3600_000)}시간` : tr`${Math.floor(t / 86400_000)}일`; };
  rows(S.children[1], m.list.map(g => ({ key: String(g.pid), g })), () => el('div', 'r', '<div></div>'.repeat(6)), (e, { g }) => [`<b>localhost:${g.ports.join(', ')}</b>${g.all ? `<span class="chip1">${tr`외부 접속 가능`}</span>` : ''}`, `<b>${esc(g.name)}</b>${g.what ? `<span class="t">${esc(g.what)}</span>` : ''}`, g.s ? esc(g.s) : '', born(g.born), gb(g.use[1]), g.me || !can ? '' : B('stop', String(g.pid), tr`끄기`)].forEach((h, i) => put(e.children[i], h)));
}

new ResizeObserver(() => { if (tab) draw(); }).observe(box);
