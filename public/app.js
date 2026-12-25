import { tr, place } from './lang.js';
import * as pc from './pc.js';
import { onRoom } from './care.js';
import { big } from './draw.js';
import { josa, esc, words, lead as lead1 } from './words.js';
import { ic, art, face, sync, diffRows, count, tint, setSelves } from './ui.js';
import { cheer, dress, tell as nudge } from './figure.js';
import * as cal from './cal.js';
import * as set from './set.js';
import { inApp, onMac, tell as shell, hear, drag } from './frame.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const say = $('#say'), scroll = $('#scroll'), source = $('#source'), body = document.body;
const NAME = { all: tr`모두` }, C = new Map(); // 사람마다의 카드
const KIND = { sec: tr`비서`, staff: tr`직원`, critic: tr`외부 비평가`, self: tr`페르소나`, mirror: tr`페르소나` };
const folk = (...kinds) => [...C.values()].filter(c => kinds.includes(c.kind) && !c.gone);
const about = id => esc(C.get(id)?.about ?? '');
const KINDS = [['g', tr`유리구슬`], ['t', tr`떡`]], wear = l => { if (!l) return; S.wear = l; dress({ all: l.all, who: Object.fromEntries(Object.entries(l.who).map(([id, k]) => [art(id), k])) }); };
const guess = id => (C.get(id)?.sure === false && C.get(id).kind === 'self' ? `<span class="tag">${tr`추측`}</span>` : '');
const DEPTH = { low: tr`낮음`, medium: tr`보통`, high: tr`높음`, xhigh: tr`매우 높음`, max: tr`최대` };
const MODE = { plan: [tr`계획 먼저`, tr`계획을 승인한 뒤 수정`], default: [tr`저장 전 확인`, tr`저장할 때마다 승인`], auto: [tr`자동 저장`, tr`승인 없이 저장`] };
$$('[data-i]').forEach(e => e.insertAdjacentHTML('afterbegin', ic(e.dataset.i)));

const S = {
  rooms: new Map(), notes: [], base: { folder: '', todo: [], decisions: [] }, sessions: [], list: '', q: '', menu: null, where: null, pick: null, pen: null, view: 'home', at: '', lost: 0, from: '', found: null, since: Date.now(), pop: null, sel: 0, older: false,
  to: {}, open: new Map(), picked: {}, clip: [], info: {}, use: null, seen: JSON.parse(localStorage.seen ?? '{}'),
  folk: null, pc: '', wear: { all: 'g', who: {} }, draft: {}, records: [], seats: [], paste: [], work: null, page: {}, phone: false, next: true, point: true, code: {}, stamp: 0,
};
let ws, stick = true, build;
// 앱 창 안에서는 제목 막대가 없으니 창 단추를 화면이 그리고, 빈 위쪽을 끌어 창을 옮긴다.
if (inApp) {
  body.classList.add('framed', onMac ? 'mac' : 'win'); $('#win').hidden = onMac; drag('.top, .side, body, #pop');
  if (!onMac) { const shade = () => shell($('dialog:modal') ? 'shade' : 'light'); shade(); new MutationObserver(shade).observe(body, { subtree: true, attributes: true, attributeFilter: ['open'] }); }
  $('#win').addEventListener('click', e => { const b = e.target.closest('button'); if (b) shell(b.dataset.win); });
  hear(m => { const on = m === 'max', b = $('#win [data-win=max]'); body.classList.toggle('max', on); b.innerHTML = ic(on ? 'back1' : 'max'); b.title = b.ariaLabel = on ? tr`이전 크기로` : tr`최대화`; });
}

// ---- 상태 읽기
// hidden은 페르소나의 비공개 방이다. 비서의 첫 화면에는 올리지 않는다.
const R = () => S.rooms.get(S.view), open = () => [...S.rooms.values()].filter(r => r.kind !== 'home' && !r.away && r.people.length), rooms = () => open().filter(r => !r.hidden);
const files = r => r.kind === 'work' || (r.kind === 'direct' && !!C.get(r.people[0].id)?.files), work0 = r => (r.kind === 'mirror' ? 'records' : files(r) ? 'see' : null);
const who = (id, r = R()) => r.people.find(p => p.id === id);
const to = (r = R()) => S.to[r.id] ??= r.people[0].id, one = () => (to() === 'all' ? R().people[0].id : to());
const items = r => [...r.items.values()];
const replies = r => items(r).filter(i => i.kind === 'reply'), working = r => replies(r).filter(i => i.state === 'working');
const asks = r => working(r).flatMap(i => i.parts.filter(x => x.state === 'open' && x.t !== 'act').map(x => ({ ...x, who: i.who, reply: i.id, room: r })));
const asked = (r, i) => (i.re ? r.items.get(i.re)?.text : null) ?? (i.chore ? tr`대화 요약` : '');
const model = p => p.models.find(m => m.value === p.model)?.name ?? (p.models.length && p.model ? p.model[0].toUpperCase() + p.model.slice(1) : tr`모델`); // 목록을 받기 전에는 이름을 짐작해 적지 않는다
const pages = r => r.files.filter(f => /\.html?$/.test(f.file)).map(f => f.file), docs = r => r.files.filter(f => /\.md$/i.test(f.file)).map(f => f.file);
// 프로젝트 폴더에는 관계없는 페이지가 많으므로 맨 위의 것이나 고른 것만 첫 페이지로 본다.
const pageOf = r => { const l = pages(r); return l.includes(S.page[r.id]) ? S.page[r.id] : l.find(f => f === 'index.html') ?? (r.wide ? undefined : l[0]); };
const see = (r, file, ask) => `/see/${r.id}/${ask ? `~${ask}/` : ''}${file.split('/').map(encodeURIComponent).join('/')}?v=${r.stamp}`;
const mood = p => (p.doing === 'asking' ? 'need' : p.doing !== 'rest' ? `busy ${p.doing}` : '');
const doing = p => ({ thinking: tr`생각 중`, talking: tr`작성 중`, searching: tr`인터넷 검색 중`, reading: p.file ? tr`${p.file} 읽는 중` : tr`파일 찾는 중`, writing: p.file ? tr`${p.file} 저장 중` : tr`수정 작성 중`, asking: tr`승인 대기` }[p.doing] ?? '');
const unread = r => r.id !== S.view && replies(r).some(i => i.state !== 'working' && i.end > (S.seen[r.id] ?? S.since));

const day = t => new Date(t).toDateString(), today = t => day(t) === day(Date.now());
const hm = t => new Date(t).toLocaleTimeString(place, { hour: '2-digit', minute: '2-digit', hour12: false });
const date = t => new Date(t).toLocaleDateString(place, { month: 'long', day: 'numeric', weekday: 'long' });
const when = t => (today(t) ? hm(t) : day(t) === day(Date.now() + 864e5) ? tr`내일 ${hm(t)}` : `${new Date(t).toLocaleDateString(place, { month: 'long', day: 'numeric' })} ${hm(t)}`);
const span = ms => { const m = Math.round(ms / 6e4); return m < 60 ? tr`${m}분` : tr`${Math.floor(m / 60)}시간${m % 60 ? tr` ${m % 60}분` : ''}`; };
const brief2 = t => (today(t) ? hm(t) : new Date(t).toLocaleDateString(place, { month: 'numeric', day: 'numeric' }));
const left = t => { const d = t - Date.now(); return d > 45e3 ? tr`${span(d)} 뒤` : d > -3e5 ? tr`지금` : tr`${span(-d)} 지남`; };
const took = ms => { const s = Math.max(1, Math.round(ms / 1000)); return s < 60 ? tr`${s}초` : tr`${Math.floor(s / 60)}분${s % 60 ? tr` ${s % 60}초` : ''}`; };

let hideToast;
function toast(t, back) { const e = $('#toast'); e.textContent = t; if (back) { const b = document.createElement('button'); b.type = 'button'; b.className = 'txt'; b.textContent = tr`되돌리기`; b.onclick = () => { back(); e.hidden = true; }; e.append(b); } e.hidden = false; clearTimeout(hideToast); hideToast = setTimeout(() => (e.hidden = true), 4500); }
const send = (t, m = {}) => (ws?.readyState === 1 ? (ws.send(JSON.stringify({ t, room: S.view, ...m })), true) : (toast(tr`연결이 끊겨 보내지 못했습니다.`), false));

// ---- 쓰다 만 글. 방을 옮기거나 앱을 다시 켜도 그대로 있다. 붙인 파일은 앱이 켜져 있는 동안만 둔다.
const unsent = (() => { try { return JSON.parse(localStorage.unsent) ?? {}; } catch { return {}; } })(), clips = new Map();
function hold() { const t = say.value; if (t === (unsent[S.view] ?? '')) return; if (t.trim()) unsent[S.view] = t; else delete unsent[S.view]; try { localStorage.unsent = JSON.stringify(unsent); } catch {} }
let holding; const holdLater = () => { clearTimeout(holding); holding = setTimeout(hold, 400); };
addEventListener('pagehide', hold);

// ---- 서버에서 오는 말
function connect() {
  ws = new WebSocket(`ws://${location.host}`);
  ws.onopen = () => { $('#off').hidden = true; pc.again(); };
  ws.onclose = () => { $('#off').hidden = false; setTimeout(connect, 1500); };
  ws.onmessage = e => { const m = JSON.parse(e.data); if (pc.take(m)) { if (m.t === 'keep') { set.state.opts = m.opts; draw(); } return; } if (cal.take(m) || set.take(m)) return draw(); on[m.t]?.(m, S.rooms.get(m.room)); badge(); draw(); };
}
const take = r => { S.rooms.set(r.id, { ...r, items: new Map(r.items.map(i => [i.id, i])), stamp: ++S.stamp }); };
const on = {
  all(m) {
    if (build && build !== m.build) { hold(); return location.reload(); }
    if (!build && unsent[S.view]) { say.value ||= unsent[S.view]; grow(); }
    build = m.build;
    on.cards(m);
    S.rooms.clear();
    m.rooms.forEach(take);
    S.notes = m.notes;
    S.base = m.base;
    pc.setup(m.meter, m.care); pc.first(m.keep); pc.power(m.power); Object.assign(set.state, { likes: m.likes, opts: m.keep?.opts ?? null, app: m.app ?? {}, shell: !!m.shell }); set.size(); cal.setup(m.cal, m.likes);
    setTimeout(jump);
    S.pen = m.pen;
    S.records = m.records;
    S.look = null;
    const folk = S.folk, at = S.at;
    if (!R() || R().away || !R().people.length) S.view = 'home';
    go(S.view);
    if (folk !== null && (!folk || C.has(folk))) S.folk = folk;
    S.at = at;
  },
  open({ at }) { take(at); if (S.to[at.id] && S.to[at.id] !== 'all' && !who(S.to[at.id], at)) delete S.to[at.id]; if ((at.away || !at.people.length) && S.view === at.id) go('home'); },
  cards(m) {
    S.seats = set.state.seats = m.seats; S.lost = m.lost;
    C.clear();
    for (const c of m.cards) { C.set(c.id, c); NAME[c.id] = c.name; }
    setSelves(m.cards.filter(c => c.kind === 'self' && !c.gone).map(c => c.id), Object.fromEntries(m.cards.filter(c => c.art).map(c => [c.id, c.art])));
    wear(m.look);
    cache = new WeakMap();
    if (S.folk && (!C.get(S.folk) || C.get(S.folk).gone)) S.folk = '';
    if (S.folk) fill();
  },
  carded(m) { delete S.draft[m.id]; if (S.folk === m.id) fill(true); toast(m.moved ? tr`저장됨` : tr`바뀐 내용 없음`); },
  records(m) { S.records = m.records; },
  made: m => go(m.id),
  named: (m, r) => { r.name = m.name; },
  desk: m => { S.notes = m.notes; },
  base: m => { S.base = m.base; },
  goto: m => { if (m.go) return S.rooms.has(m.go) && go(m.go); home1(); if (m.list) S.list = m.list; else if (m.at) S.at = m.at; else S.pc = pc.tabOf(m.pc); },
  shell: m => { set.state.shell = m.on; }, hired: m => { see1(m.id); setTimeout(() => $('#cards [name=name]')?.select(), 60); }, refilled: m => toast(tr`${m.n}명 추가됨`),
  found: m => { if (m.key === 'find') { S.found = m; if ($('#find').open) finder($('#find input').value.trim(), true); } }, power: m => pc.power(m.plan), warn: m => pc.warn(m.how),
  sessions: m => { S.sessions = m.list; pc.sessions(m.list); },
  git: (m, r) => { if (r) r.git = m.git; },
  browse: m => { S.pick = m; if ($('#make').open && !S.pick.open) wherePick(); picker(); },
  wrote: m => toast({ add: tr`할 일에 추가됨`, finish: tr`할 일에서 삭제됨`, change: tr`수정됨`, decide: tr`결정에 추가됨` }[m.did], () => send('undo', { id: m.undo })),
  undone: () => toast(tr`되돌림`),
  papered: m => { S.page[m.room] = m.file; toast(tr`${m.file} 저장함`); if (m.room === S.view) { S.work = 'see'; delete localStorage.shut; } },
  pen(m) { S.pen = m.pen; },
  due: m => toast(m.notes.map(n => (n.all ? n.text : `${hm(n.at)} ${n.text}`)).join(', ')),
  item({ item }, r) {
    const fresh = !r.items.has(item.id), was = r.items.get(item.id), a = item.kind === 'reply' && item.parts.find(x => x.t === 'ask' && x.state === 'open');
    r.items.set(item.id, item);
    if (was?.state === 'working' && item.state !== 'working') { if (item.state === 'done') cheer(art(item.who)); else nudge(art(item.who), item.state === 'stopped' ? 'no' : 'sad'); }
    if (r.id === S.view) {
      if (fresh && item.kind === 'say') stick = true;
      if (item.end) saw();
      if (a && S.shown !== a.id) { S.shown = a.id; S.next = true; if (/\.(html?|md)$/i.test(a.file)) S.page[r.id] = a.file; S.work ??= beside(r); }
    }
  },
  more(m, r) { const x = r.items.get(m.id)?.parts[m.n]; if (x) x.text += m.text; },
  person({ person }, r) { r.people = r.people.map(p => (p.id === person.id ? person : p)); },
  files(m, r) { Object.assign(r, { files: m.files, changes: m.changes, stamp: ++S.stamp }); if (r.id === S.view && S.code.file && !S.code.dirty) send('open', { file: S.code.file }); },
  file(m) {
    if (m.room !== S.view || m.file !== S.code.file) return;
    if (m.text === null) { S.code = {}; source.value = ''; ink(); return; }
    if (m.saved) toast(tr`${josa(m.file, '을/를')} 저장했습니다.`); else if (source.value !== m.text) source.value = m.text;
    S.code.base = m.base;
    S.code.stale = false;
    S.code.dirty = source.value !== m.text;
    ink();
  },
  info(m) { S.info[`${m.room}/${m.who}`] = m; if (m.week || m.five) S.use = m; },
  problem(m) { toast(m.text); if (m.stale) S.code.stale = true; },
};
const waiting = () => rooms().flatMap(asks);
const badge = () => { const n = open().flatMap(asks).length; document.title = `${n ? `(${n}) ` : ''}Taveuni`; };
function saw(id = S.view) { S.seen[id] = Date.now(); localStorage.seen = JSON.stringify(S.seen); }

// ---- 그리기. 버튼을 누르고 있는 동안에는 미뤄서 클릭을 잃지 않는다.
let asleep = false, down = false;
function draw() { if (asleep) return; asleep = true; requestAnimationFrame(() => { if (down) return void (asleep = 'held'); asleep = false; if (R()) paint(); }); }
addEventListener('pointerdown', () => { down = true; }, true);
for (const t of ['pointerup', 'pointercancel', 'blur']) addEventListener(t, e => (t !== 'blur' || e.target === window) && setTimeout(() => { down = false; if (asleep === 'held') { asleep = false; draw(); } }), true);

// 지금 보는 자리와 아직 열어 보지 않은 답을 서버에 알린다. 거기에 맞춰 AI가 글을 쓴다.
function look() {
  const m = { at: document.hidden ? '' : S.view, fresh: rooms().filter(unread).map(r => replies(r).findLast(x => x.state !== 'working')?.id).filter(Boolean) }, now = JSON.stringify(m);
  if (now === S.look || ws?.readyState !== 1) return;
  S.look = now;
  send('look', m);
}
document.addEventListener('visibilitychange', () => { if (R()) look(); });

