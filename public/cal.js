// 캘린더. 달력과 목록, 일정과 할 일과 메모를 적는 창. 앱과 바탕화면 위젯이 함께 쓴다.
import { tr, GAP } from './lang.js';
import { ic } from './ui.js';
import { esc } from './words.js';
import { put, hm } from './draw.js';
import { week } from './pick.js';

const DAY = 864e5, pad = n => String(n).padStart(2, '0'), $ = s => document.querySelector(s);
export const ymd = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const at0 = s => new Date(`${s}T00:00`), plus = (s, n) => { const d = at0(s); d.setDate(d.getDate() + n); return ymd(d); }, gap = (a, b) => Math.round((at0(b) - at0(a)) / DAY), clock = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const V = { cal: null, likes: {}, on: false, day: ymd(Date.now()), month: ymd(Date.now()).slice(0, 7), way: localStorage.calWay || 'month', got: { key: '', list: [] }, today: [], loose: [], todos: [], ahead: { key: '', list: [] }, pick: '', kind: localStorage.calKind || 'event' };
let send = () => {}, toast = () => {}, draw = () => {}, extra = () => [];
export function wire(o) { ({ send, toast, draw } = o); extra = o.extra ?? extra; }
const op = (o, m = {}) => send('cal', { op: o, ...m });
const L = () => document.documentElement.lang || undefined, say = (t, o) => new Date(t).toLocaleDateString(L(), o);

// ---- 서버의 답
export function setup(cal, likes) { V.cal = cal; V.likes = likes; week.first = first(); again(); }
export function like(l) { V.likes = l; week.first = first(); V.got.key = ''; }
function again() { V.got.key = V.ahead.key = ''; op('todos'); op('loose'); day1(); }
function day1() { V.now = ymd(Date.now()); const a = at0(V.now); op('range', { key: 'today', from: +a, to: +a + DAY }); }
export function take(m) {
  switch (m.t) {
    case 'cal': V.cal = m.cal; again(); break;
    case 'range': if (m.key === 'today') V.today = m.list; else if (m.key === 'ahead') V.ahead.list = m.list; else V.got = { key: m.key, list: m.list, done: true }; break;
    case 'loose': V.loose = m.list; break; case 'todos': V.todos = m.list; break;
    case 'called': if (m.op === 'move') toast(tr`${m.n}개 이동됨`); else toast({ add: tr`추가됨`, change: tr`저장됨`, remove: tr`삭제됨` }[m.op] ?? tr`저장됨`, m.undo && (() => send('undo', { id: m.undo }))); break;
    default: return false;
  }
  draw(); return true;
}
export const cals = () => V.cal?.cals ?? [], calOf = id => cals().find(c => c.id === id), view = () => V.cal, todos = () => V.todos, loose = () => V.loose, today = () => { if (V.now !== ymd(Date.now())) day1(); return V.today; };
export const placeOf = c => (c?.acc ? V.cal.accs.find(a => a.id === c.acc)?.name ?? '' : '');
export const full = c => { const p = placeOf(c); return p && p !== c.name ? `${c.name} (${p})` : c.name; };
// 적을 수 있는 캘린더
export const spots = kind => cals().filter(c => !c.ro && (c.event || (kind === 'todo' && c.todo)));
export const color = e => e.color || calOf(e.cal)?.color || '#60626b';

