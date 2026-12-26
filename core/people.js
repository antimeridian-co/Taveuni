// 사람마다의 카드. 처음 구성은 staff.js에 있고, 고친 칸과 새로 만든 사람, 페르소나를 people.json에 남긴다.
import { tr } from '../public/lang.js';
import fs from 'node:fs';
import { FIXED, CAN, starters, toolsOf } from './staff.js';
import { put } from './files.js';
import { engines, ready } from '../engines/index.js';
import { SEED, roll } from '../public/roll.js';

const OPEN = ['name', 'about', 'rules', 'counter', 'notes', 'can', 'engine', 'model', 'effort']; // 고칠 수 있는 칸
const KEPT = [...OPEN, 'art']; // 처음 구성에서 달라진 것만 남기는 칸
const PAST = 20, UNDO = 12_000;
const ARTS = ['dev', 'plan', 'design', 'study', 'brand', 'office', 'check', 'against', 'crowd', 'coach']; // 직원과 비평가가 고르는 캐릭터
const line = (v, n) => String(v ?? '').replace(/\r/g, '').trim().slice(0, n);
const pick = s => Object.fromEntries(OPEN.map(k => [k, structuredClone(s[k])]));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const NOTES = 40; // 한 사람이 기억하는 가짓수
// 앞선 판에서 규칙 칸에 적은 것을 기억에 합친다. 긴 줄은 나누고, 이미 있는 것은 더하지 않는다.
const fold = (notes, rules) => [...new Set([...(notes ?? []), ...String(rules ?? '').split('\n').map(l => l.replace(/^\s*[-•*]\s+/, '').trim()).filter(Boolean).flatMap(l => l.match(/.{1,500}/g))])];
const BLANK = { about: '', rules: '', counter: '', notes: [], past: [], can: [], proof: [], engine: 'claude', model: '', effort: 'medium' };
// 권한에 따라 쥐여 줄 도구를 정한다. 고치려면 읽을 수 있어야 한다.
const arm = s => { if (['write', 'run'].some(k => s.can.includes(k)) && !s.can.includes('read')) s.can = [...s.can, 'read']; s.can = Object.keys(CAN).filter(k => s.can.includes(k) && (!['write', 'run'].includes(k) || s.kind !== 'critic')); s.tools = toolsOf(s); s.writes = s.tools.includes('fix'); s.runs = s.tools.includes('run'); return s; };
const born = s => ({ ...structuredClone(BLANK), ...engines.claude.pick(s.big), art: ARTS.includes(s.id) ? s.id : undefined, ...structuredClone(s) });
const first = Object.fromEntries([...Object.values(FIXED), ...starters].map(s => [s.id, arm(born(s))]));
// 지운 사람은 지난 대화에 보일 이름만 남긴다.
const empty = (id, { kind, name, art }) => arm({ ...structuredClone(BLANK), id, kind, name, art, gone: true });

// 처음 구성에서 지운 사람 수
export const lost = () => starters.filter(({ id }) => byId[id]?.gone).length;

// 0.5.0까지 카드에 적혀 있던 규칙
const OLD = { ...Object.fromEntries(starters.map(s => [s.id, s.habit])), sec: tr`현황은 확인된 것만 말한다.
저장 승인을 대신하지 않는다.
시키지 않은 일을 직원에게 맡기지 않는다.` };

export const byId = {};
export const all = () => Object.values(byId).filter(s => !s.gone);
let file, changed = () => {};

