// 컴퓨터를 돌본다. 저장 공간, 프로그램, 자동 실행, 작업 도구를 재고, 사용자가 누른 것만 실제로 한다.
// 화면은 이름표(id)만 보내고, 무엇을 지울지는 언제나 여기서 다시 가린다. 되돌릴 수 있는 일은 되돌릴 수 있게 적어 둔다.
import { tr, place } from '../public/lang.js';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { put } from '../core/files.js';
import { look as repo } from './repos.js';
import { TOOLS, probe } from './tools.js';
import { speak } from './spec.js';
const os = await import(process.platform === 'win32' ? './win.js' : './mac.js');

export const canCare = os.can;
const MB = 1048576, id = s => createHash('sha1').update(s).digest('hex').slice(0, 16), DAY = 86400_000;
const has = p => { try { return fs.lstatSync(p); } catch { return null; } };
const NEVER = canCare ? os.never().map(os.same) : [], KEEP = canCare ? os.keep().map(os.same) : [];
const sep = path.sep, inside = (p, d) => p === d || p.startsWith(d.endsWith(sep) ? d : d + sep);

export class Care {
  // send: 모든 창에 알린다. watch: 지금 켜져 있는 프로그램. mine: 앱과 앱의 자료, 연결한 문서가 있는 폴더.
  constructor({ data, send, watch, mine }) {
    Object.assign(this, { data, send, watch, mine, trees: new Map(), scans: new Map(), sizes: new Map(), slowed: new Map(), doing: null });
    this.icons = path.join(data, 'icons'); this.file = path.join(data, 'care.json'); this.log = []; this.book = {};
    try { this.log = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch {}
    this.past = {}; try { this.past = JSON.parse(fs.readFileSync(path.join(data, 'past.json'), 'utf8')); } catch {}
    this.gain = { since: null, size: 0, n: 0, auto: 0, days: {} }; try { Object.assign(this.gain, JSON.parse(fs.readFileSync(path.join(data, 'gain.json'), 'utf8'))); } catch { for (const l of this.log) if (!l.undone) this.add(l); }
    try { this.book = JSON.parse(fs.readFileSync(path.join(this.icons, 'book.json'), 'utf8')); } catch {}
  }

  // ---- 프로그램의 이름과 그림. 실행 파일마다 한 번만 읽는다.
  name(p) { return this.book[p]; }
  learn(list) {
    const todo = [...new Set(list)].filter(p => p && !this.book[p]).slice(0, 60); if (!canCare || !todo.length || this.learning) return;
    fs.mkdirSync(this.icons, { recursive: true });
    this.learning = os.about(todo.map(p => [p, path.join(this.icons, `${id(p)}.png`)])).then(m => { for (const p of todo) { const a = m.get(p) ?? {}; this.book[p] = { what: a.what ?? '', product: a.product ?? '', maker: a.maker ?? '', pic: a.pic ? id(p) : '' }; } put(path.join(this.icons, 'book.json'), JSON.stringify(this.book)); }).catch(e => console.error(e)).finally(() => { this.learning = null; });
  }
  async pictures(list, soon) { // [{ icon, … }] 에 pic을 붙인다. 처음 읽는 그림이 있으면 soon을 먼저 부른다.
    fs.mkdirSync(this.icons, { recursive: true }); const need = [];
    for (const a of list) if (a.icon) { a.pic = id(a.icon); if (!has(path.join(this.icons, `${a.pic}.png`))) need.push([a.icon, path.join(this.icons, `${a.pic}.png`)]); }
    if (need.length) { const no = new Set(need.map(n => n[0])); soon?.(p => !no.has(p)); await os.icons(need).catch(() => {}); } for (const a of list) if (a.pic && !has(path.join(this.icons, `${a.pic}.png`))) a.pic = '';
    return list;
  }

  // ---- 한 일의 기록과 되돌리기
  // 앱이 한 일을 날마다 더한다. size는 실제로 빈 자리만 센다. 휴지통으로 보낸 것은 휴지통을 비울 때 센다.
  add(l, by = 1) {
    if (l.what === 'fast') return; const G = this.gain, free = ['clean', 'empty', 'cut'].includes(l.what) && !l.marks ? l.size ?? 0 : 0, k = new Date(l.at).toLocaleDateString('sv'), d = G.days[k] ??= [0, 0];
    G.since = Math.min(G.since ?? l.at, l.at); G.size += free * by; G.n += by; if (l.auto) G.auto += by; d[0] += free * by; d[1] += by; if (d[1] <= 0) delete G.days[k]; put(path.join(this.data, 'gain.json'), JSON.stringify(G));
  }
  note(e) { const l = { id: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, at: Date.now(), ...e }; this.log.unshift(l); this.add(l); this.log.length = Math.min(this.log.length, 300); this.keep(); return l; }
  keep() { put(this.file, JSON.stringify(this.log)); this.moved?.(); this.send({ t: 'did', list: this.did() }); }
  did() { return this.log.slice(0, 60).map(({ marks, was, ...l }) => ({ ...l, back: !l.undone && !!(marks?.length || was) })); }
  async undo(key) {
    const l = this.log.find(x => x.id === key); if (!l || l.undone) return tr`되돌릴 수 없습니다.`;
    if (l.marks?.length) { const o = await os.restore(l.marks), no = o.filter(x => !x.ok); if (no.length === o.length) return no[0]?.more || tr`휴지통에 없습니다.`; l.undone = Date.now(); if (no.length) l.why = tr`${no.length}개는 되돌리지 못함`; for (const p of l.paths ?? []) this.shrink(p.at, -p.size); }
    else if (l.was?.start) { const r = await os.start(l.was.start, l.was.on); if (!r.ok) return r.why || tr`바꾸지 못했습니다.`; l.undone = Date.now(); }
    else return tr`되돌릴 수 없습니다.`;
    this.add(l, -1); this.keep(); return '';
  }

  // ---- 지켜야 할 곳
  // 시스템과 프로그램이 쓰는 폴더는 안까지, 바탕 화면이나 문서 같은 폴더는 그 자체를 지킨다. 앱과 앱의 자료도 지킨다.
  held(p) {
    const at = os.same(p), near = d => inside(at, d) || inside(d, at);
    if (path.parse(at).root === at) return tr`드라이브 전체`;
    if (this.mine().map(os.same).some(near)) return tr`이 앱이 쓰는 폴더`;
    if (NEVER.some(near)) return tr`시스템과 프로그램이 쓰는 폴더`;
    return KEEP.some(d => inside(d, at)) ? tr`기본 폴더` : '';
  }

  // ---- 드라이브
  // 맥에서 전체 디스크 접근 권한이 없으면 폴더 검사는 사람이 누를 때만 한다. 스스로 하면 허용할지 묻는 창이 갑자기 뜬다.
  free() { return os.full?.() ?? true; }
  async drives() { this.disk = await os.disks(); for (const d of this.disk) this.recall(d); return { t: 'drives', settings: Object.keys(os.settings), full: os.full?.() ?? true, list: this.disk.map(d => ({ ...d, scan: this.trees.get(d.id)?.at ?? 0, scanning: this.scans.get(d.id)?.say ?? null })) }; }
  saved(d) { return path.join(this.data, `disk-${d.id.replace(/\W+/g, '_') || 'root'}.txt`); }
  recall(d) { if (this.trees.has(d.id) || this.scans.has(d.id)) return; try { const [first, ...l] = fs.readFileSync(this.saved(d), 'utf8').split('\n'), t = this.tree(+first); for (const x of l) if (x) t.take(x.split('\t')); t.link(); this.trees.set(d.id, t); } catch {} }
  tree(at) {
    const D = new Map(), F = new Map(), G = [];
    return { at, D, F, G, take([k, p, size, a, b, c]) { if (k === 'D') D.set(p, { p, size: +size, n: +a, at: +b, shut: c === '1', kids: [] }); else if (k === 'F') F.set(p, { p, size: +size, at: +a, file: true }); else if (k === 'G') G.push(p); },
      link() { for (const x of [...D.values(), ...F.values()]) { const up = D.get(path.dirname(x.p)) ?? D.get(path.dirname(x.p).replace(/[\\/]$/, '')); if (up && up !== x) up.kids.push(x); } this.root = [...D.values()].reduce((a, b) => (b.p.length < a.p.length ? b : a)); } };
  }
  scan(key) {
    const d = this.disk?.find(x => x.id === key); if (!d || this.scans.has(key)) return;
    const t = this.tree(Date.now()), raw = [String(t.at)], s = { say: { files: 0, bytes: 0 } }; let last = 0;
    this.scans.set(key, s); const tell = () => this.send({ t: 'scanning', drive: key, ...s.say });
    const { job, stop } = os.scan(d, 8 * MB, c => { if (c[0] === 'P') { s.say = { files: +c[1], bytes: +c[2] }; if (Date.now() - last > 400) { last = Date.now(); tell(); } } else if (c[0] === 'E') t.done = true; else { t.take(c); raw.push(c.join('\t')); } });
    s.stop = () => { s.off = true; stop(); }; tell();
    job.catch(e => { console.error(e); }).then(async () => { this.scans.delete(key); if (t.done && !s.off) { t.link(); this.trees.set(key, t); put(this.saved(d), raw.join('\n')); this.heap = null; } this.send({ t: 'scanned', drive: key, ok: !!t.done && !s.off }); this.send(await this.drives()); });
  }
  // 재고 난 뒤에 지운 만큼 나무에서 뺀다. 다시 재지 않아도 화면이 맞는다.
  shrink(p, size) { for (const t of this.trees.values()) { const x = t.D.get(p) ?? t.F.get(p); if (!x && ![...t.D.keys()].some(d => inside(p, d))) continue; if (x) x.gone = size > 0; for (let at = path.dirname(p), was = ''; at !== was; was = at, at = path.dirname(at)) { const d = t.D.get(at) ?? t.D.get(at.replace(/[\\/]$/, '')); if (d) d.size = Math.max(0, d.size - size); } } }
  tag(x) { return { p: x.p, name: path.basename(x.p) || x.p, size: x.size, at: x.at, n: x.n ?? 1, file: !!x.file, shut: !!x.shut, held: this.held(x.p) }; }
  folder(key, p) {
    const t = this.trees.get(key); if (!t) return null; const d = t.D.get(p) ?? t.root, live = d.kids.filter(k => !k.gone && (k.size > 0 || k.shut)), list = live.sort((a, b) => b.size - a.size).slice(0, 200), sum = list.reduce((n, k) => n + k.size, 0), up = [];
    for (let q = d; q; q = q === t.root ? null : t.D.get(path.dirname(q.p)) ?? t.root) up.unshift({ p: q.p, name: q === t.root ? this.disk.find(x => x.id === key)?.name ?? key : path.basename(q.p) });
    return { t: 'folder', drive: key, p: d.p, size: d.size, up, list: list.map(k => this.tag(k)), rest: Math.max(0, d.size - sum) };
  }
  large(key) { const t = this.trees.get(key); if (!t) return null; return { t: 'large', drive: key, list: [...t.F.values()].filter(f => !f.gone && f.size >= 100 * MB).sort((a, b) => b.size - a.size).slice(0, 300).map(f => ({ ...this.tag(f), dir: path.dirname(f.p) })) }; }

  // 같은 파일. 크기가 같은 것끼리 앞, 가운데, 끝을 읽어 견준다. 지우기 전에는 처음부터 끝까지 다시 견준다.
  async twins(key, tell) {
    const t = this.trees.get(key); if (!t) return null; const G = new Map(); for (const f of t.F.values()) if (!f.gone && !this.held(f.p)) (G.get(f.size) ?? G.set(f.size, []).get(f.size)).push(f);
    const todo = [...G.values()].filter(l => l.length > 1).sort((a, b) => b[0].size - a[0].size), out = []; let n = 0;
    for (const l of todo) { const H = new Map(); for (const f of l) { const h = await taste(f.p).catch(() => null); if (h) (H.get(h) ?? H.set(h, []).get(h)).push(f); } for (const s of H.values()) if (s.length > 1) out.push({ size: s[0].size, list: s.sort((a, b) => a.at - b.at).map(f => ({ ...this.tag(f), dir: path.dirname(f.p) })) }); if (++n % 20 === 0) tell(n / todo.length); }
    this.same = out; return { t: 'twins', drive: key, list: out.sort((a, b) => b.size * (b.list.length - 1) - a.size * (a.list.length - 1)).slice(0, 100) };
  }

  // ---- 정리할 것
  running() { return new Set([...(this.watch.P?.values() ?? [])].map(p => p.name.toLowerCase())); }
  // 방금 찾은 것은 다시 재지 않고, 재고 있으면 그 결과를 함께 기다린다.
  junk(tell) {
    if (this.heap && Date.now() - this.heap.at < 600_000) return Promise.resolve(this.heap);
    this.told ??= new Set(); if (tell) { this.told.add(tell); for (const x of this.part ?? []) tell(x); }
    return this.finding ??= this.find(x => { for (const f of this.told) f(x); }).finally(() => { this.finding = null; this.part = null; this.told.clear(); });
  }
  // 다 재기를 오래 기다리지 않는다. 아직 못 잰 것은 지난번 크기로 알린다.
  async soon(ms = 12_000) {
    if (this.heap && Date.now() - this.heap.at < 6 * 3600e3) return this.heap;
    const all = this.junk().catch(() => null), r = await Promise.race([all, new Promise(r => setTimeout(r, ms))]); if (r) return r;
    const L = [...(this.part ?? [])], known = new Set(L.map(x => x.id)); for (const j of this.list) if (!known.has(j.id) && this.past[j.id]) { const x = this.card({ ...j, ...this.past[j.id] }); if (x) L.push(x); }
    return { t: 'junk', list: this.near = L.sort((a, b) => b.size - a.size), more: true };
  }
  async find(tell) {
    const gen = this.gen = (this.gen ?? 0) + 1;
    const live = this.running(), busy = b => !!b && [...live].some(n => n === b || n.replace(/\.exe$/, '').replace(/[^a-z0-9]/g, '') === b), J = os.junk(), out = this.part = [];
    for (const j of J) { j.stuck = j.busy?.filter(busy) ?? []; j.use = (j.each ? j.each.filter(e => !busy(e.busy)).flatMap(e => e.at) : j.at); }
    this.list = J; const size = async j => { const m = j.use.length ? await os.sum(j.use, j.days ?? 0, !!j.self) : new Map(); j.size = [...m.values()].reduce((n, x) => n + x.size, 0); j.n = [...m.values()].reduce((n, x) => n + x.n, 0); this.past[j.id] = { size: j.size, n: j.n }; const x = this.card(j); if (x) { out.push(x); tell?.(x); } };
    const q = [...J]; await Promise.all([1, 2, 3, 4].map(async () => { while (q.length) await size(q.shift()).catch(e => console.error(e)); }));
    for (const j of this.remade()) { this.list.push(j); const x = this.card(j); if (x) { out.push(x); tell?.(x); } }
    put(path.join(this.data, 'past.json'), JSON.stringify(this.past)); const heap = { t: 'junk', list: out.sort((a, b) => b.size - a.size), at: Date.now() }; if (gen === this.gen) this.heap = heap; return heap;
  }
  card(j) { return j.size < MB ? null : { id: j.id, name: j.name, note: j.note, size: j.size, n: j.n, on: !!j.on && !j.stuck?.length, stuck: !!j.stuck?.length, trash: !!j.trash, items: j.trash || j.rows ? (j.rows ?? j.use.map(p => ({ p, name: path.basename(p), size: has(p)?.size ?? 0 }))).slice(0, 60) : null }; }
  // 두 달 넘게 손대지 않은 프로젝트의, 명령 하나로 다시 만들 수 있는 폴더
  remade() {
    const rows = [], old = Date.now() - 60 * DAY;
    for (const t of this.trees.values()) for (const d of t.D.values()) {
      const name = path.basename(d.p), near = os.REMAKE[name]; if (!near || d.gone || d.size < 50 * MB || this.held(d.p)) continue; const up = path.dirname(d.p);
      if (up.split(sep).some(s => s in os.REMAKE) || !near.some(f => has(path.join(up, f)))) continue; let last = 0; try { for (const f of fs.readdirSync(up, { withFileTypes: true })) if (f.name !== name && !(f.name in os.REMAKE)) last = Math.max(last, has(path.join(up, f.name))?.mtimeMs ?? 0); } catch { continue; }
      const deep = [...t.D.values()].filter(x => inside(x.p, up) && !inside(x.p, d.p) && x !== t.D.get(up) && !x.p.slice(up.length).split(sep).some(s => s in os.REMAKE)); for (const x of deep) last = Math.max(last, x.at); if (last > old) continue;
      rows.push({ p: d.p, name: `${path.basename(up)}${sep}${name}`, size: d.size, at: last });
    }
    return rows.length ? [{ id: 'remake', name: tr`오래된 프로젝트의 패키지`, note: tr`두 달 넘게 바뀌지 않은 프로젝트입니다. 설치 명령으로 다시 받습니다.`, rows: rows.sort((a, b) => b.size - a.size), use: rows.map(r => r.p), pick: true, self: true, whole: true, size: rows.reduce((n, r) => n + r.size, 0), n: rows.length }] : [];
  }
  // only: 여러 개 가운데 고른 것만. { id: [경로] }
  async clean(ids, only, tell, auto) {
    this.heap = null; this.gen = (this.gen ?? 0) + 1; for (const id of ids) delete this.past[id];
    const jobs = (this.list ?? []).filter(j => ids.includes(j.id) && !j.stuck?.length); let size = 0, kept = 0; const names = [], marks = [], paths = [];
    for (const j of jobs) {
      const at = Array.isArray(only?.[j.id]) ? j.use.filter(p => only[j.id].includes(p)) : j.use; if (!at.length) continue; names.push(j.name); let r;
      if (j.trash) { r = { size: 0, kept: 0 }; for (const p of at) { const n = has(p)?.size ?? 0, [o] = await os.trash([p]); if (o?.ok) { r.size += n; paths.push({ at: p, size: n }); if (o.more) marks.push(o.more); } else r.kept++; } }
      else { r = await os.wipe(at, j.days ?? 0, !!j.self, n => tell?.({ name: j.name, size: size + n })); if (j.whole) for (const p of at) this.shrink(p, j.rows.find(x => x.p === p)?.size ?? 0); else for (const p of at) this.shrink(p, r.size / at.length); }
      size += r.size; kept += r.kept; tell?.({ name: j.name, size });
    }
    if (!names.length) return null; return this.note({ what: 'clean', name: names.join(', '), size, kept, ...(auto && { auto }), ...(marks.length && { marks, paths }) });
  }
  // 파일이나 폴더를 휴지통으로. 휴지통보다 크면 보내지 않는다. 윈도우가 묻지 않고 지울 수 있기 때문이다.
  async trash(list) {
    const ok = [], marks = [], no = []; let size = 0;
    for (const p of list) {
      const why = this.held(p), t = [...this.trees.values()].find(x => x.D.has(p) || x.F.has(p)), x = t && (t.D.get(p) ?? t.F.get(p)); if (why || !x || x.gone) { no.push({ p, why: why || tr`목록에 없는 파일` }); continue; }
      const d = this.disk?.find(d => inside(os.same(p), os.same(d.at))); if (os.windows && d && (d.room === 0 || (d.room > 0 && x.size > d.room - d.bin))) { no.push({ p, why: tr`휴지통보다 큼` }); continue; }
      const [o] = await os.trash([p]); if (!o?.ok) { no.push({ p, why: o?.more || tr`사용 중이거나 권한 없음` }); continue; }
      ok.push({ at: p, size: x.size }); if (o.more) marks.push(o.more); size += x.size; this.shrink(p, x.size);
    }
    const did = ok.length ? this.note({ what: 'trash', name: ok.length > 1 ? tr`${path.basename(ok[0].at)} 외 ${ok.length - 1}개` : path.basename(ok[0].at), size, marks, paths: ok }) : null;
    return { did, no };
  }
  async twin(list) { // 하나는 반드시 남기고, 지우기 직전에 끝까지 같은지 본다
    const out = []; for (const p of list) { const g = this.same?.find(s => s.list.some(f => f.p === p)), stay = g?.list.find(f => !list.includes(f.p) && has(f.p)); if (stay && (await whole(p).catch(() => 1)) === (await whole(stay.p).catch(() => 2))) out.push(p); }
    const r = await this.trash(out); for (const p of list) if (!out.includes(p)) r.no.push({ p, why: tr`같은 파일인지 확인 실패` }); return r;
  }
  async bin(key) { const d = this.disk?.find(x => x.id === key); return d ? { t: 'bin', drive: key, size: d.bin, list: (await os.inBin(d)).sort((a, b) => b.size - a.size).slice(0, 100).map(f => ({ ...f, name: path.basename(f.from), dir: path.dirname(f.from) })) } : null; }
  old(d) { return os.inBin(d); }
  async empty(key) { const d = this.disk?.find(x => x.id === key); if (!d || !await os.empty(d)) return null; const gone = l => l.marks?.some(m => inside(os.same(m), os.same(d.at))); for (const l of this.log) if (gone(l)) delete l.marks; return this.note({ what: 'empty', name: tr`휴지통 ${d.id}`, size: d.bin }); }

  // ---- 켜져 있는 프로그램
  group(k) { const a = this.watch.A?.get(k); return a && a.can ? a : null; }
  async quit(k, force) {
    const a = this.group(k); if (!a) return { state: 'no', why: tr`끌 수 없는 프로그램입니다.` }; const mem = a.use[1], ps = a.ps;
    if (force) { await os.kill(ps); return this.gone(k, ps, a, mem, 5000); }
    const n = await os.quit(ps); return n ? this.gone(k, ps, a, mem, 12_000) : { state: 'back' }; // 창이 없으면 그냥 끌지 묻는다
  }
  async gone(k, ps, a, mem, ms) {
    const alive = p => { try { process.kill(p.pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
    for (const t = Date.now(); Date.now() - t < ms;) { if (!ps.some(alive)) { this.note({ what: 'quit', name: a.label, size: mem * MB }); return { state: 'gone' }; } await new Promise(r => setTimeout(r, 250)); }
    const windows = await os.show(ps).catch(() => false); return { state: windows ? 'asks' : 'back' };
  }
  show(k) { const a = this.group(k); return a && os.show(a.ps); }
  async slow(k, on, auto) { const a = this.group(k); if (!a) return; if (await os.slow(a.ps, on)) { on ? this.slowed.set(k, true) : this.slowed.delete(k); this.note({ what: on ? 'slow' : 'fast', name: a.label, ...(auto && { auto }) }); } }

  async stop(p, name) { if (await os.kill([{ pid: p.id, born: p.born }])) this.note({ what: 'stop', name, size: p.mem * MB }); }

  // ---- 설치한 프로그램과 자동 실행
  async apps(tell) {
    if (!this.app && tell) { try { tell({ t: 'apps', list: JSON.parse(fs.readFileSync(path.join(this.data, 'apps.json'), 'utf8')), more: true }); } catch {} } // 처음에는 지난번 목록부터 보인다
    this.app = null; const l = await this.installed();
    // 프로그램이 적어 둔 크기는 틀릴 때가 있다. 잰 값이 있으면 그것을 쓰고, 재지 않았는데 터무니없이 크면 비운다.
    // 여러 프로그램이 같은 폴더를 적어 두었으면(Adobe 등) 그 안에서 이름이 같은 폴더를 찾는다.
    const n = new Map(), flat = t => t.toLowerCase().replace(/[^a-z0-9가-힣]/g, ''); for (const a of l) if (a.at) n.set(a.at, (n.get(a.at) ?? 0) + 1);
    for (const a of l) { const d = a.at && (n.get(a.at) > 1 ? this.under(a.at).find(k => flat(path.basename(k.p)) === flat(a.name))?.size : this.sized(a.at)); if (d) a.size = d; else if (a.size > 100 * 1024 * MB) a.size = 0; }
    const view = ok => ({ t: 'apps', list: l.map(({ at, icon, ...a }) => ({ ...a, ...(ok && !ok(icon) && { pic: '' }), has: !!at })).sort((a, b) => b.size - a.size) });
    await this.pictures(l, ok => tell?.({ ...view(ok), more: true })); const now = view(); put(path.join(this.data, 'apps.json'), JSON.stringify(now.list)); return now;
  }
  under(p) { for (const t of this.trees.values()) { const d = t.D.get(p); if (d) return d.kids; } return []; }
  sized(p) { for (const t of this.trees.values()) { const d = t.D.get(p) ?? t.D.get(p.replace(/[\\/]$/, '')); if (d) return d.size; } return 0; }
  async cut(key) { const a = (await this.installed()).find(x => x.id === key); if (!a) return { ok: false }; const r = await os.cut(a, p => this.sized(p)); if (r.ok) this.note({ what: 'cut', name: a.name, size: r.size ?? a.size, ...(r.marks && { marks: r.marks }) }); return r; }
  async starts(tell) {
    await this.installed(); const l = await os.starts(); this.boot = l; for (const s of l) { s.exe = s.exe?.replace(/%([^%]+)%/g, (m, n) => process.env[n] ?? m) ?? ''; s.dir = s.fam ? '' : s.exe && path.isAbsolute(s.exe) && own(path.dirname(s.exe)) ? path.dirname(s.exe) : ''; s.icon = s.fam ? (this.app?.find(a => a.store && a.id.includes(s.fam.split('_')[0]) && a.id.endsWith(s.fam.split('_')[1]))?.icon || this.app?.find(a => a.icon && a.name.includes(s.name))?.icon) ?? '' : s.exe; if (s.fam) s.dir = s.icon.match(/^.*[\\/]WindowsApps[\\/][^\\/]+/i)?.[0] ?? ''; }
    const L = this.live(), heavy = s => { const e = s.exe && os.same(s.exe), d = s.dir && os.same(s.dir); return L.reduce((n, [at, p]) => n + (at === e || (d && inside(at, d)) ? p.mem : 0), 0) * MB; };
    const view = ok => ({ t: 'starts', list: l.map(s => { const b = this.book[s.exe]; return { id: s.id, name: this.called(s), maker: b?.maker || (s.fam && l.filter(x => x.fam === s.fam).length > 1 ? s.id.split('\\').pop().replace(/(Startup)?(Task)?$/i, '') : ''), lost: !!s.exe && path.isAbsolute(s.exe) && !has(s.exe), on: s.on, can: s.can, mem: heavy(s), pic: ok && !ok(s.icon) ? '' : s.pic }; }).sort((a, b) => b.on - a.on || b.can - a.can || a.name.localeCompare(b.name, place)) });
    await this.pictures(l, ok => tell?.(view(ok))); const names = l.filter(s => s.exe && !this.book[s.exe]).map(s => [s.exe, path.join(this.icons, `${id(s.exe)}.png`)]); if (names.length) { const m = await os.about(names).catch(() => new Map()); for (const [p, a] of m) this.book[p] = { what: a.what, product: a.product, maker: a.maker, pic: a.pic ? id(p) : '' }; }
    return view();
  }
  called(s) { const b = this.book[s.exe]; return s.fam || !b ? s.name : clear(b.what, b.product, s.name); }
  async start(key, on) { const s = this.boot?.find(x => x.id === key); if (!s?.can) return { ok: false, why: tr`관리자 권한이 필요합니다.` }; const r = await os.start(key, on); if (r.ok) this.note({ what: on ? 'on' : 'off', name: this.called(s), was: { start: key, on: !on } }); return r; }

  // ---- 서비스와 예약 작업. 윈도우나 맥에 들어 있는 것은 목록에 넣지 않는다.
  async services(soon) { const l = await os.services(); this.serve = l; return this.listed('services', l, soon); }
  // 그림을 처음 읽을 때는 목록부터 보내고 그림은 뒤에 붙인다.
  async listed(t, l, soon) { const pics = l.map(s => ({ s, icon: s.exe })), out = ok => ({ t, list: pics.map(({ s: { exe, ...s }, pic }) => ({ ...s, pic: pic && ok(exe) ? pic : '' })).sort((a, b) => b.on - a.on || a.name.localeCompare(b.name)) }); await this.pictures(pics.filter(p => /\.exe$/i.test(p.icon) && has(p.icon)), ok => soon?.(out(ok))); return out(() => true); }
  async service(key, how) { const s = this.serve?.find(x => x.id === key); if (!s || !['auto', 'hand', 'off', 'run', 'stop'].includes(how)) return { ok: false }; const r = await os.service(key, how); if (r.ok && ['auto', 'hand', 'off'].includes(how) && how !== s.how) this.note({ what: how === 'off' ? 'off' : 'on', name: s.name, service: true }); return r; }
  async tasks(soon) { if (!os.tasks) return { t: 'tasks', list: null }; const l = await os.tasks(); this.plan = l; return this.listed('tasks', l, soon); }
  async task(key, on) { const s = this.plan?.find(x => x.id === key); if (!s) return { ok: false }; const r = await os.task(key, on); if (r.ok) this.note({ what: on ? 'on' : 'off', name: s.name, service: true }); return r; }
  async health() { const [drives, cards, stops] = await Promise.all([os.vitals().catch(() => []), os.card().catch(() => []), os.stops().catch(() => [])]); return { t: 'health', drives, cards, stops: stops.slice(0, 30) }; }

  // ---- 사양. 켜 둔 동안 바뀌지 않으므로 한 번만 읽는다.
  spec() { return this.specs ??= os.spec().then(r => ({ t: 'spec', ...speak(r) })).catch(e => { this.specs = null; throw e; }); }

  // ---- 작업 환경: 새 판, 도구, 프로젝트
  // 확인한 목록은 여섯 시간 동안 다시 쓴다. 설치는 한 번에 하나씩, 누른 차례대로 한다.
  async news(again) { if (again || !this.fresh || Date.now() - this.fresh.at > 6 * 3600_000) await (this.asking ??= this.check().finally(() => { this.asking = null; })); return this.newer(); }
  async check() {
    const l = await os.news(), was = new Map((this.fresh?.list ?? []).filter(a => a.state === 'wait' || a.state === 'on').map(a => [a.id, a])); if (!l) return void (this.fresh = { at: Date.now(), shop: '', list: [] });
    const A = await this.installed().catch(() => []), flat = t => t.toLowerCase().replace(/[^a-z0-9가-힣]/g, ''), tool = i => TOOLS.find(t => { const k = (t[os.shop] ?? '').toLowerCase().replace(/\.(\d[\w.]*|lts)$/, ''); return k && (i === k || i.startsWith(`${k}.`) || i.startsWith(`${k}@`)); }), many = l.map(a => tool(a.id.toLowerCase())?.id);
    const list = l.map((a, i) => {
      const n = flat(a.name = a.name.replace(/\s{3,}.*$/, '')), app = A.find(x => x.name === a.name) ?? A.find(x => flat(x.name) === n) ?? (n.length > 5 ? A.find(x => flat(x.name).startsWith(n)) : null), t = tool(a.id.toLowerCase());
      return { ...a, name: t && many.filter(k => k === t.id).length === 1 ? t.name : tidy(a.name, a.from), kind: t ? 'app' : a.kind ?? (app?.part || os.isPart(a.name) ? 'part' : 'app'), tool: t?.id ?? '', icon: app?.icon ?? '', roots: app ? this.roots(app, A) : [] };
    });
    await this.pictures(list); this.fresh = { at: Date.now(), shop: os.shop, list: list.map(a => (was.has(a.id) ? Object.assign(a, { state: was.get(a.id).state }) : a)) };
  }
  installed() { return this.app ? Promise.resolve(this.app) : (this.apping ??= os.apps().finally(() => { this.apping = null; })).then(l => (this.app = l)); }
  // 이 프로그램만 쓰는 폴더. 여러 프로그램이 함께 쓰는 폴더나 너무 넓은 폴더는 뺀다.
  roots(a, A) { return [a.at, a.icon && path.dirname(a.icon)].filter(d => d && path.isAbsolute(d) && own(d) && A.filter(x => x.at === d).length < 2).map(os.same); }
  live() { const w = this.watch; return [...(w.P?.values() ?? [])].map(p => [w.exe.get(p.id), p]).filter(x => x[0]).map(([at, p]) => [os.same(at), p]); }
  newer() { const L = this.live(), me = os.same(process.execPath), cmd = id => TOOLS.find(t => t.id === id)?.cmd, f = this.fresh ?? { at: 0, shop: '', list: [] }; return { t: 'news', at: f.at, shop: f.shop, list: f.list.map(({ roots, icon, tool, ...a }) => ({ ...a, tool: !!tool, run: L.some(([at]) => roots.some(d => inside(at, d)) || (tool && path.basename(at).replace(/\.exe$/, '') === cmd(tool))), mine: (tool === 'node' && !!has(path.join(path.dirname(process.execPath), os.windows ? 'npm.cmd' : 'npm'))) || roots.some(d => inside(me, d)) })) }; }
  inLine(f) { const r = (this.turn ?? Promise.resolve()).then(f); this.turn = r.catch(() => {}); return r; }
  async renew(key) {
    const find = () => this.fresh?.list.find(x => x.id === key), a = find(), set = (state, why) => { const x = find(); if (x) Object.assign(x, { state, why }); this.send(this.newer()); };
    if (!a || ['wait', 'on', 'done'].includes(a.state)) return { ok: false }; set('wait');
    return this.inLine(async () => {
      if (find()?.state !== 'wait') return { ok: false, off: true }; set('on'); const r = await os.renew(key).catch(e => ({ ok: false, why: String(e?.message ?? e).slice(0, 160) }));
      set(r.ok ? 'done' : 'no', r.ok ? '' : r.why || tr`설치하지 못했습니다.`); if (r.ok) { this.note({ what: 'renew', name: a.name, more: `${a.from} → ${a.to}` }); this.renewed?.(); } return r;
    });
  }
  unrenew(key) { const a = this.fresh?.list.find(x => x.id === key); if (a?.state === 'wait') { a.state = ''; this.send(this.newer()); } }
  async tools() { return { t: 'tools', list: await probe(os.windows) }; }
  async get(key) { const t = TOOLS.find(x => x.id === key), at = t?.[os.shop]; if (!at) return { ok: false }; const r = await this.inLine(() => os.get(at)); if (r.ok) this.note({ what: 'get', name: t.name }); return r; }
  async projects() { if (!this.trees.size) await this.drives(); const at = [...this.trees.values()].flatMap(t => t.G).filter(p => !this.held(p) && !p.split(sep).slice(1).some(s => s.startsWith('.') || s === 'node_modules' || s === 'site-packages')); return { t: 'projects', known: this.trees.size > 0, list: await repo([...new Set(at)].slice(0, 80)) }; }
}

// 한 프로그램만 들어 있다고 볼 수 있는 폴더인지. 윈도우 폴더, Program Files 바로 아래 같은 곳은 아니다.
const own = d => { const s = path.resolve(d).split(sep).filter(Boolean); return s.length > (os.windows ? 2 : 1) && !/^(windows|system|usr)$/i.test(s[os.windows ? 1 : 0]) && !/^(common files|programs|local|roaming|bin|applications|windowsapps|microsoft|package cache)$/i.test(s.at(-1)); };
// 이름 끝에 붙은 버전과 (x64)는 옆에 따로 적으므로 뺀다.
export function tidy(name, ver = '') { let n = name.trim(); for (let i = 0; i < 3; i++) n = n.replace(/\s*[-–]?\s*\((x64|64-bit|x64 edition|user|system)\)$/i, '').replace(/\s*[-–]?\s*(version\s+)?v?(\d+(?:\.\d+)+)$/i, (m, _, v) => (ver.startsWith(v) || v.startsWith(ver) ? '' : m)).trim(); return n || name; }
// 화면에 보일 이름. 설명이 너무 길거나 비어 있으면 제품 이름, 그것도 없으면 파일 이름을 쓴다.
export function clear(what, product, name) { const ok = s => s && s.length > 1 && s.length <= 40 && !/^(application|app|setup|launcher|program|windows® .*|microsoft® windows® .*)$/i.test(s); return (ok(what) ? what : ok(product) ? product : name).replace(/[™®]/g, '').replace(/\.exe$/i, '').trim(); }

async function taste(p) { const f = await fs.promises.open(p, 'r'); try { const { size } = await f.stat(), n = 256 * 1024, b = Buffer.alloc(n), h = createHash('sha1').update(String(size)); for (const at of [0, Math.floor(size / 2), Math.max(0, size - n)]) { const { bytesRead } = await f.read(b, 0, n, at); h.update(b.subarray(0, bytesRead)); } return h.digest('hex'); } finally { await f.close(); } }
function whole(p) { return new Promise((r, x) => { const h = createHash('sha256'); fs.createReadStream(p, { highWaterMark: 1 << 20 }).on('data', d => h.update(d)).on('error', x).on('end', () => r(h.digest('hex'))); }); }

export const { reveal, open, settings, boot, pick, exe, launch } = os;
