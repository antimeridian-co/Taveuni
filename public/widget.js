// 바탕화면 위젯, 그리고 구슬이나 메뉴 막대를 누르면 뜨는 작은 창(?pop). 앱과 같은 서버를 본다.
import { tr, place } from './lang.js';
import { ic, face, art, setSelves } from './ui.js';
import { dress } from './figure.js';
import { esc, words, lead } from './words.js';
import { put, hm, big } from './draw.js';
import { inApp, tell, hear, drag } from './frame.js';
import * as cal from './cal.js';

const $ = s => document.querySelector(s), pop = location.search === '?pop', body = document.body, box = $('#in');
const W = { likes: {}, notes: [], base: { folder: '', todo: [] }, rooms: new Map(), names: {}, pulse: null, said: '', gate: '', all: false }; let ws, build;
const send = (t, m = {}) => { if (ws?.readyState === 1) ws.send(JSON.stringify({ t, room: 'home', ...m })); };
let late; function toast(t, back) { const e = $('#toast'); e.textContent = t; if (back) { const b = document.createElement('button'); b.type = 'button'; b.className = 'txt'; b.textContent = tr`되돌리기`; b.onclick = () => { back(); e.hidden = true; }; e.append(b); } e.hidden = false; clearTimeout(late); late = setTimeout(() => (e.hidden = true), 4500); }
const open = at => (inApp ? tell(`open:${at}`) : window.open(`/#${at}`, 'taveuni'));
body.classList.toggle('pop1', pop);

// ---- 서버에서 오는 말
const roomOf = r => ({ ...r, items: new Map(r.items.map(i => [i.id, i])) });
const on = {
  all(m) {
    if (build && build !== m.build) return location.reload(); build = m.build;
    on.cards(m); W.rooms = new Map(m.rooms.map(r => [r.id, roomOf(r)])); W.notes = m.notes; W.base = m.base; on.likes(m); cal.setup(m.cal, m.likes);
  },
  cards(m) { W.names = Object.fromEntries(m.cards.map(c => [c.id, c.name])); W.gate = m.seats.find(s => s.id === m.cards.find(c => c.id === 'sec')?.engine)?.gate ?? W.gate; setSelves(m.cards.filter(c => c.kind === 'self' && !c.gone).map(c => c.id), Object.fromEntries(m.cards.filter(c => c.art).map(c => [c.id, c.art]))); if (m.look) dress({ all: m.look.all, who: Object.fromEntries(Object.entries(m.look.who).map(([id, k]) => [art(id), k])) }); },
  likes(m) { W.likes = m.likes; cal.like(m.likes); body.dataset.span = pop ? 'pop' : m.likes.span; send('pane', { pc: !pop && m.likes.parts.includes('pc') }); },
  desk: m => { W.notes = m.notes; }, base: m => { W.base = m.base; }, open: m => { W.rooms.set(m.at.id, roomOf(m.at)); },
  item: (m, r) => { r?.items.set(m.item.id, m.item); }, more: (m, r) => { const x = r?.items.get(m.id)?.parts[m.n]; if (x) x.text += m.text; }, person: (m, r) => { if (r) r.people = r.people.map(p => (p.id === m.person.id ? m.person : p)); },
  pulse: m => { W.pulse = m; }, wrote: m => toast({ add: tr`할 일에 추가됨`, finish: tr`완료됨` }[m.did] ?? tr`저장됨`, () => send('undo', { id: m.undo })), problem: m => toast(m.text),
};
function connect() { ws = new WebSocket(`ws://${location.host}`); ws.onclose = () => setTimeout(connect, 2000); ws.onmessage = e => { const m = JSON.parse(e.data); if (cal.take(m)) return; on[m.t]?.(m, W.rooms.get(m.room)); draw(); }; }