// ---- 보이는 날
const first = () => +V.likes.week || 0;
function span1() {
  const a = at0(`${V.month}-01`), lead = (a.getDay() - first() + 7) % 7, start = plus(`${V.month}-01`, -lead), days = new Date(a.getFullYear(), a.getMonth() + 1, 0).getDate(), weeks = Math.ceil((lead + days) / 7);
  return { start, weeks, end: plus(start, weeks * 7) };
}
function need() { const { start, end } = span1(), key = `${start}|${end}`; if (V.got.key !== key) { V.got = { ...V.got, key }; op('range', { key, from: +at0(start), to: +at0(end) }); } }
const month = n => { const d = at0(`${V.month}-01`); d.setMonth(d.getMonth() + n); V.month = ymd(d).slice(0, 7); V.day = V.month === V.now.slice(0, 7) ? V.now : `${V.month}-01`; };
const list = () => [...V.got.list, ...extra(+at0(span1().start), +at0(span1().end))];
const on = (l, d) => l.filter(e => e.day <= d && (e.last ?? e.day) >= d);
// 오늘부터 이레
export function week1() {
  const a = ymd(Date.now()), to = plus(a, 7), days = Array.from({ length: 7 }, (_, i) => plus(a, i)); if (V.ahead.key !== a) { V.ahead.key = a; op('range', { key: 'ahead', from: +at0(a), to: +at0(to) }); } if (!days.includes(V.pick)) V.pick = a;
  const l = [...V.ahead.list, ...extra(+at0(a), +at0(to))].sort((x, y) => y.all - x.all || x.at - y.at), rest = hot1(l);
  return days.map(d => { const mine = on(l, d), at = at0(d); return { day: d, n: +d.slice(8), now: d === a, on: d === V.pick, off: at.getDay() === 0 || rest.has(d), dow: say(at, { weekday: 'short' }), name: say(at, { month: 'long', day: 'numeric', weekday: 'long' }), list: mine, dots: [...new Set(mine.filter(e => !e.done).map(color))].slice(0, 3) }; });
}
// 쉬는 날만 붉게. 기념일에는 설명이 한 줄 더 붙어 온다.
const hot1 = l => new Set(l.filter(e => V.cal?.accs.find(a => a.id === calOf(e.cal)?.acc)?.place === 'day' && !/\n/.test(e.note)).map(e => e.day));
let moon; const lunar = d => { try { moon ??= new Intl.DateTimeFormat(/^ko/.test(L() ?? '') ? 'en-u-ca-dangi' : 'en-u-ca-chinese', { month: 'numeric', day: 'numeric' }); const p = moon.formatToParts(at0(d)), g = k => p.find(x => x.type === k)?.value; return `${g('month').replace('bis', '')}.${g('day')}`; } catch { return ''; } };

export const head = () => `<div><h1>${esc(say(at0(`${V.month}-01`), { year: 'numeric', month: 'long' }))}</h1><span class="step"><button type="button" class="icon" data-cal="prev" aria-label="${tr`이전 달`}" title="${tr`이전 달`}">${ic('left')}</button><button type="button" class="icon" data-cal="next" aria-label="${tr`다음 달`}" title="${tr`다음 달`}">${ic('right')}</button></span><button type="button" class="btn" data-cal="now">${tr`오늘`}</button><div class="end"><div class="seg" role="group" aria-label="${tr`보기`}">${[['month', tr`달력`], ['list', tr`목록`]].map(([k, n]) => `<button type="button" data-cal="way" data-v="${k}" aria-pressed="${V.way === k}">${n}</button>`).join('')}</div><button type="button" class="btn pri" data-cal="new">${ic('plus')}${tr`추가`}</button></div></div>`;