// onChange(id, 바뀐 칸)
export function load(path, onChange) {
  file = path;
  changed = onChange;
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  for (const id of Object.keys(FIXED)) byId[id] = arm({ ...structuredClone(first[id]), ...saved[id] });
  for (const { id } of starters) if (!saved._ || saved[id]?.first) byId[id] = saved[id]?.gone ? empty(id, { ...first[id], ...saved[id] }) : arm({ ...structuredClone(first[id]), ...saved[id] });
  for (const [id, more] of Object.entries(saved)) if (!byId[id] && ['staff', 'critic', 'self'].includes(more.kind)) byId[id] = more.gone ? empty(id, more) : arm({ ...structuredClone(BLANK), id, ...(more.kind === 'self' && { sure: false, big: true }), ...more });
  // 명령 실행이 생기기 전에 저장한 카드. 권한을 처음 구성에서 바꾸지 않은 사람에게만 더한다.
  if (!(saved._?.v >= 3)) for (const s of Object.values(byId)) { const was = first[s.id]?.can; if (!s.gone && s.kind === 'staff' && was?.includes('run') && same([...s.can].sort(), was.filter(k => k !== 'run').sort())) { s.can = [...s.can, 'run']; arm(s); } }
  // 0.5.0까지 카드에 미리 적혀 있던 규칙은 앱의 지침으로 옮겼으니 빼고, 사용자가 적은 규칙은 기억으로 옮긴다. 페르소나의 규칙은 확정한 판단 기준이라 그대로 둔다.
  for (const s of Object.values(byId)) { const old = OLD[s.id]?.split('\n'); if (!old || s.mine) continue; const own = t => String(t ?? '').split('\n').filter(l => !old.includes(l.trim())).join('\n').trim(); s.rules = own(s.rules); for (const p of s.past) p.rules = own(p.rules); }
  for (const s of Object.values(byId)) if (['sec', 'staff', 'critic'].includes(s.kind) && !s.gone && s.rules) { const l = fold(s.notes, s.rules); s.notes = l.slice(0, NOTES); s.rules = l.slice(NOTES).join('\n'); }
}
function keep() {
  const out = { _: { v: 3 } };
  for (const s of Object.values(byId)) {
    const { id, tools, writes, runs, ...rest } = s, was = first[id];
    if (!was || !same(was.kind, s.kind) || s.mine) { out[id] = rest; continue; }
    out[id] = { first: true, ...Object.fromEntries(KEPT.filter(k => !same(s[k], was[k])).map(k => [k, s[k]])), ...(s.past.length && { past: s.past }), ...(s.met && { met: s.met }), ...(s.gone && { gone: true }) };
  }
  put(file, JSON.stringify(out));
}

// 대화에서 들은 것을 기억한다. old가 있으면 그것을 바꾸고, text가 없으면 잊는다.
const backs = new Map(), short = v => line(v, 500).replace(/\s+/g, ' ');
export function learn(id, text, old) {
  const s = byId[id], t = short(text), i = old ? s.notes.indexOf(short(old)) : -1, was = s.notes[i];
  if (old && i < 0) return { error: tr`기억에 그런 내용이 없다. 적힌 그대로 넣는다.` };
  if (!t && i < 0) return { error: tr`기억할 내용이 없다.` };
  if (t && s.notes.includes(t)) return { error: tr`이미 기억하고 있다.` };
  if (i < 0 && s.notes.length >= NOTES) return { error: tr`기억이 가득 찼다. 덜 필요한 것을 old에 넣어 바꾼다.` };
  s.notes = s.notes.toSpliced(i < 0 ? s.notes.length : i, i < 0 ? 0 : 1, ...(t ? [t] : []));
  const undo = `m${Date.now().toString(36)}${backs.size}`; backs.set(undo, { id, t, was }); keep(); changed(id, ['notes']);
  return { text: t || was, undo, gone: !t };
}
export const learned = undo => backs.has(undo);
export function unlearn(undo) {
  const { id, t, was } = backs.get(undo), s = byId[id], i = t ? s.notes.indexOf(t) : s.notes.length; backs.delete(undo);
  if (s.gone || i < 0) return tr`되돌릴 수 없습니다.`;
  s.notes = s.notes.toSpliced(i, t ? 1 : 0, ...(was ? [was] : [])); keep(); changed(id, ['notes']);
}

