// 이 PC 안에서만 열리는 서버. 화면을 내보내고, 화면의 조작을 방으로 옮긴다.
import { tr, place, word, sheet, book } from './public/lang.js';
import http from 'node:http';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { WebSocketServer } from 'ws';
import { Files, hash, put, shut, typeOf } from './core/files.js';
import { Base } from './core/base.js';
import { check, browse, guides, git } from './core/places.js';
import { paper } from './core/papers.js';
import { Room } from './core/room.js';
import { Desk } from './core/desk.js';
import { Pen } from './core/pen.js';
import * as people from './core/people.js';
import { Self } from './core/self.js';
import { engines, ready } from './engines/index.js';
import * as chatgpt from './engines/chatgpt.js';
import * as openrouter from './engines/openrouter.js';
import { app as here, data, like, likes, prefer } from './core/setup.js';
import { Watch, sessions, canMeter } from './watch/index.js';
import { helpers } from './care/help.js';
import { Care, canCare, reveal, open, settings, boot, pick, exe, launch } from './care/index.js';
import { Keeper } from './care/keeper.js';
import { finder } from './care/find.js';
import { Power } from './care/power.js';
import * as net from './care/net.js';
import { Cal } from './cal/index.js';
import { calTools } from './cal/tool.js';
import { shelves } from './cal/folder.js';
import { Shell } from './shell/index.js';
import { Update } from './shell/update.js';
import { pulse } from './watch/pulse.js';

const port = Number(process.env.TAVEUNI_PORT) || 4317;
const made = process.env.TAVEUNI_DATA ? path.join(data, 'folders') : path.join(here, 'rooms');
const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
const { byId } = people;

const clients = new Set();
const MOVES = new Set(['item', 'person', 'desk', 'open', 'files', 'base', 'keep']); // 이 소식이 있으면 화면의 글을 다시 쓸지 살핀다.
const send = m => { const s = JSON.stringify(m); for (const c of clients) if (c.readyState === 1) c.send(s); if (MOVES.has(m.t)) penLater(); };

// ---- 방. 방마다 대화와 폴더를 따로 둔다. 비서의 방과 비공개 방에는 폴더가 없다.
// kind: home 비서, work 여럿이 일하는 방, direct 한 사람과의 대화, self 페르소나들, mirror 기록 정리
const listFile = path.join(data, 'rooms.json');
const rooms = new Map();
let list = [];
try { list = JSON.parse(fs.readFileSync(listFile, 'utf8')); } catch {}
const own = r => ['home', 'self', 'mirror'].includes(r.kind); // 늘 있는 방
const hidden = r => ['self', 'mirror'].includes(r.kind) || byId[r.team[0]]?.kind === 'self'; // 직원과 비서에게 보이지 않는 방
const keepList = () => { put(listFile, JSON.stringify([...rooms.values()].filter(r => !own(r)).map(({ id, kind, name, folder, team, away, wide }) => ({ id, kind, name, folder, team, away, ...(wide && { wide }) })))); };