// ---- 달력. 여러 날에 걸친 일은 그 주의 칸들을 이어 한 줄로 그린다.
export function lanes(l, start) {
  const out = [], used = [];
  for (const e of l.filter(e => e.day < plus(start, 7) && (e.last ?? e.day) >= start).sort((a, b) => a.day.localeCompare(b.day) || (b.last ?? b.day).localeCompare(a.last ?? a.day) || b.all - a.all || a.at - b.at)) {
    const a = Math.max(0, gap(start, e.day)), b = Math.min(6, gap(start, e.last ?? e.day)); let n = 0; while (used[n]?.slice(a, b + 1).some(Boolean)) n++;
    (used[n] ??= Array(7).fill(false)).fill(true, a, b + 1); out.push({ e, a, b, n, from: e.day >= start, to: (e.last ?? e.day) < plus(start, 7) });
  }
  return out;
}
const KINDS = [['event', tr`일정`], ['todo', tr`할 일`], ['memo', tr`메모`]];
const mark = e => (e.kind === 'todo' ? `<i class="tk${e.done ? ' on' : ''}"></i>` : e.kind === 'memo' ? `<i class="mm1"></i>` : e.all ? '' : '<i class="dt"></i>');
const chip = (e, cls = '', style = '') => `<button type="button" class="ev${e.all || e.kind === 'memo' ? ' bar1' : ''}${e.done ? ' did1' : ''}${cls}" style="--c:${color(e)};${style}" ${e.note1 ? 'data-list="todo"' : `data-cal="open" data-v="${esc(e.id)}"`} ${e.note1 || calOf(e.cal)?.ro ? '' : 'draggable="true"'} title="${esc(e.title)}">${mark(e)}${e.all ? '' : `<time>${hm(e.at)}</time>`}<span>${esc(e.title)}</span></button>`;
export function grid(l, { rows = 3, small = false } = {}) {
  const { start, weeks } = span1(), hot = hot1(l), half = d => { const m = lunar(d); return /\.(1|15)$/.test(m) ? m : ''; }; // 음력은 초하루와 보름만 적는다. 나머지는 날짜를 누르면 옆에 나온다.
  return `<div class="dows">${Array.from({ length: 7 }, (_, i) => `<span class="${(i + first()) % 7 === 0 ? 'sun' : ''}">${say(at0(plus(start, i)), { weekday: small ? 'narrow' : 'short' })}</span>`).join('')}</div>${Array.from({ length: weeks }, (_, w) => {
    const s = plus(start, w * 7), p = lanes(l, s), over = Array(7).fill(0); for (const x of p) if (x.n >= rows) for (let i = x.a; i <= x.b; i++) over[i]++;
    // 다 들어가지 않는 날은 마지막 줄을 비우고 남은 개수를 적는다
    const cut = i => over[i] > 0, seen = p.filter(x => x.n < rows - 1 || (x.n === rows - 1 && !over.slice(x.a, x.b + 1).some(Boolean))), more = i => p.filter(x => x.a <= i && x.b >= i).length - seen.filter(x => x.a <= i && x.b >= i).length;
    return `<div class="wk" style="--n:${rows}">${Array.from({ length: 7 }, (_, i) => { const d = plus(s, i), n = +d.slice(8); return `<div class="dy${d.slice(0, 7) === V.month ? '' : ' far'}${d === V.now ? ' now' : ''}${d === V.day ? ' at' : ''}${(i + first()) % 7 === 0 || hot.has(d) ? ' sun' : ''}" style="grid-column:${i + 1}" data-day="${d}"><button type="button" data-cal="day" data-v="${d}" aria-label="${esc(say(at0(d), { month: 'long', day: 'numeric', weekday: 'long' }))}"><b>${n}</b></button>${V.likes.lunar && !small ? `<small>${half(d)}</small>` : ''}</div>`; }).join('')}${small ? '' : seen.map(x => chip(x.e, `${x.from ? '' : ' cont'}${x.to ? '' : ' goes'}`, `grid-row:${x.n + 2};grid-column:${x.a + 1}/${x.b + 2}`)).join('')}${small ? Array.from({ length: 7 }, (_, i) => { const d = on(l, plus(s, i)); return d.length ? `<span class="dots1" style="grid-column:${i + 1}">${d.slice(0, 3).map(e => `<i style="background:${color(e)}"></i>`).join('')}</span>` : ''; }).join('') : Array.from({ length: 7 }, (_, i) => (cut(i) || more(i) ? `<button type="button" class="more1" data-cal="day" data-v="${plus(s, i)}" style="grid-column:${i + 1};grid-row:${rows + 1}">+${more(i)}</button>` : '')).join('')}</div>`; }).join('')}`;
}
export const line = (e, { date = false } = {}) => { const c = calOf(e.cal); return `<div class="el${e.done ? ' did1' : ''}" style="--c:${color(e)}">${e.kind === 'todo' && !c?.ro ? `<button type="button" class="tick1${e.done ? ' on' : ''}" data-cal="done" data-v="${esc(e.id)}" data-on="${e.done ? '' : 1}" aria-label="${e.done ? tr`완료 취소` : tr`완료`}" title="${e.done ? tr`완료 취소` : tr`완료`}">${ic('check')}</button>` : '<i class="cb"></i>'}<button type="button" ${e.note1 ? 'data-list="todo"' : `data-cal="open" data-v="${esc(e.id)}"`}><b>${esc(e.title)}</b><span>${[date && esc(say(at0(e.day), { month: 'short', day: 'numeric', weekday: 'short' })), e.loose ? '' : e.all ? (e.last > e.day ? tr`${esc(say(at0(e.last), { month: 'short', day: 'numeric' }))}까지` : date ? '' : tr`종일`) : `${hm(e.at)}${e.end > e.at ? `–${hm(e.end)}` : ''}`, e.place && esc(e.place), e.note1 ? tr`비서에게 맡긴 일` : esc(c?.name ?? '')].filter(Boolean).join(GAP)}</span></button></div>`; };

