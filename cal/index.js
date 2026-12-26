// 캘린더, 날짜 있는 할 일, 메모. 이 컴퓨터에 먼저 적고, 이어 둔 캘린더와 맞춘다. 인터넷이 끊겨도 적을 수 있고, 이어지면 보낸다.
// cal.json: 계정과 캘린더. items/<캘린더>.json: 그 캘린더의 일정 { 주소: { etag, text, edits, fresh, gone } }
import { tr } from '../public/lang.js';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { put } from '../core/files.js';
import * as I from './ics.js';
import * as dav from './dav.js';
import * as folder from './folder.js';
import { clouds, can, begin, finish } from './cloud.js';
import { places, holiday, days } from './places.js';

const MIN = 6e4, COLORS = ['#3b6fd4', '#2f8a5b', '#b4552d', '#8a5cc2', '#b3436f', '#4b7f8c', '#8a7420', '#5b5d6b'];
const SELF = 'me', id8 = () => randomUUID().replace(/-/g, ''), short = s => createHash('sha1').update(s).digest('hex').slice(0, 12);
export const why = (e, log) => (e?.status === -2 ? tr`캘린더 권한을 모두 허용해야 연결됩니다.` : log && e?.status === 401 ? tr`로그인이 만료되었습니다.` : log && e?.status === 403 ? tr`캘린더 서비스가 요청을 거부했습니다. (${e.status})` : e?.status === -1 ? tr`동기화 폴더를 찾지 못했습니다.` : e?.status === 401 || e?.status === 403 ? tr`아이디나 앱 암호가 맞지 않습니다.` : e?.status === 404 || e?.status === 0 ? tr`이 주소에서 캘린더를 찾지 못했습니다.` : e?.status === 429 || e?.status >= 500 ? tr`캘린더 서비스가 응답하지 않습니다. 잠시 뒤 다시 동기화합니다.` : e?.status ? tr`캘린더 서비스가 요청을 거부했습니다. (${e.status})` : tr`인터넷 연결을 확인하세요.`);
const drive = a => (a?.kind === 'dav' ? dav : a?.kind === 'folder' ? folder : clouds[a?.kind]);
const redo = (text, edits) => { let cal = I.parse(text); for (const e of edits ?? []) { if (e.do === 'text') { cal = I.parse(e.text); continue; } if (e.do === 'skip') I.skip(cal, e.uid, e.key); else if (e.do === 'single') I.single(cal, e.uid, e.key, e.m); else { const c = I.main(cal, e.uid), was = c && I.read(c); if (c) { I.change(c, e.m); I.slide(cal, e.uid, was, I.read(c)); } } } return I.write(I.zoned(cal)); };

