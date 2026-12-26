// 이 PC 안에서만 열리는 서버. 화면을 내보내고, 화면의 조작을 방으로 옮긴다.
import { tr, place, word, sheet, book } from './public/lang.js';
import http from 'node:http';
import { homedir } from 'node:os';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { WebSocketServer } from 'ws';
import { Files, hash, put, shut, typeOf } from './core/files.js';
import { Base } from './core/base.js';
import { check, within, browse, guides, git } from './core/places.js';
import { paper } from './core/papers.js';
import { Room } from './core/room.js';
import { Work, seekGit } from './core/copy.js';
import { Desk } from './core/desk.js';
import { Pen } from './core/pen.js';
import { Ahead, OFTEN } from './core/ahead.js';
import * as people from './core/people.js';
import { Self } from './core/self.js';
import { engines, ready } from './engines/index.js';
import * as voice from './engines/voice.js';
import { count, tally } from './core/usage.js';
import { tune } from './core/tune.js';
import * as chatgpt from './engines/chatgpt.js';
import * as openrouter from './engines/openrouter.js';
import { app as here, data, local, setup, newborn, save, like, likes, prefer, backdrop, backOf } from './core/setup.js';
import { moved, go as goTo, inside } from './core/spot.js';
import { size as sizeOf, clear as clearOut } from './core/carry.js';
import { Watch, sessions, canMeter } from './watch/index.js';
import { since } from './watch/since.js';
import { helpers } from './care/help.js';
import { Care, canCare, cleaned, reveal, open, settings, boot, pick, exe, launch } from './care/index.js';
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
// 새 방의 파일을 두는 폴더. 설정에서 고른 곳을 쓸 수 없으면 처음 자리를 쓴다.
const made0 = process.env.TAVEUNI_QUIET ? path.join(data, 'folders') : path.join(homedir(), 'Taveuni');
const made = () => { if (setup.made) try { fs.mkdirSync(setup.made, { recursive: true }); return setup.made; } catch {} return made0; };
const OWN = [here, data, local]; // 방이 일할 수 없는 폴더
const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
const { byId } = people;

const clients = new Set();
const MOVES = new Set(['item', 'person', 'desk', 'open', 'files', 'base', 'keep']); // 이 소식이 있으면 화면의 글을 다시 쓸지 살핀다.
const send = m => { const s = JSON.stringify(m); for (const c of clients) if (c.readyState === 1) c.send(s); if (MOVES.has(m.t)) penLater(); };

// ---- 방. 방마다 대화와 폴더를 따로 둔다. 비서의 방과 비공개 방에는 폴더가 없다.
// kind: home 비서, work 여럿이 일하는 방, direct 한 사람과의 대화, self 여러 페르소나와의 대화, mirror 페르소나를 만드는 방, guide 페르소나를 처음 알려 주는 방
// direct와 self는 몇 개든 둘 수 있고, title이 비면 상대의 이름으로 보인다.
const listFile = path.join(data, 'rooms.json');
const rooms = new Map();
let list = [];
try { list = JSON.parse(fs.readFileSync(listFile, 'utf8')); } catch {}
await seekGit(); // 프로젝트에서 AI마다 작업용 사본을 둘 수 있는지
const own = r => ['home', 'mirror', 'guide'].includes(r.kind); // 앱이 두는 방
const hidden = r => ['self', 'mirror', 'guide'].includes(r.kind) || byId[r.team[0]]?.kind === 'self'; // 직원과 비서에게 보이지 않는 방
const bin = new Map(); // 삭제한 방. gone은 삭제한 때이고, 30일 동안 되돌릴 수 있다.
const meta = ({ id, kind, name, title, folder, team, away, wide, shy, left }) => ({ id, kind, name, folder, team: [...team], away: !!away, ...(title && { title }), ...(wide && { wide }), ...(shy && { shy }), ...(left?.length && { left }) });
const keepList = () => { put(listFile, JSON.stringify([...[...rooms.values()].filter(r => !own(r) && (r.kind === 'work' || !r.id.startsWith('c-') || r.room.items.length)).map(meta), ...bin.values()])); };

