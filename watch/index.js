// 이 컴퓨터를 지켜본다. 여기서는 재기만 한다. 끄거나 늦추는 일은 care가 사용자가 눌렀을 때만 한다.
import { tr } from '../public/lang.js';
import fs from 'node:fs';
import { uptime, homedir } from 'node:os';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { createInterface } from 'node:readline';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { live, files, fresh, scan } from './claude.js';
import { clear } from '../care/index.js';
import { state, fixes, hold, TOOL } from './judge.js';
import { causes, models, unload } from './cause.js';

const here = path.dirname(fileURLToPath(import.meta.url)), exe = path.join(here, 'meter.exe');
const NAMES = { 'robloxstudiobeta.exe': 'Roblox Studio', 'robloxplayerbeta.exe': 'Roblox', 'memory compression': tr`압축된 메모리`, 'claude.exe': tr`Claude 앱`, 'chatgpt.exe': 'ChatGPT', 'codex.exe': 'Codex', 'chrome.exe': 'Chrome', 'msedge.exe': 'Edge', 'msedgewebview2.exe': 'Edge WebView', 'msmpeng.exe': tr`Windows 보안`, 'svchost.exe': tr`Windows 서비스`, 'dwm.exe': tr`Windows 화면`, 'explorer.exe': tr`파일 탐색기`, 'wmiprvse.exe': tr`Windows 관리 서비스`, 'secure system': tr`보안 영역`, 'system': tr`Windows 커널 작업`, 'csrss.exe': tr`Windows 기본 작업`, 'swarm-exe.exe': 'V-Ray Swarm', 'node.exe': 'Node', 'discord.exe': 'Discord', 'googledrivefs.exe': 'Google Drive', 'onedrive.exe': 'OneDrive', 'onedrive.sync.service.exe': 'OneDrive', 'rhino.exe': 'Rhino', 'blender.exe': 'Blender', 'python.exe': 'Python', 'node.exe': 'Node', 'photoshop.exe': 'Photoshop', 'searchindexer.exe': tr`Windows 검색`, 'ollama.exe': 'Ollama',
  'google chrome': 'Chrome', 'microsoft edge': 'Edge', windowserver: tr`맥 화면`, mds: tr`Spotlight 색인`, mds_stores: tr`Spotlight 색인`, mdworker: tr`Spotlight 색인`, mdworker_shared: tr`Spotlight 색인`, cloudd: tr`iCloud 동기화`, bird: tr`iCloud 동기화`, fileproviderd: tr`iCloud 동기화`, xprotectservice: tr`맥 보안`, syspolicyd: tr`맥 보안`, photoanalysisd: tr`사진 분석`, mediaanalysisd: tr`사진 분석`, backupd: 'Time Machine', node: 'Node' };
const HELP = new Set(['conhost.exe', 'cmd.exe', 'bash.exe', 'sh.exe', 'claude.exe', 'studiomcp.exe', 'powershell.exe', 'pwsh.exe', 'tail.exe', 'sleep.exe', 'timeout.exe', 'zsh', 'bash', 'sh', 'claude', 'tail', 'sleep', 'login']), WINDOWED = /^(robloxstudiobeta|rhino|blender|photoshop|unity)\.exe$/i;
const pretty = n => NAMES[n.toLowerCase()] ?? n.replace(/\.exe$/i, ''), title = s => s.replace(/ - (Roblox Studio|Rhinoceros.*|Blender.*|Adobe Photoshop.*)$/, '').replace(/^\*?\s*[A-Z]:\\.*\\/, '').replace(/^(RobloxStudio|Roblox Studio|Blender|Rhino.*|Untitled)$/, '');
const add = (a, p) => { a[0] += p.cpu; a[1] += p.mem; a[2] += p.gpu; a[3] += p.vram; return a; }, zero = () => [0, 0, 0, 0], r1 = a => a.map(v => Math.round(v * 10) / 10);
const SYSTEM = /^([A-Z]:\\Windows\\|\/System\/|\/usr\/(libexec|sbin|bin)\/|\/sbin\/|\/Library\/Apple\/)/i;
// 세션의 기록은 하루에 몇 GB씩 쌓이기도 한다. 평소에는 최근 세 시간만 읽고, 지난 24시간은 그 화면을 열었을 때 읽는다. 10분 칸에 맞춘다.
const DAY = 86400_000, NEAR = 3 * 3600_000, since = all => (Math.ceil((Date.now() - (all ? DAY : NEAR)) / 600_000)) * 600_000, MOST = 32 << 20;