function paint() {
  const r = R(), home = r.id === 'home', page = S.folk !== null || S.pc || S.list || S.at;
  body.classList.toggle('working', !!S.work && !home && !page);
  body.classList.toggle('onecard', !!S.folk);
  $('#folk').hidden = S.folk === null; $('#pc').hidden = !S.pc; $('#list').hidden = !S.list; $('#todo').setAttribute('aria-current', !!S.list); pc.show(S.pc, (t, m) => ws?.readyState === 1 && ws.send(JSON.stringify({ t, ...m })), toast);
  scroll.hidden = $('.write').hidden = !!page; $('#cal').hidden = S.at !== 'cal'; $('#set').hidden = S.at !== 'set'; $('#calb').setAttribute('aria-current', S.at === 'cal'); $('#setb').setAttribute('aria-current', S.at === 'set'); $('#setb .new').hidden = !set.state.app.update?.to;
  $('#who').setAttribute('aria-current', S.folk !== null); $('#mypc').setAttribute('aria-current', !!S.pc); { const n = pc.wishes().length, b = $('#mypc b'); b.hidden = !n; b.textContent = n; b.title = tr`제안 ${n}개`; }
  $('#main').classList.toggle('chat', !home); $('#main').classList.toggle('home', home && !page);
  nav();
  if (page) { sync($('#den'), []); $('#work').hidden = true; menu(); if (S.pc) { sync($('#head'), [{ k: 'pc', html: pc.head(S.pc) }]); const g = $('#head .seg'), b = g?.querySelector('[aria-pressed=true]'); if (b && g.dataset.at !== S.pc) { g.dataset.at = S.pc; b.scrollIntoView({ inline: 'center', block: 'nearest' }); } return; } if (S.at === 'cal') { sync($('#head'), [{ k: 'cal', html: cal.head() }]); return cal.page($('#cal')); } if (S.at === 'set') { sync($('#head'), [{ k: 'set', html: set.head() }]); return set.page($('#set')); } return S.list ? lists() : cards(); }
  sync($('#head'), [home
    ? { k: 'home', html: `<div><h1>${tr`내 비서`}</h1><div class="end"><button type="button" class="icon" data-act="ring" aria-label="${tr`알림`}" title="${set.state.likes.ring ? tr`알림 끄기` : tr`알림 켜기`}" aria-pressed="${!!set.state.likes.ring}">${ic('bell')}</button>${r.items.size && items(r)[0].at <= S.since ? `<button type="button" class="icon" data-act="past" aria-label="${tr`이전 대화`}" title="${tr`이전 대화`}">${ic('past')}</button>` : ''}</div></div>` }
    : { k: r.id, html: `<div><h1>${esc(r.name)}</h1>${alone(r) ? `${guess(r.people[0].id)}<button type="button" class="crew" data-folk="${r.people[0].id}" aria-label="${tr`카드`}" title="${tr`카드`}">${face(r.people[0].id)}${ic('right')}</button>` : `<button type="button" class="crew" data-pop="den" aria-expanded="${S.pop === 'den'}" aria-label="${tr`방 설정`}" title="${tr`방 설정`}"><span class="faces">${r.people.slice(0, 5).map(p => face(p.id)).join('')}</span>${r.people.length > 5 ? `<span>${r.people.length}</span>` : ''}${ic('down')}</button>`}<div class="end">${tree(r)}${work0(r) ? `<button type="button" class="icon" data-act="toggle" aria-label="${r.kind === 'mirror' ? tr`기록` : tr`작업 화면`}" title="${r.kind === 'mirror' ? tr`기록` : tr`작업 화면`}" aria-pressed="${!!S.work}">${ic('panel')}</button>` : ''}</div></div>` }]);
  if (home) {
    const all = thread(r), now = all.findIndex(i => i.at > S.since), old = now < 0 ? all : all.slice(0, now);
    sync($('#past'), old);
    sync($('#talk'), [...brief(), ...(now < 0 ? [] : all.slice(now))]);
  } else { sync($('#past'), []); sync($('#talk'), thread(r).concat(r.items.size ? [] : start(r))); }
  tools();
  pops();
  menu();
  work();
  look();
  // 방은 마지막 말부터, 첫 화면은 인사부터 보이게 연다. 이전 대화은 위로 올리면 나온다.
  if (S.place) { S.place = false; scroll.scrollTop = !home ? scroll.scrollHeight : $('#past').childElementCount ? $('#talk').offsetTop - scroll.offsetTop : 0; }
  if (stick) scroll.scrollTop = scroll.scrollHeight;
  below();
}
// 스크롤 막대가 차지한 폭을 재서 입력칸을 대화와 나란히 맞춘다.
new ResizeObserver(() => { body.style.setProperty('--g', `${(scroll.offsetWidth - scroll.clientWidth) / 2}px`); if (stick) scroll.scrollTop = scroll.scrollHeight; }).observe(scroll);
// 위로 올려 보는 동안에는 맨 아래로 가는 단추를 띄운다.
function below() {
  const away = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight;
  $('#main').classList.toggle('slid', scroll.scrollTop > 4);
  $('#down').hidden = S.view === 'home' || stick || away < 160;
  $('#down span').textContent = tr`맨 아래로`;
}