// wide: 원래 있던 프로젝트 폴더에서 일하는 방. 폴더가 사라졌어도 대화는 볼 수 있게 연다.
function openRoom({ id, kind = 'work', name, title, folder, team, away, wide, shy, left, ...more }) {
  team = team.filter(x => byId[x]);
  const dir = path.join(data, id);
  fs.mkdirSync(dir, { recursive: true });
  let lost = wide && !fs.existsSync(folder); if (!wide) try { fs.mkdirSync(folder, { recursive: true }); } catch { lost = true; }
  const at = lost ? path.join(dir, 'desk') : folder; if (lost) fs.mkdirSync(at, { recursive: true });
  const files = new Files(at, path.join(dir, 'changes.json'), !!wide && !lost);
  const r = { id, kind, name, title, folder, team, away, wide, shy, left, lost, files };
  if (kind === 'work' && !lost) more.work = new Work({ id, files, tell: () => r.room?.tellWork() });
  if (wide) more.before = who => (byId[who].tools.includes('read') ? about(r) : '');
  r.room = new Room({ dir, files, team, send: m => { if (r.shut) return; send({ ...m, room: id }); if (m.t === 'item') { if (m.item.kind === 'say' && ['direct', 'self'].includes(kind) && r.room.items.length === 1) begun(r, m.item.text); tidings(r, m.item); if (m.item.kind === 'reply' && m.item.state === 'done') after(r, m.item.who); } }, papers: it => papersOf(id, it), ...more });
  if (['direct', 'self'].includes(kind)) Object.defineProperty(r, 'name', { enumerable: true, get: () => r.title || (kind === 'direct' ? byId[team[0]].name : r.room.items.length ? tr`내 페르소나` : tr`새 대화`) });
  // 방 밖에서 파일을 고쳐도 결과 화면이 따라오게 한다. 파일을 다루지 않는 대화는 지켜볼 것이 없다.
  let seen;
  const moved = async () => { if (wide) await state(r); await r.room.filesChanged(); };
  if (kind === 'work' || !path.normalize(at).startsWith(dir + path.sep)) r.eye = fs.watch(at, { recursive: true }, (_, f) => { if (wide && f && /(^|[\\/])(\.[^\\/]*|node_modules|dist|build|target|__pycache__)([\\/]|$)/.test(f) && !/^\.git[\\/](HEAD|index)$/.test(f)) return; clearTimeout(seen); seen = setTimeout(moved, wide ? 1500 : 200); }).on('error', () => {});
  if (wide && !lost) moved();
  rooms.set(id, r);
  return r;
}
// 답이 끝난 뒤에 할 일. 새 모델이 처음 답했으면 그 사람의 기억을 다듬고, 가이드는 다음 순서로 넘어간다.
function after(r, id) {
  if (tour.step && r.kind === 'guide') { if (tour.step < 3) lead({ step: 3 }); }
  else if (tour.step === 4 && byId[id].kind === 'self') lead({ step: 0 });
  else tune(id, r.room, [...rooms.values()].map(x => x.room).filter(x => x.team.includes(id)));
}
// 처음 쓰는 사람에게 페르소나를 알려 주는 가이드. 1 소개, 2 물어보기, 3 내 페르소나 만들기, 4 첫 페르소나가 생김. 0이면 방이 없다.
let tour = { step: 0 };
function lead(t, again) {
  tour = t; save({ guide: t }); let r = rooms.get('guide');
  if (t.step && !r) r = openRoom({ id: 'guide', kind: 'guide', name: byId.guide.name, folder: path.join(data, 'guide', 'desk'), team: ['guide'], away: true });
  if (again) r?.room.empty();
  if (r && r.away !== !t.step) { r.away = !t.step; if (clients.size) send({ t: 'open', at: show(r) }); }
  if (clients.size) send({ t: 'guide', guide: t });
}
// 답이 오거나 승인할 것이 생겼는데 아무도 창을 보고 있지 않으면 컴퓨터의 알림으로 알린다. 비공개 방은 이름도 내용도 싣지 않는다.
const rung = new Set();
function tidings(r, i) {
  if (i?.kind !== 'reply' || i.chore || [...clients].some(c => c.at)) return;
  const ask = i.parts.find(p => p.state === 'open' && ['ask', 'plan', 'question', 'tidy', 'persona', 'run'].includes(p.t)), key = ask ? ask.id : i.state !== 'working' ? i.id : ''; if (!key || rung.has(key)) return;
  rung.add(key); if (rung.size > 400) rung.delete(rung.values().next().value); if (ask && !like('ask')) return; const who = byId[i.who]?.name ?? '';
  if (hidden(r)) return notify(`room ${r.id}`, 'Taveuni', ask ? tr`확인이 필요합니다.` : tr`답변이 왔습니다.`);
  notify(`room ${r.id}`, r.kind === 'work' ? `${who} (${r.name})` : who, ask ? (ask.t === 'question' ? tr`답변을 기다립니다.` : tr`승인을 기다립니다.`) : i.state === 'error' ? i.error : (i.parts.findLast(p => p.t === 'text')?.text ?? '').replace(/[*`#]/g, '').replace(/\s+/g, ' ').trim().slice(0, 160));
}
const show = r => ({ id: r.id, kind: r.kind, hidden: hidden(r), name: r.name, title: r.title ?? '', folder: r.folder, away: !!r.away, wide: !!r.wide, lost: !!r.lost, git: r.git ?? null, ...r.room.snapshot() });
// 프로젝트 폴더의 Git 상태는 화면에만 보이고, 어떤 Git 명령도 폴더를 바꾸지 않는다.
async function state(r) { const was = JSON.stringify(r.git); r.git = await git(r.folder); if (JSON.stringify(r.git) !== was) send({ t: 'git', room: r.id, git: r.git }); }
const about = r => { const g = guides(r.files.root); return tr`<folder>사용자의 프로젝트 “${path.basename(r.folder)}”. ${g.length ? tr`지침 파일: ${g.join(', ')}` : tr`지침 파일 없음`}${r.git ? tr`. Git 가지 ${r.git.branch}, 커밋하지 않은 파일 ${r.git.dirty}개` : ''}</folder>\n\n`; };
function newFolder(name) {
  const base = name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '').replace(/^[. ]+|[. ]+$/g, '') || 'room';
  const dir = made(); let folder = path.join(dir, base);
  for (let n = 2; fs.existsSync(folder); n++) folder = path.join(dir, `${base} ${n}`);
  return folder;
}
// 새 대화. 한 사람이면 direct, 페르소나 여럿이면 self다. 열어 두고 아직 말하지 않은 것이 있으면 그것을 쓴다.
// 파일을 다루는 직원과의 대화는 몇 개를 열어도 같은 폴더에서 이어진다.
const lately = r => { const i = r.room.items.at(-1); return i ? i.end ?? i.at : 0; };
function talk(ids, kinds = ['staff', 'critic', 'self']) {
  const team = order(ids), s = byId[team[0]], kind = team.length > 1 ? 'self' : 'direct';
  if (!team.length || team.some(x => !kinds.includes(byId[x].kind) || (kind === 'self' && byId[x].kind !== 'self'))) return null;
  const same = r => r.kind === kind && !r.away && !r.room.items.length && (kind === 'self' || r.team[0] === s.id);
  let r = [...rooms.values()].find(same);
  if (r) { if (kind === 'self') r.room.cast(team, true); }
  else {
    const id = `c-${randomUUID().slice(0, 8)}`, near = [...rooms.values(), ...bin.values()].find(x => x.kind === 'direct' && x.team[0] === s.id && fs.existsSync(x.folder));
    r = openRoom({ id, kind, team, folder: kind === 'direct' && s.tools.includes('read') ? near?.folder ?? newFolder(s.name) : path.join(data, id, 'desk') });
  }
  keepList(); send({ t: 'open', at: show(r) });
  return r;
}
// 한 사람과 마지막으로 나눈 대화. 없으면 새로 연다.
const direct = (who, kinds) => [...rooms.values()].filter(r => r.kind === 'direct' && r.team[0] === who && !r.away && !byId[who].gone && (!kinds || kinds.includes(byId[who].kind))).sort((a, b) => lately(b) - lately(a))[0] ?? talk([who], kinds);
// 첫 말에서 대화의 이름을 딴다.
function begun(r, text) { r.title ||= titled(String(text ?? '')); keepList(); send({ t: 'named', room: r.id, name: r.name, title: r.title }); }
const titled = text => { const t = text.split('\n').map(l => l.replace(/^[\s#>*-]+|[*`]/g, '').trim()).find(Boolean) ?? ''; return t.length > 40 ? `${t.slice(0, 40).replace(/\s+\S{0,12}$/, '')}…` : t; };