export function page(box) {
  need(); if (!box.firstChild) box.innerHTML = '<div class="month"></div><aside class="dayside"></aside>';
  const [main, side] = box.children, l = list(), { weeks } = span1(); box.classList.toggle('way2', V.way === 'list');
  if (V.way === 'month') { main.className = 'month'; put(main, grid(l, { rows: Math.max(1, Math.floor(((box.clientHeight - 34) / weeks - 40) / 24)) })); }
  else { main.className = 'agenda'; const days = [...new Set(l.filter(e => e.day.slice(0, 7) === V.month).map(e => e.day))].sort(); put(main, days.map(d => `<section><h3${d === V.now ? ' class="now"' : ''}>${esc(say(at0(d), { month: 'long', day: 'numeric', weekday: 'long' }))}</h3>${l.filter(e => e.day === d).map(e => line(e)).join('')}</section>`).join('') || `<p class="wait">${tr`일정 없음`}</p>`); }
  const d = V.day, mine = on(l, d); if (!side.firstChild) side.innerHTML = '<header></header><div class="els"></div><form class="add1"></form><div class="calset"></div>'; const [h, els, f, set] = side.children;
  put(h, `<h2>${esc(say(at0(d), { month: 'long', day: 'numeric', weekday: 'long' }))}</h2>${V.likes.lunar ? `<span class="sub">${tr`음력 ${lunar(d)}`}</span>` : ''}`); put(els, mine.map(e => line(e)).join('') || `<p class="sub">${tr`일정 없음`}</p>`); adder(f);
  put(set, `<h3>${tr`캘린더`}<button type="button" class="txt" data-goset="cal">${tr`연결`}</button></h3>${cals().map(c => `<button type="button" class="cl1" role="checkbox" aria-checked="${c.on}" data-cal="show" data-v="${c.id}" data-on="${c.on ? '' : 1}"><i style="--c:${c.color}">${c.on ? ic('check') : ''}</i><span>${esc(c.name)}</span></button>`).join('')}`);
}
// 위젯에 넣는 달력. 넓으면 일정까지 적고, 좁으면 점만 찍는다.
let deep = 3;
export const mini = wide => { need(); return `<div class="mh1"><b>${esc(say(at0(`${V.month}-01`), { year: 'numeric', month: 'long' }))}</b><button type="button" class="icon" data-cal="prev" aria-label="${tr`이전 달`}" title="${tr`이전 달`}">${ic('left')}</button><button type="button" class="icon" data-cal="next" aria-label="${tr`다음 달`}" title="${tr`다음 달`}">${ic('right')}</button></div><div class="month${wide ? '' : ' dots2'}">${grid(list(), wide ? { rows: deep } : { small: true })}</div>`; };
export const fit = m => { if (!m || m.classList.contains('dots2')) return; const n = Math.max(1, Math.floor(((m.clientHeight - 34) / span1().weeks - 40) / 24)); if (n !== deep) { deep = n; draw(); } };
export const now = () => V.day, isToday = () => V.day === V.now, dayName = () => say(at0(V.day), { month: 'long', day: 'numeric', weekday: 'long' }), lines = () => { need(); return on(list(), V.day).map(e => line(e)).join(''); };
// 한 줄로 더하기. "15:00 회의", "오후 3시 회의", "3pm meeting"처럼 시각을 앞에 적으면 그 시각에 넣는다.
const ADD = { event: tr`일정 추가`, todo: tr`할 일 추가`, memo: tr`메모 추가` };
export const kinds = (l = KINDS.map(k => k[0]), now = V.kind) => `<div class="seg" role="group">${KINDS.filter(k => l.includes(k[0])).map(([k, n]) => `<button type="button" data-cal="kind" data-v="${k}" aria-pressed="${now === k}">${n}</button>`).join('')}</div>`, kind = () => V.kind;
// only: 이 갈래에만 넣는다. 갈래를 고르는 단추는 부른 쪽에서 그린다.
export function adder(f, only) { const k = only ?? V.kind; if (!f.firstChild) f.innerHTML = `<input name="t" autocomplete="off">${only ? '' : '<div></div>'}`; const i = f.firstChild; i.placeholder = ADD[k]; i.setAttribute('aria-label', ADD[k]); i.maxLength = k === 'memo' ? 1000 : 300; if (!only) put(f.lastChild, kinds()); }
// 적은 글의 앞이나 뒤에 있는 시각을 읽는다. 1시부터 6시까지는 오전이라고 쓰지 않으면 오후로 본다.
const TIMES = [[String.raw`(?<h>\d{1,2})(?::(?<m>\d\d))?\s*(?<d>am|pm)`, '\\s+'], [String.raw`(?:(?<d>오전|오후|새벽|아침|낮|저녁|밤|am|pm)\s*)?(?<h>\d{1,2})(?::(?<m>\d\d)|(?<w>시)(?:\s*(?<b>반)|\s*(?<n>\d{1,2})분)?)(?:에)?`, '\\s+'], [String.raw`(?<h>\d{1,2})(?:[:.](?<m>\d\d))?\s*Uhr`, '\\s+'], [String.raw`(?<h>(?:[7-9]|1\d|2[0-3])(?=h)|\d{1,2}(?=h\d))h(?<m>\d\d)?`, '\\s+'], [String.raw`(?<d>午前|午後|上午|下午|晚上)?\s*(?<h>\d{1,2})[時时点點](?:(?<b>半)|(?<n>\d{1,2})分)?`, '\\s*']]
  .flatMap(([t, gap]) => [new RegExp(`^${t}${gap}(?<t>\\D.*)$`, 'i'), new RegExp(`^(?<t>.*?\\D)${gap}${t}$`, 'i')]);