// 이름은 화면 곳곳에 그대로 들어가므로 글자만 남긴다.
export const nameOf = v => line(v, 60).replace(/[<>&"'`\\\n]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20);
const taken = (name, but) => all().some(x => x !== but && x.name === name);
const fresh = base => { let n = base; for (let i = 2; taken(n); i++) n = `${base.slice(0, 17)} ${i}`; return n; };
function clean(s, m) {
  const out = {};
  if (typeof m.name === 'string' && nameOf(m.name)) out.name = nameOf(m.name);
  if (typeof m.about === 'string' && line(m.about, 1)) out.about = line(m.about, 300).replace(/\n+/g, ' ');
  if (typeof m.rules === 'string' && s.kind === 'self') out.rules = line(m.rules, 4000);
  if (typeof m.counter === 'string' && s.kind === 'self') out.counter = line(m.counter, 4000);
  if (Array.isArray(m.notes)) out.notes = m.notes.map(n => line(n, 500).replace(/\n+/g, ' ')).filter(Boolean).slice(0, NOTES);
  if (Array.isArray(m.can) && ['staff', 'critic'].includes(s.kind)) out.can = arm({ ...s, can: m.can }).can;
  if (Object.hasOwn(engines, m.engine)) out.engine = m.engine;
  const e = engines[out.engine ?? s.engine], { models } = e.state(), model = models.find(x => x.value === (m.model ?? s.model));
  if (m.model && model) out.model = m.model;
  if (m.effort && model?.efforts.includes(m.effort)) out.effort = m.effort;
  if (out.engine && out.engine !== s.engine && !model) Object.assign(out, e.pick(s.big));
  return out;
}

// 고친 칸을 돌려준다. 고치기 전의 카드는 되돌릴 수 있게 남긴다.
// quiet: 그 사람의 AI에는 이미 적용했으니 다시 열지 않는다.
export function update(id, m, quiet) {
  const s = byId[id];
  if (!s || s.gone) return { error: tr`멤버를 찾을 수 없습니다.` };
  const next = clean(s, m), keys = Object.keys(next).filter(k => !same(next[k], s[k]));
  if (!keys.length) return { keys };
  if (keys.includes('name') && taken(next.name, s)) return { error: tr`이미 쓰는 이름입니다: ${next.name}` };
  s.past = [...s.past, { at: Date.now(), ...pick(s) }].slice(-PAST);
  arm(Object.assign(s, next));
  keep();
  if (!quiet) changed(id, keys);
  return { keys };
}
// only가 있으면 기억만 되돌린다.
export function restore(id, at, only) { const s = byId[id], p = s?.past.find(x => x.at === at); return !p ? { error: tr`이전 내용을 찾지 못했습니다.` } : only ? update(id, { notes: p.notes }) : update(id, s.kind === 'self' ? p : { ...p, notes: fold(p.notes, p.rules).slice(0, NOTES) }); }

// ---- 새 모델이 자리에 앉으면 기억을 한 번 다듬는다(tune.js). met은 이 자리에 앉아 본 모델이다.
export function settled(id, now) { const s = byId[id]; s.met = [...(s.met ?? []).filter(x => x !== now), now].slice(-12); keep(); }
export function amend(id, notes, now) { const r = update(id, { notes }); settled(id, now); return r.keys?.length ? byId[id].past.at(-1).at : 0; }

// ---- 직원과 비평가 더하기. 캐릭터는 무작위로 하나 만들어 준다.
const seat = big => { const id = ready()[0] ?? 'claude'; return { engine: id, ...engines[id].pick(big) }; };
export function hire({ kind, name, about }) {
  if (!['staff', 'critic'].includes(kind) || !nameOf(name)) return { error: tr`이름을 입력하세요.` };
  if (all().length >= 60) return { error: tr`더 추가할 수 없습니다.` };
  const id = `p${Date.now().toString(36)}`;
  byId[id] = arm({ ...structuredClone(BLANK), id, kind, name: fresh(nameOf(name)), about: line(about, 300).replace(/\n+/g, ' '), big: true, can: ['read'], art: roll(), ...seat(true), at: Date.now() });
  keep();
  changed(id, ['id']);
  return { id };
}
// 비서의 도구는 설정에 따라 달라지므로 설정이 바뀌면 다시 쥐여 준다.
export const rearm = id => { arm(byId[id]); changed(id, ['tools']); };
export function paint(id, art) { const s = byId[id], own = id === 'sec' && art === 'sec'; if (!s || s.gone || !(own || SEED.test(art) || (ARTS.includes(art) && s.kind !== 'self')) || !['staff', 'critic', 'sec', 'self'].includes(s.kind) || (s.art ?? id) === art) return; s.art = own ? undefined : art; keep(); changed(id, ['art']); }
// 처음 구성에서 지운 사람을 다시 넣는다. 고친 카드는 건드리지 않는다.
export function refill() {
  const back = starters.filter(({ id }) => !byId[id] || byId[id].gone);
  for (const { id } of back) { clearTimeout(later.get(id)); byId[id] = structuredClone(first[id]); }
  if (!back.length) return 0;
  reseat(); keep();
  for (const { id } of back) changed(id, ['id']);
  return back.length;
}

// 연결이 끊긴 AI에 앉아 있던 사람을 연결된 AI로 옮긴다. 사라진 모델을 쓰던 사람은 그 AI의 다른 모델로 옮긴다.
export function reseat() {
  const on = ready(), moved = [];
  if (!on.length) return;
  for (const s of all()) {
    const { models } = engines[s.engine]?.state() ?? { models: [] }, off = !on.includes(s.engine);
    if (!off && (s.engine === 'claude' || !models.length || models.some(m => m.value === s.model))) continue;
    if (off) s.engine = on[0];
    Object.assign(s, engines[s.engine].pick(s.big));
    moved.push(s.id);
  }
  if (moved.length) keep();
  for (const id of moved) changed(id, ['engine', 'model', 'effort']);
}

// ---- 페르소나. sure가 아니면 기록에서 짐작한 것이고, 확정은 사용자만 한다.
export function addSelf({ name, about, rules, counter, proof }, { engine, model }) {
  const id = `me${Date.now().toString(36)}`;
  byId[id] = arm({ ...structuredClone(BLANK), id, kind: 'self', art: roll(), name: fresh(nameOf(name) || tr`페르소나`), about: line(about, 300), rules: line(rules, 4000), counter: line(counter, 4000), proof, engine, model, big: true, sure: true, at: Date.now() });
  keep();
  changed(id, ['id']);
  return id;
}
export function changeSelf(id, { proof, ...m }) {
  const r = update(id, m);
  if (r.error) return r;
  Object.assign(byId[id], { proof, sure: true });
  keep();
  changed(id, ['sure']);
  return r;
}
export function settle(id, sure) {
  const s = byId[id];
  if (s?.kind !== 'self' || s.gone) return;
  s.sure = sure;
  keep();
  changed(id, ['sure']);
}
// 지우면 바로 사라지고, 되돌릴 시간이 지나면 내용까지 지운다.
const later = new Map();
export function drop(id, gone) {
  const s = byId[id];
  if (!['staff', 'critic', 'self'].includes(s?.kind)) return;
  clearTimeout(later.get(id));
  s.gone = gone;
  if (gone) later.set(id, setTimeout(() => { byId[id] = empty(id, s); keep(); }, UNDO));
  keep();
  changed(id, ['gone']);
}

// 화면에 보낼 카드. 자리마다 정해진 도구와 쓰는 법은 보내지 않는다.
export const cards = () => Object.values(byId).map(s => (s.gone ? { id: s.id, kind: s.kind, name: s.name, art: s.art, gone: true } : { id: s.id, kind: s.kind, art: s.art, writes: s.writes, runs: s.runs, files: s.tools.includes('read'), web: s.tools.includes('search'), ...pick(s), proof: s.proof, past: s.past.map(p => p.at), at: s.at, sure: s.sure }));
export const seats = () => Object.entries(engines).map(([id, e]) => { const { models, why } = e.state(); return { id, name: e.title, maker: e.maker, models, why, gate: e.gate(), plan: e.plan?.() ?? null, keys: e.keys, needs: e.needs, local: e.local, custom: e.custom, web: e.web, url: e.url ?? '' }; });