// ---- 삭제. 목록에서 빼고 대화 기록은 30일 동안 둔다. 프로젝트 폴더의 파일은 건드리지 않는다.
const KEPT = 30 * 864e5, binned = () => [...bin.values()].sort((a, b) => b.gone - a.gone).map(({ id, kind, name, title, team, gone }) => ({ id, kind, team, name: title || (kind === 'direct' ? byId[team[0]]?.name : name) || '', left: Math.max(1, Math.ceil((gone + KEPT - Date.now()) / 864e5)) }));
const tellBin = () => { keepList(); send({ t: 'binned', bin: binned() }); };
function dropRoom(r) { r.shut = true; r.eye?.close(); r.room.end(); rooms.delete(r.id); bin.set(r.id, { ...meta(r), gone: Date.now() }); send({ t: 'close', room: r.id }); tellBin(); tellNews(); }
function backRoom(id) { const m = bin.get(id); if (!m) return null; const { gone, ...was } = m; bin.delete(id); const r = openRoom({ ...was, away: false, shy: false }); tellBin(); send({ t: 'open', at: show(r) }); return r; }
function purge(id) {
  const m = bin.get(id); if (!m || !/^[\w-]+$/.test(id)) return;
  if (m.kind === 'work') new Work({ id, files: { root: m.folder }, tell() {} }).end();
  try { fs.rmSync(path.join(data, id), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) { return void console.error(e); }
  bin.delete(id); tellBin();
}
const sweep = () => { for (const m of [...bin.values()]) if (Date.now() - m.gone > KEPT) purge(m.id); };

// ---- 사람. 카드를 고치면 그 사람이 있는 방에 모두 알린다.
const wearFile = path.join(data, 'look.json');
let wear = { all: 'g', who: {} };
try { const l = JSON.parse(fs.readFileSync(wearFile, 'utf8')); wear = { all: l.all === 't' ? 't' : 'g', who: Object.fromEntries(Object.entries(l.who ?? {}).filter(([, k]) => k === 'g' || k === 't')) }; } catch {}
const faces = () => ({ t: 'cards', cards: people.cards().map(c => (c.id === 'sec' && home.people.sec ? { ...c, model: home.people.sec.model, effort: home.people.sec.effort } : c)), seats: people.seats(), lost: people.lost(), look: wear, voices: voice.list() });
people.load(path.join(data, 'people.json'), (id, keys) => {
  const s = byId[id], patch = keys.some(k => ['engine', 'model', 'effort'].includes(k)) ? { model: s.model, effort: s.effort } : {};
  for (const r of rooms.values()) r.room.refresh(id, patch);
  send(faces()); // 비서의 모델은 방의 것을 보이므로 방을 먼저 고친다
  // 지운 직원은 방에서도 빠진다.
  // 혼자 있던 방이면 방을 보관하고, 되돌리면 함께 꺼낸다(shy).
  if (['staff', 'critic', 'self'].includes(s.kind) && keys.includes('gone')) for (const r of rooms.values()) {
    if (own(r)) continue; const in1 = r.room.team.includes(id), rest = r.room.team.filter(x => x !== id);
    if (s.gone && in1) { if (rest.length) { r.left = [...(r.left ?? []), id]; r.room.cast(rest); } else if (r.away) continue; else r.away = r.shy = true; }
    else if (!s.gone && in1 && r.shy) r.away = r.shy = false;
    else if (!s.gone && r.left?.includes(id)) { r.left = r.left.filter(x => x !== id); r.room.cast(order([...r.room.team, id])); }
    else continue;
    keepList(); send({ t: 'open', at: show(r) });
  }
  if (s.kind === 'self' && tour.step && keys.includes('id')) lead({ step: 4, who: id });
  if (keys.includes('name')) for (const r of rooms.values()) if (r.kind === 'direct' && r.team[0] === id) send({ t: 'named', room: r.id, name: r.name });
});
const selves = () => people.all().filter(s => s.kind === 'self').map(s => s.id);

// 사용자의 할 일과 결정 문서. 폴더를 연결했을 때만 읽고 쓴다.
const base = new Base(path.join(data, 'base.json'), () => send({ t: 'base', base: base.view() }));
const desk = new Desk(path.join(data, 'desk.json'), () => send({ t: 'desk', notes: desk.notes }), base);
// 알림. 화면에 띄우고, 창이 뒤에 있으면 컴퓨터의 알림으로도 알린다. 방해 금지 시간에는 띄우지 않는다.
const hush = () => { const m = like('quiet').match(/^(\d\d):(\d\d)-(\d\d):(\d\d)$/); if (!m) return false; const d = new Date(), n = d.getHours() * 60 + d.getMinutes(), a = m[1] * 60 + +m[2], b = m[3] * 60 + +m[4]; return a <= b ? n >= a && n < b : n >= a || n < b; };
// 온 알림은 꺼 두었거나 놓쳤어도 나중에 볼 수 있게 서른 개까지 이 컴퓨터에 남긴다.
const newsFile = path.join(data, 'news.json'); let news = { list: [], seen: 0 };
try { const n = JSON.parse(fs.readFileSync(newsFile, 'utf8')); if (Array.isArray(n.list)) news = { list: n.list.filter(x => typeof x?.id === 'string' && x.at > 0).slice(0, 30), seen: Number(n.seen) || 0 }; } catch {}
const newsNow = () => ({ ...news, list: news.list.filter(n => { const r = n.id.startsWith('room ') && rooms.get(n.id.slice(5)); return !n.id.startsWith('room ') || (r && !r.away); }) }), tellNews = () => { put(newsFile, JSON.stringify(news)); send({ t: 'alerts', alerts: newsNow() }); };
const notify = (id, title, text) => { news.list = [{ id, title: String(title).slice(0, 80), text: String(text).slice(0, 200), at: Date.now() }, ...news.list].slice(0, 30); tellNews(); if (like('ring') && !hush()) alarm.say(id, title, text); };
const still = !!process.env.TAVEUNI_QUIET;
const cal = new Cal({ dir: path.join(data, 'cal'), still, moved: v => { send({ t: 'cal', cal: v }); shell.moved(); }, ring: l => { send({ t: 'due', notes: l.map(e => ({ text: e.title, at: e.at, all: e.all })) }); for (const e of l.slice(0, 3)) notify('cal', e.title, e.all ? new Date(e.at).toLocaleDateString(place) : new Date(e.at).toLocaleString(place, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })); } });
// 비서가 아는 방. 비공개 방은 있다는 것도 알리지 않는다.
const others = () => [...rooms.values()].filter(r => r.kind !== 'home' && !r.away && !hidden(r));
const reach = id => others().find(r => r.id === id) ?? (byId[id.replace(/^d-/, '')] ? direct(id.replace(/^d-/, ''), ['staff', 'critic']) : null);
// 컴퓨터를 지켜보고 돌보는 것. 비서도 같은 것을 쓴다.
const watch = new Watch(here), care = new Care({ data, local, send, watch, mine: () => [...OWN, made(), ...(base.folder ? [base.folder] : [])] });
if (canCare) watch.care = care;
// 비서가 먼저 보내는 메시지. 비서가 보아도 되는 것만 넘긴다.
let first1 = Number.isInteger(setup.start) ? setup.start : newborn ? 1 : 0; if (first1 && setup.start !== first1) save({ start: first1 }); // 처음 설정을 어디까지 했는지. 0이면 마쳤다
const viewed = new Map(), born = Date.now(), choose = (k, v) => { if (prefer(k, v)) send({ t: 'likes', likes: likes() }); };
const ahead = new Ahead({
  file: path.join(data, 'ahead.json'), like, hush, tell: (text, why) => home.first('sec', text, why),
  write: async (system, text) => { const e = engines[byId.sec.engine]; let got = ''; for await (const x of e.write({ cwd: home.files.root, model: home.people.sec.model, system, text, stop: new AbortController() })) got += x; tally(byId.sec.engine); return got; },
  ctx: now => {
    const day = ymd(new Date(now)), a = new Date(now).setHours(0, 0, 0, 0), look = like('secal'), ev = look ? cal.range(a, a + 1728e5).filter(e => e.kind === 'event') : [], next = ev.filter(e => e.at >= a + 864e5), here1 = r => [...clients].some(c => c.at === r.id), says = home.log.filter(l => l.from === 'me' && !l.via);
    const waits = others().flatMap(r => { const who = id => (r.kind === 'work' ? tr`‘${r.name}’ 프로젝트의 ${byId[id].name}` : tr`일대일 대화의 ${byId[id].name}`);
      return [...[...r.room.asks.values()].filter(x => byId[x.who]?.kind !== 'self').map(x => ({ id: x.id, text: `${who(x.who)}: ${{ ask: tr`저장 승인을 기다림`, plan: tr`계획 확인을 기다림`, question: tr`질문의 답을 기다림`, run: tr`명령 실행 승인을 기다림` }[x.part.t]}` })),
        ...(here1(r) ? [] : r.room.items.filter(i => i.kind === 'reply' && !i.chore && i.state === 'done' && byId[i.who]?.kind !== 'self' && i.end > Math.max(born, viewed.get(r.id) ?? 0)).slice(-3).map(i => ({ id: i.id, at: i.end, text: `${who(i.who)}: ${tr`답을 마쳤고 사용자가 아직 읽지 않음`}` })))]; });
    const todos = [...desk.notes.filter(n => !n.done && n.at && ymd(new Date(n.at)) <= day).map(n => n.text), ...(look ? cal.todos().filter(e => !e.done && !e.loose && e.day <= day).map(e => e.title) : [])].slice(0, 12);
    const s = desk.scene(others(), home, [], keeper?.S.list.filter(x => x.urgent), undefined, look ? ev.filter(e => e.at < a + 864e5) : null);
    return { ready: engines[byId.sec.engine].gate() !== 'off' && !home.busy, talking: home.busy, events: ev, waits, todos, said: home.items.findLast(i => i.kind === 'say')?.at ?? 0,
      talk: says.length ? [tr`비서와 나눈 대화\n${home.log.slice(-30).map(l => `${l.from === 'me' ? tr`사용자` : tr`비서`}: ${String(l.text).slice(0, 600)}`).join('\n')}`] : [],
      sent: home.items.filter(i => i.first).slice(-4).map(i => i.parts[0]?.text ?? ''), scene: s.text + (look ? `\n\n${tr`내일 일정`}: ${next.length ? next.slice(0, 8).map(e => `${e.all ? tr`종일` : new Date(e.at).toLocaleTimeString(place, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })} ${e.title}`).join(', ') : tr`없음`}` : '') };
  },
});
openRoom({ id: 'home', kind: 'home', name: tr`내 비서`, folder: path.join(data, 'home', 'desk'), team: ['sec'], before: () => desk.state(others()) + (pen.last ? tr`<screen>첫 화면 맨 위에 네가 쓴 글: ${pen.last.replace(/\n/g, ' ')}</screen>\n\n` : ''), extra: [...desk.tools(reach, () => rooms.get('home').room.log.filter(l => l.from === 'me').map(l => l.text)), ...calTools(cal, () => like('secal')), ahead.tool(choose), ...(canCare ? helpers(care, watch, () => keeper) : [])] });
const self = new Self(path.join(data, 'mirror'), () => send({ t: 'records', records: self.view() }));
// 페르소나도 넣은 글도 없으면 처음 쓰는 사람이다. 첫 페르소나까지 만든 사람에게는 다시 나오지 않는다.
tour = setup.guide ?? { step: people.all().some(s => s.kind === 'self') || self.view().length ? 0 : 1 }; if (tour.step === 4) tour = { step: 0 };
lead(tour);
openRoom({ id: 'mirror', kind: 'mirror', name: tr`페르소나 만들기`, folder: path.join(data, 'mirror', 'desk'), team: ['mirror'], before: () => self.state(), extra: self.tools() });
// 페르소나가 모두 한 방에 있던 때의 대화는 다른 대화처럼 목록에 넣는다.
if (!list.some(r => r.id === 'self') && fs.existsSync(path.join(data, 'self', 'room.json')) && selves().length) { try { if (JSON.parse(fs.readFileSync(path.join(data, 'self', 'room.json'), 'utf8')).items?.length) list.push({ id: 'self', kind: 'self', folder: path.join(data, 'self', 'desk'), team: selves() }); } catch {} }
for (const r of list) if (r.gone) bin.set(r.id, r); else if (r.kind !== 'direct' || byId[r.team[0]]) openRoom(r);
sweep(); setInterval(sweep, 36e5).unref();
setInterval(() => { const due = desk.due(); if (due.length) { send({ t: 'due', notes: due }); for (const n of due.slice(0, 3)) notify('desk', n.text, ''); } morning(); penLater(); if (!still || process.env.TAVEUNI_QUIET === 'ahead') ahead.tick(); if ([...clients].some(c => c.at === 'home' || c.sess)) tellSessions(); }, 5000).unref();
// 이 PC에서 돌아가는 다른 세션. 이름과 일하는지, 언제부터인지만 보인다.
let told = '';
function tellSessions(back) { const list = sessions([...OWN, made0, made()]), s = JSON.stringify(list); if (back) return back({ t: 'sessions', list }); if (s !== told) { told = s; send({ t: 'sessions', list }); } }

