// 사람마다의 카드. 처음 구성은 staff.js에 있고, 고친 칸과 새로 만든 사람, 페르소나를 people.json에 남긴다.
import { tr } from '../public/lang.js';
import fs from 'node:fs';
import { FIXED, CAN, starters, toolsOf } from './staff.js';
import { put } from './files.js';
import { engines, ready } from '../engines/index.js';

const OPEN = ['name', 'about', 'rules', 'counter', 'notes', 'can', 'engine', 'model', 'effort']; // 고칠 수 있는 칸
const KEPT = [...OPEN, 'art']; // 처음 구성에서 달라진 것만 남기는 칸
const PAST = 20, UNDO = 12_000;
const ARTS = ['dev', 'plan', 'design', 'study', 'brand', 'office', 'check', 'against', 'crowd', 'coach']; // 직원과 비평가가 고르는 캐릭터
const line = (v, n) => String(v ?? '').replace(/\r/g, '').trim().slice(0, n);
const pick = s => Object.fromEntries(OPEN.map(k => [k, structuredClone(s[k])]));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const BLANK = { about: '', rules: '', counter: '', notes: [], past: [], can: [], proof: [], engine: 'claude', model: '', effort: 'medium' };
// 권한에 따라 쥐여 줄 도구를 정한다. 고치려면 읽을 수 있어야 한다.
const arm = s => { if (s.can.includes('write') && !s.can.includes('read')) s.can = [...s.can, 'read']; s.can = Object.keys(CAN).filter(k => s.can.includes(k) && (k !== 'write' || s.kind !== 'critic')); s.tools = toolsOf(s); s.writes = s.tools.includes('fix'); return s; };
const born = s => ({ ...structuredClone(BLANK), ...engines.claude.pick(s.big), art: ARTS.includes(s.id) ? s.id : undefined, ...structuredClone(s) });
const first = Object.fromEntries([...Object.values(FIXED), ...starters].map(s => [s.id, arm(born(s))]));
// 지운 사람은 지난 대화에 보일 이름만 남긴다.
const empty = (id, { kind, name, art }) => arm({ ...structuredClone(BLANK), id, kind, name, art, gone: true });

// 처음 구성에서 지운 사람 수
export const lost = () => starters.filter(({ id }) => byId[id]?.gone).length;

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
}
function keep() {
  const out = { _: { v: 2 } };
  for (const s of Object.values(byId)) {
    const { id, tools, writes, ...rest } = s, was = first[id];
    if (!was || !same(was.kind, s.kind) || s.mine) { out[id] = rest; continue; }
    out[id] = { first: true, ...Object.fromEntries(KEPT.filter(k => !same(s[k], was[k])).map(k => [k, s[k]])), ...(s.past.length && { past: s.past }), ...(s.gone && { gone: true }) };
  }
  put(file, JSON.stringify(out));
}

// 이름은 화면 곳곳에 그대로 들어가므로 글자만 남긴다.
export const nameOf = v => line(v, 60).replace(/[<>&"'`\\\n]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20);
const taken = (name, but) => all().some(x => x !== but && x.name === name);
const fresh = base => { let n = base; for (let i = 2; taken(n); i++) n = `${base.slice(0, 17)} ${i}`; return n; };
function clean(s, m) {
  const out = {};
  if (typeof m.name === 'string' && nameOf(m.name)) out.name = nameOf(m.name);
  if (typeof m.about === 'string' && line(m.about, 1)) out.about = line(m.about, 300).replace(/\n+/g, ' ');
  if (typeof m.rules === 'string') out.rules = line(m.rules, 4000);
  if (typeof m.counter === 'string' && s.kind === 'self') out.counter = line(m.counter, 4000);
  if (Array.isArray(m.notes)) out.notes = m.notes.map(n => line(n, 500).replace(/\n+/g, ' ')).filter(Boolean).slice(0, 40);
  if (Array.isArray(m.can) && ['staff', 'critic'].includes(s.kind)) out.can = arm({ ...s, can: m.can }).can;
  if (Object.hasOwn(engines, m.engine)) out.engine = m.engine;
  const e = engines[out.engine ?? s.engine], { models } = e.state(), model = models.find(x => x.value === (m.model ?? s.model));
  if (m.model && model) out.model = m.model;
  if (m.effort && model?.efforts.includes(m.effort)) out.effort = m.effort;
  if (out.engine && out.engine !== s.engine && !model) Object.assign(out, e.pick(s.big));
  return out;
}

// 고친 칸을 돌려준다. 고치기 전의 카드는 되돌릴 수 있게 남긴다.
export function update(id, m) {
  const s = byId[id];
  if (!s || s.gone) return { error: tr`없는 사람입니다.` };
  const next = clean(s, m), keys = Object.keys(next).filter(k => !same(next[k], s[k]));
  if (!keys.length) return { keys };
  if (keys.includes('name') && taken(next.name, s)) return { error: tr`이미 쓰는 이름입니다: ${next.name}` };
  s.past = [...s.past, { at: Date.now(), ...pick(s) }].slice(-PAST);
  arm(Object.assign(s, next));
  keep();
  changed(id, keys);
  return { keys };
}
export function restore(id, at) { const p = byId[id]?.past.find(x => x.at === at); return p ? update(id, p) : { error: tr`이전 내용을 찾지 못했습니다.` }; }

// ---- 직원과 비평가 더하기. 캐릭터는 아직 아무도 쓰지 않는 것부터 준다.
const seat = big => { const id = ready()[0] ?? 'claude'; return { engine: id, ...engines[id].pick(big) }; };
export function hire({ kind, name, about }) {
  if (!['staff', 'critic'].includes(kind) || !nameOf(name)) return { error: tr`이름을 입력하세요.` };
  if (all().length >= 60) return { error: tr`더 추가할 수 없습니다.` };
  const id = `p${Date.now().toString(36)}`, used = new Set(all().map(s => s.art));
  byId[id] = arm({ ...structuredClone(BLANK), id, kind, name: fresh(nameOf(name)), about: line(about, 300).replace(/\n+/g, ' '), big: true, can: ['read'], art: ARTS.find(a => !used.has(a)) ?? ARTS[Object.keys(byId).length % ARTS.length], ...seat(true), at: Date.now() });
  keep();
  changed(id, ['id']);
  return { id };
}
export function paint(id, art) { const s = byId[id]; if (!s || s.gone || !ARTS.includes(art) || !['staff', 'critic'].includes(s.kind) || s.art === art) return; s.art = art; keep(); changed(id, ['art']); }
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
  byId[id] = arm({ ...structuredClone(BLANK), id, kind: 'self', name: fresh(nameOf(name) || tr`페르소나`), about: line(about, 300), rules: line(rules, 4000), counter: line(counter, 4000), proof, engine, model, big: true, sure: true, at: Date.now() });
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
export const cards = () => Object.values(byId).map(s => (s.gone ? { id: s.id, kind: s.kind, name: s.name, art: s.art, gone: true } : { id: s.id, kind: s.kind, art: s.art, writes: s.writes, files: s.tools.includes('read'), web: s.tools.includes('search'), ...pick(s), proof: s.proof, past: s.past.map(p => p.at), at: s.at, sure: s.sure }));
export const seats = () => Object.entries(engines).map(([id, e]) => { const { models, why } = e.state(); return { id, name: e.title, maker: e.maker, models, why, gate: e.gate(), plan: e.plan?.() ?? null, keys: e.keys, needs: e.needs, local: e.local, custom: e.custom, web: e.web, url: e.url ?? '' }; });