// 프로젝트 폴더에서 일하는 방은 폴더와 Git 상태를 머리에 둔다.
const tree = r => (r.wide ? `<span class="tree" title="${esc(r.folder)}">${ic('folder')}<span>${esc(r.folder.split(/[\\/]/).pop())}</span>${r.lost ? `<b class="hot">${tr`폴더 없음`}</b>` : r.git ? `<span class="sub">${esc(r.git.branch)}${r.git.dirty ? tr`, 변경 ${r.git.dirty}` : ''}</span>` : ''}</span>` : '');
const alone = r => ['direct', 'mirror'].includes(r.kind);
// 목록만 봐도 어느 방에서 무슨 일이 있는지 보이게, 이름 아래에 지금 하는 일이나 마지막 말을 둔다.
const plain = t => t.replace(/[*`#]|^\s*[-•]\s+/gm, '').replace(/\s+/g, ' ').trim();
function last(r) {
  const a = asks(r)[0], w = working(r)[0];
  if (a) return ['need', `${NAME[a.who]}: ${a.t === 'question' ? tr`답변 대기` : tr`승인 대기`}`];
  if (w) return ['', `${dots}${NAME[w.who]}: ${esc(doing(who(w.who, r)) || tr`작업 중`)}`];
  for (const i of items(r).toReversed()) {
    const t = i.kind === 'say' ? i.text : i.kind === 'reply' ? i.parts.findLast(x => x.t === 'text' && x.text.trim())?.text : '';
    if (t) return ['', esc(`${i.kind === 'say' ? tr`나: ` : alone(r) || r.id === 'home' ? '' : `${NAME[i.who]}: `}${plain(t).slice(0, 60)}`)];
  }
  return ['', r.id === 'home' ? '' : alone(r) ? about(r.people[0].id) : r.people.map(p => NAME[p.id]).join(', ')];
}
function nav() {
  const n = waiting().length, home = S.rooms.get('home'), soon = S.notes.filter(x => !x.done && x.at && today(x.at) && x.at > Date.now() - 3e5).sort((a, b) => a.at - b.at)[0];
  const go = (r, faces, [cls, line], mark, time) => ({ k: r.id, html: `<button type="button" class="go" data-go="${r.id}" aria-current="${S.view === r.id && S.folk === null && !S.pc && !S.list && !S.at}" aria-label="${esc(r.name)}"><span class="pair">${faces}</span><span class="mid"><span><b>${esc(r.name)}</b>${time ? `<time>${brief2(time)}</time>` : ''}</span>${line || mark ? `<span><span class="last ${cls}">${line}</span>${mark}</span>` : ''}</span></button>` });
  const den = r => { const at = Math.max(0, ...items(r).map(i => i.end ?? i.at)); return go(r, r.people.slice(0, 2).map(p => face(p.id)).join(''), last(r), unread(r) ? '<span class="new"></span>' : '', at); };
  const part = (k, name, l, hush = '') => (l.length ? [{ k, html: `<h2${hush}><span>${name}</span></h2>` }, ...l.map(den)] : []);
  sync($('#me'), [go(home, face('sec'), n ? ['need', tr`확인할 것`] : working(home).length ? last(home) : soon ? ['', `${hm(soon.at)} ${esc(soon.text)}`] : last(home), n ? `<span class="n">${n}</span>` : unread(home) ? '<span class="new"></span>' : '')]);
  $('#calb small').textContent = cal.today().filter(e => e.kind === 'event' && (e.all || e.end > Date.now())).length || ''; $('#todo small').textContent = todoN() || '';
  sync($('#nav'), [
    { k: 'h2', html: `<h2><span>${tr`방`}</span><button type="button" class="icon" data-act="make" aria-label="${tr`새 방`}" title="${tr`새 방`}">${ic('plus')}</button></h2>` },
    ...rooms().filter(r => r.kind === 'work').map(den),
    ...part('h3', tr`개인 대화`, rooms().filter(r => r.kind === 'direct'), ' class="hush"'),
    ...part('h4', tr`페르소나`, open().filter(r => r.hidden)),
  ]);
}

// ---- 오간 말
const dots = '<span class="dots"><u></u><u></u><u></u></span>';
const spot = p => (p ? `<span class="spot">${esc(p.label || p.path)}</span>` : '');
const shots = (r, l) => (l?.length ? `<div class="shots">${l.map(n => `<img src="/img/${r.id}/${n}" alt="${tr`첨부 그림`}">`).join('')}</div>` : '');
const copy = id => `<span class="tail"><button type="button" class="icon copy" data-copy="${id}" aria-label="${tr`복사`}" title="${tr`복사`}">${ic('copy')}</button><button type="button" class="icon copy" data-more="${id}" aria-haspopup="menu" aria-label="${tr`더 보기`}" title="${tr`더 보기`}">${ic('more')}</button></span>`;
const sheets = l => (l?.length ? `<div class="sheets">${l.map(p => `<span class="spot doc1">${ic('file')}${esc(p.name)}</span>`).join('')}</div>` : '');
// 내가 한 말 위에는 누구에게 한 말인지 적는다.
const mine = (r, i, note) => `<div class="mine">${note ? `<span class="sub">${note}</span>` : ''}${shots(r, i.images)}${sheets(i.papers)}<div class="own">${i.id ? `<time>${hm(i.at)}</time>${copy(i.id)}` : ''}<div class="bub">${spot(i.pin)}${esc(i.text)}</div></div></div>`;

function thread(r) {
  const out = [], all = items(r), lastSaved = replies(r).findLast(i => i.parts.some(x => x.state === 'saved'))?.id;
  let before = 0;
  for (const i of all) {
    if (i.kind === 'reply' && i.re && r.items.get(i.re)?.to.length > 1) continue;
    // 시각은 말마다 적지 않고, 이야기가 끊겼다 이어질 때만 적는다. 말마다의 시각은 그 말에 커서를 올리면 보인다.
    if (i.at - before > 18e5 || day(i.at) !== day(before)) out.push({ k: `d${i.at}`, at: i.at, html: `<p class="mark">${today(i.at) ? '' : `${date(i.at)} `}${hm(i.at)}</p>` });
    before = i.end ?? i.at;
    if (i.kind === 'say') {
      if (i.round) out.push({ k: i.id, at: i.at, html: `<p class="mark round">${ic(i.round)}${esc(i.text)}${i.to.length === 1 ? `, ${NAME[i.to[0]]}` : ''}</p>` });
      else out.push({ k: i.id, at: i.at, html: mine(r, i, [r.people.length > 1 && tr`${i.to.length > 1 && i.to.length === r.people.length ? tr`모두` : i.to.map(id => NAME[id]).join(', ')}에게`, i.via && tr`비서가 전달`].filter(Boolean).join(', ')) });
      if (i.to.length > 1) out.push({ k: `g${i.id}`, at: i.at, html: `<div class="three${i.to.length > 3 ? ' many' : ''}"></div>`, kids: { '': all.filter(x => x.re === i.id).map(x => ({ k: x.id, html: `<article><header>${face(x.who)}<div>${NAME[x.who]}<span class="sub">${who(x.who, r) ? esc(model(who(x.who, r))) : tr`나간 사람`}</span></div>${copy(x.id)}</header><div class="parts"></div></article>`, kids: { '.parts': parts(r, x, lastSaved) } })) } });
      // 여럿의 답이 모두 오면 이어 갈 수 있다. 마지막 물음에만 단추를 둔다.
      const got = all.filter(x => x.re === i.id);
      if (i.to.length > 1 && i === all.findLast(x => x.kind === 'say') && got.length > 1 && got.every(x => x.state === 'done')) out.push({ k: `n${i.id}`, at: i.at, html: `<div class="under next1">${got.some(x => C.get(x.who)?.kind !== 'critic') ? `<button type="button" class="btn" data-round="cross" data-of="${i.id}">${ic('cross')}${tr`서로 반박`}</button>` : ''}${r.people.some(p => C.get(p.id)?.kind === 'staff') ? `<button type="button" class="btn" data-round="sum" data-of="${i.id}">${ic('sum')}${tr`의견 정리`}</button>` : ''}</div>` });
    } else if (i.kind === 'reply') out.push({ k: i.id, at: i.at, html: `<div class="row">${face(i.who)}<div class="what"><p class="name"><b>${NAME[i.who]}</b>${guess(i.who)}<time>${hm(i.at)}</time>${i.state === 'working' ? '' : copy(i.id)}</p><div class="parts"></div></div></div>`, kids: { '.parts': parts(r, i, lastSaved) } });
    else out.push({ k: i.id, at: i.at, html: `<p class="mark">${note(i)}</p>` });
  }
  return out;
}
function note(i) {
  if (i.note === 'cast') return [i.came.length && tr`${i.came.map(id => NAME[id]).join(', ')} 참여`, i.left.length && tr`${i.left.map(id => NAME[id]).join(', ')} 나감`].filter(Boolean).join(', ');
  if (i.note === 'fresh') return tr`${NAME[i.who]}, 새 대화 시작. 이전 대화는 기억하지 않음`;
  if (i.note === 'edit') return `${esc(i.file)} ${i.made ? tr`문서로 저장` : tr`직접 수정`} <button type="button" class="txt" data-saves="${i.change}">${tr`변경 내용`}</button>`;
  return tr`${esc(i.files.join(', '))} 되돌림`;
}

// 일하는 도중에 흘린 외국어 메모는 말풍선 대신 작업 내역에 넣는다. 마지막 답은 어느 말로 쓰든 그대로 보인다.
const memo = (i, x) => document.documentElement.lang === 'ko' && x.t === 'text' && !/[가-힣]/.test(x.text) && (x !== i.parts.at(-1) || i.state === 'working');
let cache = new WeakMap();
function parts(r, i, lastSaved) {
  const busy = i.state === 'working', key = `${i.id === lastSaved}${!!S.work}${r.people.length}${r.changes?.at(-1)?.id}`;
  if (!busy && cache.get(i)?.key === key) return cache.get(i).list;
  const p = who(i.who, r), out = [], last = i.parts.at(-1);
  i.parts.forEach((x, n) => {
    const k = x.id ?? `p${n}`;
    if (memo(i, x)) return;
    if (x.t === 'text' && x.text.trim()) out.push({ k, html: `<div class="bub${busy && x === last && p.doing === 'talking' ? ' live' : ''}">${words(x.text)}</div>` });
    else if (x.t === 'me') out.push({ k, html: mine(r, x, x.via ? tr`작업 중 추가, 비서가 전달` : tr`작업 중 추가`) });
    else if (x.t === 'ask') out.push({ k, html: askCard(r, x) });
    else if (x.t === 'plan') out.push({ k, html: x.state === 'open' ? `<div class="card"><p class="sub">${tr`계획`}</p><div class="plan">${words(x.text)}</div>${planActs(x, r)}</div>` : `<details class="did"><summary>${ic('right')}${{ done: tr`승인한 계획`, declined: tr`취소한 계획` }[x.state] ?? tr`취소된 계획`}</summary><div class="plan card">${words(x.text)}</div></details>` });
    else if (x.t === 'question') out.push({ k, html: x.state === 'open' ? `<div class="card">${question(x, r)}</div>` : `<p class="done${x.answers ? '' : ' no'}">${ic(x.answers ? 'check' : 'x')}<span title="${x.answers ? esc(Object.keys(x.answers).join('\n')) : ''}">${x.answers ? tr`내 답변: ${esc(Object.values(x.answers).join(', '))}` : tr`취소된 질문`}</span></p>` });
    else if (x.t === 'desk') out.push({ k, html: deskLine(x) });
    else if (x.t === 'tidy') out.push({ k, html: tidyCard(x, r) });
    else if (x.t === 'persona') out.push({ k, html: x.state === 'open' ? selfCard(x, r) : `<p class="done${x.state === 'done' ? '' : ' no'}">${ic(x.state === 'done' ? 'check' : 'x')}${esc(x.name)} ${x.state === 'done' ? tr`확정됨` : tr`확정 안 함`}${x.state === 'done' && C.get(x.made) && !C.get(x.made).gone ? `<button type="button" class="txt" data-folk="${x.made}">${tr`카드`}</button>` : ''}</p>` });
  });
  if (i.chore && i.state === 'done') out.push({ k: 'chore', html: `<p class="done">${ic('check')}${tr`대화 요약됨`}</p>` });
  if (i.state === 'stopped') out.push({ k: 'end', html: `<p class="done no">${ic('stop')}${tr`중지됨`}</p>` });
  if (i.state === 'error') out.push({ k: 'end', html: `<p class="trouble">${esc(i.error)}</p>` });
  const steps = i.parts.flatMap(x => (memo(i, x) && x.text.trim() ? [esc(x.text.trim())] : x.t === 'act' ? step(x) : x.state === 'saved' ? [`${esc(x.file)} ${x.made ? tr`생성` : tr`수정`}`] : []));
  if (!busy && steps.length) {
    const read = new Set(i.parts.filter(x => x.t === 'act' && x.tool === 'read' && x.ok).map(x => x.file)).size, saved = new Set(i.parts.filter(x => x.state === 'saved').map(x => x.file)).size;
    const acts = t => i.parts.filter(x => x.t === 'act' && x.tool === t && x.ok), seen = new Set(acts('visit').map(x => x.url)).size, rec = new Set(acts('recall').map(x => x.file)).size;
    const sum = [acts('search').length && tr`검색 ${acts('search').length}번`, seen && tr`웹페이지 ${seen}개 확인`, rec && tr`기록 ${rec}개 읽음`, read && tr`파일 ${read}개 읽음`, saved && tr`파일 ${saved}개 수정`].filter(Boolean).join(', ') || (r.kind === 'mirror' ? tr`기록 확인` : tr`파일 검색`);
    out.push({ k: 'did', html: `<details class="did"><summary>${ic('right')}${sum}${i.end ? `, ${took(i.end - i.at)}` : ''}</summary><ol>${steps.map(s => `<li>${s}</li>`).join('')}</ol></details>` });
  }
  if (!busy && i.id === lastSaved) out.push({ k: 'then', html: `<div class="under">${S.work && r.id === S.view ? '' : `<button type="button" class="btn" data-open="see">${tr`결과 보기`}</button>`}${who('check', r) ? `<button type="button" class="btn" data-check>${tr`검수 요청`}</button>` : ''}</div>` });
  if (busy && p.doing !== 'asking' && !(p.doing === 'talking' && last?.text?.trim() && !memo(i, last))) out.push({ k: 'live', html: `<div class="live">${dots}${esc(doing(p))}<button type="button" class="icon" data-stop="${i.who}" data-room="${r.id}" aria-label="${tr`멈추기`}" title="${tr`멈추기`}">${ic('stop')}</button></div>` });
  if (!busy) cache.set(i, { key, list: out });
  return out;
}
const step = x => {
  const f = esc(x.file ?? ''), link = /^https?:/i.test(x.url ?? '') ? `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.url.replace(/^https?:\/\/(www\.)?/i, '').slice(0, 90))}</a>` : '';
  if (!x.ok) return x.tool === 'visit' ? [tr`${link || tr`주소`} 열지 못함`] : x.tool === 'search' ? [tr`“${esc(x.find)}” 검색 실패`] : x.ok === false && !x.file && ['read', 'find'].includes(x.tool) ? [tr`작업 폴더 밖 접근 차단`] : [];
  return [{ read: tr`${f} 읽기`, recall: tr`${f} 읽기`, decided: tr`결정 기록 찾기`, records: tr`기록 목록 확인`, search: tr`“${esc(x.find)}” 검색`, visit: link }[x.tool] ?? (x.find ? tr`${esc(x.find)} 찾기` : tr`파일 찾기`)];
};
// 비서가 올린 정리. 승인하면 앱이 하나씩 하고 결과를 그 줄에 적는다.
const JOB = { clean: tr`정리`, quit: tr`끄기`, slow: tr`속도 낮추기`, off: tr`시작 프로그램에서 빼기`, auto: tr`자동 처리 켜기` };
function tidyCard(x, r) {
  if (x.state === 'declined' || x.state === 'gone') return `<p class="done no">${ic('x')}${tr`정리하지 않음`}</p>`; const free = x.jobs.filter(j => j.op === 'clean').reduce((n, j) => n + j.size, 0), mem = x.jobs.filter(j => j.op === 'quit').reduce((n, j) => n + j.size, 0);
  return `<div class="card tidy"><h3>${[free && tr`저장 공간 ${big(free)}`, mem && tr`메모리 ${big(mem)}`].filter(Boolean).join(', ') || tr`컴퓨터 정리`}</h3><ul>${x.jobs.map(j => `<li><span>${esc(j.name)}</span><span class="sub">${j.state === 'done' ? esc(j.got) : j.state === 'going' ? tr`진행 중` : `${JOB[j.op]}${j.size ? ` ${big(j.size)}` : ''}`}</span></li>`).join('')}</ul>${x.state === 'open' ? `${x.jobs.some(j => j.bare) ? `<p class="sub">${tr`저장하지 않은 내용은 사라집니다.`}</p>` : ''}${x.jobs.some(j => j.op === 'clean') ? `<p class="sub">${tr`캐시는 휴지통을 거치지 않고 지웁니다.`}</p>` : ''}<div class="acts"><button type="button" class="btn pri" data-yes="${x.id}" data-room="${r.id}">${tr`승인`}</button><button type="button" class="btn" data-no="${x.id}" data-room="${r.id}">${tr`취소`}</button></div>` : ''}</div>`;
}
function deskLine(x) {
  if (x.did === 'pass') return `<p class="done">${ic('check')}${tr`${x.to.map(id => NAME[id]).join(', ')}에게 전달`}<button type="button" class="txt" data-go="${x.room}">${S.rooms.get(x.room)?.kind === 'direct' ? tr`열기` : esc(x.name)}</button></p>`;
  if (x.undo) return `<p class="done">${ic('check')}${esc(x.text)} ${{ event: tr`캘린더에 추가됨`, todo: tr`할 일에 추가됨`, todid: tr`수정됨`, todone: tr`할 일에서 삭제됨`, decide: tr`결정에 추가됨` }[x.did]}<button type="button" class="txt" data-back="${x.undo}">${tr`되돌리기`}</button></p>`;
  const it = `${x.at ? `${when(x.at)} ` : ''}${esc(x.text)}`;
  return `<p class="done">${ic('check')}${it} ${{ keep: tr`추가`, change: tr`변경`, finish: tr`완료` }[x.did]}${x.did === 'change' ? '' : `<button type="button" class="txt" data-note="${x.note}" data-undo="${x.did}">${tr`되돌리기`}</button>`}</p>`;
}

// ---- 정할 것: 저장, 계획, 질문
const stage = (r, x, tag, attr = '') => { const f = /\.html?$/.test(x.file) ? x.file : pageOf(r); return f ? `<${tag} class="stage" data-side="next" ${attr}>${x.made && f === x.file ? '' : `<iframe src="${see(r, f)}" sandbox="allow-scripts" tabindex="-1" title="${tr`변경 전`}"></iframe>`}<iframe class="next" src="${see(r, f, x.id)}" sandbox="allow-scripts" tabindex="-1" title="${tr`변경 후`}"></iframe></${tag}>` : ''; };
const shot = (r, x, attr) => { const v = stage(r, x, 'button', `type="button" ${attr}`); return v && `<div class="shot">${v}${x.made ? '' : `<div class="seg"><button type="button" data-side="now" aria-pressed="false">${tr`변경 전`}</button><button type="button" data-side="next" aria-pressed="true">${tr`변경 후`}</button></div>`}</div>`; };
const askTitle = x => x.about ? esc(x.about) : askLine(x), askLine = x => `${esc(x.file)} ${x.made ? tr`새 파일` : tr`수정`}`;
const yes = (x, r) => `<span class="split"><button type="button" class="btn pri" data-yes="${x.id}" data-room="${r.id}">${tr`승인`}</button><details class="menu"><summary class="btn pri" aria-label="${tr`승인 옵션`}" title="${tr`승인 옵션`}">${ic('down')}</summary><div><button type="button" class="opt" data-yes="${x.id}" data-room="${r.id}" data-rest>${tr`승인, 이번 작업은 다시 묻지 않음`}</button></div></details></span>`;
function askCard(r, x) {
  if (x.state === 'open') {
    return `<div class="card"><h3>${askTitle(x)}</h3>${S.work && r.id === S.view ? '' : shot(r, x, `data-open="see" aria-label="${tr`크게 보기`}" title="${tr`크게 보기`}"`)}
      <details class="more"${/\.md$/i.test(x.file) && !(S.work && r.id === S.view) ? ' open' : ''}><summary>${ic("right")}${esc(x.file)}${count(x.diff)}</summary>${diffRows(x.diff)}</details>
      <div class="acts">${yes(x, r)}<button type="button" class="btn" data-say>${tr`수정 요청`}</button><button type="button" class="btn" data-no="${x.id}" data-room="${r.id}">${tr`저장 안 함`}</button></div></div>`;
  }
  const ok = x.state === 'saved', t = { saving: tr`저장 중`, saved: tr`저장됨`, failed: tr`저장 실패, 파일이 먼저 변경됨` }[x.state] ?? tr`저장하지 않음`;
  return `<p class="done${ok ? '' : ' no'}">${ic(ok ? 'check' : x.state === 'saving' ? 'file' : 'x')}${esc(x.file)} ${t}${x.change ? `<button type="button" class="txt" data-saves="${x.change}">${tr`변경 내용`}</button>${x.change === r.changes?.at(-1)?.id ? `<button type="button" class="txt" data-revert="${x.change}">${tr`되돌리기`}</button>` : ''}` : ''}</p>`;
}
const cites = l => l.filter(Boolean).map(p => `<blockquote>${esc(p.quote)}<span class="sub">${esc(p.record)}</span></blockquote>`).join('');
// 기록 정리가 올린 페르소나. 확정을 눌러야 사람이 된다.
const selfCard = (x, r) => `<div class="card self"><p class="sub">${x.replaces ? tr`${esc(NAME[x.replaces] ?? '')} 수정` : tr`새 페르소나`}${x.thin ? tr`, 근거 부족` : ''}</p><h3>${esc(x.name)}</h3><p>${esc(x.about)}</p><h4>${tr`판단 기준`}</h4><ul>${x.rules.map(q => `<li>${esc(q.text)}${cites(q.proof)}</li>`).join('')}</ul>${x.counter.length ? `<h4>${tr`예외`}</h4><ul>${x.counter.map(q => `<li>${esc(q.text)}${cites([q.proof])}</li>`).join('')}</ul>` : ''}${x.unsure.length ? `<h4>${tr`미확인`}</h4><ul>${x.unsure.map(q => `<li>${esc(q)}</li>`).join('')}</ul>` : ''}<div class="acts"><button type="button" class="btn pri" data-yes="${x.id}" data-room="${r.id}">${tr`확정`}</button><button type="button" class="btn" data-say data-room="${r.id}" data-who="mirror">${tr`수정 요청`}</button><button type="button" class="btn" data-no="${x.id}" data-room="${r.id}">${tr`확정 안 함`}</button></div></div>`;
const planActs = (x, r) => `<div class="acts"><button type="button" class="btn pri" data-yes="${x.id}" data-room="${r.id}">${tr`승인`}</button><button type="button" class="btn" data-say data-room="${r.id}" data-who="${x.who ?? ''}">${tr`수정 요청`}</button><button type="button" class="btn" data-no="${x.id}" data-room="${r.id}">${tr`취소`}</button></div>`;
function question(x, r) {
  const quick = x.questions.length === 1 && !x.questions[0].multiSelect, c = S.picked[x.id] ??= {};
  return x.questions.map((q, n) => `<h3>${esc(q.question)}</h3><div class="pick">${q.options.map(o => `<button type="button" data-q="${x.id}" data-at="${n}" data-label="${esc(o.label)}" data-room="${r.id}" aria-pressed="${!!c[n]?.includes(o.label)}">${esc(o.label)}${o.description ? `<span class="sub">${esc(o.description)}</span>` : ''}</button>`).join('')}</div>`).join('')
    + (quick ? '' : `<div class="acts"><button type="button" class="btn pri" data-reply="${x.id}" data-room="${r.id}">${tr`답변`}</button></div>`)
    + (r.id === S.view ? '' : `<p><button type="button" class="txt" data-say data-room="${r.id}" data-who="${x.who}">${tr`직접 답하기`}</button></p>`);
}

// ---- 비서의 첫 화면. 방에서 실제로 기다리는 것, 적어 둔 일, 돌아가는 일만 보인다.
function brief() {
  const wait = waiting(), notes = S.notes.filter(n => !n.done).sort((a, b) => (a.at ?? 9e15) - (b.at ?? 9e15));
  const later = notes.filter(n => !n.at || !(today(n.at) || n.at < Date.now()));
  const run = rooms().flatMap(r => working(r).filter(i => !i.parts.some(x => x.state === 'open' && x.t !== 'act')).map(i => ({ r, i })));
  const fresh = rooms().filter(unread).flatMap(r => { const i = replies(r).findLast(x => x.state !== 'working'); return i ? [{ r, i }] : []; });
  const sec = (k, title, rows) => rows.length && { k, html: `<section class="${title ? 'sec' : ''}">${title ? `<h3>${title}</h3>` : ''}<div class="rows"></div></section>`, kids: { '.rows': rows } };
  const row = (k, html, cls = '') => ({ k, html: `<div class="item ${cls}">${html}</div>` });
  const tick = n => `<button type="button" class="icon" data-note="${n.id}" aria-label="${tr`완료`}" title="${tr`완료`}">${ic('check')}</button>`;
  return [
    { k: 'hello', html: hello(S.pen) },
    sec('wait', '', wait.map((x, i) => { const open = x.t === 'question' || (S.open.get(x.id) ?? !i); return row(x.id, decide(x, open), open ? 'deal' : ''); })),
    // 새로 온 답은 온 그대로 보인다.
    sec('fresh', tr`새 답`, fresh.map(({ r, i }) => row(i.id, `<div class="row came">${face(i.who)}<div class="what"><p class="name"><b>${NAME[i.who]}</b>${esc(r.name)}, ${when(i.end)}<button type="button" class="btn" data-go="${r.id}">${tr`열기`}</button></p>${gist(i)}</div></div>`))),
    sec('run', tr`진행 중`, run.map(({ r, i }) => row(i.id, `<button type="button" class="line" data-go="${r.id}">${face(i.who)}<span class="t cut">${esc(asked(r, i))}</span><span class="live">${dots}${esc(doing(who(i.who, r)))}</span></button>`))),
    { k: 'board', html: '<div class="board"><div></div><div></div></div>', kids: { ':scope > :first-child': [days1()], ':scope > :last-child': [now1(row, later.map(n => row(n.id, `<div class="line"><button type="button" class="tick1" data-note="${n.id}" aria-label="${tr`완료`}" title="${tr`완료`}">${ic('check')}</button><span class="t">${esc(n.text)}</span><span class="sub">${tr`비서${n.at ? `, ${when(n.at)}` : ''}`}</span></div>`))), sess(row)].filter(Boolean) } },
    wish(row),
    sec('works', tr`작업`, works().filter(pageOf).map(r => row(r.id, workRow(r), 'job'))),
    sec('docs', works().some(pageOf) ? '' : tr`작업`, works().filter(r => !pageOf(r)).map(r => row(r.id, `<button type="button" class="line" data-go="${r.id}"><span class="gl">${ic(r.wide ? 'folder' : 'file')}</span><span class="t cut">${esc(r.name)}<span class="sub"> ${esc(plain(replies(r).findLast(i => i.state === 'done')?.parts.findLast(x => x.t === 'text')?.text ?? docs(r).at(-1) ?? '').slice(0, 90))}</span></span><span class="sub">${r.git?.dirty ? tr`변경 ${r.git.dirty}` : ''}</span></button>`))),
  ].filter(Boolean);
}
// 바로 봐야 하는 제안만 첫 화면에 보인다. 나머지는 옆 줄의 개수로 알린다.
function wish(row) {
  const l = pc.wishes().filter(s => s.urgent); if (!l.length) return null;
  return { k: 'wish', html: `<section class="sec"><h3>${tr`컴퓨터`}<button type="button" class="txt" data-pc="keep">${tr`열기`}</button></h3><div class="rows"></div></section>`, kids: { '.rows': l.map(s => row(s.key, `<button type="button" class="line" data-pc="keep"><span class="gl">${ic('desk')}</span><span class="t cut">${esc(s.title)}<span class="sub"> ${esc(s.why)}</span></span></button>`)) } };
}
// 할 일 문서의 맨 앞 묶음과 캘린더에 적은 할 일. 어디에 있는 것인지 함께 적고, 나머지는 할 일 화면에서 본다.
const docName = () => (S.base.folder ? `${base1(S.base.folder)}/todo.md` : ''), calTodo = () => cal.todos().filter(e => !e.done);
const todoN = () => S.base.todo.reduce((n, g) => n + g.items.filter(i => !i.done).length, 0) + calTodo().length + S.notes.filter(n => !n.done).length;
function now1(row, notes) {
  const l = S.base.todo.filter(g => g.big === S.base.todo[0]?.big).flatMap(g => g.items.filter(i => !i.done)), mine = calTodo(), all = todoN(), most = 6, few = [...notes.slice(0, 2), ...mine.slice(0, l.length ? 3 : most)].slice(0, most), docs = l.slice(0, most - few.length);
  const from = new Set([...few.map(x => (x.k ? tr`비서` : cal.calOf(x.cal)?.name ?? '')), ...docs.map(() => docName())]), one = from.size === 1 && !few.some(x => x.k), src = (t, more = '') => (one ? '' : `<span class="sub"${more}>${esc(t)}</span>`), tick = attr => `<button type="button" class="tick1" ${attr} aria-label="${tr`완료`}" title="${tr`완료`}">${ic('check')}</button>`;
  const todo = e => row(`c${e.id}`, `<div class="line">${tick(`data-cal="done" data-v="${esc(e.id)}" data-on="1"`)}<button type="button" class="t two2" data-cal="open" data-v="${esc(e.id)}">${esc(e.title)}</button>${src(cal.calOf(e.cal)?.name ?? '')}</div>`);
  const doc = i => row(i.id, `<div class="line">${tick(`data-done="${i.id}"`)}<span class="t two2" title="${esc(plain(i.text))}">${words1(lead1(i.text))}</span>${src(docName(), ` title="${esc(S.base.folder)}"`)}</div>`);
  return { k: 'todo', html: `<section class="sec"><h3>${tr`할 일`}${one ? `<span class="sub whence"${docs.length ? ` title="${esc(S.base.folder)}"` : ''}>${esc([...from][0])}</span>` : ''}<button type="button" class="icon" data-write="todo" aria-label="${tr`할 일 추가`}" title="${tr`할 일 추가`}">${ic('plus')}</button><button type="button" class="txt" data-list="todo">${all > most ? tr`전체 ${all}개` : tr`전체`}</button></h3><div class="rows"></div></section>`, kids: { '.rows': few.length || docs.length ? [...few.map(x => (x.k ? x : todo(x))), ...docs.map(doc)] : [row('no', `<div class="line"><span class="t sub">${tr`없음`}</span></div>`)] } };
}
// 앞으로 이레. 날짜를 누르면 그날 일정이 아래에 나온다. 다음 일정에만 남은 시간을 적는다.
function days1() {
  const W = cal.week1(), d = W.find(x => x.on), l = d.list, next = d.now && l.find(e => !e.all && e.kind === 'event' && e.at > Date.now());
  const line = e => {
    const gone = d.now && !e.all && e.kind === 'event' && e.end <= Date.now(), live = d.now && !e.all && e.kind === 'event' && e.at <= Date.now() && e.end > Date.now(), c = cal.calOf(e.cal), sub = [e.place, c && c.id !== 'me' ? c.name : ''].filter(Boolean).join(', ');
    const lead = e.kind === 'todo' ? `<button type="button" class="tick1${e.done ? ' on' : ''}" ${e.note1 ? `data-note="${e.id}"` : `data-cal="done" data-v="${esc(e.id)}" data-on="${e.done ? '' : 1}"`} aria-label="${tr`완료`}" title="${tr`완료`}">${ic('check')}</button>` : '<i class="cb"></i>';
    return { k: e.id, html: `<div class="ag${gone ? ' gone' : ''}${e.done ? ' did1' : ''}" style="--c:${cal.color(e)}">${lead}<button type="button" ${e.note1 ? 'data-list="todo"' : `data-cal="open" data-v="${esc(e.id)}"`}><time>${e.all ? tr`종일` : hm(e.at)}</time><span class="t"><b>${esc(e.title)}</b>${sub ? `<span class="sub">${esc(sub)}</span>` : ''}</span><span class="sub${e === next ? ' soon' : ''}">${live ? tr`${hm(e.end)}까지` : e === next ? left(e.at) : ''}</span></button></div>` };
  };
  return { k: 'days', html: `<section class="days7"><div class="hd"></div><div class="wk7" role="group" aria-label="${tr`날짜`}"></div><div class="ags"></div></section>`, kids: {
    '.hd': [{ k: 'h', html: `<h3>${esc(d.now ? tr`오늘` : d.name)}<button type="button" class="icon" data-cal="new" data-v="${d.day}" aria-label="${tr`일정 추가`}" title="${tr`일정 추가`}">${ic('plus')}</button><button type="button" class="txt" data-at="cal">${tr`캘린더`}</button></h3>` }],
    '.wk7': W.map(x => ({ k: x.day, html: `<button type="button" data-cal="pick" data-v="${x.day}" aria-pressed="${x.on}" aria-label="${esc(x.name)}"${x.off ? ' class="sun"' : ''}><span>${esc(x.dow)}</span><b>${x.n}</b><i>${x.dots.map(c => `<u style="background:${c}"></u>`).join('')}</i></button>` })),
    '.ags': l.length ? l.slice(0, 8).map(line) : [{ k: 'no', html: `<p class="sub">${tr`일정 없음`}</p>` }],
  } };
}
// 이 PC에서 돌아가는 다른 세션. 답을 마치고 멈춘 것부터 보인다.
function sess(row) {
  const run = S.sessions.filter(s => s.busy), rest = S.sessions.filter(s => !s.busy && Date.now() - s.since < 432e5);
  if (!run.length && !rest.length) return null;
  const line = s => row(s.id, `<div class="line"><i class="dot${s.busy ? ' on' : ' due'}"></i><span class="t cut" title="${esc(s.dir)}">${esc(s.name)}</span><span class="sub">${s.busy ? tr`${span(Math.max(6e4, Date.now() - s.since))}째` : tr`${span(Date.now() - s.since)} 전 끝남`}</span></div>`);
  return { k: 'sess', html: `<section class="sec"><h3>${tr`다른 세션`}<button type="button" class="txt" data-pc="sess">${tr`작업 중 ${run.length}, 끝남 ${rest.length}`}</button></h3><div class="rows"></div></section>`, kids: { '.rows': [...rest.slice(0, 3), ...run.slice(0, 5 - Math.min(3, rest.length))].map(line) } };
}
const words1 = t => words(t).replace(/^<p>|<\/p>$/g, '').replace(/<a href="(?!https?:)[^"]*"[^>]*>(.*?)<\/a>/g, '$1');
function gist(i) {
  const t = i.parts.filter(x => x.t === 'text').at(-1)?.text.trim() ?? '';
  return `${t ? `<div class="bub">${words(t.length > 500 ? `${t.slice(0, t.lastIndexOf(' ', 500))} …` : t)}</div>` : ''}${i.state === 'stopped' ? `<p class="sub">${tr`중지됨`}</p>` : i.state === 'error' ? `<p class="trouble">${esc(i.error)}</p>` : ''}`;
}
// 방마다 지금 만들고 있는 페이지를 그대로 보인다. 승인할 것이 있는 방은 위의 카드에 이미 보이므로 뺀다.
const works = () => rooms().filter(r => files(r) && (r.wide || pageOf(r) || docs(r).length)).filter(r => !asks(r).some(x => x.t === 'ask'));
function workRow(r) {
  const page = pageOf(r), done = replies(r).findLast(i => i.state === 'done'), said = unread(r) ? '' : done?.parts.findLast(x => x.t === 'text')?.text ?? '', end = Math.max(0, ...items(r).map(i => i.end ?? i.at));
  return `<button type="button" class="now1" data-go="${r.id}"><span class="stage"><iframe src="${see(r, page)}" sandbox="allow-scripts" tabindex="-1" title="${esc(r.name)}"></iframe></span>
    <span class="about"><b>${esc(r.name)}</b>${said ? `<span class="said">${esc(plain(said))}</span>` : ''}<span class="by"><span class="faces">${r.people.slice(0, 5).map(p => face(p.id)).join('')}</span><span class="sub">${end ? when(end) : r.people.map(p => NAME[p.id]).join(', ')}</span></span></span></button>`;
}
// 승인할 것은 고친 모습과 함께 카드로 보인다. 여럿이면 맨 앞의 것만 펼치고 나머지는 한 줄로 둔다.
function decide(x, open) {
  const r = x.room, name = NAME[x.who], job = asked(r, r.items.get(x.reply)) || r.name;
  const title = x.t === 'ask' ? (x.about || x.made ? askTitle(x) : esc(job)) : x.t === 'plan' ? esc(job) : '';
  if (!open) return `<div class="line">${face(x.who)}<div class="t">${x.t === 'plan' ? esc(job) : title}<p class="sub">${esc(r.name)}, ${name}</p></div><button type="button" class="btn" data-peek="${x.id}" aria-expanded="false">${tr`보기`}</button><button type="button" class="btn pri" data-yes="${x.id}" data-room="${r.id}">${tr`승인`}</button></div>`;
  const head = `<p class="from">${face(x.who)}<b>${name}</b><span class="sub">${esc(r.name)}</span></p>`;
  if (x.t === 'question') return `<div class="card">${head}${question(x, r)}</div>`;
  if (x.t === 'plan') return `<div class="card">${head}<h3>${title}</h3><div class="plan">${words(x.text)}</div>${planActs(x, r)}</div>`;
  return `<div class="card">${shot(r, x, `data-go="${r.id}" data-see aria-label="${tr`방에서 열기`}" title="${tr`방에서 열기`}"`)}<div class="info">${head}<h3>${title}</h3>
    <div class="acts">${yes(x, r)}<button type="button" class="btn" data-say data-room="${r.id}" data-who="${x.who}">${tr`수정 요청`}</button><button type="button" class="btn" data-no="${x.id}" data-room="${r.id}">${tr`저장 안 함`}</button></div></div>
    <details class="more"><summary>${ic("right")}${esc(x.file)}${count(x.diff)}</summary>${diffRows(x.diff)}</details></div>`;
}

// ---- AI가 쓴 글. 상황이 바뀌어 다시 쓰는 동안에는 앞의 글을 흐리게 둔다.
if (/Mac/.test(navigator.platform)) $('.find kbd').textContent = '⌘K';
const seat1 = () => S.seats.find(s => s.id === C.get('sec')?.engine) ?? S.seats[0], off = () => !S.seats.some(s => s.gate !== 'off');
const count1 = () => { const w = waiting().length, n = S.notes.filter(x => !x.done).length + S.base.todo.reduce((a, g) => a + g.items.length, 0) + calTodo().length; return w ? tr`승인 대기 ${w}개` : n ? tr`할 일 ${n}개` : tr`할 일 없음`; };
const hello = p => {
  const on = ['own', 'local'].includes(seat1()?.gate), wait = waiting().length, busy = on && (p?.state === 'writing' || working(S.rooms.get('home')).length);
  const text = off() ? `${tr`AI를 연결하세요`} <button type="button" class="btn pri" data-act="hook">${tr`연결`}</button>` : !on ? count1() : p?.text ? esc(p.text).replace(/\n/g, '<br>') : dots;
  return `<div class="hello${on && p?.state === 'writing' ? ' old' : ''}">${face('sec', `big ${wait ? 'need' : busy ? 'busy' : ''}`)}<div><p class="sub">${date(Date.now())}</p>${on && p?.state === 'failed' ? `<p class="sub">${esc(p.why)} <button type="button" class="txt" data-pen>${tr`다시 시도`}</button></p>` : `<p class="big1">${text}</p>`}</div></div>`;
};
// 아직 말이 오가지 않은 방에는 누가 있는지만 보인다.
const start = r => [{ k: 'start', html: '<section class="rows"></section>', kids: { '': r.people.map(p => ({ k: p.id, html: `<div class="item"><button type="button" class="line" data-to="${p.id}">${face(p.id)}<span class="t"><b>${NAME[p.id]}</b>${guess(p.id)} <span class="sub">${about(p.id)}</span></span><span class="sub">${esc(model(p))}</span></button></div>` })) } }];

// ---- 입력
function tools() {
  const r = R(), id = to(), p = id !== 'all' && who(id), busy = p && p.doing !== 'rest', a = p && asks(r).find(x => x.who === id);
  say.placeholder = a?.t === 'question' ? tr`직접 답하기` : a ? tr`${NAME[id]}에게 수정 요청` : busy ? tr`${NAME[id]}에게 추가 지시` : tr`${NAME[id]}에게 메시지`;
  const many = r.people.length > 1, deep = p && p.models.find(m => m.value === p.model)?.efforts.length && (DEPTH[p.effort] ?? p.effort), chip = (pop, name, body) => `<button type="button" class="chip" data-pop="${pop}" aria-expanded="${S.pop === pop}" aria-label="${name}" title="${name}">${body}</button>`;
  sync($('#tools'), [{ k: 't', html: `<div>${many ? `<div class="aim" role="radiogroup" aria-label="${tr`받는 사람`}">${[...r.people.map(x => x.id), 'all'].map(x => `<button type="button" role="radio" data-to="${x}" aria-checked="${id === x}" aria-label="${NAME[x]}" title="${NAME[x]}">${face(x, x !== 'all' && mood(who(x)))}${id === x ? `<b>${NAME[x]}</b>` : ''}</button>`).join('')}</div>` : `<div class="aim"><span>${face(id, mood(p))}<b>${NAME[id]}</b></span></div>`}${off() ? `<button type="button" class="chip" data-act="hook">${tr`AI 연결`}</button>` : `${chip('ai', deep ? tr`모델과 추론 강도` : tr`모델`, `<span class="model">${id === 'all' ? tr`개별 모델` : esc(model(p))}</span>${deep ? `<span class="deep">${deep}</span>` : ''}${ic('down')}`)}${p?.writes ? chip('mode', tr`승인 방식`, `${ic('shield')}<span>${MODE[p.mode][0]}</span>${ic('down')}`) : ''}${p ? chip('cmd', tr`명령`, `${ic('slash')}<span>${tr`명령`}</span>`) : ''}`}</div>` }]);
  const stop = busy && !say.value.trim() && !S.clip.length && !a, b = $('#send');
  if (b.dataset.is !== String(stop)) { b.dataset.is = stop; b.innerHTML = stop ? `${ic('stop')}<span>${tr`멈추기`}</span>` : ic('up'); b.classList.toggle('halt', stop); b.type = stop ? 'button' : 'submit'; b.ariaLabel = stop ? tr`멈추기` : tr`보내기`; b.title = stop ? 'Esc' : b.ariaLabel; }
  b.disabled = !stop && !say.value.trim() && !S.clip.length;
  const now2 = $('#tools').firstChild.textContent + r.people.length + stop + S.at; if (now2 !== tight.was) { tight.was = now2; tight(); }
  sync($('#clip'), S.clip.map((c, n) => ({ k: c.id, html: `<figure${c.name ? ' class="doc1"' : ''}>${c.name ? `${ic('file')}<span>${esc(c.name)}</span>` : `<img src="${c.url}" alt="${tr`첨부 그림`}">`}<button type="button" data-unclip="${c.id}" aria-label="${tr`빼기`}">${ic('x')}</button></figure>` })));
}
// 입력 칸의 단추가 한 줄에 다 들어갈 때까지 덜 급한 글자부터 숨긴다. 이름과 언어마다 길이가 달라 폭을 재서 정한다.
function tight() { const t = $('#tools'), row = t.firstChild; if (!row || !t.clientWidth) return; for (let n = 0; n <= 6; n++) { t.dataset.tight = n; const aim = row.querySelector('.aim'); if (row.scrollWidth <= row.clientWidth && (!aim || aim.scrollWidth <= aim.clientWidth + 1)) break; } }
new ResizeObserver(tight).observe($('#tools')); document.fonts?.ready.then(tight);
function grow() { say.style.height = '26px'; say.style.height = `${Math.max(26, say.scrollHeight)}px`; }
function setPop(p) { S.pop = p; S.sel = 0; S.older = false; if (p === 'ai' || p === 'use') send('info', { who: one() }); draw(); }

const commands = () => {
  const p = to() !== 'all' && who(to()), busy = p && p.doing !== 'rest', r = R(), later = f => () => setTimeout(f);
  return p ? [
    ...(busy ? [[tr`멈추기`, '/stop', () => send('stop', { who: p.id }), false, 'Esc']] : []),
    [tr`새 대화`, '/clear', () => send('fresh', { who: p.id }), busy, tr`이전 대화를 기억하지 않음`, ['/new', '/reset']], [tr`대화 요약`, '/compact', () => send('compact', { who: p.id }), busy, tr`긴 대화를 줄여 이어 가기`],
    [tr`모델`, '/model', later(() => setPop('ai')), false, model(p), ['/effort']], ...(p.writes ? [[tr`승인 방식`, '/mode', later(() => setPop('mode')), false, MODE[p.mode][0], ['/approvals', '/permissions']], [tr`계획 먼저`, '/plan', () => send('set', { who: p.id, mode: 'plan' }), p.mode === 'plan', tr`계획을 승인한 뒤 수정`]] : []),
    ...(!files(r) ? [] : [[tr`변경 내역`, '/rewind', () => openWork('saves'), false, tr`바뀐 파일 보기, 되돌리기`, ['/diff', '/undo']], [tr`코드`, '/code', () => openWork('code'), false, tr`파일 직접 고치기`]]),
    [tr`사용량`, '/usage', later(() => setPop('use')), false, tr`대화 길이와 한도`, ['/status', '/context', '/cost']], ...(items(r).length ? [[tr`대화 내려받기`, '/export', () => download(), false, tr`파일로 저장`]] : []),
    ...(!['work', 'direct'].includes(r.kind) ? [] : [[alone(r) ? tr`대화 보관` : tr`방 보관`, '/away', () => { const r = R(); if (send('away', { away: true })) toast(tr`${r.name} 보관됨`, () => send('away', { room: r.id, away: false })); }, working(r).length > 0, tr`목록에서 빼고 기록은 남기기`]]),
  ] : [];
};
const shownCommands = () => { const typed = say.value.startsWith('/'), q = typed ? say.value.slice(1).trim() : ''; return commands().filter(c => !q ? typed || !['/model', '/mode', '/plan'].includes(c[1]) : c[0].includes(q) || c[1].includes(q) || c[5]?.some(x => x.startsWith(`/${q}`))); };
const shownPeople = () => { const q = say.value.match(/@(\S*)$/)?.[1] ?? ''; return [...R().people.map(p => p.id), 'all'].filter(id => NAME[id].startsWith(q)); };
const meter = (name, r) => (r ? `<p>${name}<b>${r.used}%</b></p><div class="meter"><i style="width:${Math.min(100, r.used)}%"></i></div>${r.resets ? `<span class="sub">${tr`${when(r.resets)} 초기화`}</span>` : ''}` : '');
function pops() {
  const r = R(), id = to(), kind = S.pop;
  let html = '';
  if (kind === 'ai') {
    const p = id !== 'all' && who(id), now = p && p.models.find(m => m.value === p.model), seat = p && S.seats.find(s => s.id === C.get(id)?.engine), five = seat?.id === 'claude' && S.use?.five, week = seat?.id === 'claude' && S.use?.week;
    html = `<div class="pop ai" role="dialog" aria-label="${tr`쓰는 AI`}">`
      + (!p ? `<h4>${tr`모델`}</h4>${r.people.map(x => `<button type="button" class="opt" data-to="${x.id}">${face(x.id)}${NAME[x.id]}<span class="r">${esc(model(x))}</span></button>`).join('')}`
        : `<h4>${tr`모델`}</h4>${p.models.length ? p.models.filter(m => !m.older || S.older || m.value === p.model).map(m => `<button type="button" class="opt" role="radio" data-set="model" data-v="${esc(m.value)}" aria-checked="${m.value === p.model}">${esc(m.name)}${ic('check')}</button>`).join('') + (!S.older && p.models.some(m => m.older && m.value !== p.model) ? `<button type="button" class="opt" data-act="older"><span class="sub">${tr`이전 모델 보기`}</span></button>` : '') : `<p class="sub" style="padding:4px 10px">${esc(p.why || tr`불러오는 중`)}</p>`}
        ${now?.efforts.length ? `<h4>${tr`추론 강도`}<b>${DEPTH[p.effort] ?? p.effort}</b></h4><div class="steps">${now.efforts.map((e, n) => `<button type="button" data-set="effort" data-v="${e}" class="${n <= now.efforts.indexOf(p.effort) ? 'on' : ''}" aria-label="${DEPTH[e] ?? e}" title="${DEPTH[e] ?? e}"></button>`).join('')}</div>` : ''}
        ${five || week ? `<div class="foot"><span class="sub">${[five && tr`5시간 ${five.used}%`, week && tr`이번 주 ${week.used}%`].filter(Boolean).join(', ')}</span><button type="button" class="btn" data-pop="use">${tr`사용량`}</button></div>` : seat?.gate === 'plan' && seat.plan.usage ? `<div class="foot"><span class="sub">${tr`${esc(seat.name)} 계정 사용 중`}</span><a class="btn" href="${esc(seat.plan.usage)}" target="_blank" rel="noreferrer">${tr`사용량 관리`}</a></div>` : ''}`) + '</div>';
  } else if (kind === 'mode' && id !== 'all' && who(id)?.writes) {
    html = `<div class="pop mode" role="dialog" aria-label="${tr`승인 방식`}">${Object.entries(MODE).map(([m, [a, b]]) => `<button type="button" class="opt" role="radio" data-set="mode" data-v="${m}" aria-checked="${m === who(id).mode}"><span class="two3">${a}<small>${b}</small></span>${ic('check')}</button>`).join('')}</div>`;
  } else if (kind === 'cmd') {
    html = `<div class="pop cmd" role="dialog" aria-label="${tr`명령`}">${shownCommands().map((c, n, l) => `<button type="button" class="opt${!c[3] && l.slice(0, n).filter(x => !x[3]).length === S.sel ? ' sel' : ''}" data-c="${c[1]}"${c[3] ? ' disabled' : ''}><span>${c[0]}</span><small>${esc(c[4] ?? '')}</small><code>${c[1]}</code></button>`).join('') || `<h4>${tr`결과 없음`}</h4>`}</div>`;
  } else if (kind === 'at') {
    html = `<div class="pop at" role="dialog" aria-label="${tr`부를 사람`}">${shownPeople().map((x, n) => `<button type="button" class="opt${n === S.sel ? ' sel' : ''}" data-at="${x}">${face(x)}${NAME[x]}</button>`).join('') || `<h4>${tr`결과 없음`}</h4>`}</div>`;
  } else if (kind === 'use') {
    const i = S.info[`${r.id}/${one()}`];
    html = `<div class="pop use" role="dialog" aria-label="${tr`사용량`}"><h3>${tr`사용량`}</h3>${i ? meter(tr`${NAME[one()]}의 대화 길이`, i.memory == null ? null : { used: i.memory }) + (C.get(one())?.engine === 'claude' ? meter(tr`5시간 한도`, S.use?.five) + meter(tr`이번 주`, S.use?.week) : '') : `<p class="sub">${tr`불러오는 중`}</p>`}</div>`;
  }
  sync($('#pop'), html ? [{ k: kind, html }] : []);
  const off = r.kind === 'work' ? folk('staff', 'critic').map(c => c.id).filter(x => !who(x)) : [], fixed = r.kind !== 'work';
  const mate = (x, p) => ({ k: x, html: `<div class="mate">${face(x, p && mood(p))}<div><button type="button" class="named" data-folk="${x}" title="${tr`카드`}"><b>${NAME[x]}</b></button>${guess(x)}<p>${about(x)}</p></div>${p ? `<button type="button" class="chip" data-ai="${x}" title="${tr`모델 변경`}">${esc(model(p))}${ic('down')}</button>` : ''}${p ? (!fixed && r.people.length > 1 ? `<button type="button" class="icon" data-out="${x}" aria-label="${tr`${NAME[x]} 내보내기`}" title="${tr`내보내기`}">${ic('x')}</button>` : '') : `<button type="button" class="btn" data-in="${x}">${tr`추가`}</button>`}</div>` });
  sync($('#den'), kind === 'den' && r.id !== 'home' && !alone(r) ? [{ k: 'den', html: `<div class="pop den" role="dialog" aria-label="${tr`방 설정`}"><div class="a"></div><h4>${fixed ? tr`페르소나` : tr`방에 있는 사람`}</h4><div class="b"></div><div class="c"></div><div class="d"></div></div>`, kids: {
    '.a': fixed ? [] : [{ k: 'name', html: `<label class="call">${tr`이름`}<input data-name maxlength="40" value="${esc(r.name)}" autocomplete="off"></label>` }],
    '.b': r.people.map(p => mate(p.id, p)),
    '.c': off.length ? [{ k: 'h', html: `<h4>${tr`추가할 수 있는 사람`}</h4>` }, ...off.map(x => mate(x))] : [],
    '.d': fixed ? [] : [{ k: 'foot', html: `<div class="foot"><span class="sub">${working(r).length ? tr`작업이 끝난 뒤 보관 가능` : ''}</span><button type="button" class="btn" data-c="/away"${working(r).length ? ' disabled' : ''}>${tr`방 보관`}</button></div>` }],
  } }] : []);
}

function submit() {
  const t = say.value.trim(), r = R();
  if (!t && !S.clip.length) return;
  if (!send('say', { to: to() === 'all' ? r.people.map(p => p.id) : [to()], text: t, images: S.clip.filter(c => !c.name).map(({ type, data }) => ({ type, data })), papers: S.clip.filter(c => c.name).map(({ name, data }) => ({ name, data })) })) return;
  for (const p of to() === 'all' ? r.people : [{ id: to() }]) nudge(art(p.id), 'send');
  say.value = '';
  S.clip = [];
  hold();
  S.pop = null;
  stick = true;
  grow();
  draw();
}
$('#box').addEventListener('submit', e => { e.preventDefault(); submit(); });
$('#send').addEventListener('click', e => { if (e.currentTarget.type === 'button') send('stop', { who: to() }); });
say.addEventListener('input', () => {
  grow(); holdLater();
  for (const p of to() === 'all' ? R().people : [{ id: to() }]) nudge(art(p.id), 'type');
  const v = say.value, p = /^\/\S*$/.test(v) && to() !== 'all' ? 'cmd' : /(^|\s)@\S*$/.test(v) && R().people.length > 1 ? 'at' : null;
  if (p !== S.pop) S.sel = 0;
  S.pop = p;
  draw();
});
say.addEventListener('keydown', e => {
  if (e.isComposing || e.keyCode === 229) return;
  if (S.pop && ['Enter', 'Tab'].includes(e.key)) pops();
  const list = $$('#pop .opt:enabled'), step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if ((S.pop === 'cmd' || S.pop === 'at') && list.length) {
    if (step) { e.preventDefault(); S.sel = (S.sel + step + list.length) % list.length; return draw(); }
    if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); return list[S.sel].click(); }
  }
  if (e.key === 'Enter' && !e.shiftKey && (set.state.likes.enter !== 'mod' || e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); }
});

// 첨부: 고르거나 붙여 넣거나 끌어다 놓는다. 그림은 긴 변을 1568px로 줄이고, 문서는 그대로 보내 서버가 글을 꺼낸다.
const b64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = no; r.readAsDataURL(f); });
async function attach(files) {
  if (files.length > 4 - S.clip.length) toast(tr`한 번에 네 개까지 첨부합니다.`);
  for (const f of [...files].slice(0, 4 - S.clip.length)) {
    if (!f.type.startsWith('image/') || f.type === 'image/svg+xml') {
      if (f.size > 12e6 || S.clip.reduce((n, c) => n + c.data.length, f.size * 1.37) > 34e6) { toast(tr`${f.name}: 12MB가 넘습니다.`); continue; }
      try { S.clip.push({ id: `c${Date.now()}${S.clip.length}`, name: f.name, data: await b64(f) }); } catch { toast(tr`${f.name}: 열지 못했습니다.`); }
      continue;
    }
    try {
      const b = await createImageBitmap(f), s = Math.min(1, 1568 / Math.max(b.width, b.height)), c = Object.assign(document.createElement('canvas'), { width: Math.round(b.width * s), height: Math.round(b.height * s) });
      c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
      const type = f.type === 'image/png' && f.size < 2e6 ? 'image/png' : 'image/jpeg', url = c.toDataURL(type, .9);
      S.clip.push({ id: `c${Date.now()}${S.clip.length}`, type, url, data: url.slice(url.indexOf(',') + 1) });
    } catch { toast(tr`열 수 없는 그림입니다.`); }
  }
  draw();
  say.focus();
}
$('#file').addEventListener('change', e => { attach(e.target.files); e.target.value = ''; });
addEventListener('paste', e => { const f = [...(e.clipboardData?.files ?? [])]; if (f.length && !e.target.closest?.('dialog')) { e.preventDefault(); attach(f); } });
for (const t of ['dragover', 'dragleave', 'drop']) addEventListener(t, e => { if (!e.dataTransfer?.types.includes('Files')) return; e.preventDefault(); $('#box').classList.toggle('drop', t === 'dragover'); if (t === 'drop') attach(e.dataTransfer.files); });

// ---- 방 옮기기와 누르기
// 페이지가 있는 방은 결과를 옆에 펼쳐 둔다. 한 번 닫으면 다시 열 때까지 닫아 둔다.
const beside = r => (work0(r) && innerWidth > 860 && !localStorage.shut && (r.kind === 'mirror' || pageOf(r) || docs(r).length || asks(r).some(a => a.made)) ? work0(r) : null);
// 주소 끝의 이름으로 자리를 연다. 알림, 위젯, 구슬이 쓴다.
function jump() { const h = location.hash.slice(1); if (!h || !S.rooms.size) return; history.replaceState(null, '', '/'); if (document.activeElement?.id === h) document.activeElement.blur(); if (h === 'find') { if (!$('#find').open) act.find(); return; } on.goto(['keep', 'use', 'disk', 'apps', 'net', 'dev', 'sess'].includes(h) ? { pc: h } : h === 'todo' ? { list: h } : h.startsWith('room-') ? { go: h.slice(5) } : ['cal', 'set'].includes(h) ? { at: h } : { go: 'home' }); draw(); }
addEventListener('hashchange', jump);
const home1 = () => { S.folk = S.pop = S.menu = null; S.pc = S.list = S.at = ''; body.classList.remove('listing'); };
function go(id) {
  const moved = S.view !== id;
  if (moved) { hold(); clips.set(S.view, S.clip); }
  home1();
  saw();
  S.view = id;
  saw(id);
  S.pop = null;
  body.classList.remove('listing');
  if (moved) { S.code = {}; S.clip = clips.get(id) ?? []; say.value = unsent[id] ?? ''; grow(); S.work = beside(R()); unpin(); for (const f of $$('#site iframe')) f.remove(); }
  stick = id !== 'home';
  S.place = true;
  draw();
  if (moved && !matchMedia('(prefers-reduced-motion: reduce)').matches) scroll.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
  const p = who(one());
  if (p && !p.on) send('meet', { who: p.id });
  if (matchMedia('(hover:hover)').matches) say.focus({ preventScroll: true });
}
let sized = '';
scroll.addEventListener('scroll', () => { const z = `${scroll.clientWidth} ${scroll.clientHeight}`; if (z !== sized) { sized = z; if (stick) return void (scroll.scrollTop = scroll.scrollHeight); } stick = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 60 && (S.view !== 'home' || items(R()).some(i => i.at > S.since)); below(); }, { passive: true });
const find = id => { for (const r of S.rooms.values()) for (const i of r.items.values()) { const x = i.parts?.find(y => y.id === id); if (x) return x; } };

async function copied(i) {
  const t = i.kind === 'say' ? i.text : i.parts.filter(x => x.t === 'text').map(x => x.text.trim()).join('\n\n');
  try { await navigator.clipboard.writeText(t); toast(tr`복사됨`); } catch { toast(tr`복사 실패`); }
}
const act = {
  past() { scroll.scrollTo({ top: Math.max(0, scroll.scrollTop - scroll.clientHeight * .8), behavior: 'smooth' }); }, down() { stick = true; scroll.scrollTo({ top: scroll.scrollHeight, behavior: 'smooth' }); },
  find() { $('#find input').placeholder = S.finding ? tr`파일 이름` : tr`방, 대화, 파일, 할 일`; finder(''); $('#find input').value = ''; $('#find').showModal(); }, list() { body.classList.add('listing'); }, attach() { $('#file').click(); }, older() { S.older = true; },
  toggle() { if (S.work) act.shut(); else openWork(work0(R())); }, shut() { S.work = null; localStorage.shut = 1; unpin(); },
  ring: () => set.set('ring', !set.state.likes.ring), refill: () => send('refill'),
  link() { S.linking = true; $('#pick').showModal(); send('browse', { dir: S.base.folder }); }, unlink() { send('link', { dir: '' }); },
  unpick() { $('#pick').close(); S.linking = false; }, picked() { const d = S.pick.dir; if (S.linking === 'cal') set.shelf(d); else if (S.linking) send('link', { dir: d }); else { S.where = d; named(d); wherePick(); } act.unpick(); },
  files() { S.finding = 'file'; act.find(); },
  make() { const some1 = usual(); S.where = null; send('browse', { dir: '' }); wherePick(); $('#make .cast').innerHTML = ['staff', 'critic'].map(kind => `<h4>${KIND[kind]}</h4>${folk(kind).map(({ id: k }) => `<button type="button" data-cast="${k}" aria-pressed="${some1.includes(k)}">${face(k)}<span><b>${NAME[k]}</b><span class="sub">${about(k)}</span></span><span class="tick">${ic('check')}</span></button>`).join('')}`).join(''); $('#make input').value = ''; $('#make').showModal(); }, cancel() { $('#make').close(); },
  record() { S.paste = []; const d = $('#record'), seat = S.seats.find(s => s.id === C.get('mirror').engine); for (const f of $$('input, textarea', d)) f.value = ''; $('.list', d).innerHTML = ''; $('.agree', d).textContent = tr`추가한 글은 모두 ${seat.maker}의 ${seat.name}로 전송됩니다. 직원과 비서에게는 보이지 않습니다.`; d.showModal(); }, unrecord() { $('#record').close(); }, pickText() { $('#record [type=file]').click(); },
  save, reload() { load(S.code.file); }, point() { S.point = !S.point; tell({ point: S.point }); unpin(); },
};
document.addEventListener('click', e => {
  for (const m of $$('.menu[open]')) if (!m.contains(e.target)) m.open = false;
  const b = e.target.closest('button');
  if (S.menu && !b?.dataset.more) { S.menu = null; draw(); }
  if (!b) { if (S.pop && !e.target.closest('#pop, #box, #den')) { S.pop = null; draw(); } return; }
  const d = b.dataset, room = d.room;
  if (d.act) act[d.act]?.();
  else if (d.cal) { cal.press(b); if (b.closest('dialog')) b.closest('dialog').close(); return draw(); }
  else if (d.at === 'cal' || d.at === 'set') { home1(); S.at = d.at; if (d.at === 'set') set.go(d.part ?? localStorage.setPart ?? 'base'); }
  else if (d.goset && !b.closest('#set')) { $('#find').close(); home1(); S.at = 'set'; set.go(d.goset); }
  else if (b.closest('#set') && !d.dress) return;
  else if ('folk' in d) { $('#find').close(); see1(d.folk); }
  else if (d.hire) send('hire', { kind: d.hire, name: d.hire === 'staff' ? tr`새 직원` : tr`새 비평가`, about: '' });
  else if (d.art) send('dress', { who: S.folk, art: d.art });
  else if ('all1' in d) { const q = $('#find input').value.trim(); $('#find').close(); home1(); S.pc = 'disk'; pc.seek(q); }
  else if (d.path1) { $('#find').close(); send('file', { p: d.path1, op: d.op1 ?? 'open' }); return; }
  else if ('from' in d) S.from = d.from;
  else if (d.dress) send('dress', { kind: d.dress, who: d.for });
  else if (d.list) { const same1 = S.list === d.list; home1(); if (!same1) S.q = ''; S.list = d.list; $('#list').scrollTop = 0; }
  else if (d.more) S.menu = S.menu?.id === d.more ? null : { id: d.more, at: b };
  else if (d.do) doing1(d.do, S.menuFor);
  else if (d.done) { b.closest('.item').classList.add('bye'); setTimeout(() => send('todo', { op: 'finish', id: d.done }), 240); return; }
  else if (d.fix1) writer('todo', { id: d.fix1, text: d.text });
  else if (d.back) send('undo', { id: d.back });
  else if (d.write) writer(d.write, { to: d.to1 });
  else if (d.round) { stick = true; send('round', { id: d.of, kind: d.round }); }
  else if ('dir' in d) send('browse', { dir: d.dir });
  else if ('place' in d) { if (d.place === '?') { S.linking = false; $('#pick').showModal(); send('browse', { dir: '' }); } else { S.where = d.place || null; if (d.place) named(d.place); wherePick(); } return; }
  else if (d.file1) { $('#find').close(); if (/\.(html?|md)$/i.test(d.file1) && S.work !== 'code') { S.page[S.view] = d.file1; openWork('see'); } else if (S.code.dirty) toast(tr`${josa(S.code.file, '을/를')} 먼저 저장해 주세요.`); else { S.work = 'code'; load(d.file1); } }
  else if ('pc' in d) { home1(); S.pc = pc.tabOf(d.pc || (pc.wishes().length ? 'keep' : localStorage.pcTab)); localStorage.pcTab = S.pc; draw(); }
  else if (d.direct) { if (d.direct === 'sec') go('home'); else if (d.direct === 'mirror') go('mirror'); else send('direct', { who: d.direct }); }
  else if (d.sure) { if (S.draft[d.sure]) toast(tr`고친 내용을 먼저 저장하세요.`); else if (send('sure', { id: d.sure, sure: true })) toast(tr`${NAME[d.sure]} 확정됨`, () => send('sure', { id: d.sure, sure: false })); }
  else if (d.drop) { const name = NAME[d.drop]; if (send('drop', { id: d.drop, gone: true })) toast(tr`${name} 지움`, () => send('drop', { id: d.drop, gone: false })); }
  else if (d.restore) { delete S.draft[S.folk]; send('restore', { id: S.folk, at: +d.restore }); }
  else if (d.agree) send('agree', { id: d.agree, agreed: C.get('mirror').engine });
  else if (d.unrecord) { if (send('unrecord', { id: d.unrecord, gone: true })) toast(tr`기록 지움`, () => send('unrecord', { id: d.unrecord, gone: false })); }
  else if (d.go) { if (S.rooms.get(d.go)?.away) send('away', { room: d.go, away: false }); go(d.go); if ('see' in d) { S.next = true; openWork('see'); } }
  else if (d.pop) setPop(S.pop === d.pop && !b.closest('#pop') ? null : d.pop);
  else if (d.ai) { S.to[S.view] = d.ai; setPop('ai'); }
  else if (d.in || d.out) send('team', { team: d.in ? [...R().people.map(p => p.id), d.in] : R().people.map(p => p.id).filter(x => x !== d.out) });
  else if (d.copy) copied(R().items.get(d.copy));
  else if (d.to) { S.to[S.view] = d.to; if (d.to !== 'all') send('info', { who: d.to }); if (!b.closest('#pop')) say.focus(); }
  else if (d.set) send('set', { who: to(), [d.set]: d.v });
  else if (d.at && b.closest('#pop')) { say.value = say.value.replace(/@\S*$/, ''); S.to[S.view] = d.at; S.pop = null; grow(); say.focus(); }
  else if (d.c) { const c = commands().find(x => x[1] === d.c); if (say.value.startsWith('/')) say.value = ''; S.pop = null; if (S.at || S.list || S.pc || S.folk !== null) home1(); grow(); c[2](); say.focus(); }
  else if (d.yes) send('answer', { room, id: d.yes, ok: true, rest: 'rest' in d });
  else if (d.no) send('answer', { room, id: d.no, ok: false });
  else if (d.stop) send('stop', { room, who: d.stop });
  else if (d.peek) S.open.set(d.peek, b.getAttribute('aria-expanded') !== 'true');
  else if (d.side) { b.closest('.shot').querySelector('.stage').dataset.side = d.side; for (const x of b.parentElement.children) x.setAttribute('aria-pressed', x === b); return; }
  else if ('say' in d) { if (room && room !== S.view) { if (d.who) S.to[room] = d.who; go(room); } else { const a = asks(R())[0]; if (a) S.to[S.view] = a.who; } say.focus(); }
  else if (d.q) {
    const x = find(d.q), q = x.questions[d.at], c = S.picked[d.q] ??= {}, was = c[d.at] ?? [];
    if (x.questions.length === 1 && !q.multiSelect) return void send('answer', { room, id: d.q, answers: { [q.question]: d.label } });
    c[d.at] = q.multiSelect ? (was.includes(d.label) ? was.filter(l => l !== d.label) : [...was, d.label]) : [d.label];
  } else if (d.reply) {
    const x = find(d.reply), c = S.picked[d.reply] ?? {};
    if (x.questions.some((_, n) => !c[n]?.length)) return toast(tr`답하지 않은 질문이 있습니다.`);
    send('answer', { room, id: d.reply, answers: Object.fromEntries(x.questions.map((q, n) => [q.question, c[n].join(', ')])) });
  }
  else if (d.note) {
    const back = d.undo === 'finish', id = d.note;
    if (d.undo) send('finish', { id, done: !back });
    else { b.closest('.item').classList.add('bye'); setTimeout(() => { if (send('finish', { id, done: true })) toast(tr`완료됨`, () => send('finish', { id, done: false })); }, 260); return; }
  }
  else if ('pen' in d) send('pen');
  else if (d.unclip) { S.clip = S.clip.filter(c => c.id !== d.unclip); say.focus(); }
  else if ('check' in d) { stick = true; send('say', { to: ['check'], text: tr`방금 저장한 수정 검수` }); }
  else if (d.saves) { openWork('saves'); setTimeout(() => $(`#saves [data-k="${d.saves}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60); }
  else if (d.open) { if (d.open === 'see' && b.closest('.scroll')) S.next = true; openWork(d.open); }
  else if (d.cast) return b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true');
  else if (d.ver) S.next = d.ver === 'next';
  else if ('phone' in d) { S.phone = !!d.phone; unpin(); }
  else if (d.revert) send('revert', { id: d.revert });
  draw();
});
addEventListener('keydown', e => {
  const k = (e.key ?? '').toLowerCase(), cmd = e.ctrlKey || e.metaKey;
  if (cmd && k === 'k') { e.preventDefault(); if (!$('#find').open) act.find(); }
  else if (cmd && k === 's') { e.preventDefault(); if (S.folk) { if (!$('.save1 .pri').disabled) $('.sheet1').requestSubmit(); } else save(); }
  else if (e.key === 'Escape' && !e.isComposing && !$('dialog[open]') && S.folk === null) {
    if (S.menu) { S.menu = null; draw(); } else if (S.pop) { S.pop = null; draw(); say.focus(); } else if ($('.pin')) unpin(); else if (to() !== 'all' && who(to())?.doing !== 'rest') send('stop', { who: to() });
  }
});