export class Cal {
  // moved: 달라졌을 때 부른다. ring: 알릴 시각이 된 일정
  constructor({ dir, moved = () => {}, ring = () => {}, still = false }) {
    Object.assign(this, { dir, moved, ring, file: path.join(dir, 'cal.json'), items: {}, state: {}, parsed: new WeakMap(), undos: new Map() });
    fs.mkdirSync(path.join(dir, 'items'), { recursive: true });
    this.S = { acc: [], cals: [], to: { event: SELF, todo: SELF, memo: SELF }, rung: Date.now() };
    try { Object.assign(this.S, JSON.parse(fs.readFileSync(this.file, 'utf8'))); } catch {}
    if (!this.S.cals.some(c => c.id === SELF)) this.S.cals.unshift({ id: SELF, acc: '', name: tr`이 컴퓨터`, color: COLORS[0], event: true, todo: true, on: true });
    this.S.cals.find(c => c.id === SELF).name = tr`이 컴퓨터`;
    for (const c of this.S.cals) try { this.items[c.id] = JSON.parse(fs.readFileSync(this.at(c.id), 'utf8')); } catch { this.items[c.id] = {}; }
    this.eyes = new Map(); for (const a of this.S.acc) this.eye(a);
    if (!still) { this.beat = setInterval(() => this.bells(), 20_000); this.beat.unref(); this.turn = setInterval(() => this.sync(), 5 * MIN); this.turn.unref(); setTimeout(() => this.sync(), 3000).unref(); }
  }
  at(id) { return path.join(this.dir, 'items', `${id}.json`); }
  eye(a) { if (a.kind === 'folder') this.eyes.set(a.id, folder.look(a, () => this.one(a))); }
  keep() { put(this.file, JSON.stringify(this.S)); try { fs.chmodSync(this.file, 0o600); } catch {} }
  keepItems(id) { put(this.at(id), JSON.stringify(this.items[id] ?? {})); }
  tell() { clearTimeout(this.late); this.late = setTimeout(() => this.moved(this.view()), 60); }
  cal(id) { return this.S.cals.find(c => c.id === id); }
  acc(id) { return this.S.acc.find(a => a.id === id); }
  // 화면에 보낼 것. 암호와 받아 볼 주소는 보내지 않는다.
  view() {
    const wait = id => this.S.cals.filter(c => c.acc === id).reduce((n, c) => n + Object.values(this.items[c.id] ?? {}).filter(i => i.edits?.length || i.fresh || i.gone).length, 0);
    return { accs: this.S.acc.map(a => ({ id: a.id, place: a.place, name: a.name, user: a.user ?? '', dir: a.dir ?? '', busy: !!this.state[a.id]?.busy, at: a.at ?? 0, why: this.state[a.id]?.why ?? '', again: this.state[a.id]?.out ? a.kind : '', wait: wait(a.id) })), cals: this.S.cals.map(({ id, acc, name, color, ro, event, todo, on }) => ({ id, acc, name, color, ro: !!ro, event: !!event, todo: !!todo, on: on !== false })), to: this.S.to, places: places.map(p => ({ ...p, how: p.how.filter(h => !clouds[h] || can(h)) })), days: Object.keys(days), here: I.HERE, mine: Object.keys(this.items[SELF] ?? {}).length };
  }

  // ---- 읽기
  tree(it) { let t = this.parsed.get(it); if (!t || t.text !== it.text) this.parsed.set(it, (t = { text: it.text, cal: I.parse(it.text) })); return t.cal; }
  // want: 펼치기 전에 거른다. 메모나 할 일만 볼 때 반복 일정을 모두 펼치면 오래 걸린다.
  rows(c, href, it, from, to, want) { let l; try { l = I.spread(this.tree(it), from, to, want); } catch { return []; } return l.map(e => ({ id: JSON.stringify([c.id, href, e.uid, e.key]), cal: c.id, kind: e.kind, title: e.title, note: e.note, place: e.place, at: e.at, end: e.end, all: !!e.all, day: e.day, last: e.last, done: e.done, loose: e.loose, rule: e.rule || (it.series ? '1' : ''), key: e.key, bell: e.bell, color: e.color, made: e.made })); }
  each(from, to, cals = this.S.cals.filter(c => c.on !== false), want) {
    const out = [];
    for (const c of cals) for (const [href, it] of Object.entries(this.items[c.id] ?? {})) if (!it.gone) for (const e of this.rows(c, href, it, from, to, want)) out.push(e);
    return out;
  }
  range(from, to) { return this.each(from, to).filter(e => e.at !== null && !e.loose).sort((a, b) => a.day.localeCompare(b.day) || b.all - a.all || a.at - b.at || a.title.localeCompare(b.title)); }
  // 메모, 그리고 날짜를 정하지 않은 할 일
  loose() { return this.each(-8e15, 8e15, undefined, e => e.loose || (e.kind === 'memo' && !e.rule)).sort((a, b) => a.done - b.done || b.made - a.made).slice(0, 300); }
  // 할 일. 날짜가 없는 것과 앞뒤 날짜의 것을 함께 준다. 되풀이하는 것은 아직 하지 않은 첫 번째만 준다.
  todos() {
    const now = Date.now(), got = new Set();
    return this.each(now - 90 * 864e5, now + 366 * 864e5, undefined, e => e.kind === 'todo').filter(e => e.kind === 'todo' && (!e.done || e.loose || e.at > now - 864e5)).sort((a, b) => a.done - b.done || (a.loose ? 9e15 : a.at) - (b.loose ? 9e15 : b.at) || a.made - b.made)
      .filter(e => { if (!e.rule) return true; const k = `${e.cal}|${JSON.parse(e.id)[1]}`; if (got.has(k)) return false; got.add(k); return true; }).slice(0, 500);
  }
  find(id) { try { const [c, href, uid, key] = JSON.parse(id), it = this.items[c]?.[href]; return it && !it.gone && this.cal(c) ? { c: this.cal(c), href, uid, key, it } : null; } catch { return null; } }

