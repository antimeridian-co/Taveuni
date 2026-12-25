// 이 PC 안에서만 열리는 서버. 화면을 내보내고, 화면의 조작을 방으로 옮긴다.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { WebSocketServer } from 'ws';
import { Files, hash, put, shut, typeOf } from './files.js';
import { Base } from './base.js';
import { check, browse, guides, git } from './places.js';
import { paper } from './papers.js';
import { Room } from './room.js';
import { Desk } from './desk.js';
import { Pen } from './pen.js';
import * as people from './people.js';
import { Self } from './self.js';
import { engines } from './engines/index.js';
import { app as here, data } from './setup.js';
import { Watch, sessions, canMeter } from './watch/index.js';
import { helpers } from './care/help.js';
import { Care, canCare, reveal, open, settings, tray, window, boot } from './care/index.js';
import { Keeper } from './care/keeper.js';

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
  r.room = new Room({ dir, files, team, send: m => send({ ...m, room: id }), papers: it => papersOf(id, it), ...more });
  if (kind === 'direct') Object.defineProperty(r, 'name', { enumerable: true, get: () => byId[team[0]].name });
  // 방 밖에서 파일을 고쳐도 결과 화면이 따라오게 한다.
  let seen;
  const moved = async () => { if (wide) await state(r); await r.room.filesChanged(); };
  fs.watch(at, { recursive: true }, (_, f) => { if (wide && f && /(^|[\\/])(\.[^\\/]*|node_modules|dist|build|target|__pycache__)([\\/]|$)/.test(f) && !/^\.git[\\/](HEAD|index)$/.test(f)) return; clearTimeout(seen); seen = setTimeout(moved, wide ? 1500 : 200); }).on('error', () => {});
  if (wide && !lost) moved();
  rooms.set(id, r);
  return r;
}
const show = r => ({ id: r.id, kind: r.kind, hidden: hidden(r), name: r.name, folder: r.folder, away: !!r.away, wide: !!r.wide, lost: !!r.lost, git: r.git ?? null, ...r.room.snapshot() });
// 프로젝트 폴더의 Git 상태는 화면에만 보이고, 어떤 Git 명령도 폴더를 바꾸지 않는다.
async function state(r) { const was = JSON.stringify(r.git); r.git = await git(r.folder); if (JSON.stringify(r.git) !== was) send({ t: 'git', room: r.id, git: r.git }); }
const about = r => { const g = guides(r.files.root); return `<folder>디렉터의 프로젝트 “${path.basename(r.folder)}”. ${g.length ? `지침 파일: ${g.join(', ')}` : '지침 파일 없음'}${r.git ? `. Git 가지 ${r.git.branch}, 커밋하지 않은 파일 ${r.git.dirty}개` : ''}</folder>\n\n`; };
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
const faces = () => ({ t: 'cards', cards: people.cards(), seats: people.seats(), look: wear });
people.load(path.join(data, 'people.json'), (id, keys) => {
  const s = byId[id], patch = keys.some(k => ['engine', 'model', 'effort'].includes(k)) ? { model: s.model, effort: s.effort } : {};
  send(faces());
  for (const r of rooms.values()) r.room.refresh(id, patch);
  if (s.kind === 'self' && keys.some(k => ['id', 'gone'].includes(k))) {
    const r = rooms.get('self'), d = rooms.get(`d-${id}`);
    r.room.cast(selves(), true);
    send({ t: 'open', at: show(r) });
    if (d) { d.away = !!s.gone; keepList(); send({ t: 'open', at: show(d) }); }
  }
  if (keys.includes('name')) for (const r of rooms.values()) if (r.kind === 'direct' && r.team[0] === id) send({ t: 'named', room: r.id, name: r.name });
});
const selves = () => people.all().filter(s => s.kind === 'self').map(s => s.id);