export function timed(s) {
  for (const r of TIMES) {
    const g = s.match(r)?.groups; if (!g) continue; const d = (g.d ?? '').toLowerCase(), mm = g.b ? 30 : +(g.m ?? g.n ?? 0); let h = +g.h;
    if (/오후|낮|저녁|pm|午後|下午|晚上/.test(d) || (d === '밤' && h > 5)) { if (h < 12) h += 12; else if (h === 12 && /저녁|밤|晚上/.test(d)) continue; } else if (/오전|새벽|am|午前|上午/.test(d)) { if (h === 12) h = 0; } else if (!d && g.w && h > 0 && h < 7) h += 12;
    if (h < 24 && mm < 60) return { time: `${pad(h)}:${pad(mm)}`, title: g.t.trim() };
  }
  return null;
}
// only가 있으면 그 갈래에 넣고, 할 일과 메모에는 날짜를 붙이지 않는다.
export function quick(f, only, day = V.day) {
  const s = f.t.value.trim(); if (!s) return; const kind = only ?? V.kind, t = kind === 'event' ? timed(s) : null, end = t && new Date(+new Date(`${day}T${t.time}`) + 36e5);
  op('add', { it: { kind, title: t?.title ?? s, ...((kind === 'event' || !only) && { start: t ? `${day}T${t.time}` : day }), ...(t && { end: `${ymd(end)}T${clock(end)}` }), ...(t && { bell: 10 }) } }); f.t.value = '';
}