// ---- 컴퓨터를 계속 돌보기. 시험할 때(TAVEUNI_QUIET)는 스스로 살피지 않고 알림도 띄우지 않는다.
const keeper = canCare ? new Keeper({ data, send, care, watch, still, free: () => ['own', 'local'].includes(engines[byId.sec.engine].gate()), write: (system, text) => engines[byId.sec.engine].write({ cwd: rooms.get('home').room.files.root, model: rooms.get('home').room.people.sec.model, system, text, stop: new AbortController() }) }) : null;
if (keeper) { care.moved = () => send(keeper.view()); care.renewed = () => { keeper.newer(); keeper.keep(); }; } // 한 일이 늘면 쌓인 기록과 제안도 바로 바뀐다
let last = false, anew = false; // 하던 일이 끝나면 끈다, 다시 켠다
const alarm = { say: (...a) => shell.say(...a) }, quit = () => { last = true; busy() ? alarm.say('', tr`작업 중`, tr`작업이 끝나면 종료됩니다.`) : leave(); };
// 앱의 이름표. 저장소 주소와 문의할 곳은 package.json 한 곳에만 적는다.
const about1 = JSON.parse(fs.readFileSync(path.join(here, 'package.json'), 'utf8'));
const update = new Update({ app: here, version: about1.version, home: about1.homepage, open: process.env.TAVEUNI_OPEN, dir: path.join(local, 'update'), how: () => like('update'), free: () => !busy(), moved: () => send({ t: 'app', app: app1() }), tell: v => notify('update', `Taveuni ${v}`, tr`업데이트할 수 있습니다.`), leave: () => leave() });
let moving = false, shifted = !moved ? '' : moved.why ? tr`옮기지 못해 원래 위치를 계속 사용합니다.` : [tr`저장 위치를 바꿨습니다.`, moved.left && tr`원래 폴더에 지우지 못한 파일이 남아 있습니다.`].filter(Boolean).join(' '); // 옮기는 중인지, 켜면서 옮긴 결과
const app1 = () => ({ version: about1.version, home: about1.homepage, mail: about1.bugs?.email ?? '', data, data0: data === local, rooms: made(), rooms0: !setup.made, moving, update: update.view() });
// 창과 알림 영역을 맡은 프로그램이 볼 것
const shell = new Shell(() => ({ widget: like('widget'), span: like('span'), glass: like('glass'), roll: like('roll'), roof: like('roof'), size: like('size'), hot: like('hot'), icon: like(wear.all === 't' ? 'icont' : 'icon'), look: wear.who.sec ?? wear.all, lang: like('lang'), words: { open: tr`열기`, widget: tr`바탕화면 위젯`, roll: tr`바탕화면 캐릭터`, quit: tr`Taveuni 끄기` } }));
const power = new Power({ exe, tell: () => send({ t: 'power', plan: power.view() }), warn: how => { send({ t: 'warn', how }); alarm.say('power', { off: tr`1분 뒤 컴퓨터가 꺼집니다`, again: tr`1분 뒤 다시 시작합니다`, sleep: tr`1분 뒤 절전 모드로 들어갑니다` }[how], ''); }, ...(still && { run: () => {} }) });
const names = finder(exe, local); let seen = new Set(); // 찾은 것만 열 수 있다
function rise() {
  if (!keeper) return; keeper.begin(); if (still) return;
  keeper.alarm = { say: notify };
}

// ---- AI가 쓰는 화면의 글. 지금 보고 있는 자리만 쓴다.
const home = rooms.get('home').room;
const pen = new Pen({ file: path.join(data, 'pen.json'), cwd: home.files.root, send, explain: (e, p, engine) => home.explain(e, p, engine) });
let penTimer, linking = null;
function penLater() { penTimer ??= setTimeout(() => { penTimer = null; penNow(); }, 120); }
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today1 = () => { const a = new Date().setHours(0, 0, 0, 0); return cal.range(a, a + 864e5).filter(e => e.kind === 'event'); };
function penNow() {
  if (!like('brief') || first1) return; // 처음 설정을 하는 동안에는 쓰지 않는다
  const looking = [...clients].findLast(c => c.at === 'home'), sec = home.people.sec;
  if (looking && ['own', 'local'].includes(engines[byId.sec.engine].gate())) { // 키로 쓰면 요금이 붙으니, 시키지 않은 글은 쓰지 않는다.
    const s = desk.scene(others(), home, looking.fresh, keeper?.S.list.filter(s => s.urgent), like('topic'), like('secal') && like('topic').includes('cal') ? today1() : null);
    pen.want({ ...s, engine: byId.sec.engine, model: sec.model, hold: home.busy, how: [like('tone'), like('brief')] });
  }
}
// 정한 시각에 오늘 일정과 할 일을 하루 한 번 알린다. 두 시간이 지나 켜졌으면 그날은 넘어간다. AI를 쓰지 않는다.
function morning(now = new Date()) {
  if (ahead.has('day')) return; const t = like('morning'), d = ymd(now), late = now - new Date(`${d}T${t}`); if (!t || setup.rang === d || !(late >= 0 && late < 72e5)) return; save({ rang: d });
  const l = today1(), n = desk.notes.filter(x => !x.done && (!x.at || ymd(new Date(x.at)) <= d)).length + cal.todos().filter(e => !e.done && (e.loose || e.day <= d)).length + (base.folder ? base.todo().reduce((a, g) => a + g.items.filter(i => !i.done).length, 0) : 0);
  notify('room home', now.toLocaleDateString(place, { month: 'long', day: 'numeric', weekday: 'long' }), [l.length ? l.slice(0, 3).map(e => `${e.all ? tr`종일` : new Date(e.at).toLocaleTimeString(place, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })} ${e.title}`).join(', ') + (l.length > 3 ? tr` 외 ${l.length - 3}개` : '') : tr`일정 없음`, tr`할 일 ${n}개`].join('\n'));
}