const mac = process.platform === 'darwin';
export const canMeter = mac || (process.platform === 'win32' && fs.existsSync(exe));

// 켜져 있는 세션의 이름, 일하는지, 언제부터 그랬는지. 앱이 연 것은 뺀다.
export function sessions(skip) {
  const alive = p => { try { process.kill(p, 0); return true; } catch (e) { return e.code === 'EPERM'; } }, inside = d => skip.some(s => d?.toLowerCase().startsWith(s.toLowerCase()));
  return live().filter(s => !inside(s.cwd) && !/^sdk/.test(s.app ?? '') && alive(s.pid)).map(s => ({ id: s.id, name: s.name || path.basename(s.cwd ?? ''), dir: path.basename(s.cwd ?? ''), busy: s.busy, since: s.busy ? s.asked ?? s.since : s.since })).sort((a, b) => b.busy - a.busy || b.since - a.since);
}

// 접속을 기다리는 프로그램과 주소
export const readLsof = t => { let pid = 0; const out = []; for (const l of t.split('\n')) { if (l[0] === 'p') pid = +l.slice(1); if (l[0] === 'n') out.push([pid, l.slice(1)]); } return out; };
export const readNetstat = t => t.split('\n').map(l => l.trim().split(/\s+/)).filter(x => x.length === 5 && /:0$/.test(x[2])).map(x => [+x[4], x[1]]);
// 지금 접속이 이어져 있는 주소의 번호
export const readLinks = t => new Set(mac ? readLsof(t).map(([, at]) => +at.split('->')[0].split(':').pop()) : t.split('\n').map(l => l.trim().split(/\s+/)).filter(x => x.length === 5 && !/:0$/.test(x[2]) && +x[4] > 0).map(x => +x[1].split(':').pop()));
const links = back => (mac ? execFile('/usr/sbin/lsof', ['-nP', '-iTCP', '-sTCP:ESTABLISHED', '-Fpn'], { maxBuffer: 1 << 24 }, (e, o) => back(readLinks(String(o ?? '')))) : execFile('netstat', ['-ano', '-p', 'TCP'], { windowsHide: true, maxBuffer: 1 << 24 }, (e, o) => back(readLinks(String(o ?? '')))));
const listen = back => (mac ? execFile('/usr/sbin/lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-Fpn'], { maxBuffer: 1 << 24 }, (e, o) => back(readLsof(String(o ?? '')))) : execFile('netstat', ['-ano', '-p', 'TCP'], { windowsHide: true, maxBuffer: 1 << 24 }, (e, o) => e || back(readNetstat(o))));

export class Watch {
  pretty = pretty;
  constructor(home) { this.home = home; this.exe = new Map(); this.dirs = new Map(); this.svc = new Map(); this.llm = null; this.llmAt = 0; this.seen1 = new Map(); this.subs = new Map(); this.past = []; this.runs = new Map(); this.wins = new Map(); this.marks = []; this.ring = []; this.ready = false; }