// ---- 사람: 목록과 카드
// 쓰던 내용은 다른 화면에 다녀와도 남는다. 칸은 카드가 정말 달라졌을 때만 다시 그린다.
const FIELDS = ['name', 'about', 'rules', 'counter', 'notes', 'can', 'engine', 'model', 'effort'], CAN = [['web', tr`인터넷 검색`], ['read', tr`방의 폴더 읽기`], ['write', tr`승인받고 파일 저장`]];
const ARTS = ['dev', 'plan', 'design', 'study', 'brand', 'office', 'check', 'against', 'crowd', 'coach'], figs = (who, kind = '') => `<ai-figure class="face" who="${who}"${kind && ` kind="${kind}"`}></ai-figure>`;
// 새 방에 먼저 골라 둘 사람
const usual = () => { const l = folk('staff').map(c => c.id), d = ['dev', 'plan', 'check'].filter(id => l.includes(id)); return d.length ? d : l.slice(0, 3); };
function fill(anew) {
  const c = C.get(S.folk), own = JSON.stringify(FIELDS.map(k => c[k]));
  if (!anew && S.form?.id === c.id && S.form.own === own) return;
  S.form = { id: c.id, own, v: S.draft[c.id] ?? { ...c, notes: c.notes.join('\n') }, dirty: !!S.draft[c.id] };
}
function see1(id) {
  if (S.folk === null) saw();
  home1();
  S.folk = id;
  if (id) fill(true);
  $('#folk').scrollTop = 0;
  draw();
}
// 기준마다 어느 기록의 어떤 말에서 나왔는지
const proofs = c => (c.proof?.length ? `<section class="proof"><h3>${tr`근거`}</h3>${[...new Set(c.proof.map(p => p.for))].map(f => `<div><p>${esc(f)}${c.counter.split('\n').includes(f) ? `<span class="sub">${tr`예외`}</span>` : ''}</p>${cites(c.proof.filter(p => p.for === f))}</div>`).join('')}</section>` : '');
function cards() {
  const c = S.folk && C.get(S.folk);
  if (!c) {
    sync($('#head'), [{ k: 'folk', html: `<div><h1>${tr`사람`}</h1><div class="end"><button type="button" class="btn" data-act="hook">${tr`AI 연결`}</button><div class="seg" role="group" aria-label="${tr`캐릭터`}">${KINDS.map(([k, n]) => `<button type="button" data-dress="${k}" aria-pressed="${S.wear.all === k}">${n}</button>`).join('')}</div></div></div>` }]);
    return sync($('#cards'), [['staff', tr`비서와 직원`, folk('sec', 'staff')], ['critic', tr`외부 비평가`, folk('critic')], ['self', tr`페르소나`, folk('self', 'mirror')]].map(([k, title, l]) => ({ k, html: `<section class="sec"><h3>${title}${k === 'self' ? '' : `<button type="button" class="btn" data-hire="${k}">${ic('plus')}${tr`추가`}</button>`}</h3><div class="shelf"></div></section>`, kids: { '.shelf': l.map(c => ({ k: c.id, html: `<div class="man"><button type="button" data-folk="${c.id}">${face(c.id, 'play')}<span><b>${c.name}</b>${guess(c.id)}</span><span class="sub">${esc(c.about)}</span></button><button type="button" class="btn" data-direct="${c.id}">${tr`대화`}</button></div>` })) } })).concat(S.lost ? { k: 'lost', html: `<p><button type="button" class="txt" data-act="refill">${tr`기본 구성에서 지운 ${S.lost}명 다시 넣기`}</button></p>` } : []));
  }
  const { v, dirty } = S.form, self = c.kind === 'self', own = ['staff', 'critic'].includes(c.kind), can1 = v.can ?? c.can, seat = S.seats.find(s => s.id === v.engine) ?? S.seats[0], seats = S.seats.filter(s => s.gate !== 'off' || s === seat), now = seat.models.find(m => m.value === v.model);
  const area = (k, name, tip) => `<label><span>${name}<span class="sub">${tip}</span></span><textarea name="${k}" rows="2" maxlength="4000">${esc(v[k] ?? '')}</textarea></label>`;
  const can = c.kind === 'sec' ? tr`말 전달, 할 일 기록` : c.kind === 'mirror' ? tr`허용한 기록 읽기` : [c.web && tr`인터넷 검색`, c.files && tr`방의 폴더 읽기`, c.writes && tr`승인 후 저장`].filter(Boolean).join(', ') || tr`대화만`;
  sync($('#head'), [{ k: `f${c.id}`, html: `<div><button type="button" class="icon" data-folk="" aria-label="${tr`사람 목록`}" title="${tr`사람 목록`}">${ic('left')}</button><h1>${c.name}</h1>${guess(c.id)}<div class="end">${self && !c.sure ? `<button type="button" class="btn" data-sure="${c.id}">${tr`확정`}</button>` : ''}<button type="button" class="btn" data-direct="${c.id}">${tr`대화`}</button></div></div>` }]);
  sync($('#cards'), [
    { k: `form${c.id}`, html: `<form class="sheet1" data-card="${c.id}">
      <div class="who1">${face(c.id, 'play')}<label class="sr"><span>${tr`이름`}</span><input name="name" maxlength="20" value="${esc(v.name)}" autocomplete="off"></label><div class="wear" role="group" aria-label="${tr`캐릭터`}">${KINDS.map(([k, n]) => `<button type="button" data-dress="${k}" data-for="${c.id}" aria-pressed="${(S.wear.who[c.id] ?? S.wear.all) === k}">${face(c.id, '', k)}<span>${n}</span></button>`).join('')}</div></div>${own ? `<div class="arts" role="group" aria-label="${tr`캐릭터 색`}">${ARTS.map(a => `<button type="button" data-art="${a}" aria-pressed="${c.art === a}" aria-label="${tr`캐릭터 ${ARTS.indexOf(a) + 1}`}">${figs(a)}</button>`).join('')}</div>` : ''}
      <label><span>${self ? tr`관점` : tr`역할`}</span><input name="about" maxlength="300" value="${esc(v.about)}" autocomplete="off"></label>
      ${area('rules', self ? tr`판단 기준` : tr`규칙`, tr`한 줄에 하나`)}${self ? area('counter', tr`예외`, tr`한 줄에 하나`) : ''}${proofs(c)}${area('notes', tr`기억`, tr`한 줄에 하나`)}
      <div class="ai1"><span>${tr`AI`}<span class="sub">${tr`모든 방에 적용`}</span></span><div>${off() ? `<button type="button" class="btn" data-act="hook">${tr`연결`}</button>` : `${seats.length > 1 ? `<select name="engine" aria-label="${tr`AI`}">${seats.map(s => `<option value="${s.id}"${s === seat ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select>` : ''}<select name="model" aria-label="${tr`모델`}">${(now ? [] : [{ value: v.model, name: v.model }]).concat(seat.models).map(m => `<option value="${esc(m.value)}"${m.value === v.model ? ' selected' : ''}>${esc(m.name)}</option>`).join('')}</select>${now?.efforts.length ? `<select name="effort" aria-label="${tr`추론 강도`}">${now.efforts.map(e => `<option value="${e}"${e === v.effort ? ' selected' : ''}>${tr`추론 ${DEPTH[e] ?? e}`}</option>`).join('')}</select>` : ''}`}</div></div>
      <div class="ai1"><span>${tr`권한`}</span>${own ? `<div class="cans">${CAN.filter(([k]) => k !== 'write' || c.kind === 'staff').map(([k, n]) => `<label class="chk"><input type="checkbox" name="can" value="${k}"${can1.includes(k) ? ' checked' : ''}><span class="tick">${ic('check')}</span>${n}</label>`).join('')}</div>${can1.includes('web') && !seat.web ? `<p class="sub">${tr`${esc(seat.name)}에는 인터넷 검색이 없습니다.`}</p>` : ''}` : `<p>${can}</p>`}</div>
      <div class="save1"><button class="btn pri"${dirty ? '' : ' disabled'}>${tr`저장`}</button>${self || own ? `<button type="button" class="btn end" data-drop="${c.id}">${tr`지우기`}</button>` : ''}</div></form>` },
    c.past.length && { k: 'past', html: `<section class="sec"><h3>${tr`이전 내용`}</h3><div class="rows">${c.past.toReversed().slice(0, 5).map(at => `<div class="item"><div class="line"><span class="t">${tr`${when(at)}까지`}</span><button type="button" class="btn" data-restore="${at}">${tr`되돌리기`}</button></div></div>`).join('')}</div></section>` },
  ].filter(Boolean));
}
const typed = f => { const d = new FormData(f), v = Object.fromEntries(d); if ($('.cans', f)) v.can = d.getAll('can'); return v; };
$('#cards').addEventListener('input', e => {
  const f = e.target.form, v = typed(f);
  S.draft[f.dataset.card] = v;
  $('.save1 .pri', f).disabled = false;
  // 모델마다 고를 수 있는 강도가 다르므로 그 칸만 다시 그린다.
  if (['engine', 'model', 'can'].includes(e.target.name)) { const s = S.seats.find(x => x.id === (v.engine ?? C.get(S.folk).engine)); if (!s.models.some(m => m.value === v.model)) v.model = s.models[0]?.value; fill(true); draw(); }
});
$('#cards').addEventListener('submit', e => { e.preventDefault(); const v = typed(e.target); if (!v.name.trim()) return toast(tr`이름을 입력하세요.`); send('card', { ...v, id: e.target.dataset.card, notes: v.notes.split('\n') }); });

// ---- 기록 추가
const decode = b => { const t = new TextDecoder().decode(b); return t.includes('\uFFFD') ? new TextDecoder('euc-kr').decode(b) : t; };
$('#record [type=file]').addEventListener('change', async e => {
  for (const f of [...e.target.files].slice(0, 20)) S.paste.push({ name: f.name, text: decode(await f.arrayBuffer()) });
  e.target.value = '';
  $('#record .list').innerHTML = S.paste.map(p => `<p>${esc(p.name)}<span class="sub">${tr`${p.text.length.toLocaleString(place)}자`}</span></p>`).join('');
});
$('#record form').addEventListener('submit', e => {
  e.preventDefault();
  const [name, text] = [$('#record input').value.trim(), $('#record textarea').value.trim()], list = [...S.paste, ...(text ? [{ name: name || text.split('\n')[0].slice(0, 40), text }] : [])];
  if (!list.length) return toast(tr`추가할 글이 없습니다.`);
  if (send('record', { list, agreed: C.get('mirror').engine })) $('#record').close();
});

// ---- 찾기와 새 방
let found = 0;
function finder(q, again) {
  const paths = q.length > 1 && S.found?.q === q ? S.found.list.slice(0, 8) : []; if (!again && !S.finding && q.length > 1) { clearTimeout(S.later); S.later = setTimeout(() => ws?.readyState === 1 && ws.send(JSON.stringify({ t: 'find', q, key: 'find' })), 140); }
  if (S.finding) { const l = (R().files ?? []).filter(f => (f.text || S.work === 'see') && f.file.toLowerCase().includes(q.toLowerCase())).slice(0, 80); found = 0; $('#find .list').innerHTML = l.map(f => `<button type="button" class="opt" data-file1="${esc(f.file)}"><span class="gl">${ic('file')}</span><span class="cut">${esc(f.file)}</span></button>`).join('') || `<p class="sub" style="padding:10px">${tr`결과 없음`}</p>`; $('#find .opt')?.classList.add('sel'); return; }
  const at = t => t.toLowerCase().includes(q.toLowerCase()), opt = (attr, head, t, r = '') => `<button type="button" class="opt" ${attr}>${head}<span class="cut">${esc(t)}</span><span class="r">${esc(r)}</span></button>`;
  const den = [...S.rooms.values()].filter(r => r.people.length && at(r.name)).map(r => opt(`data-go="${r.id}"`, face(r.people[0].id), r.name, r.away ? tr`보관됨` : ''));
  const men = q ? folk('sec', 'staff', 'critic', 'self', 'mirror').filter(c => at(c.name) || at(c.about)).map(c => opt(`data-folk="${c.id}"`, face(c.id), c.name, KIND[c.kind])) : [];
  const todo = [['make', 'plus', tr`새 방`], ...(S.view === 'home' ? [] : [['toggle', 'panel', S.work ? tr`작업 화면 닫기` : tr`작업 화면 열기`]])].filter(x => at(x[2])).map(([a, i, t]) => opt(`data-act="${a}"`, `<span class="gl">${ic(i)}</span>`, t))
    .concat(commands().filter(c => !c[3] && (at(c[0]) || at(c[1]))).map(c => opt(`data-c="${c[1]}"`, `<span class="gl">${ic('slash')}</span>`, c[0], `${NAME[one()]}, ${c[1]}`)));
  const said = [];
  if (q) for (const r of S.rooms.values()) for (const i of items(r).toReversed()) for (const t of [i.text, ...(i.parts ?? []).map(x => x.text)]) { const n = t?.toLowerCase().indexOf(q.toLowerCase()) ?? -1; if (n >= 0 && said.length < 12) said.push(opt(`data-go="${r.id}"`, i.who ? face(i.who) : `<span class="face d">${tr`나`}</span>`, `${n > 20 ? '…' : ''}${t.slice(Math.max(0, n - 20), n + 60).replace(/\s+/g, ' ')}`, r.name)); }
  const jobs = q ? S.base.todo.flatMap(g => g.items).filter(i => at(i.text)).slice(0, 6).map(i => opt('data-list="todo"', `<span class="gl">${ic('list')}</span>`, plain(i.text))) : [];
  const set1 = q ? S.base.decisions.filter(d => at(d.what) || at(d.quote)).slice(0, 6).map(d => opt('data-list="done"', `<span class="gl">${ic('check')}</span>`, plain(d.what), d.date)) : [];
  const paper1 = q && files(R()) ? R().files.filter(f => (f.text) && at(f.file)).slice(0, 8).map(f => opt(`data-file1="${esc(f.file)}"`, `<span class="gl">${ic('file')}</span>`, f.file)) : [];
  const disk = paths.map(f => opt(`data-path1="${esc(f.p)}" title="${esc(f.p)}"`, `<span class="gl">${ic(f.folder ? 'folder' : 'file')}</span>`, f.name, f.dir)).concat(S.found?.q === q && S.found.total > 8 ? opt('data-all1', `<span class="gl">${ic('search')}</span>`, tr`${S.found.total.toLocaleString(place)}개 모두 보기`) : []);
  const days = q ? [...cal.todos(), ...cal.today()].filter((e, i, l) => at(e.title) && l.findIndex(x => x.id === e.id) === i).slice(0, 6).map(e => opt(`data-cal="open" data-v="${esc(e.id)}"`, `<span class="gl">${ic('cal')}</span>`, e.title, cal.calOf(e.cal)?.name ?? '')) : [];
  const part = (name, l) => (l.length ? `<h4>${name}</h4>${l.join('')}` : '');
  const was1 = again ? found : 0; found = 0;
  $('#find .list').innerHTML = part(tr`방`, den) + part(tr`사람`, men) + part(tr`할 일`, jobs) + part(tr`캘린더`, days) + part(tr`결정`, set1) + part(tr`방의 파일`, paper1) + part(tr`이 컴퓨터의 파일`, disk) + part(tr`대화`, said) + part(tr`명령`, todo) || `<p class="sub" style="padding:10px">${tr`결과 없음`}</p>`;
  { const l = $$('#find .opt'); found = Math.min(was1, Math.max(0, l.length - 1)); l[found]?.classList.add('sel'); }
}
$('#find input').addEventListener('input', e => finder(e.target.value.trim()));
$('#find').addEventListener('keydown', e => {
  const l = $$('#find .opt'), step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (e.isComposing || !l.length) return;
  if (step) { e.preventDefault(); l[found].classList.remove('sel'); found = (found + step + l.length) % l.length; l[found].classList.add('sel'); l[found].scrollIntoView({ block: 'nearest' }); }
  if (e.key === 'Enter') { e.preventDefault(); l[found].click(); }
});
$('#find').addEventListener('close', () => { S.finding = ''; });
cal.wire({ send: (t, m) => ws?.readyState === 1 && ws.send(JSON.stringify({ t, ...m })), toast, draw, extra: (a, b) => S.notes.filter(n => n.at >= a && n.at < b && !n.done).map(n => ({ id: n.id, note1: true, kind: 'todo', title: n.text, at: n.at, end: n.at, all: false, day: cal.ymd(n.at), last: cal.ymd(n.at), done: false, color: '#1b1c20' })) });
set.wire({ send: (t, m) => ws?.readyState === 1 && ws.send(JSON.stringify({ t, ...m })), toast, draw, folder: () => { S.linking = 'cal'; $('#pick').showModal(); send('browse', { dir: '' }); }, wear: () => S.wear.all }); cal.hands($('#cal')); set.hands($('#set')); new ResizeObserver(() => S.at === 'cal' && draw()).observe($('#cal'));
for (const id of ['#find', '#make', '#record', '#write']) $(id).addEventListener('click', e => { if (e.target === e.currentTarget || e.target.closest('.opt')) e.currentTarget.close(); });
onRoom(p => { act.make(); S.where = p; named(p); wherePick(); });
$('#make form').addEventListener('submit', e => { e.preventDefault(); const cast = $$('#make [data-cast][aria-pressed=true]').map(b => b.dataset.cast); if (!cast.length) return toast(tr`한 명 이상 선택하세요.`); if (send('make', { name: $('#make input').value, team: cast, folder: S.where ?? '' })) $('#make').close(); });

// ---- 새 방의 폴더: 새로 만들거나, 프로젝트에서 고르거나, 이 PC에서 찾는다
const base1 = d => d.split(/[\\/]/).filter(Boolean).pop() ?? d;
function named(d) { const i = $('#make input'); if (!i.value.trim() || i.value === i.auto) i.value = i.auto = base1(d).slice(0, 40); }
function wherePick() {
  const l = S.pick?.projects ?? [], own1 = S.where && !l.some(p => p.dir === S.where) ? [{ dir: S.where, name: base1(S.where) }] : [];
  $('#where').innerHTML = `<h4>${tr`폴더`}</h4><div>${[{ dir: '', name: tr`새 폴더` }, ...own1, ...l].map(p => `<button type="button" class="chip2" data-place="${esc(p.dir)}" aria-pressed="${(S.where ?? '') === p.dir}" title="${esc(p.dir)}">${ic(p.dir ? 'folder' : 'plus')}${esc(p.name)}</button>`).join('')}<button type="button" class="chip2" data-place="?">${tr`찾아보기`}</button></div>`;
}
function picker() {
  const p = S.pick;
  if (!$('#pick').open) return;
  $('#pick .path').innerHTML = `${p.up === null ? '' : `<button type="button" class="icon" data-dir="${esc(p.up)}" aria-label="${tr`위로`}" title="${tr`위로`}">${ic('left')}</button>`}<b>${esc(p.dir || tr`이 컴퓨터`)}</b>`;
  $('#pick .list').innerHTML = p.list.map(x => `<button type="button" class="opt" data-dir="${esc(x.dir)}"><span class="gl">${ic('folder')}</span><span class="cut">${esc(x.name)}</span></button>`).join('') || `<p class="sub" style="padding:10px">${p.error ?? tr`안에 폴더 없음`}</p>`;
  $('#pick .foot .sub').textContent = p.dir && !p.ok ? tr`이 폴더는 고를 수 없음` : '';
  $('#pick .pri').disabled = !p.ok;
}

// ---- 말마다의 메뉴
const said = i => (i.kind === 'say' ? i.text : (i.parts ?? []).filter(x => x.t === 'text').map(x => x.text.trim()).join('\n\n'));
function menu() {
  const box = $('#menu'), m = S.menu, r = R(), i = m && r.items.get(m.id);
  box.hidden = !i;
  if (!i) return;
  const mine1 = i.kind === 'say', last = items(r).findLast(x => x.kind === 'say'), idle = !working(r).length, list = [
    mine1 && idle && i.log !== undefined && !i.round && ['redo', 'pen', tr`고쳐서 다시 묻기`],
    !mine1 && idle && i.re === last?.id && last.log !== undefined && ['again', 'redo', tr`다시 답하기`],
    ['todo', 'list', tr`할 일에 추가`], S.base.folder && ['decide', 'check', tr`결정에 추가`],
    !mine1 && files(r) && !r.lost && ['paper', 'file', tr`문서로 저장`],
  ].filter(Boolean);
  if (!list.length) { box.hidden = true; return; }
  S.menuFor = i;
  const html = list.map(([k, g, n]) => `<button type="button" class="opt" role="menuitem" data-do="${k}"><span class="gl">${ic(g)}</span>${n}</button>`).join('');
  if (box.made !== html) box.innerHTML = box.made = html;
  if (!m.at.isConnected) m.at = $(`[data-more="${m.id}"]`) ?? m.at;
  const a = m.at.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight;
  box.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, a.right - w))}px`;
  box.style.top = `${Math.max(8, Math.min(innerHeight - h - 8, a.bottom + h + 8 > innerHeight ? a.top - h - 4 : a.bottom + 4))}px`;
}
scroll.addEventListener('scroll', () => { if (S.menu) { S.menu = null; menu(); } }, { passive: true });
const first1 = t => plain(t.trim().split('\n')[0]).split(/(?<=[.?!])\s/)[0].slice(0, 200);
function doing1(k, i) {
  S.menu = null;
  if (!i) return;
  if (k === 'redo') writer('redo', { id: i.id, text: i.text });
  else if (k === 'again') send('redo', { id: i.re });
  else if (k === 'paper') send('paper', { id: i.id });
  else if (k === 'todo') writer('todo', { text: first1(said(i)) });
  else if (k === 'decide') writer('decide', i.kind === 'say' ? { what: first1(i.text), quote: plain(i.text).slice(0, 400) } : { what: first1(said(i)), by: NAME[i.who] });
}

// ---- 적는 창: 할 일, 결정, 고쳐 묻기
function writer(kind, v = {}) {
  const d = $('#write'), f = $('form', d), area = (k, name, val = '', more = '') => `<label><span>${name}</span><textarea name="${k}" rows="2" ${more}>${esc(val)}</textarea></label>`;
  const groups = [...new Set(S.base.todo.flatMap(g => [g.big, g.sub]).filter(Boolean))];
  const spots = cal.spots('todo'), saved = v.to ?? localStorage.todoTo, to = saved === 'doc' && S.base.folder ? 'doc' : spots.some(c => c.id === saved) ? saved : S.base.folder ? 'doc' : cal.view()?.to.todo ?? 'me';
  const where = v.id ? '' : `<div class="two"><label><span>${tr`저장할 곳`}</span><select name="to">${S.base.folder ? `<option value="doc"${to === 'doc' ? ' selected' : ''}>${esc(docName())}</option>` : ''}${spots.map(c => `<option value="${c.id}"${to === c.id ? ' selected' : ''}>${esc([c.name, cal.placeOf(c)].filter((x, i, l) => x && l.indexOf(x) === i).join(', '))}</option>`).join('')}</select></label><label class="dayed"><span>${tr`날짜`}</span><input type="date" name="day"></label>${groups.length ? `<label class="grouped"><span>${tr`묶음`}</span><select name="group">${groups.map(g => `<option>${esc(g)}</option>`).join('')}</select></label>` : ''}</div>`;
  const [title, body1, ok1] = {
    todo: [v.id ? tr`할 일 수정` : tr`할 일`, area('text', tr`내용`, v.text, 'maxlength="1000" required') + where, v.id ? tr`저장` : tr`추가`],
    decide: [tr`결정`, area('what', tr`결정 내용`, v.what, 'maxlength="2000" required') + area('quote', tr`내가 한 말`, v.quote, 'maxlength="2000"') + `<div class="two"><label><span>${tr`제안`}</span><input name="by" maxlength="40" value="${esc(v.by ?? (set.state.likes?.me || tr`나`))}"></label><label><span>${tr`비고`}</span><input name="note" maxlength="2000" value="${esc(v.note ?? '')}"></label></div>`, tr`추가`],
    redo: [tr`고쳐서 다시 묻기`, `${area('text', '', v.text, 'maxlength="20000" required')}<p class="sub">${tr`이 말 뒤의 대화는 지워집니다. 저장한 파일은 그대로입니다.`}</p>`, tr`다시 묻기`],
  }[kind];
  d.setAttribute('aria-label', title);
  f.innerHTML = `<h3>${title}</h3>${body1}<div class="foot"><span class="sub"></span><button type="button" class="btn" data-act="unwrite">${tr`취소`}</button><button class="btn pri">${ok1}</button></div>`;
  const spot = () => { const doc = !f.to || f.to.value === 'doc'; if ($('.dayed', f)) $('.dayed', f).hidden = doc; if ($('.grouped', f)) $('.grouped', f).hidden = !doc; }; spot(); if (f.to) f.to.onchange = spot;
  f.onsubmit = e => {
    e.preventDefault();
    const { to: at1, day: day2, ...m } = Object.fromEntries(new FormData(f)); if (at1) localStorage.todoTo = at1;
    if (kind === 'todo' && at1 && at1 !== 'doc') send('cal', { op: 'add', it: { kind: 'todo', title: m.text, cal: at1, ...(day2 && { start: day2 }) } }); else if (kind === 'todo') send('todo', { op: v.id ? 'change' : 'add', id: v.id, ...m }); else if (kind === 'decide') send('decide', m); else { stick = true; send('redo', { id: v.id, text: m.text }); }
    d.close();
  };
  d.showModal();
  const t = $('textarea', f); t.focus(); t.setSelectionRange(t.value.length, t.value.length);
}
act.unwrite = () => $('#write').close();

// ---- AI 연결
act.hook = () => { home1(); S.at = 'set'; set.go('ai'); };
$('#write').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) $('#write form').requestSubmit(); });

// 이 방의 대화를 글 파일로 내려받는다.
function download() {
  const r = R(), text = `# ${r.name}\n\n${items(r).filter(i => said(i)).map(i => `**${i.kind === 'say' ? tr`나${i.to.length ? ` → ${i.to.map(x => NAME[x]).join(', ')}` : ''}` : NAME[i.who]}** ${new Date(i.at).toLocaleString(place)}\n\n${said(i)}`).join('\n\n---\n\n')}\n`;
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'text/markdown' })), download: `${r.name.replace(/[\\/:*?"<>|]/g, '')}.md` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ---- 할 일과 결정. 할 일은 저장된 곳마다 나누고, 문서의 것은 문서에 있는 순서와 묶음 그대로 보인다.
function places() {
  const l = [], mine = cal.todos();
  if (S.base.folder) l.push({ id: 'doc', icon: 'file', name: docName(), path: S.base.folder, n: S.base.todo.reduce((n, g) => n + g.items.filter(i => !i.done).length, 0) });
  const notes = S.notes.filter(n => !n.done); if (notes.length) l.push({ id: 'desk', icon: 'bell', name: tr`비서에게 맡긴 일`, n: notes.length, notes });
  for (const c of cal.cals()) { const items = mine.filter(e => e.cal === c.id); if (items.length) l.push({ id: c.id, icon: 'cal', color: c.color, name: c.name, sub: cal.placeOf(c) === c.name ? '' : cal.placeOf(c), n: items.filter(e => !e.done).length, items }); }
  return l;
}
function todos1(hit, bar, none) {
  const P = places(), B = S.base; if (S.from && !P.some(p => p.id === S.from)) S.from = '';
  const pick1 = P.length > 1 && { k: 'from', html: `<div class="picks" role="group" aria-label="${tr`저장된 곳`}">${[{ id: '', name: tr`전체`, n: P.reduce((n, p) => n + p.n, 0) }, ...P].map(p => `<button type="button" class="chip2" data-from="${p.id}" aria-pressed="${S.from === p.id}">${p.icon ? `<span class="gl"${p.color ? ` style="color:${p.color}"` : ''}>${ic(p.icon)}</span>` : ''}${esc(p.name)} <span class="num">${p.n}</span></button>`).join('')}</div>` };
  const rows = p => {
    if (p.id === 'desk') return [{ k: 'g', html: '<div class="rows"></div>', kids: { '': p.notes.filter(n => hit(n.text)).sort((a, b) => (a.at ?? 9e15) - (b.at ?? 9e15)).map(n => ({ k: n.id, html: `<div class="item"><div class="line"><button type="button" class="tick1" data-note="${n.id}" aria-label="${tr`완료`}" title="${tr`완료`}">${ic('check')}</button><span class="t">${esc(n.text)}</span><span class="sub">${n.at ? when(n.at) : ''}</span></div></div>` })) } }];
    if (p.id !== 'doc') return [{ k: 'g', html: '<div class="rows"></div>', kids: { '': p.items.filter(e => hit(e.title)).map(e => ({ k: e.id, html: `<div class="item${e.done ? ' past1' : ''}"><div class="line"><button type="button" class="tick1${e.done ? ' on' : ''}" data-cal="done" data-v="${esc(e.id)}" data-on="${e.done ? '' : 1}" aria-label="${e.done ? tr`완료 취소` : tr`완료`}" title="${e.done ? tr`완료 취소` : tr`완료`}">${ic('check')}</button><button type="button" class="t" data-cal="open" data-v="${esc(e.id)}">${esc(e.title)}</button><span class="sub">${e.loose ? '' : e.all ? new Date(e.at).toLocaleDateString(place, { month: 'long', day: 'numeric' }) : when(e.at)}</span></div></div>` })) } }];
    const big = [...new Set(B.todo.map(g => g.big))];
    return big.map(b => ({ b, g: B.todo.filter(g => g.big === b).map(g => ({ ...g, items: g.items.filter(i => hit(i.text, g.sub, b)) })).filter(g => g.items.length) })).filter(x => x.g.length).map(({ b, g }) => ({ k: `b${b}`, html: `<div class="part1"><h4>${esc(b)}</h4><div class="groups"></div></div>`, kids: { '.groups': g.map(g => ({ k: `s${g.sub}`, html: `<div>${g.sub ? `<h5>${words1(g.sub)}</h5>` : ''}<div class="rows"></div></div>`, kids: { '.rows': g.items.map(i => ({ k: i.id, html: `<div class="item${i.done ? ' past1' : ''}"><div class="line"><button type="button" class="tick1" data-done="${i.id}" aria-label="${tr`완료`}" title="${tr`완료`}">${ic('check')}</button><span class="t">${words1(i.text)}</span><button type="button" class="icon copy" data-fix1="${i.id}" data-text="${esc(i.text)}" aria-label="${tr`고치기`}" title="${tr`고치기`}">${ic('pen')}</button></div></div>` })) } })) } }));
  };
  const l = P.filter(p => !S.from || p.id === S.from).map(p => ({ p, r: rows(p) })).filter(x => x.p.id === 'doc' ? x.r.length : x.r[0].kids[''].length);
  sync($('#lists'), [bar, pick1, ...none(l.map(({ p, r }) => ({ k: `p${p.id}`, html: `<section class="sec from1"><h3><span class="gl"${p.color ? ` style="color:${p.color}"` : ''}>${ic(p.icon)}</span><span${p.path ? ` title="${esc(p.path)}"` : ''}>${esc(p.name)}</span>${p.sub ? `<span class="sub">${esc(p.sub)}</span>` : ''}${p.id === 'desk' || cal.calOf(p.id)?.ro ? '' : `<button type="button" class="icon" data-write="todo" data-to1="${p.id}" aria-label="${tr`여기에 추가`}" title="${tr`여기에 추가`}">${ic('plus')}</button>`}</h3><div class="in1"></div></section>`, kids: { '.in1': r } }))), !B.folder && { k: 'doc', html: `<p class="sub">${tr`todo.md와 decisions.md가 있는 폴더를 연결하면 함께 보입니다.`} <button type="button" class="txt" data-act="link">${tr`폴더 연결`}</button></p>` }].filter(Boolean));
}
function lists() {
  const todo = S.list === 'todo', B = S.base, q = S.q.toLowerCase(), hit = (...t) => !q || t.some(x => x.toLowerCase().includes(q));
  sync($('#head'), [{ k: 'list', html: `<div><h1>${tr`할 일과 결정`}</h1><div class="end">${B.folder ? `<button type="button" class="tree" data-act="link" title="${esc(B.folder)}">${ic('folder')}<span>${tr`문서 폴더`}</span></button>` : ''}<div class="seg" role="group" aria-label="${tr`보기`}"><button type="button" data-list="todo" aria-pressed="${todo}">${tr`할 일`}</button><button type="button" data-list="done" aria-pressed="${!todo}">${tr`결정`}</button></div></div></div>` }]);
  if (!B.folder && !todo) return sync($('#lists'), [{ k: 'none', html: `<div class="empty1"><p>${tr`decisions.md가 있는 폴더를 연결합니다.`}<br>${tr`파일이 없으면 처음 적을 때 만듭니다.`}</p><button type="button" class="btn pri" data-act="link">${tr`폴더 연결`}</button></div>` }]);
  const bar = { k: 'bar', html: `<div class="bar3"><label>${ic('search')}<input data-q placeholder="${tr`찾기`}" autocomplete="off"></label><button type="button" class="btn pri" data-write="${todo ? 'todo' : 'decide'}">${ic('plus')}${tr`추가`}</button></div>` };
  const none = l => (l.length ? l : [{ k: 'no', html: `<p class="sub">${q ? tr`결과 없음` : tr`없음`}</p>` }]);
  if (todo) return todos1(hit, bar, none);
  const l = B.decisions.filter(d => hit(d.what, d.quote, d.note, d.by)), days = [...new Set(l.map(d => d.date))];
  let left1 = q ? 80 : S.long ? 1e4 : 60;
  sync($('#lists'), [bar, ...none(days.map(d => { const x = l.filter(y => y.date === d).slice(0, Math.max(0, left1)); left1 -= x.length; return x.length && { k: d, html: `<section class="sec"><h3>${esc(d)}</h3><div class="rows"></div></section>`, kids: { '.rows': x.map((y, n) => ({ k: `${n}${y.what}`, html: `<div class="item dec"><p>${words1(y.what)}</p>${y.quote ? `<blockquote>${esc(y.quote)}</blockquote>` : ''}<p class="sub">${[y.by && tr`제안: ${esc(y.by)}`, y.note && words1(y.note)].filter(Boolean).join('. ')}</p></div>` })) } }; }).filter(Boolean)), !q && !S.long && l.length > 60 && { k: 'long', html: `<button type="button" class="btn" data-act="long" style="align-self:center">${tr`나머지 ${l.length - 60}개`}</button>` }].filter(Boolean));
}
act.long = () => { S.long = true; };
$('#lists').addEventListener('input', e => { if ('q' in e.target.dataset) { S.q = e.target.value.trim(); draw(); } });