// ---- 적는 창
const RULES = [['', tr`반복 안 함`], ['FREQ=DAILY', tr`매일`], ['FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', tr`평일마다`], ['FREQ=WEEKLY', tr`매주`], ['FREQ=WEEKLY;INTERVAL=2', tr`2주마다`], ['FREQ=MONTHLY', tr`매월`], ['FREQ=YEARLY', tr`매년`]], BELLS = [['', tr`알림 없음`], [0, tr`시작할 때`], [5, tr`5분 전`], [10, tr`10분 전`], [30, tr`30분 전`], [60, tr`1시간 전`], [1440, tr`하루 전`], [10080, tr`일주일 전`]];
const INKS = ['', '#c4412a', '#d98324', '#8a7a12', '#2f7d4f', '#1f6fcf', '#5b57c7', '#a0468f', '#60626b'];
const parted = r => { const u = r.match(/;UNTIL=(\d{4})(\d\d)(\d\d)/); return { base: r.replace(/;UNTIL=\w+/, ''), until: u ? `${u[1]}-${u[2]}-${u[3]}` : '' }; };
const all1 = () => [...V.got.list, ...V.today, ...V.loose, ...V.todos];
export function edit(e, more = {}) {
  const d = $('#ev'), f = d.querySelector('form'), c = calOf(e?.cal), ro = !!c?.ro, S = { kind: e?.kind ?? more.kind ?? V.kind, scope: 'one', color: e?.color ?? '', dated: e ? !e.loose : more.dated ?? (more.kind !== 'memo' || !!more.day), all: e ? e.all : true };
  const day = more.day ?? (e && !e.loose ? e.day : V.day), hour = new Date(Date.now() + 36e5 - Date.now() % 36e5), v = { title: e?.title ?? '', a: e?.loose ? day : e?.day ?? day, b: e?.loose ? day : e?.last ?? e?.day ?? day, at: e && !e.all && !e.loose ? clock(e.at) : clock(hour), et: e && !e.all && !e.loose ? clock(e.end) : clock(+hour + 36e5), place: e?.place ?? '', note: e?.note ?? '', bell: e?.bell ?? '', cal: e?.cal ?? V.cal.to[S.kind], ...parted(e?.rule ?? '') };
  if (e && !e.all && !e.loose) v.b = ymd(e.end);
  const keep = () => { for (const k of Object.keys(v)) if (f[k]?.value !== undefined) v[k] = f[k].value; }, opt = (l, now) => l.map(([k, n]) => `<option value="${esc(String(k))}"${String(k) === String(now) ? ' selected' : ''}>${esc(n)}</option>`).join('');
  const row = (name, body) => `<span>${name}</span>${body}`, sw = (k, on, name) => `<button type="button" class="sw" role="switch" aria-checked="${on}" aria-label="${name}" data-${k}><i></i></button>`;
  const paint = () => {
    const event = S.kind === 'event', dated = event || S.dated, l = spots(S.kind), to = l.some(x => x.id === v.cal) ? v.cal : V.cal.to[S.kind], odd = v.base && !RULES.some(r => r[0] === v.base);
    f.innerHTML = `<header>${e ? `<span class="sub">${esc(KINDS.find(k => k[0] === S.kind)[1])}</span>` : `<div class="seg">${KINDS.map(([k, n]) => `<button type="button" data-k="${k}" aria-pressed="${S.kind === k}">${n}</button>`).join('')}</div>`}<button type="button" class="icon" data-x aria-label="${tr`닫기`}" title="${tr`닫기`}">${ic('x')}</button></header><div class="body1">
      ${S.kind === 'memo' ? `<textarea name="title" rows="4" maxlength="1000" placeholder="${tr`메모`}" required>${esc(v.title)}</textarea>` : `<input name="title" class="ttl" maxlength="300" placeholder="${tr`제목`}" autocomplete="off" required value="${esc(v.title)}">`}
      <div class="rows5">${event ? '' : row(tr`날짜`, `<div>${sw('dated', S.dated, tr`날짜`)}${dated ? `<at-pick type="date" name="a" value="${v.a}" required aria-label="${tr`시작 날짜`}"></at-pick>${S.all || S.kind === 'memo' ? '' : `<at-pick type="time" name="at" value="${v.at}" required aria-label="${tr`시작 시각`}"></at-pick>`}` : ''}</div>`)}${dated && S.kind !== 'memo' ? row(tr`종일`, `<div>${sw('all', S.all, tr`종일`)}</div>`) : ''}
      ${event ? row(tr`시작`, `<div><at-pick type="date" name="a" value="${v.a}" required aria-label="${tr`시작 날짜`}"></at-pick>${S.all || S.kind === 'memo' ? '' : `<at-pick type="time" name="at" value="${v.at}" required aria-label="${tr`시작 시각`}"></at-pick>`}</div>`) + row(tr`끝`, `<div><at-pick type="date" name="b" value="${v.b}" required aria-label="${tr`종료 날짜`}"></at-pick>${S.all || S.kind === 'memo' ? '' : `<at-pick type="time" name="et" value="${v.et}" required aria-label="${tr`종료 시각`}"></at-pick>`}</div>`) : ''}
      ${dated ? row(tr`반복`, `<div><select name="base" aria-label="${tr`반복`}">${opt(RULES, v.base)}${odd ? `<option value="${esc(v.base)}" selected>${v.base === '1' ? tr`반복` : tr`사용자 지정 반복`}</option>` : ''}</select>${v.base && v.base !== '1' ? `<label class="until">${tr`반복 종료일`}<at-pick type="date" name="until" value="${v.until}"></at-pick></label>` : ''}</div>`) + row(tr`알림`, `<select name="bell" aria-label="${tr`알림`}">${opt(BELLS.some(b => String(b[0]) === String(v.bell)) ? BELLS : [...BELLS, [v.bell, tr`${v.bell}분 전`]], v.bell)}</select>`) : ''}
      ${event ? row(tr`장소`, `<input name="place" maxlength="300" aria-label="${tr`장소`}" autocomplete="off" value="${esc(v.place)}">`) : ''}${S.kind === 'memo' ? '' : row(tr`메모`, `<textarea name="note" rows="2" maxlength="10000" aria-label="${tr`메모`}">${esc(v.note)}</textarea>`)}
      ${row(tr`캘린더`, `<select name="cal" aria-label="${tr`저장할 곳`}">${(ro ? [c] : l).map(x => `<option value="${x.id}"${x.id === (ro ? c.id : to) ? ' selected' : ''}>${esc(full(x))}</option>`).join('')}</select>`)}
      <span>${tr`색`}</span><div class="inks" role="radiogroup" aria-label="${tr`색`}">${INKS.map(k => `<button type="button" role="radio" data-ink="${k}" aria-checked="${S.color === k}" aria-label="${k ? k : tr`캘린더 색`}" style="--c:${k || calOf(to)?.color || '#60626b'}"></button>`).join('')}</div></div></div>
      <footer class="foot">${e && !ro ? `<button type="button" class="btn" data-del>${tr`삭제`}</button>` : ''}${e?.rule && !ro ? `<div class="seg" role="group" aria-label="${tr`수정할 범위`}">${[['one', tr`이 일정만`], ['all', tr`전체`]].map(([k, n]) => `<button type="button" data-scope="${k}" aria-pressed="${S.scope === k}">${n}</button>`).join('')}</div>` : ''}<span class="sub">${ro ? tr`읽기 전용` : ''}</span>${ro ? '' : `<button type="button" class="btn" data-x>${tr`취소`}</button><button class="btn pri">${tr`저장`}</button>`}</footer>`;
    S.a = v.a; S.at = v.at; if (ro) for (const x of f.querySelectorAll('input,textarea,select,at-pick,.sw,.inks button')) x.disabled = true;
  };
  f.onclick = q => {
    const b = q.target.closest('button'); if (!b) return; const z = b.dataset;
    if ('x' in z) return d.close(); if ('del' in z) { op('remove', { id: e.id, scope: S.scope }); return d.close(); } if (b.type === 'submit' || !Object.keys(z).length) return; keep();
    if (z.k) { S.kind = z.k; if (z.k !== 'event') S.all = true; S.dated = z.k !== 'memo' || !!more.day; v.cal = V.cal.to[z.k]; } if ('dated' in z) S.dated = !S.dated; if ('all' in z) { S.all = !S.all; if (!S.all && v.b === v.a && v.et <= v.at) v.b = plus(v.a, 1); } if (z.scope) S.scope = z.scope; if ('ink' in z) S.color = z.ink; paint();
  };
  f.onchange = q => { if (q.target.name === 'base') { keep(); paint(); } 
    // 시작을 옮기면 길이를 그대로 두고 끝도 함께 옮긴다
    if (q.target.name === 'a' && f.b?.value && f.a.value) { f.b.value = plus(f.b.value, gap(S.a, f.a.value)); S.a = f.a.value; }
    if (q.target.name === 'at' && f.et?.value && f.b.value && f.at.value) { const z = +new Date(`${f.b.value}T${f.et.value}`) + (+new Date(`2026-01-01T${f.at.value}`) - +new Date(`2026-01-01T${S.at}`)); f.et.value = clock(z); f.b.value = ymd(z); S.at = f.at.value; } };
  f.onsubmit = q => {
    q.preventDefault(); keep(); if (ro) return; const event = S.kind === 'event', dated = event || S.dated, all = S.all || S.kind === 'memo', it = { title: v.title, color: S.color };
    if (S.kind !== 'memo') it.note = v.note; if (event) it.place = v.place;
    if (!dated) { if (!e?.loose) it.start = ''; } else { const a = all ? v.a : `${v.a}T${v.at}`, b = !event ? a : all ? v.b : `${v.b}T${v.et}`; if (b < a) return toast(tr`종료 시각이 시작 시각보다 빠릅니다.`); Object.assign(it, { start: a, end: b }); it.bell = v.bell === '' ? null : +v.bell; if (v.base !== '1') it.rule = v.base ? `${v.base}${v.until ? `;UNTIL=${all ? v.until.replace(/-/g, '') : new Date(`${v.until}T23:59:59`).toISOString().replace(/[-:]|\.\d+/g, '')}` : ''}` : ''; }
    if (e) { if (it.rule === (e.rule || '')) delete it.rule; if (f.cal.value !== e.cal) it.cal = f.cal.value; op('change', { id: e.id, it, scope: S.scope }); } else op('add', { it: { ...it, kind: S.kind, cal: f.cal.value } }); d.close();
  };
  d.onclick = q => { if (q.target === d) d.close(); }; paint(); d.tabIndex = -1; d.showModal(); (e ? d : f.title).focus();
}