  // 화면을 연 창이 있을 때만 잰다. 마지막 창이 떠나면 3분 뒤에 멈춘다.
  open(back, tab) { this.subs.set(back, tab); clearTimeout(this.off); if (tab === 'day' && !this.all) { this.all = true; this.ready = false; if (this.meter) this.day(); } if (!this.meter) this.start(); back({ t: 'pcPast', past: this.past }); if (this.now) this.tell(back, tab); }
  close(back, ms = 180_000) { if (this.subs.delete(back) && !this.subs.size) this.off = setTimeout(() => this.stop(), ms).unref(); }
  start() {
    // 잴 수 없는 기기에서는 기록에서 읽는 하루만 채운다.
    if (!canMeter) { const none = () => this.take({ t: Date.now(), list: [], wins: [], cpu: 0, used: 0, total: 0, gpu: 0, vram: 0, room: 0, front: 0 }), beat = setInterval(none, 3000); this.meter = { kill: () => clearInterval(beat) }; none(); if (!this.ready) this.day(); return; }
    if (mac) { import('./mac.js').then(({ meter }) => { this.meter = meter(m => { try { this.take(m); } catch (e) { console.error(e); } }); }); this.meter = { kill() {} }; if (!this.ready) this.day(); return; }
    this.meter = spawn(exe, ['1000'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    createInterface({ input: this.meter.stdout }).on('line', l => { if (!this.meter) return; try { this.take(JSON.parse(l)); } catch (e) { console.error(e); } });
    for (const e of ['exit', 'error']) this.meter.on(e, () => { this.meter = null; });
    if (!this.ready) this.day();
  }
  stop() { this.meter?.kill(); this.meter = null; this.now = null; this.past = []; }
  once(tab) { return new Promise((r, x) => { const late = setTimeout(() => { this.close(b, 5000); x(new Error(tr`재지 못함`)); }, 20_000), b = m => { if (m.t !== tab) return; clearTimeout(late); this.close(b, 5000); r(m); }; this.open(b, tab); }); }
  // 화면을 열지 않아도 한 번 잰다. 프로세서는 두 번 재야 나온다.
  glance() { return new Promise((r, x) => { let n = 0; const end = v => { clearTimeout(late); this.close(b, 5000); v ? r(v) : x(new Error(tr`재지 못함`)); }, b = m => { if (m.t === 'pc' && ++n > 2) end(m); }, late = setTimeout(() => end(this.now), 20_000); this.open(b, 'use'); }); }

  // 처음 한 번만 일꾼이 훑고(지난 24시간은 넷이 나누어), 그 뒤로는 늘어난 만큼만 읽는다.
  day() {
    const parts = this.all ? 4 : 1, turn = this.turn = (this.turn ?? 0) + 1; let left = parts; this.from = since(this.all); this.runs.clear(); this.seen = 0;
    const end = () => { if (turn === this.turn && !--left) this.ready = true; };
    for (let part = 0; part < parts; part++) { const w = new Worker(path.join(here, 'day.js'), { workerData: { from: this.from, part, parts } }); w.on('message', m => { if (!m) return end(); if (turn === this.turn) this.runs.set(m.f, { ...m, s: { ...m.s, out: {} } }); }); w.on('error', e => { console.error(e); end(); }); }
  }
  follow() {
    if (!this.ready) return;
    if (!this.seen || Date.now() - this.seen > 10_000) { const last = this.seen || Date.now(); this.seen = Date.now(); this.hot = files(last - 300_000); this.from = since(this.all); for (const [f, r] of this.runs) { if (r.s.log[0]?.from < this.from) r.s.log = r.s.log.filter(e => e.from >= this.from); for (const n in r.s.bins) if (n * 600_000 < this.from) delete r.s.bins[n]; if (!Object.keys(r.s.bins).length && !r.s.log.length && !r.s.name) this.runs.delete(f); } }
    for (const h of this.hot) { const { f, id, dir } = h; let size; try { size = fs.statSync(f).size; } catch { continue; }
      let run = this.runs.get(f); if (!run) { run = { f, id, end: -1, s: { ...fresh(), dir } }; this.runs.set(f, run); }
      if (size <= run.end) continue; let fd; // 많이 밀렸으면 나누어 읽어 앱이 멈추지 않게 한다
      try { fd = fs.openSync(f, 'r'); const to = run.end < 0 ? size : Math.min(size, run.end + MOST), at = scan(fd, to, this.from, run.s, run.end); run.end = at > run.end || to === size ? at : scan(fd, size, this.from, run.s, run.end); } catch { run.end = size; } finally { if (fd) fs.closeSync(fd); }
    }
  }

  // 윈도우나 맥의 부품인지. 위치를 알 수 없게 막아 둔 것도 부품으로 본다.
  part(p) { const at = this.exe.get(p.id) ?? ''; return !at || SYSTEM.test(at) || /^(memory compression|secure system|registry|system|msmpeng\.exe)$/i.test(p.name); }

  // 이 앱이 띄운 도구인지
  mine1(p, P) { for (let q = p, i = 0; q && i < 12; q = P.get(q.up), i++) if (q.id === process.pid) return true; return false; }

  // 켜진 뒤로 쌓인 값을 20초마다 적어 두고 그 차이로 평균을 낸다. 화면을 닫아 재지 않던 동안도 맞게 나온다.
  mark(m, P) {
    const L = this.marks, w = m.wins.length || !this.ring.length; if (m.lag !== undefined || w) this.ring.push([m.t, m.gpu, m.lag ?? null]); while (m.t - this.ring[0]?.[0] > 62_000) this.ring.shift();
    if (m.spent && (!L.length || m.t - L.at(-1).t >= 20_000)) { L.push({ t: m.t, spent: m.spent, P: new Map([...P.values()].map(p => [p.id, [p.born, p.ms, p.mb, p.hold || p.mem]])) }); while (m.t - L[0].t > 16 * 60_000) L.shift(); }
    const long = L[0] && m.t - L[0].t >= 55_000 ? L[0] : null, short = L.findLast(x => m.t - x.t >= 55_000) ?? null, R = this.ring, full = R.length && m.t - R[0][0] >= 40_000, mean = i => { const l = R.map(r => r[i]).filter(v => v !== null); return full && l.length ? l.reduce((a, b) => a + b, 0) / l.length : null; };
    const of = (ps, x) => { if (!x) return null; const all = m.spent[1] - x.spent[1]; let ms = 0, mb = 0; for (const { pid, born } of ps) { const p = P.get(pid), o = x.P.get(pid), same = o?.[0] === born; ms += Math.max(0, p.ms - (same ? o[1] : 0)); mb += Math.max(0, p.mb - (same ? o[2] : 0)); } return { cpu: all > 0 ? ms / all * 100 : 0, io: mb / ((m.t - x.t) / 1000), ms: m.t - x.t }; };
    const grown = ps => (!long || m.t - long.t < 5 * 60_000 ? null : { ms: m.t - long.t, mb: ps.reduce((n, { pid, born }) => { const p = P.get(pid), o = long.P.get(pid); return n + (o?.[0] === born ? (p.hold || p.mem) - o[3] : 0); }, 0) });
    return { grown, long: ps => of(ps, long), short: ps => of(ps, short), all: { cpu: short && m.spent[1] > short.spent[1] ? (m.spent[0] - short.spent[0]) / (m.spent[1] - short.spent[1]) * 100 : null, gpu: mean(1), lag: mean(2) } };
  }
  // 이 프로그램을 쓰는 세션의 이름. 이름을 모르면 '', 쓰는 세션이 없으면 null
  by(k) { if (!this.taken?.has(k)) return null; const l = [...(this.H?.get(k)?.lanes.values() ?? [])].filter(l => l.on && l.n).sort((x, y) => y.last - x.last)[0]; return l?.name ?? ''; }
  // 바로 전에 다시 재고, 끄거나 늦추면 안 되는 까닭이 있는지 본다
  async held(k, op) { await this.glance(); const a = this.A?.get(k); return a ? hold(a, op, this, Date.now(), true) : tr`이미 종료됨`; }

  take(m) {
    this.follow(); for (const [pid, p, d = ''] of m.exe ?? []) { this.exe.set(pid, p); this.dirs.set(pid, d); } if (m.svc?.length) { this.svc.clear(); for (const [pid, n, k = ''] of m.svc) (this.svc.get(pid) ?? this.svc.set(pid, []).get(pid)).push([n, k]); } this.start0 ??= m.t;
    const P = new Map(), kids = new Map();
    for (const [id, up, name, born, cpu, mem, gpu, vram, io, ms = 0, mb = 0, keep = 0] of m.list) P.set(id, { id, up, name, born, cpu, mem, gpu, vram: vram > (m.room || 1e9) ? 0 : vram, io, ms, mb, hold: keep });
    const M = this.mark(m, P), loud = new Set(m.loud ?? []);
    for (const p of P.values()) { const up = P.get(p.up); if (up && up.born <= p.born) (kids.get(up.id) ?? kids.set(up.id, []).get(up.id)).push(p); }
    if (m.wins.length) { this.wins.clear(); for (const [pid, t] of m.wins) (this.wins.get(pid) ?? this.wins.set(pid, []).get(pid)).push(t); }
    const list = live().filter(s => P.has(s.pid) && (mac ? /^(claude|node)$/i : /claude/i).test(P.get(s.pid).name)), roots = new Set(list.map(s => s.pid)), owner = new Map();
    const S = list.map(s => {
      const own = zero(), made = new Map(), stack = [P.get(s.pid)];
      while (stack.length) {
        const p = stack.pop(); owner.set(p.id, s); const helper = p.id === s.pid || HELP.has(p.name.toLowerCase()) || p.mem < 25;
        add(own, p); if (!helper) { const k = pretty(p.name), g = made.get(k) ?? made.set(k, { name: k, n: 0, use: zero() }).get(k); g.n++; add(g.use, p); }
        for (const c of kids.get(p.id) ?? []) if (!roots.has(c.id)) stack.push(c);
      }
      const inside = s.cwd?.toLowerCase().startsWith(this.home.toLowerCase());
      return { id: s.id, name: inside ? (/home.desk$/i.test(s.cwd) ? tr`비서` : path.basename(s.cwd)) : s.name || path.basename(s.cwd), dir: inside ? 'Taveuni' : path.basename(s.cwd), busy: s.busy, since: s.since, pid: s.pid, own, made: [...made.values()].sort((a, b) => b.use[1] - a.use[1]).map(g => ({ ...g, use: r1(g.use) })), hands: [] };
    });
    const byId = new Map(S.map(s => [s.id, s])), studios = {}, winNames = {}, names = {};
    for (const r of this.runs.values()) { Object.assign(studios, r.s.studios); Object.assign(winNames, r.s.wins); if (r.s.name) names[r.id] = r.s.name; }
    // 프로그램. 창마다 따로 봐야 하는 것은 창 이름으로 나눈다.
    const A = new Map(), G = new Map();
    for (const p of P.values()) {
      if (owner.has(p.id) && !WINDOWED.test(p.name)) continue;
      const own = !owner.has(p.id) && this.mine1(p, P), n = own ? 'Taveuni' : pretty(p.name), t = own ? '' : WINDOWED.test(p.name) ? title(this.wins.get(p.id)?.[0] ?? '') : '', k = t ? `${n}|${t}` : n, a = A.get(k) ?? A.set(k, { k, name: n, title: t, n: 0, use: zero(), front: false, by: owner.get(p.id)?.id, ps: [], sys: true, exe: '', most: -1 }).get(k);
      a.n++; add(a.use, p); a.ps.push({ pid: p.id, born: p.born }); if (!this.part(p)) a.sys = false; if (p.mem > a.most) { a.most = p.mem; a.exe = this.exe.get(p.id) ?? ''; } if (p.id === m.front) a.front = true; if (this.wins.has(p.id)) a.win = true; if (loud.has(p.id)) a.loud = true; if (!mac && /^services\.exe$/i.test(P.get(p.up)?.name ?? '')) a.service = true; G.set(p.id, a);
    }
    for (const a of A.values()) { a.avg = M.long(a.ps); a.m1 = M.short(a.ps)?.cpu ?? null; }
    // 다른 프로그램이 열어 준 창이나 일하는 개발 도구가 있으면, 열어 준 쪽을 끌 때 같이 꺼질 수 있다
    for (const p of P.values()) { const me = G.get(p.id); if (me && !this.wins.has(p.id) && !(TOOL.test(pretty(p.name)) && (M.long([{ pid: p.id, born: p.born }])?.cpu ?? 1) > .2)) continue; let q = P.get(p.up); for (let i = 0; q && i < 8 && (G.get(q.id) ?? null) === (me ?? null); i++) q = P.get(q.up); const up1 = q && G.get(q.id); if (up1 && up1 !== me && q.born <= p.born) up1.child ??= me ? pretty(p.name) : tr`세션`; }
    // 앱이 읽어 둔 이름과 그림을 붙인다. 세션을 품은 Claude와 이 앱은 여기서 끄지 못한다.
    const up = new Set(); for (const r of [...roots, process.pid]) for (let p = P.get(r); p && !up.has(p.id); p = P.get(p.up)) up.add(p.id);
    for (const a of A.values()) { const b = this.care?.name(a.exe); a.pic = b?.pic ?? ''; a.label = b && !(Object.values(NAMES).includes(a.name)) ? clear(b.what, b.product, a.name) : a.name; a.can = !!this.care && !a.sys && !a.by && a.name !== 'Taveuni' && !/^explorer\.exe$/i.test(path.basename(a.exe)) && !a.ps.some(p => up.has(p.pid)); a.host = a.ps.some(p => up.has(p.pid)); a.slow = this.care?.slowed.has(a.k); if (a.front) this.seen1.set(a.k, m.t); a.seen = this.seen1.get(a.k) ?? 0; }
    this.care?.learn([...A.values()].map(a => a.exe));
    // 어느 세션이 무엇을 조작했는지
    const now = m.t, H = new Map(); this.screen = null;
    for (const r of this.runs.values()) for (const e of r.s.log) {
      let k, n, t = ''; if (e.k.startsWith('studio:')) { n = 'Roblox Studio'; t = studios[e.k.slice(7)] ?? ''; } else if (e.k === 'screen') n = tr`화면 전체`; else if (e.k === 'pane') n = tr`Claude 내장 브라우저`; else { n = pretty(e.k.slice(4)); if (WINDOWED.test(e.k.slice(4))) t = title(winNames[`${e.k}|${e.win}`] ?? ''); }
      k = t ? `${n}|${t}` : n; const h = H.get(k) ?? H.set(k, { k, name: n, title: t, lanes: new Map() }).get(k), l = h.lanes.get(r.id) ?? h.lanes.set(r.id, { id: r.id, name: byId.get(r.id)?.name ?? names[r.id] ?? tr`이름 없는 세션`, on: byId.has(r.id), ev: [], n: 0, no: 0, last: 0, what: '', now: false }).get(r.id);
      const on = !e.to && now - e.from < 180_000 && byId.get(r.id)?.busy, to = e.to || (on ? now : e.from + 2000);
      if (e.no) l.no++; else l.n++; if (to >= l.last) { l.last = to; l.what = e.no ? tr`대기` : e.what; } if (on) l.now = true;
      l.ev.push([e.from, to, e.no ? 2 : e.act ? 1 : 0]);
      if (e.cu && !e.no && e.what !== tr`화면 제어 끝` && now - to < 120_000 && (!this.screen || to > this.screen.last) && !(r.s.log.at(-1)?.what === tr`화면 제어 끝`)) this.screen = { id: r.id, name: l.name, last: to, on, what: e.what, k };
    }
    for (const h of H.values()) for (const l of h.lanes.values()) { l.ev.sort((a, b) => a[0] - b[0]); const o = []; for (const e of l.ev) { const p = o.at(-1); if (p && p[2] === e[2] && e[0] - p[1] < 8000) p[1] = Math.max(p[1], e[1]); else o.push([...e]); } l.ev = o; }
    const mine = new Map(); // 마지막으로 조작한 세션에 그 프로그램의 사용량을 붙인다
    for (const h of H.values()) { const a = A.get(h.k); if (!a || h.name === 'Chrome') continue; const l = [...h.lanes.values()].filter(l => l.on && l.n && now - l.last < 3600_000).sort((x, y) => y.last - x.last); if (l[0]) mine.set(h.k, l[0].id); }
    for (const h of H.values()) for (const l of h.lanes.values()) { const s = byId.get(l.id); if (s && l.n && (now - l.last < 600_000 || mine.get(h.k) === l.id)) s.hands.push({ k: h.k, name: h.name, title: h.title, now: l.now, last: l.last, what: l.what, act: l.ev.at(-1)?.[2], use: A.has(h.k) ? r1(A.get(h.k).use) : null, mine: mine.get(h.k) === l.id, front: A.get(h.k)?.front }); }
    const sum = zero(), whole = zero(); for (const p of P.values()) add(whole, p);
    for (const s of S) { s.all = [...s.own]; for (const h of s.hands) if (h.mine && h.use) h.use.forEach((v, i) => { s.all[i] += v; }); s.all.forEach((v, i) => { sum[i] += v; }); s.own = r1(s.own); s.all = r1(s.all); s.hands.sort((a, b) => b.mine - a.mine || b.last - a.last); }
    const taken = this.taken = new Set(mine.keys()), others = [...A.values()].filter(a => !taken.has(a.k) && !a.by).sort((a, b) => b.use[1] - a.use[1]), big = a => a.use[0] >= .8 || a.use[1] >= 120 || a.use[2] >= .8 || a.use[3] >= 60, rest = others.filter(big), little = others.filter(a => !big(a));
    const heap = l => ({ n: l.reduce((n, a) => n + a.n, 0), use: r1(l.reduce((u, a) => u.map((v, i) => v + a.use[i]), zero())), names: l.slice(0, 6).map(a => a.label) }), all = others.reduce((u, a) => u.map((v, i) => v + a.use[i]), zero());
    const point = [m.t, Math.min(sum[0], m.cpu), m.cpu, sum[1], m.used, Math.min(sum[2], m.gpu), m.gpu, Math.min(sum[3], m.vram), m.vram].map(v => Math.round(v * 10) / 10); if (!m.wait) this.past.push(point); if (this.past.length > 300) this.past.shift();
    this.now = { t: 'pc', point, total: m.total, room: m.room, wait: !!m.wait, ready: this.ready, s: S, rest: rest.map(a => ({ k: a.k, name: a.label, title: a.title, n: a.n, use: r1(a.use), front: a.front, sys: a.sys, pic: a.pic, can: a.can, slow: a.slow, seen: a.seen, win: !!a.win, avg: a.avg && { cpu: Math.round(a.avg.cpu * 10) / 10, io: Math.round(a.avg.io * 10) / 10, ms: a.avg.ms }, m1: a.m1 === null ? null : Math.round(a.m1 * 10) / 10, no: a.sys ? '' : hold(a, 'quit', this, m.t), brief: !a.win && Date.now() - Math.min(...a.ps.map(p => p.born)) + (mac ? 0 : 11644473600000) < 120_000 })), more: { app: heap(little.filter(a => !a.sys)), sys: heap(little.filter(a => a.sys)) }, core: Math.max(0, Math.round(m.used - all[1] - sum[1])), since: this.start0, pool: Math.round(m.pool ?? 0), up: Math.round(uptime()), screen: this.screen };
    this.H = H; this.A = A; if (m.total && m.spent) { this.now.st = state(m, M.all); this.now.fix = fixes(A, this.now.st, m, this); this.now.why = causes(this, m, this.now.st, M, { P, owner, S, G, live: list, home: homedir() }); this.look(m, P); } this.S = byId; this.names = names; this.P = P; this.owner = owner;
    for (const [back, tab] of this.subs) this.tell(back, tab);
  }
  // 서버가 어떤 파일로 켜졌는지. 명령 줄에서 파일 이름만 꺼내고 나머지는 버린다.
  ask(list) {
    this.what ??= new Map(); const miss = list.filter(g => !this.what.has(`${g.pid} ${g.born}`)); if (!miss.length) return; for (const g of miss) this.what.set(`${g.pid} ${g.born}`, '');
    const read = (e, out) => {
      if (e) return; for (const l of out.split('\n')) { const [, pid, line = ''] = l.match(/^\s*(\d+)\s(.*)$/) ?? [], g = miss.find(x => x.pid === +pid); if (!g) continue; const f = line.match(/[^\s"']*\.(?:m?js|cjs|ts|py|mts)\b/)?.[0] ?? line.match(/-m\s+([\w.]+)/)?.[1] ?? ''; this.what.set(`${g.pid} ${g.born}`, f.replace(/\\/g, '/').split('/').filter(p => p && !/^[A-Z]:$/i.test(p)).slice(-2).join('/')); }
    };
    if (mac) return void execFile('/bin/ps', ['-o', 'pid=,command=', '-p', miss.map(g => g.pid).join(',')], read);
    execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', `[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-CimInstance Win32_Process -Filter "${miss.map(g => `ProcessId=${Number(g.pid)}`).join(' or ')}" | ForEach-Object { "$($_.ProcessId)\t$($_.CommandLine)" }`], { windowsHide: true }, read);
  }
  // 올려 둔 모델 내리기. 바로 전에 다시 보고, 쓰는 프로그램이 있으면 두고 까닭을 알린다.
  async drop(name) { const v = this.llm = await models(this.P); if (!v.list.some(x => x.name === name)) return { ok: true }; if (v.who.length) return { ok: false, why: tr`다른 프로그램에서 사용 중` }; const ok = await unload(name); this.llm = null; this.llmAt = 0; return ok ? { ok } : { ok, why: tr`모델을 내리지 못했습니다.` }; }
  // 언어 모델을 올려 둔 프로그램이 자원을 많이 쓰면, 어떤 모델이고 누가 쓰는지 15초에 한 번 묻는다
  look(m, P) {
    if (!this.now.why.some(c => c.type === 'model')) { this.llm = null; return; } if (m.t - this.llmAt < 15_000) return;
    this.llmAt = m.t; models(P).then(v => { this.llm = v; });
  }
  tell(back, tab) {
    if (tab === 'near') return; // 저장 공간이나 프로그램을 보는 동안은 재기만 한다
    if (tab === 'use') return back(this.now);
    if (tab === 'hands') { const from = this.now.point[0] - 3600_000; return back({ t: 'hands', at: this.now.point[0], from, ready: this.ready, screen: this.screen, s: [...this.S.values()].map(s => ({ id: s.id, name: s.name, busy: s.busy })), list: [...this.H.values()].map(h => ({ k: h.k, name: h.name, title: h.title, use: this.A.has(h.k) ? r1(this.A.get(h.k).use) : null, front: !!this.A.get(h.k)?.front, lanes: [...h.lanes.values()].map(l => ({ ...l, ev: l.ev.filter(e => e[1] > from), hour: undefined })).filter(l => l.ev.length) })).filter(h => h.lanes.length) }); }
    if (tab === 'day') { const D = new Map(); for (const r of this.runs.values()) { const d = D.get(r.id) ?? D.set(r.id, { id: r.id, name: this.S.get(r.id)?.name ?? this.names[r.id] ?? '', dir: r.s.dir, on: this.S.has(r.id), busy: !!this.S.get(r.id)?.busy, bins: {}, tokens: 0 }).get(r.id); for (const [n, v] of Object.entries(r.s.bins)) { const k = n - this.from / 600_000; if (k >= 0) { d.bins[k] = (d.bins[k] ?? 0) + v; d.tokens += v; } } } return back({ t: 'day', from: this.from, at: this.now.point[0], ready: this.ready, list: [...D.values()].filter(d => d.tokens) }); }
    if (tab === 'ports' && (!this.asked || Date.now() - this.asked > 4000)) { this.asked = Date.now(); links(U => listen(L => { const G = new Map(); for (const [pid, at] of L) { const port = +at.split(':').pop(), p = this.P.get(pid); if (!p || port >= 49152 || port < 1024) continue; const s = this.owner.get(p.id); if (!s && !/^(node|python|ollama|java|deno|bun|php|ruby|dotnet|studiomcp)(\.|$)/i.test(p.name)) continue; const g = G.get(p.id) ?? G.set(p.id, { pid: p.id, name: pretty(p.name), ports: new Set(), all: false, born: p.born, use: r1([p.cpu, p.mem, p.gpu, p.vram]), s: s ? this.S.get(s.id)?.name : '' }).get(p.id); g.ports.add(port); if (U.has(port)) g.busy = true; if (/^(0\.0\.0\.0|\[::\]|\*):/.test(at)) g.all = true; } this.ask([...G.values()]); this.served = new Map([...G.values()].filter(g => g.pid !== process.pid).map(g => [g.pid, `localhost:${Math.min(...g.ports)}`])); const msg = { t: 'ports', list: [...G.values()].map(g => ({ ...g, me: g.pid === process.pid, name: g.pid === process.pid ? 'Taveuni' : g.name, what: g.pid === process.pid ? '' : this.what?.get(`${g.pid} ${g.born}`) ?? '', ports: [...g.ports].sort((a, b) => a - b) })).sort((a, b) => a.ports[0] - b.ports[0]) }; for (const [b, t] of this.subs) if (t === 'ports') b(msg); })); }
  }
}
