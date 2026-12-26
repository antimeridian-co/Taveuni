// 비서가 컴퓨터를 계속 돌보는 곳. 이 컴퓨터의 평소 값을 배우고, 달라진 것을 찾아 제안한다.
// 자동으로 켜 둔 것만 스스로 하고, 나머지는 목록과 알림으로 묻는다. 넘긴 제안은 한동안 다시 올리지 않는다.
import { tr, place, GAP } from '../public/lang.js';
import fs from 'node:fs';
import path from 'node:path';
import { put as save } from '../core/files.js';
import { helpers, tag, told } from './help.js';
import { cleaned } from './index.js';
import { plan, big, long } from './plan.js';
import { hold, kind } from '../watch/judge.js';

const MIN = 60_000, HOUR = 3600_000, DAY = 86400_000, MB = 1048576, GB = 1024 * MB;
const day = t => new Date(t).toLocaleDateString('sv'), few = (l, n = 3, all = l.length) => { const a = l.slice(0, n); return `${a.join(', ')}${all > a.length ? tr` 외 ${all - a.length}개` : ''}`; }, call = d => (d.id[0] === '/' ? d.name : d.id);

const STARTS = process.platform === 'darwin' ? tr`로그인 항목` : tr`시작 프로그램`;
// 제안의 갈래. auto가 있는 것은 자동으로 할 수 있다.
export const JOBS = [{ id: 'junk', name: tr`캐시`, auto: true }, { id: 'busy', name: tr`무거운 프로그램`, auto: true }, { id: 'mem', name: tr`메모리` }, { id: 'disk', name: tr`드라이브` }, { id: 'start', name: STARTS }, { id: 'news', name: tr`업데이트` }, { id: 'work', name: tr`서버와 코드 폴더` }, { id: 'ai', name: tr`AI 제안` }];
const ASK = tr`너는 이 컴퓨터를 돌보는 비서다. 아래 상태를 읽고 주인에게 알릴 만한 것을 고른다.

- JSON 배열만 쓴다: [{"title":"","why":"","op":"","id":""}]. 많아야 셋이고, 알릴 것이 없으면 []만 쓴다.
- 여러 값을 함께 봐야 알 수 있는 것, 이 컴퓨터에서만 그런 것을 고른다. 이미 올라온 제안과 같은 이야기는 하지 않는다. 주인이 넘긴 종류는 꼭 필요할 때만 다시 꺼낸다.
- title은 스물다섯 자를 넘기지 않는다. 대상과 수치만 쓰고 명사로 끝낸다. why는 예순 자를 넘기지 않는 합니다체 한 문장으로, 근거가 되는 사실만 쓴다. 누구나 쓰는 평범한 낱말을 쓰고, “빠듯하다”처럼 느낌을 담은 말이나 비유를 쓰지 않는다.
- 숫자는 상태에 적힌 것을 그대로 쓴다. 계산하거나 어림하지 않는다. 상태에 없는 사실을 짐작해 쓰지 않고, 모른다는 말도 쓰지 않는다.
- op는 clean(정리), quit(끄기), slow(속도 낮추기), off(시작 프로그램에서 빼기) 가운데 하나이고, id는 상태에 적힌 그 줄의 id다. 둘 다 꼭 넣고, 이 네 가지로 풀 수 없는 것은 올리지 않는다.
- quit은 메모리가 주의나 부족일 때만, slow는 프로세서가 주의나 부족일 때만 쓴다. ‘제외’라고 적힌 프로그램은 quit과 slow에 넣지 않는다. 덜 건드리는 방법으로 풀리면 그것을 고른다.
- 인사, 칭찬, 권하는 말투, 느낌표, 그림 문자를 쓰지 않는다.`;