  // ---- 고치기. scope가 one이면 되풀이 가운데 그것만 고친다.
  spot(kind, want) { const ok = c => c && !c.ro && (c.event || (kind === 'todo' && c.todo)); const c = this.cal(want ?? this.S.to[kind]); return ok(c) ? c : this.cal(SELF); }
  add(m) {
    const kind = ['event', 'todo', 'memo'].includes(m.kind) ? m.kind : 'event', title = String(m.title ?? '').trim().slice(0, 1000);
    if (!title || (kind === 'event' && !m.start)) return { error: tr`제목과 날짜를 입력하세요.` };
    const c = this.spot(kind, m.cal), a = this.acc(c.acc), uid = id8(), cal = I.make({ ...tidy(m), kind, title }, { uid, todo: c.todo }), href = drive(a)?.where?.(c, uid) ?? uid;
    this.items[c.id][href] = { etag: '', text: I.write(cal), ...(a && { fresh: true }) };
    return this.did(c, { do: 'add', c: c.id, href });
  }
  change(id, m, scope) {
    const f = this.find(id); if (!f) return { error: tr`이미 삭제된 항목입니다.` };
    if (f.c.ro) return { error: tr`읽기 전용 캘린더입니다.` };
    const t = tidy(m), was = f.it.text;
    if (m.cal && m.cal !== f.c.id && this.cal(m.cal) && !this.cal(m.cal).ro) { // 다른 캘린더로 옮기기
      const at = +f.key || 0, near = f.key ? 400 * 864e5 : 8e15, cur = this.rows(f.c, f.href, f.it, at - near, at + near, e => e.uid === f.uid && (f.key || !e.rule)).find(e => e.id === id), e = I.read(I.main(this.tree(f.it), f.uid)), day = x => (x ? x.all ? I.date(x.w) : `${I.date(I.wall(I.at(x)))}T${new Date(I.wall(I.at(x))).toISOString().slice(11, 16)}` : undefined);
      const end = e.start && (e.start.all ? { ...e.start, w: e.start.w + Math.max(0, e.len - 864e5) } : { ...e.start, w: e.start.w + e.len });
      const n = this.add({ kind: e.kind, title: e.title, note: e.note, place: e.place, start: e.loose ? undefined : day(e.start), end: e.loose ? undefined : day(end), rule: e.rule, bell: e.bell, color: e.color, done: cur?.done, ...t, cal: m.cal }); if (n.error) return n; this.remove(id, 'all'); return n;
    }
    const edit = f.key && scope === 'one' ? { do: 'single', uid: f.uid, key: f.key, m: t } : { do: 'change', uid: f.uid, m: t };
    if (f.key && scope !== 'one' && t.start) edit.m = this.slide(f, t); // 되풀이 전체의 날짜를 옮길 때는 첫 날을 같은 만큼 민다
    f.it.text = redo(was, [edit]); if (f.c.acc) { f.it.edits = [...(f.it.edits ?? []), edit]; if (scope !== 'one') f.it.whole = true; }
    return this.did(f.c, { do: 'text', c: f.c.id, href: f.href, text: was });
  }
  slide(f, t) { const e = I.read(I.main(this.tree(f.it), f.uid)), s = e.start, a = Date.parse(`${t.start.length > 10 ? t.start : `${t.start}T00:00`}Z`), b = t.end ? Date.parse(`${t.end.length > 10 ? t.end : `${t.end}T00:00`}Z`) : a, d = a - I.wall(+f.key), w = (s.all ? s.w : I.wall(I.at(s))) + d, f2 = x => new Date(x).toISOString().slice(0, t.start.length > 10 ? 16 : 10); return { ...t, start: f2(w), end: f2(w + b - a), rule: 'rule' in t ? t.rule : e.rule }; }
  remove(id, scope) {
    const f = this.find(id); if (!f) return { error: tr`이미 삭제된 항목입니다.` };
    if (f.c.ro) return { error: tr`읽기 전용 캘린더입니다.` };
    const was = f.it.text;
    if (f.key && scope === 'one' && !f.it.series) { const edit = { do: 'skip', uid: f.uid, key: f.key }; f.it.text = redo(was, [edit]); if (f.c.acc) f.it.edits = [...(f.it.edits ?? []), edit]; return this.did(f.c, { do: 'text', c: f.c.id, href: f.href, text: was }); }
    if (!f.c.acc || f.it.fresh) delete this.items[f.c.id][f.href]; else { f.it.gone = Date.now(); f.it.whole = scope !== 'one'; }
    return this.did(f.c, { do: 'back', c: f.c.id, href: f.href, text: was });
  }
  did(c, back) { const undo = id8(); this.undos.set(undo, back); if (this.undos.size > 40) this.undos.delete(this.undos.keys().next().value); this.keepItems(c.id); this.tell(); if (c.acc) { clearTimeout(this.soon); this.soon = setTimeout(() => this.sync(c.acc), back.do === 'back' ? 6000 : c.ref && this.acc(c.acc)?.kind === 'folder' ? 200 : 1500); } return { undo, id: back.href }; }
  undo(id) {
    const u = this.undos.get(id), c = u && this.cal(u.c); if (!c) return tr`되돌릴 수 없습니다.`; this.undos.delete(id); const l = this.items[u.c], it = l[u.href];
    if (u.do === 'add') { if (it) { if (c.acc && !it.fresh) it.gone = Date.now(); else delete l[u.href]; } } else if (u.do === 'back' && it) { delete it.gone; } else if (u.do === 'back') { const uid = I.get(I.main(I.parse(u.text)), 'UID').value, a = this.acc(c.acc); l[drive(a)?.where?.(c, uid) ?? id8()] = { etag: '', text: u.text, ...(a && { fresh: true }) }; } else if (it) { it.text = u.text; if (c.acc) it.edits = [...(it.edits ?? []), { do: 'text', text: u.text }]; }
    this.keepItems(u.c); this.tell(); if (c.acc) setTimeout(() => this.sync(c.acc), 800); return '';
  }
  to(kind, id) { if (Object.hasOwn(this.S.to, kind) && this.cal(id) && !this.cal(id).ro) { this.S.to[kind] = id; this.keep(); this.tell(); } }
  show(id, m) { const c = this.cal(id); if (!c) return; if (typeof m.on === 'boolean') c.on = m.on; if (/^#[\da-f]{6}$/i.test(m.color ?? '')) { c.color = m.color; c.mine = true; } this.keep(); this.tell(); }
  // 이 컴퓨터에만 있는 것을 이어 둔 캘린더로 옮긴다.
  move() {
    let n = 0;
    for (const [href, it] of Object.entries(this.items[SELF])) { const e = I.read(I.main(this.tree(it))), to = this.S.to[e.kind]; if (!it.gone && !e.off && to !== SELF && !this.change(JSON.stringify([SELF, href, e.uid, '']), { cal: to }).error) n++; }
    return n;
  }

  // ---- 잇기
  async join({ place, how, url, user, pass, name, country }) {
    let a;
    if (country) { const u = holiday(country); if (!u) return tr`지원하지 않는 국가입니다.`; if (this.S.acc.some(x => x.url === u)) return ''; a = { kind: 'link', place: 'day', url: u, name: name || country }; }
    else if (how === 'link') { const u = link(url); if (!u) return tr`주소를 확인하세요.`; if (this.S.acc.some(x => x.url === u)) return tr`이미 있는 주소입니다.`; a = { kind: 'link', place, url: u, name }; }
    else { const p = places.find(x => x.id === place), raw = p?.url ?? String(url ?? '').trim(); if (!raw || !user || !pass) return tr`빈칸을 모두 채우세요.`; const u = link(raw); if (!u) return tr`https로 시작하는 주소를 입력하세요.`; a = { kind: 'dav', place, url: u, user: String(user).trim(), pass: String(pass).trim() }; }
    return this.enter(a);
  }
  // 폴더로 맞춘다. 이 컴퓨터에만 있던 것도 함께 옮긴다.
  async shelf(name, dir) {
    let at; try { at = folder.settle(dir); } catch { return tr`이 폴더에 저장할 수 없습니다.`; } if (this.S.acc.some(a => a.dir === at)) return tr`이미 연결된 폴더입니다.`;
    const a = { kind: 'folder', place: 'folder', name, dir: at }, no = await this.enter(a); if (no) return no; this.eye(a);
    const c = this.S.cals.find(x => x.acc === a.id), mine = this.items[SELF]; for (const [k, it] of Object.entries(mine)) { const uid = I.get(I.main(I.parse(it.text)), 'UID').value; this.items[c.id][folder.where(c, uid)] = { etag: '', text: it.text, fresh: true }; delete mine[k]; }
    for (const k in this.S.to) if (this.S.to[k] === SELF) this.S.to[k] = c.id; this.keepItems(c.id); this.keepItems(SELF); this.keep(); await this.one(a); return '';
  }
  async enter(a) {
    a.id = `a${id8().slice(0, 10)}`; a.name ||= places.find(p => p.id === a.place)?.name ?? tr`캘린더`;
    const old = this.S.acc.find(x => x.kind === a.kind && x.user && x.user === a.user && x.place === a.place); if (old) { Object.assign(old, { ...a, id: old.id, home: undefined }); a = old; } else this.S.acc.push(a);
    const no = await this.one(a, true);
    if (no) { if (!old) this.S.acc = this.S.acc.filter(x => x !== a); this.keep(); this.tell(); return no; }
    // 처음 이은 계정이면 새로 적는 것을 그쪽에 저장한다.
    const l = this.S.cals.filter(c => c.acc === a.id && !c.ro), ev = l.find(c => c.main && c.event) ?? l.find(c => c.event), to = l.find(c => c.todo) ?? ev;
    if (ev && this.S.to.event === SELF && this.S.to.memo === SELF) Object.assign(this.S.to, { event: ev.id, memo: ev.id, todo: (to ?? ev).id });
    this.keep(); this.tell(); return '';
  }
  login(kind, port) { return can(kind) ? begin(kind, port) : null; }
  async logged(q) { let g; try { g = await finish(q); } catch (e) { return why(e, true); } if (!g) return tr`로그인을 마치지 못했습니다.`; return this.enter({ kind: g.kind, place: g.kind === 'google' ? 'google' : 'outlook', user: g.user, pass: g.pass, key: g.key, till: g.till }); }
  leave(id) { const l = this.S.cals.filter(c => c.acc === id), was = this.acc(id); this.eyes.get(id)?.(); this.eyes.delete(id);
    if (was?.kind === 'folder') { for (const c of l) for (const it of Object.values(this.items[c.id])) if (!it.gone) this.items[SELF][id8()] = { etag: '', text: it.text }; this.keepItems(SELF); } // 폴더의 파일은 그대로 두고, 이 컴퓨터에도 남긴다
    this.S.acc = this.S.acc.filter(a => a.id !== id); this.S.cals = this.S.cals.filter(c => c.acc !== id); for (const c of l) { delete this.items[c.id]; fs.rmSync(this.at(c.id), { force: true }); } for (const k in this.S.to) if (!this.cal(this.S.to[k])) this.S.to[k] = SELF; this.keep(); this.tell(); }

  // ---- 맞추기
  async sync(only) { const l = this.S.acc.filter(a => !only || a.id === only); for (const a of l) if (a.kind !== 'link' || only || Date.now() - (a.at ?? 0) > 30 * MIN) await this.one(a); }
  // 같은 계정은 한 번에 하나씩 맞춘다. 맞추는 중에 또 부르면 끝난 뒤 한 번 더 맞춘다.
  one(a, first) { const L = this.line ??= new Map(), was = L.get(a.id); if (was?.next) return was.next; const run = () => { const p = this.meet(a, first).finally(() => { if (L.get(a.id) === me) L.delete(a.id); }), me = { p }; L.set(a.id, me); return p; }; return was ? (was.next = was.p.then(run, run)) : run(); }
  async meet(a, first) {
    if (!this.S.acc.includes(a)) return '';
    const st = this.state[a.id] = { busy: true, why: this.state[a.id]?.why ?? '' }; this.tell(); let no = '', out = false;
    try {
      const d = drive(a);
      if (a.kind === 'link') await this.fetch(a);
      else {
        const l = await d.cals(a), have = this.S.cals.filter(c => c.acc === a.id);
        l.filter(c => c.event || c.todo).forEach((n, i) => { const c = have.find(x => x.ref === n.ref), { tag, hide, ...more } = n; if (c) Object.assign(c, more, { color: c.mine ? c.color : n.color ?? c.color }); else { const id = `c${short(a.id + n.ref)}`; this.S.cals.push({ id, acc: a.id, on: !hide, ...more, color: n.color ?? COLORS[(have.length + i) % COLORS.length] }); this.items[id] = {}; } });
        for (const c of have) if (!l.some(n => n.ref === c.ref)) { this.S.cals = this.S.cals.filter(x => x !== c); delete this.items[c.id]; fs.rmSync(this.at(c.id), { force: true }); for (const k in this.S.to) if (this.S.to[k] === c.id) this.S.to[k] = SELF; }
        for (const c of this.S.cals.filter(c => c.acc === a.id)) {
          const items = this.items[c.id] ??= {}, tag = l.find(n => n.ref === c.ref)?.tag; let sent = false;
          for (const [href, it] of Object.entries(items)) {
            if (!it.gone && !it.fresh && !it.edits?.length) continue; const n = it.edits?.length ?? 0;
            const r = await d.push(a, c, href, structuredClone(it), redo); sent = true;
            if (!r) { if (items[href] === it) delete items[href]; } else if ((it.edits?.length ?? 0) > n) { Object.assign(it, { etag: r.etag, edits: it.edits.slice(n) }); delete it.fresh; st.again = true; } else items[href] = r;
          }
          if (sent || !tag || c.tag !== tag) { c.keep ??= {}; const m = await d.pull(a, c, items, c.keep); if (!sent) c.tag = tag; else delete c.tag; if (m || sent) this.keepItems(c.id); }
        }
      }
      a.at = Date.now();
    } catch (e) { if (!(e instanceof dav.Refused) && !/fetch|abort|timeout/i.test(`${e?.name} ${e?.message}`)) console.error(e); no = a.kind === 'folder' && e?.status !== -1 ? tr`동기화 폴더에 저장하지 못했습니다. 잠시 뒤 다시 동기화합니다.` : why(e, !!clouds[a.kind]); out = !!clouds[a.kind] && e?.status === 401; }
    this.state[a.id] = { busy: false, why: no, out }; this.keep(); this.tell();
    if (st.again && !no && !first) setTimeout(() => this.one(a), 500); return no;
  }
  // 받아 보기만 하는 주소
  async fetch(a) {
    const r = await fetch(a.url, { signal: AbortSignal.timeout(40_000), headers: { 'user-agent': 'Taveuni', ...(a.tag && { 'if-none-match': a.tag }) } }); if (r.status === 304) return; if (!r.ok) throw new dav.Refused(r.status);
    const cal = I.parse(await r.text()), l = I.items(cal); if (!l.length && !I.get(cal, 'VERSION')) throw new dav.Refused(404);
    const id = `c${short(a.id)}`, by = new Map(); for (const c of l) { const u = I.get(c, 'UID')?.value ?? short(I.write(c)); by.set(u, [...(by.get(u) ?? []), c]); }
    this.items[id] = Object.fromEntries([...by].map(([u, cs]) => [u, { etag: '', text: I.write({ name: 'VCALENDAR', props: [], subs: cs }) }]));
    const name = I.get(cal, 'X-WR-CALNAME'); if (a.place === 'link' && name) a.name = I.text(name.value).slice(0, 60);
    if (!this.cal(id)) this.S.cals.push({ id, acc: a.id, ro: true, event: true, todo: false, on: true, color: a.place === 'day' ? '#b93515' : COLORS[this.S.cals.length % COLORS.length], name: a.name }); else this.cal(id).name = a.name;
    a.tag = r.headers.get('etag') ?? ''; this.keepItems(id);
  }

  // ---- 알림. 지난번에 살핀 뒤로 알릴 시각이 된 것만 한 번 알린다.
  bells() { const now = Date.now(), from = Math.max(this.S.rung ?? now, now - 60 * MIN); if (now - from < 1000) return; const l = this.each(from - MIN, now + 8 * 864e5).filter(e => e.at !== null && !e.done && typeof e.bell === 'number' && e.at - e.bell * MIN > from && e.at - e.bell * MIN <= now); this.S.rung = now; if (l.length) { this.keep(); this.ring(l); } }
  end() { for (const f of this.eyes.values()) f(); clearInterval(this.beat); clearInterval(this.turn); this.keep(); }
}
const link = s => { try { const u = new URL(String(s).trim().replace(/^webcals?:/i, 'https:')); return u.protocol === 'https:' || /^(localhost|127\.|10\.|192\.168\.)/.test(u.hostname) || /\.(local|lan|home)$/.test(u.hostname) ? u.href : null; } catch { return null; } };
const day = /^\d{4}-\d\d-\d\d(T\d\d:\d\d)?$/;
export function tidy(m) {
  const o = {}; if (typeof m.title === 'string' && m.title.trim()) o.title = m.title.trim().slice(0, 1000); if (typeof m.note === 'string') o.note = m.note.slice(0, 20000); if (typeof m.place === 'string') o.place = m.place.slice(0, 500);
  if (m.start === '' || m.start === null) { o.start = ''; } else if (day.test(m.start ?? '')) { o.start = m.start; o.end = day.test(m.end ?? '') && m.end.length === m.start.length && m.end >= m.start ? m.end : undefined; o.loose = false; if (o.end === undefined) delete o.end; }
  if (typeof m.rule === 'string' && /^(FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)(;(INTERVAL|COUNT|UNTIL|BYDAY|BYMONTHDAY|BYMONTH|BYSETPOS|WKST)=[-+\w,]+)*)?$/.test(m.rule)) o.rule = m.rule;
  if (m.bell === null || m.bell === '') o.bell = null; else if (Number.isFinite(+m.bell) && m.bell !== undefined) o.bell = Math.max(0, Math.min(40320, +m.bell)); if (typeof m.done === 'boolean') o.done = m.done; if (m.color === '' || /^#[\da-f]{6}$/i.test(m.color ?? '')) o.color = m.color; return o;
}
