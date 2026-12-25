// 사람마다의 카드. 처음 값은 staff.js에 있고, 디렉터가 고친 칸과 페르소나만 people.json에 남긴다.
import fs from 'node:fs';
import { folk } from './staff.js';
import { put } from './files.js';
import { engines } from './engines/index.js';

const OPEN = ['name', 'about', 'rules', 'counter', 'notes', 'engine', 'model', 'effort']; // 디렉터가 고칠 수 있는 칸
const PAST = 20, UNDO = 12_000;
const line = (v, n) => String(v ?? '').replace(/\r/g, '').trim().slice(0, n);
const pick = s => Object.fromEntries(OPEN.map(k => [k, structuredClone(s[k])]));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const first = () => Object.fromEntries(folk.map(s => [s.id, { counter: '', notes: [], past: [], ...s }]));
const SELF = { kind: 'self', tools: [], about: '', rules: '', counter: '', notes: [], past: [], proof: [], sure: false };
// 지운 페르소나는 지난 대화에 보일 이름만 남긴다.
const empty = (id, name) => ({ ...SELF, id, name, engine: Object.keys(engines)[0], gone: true });

export const byId = first();
export const all = () => Object.values(byId).filter(s => !s.gone);
let file, changed = () => {};

// onChange(id, 바뀐 칸)
export function load(path, onChange) {
  file = path;
  changed = onChange;
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  for (const [id, more] of Object.entries(saved)) {
    if (byId[id]) Object.assign(byId[id], more);
    else if (more.kind === 'self') byId[id] = more.gone ? empty(id, more.name) : { ...SELF, id, ...more };
  }
}
function keep() {
  const was = first(), out = {};
  for (const s of Object.values(byId)) {
    if (s.kind === 'self') { const { id, tools, ...rest } = s; out[id] = rest; continue; }
    const more = Object.fromEntries(OPEN.filter(k => !same(s[k], was[s.id][k])).map(k => [k, s[k]]));
    if (Object.keys(more).length || s.past.length) out[s.id] = { ...more, past: s.past };
  }
  put(file, JSON.stringify(out));
}

// 이름은 화면 곳곳에 그대로 들어가므로 글자만 남긴다.
export const nameOf = v => line(v, 60).replace(/[<>&"'`\\\n]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20);
const taken = (name, but) => all().some(x => x !== but && x.name === name);
function clean(s, m) {
  const out = {};
  if (typeof m.name === 'string' && nameOf(m.name)) out.name = nameOf(m.name);
  if (typeof m.about === 'string' && line(m.about, 1)) out.about = line(m.about, 300).replace(/\n+/g, ' ');
  if (typeof m.rules === 'string') out.rules = line(m.rules, 4000);
  if (typeof m.counter === 'string' && s.kind === 'self') out.counter = line(m.counter, 4000);
  if (Array.isArray(m.notes)) out.notes = m.notes.map(n => line(n, 500).replace(/\n+/g, ' ')).filter(Boolean).slice(0, 40);
  if (Object.hasOwn(engines, m.engine)) out.engine = m.engine;
  const { models } = engines[out.engine ?? s.engine].state(), model = models.find(x => x.value === (m.model ?? s.model));
  if (m.model && model) out.model = m.model;
  if (m.effort && model?.efforts.includes(m.effort)) out.effort = m.effort;
  return out;
}

// 고친 칸을 돌려준다. 고치기 전의 카드는 되돌릴 수 있게 남긴다.
export function update(id, m) {
  const s = byId[id];
  if (!s || s.gone) return { error: '없는 사람입니다.' };
  const next = clean(s, m), keys = Object.keys(next).filter(k => !same(next[k], s[k]));
  if (!keys.length) return { keys };
  if (keys.includes('name') && taken(next.name, s)) return { error: `“${next.name}”은 이미 쓰는 이름입니다.` };
  s.past = [...s.past, { at: Date.now(), ...pick(s) }].slice(-PAST);
  Object.assign(s, next);
  keep();
  changed(id, keys);
  return { keys };
}
export function restore(id, at) { const p = byId[id]?.past.find(x => x.at === at); return p ? update(id, p) : { error: '이전 내용을 찾지 못했습니다.' }; }

// ---- 페르소나. sure가 아니면 기록에서 짐작한 것이고, 확정은 디렉터만 한다.
export function addSelf({ name, about, rules, counter, proof }, { engine, model }) {
  const id = `me${Date.now().toString(36)}`, base = nameOf(name) || '페르소나';
  let n = base;
  for (let i = 2; taken(n); i++) n = `${base.slice(0, 17)} ${i}`;
  byId[id] = { ...SELF, id, name: n, about: line(about, 300), rules: line(rules, 4000), counter: line(counter, 4000), proof, engine, model, effort: 'medium', sure: true, at: Date.now() };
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
  if (s?.kind !== 'self') return;
  clearTimeout(later.get(id));
  s.gone = gone;
  if (gone) later.set(id, setTimeout(() => { byId[id] = empty(id, s.name); keep(); }, UNDO));
  keep();
  changed(id, ['gone']);
}

// 화면에 보낼 카드. 자리마다 정해진 도구와 쓰는 법은 보내지 않는다.
export const cards = () => Object.values(byId).map(s => (s.gone ? { id: s.id, kind: s.kind, name: s.name, gone: true } : { id: s.id, kind: s.kind, writes: !!s.writes, files: s.tools.includes('read'), web: s.tools.includes('search'), ...pick(s), proof: s.proof, past: s.past.map(p => p.at), at: s.at, sure: s.sure }));
export const seats = () => Object.entries(engines).map(([id, e]) => ({ id, name: e.title, maker: e.maker, models: e.state().models, gate: e.gate(), keys: e.keys }));
