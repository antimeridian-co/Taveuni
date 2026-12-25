// 방이 쥐여 준 도구를 AI에게 보여 주고, 부르면 방의 문(guard)과 승인(ask)을 거쳐 쓴다.
import { tr } from '../public/lang.js';
import { z } from 'zod';

// 도구의 입력 모양에서 서비스마다 받아 주는 것만 남긴다.
const KEEP = ['type', 'description', 'properties', 'required', 'items', 'enum', 'anyOf'];
function lean(s) {
  if (Array.isArray(s)) return s.map(lean);
  if (!s || typeof s !== 'object') return s;
  return Object.fromEntries(Object.entries(s).filter(([k]) => KEEP.includes(k)).map(([k, v]) => [k, k === 'properties' ? Object.fromEntries(Object.entries(v).map(([n, x]) => [n, lean(x)])) : lean(v)]));
}
export const shape = t => ({ name: t.name, description: t.about, parameters: lean(z.toJSONSchema(z.object(t.input))) });

export async function reach(hands, { guard, ask, signal }, name, args) {
  const t = hands.find(x => x.name === name), got = t && args && z.object(t.input).safeParse(args);
  if (!t) return { ok: false, text: tr`이 방에서는 쓰지 않는 도구다.` };
  if (!got?.success) return { ok: false, text: tr`입력이 맞지 않는다. ${got ? got.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join(', ') : 'JSON'}` };
  const g = guard(t.name, got.data), a = g.act === 'deny' ? { ok: false, why: g.why } : g.act === 'ask' ? await ask(t.name, got.data, signal) : { ok: true };
  if (!a.ok) return { ok: false, text: a.why, halt: a.halt };
  try { return { ok: true, ...await t.run(got.data) }; } catch (e) { return { ok: false, text: tr`하지 못했다. ${String(e.message).slice(0, 200)}` }; }
}