export class Keeper {
  // alarm: 알림을 띄우는 것. write: 비서의 AI로 짧은 글을 쓰는 것. free: 그 AI를 따로 돈 내지 않고 쓰는지.
  constructor({ data, send, care, watch, alarm, write, free = () => false, still }) {
    Object.assign(this, { file: path.join(data, 'keeper.json'), send, care, watch, alarm, write, free, still, hist: [], wait: [], state: '', runs: {} });
    this.S = { stay: false, mode: {}, held: {}, yes: {}, no: {}, days: {}, base: {}, boot: null, grown: null, slowed: {}, list: [], sent: [], last: {}, v: 2 };
    try { const was = JSON.parse(fs.readFileSync(this.file, 'utf8')); Object.assign(this.S, was, was.v !== 2 && { v: 2, list: [], last: {} }); delete this.S.seen; } catch {}
    this.tools = Object.fromEntries(helpers(care, watch).map(t => [t.name, t]));
  }
  mode(id) { return this.S.mode[id] ?? (id === 'ai' && !this.free() ? 'off' : 'ask'); }
  keep() { clearTimeout(this.late); this.late = setTimeout(() => save(this.file, JSON.stringify(this.S)), 500); this.send(this.view()); }
  flush() { clearTimeout(this.late); save(this.file, JSON.stringify(this.S)); }
  // 이만큼 쌓이면 정리하자고 하거나, 켜 두었으면 스스로 정리한다
  get much() { return Math.max(2 * GB, Math.min(10 * GB, (this.care.disk?.[0]?.total ?? 500 * GB) * .01)); }
  view() { return { t: 'keep', looked: this.S.last.all ?? 0, state: this.state, much: this.much, opts: { stay: this.S.stay, tell: this.mode('tell') !== 'off', junk: this.mode('junk') === 'auto', busy: this.mode('busy') === 'auto', ai: this.mode('ai') !== 'off' }, list: this.S.list.map(({ act, at1, ...s }) => ({ ...s, plan: this.plan({ ...s, act, at1 }) })).filter(s => s.plan), gain: this.care.gain, doing: this.care.doing() }; }
  plan(s) { try { return plan(s, { care: this.care, watch: this.watch }); } catch (e) { console.error(e); return { picks: [], ways: [], note: '' }; } }
  auto() { return JOBS.filter(j => j.auto).map(j => ({ ...j, on: this.mode(j.id) === 'auto' })); }
  opt(id, on) { if (id === 'tell') { this.S.mode.tell = on ? 'ask' : 'off'; this.wait = []; this.keep(); } else if (id === 'ai') this.set(id, on ? 'ask' : 'off'); else this.set(id, on ? 'auto' : 'ask'); }

  // ---- 때맞춰 살피기. 자원은 5분, 드라이브는 1시간, 파일과 업데이트는 하루에 한 번.
  begin() {
    this.S.list = this.S.list.filter(s => !['quick', 'repos'].includes(s.src) && !(s.ai && !s.act)); if (this.still) return; const run = (k, f, ms, first) => { const go = async () => { if (this.gone) return; try { await this[f](); } catch (e) { console.error(e); } this.keep(); this.runs[k] = setTimeout(go, ms); }; this.runs[k] = setTimeout(go, first); };
    run('quick', 'quick', 5 * MIN, MIN); run('hour', 'hourly', HOUR, 2 * MIN); run('day', 'daily', 20 * MIN, 10 * MIN); this.beat = setInterval(() => this.tell(), 30_000); this.guard();
  }
  end() { this.gone = true; for (const t of Object.values(this.runs)) clearTimeout(t); clearInterval(this.beat); if (this.eye) this.watch.close(this.eye); this.flush(); }
  // 지금 모두 살펴보기
  async all() {
    if (this.state) return; const at = s => { this.state = s; this.send(this.view()); };
    try { at('look'); await this.quick(true); const try1 = f => this[f]().catch(e => console.error(e)).then(() => this.send(this.view())); await Promise.all(['hourly', 'junk', 'news'].map(try1)); this.grown(); if (this.mode('ai') !== 'off') await this.think(); } catch (e) { console.error(e); } finally { this.state = ''; this.S.last.all = Date.now(); this.keep(); }
  }