// wide: 원래 있던 프로젝트 폴더에서 일하는 방. 폴더가 사라졌어도 대화는 볼 수 있게 연다.
function openRoom({ id, kind = 'work', name, folder, team, away, wide, ...more }) {
  team = team.filter(x => byId[x]);
  const dir = path.join(data, id);
  fs.mkdirSync(dir, { recursive: true });
  const lost = wide && !fs.existsSync(folder), at = lost ? path.join(dir, 'desk') : folder;
  if (!wide || lost) fs.mkdirSync(at, { recursive: true });
  const files = new Files(at, path.join(dir, 'changes.json'), !!wide && !lost);
  const r = { id, kind, name, folder, team, away, wide, lost, files };
  if (wide) more.before = who => (byId[who].tools.includes('read') ? about(r) : '');
  r.room = new Room({ dir, files, team, send: m => { send({ ...m, room: id }); if (m.t === 'item') tidings(r, m.item); }, papers: it => papersOf(id, it), ...more });
  if (kind === 'direct') Object.defineProperty(r, 'name', { enumerable: true, get: () => byId[team[0]].name });
  // 방 밖에서 파일을 고쳐도 결과 화면이 따라오게 한다.
  let seen;
  const moved = async () => { if (wide) await state(r); await r.room.filesChanged(); };
  fs.watch(at, { recursive: true }, (_, f) => { if (wide && f && /(^|[\\/])(\.[^\\/]*|node_modules|dist|build|target|__pycache__)([\\/]|$)/.test(f) && !/^\.git[\\/](HEAD|index)$/.test(f)) return; clearTimeout(seen); seen = setTimeout(moved, wide ? 1500 : 200); }).on('error', () => {});
  if (wide && !lost) moved();
  rooms.set(id, r);
  return r;
}
// 답이 오거나 승인할 것이 생겼는데 아무도 창을 보고 있지 않으면 컴퓨터의 알림으로 알린다. 비공개 방은 이름도 내용도 싣지 않는다.
const rung = new Set();
function tidings(r, i) {
  if (i?.kind !== 'reply' || i.chore || [...clients].some(c => c.at)) return;
  const ask = i.parts.find(p => p.state === 'open' && ['ask', 'plan', 'question', 'tidy', 'persona'].includes(p.t)), key = ask ? ask.id : i.state !== 'working' ? i.id : ''; if (!key || rung.has(key)) return;
  rung.add(key); if (rung.size > 400) rung.delete(rung.values().next().value); if (ask && !like('ask')) return; const who = byId[i.who]?.name ?? '';
  if (hidden(r)) return notify(`room ${r.id}`, 'Taveuni', ask ? tr`확인할 것이 있습니다.` : tr`답변이 왔습니다.`);
  notify(`room ${r.id}`, r.kind === 'work' ? `${who}, ${r.name}` : who, ask ? (ask.t === 'question' ? tr`답변을 기다립니다.` : tr`승인을 기다립니다.`) : i.state === 'error' ? i.error : (i.parts.findLast(p => p.t === 'text')?.text ?? '').replace(/[*`#]/g, '').replace(/\s+/g, ' ').trim().slice(0, 160));
}
const show = r => ({ id: r.id, kind: r.kind, hidden: hidden(r), name: r.name, folder: r.folder, away: !!r.away, wide: !!r.wide, lost: !!r.lost, git: r.git ?? null, ...r.room.snapshot() });
// 프로젝트 폴더의 Git 상태는 화면에만 보이고, 어떤 Git 명령도 폴더를 바꾸지 않는다.
async function state(r) { const was = JSON.stringify(r.git); r.git = await git(r.folder); if (JSON.stringify(r.git) !== was) send({ t: 'git', room: r.id, git: r.git }); }
const about = r => { const g = guides(r.files.root); return tr`<folder>사용자의 프로젝트 “${path.basename(r.folder)}”. ${g.length ? tr`지침 파일: ${g.join(', ')}` : tr`지침 파일 없음`}${r.git ? tr`. Git 가지 ${r.git.branch}, 커밋하지 않은 파일 ${r.git.dirty}개` : ''}</folder>\n\n`; };
function newFolder(name) {
  const base = name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '').replace(/^[. ]+|[. ]+$/g, '') || 'room';
  let folder = path.join(made, base);
  for (let n = 2; fs.existsSync(folder); n++) folder = path.join(made, `${base} ${n}`);
  return folder;
}
// 한 사람과의 대화는 처음 열 때 만든다.
function direct(who, kinds = ['staff', 'critic', 'self']) {
  const s = byId[who], id = `d-${who}`;
  if (!s || s.gone || !kinds.includes(s.kind)) return null;
  const was = rooms.get(id), r = was ?? openRoom({ id, kind: 'direct', team: [who], folder: s.tools.includes('read') ? newFolder(s.name) : path.join(data, id, 'desk') });
  if (!was || r.away) { r.away = false; keepList(); send({ t: 'open', at: show(r) }); }
  return r;
}

// ---- 사람. 카드를 고치면 그 사람이 있는 방에 모두 알린다.
const wearFile = path.join(data, 'look.json');
let wear = { all: 'g', who: {} };
try { const l = JSON.parse(fs.readFileSync(wearFile, 'utf8')); wear = { all: l.all === 't' ? 't' : 'g', who: Object.fromEntries(Object.entries(l.who ?? {}).filter(([, k]) => k === 'g' || k === 't')) }; } catch {}
const faces = () => ({ t: 'cards', cards: people.cards(), seats: people.seats(), lost: people.lost(), look: wear });
people.load(path.join(data, 'people.json'), (id, keys) => {
  const s = byId[id], patch = keys.some(k => ['engine', 'model', 'effort'].includes(k)) ? { model: s.model, effort: s.effort } : {};
  send(faces());
  for (const r of rooms.values()) r.room.refresh(id, patch);
  // 지운 직원은 방에서도 빠진다.
  if (['staff', 'critic'].includes(s.kind) && keys.includes('gone')) for (const r of rooms.values()) {
    if (r.kind === 'work') { const in1 = r.room.team.includes(id); if (s.gone ? !in1 : !r.left?.includes(id)) continue; r.left = s.gone ? [...(r.left ?? []), id] : r.left.filter(x => x !== id); r.room.cast(s.gone ? r.room.team.filter(x => x !== id) : order([...r.room.team, id])); }
    else if (r.id === `d-${id}`) r.away = !!s.gone; else continue;
    keepList(); send({ t: 'open', at: show(r) });
  }
  if (s.kind === 'self' && keys.some(k => ['id', 'gone'].includes(k))) {
    const r = rooms.get('self'), d = rooms.get(`d-${id}`);
    r.room.cast(selves(), true);
    send({ t: 'open', at: show(r) });
    if (d) { d.away = !!s.gone; keepList(); send({ t: 'open', at: show(d) }); }
  }
  if (keys.includes('name')) for (const r of rooms.values()) if (r.kind === 'direct' && r.team[0] === id) send({ t: 'named', room: r.id, name: r.name });
});
const selves = () => people.all().filter(s => s.kind === 'self').map(s => s.id);

// 사용자의 할 일과 결정 문서. 폴더를 연결했을 때만 읽고 쓴다.
const base = new Base(path.join(data, 'base.json'), () => send({ t: 'base', base: base.view() }));
const desk = new Desk(path.join(data, 'desk.json'), () => send({ t: 'desk', notes: desk.notes }), base);
// 알림. 화면에 띄우고, 창이 뒤에 있으면 컴퓨터의 알림으로도 알린다. 방해 금지 시간에는 띄우지 않는다.
const hush = () => { const m = like('quiet').match(/^(\d\d):(\d\d)-(\d\d):(\d\d)$/); if (!m) return false; const d = new Date(), n = d.getHours() * 60 + d.getMinutes(), a = m[1] * 60 + +m[2], b = m[3] * 60 + +m[4]; return a <= b ? n >= a && n < b : n >= a || n < b; };
const notify = (id, title, text) => { if (like('ring') && !hush()) alarm.say(id, title, text); };
const still = !!process.env.TAVEUNI_QUIET;
const cal = new Cal({ dir: path.join(data, 'cal'), still, moved: v => { send({ t: 'cal', cal: v }); shell.moved(); }, ring: l => { send({ t: 'due', notes: l.map(e => ({ text: e.title, at: e.at, all: e.all })) }); for (const e of l.slice(0, 3)) notify('cal', e.title, e.all ? new Date(e.at).toLocaleDateString(place) : new Date(e.at).toLocaleString(place, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })); } });
// 비서가 아는 방. 비공개 방은 있다는 것도 알리지 않는다.
const others = () => [...rooms.values()].filter(r => r.kind !== 'home' && !r.away && !hidden(r));
const reach = id => others().find(r => r.id === id) ?? (id.startsWith('d-') ? direct(id.slice(2), ['staff', 'critic']) : null);
// 컴퓨터를 지켜보고 돌보는 것. 비서도 같은 것을 쓴다.
const watch = new Watch(here), care = new Care({ data, send, watch, mine: () => [here, data, made, ...(base.folder ? [base.folder] : [])] });
if (canCare) watch.care = care;
openRoom({ id: 'home', kind: 'home', name: tr`내 비서`, folder: path.join(data, 'home', 'desk'), team: ['sec'], before: () => desk.state(others()) + (pen.last ? tr`<screen>첫 화면 맨 위에 네가 쓴 글: ${pen.last.replace(/\n/g, ' ')}</screen>\n\n` : ''), extra: [...desk.tools(reach, () => rooms.get('home').room.log.filter(l => l.from === 'me').map(l => l.text)), ...calTools(cal, () => like('secal')), ...(canCare ? helpers(care, watch, () => keeper) : [])] });
const self = new Self(path.join(data, 'mirror'), () => send({ t: 'records', records: self.view() }));
openRoom({ id: 'self', kind: 'self', name: tr`내 페르소나`, folder: path.join(data, 'self', 'desk'), team: selves() });
openRoom({ id: 'mirror', kind: 'mirror', name: tr`기록 정리`, folder: path.join(data, 'mirror', 'desk'), team: ['mirror'], before: () => self.state(), extra: self.tools() });
for (const r of list) if (r.kind !== 'direct' || byId[r.team[0]]) openRoom(r);
setInterval(() => { const due = desk.due(); if (due.length) { send({ t: 'due', notes: due }); for (const n of due.slice(0, 3)) notify('desk', n.text, ''); } penLater(); if ([...clients].some(c => c.at === 'home' || c.sess)) tellSessions(); }, 5000).unref();
// 이 PC에서 돌아가는 다른 세션. 이름과 일하는지, 언제부터인지만 보인다.
let told = '';
function tellSessions(back) { const list = sessions([here, data]), s = JSON.stringify(list); if (back) return back({ t: 'sessions', list }); if (s !== told) { told = s; send({ t: 'sessions', list }); } }

// ---- 컴퓨터를 계속 돌보기. 시험할 때(TAVEUNI_QUIET)는 스스로 살피지 않고 알림도 띄우지 않는다.
const keeper = canCare ? new Keeper({ data, send, care, watch, still, free: () => ['own', 'local'].includes(engines[byId.sec.engine].gate()), write: (system, text) => engines[byId.sec.engine].write({ cwd: rooms.get('home').room.files.root, model: rooms.get('home').room.people.sec.model, system, text, stop: new AbortController() }) }) : null;
if (keeper) { care.moved = () => send(keeper.view()); care.renewed = () => { keeper.newer(); keeper.keep(); }; } // 한 일이 늘면 쌓인 기록과 제안도 바로 바뀐다
let last = false, anew = false; // 하던 일이 끝나면 끈다, 다시 켠다
const alarm = { say: (...a) => shell.say(...a) }, quit = () => { last = true; busy() ? alarm.say('', tr`작업 중`, tr`작업이 끝나면 종료됩니다.`) : leave(); };
// 앱의 이름표. 저장소 주소와 문의할 곳은 package.json 한 곳에만 적는다.
const about1 = JSON.parse(fs.readFileSync(path.join(here, 'package.json'), 'utf8'));
const update = new Update({ app: here, version: about1.version, home: about1.homepage, open: process.env.TAVEUNI_OPEN, dir: path.join(data, 'update'), how: () => like('update'), free: () => !busy(), moved: () => send({ t: 'app', app: app1() }), tell: v => notify('update', `Taveuni ${v}`, tr`업데이트할 수 있습니다.`), leave: () => leave() });
const app1 = () => ({ version: about1.version, home: about1.homepage, mail: about1.bugs?.email ?? '', data, update: update.view() });
// 창과 알림 영역을 맡은 프로그램이 볼 것
const shell = new Shell(() => ({ widget: like('widget'), span: like('span'), glass: like('glass'), roll: like('roll'), roof: like('roof'), size: like('size'), hot: like('hot'), look: wear.who.sec ?? wear.all, lang: like('lang'), words: { open: tr`열기`, widget: tr`바탕화면 위젯`, roll: tr`바탕화면 캐릭터`, quit: tr`Taveuni 끄기` } }));
const power = new Power({ exe, tell: () => send({ t: 'power', plan: power.view() }), warn: how => { send({ t: 'warn', how }); alarm.say('power', { off: tr`1분 뒤 컴퓨터가 꺼집니다`, again: tr`1분 뒤 다시 시작합니다`, sleep: tr`1분 뒤 절전 모드로 들어갑니다` }[how], ''); }, ...(still && { run: () => {} }) });
const names = finder(exe, data); let seen = new Set(); // 찾은 것만 열 수 있다
function rise() {
  if (!keeper) return; keeper.begin(); if (still) return;
  keeper.alarm = { say: notify };
}

// ---- AI가 쓰는 화면의 글. 지금 보고 있는 자리만 쓴다.
const home = rooms.get('home').room;
const pen = new Pen({ file: path.join(data, 'pen.json'), cwd: home.files.root, send, explain: (e, p, engine) => home.explain(e, p, engine) });
let penTimer, linking = null;
function penLater() { penTimer ??= setTimeout(() => { penTimer = null; penNow(); }, 120); }
function penNow() {
  const looking = [...clients].findLast(c => c.at === 'home'), sec = home.people.sec;
  if (looking && ['own', 'local'].includes(engines[byId.sec.engine].gate())) { // 키로 쓰면 요금이 붙으니, 시키지 않은 글은 쓰지 않는다.
    const s = desk.scene(others(), home, looking.fresh, keeper?.S.list.filter(s => s.urgent));
    pen.want({ ...s, engine: byId.sec.engine, model: sec.model, hold: home.busy });
  }
}

// ---- 화면
const pub = path.join(here, 'public');
// 켤 때 읽어 둔 화면만 내보낸다. 켜 둔 동안 파일이 바뀌어도 화면과 서버가 어긋나지 않는다.
const texts = { 'index.html': sheet, 'widget.html': sheet, 'pointer.js': s => s.replace(/'([^'\n]*[가-힣][^'\n]*)'/g, (_, s) => JSON.stringify(word(s))) };
const files = new Map(fs.readdirSync(pub, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => path.join(f.parentPath, f.name)).map(f => [path.relative(pub, f).replaceAll('\\', '/'), fs.readFileSync(f)]).map(([f, b]) => [f, texts[f] ? Buffer.from(texts[f](String(b))) : b]));
files.set('words.json', Buffer.from(JSON.stringify(book)));
const build = hash([...files.values()].map(String).join(''));
const pointer = String(files.get('pointer.js'));
const IMAGES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

// 로그인 화면을 브라우저에서 연다. 주소가 길어 잘리지 않게, 짧은 주소를 열고 거기서 넘긴다.
const unhook = () => { linking.abort(); chatgpt.cancel(); openrouter.cancel(); };
let going = null;
const visit = to => { going = { id: randomUUID(), to }; launch(`http://127.0.0.1:${port}/auth/go/${going.id}`); };

const server = http.createServer((req, res) => {
  const end = (code, type, body, more = {}) => { res.writeHead(code, { 'content-type': type + (/^text|json|svg/.test(type) ? '; charset=utf-8' : ''), 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...more }); res.end(body); };
  if (!hosts.includes(req.headers.host) || req.method !== 'GET') return end(403, 'text/plain', '');
  let url;
  try { url = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return end(400, 'text/plain', ''); }
  if (url === '/shell') { // 창을 맡은 프로그램만 묻는다. 웹 페이지는 이 머리글을 붙이지 못한다.
    if (!/^(shell)$/.test(req.headers['x-taveuni'] ?? '')) return end(403, 'text/plain', ''); const q = new URL(req.url, 'http://x').searchParams, k = q.get('set');
    if (q.get('do') === 'quit') { quit(); return end(200, 'text/plain', ''); } if (k === 'widget' || k === 'roll') { anywhere.like({ k, v: !!q.get('v') }); return end(200, 'text/plain', ''); }
    return shell.poll(q, res);
  }
  const told1 = why => end(200, 'text/html', `<!doctype html><meta charset="utf-8"><title>Taveuni</title><p style="font:16px system-ui;margin:20vh auto;max-width:28em">${why || tr`연결했습니다. 이 창은 닫아도 됩니다.`}</p>`), q1 = () => new URL(req.url, 'http://x').searchParams;
  if (going && url === `/auth/go/${going.id}`) { const to = going.to; going = null; return end(302, 'text/plain', '', { location: to, 'referrer-policy': 'no-referrer' }); }
  if (url === '/auth/callback') return void chatgpt.finish(q1()).then(told1);
  if (url === '/auth/openrouter') return void openrouter.finish(q1()).then(told1);
  if (url === '/auth') return void cal.logged(q1()).then(why => { send({ t: 'joined', why }); told1(why); });
  const page = url === '/' ? 'index.html' : url === '/widget' ? 'widget.html' : url.slice(1);
  if (files.has(page)) {
    return end(200, typeOf(page), files.get(page), {
      ...(page.startsWith('cast/') && { 'cache-control': 'max-age=31536000, immutable' }),
      'content-security-policy': `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ws://127.0.0.1:${port} ws://localhost:${port}; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
    });
  }
  const pic = url.match(/^\/icon\/([0-9a-f]{16})\.png$/);
  if (pic) { try { return end(200, 'image/png', fs.readFileSync(path.join(data, 'icons', `${pic[1]}.png`)), { 'cache-control': 'max-age=86400' }); } catch { return end(404, 'text/plain', ''); } }
  const shot = url.match(/^\/img\/([\w-]+)\/([\w-]+\.(?:jpg|png|webp|gif))$/);
  if (shot && rooms.has(shot[1])) {
    try { return end(200, typeOf(shot[2]), fs.readFileSync(path.join(data, shot[1], 'img', shot[2]))); } catch { return end(404, 'text/plain', ''); }
  }
  // 결과 화면. 직원이 만든 페이지는 앱과 다른 출처로 취급되어 방을 조작하지 못한다.
  const see = url.match(/^\/see\/([\w-]+)\/(?:~([\w-]+)\/)?(.+)$/), r = see && rooms.get(see[1]);
  if (r && !own(r)) {
    const at = r.files.inside(see[3]);
    const type = at && typeOf(at.rel);
    const plan = see[2] && r.room.asks.get(see[2])?.plan;
    if (!type || shut(at.rel)) return end(404, 'text/plain', '');
    let body;
    if (plan?.file === at.rel) body = Buffer.from(plan.after);
    else try { body = fs.readFileSync(at.abs); } catch { return end(404, 'text/plain', ''); }
    const from = hosts.map(h => `http://${h}`).join(' ');
    if (type === 'text/html') body = Buffer.concat([body, Buffer.from(`\n<script>${pointer}</script>`)]);
    return end(200, type, body, { 'content-security-policy': `sandbox allow-scripts; default-src ${from} 'unsafe-inline' data: blob:; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'` });
  }
  end(404, 'text/plain', '');
});

const wss = new WebSocketServer({
  server, maxPayload: 40_000_000,
  verifyClient: ({ req }) => hosts.includes(req.headers.host) && hosts.some(h => req.headers.origin === `http://${h}`),
});

const str = (v, n = 20_000) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
function keepImages(r, given) {
  const out = [];
  for (const i of Array.isArray(given) ? given.slice(0, 4) : []) {
    if (!IMAGES[i?.type] || typeof i.data !== 'string' || i.data.length > 7_000_000) continue;
    const dir = path.join(data, r.id, 'img'), name = `${randomUUID()}.${IMAGES[i.type]}`;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name), Buffer.from(i.data, 'base64'));
    out.push({ name, type: i.type, data: i.data });
  }
  return out;
}

// 함께 보낸 문서. 원본과 꺼낸 글을 방의 폴더에 남겨 다시 물을 때 쓴다.
function keepPapers(r, given, back) {
  const out = [];
  for (const p of Array.isArray(given) ? given.slice(0, 4) : []) {
    if (typeof p?.data !== 'string' || p.data.length > 16_000_000) continue;
    const name = path.basename(str(p.name, 120).replace(/[<>“”\n]/g, '')) || tr`문서`, b = Buffer.from(p.data, 'base64'), got = paper(name, b);
    if (got.error) { back({ t: 'problem', text: `${name}: ${got.error}` }); return null; }
    const dir = path.join(data, r.id, 'paper'), file = `${randomUUID()}${got.pdf ? '.pdf' : '.txt'}`;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, file), got.pdf ? b : got.text);
    out.push({ name, file, size: got.pdf ? b.length : got.text.length, ...(got.pdf ? { data: p.data } : { text: got.text }) });
  }
  return out;
}
function papersOf(id, it) {
  const get = (kind, f) => { try { return fs.readFileSync(path.join(data, id, kind, f)); } catch { return null; } };
  return {
    images: (it.images ?? []).map(name => ({ name, type: typeOf(name), data: get('img', name)?.toString('base64') })).filter(i => i.data),
    papers: (it.papers ?? []).map(p => { const b = get('paper', p.file); return b && { ...p, ...(p.file.endsWith('.pdf') ? { data: b.toString('base64') } : { text: b.toString('utf8') }) }; }).filter(Boolean),
  };
}

// r은 방, back은 말한 창에만 보내는 답이다.
const inRoom = {
  meet: (m, { room }) => { room.engine(m.who); },
  say(m, r, back) {
    const to = [...new Set(Array.isArray(m.to) ? m.to : [])].filter(id => r.team.includes(id)), images = keepImages(r, m.images), papers = keepPapers(r, m.papers, back);
    if (!papers) return;
    const text = str(m.text) || (papers.length ? tr`이 문서를 봐 줘.` : images.length ? tr`이 그림을 봐 줘.` : '');
    if (!to.length || !text) return;
    const pin = m.pin && { file: str(m.pin.file, 200), path: str(m.pin.path, 300), text: str(m.pin.text, 200), label: str(m.pin.label, 80) };
    r.room.say(to, text, { pin, images, papers });
  },
  // 여럿의 답 잇기: 서로 반박(cross), 정리(sum)
  round: (m, { room }) => room.round(str(m.id, 40), m.kind),
  // 말을 고쳐 다시 묻기. 그 뒤의 대화는 화면에서 걷어 내고 파일에 남긴다.
  redo(m, r, back) {
    const go = r.room.redo(str(m.id, 40), str(m.text));
    if (typeof go === 'string') return back({ t: 'problem', text: go });
    send({ t: 'open', at: show(r) });
    go();
  },
  // 답을 방의 폴더에 문서로 남긴다.
  paper(m, r, back) {
    const it = r.room.items.find(i => i.id === m.id && i.kind === 'reply'), text = it?.parts.filter(x => x.t === 'text').map(x => x.text.trim()).join('\n\n');
    if (!text || r.lost || own(r) || hidden(r)) return back({ t: 'problem', text: tr`저장할 폴더가 없습니다.` });
    const c = r.files.paper(str(m.name, 60) || text.split('\n').find(l => l.trim()).replace(/[*#`>]/g, ''), `${text}\n`);
    r.room.edited(c);
    back({ t: 'papered', file: c.file });
  },
  answer: (m, { room }) => room.answer(m.id, { ok: m.ok === true, rest: m.rest === true, answers: m.answers && typeof m.answers === 'object' ? m.answers : {} }),
  stop: (m, { room }) => room.stop(m.who),
  set: (m, { room }) => room.set(m.who, m),
  compact: (m, { room }) => room.compact(m.who),
  fresh: (m, { room }) => room.fresh(m.who),
  info: async (m, { room }, back) => back(await room.info(m.who)),
  open(m, { files }, back) { const text = files.read(m.file); back({ t: 'file', file: m.file, text, base: hash(text) }); },
  save(m, { files, room }, back) {
    if (typeof m.text !== 'string') return;
    const r = files.save(m.file, m.text, m.base);
    if (r.error) return back({ t: 'problem', text: r.error, stale: r.stale });
    back({ t: 'file', file: m.file, text: m.text, base: hash(m.text), saved: true });
    if (r.change) room.edited(r.change);
  },
  revert(m, { files, room }, back) {
    if (room.busy) return back({ t: 'problem', text: tr`작업 중에는 되돌릴 수 없습니다.` });
    const r = files.revert(m.id);
    if (r.error) return back({ t: 'problem', text: r.error });
    room.reverted(r.done);
  },
  name(m, r) {
    const name = str(m.name, 40).replace(/\s+/g, ' ');
    if (!name || name === r.name || r.kind !== 'work') return;
    r.name = name;
    keepList();
    send({ t: 'named', room: r.id, name });
    penLater();
  },
  team(m, r, back) {
    const who = order(m.team);
    if (!who.length || r.kind !== 'work') return back({ t: 'problem', text: tr`방에는 한 명은 있어야 합니다.` });
    const no = r.room.cast(who);
    if (no) return back({ t: 'problem', text: no });
    keepList();
    send({ t: 'open', at: show(r) });
  },
  // 방을 목록에서 치우거나 다시 꺼낸다. 폴더와 대화는 지우지 않는다.
  away(m, r, back) {
    if (own(r)) return;
    if (m.away && r.room.busy) return back({ t: 'problem', text: tr`작업 중에는 보관할 수 없습니다.` });
    r.away = m.away === true;
    keepList();
    send({ t: 'open', at: show(r) });
  },
};
// 여럿이 일하는 방에는 직원과 비평가만 부른다. 비서와 비공개 공간의 사람은 부를 수 없다.
const order = ids => people.all().filter(s => ['staff', 'critic'].includes(s.kind) && ids?.includes?.(s.id)).map(s => s.id);
const anywhere = {
  make(m, back) {
    const name = str(m.name, 40).replace(/\s+/g, ' '), who = order(m.team), at = m.folder ? check(str(m.folder, 400), [here, data]) : null;
    if (!name || !who.length) return back({ t: 'problem', text: tr`방 이름을 입력하고 한 명 이상 선택하세요.` });
    if (at?.error) return back({ t: 'problem', text: at.error });
    const r = openRoom({ id: `r${Date.now().toString(36)}`, name, folder: at?.dir ?? newFolder(name), team: who, wide: !!at });
    keepList();
    send({ t: 'open', at: show(r) });
    back({ t: 'made', id: r.id });
  },
  // 폴더 고르기. 이름만 보이고 파일은 열지 않는다.
  browse(m, back) { const l = browse(str(m.dir, 400)); back({ t: 'browse', ...l, ok: !!l.dir && !check(l.dir, [here, data]).error, projects: base.projects() }); },
  // 할 일과 결정 문서
  link(m, back) { const c = m.dir ? check(str(m.dir, 400), [here, data]) : { dir: '' }; if (c.error) return back({ t: 'problem', text: c.error }); base.link(c.dir); },
  todo(m, back) {
    const id = str(m.id, 40), text = str(m.text, 1000), r = m.op === 'add' ? base.add(text, str(m.group, 200)) : m.op === 'change' ? base.change(id, text) : m.op === 'finish' ? base.finish(id) : null;
    if (r) back(r.error ? { t: 'problem', text: r.error } : { t: 'wrote', did: m.op, text: r.text, undo: r.undo });
  },
  decide(m, back) { const r = base.decide({ what: str(m.what, 2000), quote: str(m.quote, 2000), by: str(m.by, 40), note: str(m.note, 2000) }); back(r.error ? { t: 'problem', text: r.error } : { t: 'wrote', did: 'decide', text: r.text, undo: r.undo }); },
  undo(m, back) { const id = str(m.id, 40), no = cal.undos.has(id) ? cal.undo(id) : base.undo(id); back(no ? { t: 'problem', text: no } : { t: 'undone' }); },
  sessions: (m, back) => tellSessions(back),
  pane(m, back, ws) { if (!!m.pc !== !!ws.pc && (ws.pc = !!m.pc)) pulse().then(back); },
  like(m) { if (!prefer(str(m.k, 20), m.v)) return; send({ t: 'likes', likes: likes() }); shell.moved(); if (m.k === 'lang') { anew = true; if (busy()) send({ t: 'say', text: tr`작업이 끝나면 바뀝니다.` }); else again(); } if (m.k === 'company' || m.k === 'me') for (const r of rooms.values()) r.room.renew(); },
  // 캘린더
  async cal(m, back) {
    const id = str(m.id, 2000), got = r => (r.error ? back({ t: 'problem', text: r.error }) : back({ t: 'called', op: m.op, undo: r.undo }));
    if (m.op === 'range') { const a = Number(m.from), b = Math.min(Number(m.to), a + 400 * 864e5); if (a < b) back({ t: 'range', key: str(m.key, 40), list: cal.range(a, b) }); }
    if (m.op === 'loose') back({ t: 'loose', list: cal.loose() });
    if (m.op === 'todos') back({ t: 'todos', list: cal.todos() });
    if (m.op === 'add') got(cal.add({ ...m.it, cal: str(m.it?.cal, 40) || undefined }));
    if (m.op === 'change') got(cal.change(id, m.it ?? {}, m.scope === 'one' ? 'one' : 'all'));
    if (m.op === 'remove') got(cal.remove(id, m.scope === 'one' ? 'one' : 'all'));
    if (m.op === 'join') back({ t: 'joined', why: await cal.join({ place: str(m.place, 40), how: str(m.how, 20), url: str(m.url, 1000), user: str(m.user, 200), pass: str(m.pass, 200), name: str(m.name, 60), country: str(m.country, 2) }) });
    if (m.op === 'shelves') back({ t: 'shelves', list: shelves() });
    if (m.op === 'folder') { const dir = str(m.dir, 400), s = shelves().find(x => x.dir === dir), ok = s ?? check(dir, [here, data]); back({ t: 'joined', why: ok.error ?? await cal.shelf(s?.name ?? path.basename(ok.dir), ok.dir) }); }
    if (m.op === 'login') { const u = cal.login(str(m.how, 20), port); if (u) visit(u); }
    if (m.op === 'leave') cal.leave(id); if (m.op === 'sync') cal.sync(id || undefined); if (m.op === 'show') cal.show(id, m); if (m.op === 'to') cal.to(str(m.kind, 10), id); if (m.op === 'move') back({ t: 'called', op: 'move', n: cal.move() });
  },
  // 파일 이름 찾기
  async find(m, back) { const r = await names.find(str(m.q, 300), { limit: 200, sort: ['name', 'size', 'time'].includes(m.sort) ? m.sort : 'name' }); for (const f of r.list) seen.add(f.p); if (seen.size > 20_000) seen = new Set(r.list.map(f => f.p)); back({ t: 'found', q: m.q, key: str(m.key, 10), ...r, list: r.list.map(f => ({ ...f, folder: f.dir, name: path.basename(f.p) || f.p, dir: path.dirname(f.p) })) }); },
  file(m, back) { const p = String(m.p ?? ''); if (!seen.has(p)) return; if (!fs.existsSync(p)) return back({ t: 'problem', text: tr`파일이 없습니다.` }); m.op === 'open' ? launch(p) : reveal(p); },
  // LocalSend와 Tailscale
  async net(m, back) {
    if (m.op === 'look') return back(await net.look()); if (m.op === 'turn') { await net.turn(m.on === true); return back(await net.look()); } if (m.op !== 'send') return;
    let l = (Array.isArray(m.files) ? m.files : []).filter(p => seen.has(p)); if (m.pick) { l = await pick(); for (const p of l) seen.add(p); } if (!l.length) return back({ t: 'sent', off: true });
    if (!m.to) return back({ t: 'sent', n: l.length, app: net.send(l) }); back({ t: 'sending', to: m.to, n: l.length }); const why = await net.drop(l, str(m.to, 80)); back({ t: 'sent', to: m.to, n: l.length, why: why && (why === 'x' ? tr`보내지 못했습니다.` : why) });
  },
  power(m) { m.how ? power.set(str(m.how, 10), Number(m.at)) : power.stop(); },
  // 직원과 비평가 더하기
  hire(m, back) { const r = people.hire({ kind: m.kind, name: str(m.name, 60), about: str(m.about, 300) }); back(r.error ? { t: 'problem', text: r.error } : { t: 'hired', id: r.id }); },
  refill(m, back) { const n = people.refill(); back({ t: 'refilled', n }); },
  // 캐릭터의 모습. 사람을 정하지 않으면 모두 바꾼다.
  dress(m) {
    if (m.art) return people.paint(str(m.who, 40), str(m.art, 20));
    if (m.kind !== 'g' && m.kind !== 't') return;
    if (m.who) { if (!byId[m.who]) return; wear.who[m.who] = m.kind; if (m.kind === wear.all) delete wear.who[m.who]; } else wear = { all: m.kind, who: {} };
    put(wearFile, JSON.stringify(wear)); send(faces());
  },
  direct(m, back) { const r = direct(str(m.who, 40)); if (r) back({ t: 'made', id: r.id }); },
  // 카드 고치기
  card(m, back) { const id = str(m.id, 40), r = people.update(id, m); back(r.error ? { t: 'problem', text: r.error } : { t: 'carded', id, moved: r.keys.length > 0 }); },
  restore(m, back) { const id = str(m.id, 40), r = people.restore(id, m.at); back(r.error ? { t: 'problem', text: r.error } : { t: 'carded', id, moved: r.keys.length > 0 }); },
  sure: m => people.settle(str(m.id, 40), m.sure === true),
  drop(m, back) {
    const id = str(m.id, 40);
    if (m.gone && [...rooms.values()].some(r => r.room.people[id]?.reply)) return back({ t: 'problem', text: tr`답변 중에는 지울 수 없습니다.` });
    const last1 = m.gone && [...rooms.values()].find(r => r.kind === 'work' && !r.away && r.room.team.length === 1 && r.room.team[0] === id);
    if (last1) return back({ t: 'problem', text: tr`이 방에 혼자 있어 지울 수 없습니다: ${last1.name}` });
    people.drop(id, m.gone === true);
  },
  // 기록. 보내도 된다고 누른 것만 받고, 자리에 앉은 AI가 바뀌면 다시 묻는다.
  record(m, back) {
    const list = (m.agreed === byId.mirror.engine && Array.isArray(m.list) ? m.list.slice(0, 20) : []).filter(x => typeof x?.text === 'string' && x.text.trim()).map(x => ({ name: str(x.name, 80) || tr`제목 없음`, text: x.text }));
    if (!list.length) return back({ t: 'problem', text: tr`추가할 글이 없습니다.` });
    self.add(list, byId.mirror.engine);
  },
  agree(m) { if (m.agreed === byId.mirror.engine) self.agree(str(m.id, 40), m.agreed); },
  unrecord: m => self.remove(str(m.id, 40), m.gone === true),
  finish: m => { desk.finish(str(m.id, 40), m.done !== false); },
  // 이 창이 지금 보는 자리와, 답이 왔지만 아직 열어 보지 않은 일
  look(m, back, ws) { ws.at = str(m.at, 40); ws.fresh = Array.isArray(m.fresh) ? m.fresh.filter(x => typeof x === 'string').slice(0, 50) : []; penLater(); },
  pen() { pen.again(); penLater(); },
  // 키는 화면으로 다시 내보내지 않는다.
  async connect(m, back) {
    const e = engines[str(m.engine, 40)];
    if (!e || !(m.plan ? e.join : e.connect)) return;
    if (linking) { if (!linking.plan) return; unhook(); }
    const mine = linking = Object.assign(new AbortController(), { plan: !!m.plan });
    let at = 0;
    try {
      const tell1 = p => { if (p.login || Date.now() - at > 200 || p.done === p.total) { at = Date.now(); back({ t: 'linking', ...p }); } };
      const why = m.plan ? await e.join({ port, open: visit, tell: tell1, signal: mine.signal }) : await e.connect({ key: str(m.key, 500), url: str(m.url, 300), name: str(m.name, 40) }, tell1);
      if (linking !== mine || why === null) return;
      back({ t: 'linked', why });
      if (!why) people.reseat();
      send(faces());
      for (const r of rooms.values()) r.room.renew();
    } finally { if (linking === mine) linking = null; }
  },
  unhook() { if (linking?.plan) unhook(); },
  // 모두를 한 AI로 옮긴다
  seatall(m) { if (ready().includes(m.engine)) for (const s of people.all()) people.update(s.id, { engine: m.engine }); },
  folder() { launch(data); },
  update: ({ op }) => (op === 'look' ? update.look() : op === 'go' ? update.go() : op === 'page' ? launch(`${about1.homepage}/releases/latest`) : null),
  // 이 컴퓨터에서 돌아가고 있는 AI
  async seek(m, back) { const l = await Promise.all(Object.entries(engines).filter(([, e]) => e.local).map(async ([id, e]) => (await e.here() ? id : null))); back({ t: 'sought', list: l.filter(Boolean) }); },
  disconnect(m) { if (engines[str(m.engine, 40)]?.gate() === 'own') return; engines[str(m.engine, 40)]?.disconnect(); people.reseat(); send(faces()); for (const r of rooms.values()) r.room.renew(); },
};

// 컴퓨터 관리. 화면이 보낸 이름표로 할 일을 찾고, 무엇을 해도 되는지는 care가 다시 가린다.
const list1 = v => (Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, 500) : []);
const tends = {
  drives: () => care.drives(), scan: m => { care.scan(str(m.drive, 40)); }, halt: m => { care.scans.get(str(m.drive, 40))?.stop(); },
  folder: m => care.folder(str(m.drive, 40), String(m.p ?? '')), large: m => care.large(str(m.drive, 40)), twins: (m, back) => care.twins(str(m.drive, 40), n => back({ t: 'twinning', n })),
  junk: (m, back) => care.junk(x => back({ t: 'junk1', x })),
  clean: async (m, back) => { const did = await care.clean(list1(m.ids), m.only, p => back({ t: 'cleaning', ...p })); return { t: 'cleaned', did }; },
  trash: async m => ({ t: 'trashed', ...await care.trash(list1(m.list)) }), twin: async m => ({ t: 'trashed', ...await care.twin(list1(m.list)) }),
  bin: m => care.bin(str(m.drive, 40)), empty: async m => ({ t: 'cleaned', did: await care.empty(str(m.drive, 40)) }),
  quit: async m => ({ t: 'quit', k: m.k, ...await care.quit(String(m.k), m.force === true) }), show: m => { care.show(String(m.k)); }, slow: m => { care.slow(String(m.k), m.on === true); },
  apps: (m, back) => care.apps(back), cut: async m => ({ t: 'cut', id: m.id, ...await care.cut(String(m.id)) }), starts: (m, back) => care.starts(back), start: async m => ({ t: 'started', id: m.id, ...await care.start(String(m.id), m.on === true) }),
  services: (m, back) => care.services(back), service: async m => ({ t: 'served', id: m.id, ...await care.service(String(m.id), String(m.how)) }), tasks: (m, back) => care.tasks(back), task: async m => ({ t: 'served', id: m.id, ...await care.task(String(m.id), m.on === true) }), health: () => care.health(),
  spec: () => care.spec(), news: m => care.news(m.again === true), renew: async m => ({ t: 'renewed', id: m.id, ...await care.renew(String(m.id)) }), unrenew: m => { care.unrenew(String(m.id)); }, tools: () => care.tools(), get: async m => ({ t: 'got', id: m.id, ...await care.get(String(m.id)) }), projects: () => care.projects(),
  stop: m => { const p = watch.served?.has(m.pid) && watch.P?.get(m.pid); if (p) care.stop(p, watch.served.get(m.pid)); },
  keep: () => keeper.view(), look: () => { keeper.all(); }, no: m => { keeper.no(String(m.id)); }, opt: m => { keeper.opt(str(m.id, 40), m.on === true); },
  yes: async m => ({ t: 'kept', id: m.id, ...await keeper.yes(String(m.id), m.force === true) }),
  stay: async m => { const on = m.on === true; if (!await boot(on, path.join(here, 'server.js'))) return { t: 'kept', ok: false, why: tr`시작 프로그램에 등록하지 못했습니다.` }; keeper.S.stay = on; keeper.keep(); if (on) clearTimeout(away); else if (!clients.size) leaveLater(); },
  did: () => ({ t: 'did', list: care.did() }), undo: async m => ({ t: 'undid', id: m.id, why: await care.undo(String(m.id)) }),
  reveal: m => { const p = String(m.p ?? ''); if ([...care.trees.values()].some(t => t.D.has(p) || t.F.has(p) || t.G.includes(p))) reveal(p); }, settings: m => { if (Object.hasOwn(settings, m.at)) open(settings[m.at]); },
};
anywhere.care = async (m, back) => {
  if (!canCare || !Object.hasOwn(tends, m.op)) return;
  try { const r = await tends[m.op](m, back); if (r?.t) back(r); } catch (e) { console.error(e); back({ t: 'cared', op: m.op, id: m.id ?? m.k, why: tr`처리하지 못했습니다.` }); }
};
wss.on('connection', ws => {
  clients.add(ws);
  clearTimeout(away);
  const back = m => ws.readyState === 1 && ws.send(JSON.stringify(m));
  back({ t: 'all', build, meter: canMeter, care: canCare, keep: keeper?.view(), rooms: [...rooms.values()].map(show), notes: desk.notes, base: base.view(), pen: pen.view(), records: self.view(), likes: likes(), app: app1(), shell: shell.on, cal: cal.view(), power: power.view(), ...faces(), t: 'all' });
  tellSessions(back);
  ws.on('message', async raw => {
    try {
      const m = JSON.parse(raw), r = rooms.get(m.room);
      if (m.t === 'watch' && (ws.sess = m.tab === 'sess')) { watch.close(back); return tellSessions(back); }
      if (m.t === 'watch' && m.tab === 'use' && !watch.now) pulse().then(() => setTimeout(() => { if (!watch.now) pulse().then(back); }, 600));
      if (m.t === 'watch') return m.tab ? watch.open(back, ['use', 'hands', 'day', 'ports', 'near'].includes(m.tab) ? m.tab : 'use') : watch.close(back);
      if (Object.hasOwn(anywhere, m.t)) return await anywhere[m.t](m, back, ws);
      if (!Object.hasOwn(inRoom, m.t) || !r || ('who' in m && !r.team.includes(m.who))) return;
      await inRoom[m.t](m, r, x => back({ ...x, room: r.id }));
    } catch (e) { console.error(e); back({ t: 'problem', text: tr`처리하지 못했습니다. 다시 시도하세요.` }); }
  });
  ws.on('close', () => { watch.close(back); clients.delete(ws); if (!clients.size) leaveLater(); });
});

// 창을 모두 닫고 20분이 지나면 스스로 꺼진다. ‘항상 켜 두기’를 켰으면 남는다. 일하는 직원이 있으면 끝날 때까지 기다린다.
let away;
const busy = () => [...rooms.values()].some(r => r.room.busy);
const close = () => { cal.end(); names.end(); update.end(); keeper?.end(); watch.stop(); for (const s of care.scans.values()) s.stop(); pen.close(); for (const r of rooms.values()) r.room.closeAll(); server.close(); setTimeout(() => process.exit(0), 1800); };
// 창을 맡은 프로그램에 먼저 알리고 닫는다. 알리기 전에 닫으면 그 프로그램은 서버가 멈춘 줄 안다.
const leave = (how = 'quit') => { if (!shell.on || shell.job({ do: how })) close(); else setTimeout(close, 1500); };
// 다시 켠다. 언어를 바꿨을 때 쓴다. 창을 맡은 프로그램이 있으면 그 프로그램이 켜고, 없으면 스스로 켠다.
function again() { anew = false; if (shell.on) return leave('again'); spawn(process.execPath, process.argv.slice(1), { detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, TAVEUNI_WAIT: '1' } }).unref(); close(); }
function leaveLater() { clearTimeout(away); if (!keeper?.S.stay) away = setTimeout(() => (busy() || clients.size || (shell.on && like('roll')) ? leaveLater() : leave()), 20 * 60_000); }
let shelled = false;
setInterval(() => { if ((last || anew) && !busy()) last ? leave() : again(); update.idle(); if (shell.on !== shelled) { shelled = shell.on; send({ t: 'shell', on: shelled }); } }, 5000).unref();
// 위젯에 컴퓨터 상태를 보이는 동안만 잰다
setInterval(async () => { const l = [...clients].filter(c => c.pc); if (l.length) { const m = JSON.stringify(await pulse()); for (const c of l) if (c.readyState === 1) c.send(m); } }, 4000).unref();
process.on('SIGINT', leave);
process.on('SIGTERM', leave);

wss.on('error', () => {}); // 서버의 오류가 여기로도 온다. 아래에서 한 번만 다룬다.
// 다른 프로그램의 접속이 잠깐 이 번호를 쥐고 있으면 놓을 때까지 기다린다.
let tries = 0;
server.on('error', e => { if ((e.code === 'EACCES' || (e.code === 'EADDRINUSE' && process.env.TAVEUNI_WAIT)) && tries++ < 20) return void setTimeout(() => server.listen(port, '127.0.0.1'), 1000); console.error(e.code === 'EADDRINUSE' ? tr`이미 열려 있습니다.` : e); process.exit(e.code === 'EADDRINUSE' ? 0 : 1); });

// AI 프로그램이 업데이트됐는지 1분마다 살핀다. 바뀌었으면 새 모델이 목록에 오르고, 방은 켜 둔 채로 갈아탄다.
async function renew() {
  const moved = await Promise.all(Object.values(engines).map(e => e.look().catch(() => false)));
  if (moved.some(Boolean)) people.reseat();
  if (moved.some(Boolean)) send(faces());
  if (moved.some(Boolean)) for (const r of rooms.values()) r.room.renew();
}
setInterval(renew, 60_000).unref();
await Promise.race([renew(), new Promise(r => setTimeout(r, 8000))]);
server.listen(port, '127.0.0.1', () => { console.log(`Taveuni: http://127.0.0.1:${port}`); leaveLater(); rise(); if (!still) update.begin(); });
