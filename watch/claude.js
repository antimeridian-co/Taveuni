// Claude 세션의 기록에서 시각, 토큰 수, 조작 도구의 이름과 대상만 읽는다. 대화 글은 읽어 두거나 내보내지 않는다.
import { tr } from '../public/lang.js';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const root = path.join(os.homedir(), '.claude'), logs = path.join(root, 'projects');
const has = (b, s) => b.includes(s), json = s => { try { return JSON.parse(s); } catch { return null; } };
const base = p => String(p).split(/[\\/]/).pop().toLowerCase();

// 켜져 있는 세션. 파일 하나가 세션 하나다. 바뀐 파일만 다시 읽는다.
const read = new Map();
export function live() {
  let names = []; try { names = fs.readdirSync(path.join(root, 'sessions')).filter(f => f.endsWith('.json')); } catch {}
  const on = new Set(names); for (const f of read.keys()) if (!on.has(f)) read.delete(f);
  return names.map(f => { let d; try { const p = path.join(root, 'sessions', f), at = fs.statSync(p).mtimeMs, was = read.get(f); if (was?.at === at) d = was.d; else read.set(f, { at, d: d = json(fs.readFileSync(p, 'utf8')) }); } catch {} return d?.pid ? { pid: d.pid, id: d.sessionId, name: d.name, cwd: d.cwd, busy: d.status === 'busy', since: d.statusUpdatedAt ?? d.startedAt, asked: d.promptedAt, app: d.entrypoint } : null; }).filter(Boolean);
}

// 오늘 바뀐 기록 파일. 하위 작업의 기록은 그 일을 시킨 세션에 합친다.
export function files(from) {
  const out = [];
  const add = (f, id, dir) => { try { const s = fs.statSync(f); if (s.mtimeMs >= from) out.push({ f, id, dir, size: s.size }); } catch {} };
  let dirs = []; try { dirs = fs.readdirSync(logs); } catch {}
  for (const d of dirs) {
    if (/AppData-Local-Temp/i.test(d)) continue;
    let list = []; try { list = fs.readdirSync(path.join(logs, d), { withFileTypes: true }); } catch {}
    for (const e of list) {
      if (e.isFile() && e.name.endsWith('.jsonl')) add(path.join(logs, d, e.name), e.name.slice(0, -6), d);
      else if (e.isDirectory()) { let subs = []; try { subs = fs.readdirSync(path.join(logs, d, e.name, 'subagents'), { recursive: true }); } catch {} for (const s of subs) if (String(s).endsWith('.jsonl')) add(path.join(logs, d, e.name, 'subagents', String(s)), e.name, d); }
    }
  }
  return out;
}

const LOOK = /screenshot|zoom|capture|list_|get_|state|read_|find|wait|cursor|search|tabs_context|page_text|console|network/;
const WHAT = [[/request_full_control|request_access/, tr`화면 제어 시작`], [/app_release|release_full_control/, tr`화면 제어 끝`], [/execute_luau|javascript/, tr`코드 실행`], [/start_stop_play/, tr`플레이`], [/open_|navigate|preview_start/, tr`열기`], [/close_/, tr`닫기`], [/save/, tr`저장`], [/click|menu/, tr`클릭`], [/type|key|form_input/, tr`입력`], [/scroll|drag|mouse|hover/, tr`이동`], [/batch/, tr`여러 동작`], [LOOK, tr`보기`]];
// 도구 이름을 조작하는 대상과 하는 일로 바꾼다. 조작 도구가 아니면 null.
export function aim(name, i = {}) {
  if (!name?.startsWith('mcp__')) return null;
  const [, server, ...rest] = name.split('__'), tool = rest.join('__'), what = WHAT.find(([r]) => r.test(tool))?.[1] ?? tr`조작`, act = ![tr`보기`].includes(what);
  if (server === 'computer-use') return { cu: 1, wins: /list_windows/.test(tool) ? 1 : 0, k: i.app ? `exe:${base(i.app)}` : 'screen', win: i.window_id, what, act, hold: /request_full_control/.test(tool) ? 1 : /release_full_control/.test(tool) ? -1 : 0 };
  if (/roblox/i.test(server)) return i.studio_id ? { k: `studio:${i.studio_id}`, what, act } : null;
  if (server === 'claude-in-chrome') return { k: 'exe:chrome.exe', what, act };
  if (server === 'Claude_Browser') return { k: 'pane', what, act };
  if (/rhino|blender|unity|photoshop/i.test(server)) return { k: `exe:${server.toLowerCase().match(/rhino|blender|unity|photoshop/)[0]}.exe`, what, act };
  return null;
}