// ---- 작업 화면
function openWork(tab) { S.work = tab; delete localStorage.shut; if (tab !== 'see') unpin(); if (tab === 'code' && !S.code.file) load((R().files.find(f => f.file === 'style.css') ?? (R().wide ? R().files.find(f => /^(README|AGENTS)\.md$/i.test(f.file)) : null) ?? R().files.find(f => f.text))?.file); draw(); }
function work() {
  const r = R(), can = r.kind === 'mirror' ? ['records'] : files(r) ? ['see', 'code', 'saves'] : [], tab = can.includes(S.work) ? S.work : null;
  $('#work').hidden = !tab;
  if (!tab) return;
  for (const b of $('#tabs').children) { b.hidden = !can.includes(b.dataset.open); b.setAttribute('aria-selected', b.dataset.open === tab); }
  for (const p of $$('[data-pane]')) p.hidden = p.dataset.pane !== tab;
  const a = asks(r).find(x => x.t === 'ask'), next = a && S.next, l = [...pages(r), ...docs(r)];
  if (a?.made && /\.(html?|md)$/i.test(a.file) && !l.includes(a.file)) l.push(a.file);
  const page = l.includes(S.page[r.id]) ? S.page[r.id] : pageOf(r) ?? l.find(f => /^README\.md$/i.test(f)) ?? l[0];
  sync($('#bar'), a ? [{ k: a.id, html: `<div><b>${askTitle(a)}</b><button type="button" class="btn" data-say data-who="${a.who}">${tr`수정 요청`}</button><button type="button" class="btn pri" data-yes="${a.id}" data-room="${r.id}">${tr`승인`}</button></div>` }] : []);
  if (tab === 'records') return records();
  if (tab === 'see') {
    const doc = /\.md$/i.test(page ?? '');
    $('#doc').hidden = !doc;
    $('#site').hidden = doc;
    $('#site').classList.toggle('phone', S.phone);
    fit();
    if (doc) showDoc(see(r, page, next && a.id));
    else if (!working(r).some(i => i.parts.some(x => x.state === 'saving'))) showPage(page && see(r, page, next && a.id));
    sync($('#below'), [{ k: 'b', html: `<div>${page && !doc ? `<button type="button" class="tog" data-act="point" aria-pressed="${S.point}" aria-label="${tr`요소 선택`}" title="${tr`페이지에서 수정할 부분 선택`}">${ic('point')}<span>${tr`요소 선택`}</span></button>` : ''}${l.length > 40 ? `<button type="button" class="btn pickfile" data-act="files" title="${esc(page)}"><span>${esc(page.split('/').pop())}</span>${ic('down')}</button>` : l.length > 1 ? `<select data-page aria-label="${tr`볼 페이지`}">${l.map(f => `<option${f === page ? ' selected' : ''}>${esc(f)}</option>`).join('')}</select>` : page ? `<span class="sub page">${esc(page)}</span>` : ''}<span class="gap"></span>${a && !a.made ? `<div class="seg"><button type="button" data-ver="now" aria-pressed="${!next}">${tr`변경 전`}</button><button type="button" data-ver="next" aria-pressed="${!!next}">${tr`변경 후`}</button></div>` : ''}${doc ? '' : `<div class="seg"><button type="button" data-phone="" aria-pressed="${!S.phone}" aria-label="${tr`컴퓨터`}" title="${tr`컴퓨터`}">${ic('desk')}</button><button type="button" data-phone="1" aria-pressed="${S.phone}" aria-label="${tr`휴대폰`}" title="${tr`휴대폰`}">${ic('phone')}</button></div>`}</div>` }]);
  } else if (tab === 'code') {
    $('#edit').hidden = !S.code.file;
    sync($('#codebar'), [{ k: 'c', html: S.code.file ? `<div>${r.files.length > 40 ? `<button type="button" class="btn pickfile" data-act="files" title="${esc(S.code.file)}"><span>${esc(S.code.file.split('/').pop())}</span>${ic('down')}</button>` : `<select data-file aria-label="${tr`고칠 파일`}">${r.files.filter(f => f.text).map(f => `<option${f.file === S.code.file ? ' selected' : ''}>${esc(f.file)}</option>`).join('')}</select>`}<span class="sub gap">${S.code.stale ? tr`파일이 먼저 변경됨` : S.code.dirty ? tr`저장 안 됨` : ''}</span>${S.code.stale ? `<button type="button" class="btn" data-act="reload">${tr`다시 불러오기`}</button>` : ''}<button type="button" class="btn pri" data-act="save"${S.code.dirty ? '' : ' disabled'}>${tr`저장`}</button></div>` : `<div>${r.files.some(f => f.text) ? `<button type="button" class="btn" data-act="files">${tr`파일 고르기`}</button>` : `<span class="sub">${tr`파일 없음`}</span>`}</div>` }]);
  } else {
    const c = r.changes.toReversed();
    sync($('#saves'), c.length ? c.map((x, n) => ({ k: x.id, html: `<article class="save"><div>${x.who === 'me' ? `<span class="face d">${tr`나`}</span>` : face(x.who)}<div><b>${esc(x.file)}</b> ${x.why ? tr`되돌림` : x.made ? tr`생성` : tr`수정`}<p class="sub">${x.who === 'me' ? tr`직접` : NAME[x.who]}, ${when(x.at)}</p></div><button type="button" class="btn" data-revert="${x.id}"${n ? ` title="${tr`이후 변경 ${n}개도 함께 되돌림`}"` : ''}>${n ? tr`${n + 1}개 되돌리기` : tr`되돌리기`}</button></div>${diffRows(x.diff)}</article>` })) : [{ k: 'no', html: `<p class="sub" style="padding-top:14px">${tr`변경 없음`}</p>` }]);
  }
}