// ---- 누른 것
export function press(b) {
  const { cal: c, v } = b.dataset;
  switch (c) {
    case 'prev': month(-1); break; case 'next': month(1); break; case 'now': V.month = V.now.slice(0, 7); V.day = V.now; break; case 'way': V.way = localStorage.calWay = v; break;
    case 'day': V.day = v; if (v.slice(0, 7) !== V.month) V.month = v.slice(0, 7); break; case 'kind': V.kind = localStorage.calKind = v; break;
    case 'pick': V.pick = v; break; case 'new': edit(null, { day: v || V.day }); return; case 'note': edit(null, { kind: 'memo' }); return; case 'open': { const e = all1().find(x => x.id === v); if (e) edit(e); return; }
    case 'done': op('change', { id: v, it: { done: b.dataset.on === '1' }, scope: 'one' }); return; case 'show': op('show', { id: v, on: b.dataset.on === '1' }); return;
  }
  draw();
}
// 날짜를 두 번 누르면 그날에 적고, 끌어다 놓으면 그날로 옮긴다. 휠로 달을 넘긴다.
export function hands(box) {
  box.addEventListener('dblclick', e => { const d = e.target.closest('[data-day]'); if (d) edit(null, { day: d.dataset.day }); });
  box.addEventListener('submit', e => { if (e.target.matches('.add1')) { e.preventDefault(); quick(e.target); } });
  box.addEventListener('dragstart', e => { const b = e.target.closest?.('.ev'); if (b?.dataset.v) { e.dataTransfer.setData('text/taveuni', b.dataset.v); e.dataTransfer.effectAllowed = 'move'; box.classList.add('moving'); } });
  box.addEventListener('dragend', () => { box.classList.remove('moving'); for (const x of box.querySelectorAll('.over')) x.classList.remove('over'); });
  const cell = e => (e.dataTransfer?.types.includes('text/taveuni') ? e.target.closest?.('[data-day]') : null);
  box.addEventListener('dragover', e => { const c = cell(e); if (!c) return; e.preventDefault(); if (!c.classList.contains('over')) { for (const x of box.querySelectorAll('.over')) x.classList.remove('over'); c.classList.add('over'); } });
  box.addEventListener('drop', e => { const c = cell(e), x = c && all1().find(y => y.id === e.dataTransfer.getData('text/taveuni')); if (!x) return; e.preventDefault(); const n = gap(x.day, c.dataset.day); if (!n) return; const go = t => `${plus(ymd(t), n)}T${clock(t)}`; op('change', { id: x.id, scope: 'one', it: x.all ? { start: plus(x.day, n), end: plus(x.last ?? x.day, n) } : { start: go(x.at), end: go(x.end) } }); });
  let late = 0; box.addEventListener('wheel', e => { if (!e.target.closest('.month') || V.way !== 'month' || Math.abs(e.deltaY) < 20 || Date.now() - late < 260) return; late = Date.now(); month(e.deltaY > 0 ? 1 : -1); draw(); }, { passive: true });
}