// ---- 화면
const pub = path.join(here, 'public');
// 켤 때 읽어 둔 화면만 내보낸다. 켜 둔 동안 파일이 바뀌어도 화면과 서버가 어긋나지 않는다.
// 캐릭터 그림은 화면이 찾을 때 읽는다. 이름에 판 번호가 붙어 있어 다른 판의 그림과 섞이지 않는다.
const PICS = /^(cast|mix)\//, texts = { 'index.html': sheet, 'plain.html': sheet, 'widget.html': sheet, 'pointer.js': s => s.replace(/'([^'\n]*[가-힣][^'\n]*)'/g, (_, s) => JSON.stringify(word(s))) };
const files = new Map(fs.readdirSync(pub, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => path.join(f.parentPath, f.name)).map(f => [path.relative(pub, f).replaceAll('\\', '/'), f]).map(([f, at]) => [f, PICS.test(f) ? at : texts[f] ? Buffer.from(texts[f](fs.readFileSync(at, 'utf8'))) : fs.readFileSync(at)]));
files.set('words.json', Buffer.from(JSON.stringify(book)));
const build = hash([...files.values()].map(String).join(''));
const pointer = String(files.get('pointer.js'));
const SEE = randomUUID(); // 결과 화면의 주소에 넣는 열쇠. 켤 때마다 바뀌어 다른 웹 페이지는 프로젝트의 파일을 부르지 못한다.
const IMAGES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