export const fresh = () => ({ name: '', dir: '', bins: {}, out: {}, calls: {}, log: [], studios: {}, wins: {}, hold: 0, at: 0 });
const KEEP = ['"tool_use"', '"tool_result"', '"call-started"', '"output_tokens"', '"custom-title"'].map(s => Buffer.from(s)), STAMP = Buffer.from('"timestamp":"'), SKIP = Buffer.from('"type":"api-request');

// 한 줄을 받아 상태에 더한다. from보다 이른 줄은 세지 않는다.
export function feed(s, b, from) {
  if (b.length > 3000 ? b.subarray(0, 1000).includes(SKIP) || b.subarray(-1000).includes(SKIP) : b.includes(SKIP)) return; // 요청 원문은 같은 내용을 한 번 더 담고 있다
  const p = b.lastIndexOf(STAMP); if (p > 0) { const t = Date.parse(b.toString('latin1', p + 13, p + 37)); if (t) s.at = t; }
  if (s.at >= from && p > 0) { const n = Math.floor(s.at / 600_000); s.bins[n] ??= 0; }
  if (!KEEP.some(k => b.includes(k))) return;
  const d = json(b.toString('utf8')); if (!d || !['assistant', 'user', 'call-started', 'custom-title'].includes(d.type)) return;
  if (d.type === 'custom-title') { s.name = d.customTitle ?? s.name; return; }
  const begin = (id, name, input) => { const a = aim(name, input); if (!a) { if (/list_roblox_studios/.test(name)) s.calls[id] ??= { list: 1 }; return; } if (s.calls[id]) return; const e = { ...a, from: s.at, to: 0 }; if (a.hold) s.hold = a.hold > 0 ? s.at : 0; s.calls[id] = e; if (s.at >= from) s.log.push(e); };
  if (d.type === 'call-started') return begin(d.toolUseId, d.name, d.input);
  const m = d.message; if (!m) return;
  if (m.usage?.output_tokens && m.id && s.at >= from) { const was = s.out[m.id] ?? 0, now = Math.max(was, m.usage.output_tokens); s.out[m.id] = now; const n = Math.floor(s.at / 600_000); s.bins[n] = (s.bins[n] ?? 0) + now - was; }
  if (Array.isArray(m.content)) for (const x of m.content) {
    if (x.type === 'tool_use') begin(x.id, x.name, x.input);
    else if (x.type === 'tool_result') {
      const e = s.calls[x.tool_use_id]; if (!e) continue; delete s.calls[x.tool_use_id];
      const text = () => (Array.isArray(x.content) ? x.content.map(c => c.text ?? '').join('') : String(x.content ?? ''));
      if (e.list) { for (const q of json(text())?.studios ?? []) s.studios[q.id] = String(q.name ?? '').replace(/ \(placeId: \d+\)$/, ''); } else {
        e.to = s.at;
        if (e.wins) for (const w of json(text()) ?? []) if (w.title && !w.title.startsWith('(')) s.wins[`${e.k}|${w.window_id}`] = w.title;
        if (e.cu && /Another Claude session is currently using/.test(text().slice(0, 300))) { e.no = 1; if (e.hold > 0) s.hold = 0; }
      }
    }
  }
}

// 파일을 from 시각이 시작되는 곳부터 끝까지 읽는다. 시각은 뒤로 갈수록 늦어지므로 반씩 나눠 찾는다.
export function scan(fd, size, from, s, start = -1) {
  const stampAt = o => { const b = Buffer.alloc(4 << 20), n = fs.readSync(fd, b, 0, b.length, o), p = b.subarray(0, n).indexOf(STAMP); return p < 0 ? null : Date.parse(b.toString('latin1', p + 13, p + 37)); };
  let lo = 0;
  if (start >= 0) lo = start; else { let hi = size; while (hi - lo > (8 << 20)) { const mid = Math.floor((lo + hi) / 2), t = stampAt(mid); if (t !== null && t < from) lo = mid; else hi = mid; } }
  const step = 16 << 20; let rest = Buffer.alloc(0), at = lo, skip = start < 0 && lo > 0;
  while (at < size) {
    const b = Buffer.allocUnsafe(Math.min(step, size - at)), n = fs.readSync(fd, b, 0, b.length, at); if (!n) break; at += n;
    const all = rest.length ? Buffer.concat([rest, b.subarray(0, n)]) : b.subarray(0, n); let i = 0, j;
    while ((j = all.indexOf(10, i)) >= 0) { if (skip) skip = false; else if (j > i) try { feed(s, all.subarray(i, j), from); } catch {} i = j + 1; }
    rest = Buffer.from(all.subarray(i));
  }
  return at - rest.length;
}