  // ---- 제안의 목록. src가 같은 것은 한 번에 갈아 끼우므로, 까닭이 사라진 제안은 저절로 빠진다.
  settle(src, found) {
    const S = this.S, now = Date.now(), ok = found.filter(s => this.mode(s.kind) !== 'off' && !(S.held[s.key]?.until > now)), was = new Map(S.list.map(s => [s.key, s]));
    S.list = [...S.list.filter(s => s.src !== src), ...ok.map(s => ({ ...s, src, at: was.get(s.key)?.at ?? now }))].sort((a, b) => !!b.urgent - !!a.urgent || b.at - a.at);
    for (const s of ok) if (!was.has(s.key)) this.wait.push(s.key);
  }
  drop(key) { this.S.list = this.S.list.filter(s => s.key !== key); this.keep(); }
  no(key) { const s = this.S.list.find(x => x.key === key); if (!s) return; const h = this.S.held[key] ??= { n: 0 }; h.until = Date.now() + [7, 30, 90, 365][Math.min(3, h.n++)] * DAY; this.S.no[s.kind] = (this.S.no[s.kind] ?? 0) + 1; if (s.boot) this.S.boot.push(...s.boot); this.drop(key); }
  set(id, to) { const j = JOBS.find(x => x.id === id); if (!j || !['auto', 'ask', 'off'].includes(to) || (to === 'auto' && !j.auto)) return false; this.S.mode[id] = to; if (to === 'off') this.S.list = this.S.list.filter(s => s.kind !== id); this.S.list = this.S.list.filter(s => s.key !== `auto:${id}`); this.keep(); if (to === 'auto' && !this.still) this[id === 'junk' ? 'junk' : 'quick']().catch(e => console.error(e)).then(() => this.keep()); this.guard(); return true; }

  // ---- 알림. 급하지 않으면 한 시간에 하나, 하루에 넷까지. 여럿이면 하나로 묶는다.
  tell() {
    const S = this.S, now = Date.now(), L = this.wait.map(k => S.list.find(s => s.key === k)).filter(Boolean); this.wait = L.map(s => s.key); if (!L.length || !this.alarm || this.mode('tell') === 'off') return;
    S.sent = S.sent.filter(t => now - t < DAY); const s = L.find(x => x.urgent) ?? L[0]; if (!s.urgent && (now - (S.sent.at(-1) ?? 0) < HOUR || S.sent.length >= 4)) return;
    this.wait = []; S.sent.push(now); this.alarm.say(s.key, s.title, `${s.why}${L.length > 1 ? tr`\n외 ${L.length - 1}개` : ''}`); this.keep();
  }