// 디렉터의 할 일과 결정 문서. 폴더를 연결했을 때만 읽고 쓴다.
const base = new Base(path.join(data, 'base.json'), () => send({ t: 'base', base: base.view() }));
const desk = new Desk(path.join(data, 'desk.json'), () => send({ t: 'desk', notes: desk.notes }), base);
// 비서가 아는 방. 비공개 방은 있다는 것도 알리지 않는다.
const others = () => [...rooms.values()].filter(r => r.kind !== 'home' && !r.away && !hidden(r));
const reach = id => others().find(r => r.id === id) ?? (id.startsWith('d-') ? direct(id.slice(2), ['staff', 'critic']) : null);
// 컴퓨터를 지켜보고 돌보는 것. 비서도 같은 것을 쓴다.
const watch = new Watch(here), care = new Care({ data, send, watch, mine: () => [here, data, made, ...(base.folder ? [base.folder] : [])] });
if (canCare) watch.care = care;
openRoom({ id: 'home', kind: 'home', name: '내 비서', folder: path.join(data, 'home', 'desk'), team: ['sec'], before: () => desk.state(others()) + (pen.last ? `<screen>첫 화면 맨 위에 네가 쓴 글: ${pen.last.replace(/\n/g, ' ')}</screen>\n\n` : ''), extra: [...desk.tools(reach, () => rooms.get('home').room.log.filter(l => l.from === 'me').map(l => l.text)), ...(canCare ? helpers(care, watch, () => keeper) : [])] });
const self = new Self(path.join(data, 'mirror'), () => send({ t: 'records', records: self.view() }));
openRoom({ id: 'self', kind: 'self', name: '내 페르소나', folder: path.join(data, 'self', 'desk'), team: selves() });
openRoom({ id: 'mirror', kind: 'mirror', name: '기록 정리', folder: path.join(data, 'mirror', 'desk'), team: ['mirror'], before: () => self.state(), extra: self.tools() });
for (const r of list) openRoom(r);
setInterval(() => { const due = desk.due(); if (due.length) send({ t: 'due', notes: due }); penLater(); if ([...clients].some(c => c.at === 'home' || c.sess)) tellSessions(); }, 5000).unref();
// 이 PC에서 돌아가는 다른 세션. 이름과 일하는지, 언제부터인지만 보인다.
let told = '';
function tellSessions(back) { const list = sessions([here, data]), s = JSON.stringify(list); if (back) return back({ t: 'sessions', list }); if (s !== told) { told = s; send({ t: 'sessions', list }); } }

// ---- 컴퓨터를 계속 돌보기. 시험할 때(TAVEUNI_QUIET)는 스스로 살피지 않고 알림도 띄우지 않는다.
const still = !!process.env.TAVEUNI_QUIET;
const keeper = canCare ? new Keeper({ data, send, care, watch, still, free: () => engines[byId.sec.engine].gate() === 'own', write: (system, text) => engines[byId.sec.engine].write({ cwd: rooms.get('home').room.files.root, model: rooms.get('home').room.people.sec.model, system, text, stop: new AbortController() }) }) : null;
if (keeper) { care.moved = () => send(keeper.view()); care.renewed = () => { keeper.newer(); keeper.keep(); }; } // 한 일이 늘면 쌓인 기록과 제안도 바로 바뀐다
let alarm = null, last = false;
function rise() {
  if (!keeper) return; keeper.begin(); if (still) return;
  alarm = keeper.alarm = tray(path.join(here, process.platform === 'win32' ? 'build/icon.ico' : 'public/icon.png'), (what, id, front) => {
    if (what === 'open') { if (id) send({ t: 'goto', pc: 'keep' }); if (!front) window(`http://127.0.0.1:${port}/${id ? '#keep' : ''}`); }
    if (what === 'quit') { last = true; busy() ? alarm.say('', '작업 중', '작업이 끝나면 종료됩니다.') : leave(); }
  });
}

// ---- AI가 쓰는 화면의 글. 지금 보고 있는 자리만 쓴다.
const home = rooms.get('home').room;
const pen = new Pen({ file: path.join(data, 'pen.json'), cwd: home.files.root, send, explain: (e, p, engine) => home.explain(e, p, engine) });
let penTimer, linking = false;
function penLater() { penTimer ??= setTimeout(() => { penTimer = null; penNow(); }, 120); }
function penNow() {
  const looking = [...clients].findLast(c => c.at === 'home'), sec = home.people.sec;
  if (looking && engines[byId.sec.engine].gate() === 'own') { // 키로 쓰면 요금이 붙으니, 시키지 않은 글은 쓰지 않는다.
    const s = desk.scene(others(), home, looking.fresh, keeper?.S.list.filter(s => s.urgent));
    pen.want({ ...s, engine: byId.sec.engine, model: sec.model, hold: home.busy });
  }
}

// ---- 화면
const pub = path.join(here, 'public');
// 켤 때 읽어 둔 화면만 내보낸다. 켜 둔 동안 파일이 바뀌어도 화면과 서버가 어긋나지 않는다.
const files = new Map(fs.readdirSync(pub, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => path.join(f.parentPath, f.name)).map(f => [path.relative(pub, f).replaceAll('\\', '/'), fs.readFileSync(f)]));
const build = hash([...files.values()].map(String).join(''));
const pointer = String(files.get('pointer.js'));
const IMAGES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