// ---- 칸
const rooms = () => [...W.rooms.values()].filter(r => !r.hidden && !r.away && r.people?.length), name = r => (r.kind === 'home' ? W.names.sec : r.name);
const works = () => rooms().map(r => ({ r, need: r.people.find(p => p.doing === 'asking'), busy: r.people.find(p => p.doing !== 'rest' && p.doing !== 'asking') })).filter(x => x.need || x.busy);
const doc = () => `${W.base.folder.split(/[\\/]/).pop()}/todo.md`, plain = s => s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*`<>]/g, '');
// 할 일: 날짜가 지난 것과 오늘 것, 비서에게 맡긴 것, 날짜 없는 것, 앞으로의 것, 문서에 있는 것 차례
function todos() {
  const end = new Date().setHours(24, 0, 0, 0), l = cal.todos().filter(e => !e.done).map(e => ({ k: e.loose ? 2 : e.at < end ? 0 : 3, at: e.at, html: `data-cal="done" data-v="${esc(e.id)}" data-on="1"`, go: `data-cal="open" data-v="${esc(e.id)}"`, text: e.title, from: cal.calOf(e.cal)?.name ?? '' }));
  for (const n of W.notes) if (!n.done) l.push({ k: 1, at: n.at ?? 9e15, html: `data-note="${n.id}"`, text: n.text, from: tr`비서에게 맡긴 일` });
  for (const g of W.base.todo) for (const i of g.items) if (!i.done) l.push({ k: 4, at: 0, html: `data-done="${i.id}"`, text: lead(plain(i.text)), all: plain(i.text), doc: true });
  return l.sort((a, b) => a.k - b.k || a.at - b.at);
}
const sec = (id, title, more, inner) => `<section class="p1" data-p="${id}"><h2><span>${title}</span>${more}</h2>${inner}</section>`;
// 일정, 할 일, 메모는 단추로 바꿔 보는 목록 하나로 묶는다. 아래에 적는 것도 지금 보는 목록에 들어간다.
const LISTS = { cal: 'event', todo: 'todo', memo: 'memo' }, tabs = () => (W.likes.parts ?? []).filter(k => LISTS[k]).map(k => LISTS[k]), tab = () => (tabs().includes(cal.kind()) ? cal.kind() : tabs()[0]);
const rowsOf = (l, n) => { const cut = W.all ? l.length : n, src = l.find(t => t.doc), row = t => `<li><button type="button" class="tick1" ${t.html} aria-label="${tr`완료`}" title="${tr`완료`}">${ic('check')}</button><button type="button" class="tt" ${t.go ?? 'data-open="todo"'}${t.all && t.all !== t.text ? ` title="${esc(t.all)}"` : ''}><b>${esc(t.text)}</b>${[t.k === 0 || t.k === 3 || (t.k === 1 && t.at < 9e15) ? day(t.at, t.k === 1) : '', t.k === 1 ? esc(t.from) : ''].filter(Boolean).map(x => `<span>${x}</span>`).join('')}</button></li>`; return l.length ? `<ul>${l.slice(0, cut).map(t => (t === src ? `<li class="whence">${esc(doc())}</li>` : '') + row(t)).join('')}</ul>${l.length > cut ? `<button type="button" class="more2" data-all>${tr`${l.length - cut}개 더`}</button>` : ''}` : `<p class="sub">${tr`없음`}</p>`; };
const SHOW = {
  event: () => `${cal.isToday() ? '' : `<h2><span>${esc(cal.dayName())}</span></h2>`}<div class="els">${cal.lines() || `<p class="sub">${tr`일정 없음`}</p>`}</div>`,
  todo: () => rowsOf(todos(), W.likes.span === 's' ? 5 : 8),
  memo: () => { const l = cal.loose().filter(e => e.kind === 'memo'), n = W.all ? l.length : 12; return l.length ? `<div class="memos">${l.slice(0, n).map(e => `<button type="button" style="--c:${e.color || '#d9a514'}" data-cal="open" data-v="${esc(e.id)}">${esc(e.title)}${e.loose ? '' : `<span>${day(e.at)}</span>`}</button>`).join('')}</div>${l.length > n ? `<button type="button" class="more2" data-all>${tr`${l.length - n}개 더`}</button>` : ''}` : `<p class="sub">${tr`메모 없음`}</p>`; },
};
const P = {
  cal: () => (pop ? `<section class="p1" data-p="cal"><div class="els"><h2><span>${tr`오늘`}</span></h2>${cal.lines() || `<p class="sub">${tr`일정 없음`}</p>`}</div></section>` : `<section class="p1" data-p="cal">${cal.mini(W.likes.span === 'l')}</section>`),
  list: () => { const l = tabs(), k = tab(); return `<section class="p1" data-p="list">${l.length > 1 ? cal.kinds(l, k) : ''}<div class="body1">${SHOW[k]()}</div></section>`; },
  todo: () => { const l = todos(); return sec('todo', tr`할 일`, l.length ? `<button type="button" class="sub" data-open="todo">${l.length}</button>` : '', rowsOf(l, 4)); },
  pc: () => { const v = W.pulse; if (!v) return ''; const m = (n, p, t) => `<button type="button" data-open="keep"><span>${n}</span><i><u style="width:${Math.min(100, p).toFixed(0)}%"${p > 90 ? ' class="hot"' : ''}></u></i><b>${t}</b></button>`; return sec('pc', tr`컴퓨터`, '', `<div class="ms">${m('CPU', v.cpu, `${Math.round(v.cpu)}%`)}${m(tr`메모리`, v.mem / v.all * 100, `${Math.round(v.mem / v.all * 100)}%`)}${v.disk ? m(tr`저장 공간`, (1 - v.disk.free / v.disk.all) * 100, tr`${big(v.disk.free)} 남음`) : ''}</div>`); },
  work: () => { const l = works(); return pop && !l.length ? '' : sec('work', tr`작업`, '', `<ul>${l.map(x => `<li><button type="button" class="wk1" data-open="room-${esc(x.r.id)}">${face((x.need ?? x.busy).id, x.need ? 'need' : 'busy')}<b>${esc(name(x.r))}</b><span class="${x.need ? 'bad1' : 'sub'}">${x.need ? tr`확인 필요` : tr`작업 중`}</span></button></li>`).join('') || `<p class="sub">${tr`진행 중인 작업 없음`}</p>`}</ul>`); },
};
const day = (t, hour) => { const d = new Date(t), now = new Date(); return d.toDateString() === now.toDateString() ? (hour ? hm(t) : tr`오늘`) : `${d.toLocaleDateString(place, { month: 'short', day: 'numeric' })}${hour ? ` ${hm(t)}` : ''}`; };

// 작은 창의 아래쪽. 비서에게 한 줄 보내고 그 답을 본다.
function talk() {
  const r = W.rooms.get('home'); if (!r || !W.said) return ''; const l = [...r.items.values()], q = l.findLast(i => i.kind === 'say' && i.text === W.said), a = q && l.findLast(i => i.kind === 'reply' && i.re === q.id); if (!q) return '';
  const text = a?.parts.filter(p => p.t === 'text').map(p => p.text).join('\n\n') ?? '', ask = a?.parts.some(p => p.state === 'open');
  return `<section class="p1 talk1"><p class="q1">${esc(q.text)}</p><div class="a1">${text ? words(text) : a?.state === 'error' ? `<p class="bad1">${esc(a.error ?? '')}</p>` : a && a.state !== 'working' ? '' : '<span class="dots"><u></u><u></u><u></u></span>'}</div>${ask ? `<button type="button" class="btn" data-open="room-home">${tr`열기`}</button>` : ''}</section>`;
}
let tall = 0;
function draw() {
  if (!build) return; const now = Date.now(), wide = !pop && W.likes.span === 'l';
  put($('#top'), `<b>${esc(new Date(now).toLocaleDateString(document.documentElement.lang || undefined, { month: 'long', day: 'numeric', weekday: 'long' }))}</b><div><button type="button" class="icon" data-cal="new" aria-label="${tr`추가`}" title="${tr`추가`}">${ic('plus')}</button><button type="button" class="icon" data-open="" aria-label="${tr`Taveuni 열기`}" title="${tr`Taveuni 열기`}">${ic('app')}</button></div>`);
  const order = pop ? ['work', 'cal', 'todo'] : [W.likes.parts.includes('cal') && 'cal', tabs().length && 'list', ...['pc', 'work'].filter(k => W.likes.parts.includes(k))].filter(Boolean), html = order.map(k => [k, P[k]()]).filter(x => x[1]);
  if (wide && order.includes('cal') && order.length > 1) put(box, `${html.find(x => x[0] === 'cal')[1]}<div class="rest1">${html.filter(x => x[0] !== 'cal').map(x => x[1]).join('')}</div>`); else put(box, html.map(x => x[1]).join('') + (pop ? talk() : ''));
  box.classList.toggle('two2', wide && order.includes('cal') && order.length > 1); cal.fit(box.querySelector('[data-p=cal] .month'));
  const f = $('#foot'); if (pop) { if (!f.firstChild) f.innerHTML = `<form class="ask1"><input name="t" maxlength="4000" autocomplete="off"><button class="send" aria-label="${tr`보내기`}" title="${tr`보내기`}">${ic('up')}</button></form>`; const off = W.gate === 'off', i = f.querySelector('input'); i.placeholder = off ? tr`AI를 연결하세요` : tr`${W.names.sec ?? tr`비서`}에게`; i.setAttribute('aria-label', i.placeholder); i.disabled = off; }
  else if (tabs().length) { if (!f.firstChild) f.innerHTML = '<form class="add1"></form>'; cal.adder(f.firstChild, tab()); } else f.replaceChildren();
  if (pop && W.said) $('#parts').scrollTop = 1e6; size();
}
// 내용만큼만 차지하게 창의 높이를 맞춘다
function size() { if (!pop && W.likes.span === 'l') return; const d = $('#ev'), h = Math.ceil(Math.max(innerHeight - $('#parts').clientHeight + box.offsetHeight, d.open ? d.offsetHeight + 28 : 0)); if (h !== tall) { tall = h; tell(`h:${h}`); } }

cal.wire({ send: (t, m) => send(t, m), toast, draw }); cal.hands(box); drag('#top');
const near = f => new MutationObserver(f).observe($('#ev'), { attributes: true, childList: true, subtree: true }); near(() => size());
addEventListener('click', e => {
  const b = e.target.closest?.('button'); if (!b || b.closest('dialog')) return; const d = b.dataset;
  if ('open' in d) open(d.open); else if (d.cal === 'new' && !pop) { const k = tab(); cal.edit(null, k === 'event' || !k ? { kind: 'event', day: cal.now() } : { kind: k, dated: false }); } else if (d.cal) { if (d.cal === 'kind') W.all = false; cal.press(b); } else if (d.note) { send('finish', { id: d.note, done: true }); toast(tr`완료됨`, () => send('finish', { id: d.note, done: false })); } else if (d.done) send('todo', { op: 'finish', id: d.done }); else if ('all' in d) { W.all = true; draw(); }
});
addEventListener('submit', e => { e.preventDefault(); const f = e.target; if (f.matches('.add1')) cal.quick(f, tab()); else if (f.matches('.ask1')) { const t = f.t.value.trim(); if (!t) return; W.said = t; send('say', { to: ['sec'], text: t }); f.t.value = ''; draw(); } }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && pop && !$('#ev').open) tell('close'); });
addEventListener('hashchange', () => { history.replaceState(null, '', location.pathname + location.search); W.said = ''; W.all = false; draw(); $('.ask1 input')?.focus(); });
addEventListener('resize', () => { cal.fit(box.querySelector('[data-p=cal] .month')); }); hear(() => {});
setInterval(() => { cal.today(); draw(); }, 30e3); connect();