  // ---- 자원. 프로그램마다 평소 메모리와 프로세서를 배워 두고, 그보다 크게 벗어난 것을 찾는다.
  async quick(once) {
    const m = await this.watch.glance(), S = this.S, now = Date.now(), A = [...this.watch.A.values()].filter(a => a.can && a.name !== 'Taveuni' && !this.watch.taken.has(a.k)), st = m.st, fix = m.fix, U = new Map(); if (!m.total || !st) return;
    for (const a of A) { const u = U.get(a.label) ?? U.set(a.label, [0, 0, 0]).get(a.label); u[0] += a.use[0]; u[1] += a.use[1]; u[2]++; }
    this.hist.push({ t: now, st, K: new Map(A.map(a => [a.k, [a.avg?.cpu ?? a.use[0], a.use[1]]])) }); if (this.hist.length > 12) this.hist.shift(); const last = this.hist.slice(-3), three = once || (last.length === 3 && now - last[0].t < 40 * MIN), steady = f => three && last.every(f);
    const usual = n => (S.base[n]?.n >= 100 ? S.base[n] : null), out = [], idle = a => (a.seen ? now - a.seen : now - this.watch.start0), used = a => a.title ? `${a.label} ${a.title}` : a.label, free = (a, op) => !hold(a, op, this.watch);
    // 메모리가 정말 모자랄 때만, 그것도 한참 쓰지 않아 닫아도 되는 창이 있을 때만 끄자고 한다
    if (steady(h => h.st.mem.low || h.st.mem.at === 2)) {
      const a = this.watch.A.get(fix.out.filter(f => f.op === 'quit' && idle(this.watch.A.get(f.k)) > 30 * MIN)[0]?.k), held = m.why?.find(c => c.stuck && c.type === 'service');
      out.push({ key: 'mem', kind: 'mem', title: st.mem.low ? tr`남은 메모리 ${big(st.mem.left * MB)}` : tr`메모리 한도의 ${Math.round(st.mem.commit / st.mem.limit * 100)}% 사용`, why: a ? `${used(a)} ${big(a.use[1] * MB)}${GAP}${tr`${long(idle(a))} 동안 사용 안 함`}` : held ? tr`${held.name}에서 ${big(held.stuck * MB)}를 차지한 채 사용하지 않음` : tr`세션 ${big(m.point[3] * MB)}, 그 외 ${big((m.point[4] - m.point[3]) * MB)}`, ...(a && { pic: a.pic, act: { op: 'quit', k: a.k, name: used(a), size: a.use[1] * MB } }), look: { pc: 'use' }, urgent: steady(h => h.st.mem.low === 2) });
    }
    if (steady(h => h.st.disk.at)) { const a = A.filter(a => a.avg?.io > 5).sort((x, y) => y.avg.io - x.avg.io)[0]; out.push({ key: 'lag', kind: 'disk', title: tr`디스크 응답 ${Math.round(st.disk.avg)}ms`, why: a ? tr`${used(a)}에서 초당 ${Math.round(a.avg.io)}MB 읽고 쓰는 중` : tr`25ms를 넘으면 느려진 상태입니다.`, look: { pc: 'use' } }); }
    for (const a of A) {
      const b = usual(a.label), u = a.use, cpu = a.avg?.cpu ?? 0;
      if (b && st.mem.left < m.total * .2 && free(a, 'quit') && u[1] >= b.mem * 2 && u[1] - b.mem >= 1500 && steady(h => h.K.get(a.k)?.[1] >= b.mem * 2)) out.push({ key: `leak:${a.k}`, kind: 'mem', title: tr`${used(a)} 메모리 ${big(u[1] * MB)}`, why: tr`평소에는 ${big(b.mem * MB)}입니다. 다시 실행하면 줄어듭니다.`, pic: a.pic, act: { op: 'quit', k: a.k, name: used(a), usual: b.mem * MB, size: a.use[1] * MB }, look: { pc: 'use' } });
      // 프로세서가 바쁠 때 뒤에서 많이 쓰는 것, 또는 평소의 세 배를 넘게 이어서 쓰는 것
      const most = st.cpu.at ? 6 : b ? Math.max(12, b.cpu * 3) : Infinity;
      if (!a.slow && cpu >= most && free(a, 'slow') && steady(h => h.K.get(a.k)?.[0] >= most)) { if (this.mode('busy') === 'auto' && !once) { await this.care.slow(a.k, true, true); S.slowed[a.k] = now; } else out.push({ key: `busy:${a.k}`, kind: 'busy', title: tr`${used(a)} 프로세서 ${Math.round(cpu)}%`, why: b && cpu >= b.cpu * 2 ? tr`지난 ${long(a.avg.ms)} 평균. 평소에는 ${Math.max(1, Math.round(b.cpu))}%` : tr`지난 ${long(a.avg.ms)} 평균. 지금 쓰는 창이 아닙니다.`, pic: a.pic, act: { op: 'slow', k: a.k, name: used(a), cpu, ms: a.avg.ms }, look: { pc: 'use' } }); }
    }
    if (!once) for (const [n, [c0, m0, k]] of U) { const c = c0 / k, mem = m0 / k; const b = S.base[n] ??= { mem, cpu: c, n: 0 }, w = Math.max(.02, 1 / (b.n + 1)); b.mem += (mem - b.mem) * w; b.cpu += (c - b.cpu) * w; b.n++; b.at = now; }
    for (const [n, b] of Object.entries(S.base)) if (now - b.at > 60 * DAY) delete S.base[n]; if (once || this.hist.length >= 3) this.settle('quick', out); this.guard();
  }
  // 늦춰 둔 프로그램을 앞에 꺼내면 바로 되돌린다. 늦춘 것이 있을 때만 계속 지켜본다.
  guard() {
    const S = this.S, on = Object.keys(S.slowed).length && !this.still && !this.gone; if (!on) { if (this.eye) { this.watch.close(this.eye); this.eye = null; } return; } if (this.eye) return;
    this.eye = m => { if (m.t !== 'pc') return; for (const k of Object.keys(S.slowed)) { const a = this.watch.A?.get(k); if (!a || a.front) { delete S.slowed[k]; if (a) this.care.slow(k, false, true); this.keep(); this.guard(); } } }; this.watch.open(this.eye, 'use');
  }