let shownDoc;
async function showDoc(src) {
  if (shownDoc === src) return;
  shownDoc = src;
  try { const a = await fetch(src), t = await a.text(); if (shownDoc === src) $('#doc').innerHTML = a.ok ? words(t) : `<p class="sub">${tr`문서 없음`}</p>`; } catch { shownDoc = null; }
}
// 사용자가 고른 기록. 허용하지 않은 것은 AI에게 보이지 않는다.
function records() {
  const seat = S.seats.find(s => s.id === C.get('mirror').engine);
  sync($('#records'), S.records.length ? S.records.map(x => ({ k: x.id, html: `<div class="item"><div class="line"><span class="gl">${ic('file')}</span><span class="t">${esc(x.name)}<p class="sub">${tr`${x.size.toLocaleString(place)}자${x.agreed.includes(seat.id) ? '' : tr`, ${esc(seat.name)}에 보내지 않음`}`}</p></span>${x.agreed.includes(seat.id) ? '' : `<button type="button" class="btn" data-agree="${x.id}">${tr`보내기 허용`}</button>`}<button type="button" class="icon" data-unrecord="${x.id}" aria-label="${tr`기록 지우기`}" title="${tr`기록 지우기`}">${ic('x')}</button></div></div>` })) : [{ k: 'no', html: `<p class="sub" style="padding-top:14px">${tr`기록 없음`}</p>` }]);
}