// 로그인 화면을 브라우저에서 연다. 주소가 길어 잘리지 않게, 짧은 주소를 열고 거기서 넘긴다.
const unhook = () => { linking.abort(); chatgpt.cancel(); openrouter.cancel(); };
const lefts = new Map(); let going = null, ended1 = null;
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
  // 브라우저에 보이는 한 장짜리 화면. 주소에 남은 로그인 코드는 다른 주소로 옮겨 지우고, 앱의 창을 앞으로 부른다.
  const plain1 = (code, title, body, to, go) => end(code, 'text/html', String(files.get('plain.html')).replace(/\{(title|body|to|go)\}/g, (_, k) => ({ title, body, to, go })[k].replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)), { 'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'", 'referrer-policy': 'no-referrer' });
  const told1 = name => why => { ended1 = { name, why }; if (!why && shell.on) shell.job({ do: 'open', at: '' }); end(302, 'text/plain', '', { location: '/auth/done', 'referrer-policy': 'no-referrer' }); }, q1 = () => new URL(req.url, 'http://x').searchParams;
  if (url === '/auth/done') return ended1?.why ? plain1(200, tr`${ended1.name}에 연결하지 못했습니다`, ended1.why, '/auth/back', tr`Taveuni로 돌아가기`) : plain1(200, ended1 ? tr`${ended1.name} 연결됨` : 'Taveuni', tr`이 탭은 닫아도 됩니다.`, '/auth/back', tr`Taveuni로 돌아가기`);
  if (url === '/auth/back') { if (!shell.on) return end(302, 'text/plain', '', { location: '/' }); shell.job({ do: 'open', at: '' }); return end(204, 'text/plain', ''); }
  if (going && url === `/auth/go/${going.id}`) { const to = going.to; going = null; return end(302, 'text/plain', '', { location: to, 'referrer-policy': 'no-referrer' }); }
  if (url === '/auth/callback') return void chatgpt.finish(q1()).then(told1('ChatGPT'));
  if (url === '/auth/openrouter') return void openrouter.finish(q1()).then(told1('OpenRouter'));
  if (url === '/auth') return void cal.logged(q1()).then(why => { send({ t: 'joined', why }); told1(tr`캘린더`)(why); });
  const page = url === '/' ? 'index.html' : url === '/widget' ? 'widget.html' : url.slice(1);
  if (files.has(page)) {
    let paper = files.get(page); if (typeof paper === 'string') try { paper = fs.readFileSync(paper); } catch { return end(404, 'text/plain', ''); }
    return end(200, typeOf(page), paper, {
      ...(PICS.test(page) && { 'cache-control': 'max-age=31536000, immutable' }),
      'content-security-policy': `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src blob:; connect-src 'self' ws://127.0.0.1:${port} ws://localhost:${port}; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
    });
  }
  const pic = url.match(/^\/icon\/([0-9a-f]{16})\.png$/);
  if (pic) { try { return end(200, 'image/png', fs.readFileSync(path.join(local, 'icons', `${pic[1]}.png`)), { 'cache-control': 'max-age=86400' }); } catch { return end(404, 'text/plain', ''); } }
  const back1 = url.match(/^\/back\/([\da-f]{12})\.jpg$/), paper1 = back1 && backOf(back1[1]);
  if (back1) return paper1 ? end(200, 'image/jpeg', paper1, { 'cache-control': 'max-age=31536000, immutable' }) : end(404, 'text/plain', '');
  const shot = url.match(/^\/img\/([\w-]+)\/([\w-]+\.(?:jpg|png|webp|gif))$/);
  if (shot && rooms.has(shot[1])) {
    try { return end(200, typeOf(shot[2]), fs.readFileSync(path.join(data, shot[1], 'img', shot[2]))); } catch { return end(404, 'text/plain', ''); }
  }
  // 결과 화면. 직원이 만든 페이지는 앱과 다른 출처로 취급되어 방을 조작하지 못한다.
  const see = url.startsWith(`/see/${SEE}/`) && url.slice(SEE.length + 6).match(/^([\w-]+)\/(?:~([\w-]+)\/)?(.+)$/), r = see && rooms.get(see[1]);
  if (r && !own(r)) {
    const at = r.files.inside(see[3]);
    const type = at && typeOf(at.rel);
    // ~ 뒤는 아직 승인하지 않은 저장이거나, 합치지 않은 사본을 가진 멤버다
    const a = see[2] && r.room.asks.get(see[2]), plan = a?.plan, copy = r.room.work?.files(a ? a.who : see[2]);
    if (!type || shut(at.rel)) return end(404, 'text/plain', '');
    let body;
    if (plan?.file === at.rel) body = Buffer.from(plan.after);
    else try { body = fs.readFileSync(copy?.inside(at.rel)?.abs ?? at.abs); } catch { return end(404, 'text/plain', ''); }
    const from = hosts.map(h => `http://${h}`).join(' ');
    if (type === 'text/html') body = Buffer.concat([body, Buffer.from(`\n<script>${pointer}</script>`)]);
    // 떼어 놓은 페이지가 나눠 둔 스크립트와 글꼴을 부르게 한다. 내용을 글로 읽어 가는 요청에는 열지 않는다.
    const part = ['script', 'font', 'json', 'style'].includes(req.headers['sec-fetch-dest']) && { 'access-control-allow-origin': '*' };
    return end(200, type, body, { ...part, 'content-security-policy': `sandbox allow-scripts; default-src ${from} 'unsafe-inline' data: blob:; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'` });
  }
  if (/text\/html/.test(req.headers.accept ?? '') && req.headers['sec-fetch-dest'] !== 'iframe') return plain1(404, tr`페이지를 찾을 수 없습니다`, tr`주소를 다시 확인하세요.`, '/', tr`첫 화면으로`);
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
    r.room.say(to, text, { pin, images, papers, flow: m.flow === true });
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
  stop: (m, { room }) => (m.who === 'all' ? room.hush() : room.stop(m.who)),
  // 도는 명령 하나 멈추기, 계속 허용한 명령 빼기
  halt: (m, { room }) => room.halt(str(m.id, 40)),
  unokay(m, { room }) { if (room.okay.delete(String(m.command))) { room.keep(); room.tellWork(); } },
  // 사본의 변경. by는 고친 멤버이고, 프로젝트에서 뺀 뒤에도 변경은 남아 있다.
  async merge(m, { room }, back) { if (room.work?.has(m.by)) back({ t: 'merged', by: m.by, ...await room.merge(m.by, list1(m.files)) }); },
  async toss(m, { room }, back) { if (room.work?.has(m.by)) back({ t: 'dropped', by: m.by, ...await room.work.drop(m.by, list1(m.files)) }); },
  untoss: (m, { room }) => room.work?.undrop(str(m.undo, 40)),
  async untangle(m, { room, team }, back) { if (!room.work?.has(m.by)) return; if (!team.includes(m.by)) return back({ t: 'problem', text: tr`프로젝트에 다시 초대한 뒤에 맡길 수 있습니다.` }); await room.untangle(m.by, list1(m.files)); },
  async delta(m, { room }, back) { if (room.work?.has(m.by)) back({ t: 'delta', by: m.by, file: m.file, id: m.id, diff: await room.work.delta1(m.by, String(m.file)) }); },
  async set(m, { room }) { await room.set(m.who, m); if (room === home && m.who === 'sec' && (m.model || m.effort)) { const { model, effort } = home.people.sec; people.update('sec', { model, effort }, true); send(faces()); } },
  compact: (m, { room }, back) => room.compact(m.who) ?? (room.people[m.who].reply ? 0 : back({ t: 'problem', text: tr`요약할 대화가 없습니다.` })),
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
    const name = str(m.name, 60).replace(/\s+/g, ' ');
    if (!name || name === r.name || own(r)) return;
    if (r.kind === 'work') r.name = name; else r.title = name;
    keepList();
    send({ t: 'named', room: r.id, name: r.name, title: r.title });
    penLater();
  },
  team(m, r, back) {
    const self = r.kind === 'self', who = order(m.team).filter(x => !self || byId[x].kind === 'self');
    if (!who.length || !['work', 'self'].includes(r.kind)) return back({ t: 'problem', text: self ? tr`페르소나를 한 명 이상 골라야 합니다.` : tr`프로젝트에는 멤버가 한 명 이상 있어야 합니다.` });
    const no = r.room.cast(who, self && !r.room.items.length);
    if (no) return back({ t: 'problem', text: no });
    keepList();
    send({ t: 'open', at: show(r) });
  },
  // 방을 목록에서 치우거나 다시 꺼낸다. 폴더와 대화는 지우지 않는다.
  away(m, r, back) {
    if (own(r)) return;
    if (m.away && r.room.busy) return back({ t: 'problem', text: tr`작업 중에는 보관할 수 없습니다.` });
    if (!m.away && r.room.team.every(x => byId[x].gone)) { back({ t: 'open', at: show(r) }); return back({ t: 'problem', text: tr`멤버를 먼저 되돌려야 열 수 있습니다.` }); }
    r.away = m.away === true; r.shy = false;
    keepList();
    send({ t: 'open', at: show(r) });
  },
  erase(m, r, back) {
    if (own(r)) return;
    if (r.room.busy) return back({ t: 'problem', text: tr`작업 중에는 삭제할 수 없습니다.` });
    dropRoom(r);
  },
};
// 여럿이 일하는 방에는 직원, 비평가, 페르소나를 부른다. 페르소나는 뒤에 둔다. 카드와 기록은 방에 부른 뒤에도 다른 멤버에게 보이지 않는다.
const order = ids => [['staff', 'critic'], ['self']].flatMap(k => people.all().filter(s => k.includes(s.kind) && ids?.includes?.(s.id)).map(s => s.id));
// 저장 위치로 쓸 수 있는지 본다. data는 고른 폴더 안의 ‘Taveuni Data’에, rooms는 고른 폴더에 둔다. dir이 비면 처음 자리다.
// { to, how } 또는 { why }. 대화와 AI 연결 정보가 밖으로 올라가거나 직원에게 보이지 않게, 클라우드 폴더와 방의 폴더에는 두지 않는다.
function aim(dir, what) {
  const near = (a, b) => within(a, b) || within(b, a), no = tr`이 폴더에는 저장할 수 없습니다.`, now = what === 'rooms' ? made() : data; let to = what === 'rooms' ? made0 : local;
  if (dir) {
    const c = check(dir, [], true); if (c.error) return { why: c.error }; const root = !!check(c.dir, []).error;
    to = what === 'rooms' ? (root ? path.join(c.dir, 'Taveuni') : c.dir) : path.basename(c.dir) === 'Taveuni Data' || inside(c.dir) === 'ours' ? c.dir : path.join(c.dir, 'Taveuni Data');
    if (what === 'rooms' ? OWN.some(d => near(to, d)) : near(to, here) || [made(), made0, base.folder, ...[...rooms.values()].map(r => r.folder).filter(f => !within(f, data))].some(d => d && near(to, d))) return { why: no };
    if (what !== 'rooms' && shelves().some(s => within(to, s.dir))) return { why: tr`클라우드 폴더에는 저장할 수 없습니다.` };
  }
  if (!path.relative(to, now)) return { why: tr`이미 사용 중인 폴더입니다.` };
  if (what === 'rooms') return { to };
  const has = inside(to); return has === 'full' ? { why: tr`비어 있는 폴더를 고르세요.` } : { to, how: has ? 'use' : 'move' };
}
const anywhere = {
  // 저장 위치 바꾸기. ask면 어떻게 되는지만 알린다.
  async spot(m, back) {
    const what = m.what === 'rooms' ? 'rooms' : 'data', dir = str(m.dir, 400), a = aim(dir, what); if (a.why) return back({ t: 'problem', text: a.why });
    if (what === 'rooms') { try { fs.mkdirSync(a.to, { recursive: true }); fs.accessSync(a.to, fs.constants.W_OK); } catch { return back({ t: 'problem', text: tr`이 폴더에는 저장할 수 없습니다.` }); } save({ made: dir ? a.to : undefined }); send({ t: 'app', app: app1() }); return back({ t: 'say', text: tr`새로 만드는 프로젝트와 대화부터 적용됩니다.` }); }
    if (moving) return; if (m.ask) return back({ t: 'spot', dir, from: data, ...a });
    const was = fs.existsSync(a.to), set = v => { moving = v; send({ t: 'app', app: app1() }); }, fail = why => { set(false); if (a.how === 'move') try { clearOut(a.to, was ? a.to : ''); } catch {} back({ t: 'problem', text: why }); };
    set(true);
    if (a.how === 'move') {
      let why = ''; try { fs.mkdirSync(a.to, { recursive: true }); const s = fs.statfsSync(a.to); if (s.bavail * s.bsize < sizeOf(data) * 1.1 + 5e7) why = tr`저장 공간이 부족합니다.`; } catch { why = tr`이 폴더에는 저장할 수 없습니다.`; }
      why ||= await new Promise(r => { let e = ''; const c = spawn(process.execPath, [path.join(here, 'core', 'carry.js'), data, a.to, 'loose'], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] }); c.stderr.on('data', d => (e += d)); c.on('error', x => r(x.message)); c.on('close', n => r(n ? tr`옮기지 못했습니다. ${e.slice(-120)}` : '')); });
      if (why) return fail(why);
    }
    goTo(a.to, a.how); anew = true; if (busy()) send({ t: 'say', text: tr`작업이 끝나면 옮깁니다.` }); else again();
  },
  make(m, back) {
    const name = str(m.name, 40).replace(/\s+/g, ' '), who = order(m.team), at = m.folder ? check(str(m.folder, 400), OWN) : null;
    if (!name || !who.length) return back({ t: 'problem', text: tr`프로젝트 이름을 입력하고 멤버를 한 명 이상 선택하세요.` });
    if (at?.error) return back({ t: 'problem', text: at.error });
    const r = openRoom({ id: `r${Date.now().toString(36)}`, name, folder: at?.dir ?? newFolder(name), team: who, wide: !!at });
    keepList();
    send({ t: 'open', at: show(r) });
    back({ t: 'made', id: r.id });
  },
  // 폴더 고르기. 이름만 보이고 파일은 열지 않는다.
  browse(m, back) { const l = browse(str(m.dir, 400)); const how = ['data', 'rooms'].includes(m.how) ? m.how : '', c = !l.dir ? {} : how ? aim(l.dir, how) : check(l.dir, OWN); back({ t: 'browse', ...l, ok: !!l.dir && !(c.error ?? c.why), why: c.error ?? c.why ?? '', to: c.to ?? '', projects: base.projects(), made: made() }); },
  // 할 일과 결정 문서
  link(m, back) { const c = m.dir ? check(str(m.dir, 400), OWN) : { dir: '' }; if (c.error) return back({ t: 'problem', text: c.error }); base.link(c.dir); },
  todo(m, back) {
    const id = str(m.id, 40), text = str(m.text, 1000), r = m.op === 'add' ? base.add(text, str(m.group, 200)) : m.op === 'change' ? base.change(id, text) : m.op === 'finish' ? base.finish(id) : null;
    if (r) back(r.error ? { t: 'problem', text: r.error } : { t: 'wrote', did: m.op, text: r.text, undo: r.undo });
  },
  decide(m, back) { const r = base.decide({ what: str(m.what, 2000), quote: str(m.quote, 2000), by: str(m.by, 40), note: str(m.note, 2000) }); back(r.error ? { t: 'problem', text: r.error } : { t: 'wrote', did: 'decide', text: r.text, undo: r.undo }); },
  undo(m, back) { const id = str(m.id, 40), no = cal.undos.has(id) ? cal.undo(id) : people.learned(id) ? people.unlearn(id) : base.undo(id); back(no ? { t: 'problem', text: no } : { t: 'undone' }); },
  sessions: (m, back) => tellSessions(back),
  pane(m, back, ws) { if (!!m.pc !== !!ws.pc && (ws.pc = !!m.pc)) pulse().then(back); },
  like(m) { if (!prefer(str(m.k, 20), m.v)) return; if (m.k === 'ahead' && m.v) prefer('aheads', OFTEN[m.v].topics); send({ t: 'likes', likes: likes() }); shell.moved(); if (m.k === 'lang') { anew = true; if (busy()) send({ t: 'say', text: tr`작업이 끝나면 적용됩니다.` }); else again(); } if (m.k === 'company' || m.k === 'me') for (const r of rooms.values()) r.room.renew();
    if (m.k === 'hand') people.rearm('sec'); if (['tone', 'long', 'hand'].includes(m.k)) rooms.get('home').room.renew(); if (['tone', 'brief', 'topic', 'secal'].includes(m.k)) penLater(); },
  // 고른 AI로 말소리를 글로(ear), 글을 말소리로(say) 바꾼다
  async voice(m, back) {
    const n = Number(m.n), lang1 = /^[a-z]{2}$/.test(m.lang) ? m.lang : '';
    if (m.op === 'ear') { const wav = Buffer.from(str(m.data, 14_000_000), 'base64'); if (wav.length > 44) back({ t: 'voice', n, ...await voice.ear(like('ear'), wav, lang1) }); return; }
    const text = str(m.text, 1000), r = text ? await voice.say(like('mouth'), text, like('voice1'), lang1) : {}; back({ t: 'voice', n, why: r.why, type: r.type, data: r.data?.toString('base64') });
  },
  // 내 비서의 바탕 사진. 창이 알맞은 크기의 JPEG로 줄여 보낸다. data가 없으면 지운다.
  backdrop(m, back) { const b = m.data ? Buffer.from(str(m.data, 9_000_000), 'base64') : null; if (!backdrop(b)) return back({ t: 'problem', text: tr`사진을 읽지 못했습니다.` }); send({ t: 'likes', likes: likes() }); },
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
    if (m.op === 'folder') { const dir = str(m.dir, 400), s = shelves().find(x => x.dir === dir), ok = s ?? check(dir, OWN); back({ t: 'joined', why: ok.error ?? await cal.shelf(s?.name ?? path.basename(ok.dir), ok.dir) }); }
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
    put(wearFile, JSON.stringify(wear)); send(faces()); shell.moved();
  },
  direct(m, back) { const r = byId[m.who] && direct(str(m.who, 40)); if (r) back({ t: 'made', id: r.id }); },
  talk(m, back) { const r = talk(list1(m.who)); if (r) back({ t: 'made', id: r.id }); },
  // 삭제한 방을 되돌리거나 아주 지운다.
  unerase(m, back) { const r = backRoom(str(m.id, 40)); if (r && m.go) back({ t: 'made', id: r.id }); },
  purge(m) { for (const id of m.id === 'all' ? [...bin.keys()] : [str(m.id, 40)]) purge(id); },
  heard() { news.seen = Date.now(); tellNews(); },
  // 카드 고치기. 비서의 AI는 내 비서 화면에서 고른 것이 곧 카드의 것이다.
  card(m, back) { const id = str(m.id, 40), now = home.people.sec, r = people.update(id, id === 'sec' && (!m.engine || m.engine === byId.sec.engine) ? { model: now.model, effort: now.effort, ...m } : m); back(r.error ? { t: 'problem', text: r.error } : { t: 'carded', id, moved: r.keys.length > 0 }); },
  // 가이드: next 다음, end 마치거나 건너뛰기, back 건너뛴 것을 되돌리기, again 처음부터 다시
  guide(m, back) {
    const g = rooms.get('guide')?.room;
    if (m.op === 'next' && [1, 2].includes(tour.step)) lead({ step: tour.step + 1 });
    if (m.op === 'end' && tour.step) { g?.stop('guide'); lead({ step: 0 }); }
    if (m.op === 'back' && !tour.step && [1, 2, 3].includes(m.step)) { lead({ step: m.step }); back({ t: 'made', id: 'guide' }); }
    if (m.op === 'again' && !tour.step) { lead({ step: 1 }, true); back({ t: 'made', id: 'guide' }); }
  },
  restore(m, back) { const id = str(m.id, 40), r = people.restore(id, m.at, m.only === 'notes'); back(r.error ? { t: 'problem', text: r.error } : { t: 'carded', id, moved: r.keys.length > 0 }); },
  sure: m => people.settle(str(m.id, 40), m.sure === true),
  drop(m, back) {
    const id = str(m.id, 40);
    if (m.gone && [...rooms.values()].some(r => r.room.people[id]?.reply)) return back({ t: 'problem', text: tr`답변 중에는 지울 수 없습니다.` });
    const last1 = m.gone && [...rooms.values()].find(r => r.kind === 'work' && !r.away && r.room.team.length === 1 && r.room.team[0] === id);
    if (last1) return back({ t: 'problem', text: tr`‘${last1.name}’ 프로젝트의 유일한 멤버라 지울 수 없습니다.` });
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
  look(m, back, ws) { ws.at = str(m.at, 40); if (ws.at) viewed.set(ws.at, Date.now()); ws.fresh = Array.isArray(m.fresh) ? m.fresh.filter(x => typeof x === 'string').slice(0, 50) : []; penLater(); },
  pen() { pen.again(); penLater(); },
  // 비서에게 메시지를 하나 보내 보게 한다
  async ahead(m, back) { try { if (!await ahead.now()) back({ t: 'problem', text: tr`지금은 보낼 수 없습니다.` }); } catch (e) { back({ t: 'problem', text: home.explain(e.message, { resets: e.resets }, byId.sec.engine) }); } back({ t: 'ahead' }); },
  // 처음 설정: step 어디까지 했는지, end 마치기, again 다시 하기
  start(m) { if (m.op === 'step' && first1 && Number.isInteger(m.n) && m.n >= 1 && m.n <= 4) first1 = m.n; else if (m.op === 'end') first1 = 0; else if (m.op === 'again') first1 = 1; else return; save({ start: first1 }); send({ t: 'start', step: first1 }); },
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
  // 연결한 AI마다 이 앱에서 답한 횟수와, 알려 주는 곳이면 남은 양. 한 번 물은 것은 1분 동안 다시 묻지 않는다.
  usage(m, back) {
    for (const id of ready()) {
      if (m.id && m.id !== id) continue; const tell1 = left => back({ t: 'used', id, ...count(id), left }), was = lefts.get(id), old = !(Date.now() - was?.at < 60_000), ask1 = !!engines[id].left && old; if (!ask1) { tell1(was?.left ?? null); continue; }
      back({ t: 'used', id, ...count(id), left: was?.left ?? null, wait: !was }); engines[id].left().then(left => { lefts.set(id, { left, at: Date.now() }); tell1(left); }, () => tell1(was?.left ?? null));
    }
  },
  folder(m) { launch(m.what === 'rooms' ? made() : data); },
  update: ({ op }) => (op === 'look' ? update.look() : op === 'go' ? update.go() : op === 'page' ? launch(`${about1.homepage}/releases/latest`) : null),
  // 이 컴퓨터에서 돌아가고 있는 AI
  async seek(m, back) { const l = await Promise.all(Object.entries(engines).filter(([, e]) => e.local).map(async ([id, e]) => (await e.here() ? id : null))); back({ t: 'sought', list: l.filter(Boolean) }); },
  disconnect(m) { if (engines[str(m.engine, 40)]?.gate() === 'own') return; engines[str(m.engine, 40)]?.disconnect(); people.reseat(); send(faces()); for (const r of rooms.values()) r.room.renew(); },
};