  // ---- 드라이브, 휴지통, 함께 켜지는 것, 서버
  async hourly() {
    const S = this.S, now = Date.now(), { list } = await this.care.drives(), out = [], local = list.filter(d => d.model || d.kind); S.days[day(now)] = { free: Object.fromEntries(local.map(d => [d.id, d.free])) }; for (const k of Object.keys(S.days)) if (now - Date.parse(k) > 60 * DAY) delete S.days[k];
    for (const d of local) {
      const was = Object.entries(S.days).map(([k, v]) => [Date.parse(k), v.free?.[d.id]]).filter(([t, f]) => f !== undefined && now - t > 3 * DAY && now - t < 15 * DAY).sort((a, b) => a[0] - b[0])[0], a = was && (was[1] - d.free) / ((now - was[0]) / DAY), left = a > 0 ? d.free / a : Infinity, low = d.free < Math.min(d.total * .1, 40 * GB);
      if (left < 21 || low) out.push({ key: `full:${d.id}`, kind: 'disk', title: left < 21 ? tr`${call(d)} 드라이브 약 ${Math.max(1, Math.round(left))}일 뒤 가득 참` : tr`${call(d)} 드라이브 ${big(d.free)} 남음`, why: left < 21 ? tr`${big(d.free)} 남음. 최근 ${Math.round((now - was[0]) / DAY)}일 동안 하루 평균 ${big(a)} 감소` : tr`전체 ${big(d.total)}의 ${Math.round(d.free / d.total * 100)}%`, look: { pc: 'disk', drive: d.id, way: 'junk' }, urgent: d.free < Math.min(d.total * .03, 10 * GB) });
      if (d.health && d.health !== tr`정상`) out.push({ key: `sick:${d.id}`, kind: 'disk', title: tr`${call(d)} 디스크 ${d.health}`, why: tr`${d.model || d.name}의 상태 검사 결과입니다. 중요한 파일을 백업하세요.`, look: { pc: 'disk', drive: d.id, way: 'folder' }, urgent: true });
      if (d.num > 0 && d.bin >= GB) { const old = (await this.care.old(d)).filter(f => now - f.at > 30 * DAY), n = old.reduce((s, f) => s + f.size, 0); if (n >= Math.max(GB, d.total * .003)) out.push({ key: `bin:${d.id}`, kind: 'disk', title: tr`${call(d)} 휴지통 ${big(d.bin)}`, why: tr`한 달 넘은 파일 ${old.length}개 (${big(n)})`, ...(old[0]?.mark && { act: { op: 'bin', drive: d.id, picks: old.sort((a, b) => b.size - a.size).slice(0, 200).map(f => ({ id: f.mark, name: path.basename(f.from), dir: path.dirname(f.from), size: f.size, at: f.at })) } }), look: { pc: 'disk', drive: d.id, way: 'bin' } }); }
    }
    const boot = (await this.care.starts()).list, ids = boot.map(s => s.id); S.boot ??= ids;
    for (const s of boot) if (s.on && !S.boot.includes(s.id) && !kind({ name: s.name, label: s.maker, exe: s.exe })) out.push({ key: `start:${s.id}`, kind: 'start', title: tr`새 ${STARTS}: ${s.name}`, why: s.maker || tr`제작사 정보 없음`, pic: s.pic, boot: [s.id], ...(s.can && { act: { op: 'off', id: s.id, name: s.name } }), look: { pc: 'apps', way: 'starts' } });
    const servers = (await this.watch.once('ports').catch(() => null))?.list.filter(g => !g.s && now - g.born > 3 * DAY && g.use[0] < 1 && this.watch.served?.has(g.pid) && !g.busy) ?? []; if (servers.length) out.push({ key: `server:${servers.map(g => g.ports[0]).sort().join()}`, kind: 'work', title: tr`3일 넘게 켜진 서버 ${servers.length}개`, why: few(servers.map(g => `${g.name} ${g.ports[0]}`)), act: { op: 'stop', picks: servers.map(g => ({ pid: g.pid, born: this.watch.P?.get(g.pid)?.born, at: g.born, name: g.name, port: g.ports[0], mem: g.use[1] })) }, look: { pc: 'dev' } });
    this.settle('hour', out);
  }