// 작업 화면의 폭은 끌거나 화살표로 바꾸고, 다음에 열어도 그대로 둔다.
const grip = $('#grip'), wide = w => { const max = innerWidth - $('.side').offsetWidth - 380, v = w ? Math.round(Math.max(360, Math.min(max, w))) : 0; if (v) { body.style.setProperty('--w', `${v}px`); localStorage.wide = v; } else { body.style.removeProperty('--w'); delete localStorage.wide; } };
if (localStorage.wide) wide(+localStorage.wide);
grip.addEventListener('pointerdown', e => { grip.setPointerCapture(e.pointerId); body.classList.add('drag'); });
grip.addEventListener('pointermove', e => { if (grip.hasPointerCapture(e.pointerId)) wide(innerWidth - e.clientX); });
for (const t of ['pointerup', 'pointercancel']) grip.addEventListener(t, () => body.classList.remove('drag'));
grip.addEventListener('dblclick', () => wide(0));
grip.addEventListener('keydown', e => { const s = { ArrowLeft: 24, ArrowRight: -24 }[e.key]; if (s) { e.preventDefault(); wide($('#work').offsetWidth + s); } });
addEventListener('resize', () => { if (localStorage.wide) wide(+localStorage.wide); });

// 결과 화면은 새 모습이 준비된 뒤에 바꿔 끼워 깜빡이지 않는다.
// '컴퓨터'는 칸이 좁아도 컴퓨터 폭 그대로 그려 줄여 보인다.
let top = 0, zoom = 1;
function fit() { const w = $('#site').clientWidth; zoom = S.phone || !w ? 1 : Math.min(1, w / 1000); $('#site').style.setProperty('--z', zoom); }
new ResizeObserver(fit).observe($('#site'));
const frame = () => $('#site iframe:not(.wait)'), tell = m => { for (const f of $$('#site iframe')) f.contentWindow?.postMessage({ room: m }, '*'); };
function showPage(src) {
  const site = $('#site');
  if (!src) { if (!$('.none', site)) site.innerHTML = `<p class="none">${tr`페이지 없음`}</p>`; return; }
  $('.none', site)?.remove();
  if ((($('.wait', site) ?? frame())?.getAttribute('src')) === src) return;
  $('.wait', site)?.remove();
  const f = Object.assign(document.createElement('iframe'), { className: 'wait', title: tr`결과 화면` });
  f.setAttribute('sandbox', 'allow-scripts');
  f.setAttribute('src', src);
  f.onload = () => setTimeout(() => f.isConnected && turn(f), 1500); // 페이지가 준비됐다는 말을 보내지 못해도 보인다
  site.prepend(f);
}
const turn = f => { if (!f.classList.contains('wait')) return; for (const x of $$('#site iframe')) if (x !== f) x.remove(); f.classList.remove('wait'); };
addEventListener('message', e => {
  const f = $$('#site iframe').find(x => x.contentWindow === e.source), m = f && e.data?.room;
  if (!m) return;
  if (m.ready) {
    e.source.postMessage({ room: { scroll: top, point: S.point } }, '*');
    setTimeout(() => turn(f), 90);
  }
  if (m.find) act.find();
  if (typeof m.scroll === 'number' && !f.classList.contains('wait')) { const p = $('.pin'); if (p) p.style.top = `${parseFloat(p.style.top) + (top - m.scroll) * zoom}px`; top = m.scroll; }
  if (m.picked && S.point) pin(m.picked);
});
function pin(p) {
  $('.pin')?.remove();
  const s = (v, n) => String(v ?? '').slice(0, n), x = Math.min($('#site').clientWidth - 8, Math.max(8, p.x * zoom || 0)), y = Math.min($('#site').clientHeight - 24, Math.max(34, p.y * zoom || 0));
  const id = to() === 'all' || !who(to()).writes ? R().people.find(p => p.writes)?.id ?? one() : to(), el = document.createElement('div');
  el.className = `pin${x > $('#site').clientWidth / 2 ? ' l' : ''}`;
  el.style.cssText = `left:${x}px;top:${y}px`;
  el.innerHTML = `<u></u><form class="ask">${face(id)}<input aria-label="${tr`${NAME[id]}에게 수정 요청`}" placeholder="${tr`수정할 내용`}" autocomplete="off"><button class="send" aria-label="${tr`보내기`}">${ic('up')}</button></form>`;
  $('#site').append(el);
  $('input', el).focus();
  $('form', el).addEventListener('submit', ev => {
    ev.preventDefault();
    const t = $('input', el).value.trim();
    if (!t || !send('say', { to: [id], text: t, pin: { file: (frame()?.getAttribute('src') ?? '').replace(/^\/see\/[^/]+\/(~[^/]+\/)?/, '').replace(/\?.*/, '').split('/').map(decodeURIComponent).join('/'), path: s(p.path, 300), text: s(p.text, 200), label: s(p.label, 80) } })) return;
    S.to[S.view] = id;
    stick = true;
    unpin();
    if (innerWidth <= 860) toast(tr`${NAME[id]}에게 전했습니다.`);
  });
}
function unpin() { if ($('.pin')) { $('.pin').remove(); tell({ free: true }); } }