const server = http.createServer((req, res) => {
  const end = (code, type, body, more = {}) => { res.writeHead(code, { 'content-type': type + (/^text|json|svg/.test(type) ? '; charset=utf-8' : ''), 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...more }); res.end(body); };
  if (!hosts.includes(req.headers.host) || req.method !== 'GET') return end(403, 'text/plain', '');
  let url;
  try { url = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return end(400, 'text/plain', ''); }
  const page = url === '/' ? 'index.html' : url.slice(1);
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
    const name = path.basename(str(p.name, 120).replace(/[<>“”\n]/g, '')) || '문서', b = Buffer.from(p.data, 'base64'), got = paper(name, b);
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
    const text = str(m.text) || (papers.length ? '이 문서를 봐 줘.' : images.length ? '이 그림을 봐 줘.' : '');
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
    if (!text || r.lost || own(r) || hidden(r)) return back({ t: 'problem', text: '저장할 폴더가 없습니다.' });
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
    if (room.busy) return back({ t: 'problem', text: '작업 중에는 되돌릴 수 없습니다.' });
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
    if (!who.length || r.kind !== 'work') return back({ t: 'problem', text: '방에는 한 명은 있어야 합니다.' });
    const no = r.room.cast(who);
    if (no) return back({ t: 'problem', text: no });
    keepList();
    send({ t: 'open', at: show(r) });
  },
  // 방을 목록에서 치우거나 다시 꺼낸다. 폴더와 대화는 지우지 않는다.
  away(m, r, back) {
    if (own(r)) return;
    if (m.away && r.room.busy) return back({ t: 'problem', text: '작업 중에는 보관할 수 없습니다.' });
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
    if (!name || !who.length) return back({ t: 'problem', text: '방 이름을 입력하고 한 명 이상 선택하세요.' });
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
  undo(m, back) { const no = base.undo(str(m.id, 40)); back(no ? { t: 'problem', text: no } : { t: 'undone' }); },
  sessions: (m, back) => tellSessions(back),
  // 캐릭터의 모습. 사람을 정하지 않으면 모두 바꾼다.
  dress(m) {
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
    if (m.gone && [...rooms.values()].some(r => r.room.people[id]?.reply)) return back({ t: 'problem', text: '답변 중에는 지울 수 없습니다.' });
    people.drop(id, m.gone === true);
  },
  // 기록. 보내도 된다고 누른 것만 받고, 자리에 앉은 AI가 바뀌면 다시 묻는다.
  record(m, back) {
    const list = (m.agreed === byId.mirror.engine && Array.isArray(m.list) ? m.list.slice(0, 20) : []).filter(x => typeof x?.text === 'string' && x.text.trim()).map(x => ({ name: str(x.name, 80) || '제목 없음', text: x.text }));
    if (!list.length) return back({ t: 'problem', text: '추가할 글이 없습니다.' });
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
    if (!e || linking) return;
    linking = true;
    let at = 0;
    try {
      const why = await e.connect(m.key, p => { if (Date.now() - at > 200 || p.done === p.total) { at = Date.now(); back({ t: 'linking', ...p }); } });
      back({ t: 'linked', why });
      send(faces());
      for (const r of rooms.values()) r.room.renew();
    } finally { linking = false; }
  },
  disconnect(m) { engines[str(m.engine, 40)]?.disconnect(); send(faces()); for (const r of rooms.values()) r.room.renew(); },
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
  spec: () => care.spec(), news: m => care.news(m.again === true), renew: async m => ({ t: 'renewed', id: m.id, ...await care.renew(String(m.id)) }), unrenew: m => { care.unrenew(String(m.id)); }, tools: () => care.tools(), get: async m => ({ t: 'got', id: m.id, ...await care.get(String(m.id)) }), projects: () => care.projects(),
  stop: m => { const p = watch.served?.has(m.pid) && watch.P?.get(m.pid); if (p) care.stop(p, watch.served.get(m.pid)); },
  keep: () => keeper.view(), look: () => { keeper.all(); }, no: m => { keeper.no(String(m.id)); }, opt: m => { keeper.opt(str(m.id, 40), m.on === true); },
  yes: async m => ({ t: 'kept', id: m.id, ...await keeper.yes(String(m.id), m.force === true) }),
  stay: async m => { const on = m.on === true; if (!await boot(on, path.join(here, 'server.js'))) return { t: 'kept', ok: false, why: '시작 프로그램에 등록하지 못했습니다.' }; keeper.S.stay = on; keeper.keep(); if (on) clearTimeout(away); else if (!clients.size) leaveLater(); },
  did: () => ({ t: 'did', list: care.did() }), undo: async m => ({ t: 'undid', id: m.id, why: await care.undo(String(m.id)) }),
  reveal: m => { const p = String(m.p ?? ''); if ([...care.trees.values()].some(t => t.D.has(p) || t.F.has(p) || t.G.includes(p))) reveal(p); }, settings: m => { if (Object.hasOwn(settings, m.at)) open(settings[m.at]); },
};
anywhere.care = async (m, back) => {
  if (!canCare || !Object.hasOwn(tends, m.op)) return;
  try { const r = await tends[m.op](m, back); if (r?.t) back(r); } catch (e) { console.error(e); back({ t: 'cared', op: m.op, id: m.id ?? m.k, why: '처리하지 못했습니다.' }); }
};
wss.on('connection', ws => {
  clients.add(ws);
  clearTimeout(away);
  const back = m => ws.readyState === 1 && ws.send(JSON.stringify(m));
  back({ t: 'all', build, meter: canMeter, care: canCare, keep: keeper?.view(), rooms: [...rooms.values()].map(show), notes: desk.notes, base: base.view(), pen: pen.view(), records: self.view(), ...faces(), t: 'all' });
  tellSessions(back);
  ws.on('message', async raw => {
    try {
      const m = JSON.parse(raw), r = rooms.get(m.room);
      if (m.t === 'watch' && (ws.sess = m.tab === 'sess')) { watch.close(back); return tellSessions(back); }
      if (m.t === 'watch') return m.tab ? watch.open(back, ['use', 'hands', 'day', 'ports', 'near'].includes(m.tab) ? m.tab : 'use') : watch.close(back);
      if (Object.hasOwn(anywhere, m.t)) return await anywhere[m.t](m, back, ws);
      if (!Object.hasOwn(inRoom, m.t) || !r || ('who' in m && !r.team.includes(m.who))) return;
      await inRoom[m.t](m, r, x => back({ ...x, room: r.id }));
    } catch (e) { console.error(e); back({ t: 'problem', text: '처리하지 못했습니다. 다시 시도하세요.' }); }
  });
  ws.on('close', () => { watch.close(back); clients.delete(ws); if (!clients.size) leaveLater(); });
});

// 창을 모두 닫고 20분이 지나면 스스로 꺼진다. ‘항상 켜 두기’를 켰으면 남는다. 일하는 직원이 있으면 끝날 때까지 기다린다.
let away;
const busy = () => [...rooms.values()].some(r => r.room.busy);
const leave = () => { keeper?.end(); alarm?.end(); watch.stop(); for (const s of care.scans.values()) s.stop(); pen.close(); for (const r of rooms.values()) r.room.closeAll(); server.close(); setTimeout(() => process.exit(0), 1800); };
function leaveLater() { clearTimeout(away); if (!keeper?.S.stay) away = setTimeout(() => (busy() ? leaveLater() : leave()), 20 * 60_000); }
setInterval(() => { if (last && !busy()) leave(); }, 5000).unref();
process.on('SIGINT', leave);
process.on('SIGTERM', leave);

wss.on('error', () => {}); // 서버의 오류가 여기로도 온다. 아래에서 한 번만 다룬다.
// 다른 프로그램의 접속이 잠깐 이 번호를 쥐고 있으면 놓을 때까지 기다린다.
let tries = 0;
server.on('error', e => { if (e.code === 'EACCES' && tries++ < 20) return void setTimeout(() => server.listen(port, '127.0.0.1'), 1000); console.error(e.code === 'EADDRINUSE' ? '이미 열려 있습니다.' : e); process.exit(e.code === 'EADDRINUSE' ? 0 : 1); });

// AI 프로그램이 업데이트됐는지 1분마다 살핀다. 바뀌었으면 새 모델이 목록에 오르고, 방은 켜 둔 채로 갈아탄다.
async function renew() {
  const moved = await Promise.all(Object.values(engines).map(e => e.look().catch(() => false)));
  if (moved.some(Boolean)) send(faces());
  if (moved.some(Boolean)) for (const r of rooms.values()) r.room.renew();
}
setInterval(renew, 60_000).unref();
await Promise.race([renew(), new Promise(r => setTimeout(r, 8000))]);
server.listen(port, '127.0.0.1', () => { console.log(`Taveuni: http://127.0.0.1:${port}`); leaveLater(); rise(); });