  // ---- 하루 한 번. 바쁘지 않을 때 한다.
  async daily() {
    const now = Date.now(), L = this.S.last, due = (k, d) => now - (L[k] ?? 0) > d * DAY - HOUR, busy = (this.watch.now?.point[2] ?? this.cpu ?? 0) > 60; if (busy && now - (L.all ?? 0) < DAY + 3 * HOUR) return; // 바쁘면 미루되 세 시간까지만
    if (due('junk', 1)) await this.junk(); if (due('news', 7)) await this.news();
    const main = this.care.disk?.[0]; if (main && !busy && this.care.free() && due('scan', 7) && !this.care.scans.size) { L.scan = now; if (now - (this.care.trees.get(main.id)?.at ?? 0) > 6 * DAY) this.care.scan(main.id); } this.grown();
    if (this.mode('ai') !== 'off' && due('ai', 1)) await this.think(); L.all = Date.now();
  }
  async junk() {
    const { list } = await this.care.junk(), S = this.S, out = [], safe = list.filter(j => j.on && !j.trash && !j.items), size = safe.reduce((n, j) => n + j.size, 0), much = this.much; S.last.junk = Date.now();
    if (size >= much) {
      if (this.mode('junk') === 'auto') { const d = await this.care.clean(safe.map(j => j.id), null, { key: 'auto', auto: true }); if (d?.size > 100 * MB) this.alarm?.say('did', tr`캐시 ${big(d.size)} 정리됨`, few(safe.map(j => j.name))); }
      else out.push({ key: 'junk', kind: 'junk', title: tr`캐시 ${big(size)}`, why: `${few(safe.map(j => `${j.name} ${big(j.size)}`))}`, act: { op: 'clean', ids: safe.map(j => j.id), list: safe.map(j => [j.name, big(j.size)]), picks: safe.map(j => ({ id: j.id, name: j.name, sub: j.note, size: j.size })), size }, look: { pc: 'disk', way: 'junk' } });
    }
    if ((S.yes.junk ?? 0) >= 2 && this.mode('junk') === 'ask') out.push({ key: 'auto:junk', kind: 'junk', title: tr`캐시 자동 정리`, why: tr`${big(much)} 넘게 쌓이면 자동으로 지웁니다.`, act: { op: 'mode', id: 'junk', to: 'auto' } });
    const r = list.find(j => j.id === 'remake'); if (r?.size >= GB) out.push({ key: 'remake', kind: 'work', title: tr`오래된 코드 폴더의 패키지 ${big(r.size)}`, why: tr`두 달 넘게 바뀌지 않은 코드 폴더 ${r.items.length}개`, act: { op: 'remake', picks: r.items.map(x => ({ id: x.p, name: x.name, sub: x.at ? tr`${long(Date.now() - x.at)} 동안 변경 없음` : '', size: x.size })) }, look: { pc: 'disk', way: 'junk' } });
    this.settle('junk', out);
  }
  async news() { await this.care.news(true); this.S.last.news = Date.now(); this.newer(); }
  newer() { const list = this.care.newer().list.filter(a => a.state !== 'done').sort((a, b) => !!b.tool - !!a.tool || (a.kind === 'part') - (b.kind === 'part')); this.settle('news', list.length ? [{ key: `news:${Math.ceil(list.length / 10)}`, kind: 'news', title: tr`업데이트 ${list.length}개`, why: few([...new Set(list.map(a => a.name))], 3, list.length), look: { pc: 'apps', way: 'news' } }] : []); }
  // 지난번에 잰 것보다 크게 늘어난 폴더. 늘어난 까닭이 되는 가장 깊은 폴더를 고른다.
  grown() {
    const S = this.S, out = []; S.grown ??= {};
    for (const [id, t] of this.care.trees) {
      const was = S.grown[id]; if (was?.at === t.at) continue; const now = {}, much = Math.max(5 * GB, t.root.size * .01); for (const d of t.D.values()) if (d.size >= GB / 2 && d.p.split(/[\\/]/).length <= 8) now[d.p] = d.size;
      if (was && t.at - was.at > 2 * DAY) { const up = p => now[p] - (was.map[p] ?? 0), L = Object.keys(now).filter(p => up(p) >= much), deep = L.filter(p => !L.some(q => q !== p && q.startsWith(p) && up(q) >= up(p) * .7)).sort((a, b) => up(b) - up(a)); for (const p of deep.filter(p => p !== t.root.p && !this.care.held(p)).slice(0, 2)) out.push({ key: `grow:${p}`, kind: 'disk', title: tr`${path.basename(p)} 폴더 ${big(up(p))} 증가`, why: `${p}${GAP}${tr`${long(t.at - was.at)} 만에 ${big(now[p])}`}`, look: { pc: 'disk', drive: id, way: 'folder', p } }); this.settle('grown', out); }
      if (!was || t.at - was.at > 5 * DAY) S.grown[id] = { at: t.at, map: now };
    }
  }
  // ---- 비서가 직접 읽고 쓰는 제안. 상태에 없는 숫자를 쓴 것과 없는 이름표를 단 것은 버린다.
  async think() {
    if (!this.write) return; const S = this.S, facts = (await this.tools.computer.run()).text, N = k => JOBS.filter(j => S[k][j.id]).map(j => tr`${j.name} ${S[k][j.id]}번`).join(', '); S.last.ai = Date.now();
    const text = tr`${facts}\n이미 올라온 제안: ${S.list.filter(s => s.src !== 'ai').map(told).join(' / ') || tr`없음`}\n주인이 받아들인 것: ${N('yes') || tr`없음`}\n주인이 넘긴 것: ${N('no') || tr`없음`}`; let got = '';
    try { for await (const x of this.write(ASK, text)) got += x; } catch (e) { console.error(tr`AI 제안 실패: ${e.message}`); return; }
    this.settle('ai', this.read(got, text));
  }
  read(got, text) {
    let L; try { L = JSON.parse(got.slice(got.indexOf('['), got.lastIndexOf(']') + 1)); } catch { return []; } const out = []; if (!Array.isArray(L)) return out;
    for (const x of L.slice(0, 3)) {
      const title = String(x?.title ?? '').replace(/\s+/g, ' ').trim(), why = String(x?.why ?? '').replace(/\s+/g, ' ').trim(); if (!title || !why || title.length > 40 || why.length > 130 || [...`${title} ${why}`.matchAll(/\d[\d.,]*/g)].some(n => !text.includes(n[0].replace(/[.,]+$/, '')))) continue;
      let act; if (!x.op || !x.id) continue; if (['clean', 'quit', 'slow', 'off'].includes(x.op)) { const c = this.tools.tidy.card({ [x.op]: [String(x.id)] }); if (c.error) continue; const j = c.part.jobs[0]; if (['quit', 'slow'].includes(j.op) && (j.no || !(j.op === 'quit' ? this.watch.now?.st?.mem.at : this.watch.now?.st?.cpu.at))) continue; act = j.op === 'clean' ? { op: 'clean', ids: [j.id], list: [[j.name, big(j.size)]], picks: [{ id: j.id, name: j.name, size: j.size }], size: j.size } : j.op === 'off' ? { op: 'off', id: j.id, name: j.name } : { op: j.op, k: j.id, name: j.name, size: j.size }; }
      if (act) out.push({ key: `ai:${tag(title)}`, kind: 'ai', title, why, ...(act && { act }), look: { pc: act?.op === 'clean' ? 'disk' : act?.op === 'off' ? 'apps' : 'use' }, ai: true });
    }
    return out;
  }