function load(file) { if (!file) return; S.code = { file }; send('open', { file }); }
function save() { if (S.code.dirty) send('save', { file: S.code.file, text: source.value, base: S.code.base }); }
source.addEventListener('input', () => { ink(); if (!S.code.dirty) { S.code.dirty = true; draw(); } });
// 줄 번호와 색은 글자를 치는 칸 뒤에 그려 두고, 함께 움직인다.
function ink() {
  const t = source.value, lines = t.split('\n').length, drawn = tint(t, S.code.file ?? '');
  if (ink.lines !== lines) $('#nums').textContent = Array.from({ length: ink.lines = lines }, (_, i) => i + 1).join('\n');
  source.classList.toggle('plain', drawn === null);
  $('#tint').innerHTML = drawn === null ? '' : `${drawn}\n`;
  follow();
}
function follow() { $('#nums').style.transform = `translateY(${-source.scrollTop}px)`; $('#tint').style.transform = `translate(${-source.scrollLeft}px,${-source.scrollTop}px)`; }
source.addEventListener('scroll', follow, { passive: true });
source.addEventListener('keydown', e => { if (e.key === 'Tab' && !e.shiftKey && !e.isComposing) { e.preventDefault(); document.execCommand('insertText', false, '  '); } });
document.addEventListener('change', e => {
  const d = e.target.dataset;
  if ('name' in d) { const v = e.target.value.trim(); if (v) send('name', { name: v }); else e.target.value = R().name; }
  if ('page' in d) { S.page[S.view] = e.target.value; top = 0; unpin(); draw(); }
  if ('file' in d) { if (S.code.dirty) { e.target.value = S.code.file; return toast(tr`${josa(S.code.file, '을/를')} 먼저 저장해 주세요.`); } load(e.target.value); }
});

document.addEventListener('toggle', e => {
  if (e.target.matches('.menu')) { if (e.target.open) e.target.lastElementChild.scrollIntoView({ block: 'nearest' }); return; }
  if (stick) scroll.scrollTop = scroll.scrollHeight;
}, true);
// 이름만으로 모를 단추는 잠깐 올려 두면 설명이 뜬다. 보는 동안에는 브라우저의 설명을 거둔다.
let tipOn, tipLater;
const untip = () => { clearTimeout(tipLater); $('#tip').hidden = true; if (tipOn && !tipOn.title && tipOn.isConnected) tipOn.title = tipOn.tip; tipOn = null; };
document.addEventListener('pointerover', e => {
  const b = e.target.closest?.('[title]:not(iframe)');
  if (b === tipOn || (tipOn && tipOn.contains(e.target))) return;
  untip();
  if (!b || e.pointerType === 'touch') return;
  Object.assign(tipOn = b, { tip: b.title }).title = '';
  tipLater = setTimeout(() => {
    if (!b.isConnected) return;
    const t = $('#tip'), at = b.getBoundingClientRect();
    t.textContent = b.tip;
    t.hidden = false;
    const w = t.offsetWidth, h = t.offsetHeight, up = at.bottom + h + 14 > innerHeight || b.closest('.write');
    t.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, at.left + at.width / 2 - w / 2))}px`;
    t.style.top = `${up ? at.top - h - 7 : at.bottom + 7}px`;
  }, 450);
});
document.addEventListener('pointerleave', untip); document.addEventListener('pointerdown', untip, true); addEventListener('blur', untip);
setInterval(draw, 20_000);
connect();