// 컴퓨터 관리. 화면이 보낸 이름표로 할 일을 찾고, 무엇을 해도 되는지는 care가 다시 가린다.
// 앱의 창을 보고 있지 않을 때 끝난 일은 윈도우와 맥의 알림으로 알린다
const seen1 = () => [...clients].some(c => c.at), ended = (name, text) => { if (name && text && !seen1()) notify('did', name, text); };
const list1 = v => (Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, 500) : []);
const tends = {
  drives: () => care.drives(), scan: m => { care.scan(str(m.drive, 40)); }, halt: m => { care.scans.get(str(m.drive, 40))?.stop(); },
  folder: m => care.folder(str(m.drive, 40), String(m.p ?? '')), large: m => care.large(str(m.drive, 40)), twins: (m, back) => care.twins(str(m.drive, 40), n => back({ t: 'twinning', n })),
  junk: (m, back) => care.junk(x => back({ t: 'junk1', x })),
  clean: async (m, back) => { const did = await care.clean(list1(m.ids), m.only), text = did ? cleaned(did) : tr`정리하지 못했습니다.`; ended(did?.name, text); return { t: 'cleaned', did, text }; }, enough: m => { care.quits(String(m.id)); },
  trash: async m => ({ t: 'trashed', ...await care.trash(list1(m.list)) }), twin: async m => ({ t: 'trashed', ...await care.twin(list1(m.list)) }),
  bin: m => care.bin(str(m.drive, 40)), empty: async m => { const did = await care.empty(str(m.drive, 40)); ended(did?.name, did ? cleaned(did) : ''); return { t: 'cleaned', did }; },
  quit: async m => ({ t: 'quit', k: m.k, ...await care.quit(String(m.k), m.force === true) }), show: m => { care.show(String(m.k)); }, slow: m => { care.slow(String(m.k), m.on === true); }, unload: async m => ({ t: 'unloaded', id: str(m.id, 80), ...await watch.drop(str(m.id, 80)) }),
  apps: (m, back) => care.apps(back), cut: async m => ({ t: 'cut', id: m.id, ...await care.cut(String(m.id)) }), starts: (m, back) => care.starts(back), start: async m => ({ t: 'started', id: m.id, ...await care.start(String(m.id), m.on === true) }),
  services: (m, back) => care.services(back), service: async m => ({ t: 'served', id: m.id, ...await care.service(String(m.id), String(m.how)) }), tasks: (m, back) => care.tasks(back), task: async m => ({ t: 'served', id: m.id, ...await care.task(String(m.id), m.on === true) }), health: () => care.health(),
  spec: () => care.spec(), news: m => care.news(m.again === true), renew: async m => ({ t: 'renewed', id: m.id, ...await care.renew(String(m.id)) }), unrenew: m => { care.unrenew(String(m.id)); }, tools: () => care.tools(), get: async m => ({ t: 'got', id: m.id, ...await care.get(String(m.id)) }), projects: () => care.projects(),
  stop: m => { const p = watch.served?.has(m.pid) && watch.P?.get(m.pid); if (p) care.stop(p, watch.served.get(m.pid)); },
  keep: () => keeper.view(), look: () => { keeper.all(); }, no: m => { keeper.no(String(m.id)); }, opt: m => { keeper.opt(str(m.id, 40), m.on === true); },
  // 해결 방법을 펼치면 그 일에 쓸 값을 새로 읽는다
  plan: async m => { await keeper.fresh(String(m.id)); return keeper.view(); },
  yes: async m => { const { name, ...r } = await keeper.yes(String(m.id), list1(m.list)); ended(name, r.text || r.why); return { t: 'kept', id: m.id, ...r }; },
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
  back({ t: 'all', build, see: SEE, since, meter: canMeter, care: canCare, keep: keeper?.view(), rooms: [...rooms.values()].map(show), bin: binned(), notes: desk.notes, base: base.view(), pen: pen.view(), records: self.view(), guide: tour, start: first1, likes: likes(), app: app1(), shell: shell.on, cal: cal.view(), power: power.view(), alerts: newsNow(), ...faces(), t: 'all' });
  if (shifted) { back({ t: 'say', text: shifted }); shifted = ''; }
  tellSessions(back);
  ws.on('message', async raw => {
    try {
      const m = JSON.parse(raw), r = rooms.get(m.room);
      if (m.t === 'watch' && (ws.sess = m.tab === 'sess')) { watch.close(back); return tellSessions(back); }
      if (m.t === 'watch' && m.tab === 'use' && !watch.now) pulse().then(() => setTimeout(() => { if (!watch.now) pulse().then(back); }, 600));
      if (m.t === 'watch') return m.tab ? watch.open(back, ['use', 'hands', 'day', 'ports', 'near'].includes(m.tab) ? m.tab : 'use') : watch.close(back);
      if (Object.hasOwn(anywhere, m.t)) return await anywhere[m.t](m, back, ws);
      if (!Object.hasOwn(inRoom, m.t) || !r || ('who' in m && !r.team.includes(m.who) && !(m.who === 'all' && ['stop', 'fresh'].includes(m.t)))) return;
      await inRoom[m.t](m, r, x => back({ ...x, room: r.id }));
    } catch (e) { console.error(e); back({ t: 'problem', text: tr`처리하지 못했습니다. 다시 시도하세요.` }); }
  });
  ws.on('close', () => { watch.close(back); clients.delete(ws); if (!clients.size) leaveLater(); if (ws.at !== undefined) setTimeout(() => { const j = care.doing()[0]; if (j && !last && like('ring') && !hush() && ![...clients].some(c => c.at !== undefined)) alarm.say('did', j.name, tr`앱을 닫아도 끝까지 진행합니다.`); }, 1500); });
});

// 창을 모두 닫고 20분이 지나면 스스로 꺼진다. ‘항상 켜 두기’를 켰으면 남는다. 일하는 직원이 있으면 끝날 때까지 기다린다.
let away;
// 오래 쓰지 않은 작업용 사본을 치운다. 합치지 않은 변경이 있으면 둔다.
setTimeout(async () => { for (const r of rooms.values()) await r.room.work?.tidy(id => !!r.room.people[id]?.reply)?.catch(e => console.error(e)); }, 180_000).unref();
const busy = () => [...rooms.values()].some(r => r.room.busy) || care.working;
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