  async fresh(key) {
    const s = this.S.list.find(x => x.key === key), op = s?.act?.op; if (!s) return; if (op === 'quit' || op === 'slow' || s.key === 'mem') await this.watch.glance(); if (op === 'stop') await this.watch.once('ports').catch(() => {}); if (op === 'off') this.care.boot ?? await this.care.starts(); if (s.kind === 'news') await this.care.news();
    if (op === 'clean' && !this.care.heap) this.care.junk().then(() => this.send(this.view())).catch(e => console.error(e));
  }

  // ---- 누른 제안을 하기. ids는 고른 것이고, 지금 할 수 있는 것인지 다시 본다.
  async yes(key, ids = []) {
    const s = this.S.list.find(x => x.key === key), P = s && this.plan(s); if (!P?.op) return { ok: false, why: s && !P ? tr`그사이 상황이 바뀌어 실행하지 않았습니다.` : tr`이미 끝난 제안입니다.` };
    const a = s.act, on = P.picks.filter(p => ids.includes(p.id)), one = on.length === 1 ? on[0].name : ''; if (P.picks.length && !on.length) return { ok: false, why: tr`선택한 것이 없습니다.` }; let r = { ok: false };
    if (P.op === 'mode') return { ok: this.set(a.id, a.to), text: tr`캐시 자동 정리 켜짐` };
    if (P.op === 'clean') { const how = { key, name: s.title.replace(/ [\d.,]+[KMGT]?B$/, ''), picks: on }, d = P.only ? await this.care.clean([P.only], { [P.only]: on.map(p => p.id) }, how) : await this.care.clean(on.map(p => p.id), null, how); r = !d ? { ok: false, why: tr`정리하지 못했습니다.` } : d.id ? { ok: true, name: d.name, text: cleaned(d) } : { ok: false, why: cleaned(d) };
      if (d?.cut) { this.drop(key); this.junk().catch(e => console.error(e)).then(() => { this.wait = this.wait.filter(k => k !== key); this.keep(); }); return r; } } // 중지했으면 남은 것으로 다시 제안한다
    if (P.op === 'bin') { const d = await this.care.purge(a.drive, on.map(p => p.id), key); r = d ? { ok: true, name: d.name, text: tr`${big(d.size)} 삭제됨${d.kept ? tr`. 사용 중인 파일 ${d.kept.toLocaleString(place)}개 제외` : ''}` } : { ok: false, why: tr`지우지 못했습니다.` }; await this.care.drives(); }
    // 끄거나 늦추기 바로 전에 다시 잰다. 그 사이에 쓰기 시작한 것은 뺀다.
    const now1 = async op => { await this.watch.glance(); const bad = on.map(p => [p, this.watch.A.get(p.id) ? hold(this.watch.A.get(p.id), op, this.watch, Date.now(), true) : tr`이미 종료됨`]).filter(x => x[1]); return { ok: on.filter(p => !bad.some(x => x[0] === p)), no: bad.map(([p, why]) => `${p.name}: ${why}`).join(', ') }; };
    if (P.op === 'quit') {
      const { ok, no: left } = await now1('quit'); if (!ok.length) { this.send(this.view()); return { ok: false, why: tr`끄지 않았습니다. ${left}` }; }
      const L = await Promise.all(ok.map(async p => ({ p, ...await this.care.quit(p.id) }))), out = L.filter(x => x.state === 'gone'), no = L.find(x => x.state !== 'gone'), size = out.reduce((n, x) => n + x.p.size, 0);
      r = no ? { ok: false, why: `${no.p.name}: ${{ asks: tr`저장 여부를 묻는 창이 열렸습니다.`, back: tr`창은 닫혔지만 실행 중입니다. 자원에서 강제로 끌 수 있습니다.`, no: tr`이미 종료되었거나 끌 수 없습니다.` }[no.state]}` } : { ok: true, text: tr`${one || tr`${out.length}개`} 종료됨 (메모리 ${big(size)} 확보)` + (left ? tr`. 제외: ${left}` : '') }; if (no?.state === 'no') this.drop(key);
    }
    if (P.op === 'slow') { const { no } = await now1('slow'); if (no) { this.send(this.view()); return { ok: false, why: tr`속도를 낮추지 않았습니다. ${no}` }; } await this.care.slow(a.k, true); r = { ok: true, text: tr`${a.name} 속도를 낮췄습니다` }; if (this.watch.A?.get(a.k)?.win) { this.S.slowed[a.k] = Date.now(); this.guard(); } }
    if (P.op === 'off') { this.care.boot ?? await this.care.starts(); const L = []; for (const p of on) L.push(await this.care.start(p.id, false)); const no = L.find(q => !q.ok); r = no ? { ok: false, why: no.why } : { ok: true, text: tr`${one || tr`${on.length}개`} ${STARTS}에서 꺼짐` }; }
    if (P.op === 'stop') { const seen = (await this.watch.once('ports').catch(() => null))?.list ?? [], L = on.filter(p => !seen.find(g => String(g.pid) === p.id)?.busy).map(p => this.watch.P?.get(+p.id)).filter(Boolean); for (const p of L) await this.care.stop(p, on.find(x => +x.id === p.id).name); r = L.length ? { ok: true, text: tr`서버 ${L.length}개 끔` } : { ok: false, why: tr`이미 종료되었거나 접속 중입니다.` }; }
    if (P.op === 'renew') { for (const p of on) this.care.renew(p.id).catch(e => console.error(e)).then(() => { this.newer(); this.keep(); }); this.S.yes.news = (this.S.yes.news ?? 0) + 1; this.keep(); return { ok: true, text: tr`${one || tr`${on.length}개`} 업데이트 시작` }; }
    if (r.ok) { this.S.yes[s.kind] = (this.S.yes[s.kind] ?? 0) + 1; delete this.S.held[key]; this.drop(key); } return r;
  }
}
