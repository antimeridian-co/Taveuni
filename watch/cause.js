// 자원이 모자랄 때, 누가 왜 쓰는지 찾는다. 프로그램 이름만으로는 알 수 없는 것(누가 실행했는지, 맡아만 두고 쓰지 않는지, 어떤 모델인지)을 이어서 본다.
import { execFile } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { tr } from '../public/lang.js';
import { hold, TOOL } from './judge.js';

const MIN = 60_000, GB = 1024, SHELL = /^(explorer|services|svchost|wininit|winlogon|sihost|taskhostw|runtimebroker|system|registry|smss|csrss|launchd|loginwindow|conhost|openconsole|windowsterminal|terminal|iterm2)(\.exe)?$/i, LINE = /^(cmd|bash|sh|zsh|fish|dash|powershell|pwsh|nice|timeout|env|sudo|login|winpty)(\.exe)?$/i, LLM = /^(ollama.*|llama-server)(\.exe)?$/i;
const size = mb => (mb >= 100 * GB ? `${Math.round(mb / GB)}GB` : mb >= 1000 ? `${(mb / GB).toFixed(1)}GB` : `${Math.round(mb)}MB`), long = ms => (ms < 60 * MIN ? tr`${Math.max(1, Math.round(ms / MIN))}분` : ms < 1440 * MIN ? tr`${Math.round(ms / 60 / MIN)}시간` : tr`${Math.round(ms / 1440 / MIN)}일`);

// 묻고 바로 끊는다. 이어 두면 이 앱이 모델을 쓰는 것처럼 보인다.
const ask = (at, p, body) => new Promise(ok => { const u = new URL(p, at), q = http.request(u, { agent: false, method: body ? 'POST' : 'GET', timeout: body ? 20_000 : 2500, headers: { connection: 'close', ...(body && { 'content-type': 'application/json' }) } }, r => { let t = ''; r.on('data', d => { t += d; }); r.on('end', () => { try { ok(r.statusCode === 200 ? JSON.parse(t) : null); } catch { ok(null); } }); }); q.on('timeout', () => q.destroy()); q.on('error', () => ok(null)); q.end(body && JSON.stringify(body)); });
export const unload = async (model, at = OLLAMA()) => !!await ask(at, '/api/generate', { model, keep_alive: 0 });
// 이름만으로 알기 어려운 윈도우 서비스가 하는 일
const DUTY = { appxsvc: tr`앱 설치와 업데이트`, installservice: tr`앱 설치와 업데이트`, wuauserv: tr`윈도우 업데이트`, usosvc: tr`윈도우 업데이트`, trustedinstaller: tr`윈도우 업데이트`, dosvc: tr`업데이트 내려받기`, bits: tr`업데이트 내려받기`, windefend: tr`파일 검사`, wsearch: tr`파일 검색 준비`, sysmain: tr`자주 쓰는 프로그램 미리 읽기`, winmgmt: tr`프로그램에 컴퓨터 상태 전달`, eventlog: tr`기록 저장`, diagtrack: tr`진단 정보 전송`, audiosrv: tr`소리`, dnscache: tr`네트워크` };

// Ollama가 올려 둔 모델과, 지금 그 모델에 이어져 있는 프로그램. 이 컴퓨터 안에서만 묻는다.
export const OLLAMA = () => process.env.TAVEUNI_OLLAMA ?? 'http://127.0.0.1:11434';
export async function models(P, at = OLLAMA()) {
  const r = await ask(at, '/api/ps'), list = (r?.models ?? []).slice(0, 4).map(m => ({ name: String(m.name).slice(0, 60), until: Date.parse(m.expires_at) || 0 })); if (!list.length) return { list, who: [] };
  const port = new URL(at).port || '80', out = await new Promise(ok => (process.platform === 'darwin' ? execFile('/usr/sbin/lsof', ['-nP', `-iTCP:${port}`, '-sTCP:ESTABLISHED', '-Fpn'], (e, o) => ok(o ?? '')) : execFile('netstat', ['-ano', '-p', 'TCP'], { windowsHide: true, maxBuffer: 1 << 24 }, (e, o) => ok(o ?? ''))));
  return { list, who: dialers(String(out), port).filter(id => id > 4 && !LLM.test(P.get(id)?.name ?? '')) };
}
// 그 번호의 문에 전화를 걸고 있는 쪽
export function dialers(t, port) {
  const got = new Set(); let pid = 0;
  for (const l of t.split('\n')) { if (l[0] === 'p') pid = +l.slice(1); else if (l[0] === 'n') { if (l.trim().endsWith(`:${port}`) && l.includes('->')) got.add(pid); } else { const x = l.trim().split(/\s+/); if (x.length === 5 && x[2].endsWith(`:${port}`) && /^\d+$/.test(x[4])) got.add(+x[4]); } }
  return [...got];
}

// 어느 세션의 폴더에서 실행됐는지. 홈이나 드라이브처럼 넓은 폴더는 근거가 되지 않는다.
const flat = d => String(d ?? '').replace(/[\\/]+$/, '').toLowerCase(), inside = (d, r) => d === r || d.startsWith(r + '\\') || d.startsWith(r + '/');
export function near(dir, list, home) { const d = flat(dir); return !d ? null : list.filter(s => { const r = flat(s.cwd); return r && r.split(/[\\/]/).filter(Boolean).length > 1 && !inside(flat(home), r) && inside(d, r); }).sort((a, b) => flat(b.cwd).length - flat(a.cwd).length)[0] ?? null; }

// w: Watch, m: 방금 잰 값. of(ps, x)는 그동안 쓴 양을 센다.
export function causes(w, m, st, M, { P, owner, S, G, live, home }) {
  const part = { cpu: 100, mem: m.limit || m.total, gpu: 100, vram: m.room }, tight = ['cpu', 'mem', 'gpu', 'vram'].filter(k => st[k]?.at && part[k]); if (!tight.length) return [];
  const U = new Map(), name1 = p => w.pretty(p.name), at = (key, v) => U.get(key) ?? U.set(key, { key, ps: [], in: new Map(), use: { cpu: 0, mem: 0, gpu: 0, vram: 0 }, real: 0, grown: 0, born: Infinity, ...v }).get(key);
  const up1 = p => { const q = P.get(p.up); return q && q.born <= p.born && q !== p ? q : null; };
  for (const p of P.values()) {
    if (/^memory compression$/i.test(p.name)) continue; // 모자라서 생긴 결과이지 까닭이 아니다
    const s = owner.get(p.id); let u;
    if (s) u = at(`s:${s.id}`, { type: 'session', id: s.id, name: S.find(x => x.id === s.id)?.name ?? '' });
    else if (w.mine1(p, P)) u = at('me', { type: 'me', name: 'Taveuni' });
    else if (w.svc.has(p.id)) u = at(`v:${p.id}`, { type: 'service', name: w.svc.get(p.id)[0][0], duty: w.svc.get(p.id).map(x => DUTY[x[1].toLowerCase()]).find(Boolean) });
    else {
      let top = p, line = false; for (let q = up1(p), i = 0; q && i < 12 && !SHELL.test(q.name) && !owner.has(q.id); q = up1(q), i++) if (LINE.test(q.name)) line = true; else top = q;
      const a = G.get(top.id), tool = !a?.win && (line || TOOL.test(name1(top))) && !LLM.test(top.name), dir = tool ? [w.dirs.get(p.id), w.dirs.get(top.id)].find(d => d && !inside(flat(w.exe.get(p.id)), flat(d)) && !inside(flat(w.exe.get(top.id)), flat(d))) : '', by = tool ? near(dir, live, home) : null;
      if (by) u = at(`s:${by.id}`, { type: 'session', id: by.id, name: S.find(x => x.id === by.id)?.name ?? '' });
      else if (tool && flat(dir) && flat(dir) !== flat(home) && flat(dir).split(/[\\/]/).length > 1 && !/^[a-z]:\\windows/.test(flat(dir))) u = at(`d:${flat(dir)}`, { type: 'folder', name: path.basename(dir) });
      else u = at(`a:${a?.k ?? name1(top)}`, { type: LLM.test(top.name) || LLM.test(p.name) ? 'model' : 'app', k: a?.k, name: LLM.test(top.name) && /ollama/i.test(top.name) ? 'Ollama' : a?.label ?? name1(top), title: a?.title ?? '' });
    }
    u.ps.push({ pid: p.id, born: p.born }); u.use.mem += m.limit ? p.hold || p.mem : p.mem; u.real += p.mem; u.use.gpu += p.gpu; u.use.vram += p.vram; u.born = Math.min(u.born, p.born);
    const n = LINE.test(p.name) ? '' : name1(p), g = n && (u.in.get(n) ?? u.in.set(n, { n: 0, v: 0, ps: [] }).get(n)); if (g) { g.n++; g.ps.push({ pid: p.id, born: p.born }); g.v = Math.max(g.v, ...tight.filter(k => k !== 'cpu').map(k => ({ mem: p.hold || p.mem, gpu: p.gpu, vram: p.vram })[k] / part[k])); }
  }
  const out = [];
  for (const u of U.values()) {
    const one = M.short(u.ps), sum = u.ps.reduce((n, x) => n + (P.get(x.pid)?.cpu ?? 0), 0); u.use.cpu = one ? one.cpu : sum; u.grow = M.grown?.(u.ps) ?? null;
    const share = Math.max(...tight.map(k => u.use[k] / part[k] * (st[k].at === 2 ? 1.2 : 1))); if (share < .05 || u.key === 'me' && share < .1) continue;
    for (const g of u.in.values()) g.v += (M.short(g.ps)?.cpu ?? 0) / 100;
    out.push({ u, share });
  }
  const age = b => Math.max(0, m.t - b + (process.platform === 'darwin' ? 0 : 11644473600000));
  return out.sort((a, b) => b.share - a.share).slice(0, 6).map(({ u }) => {
    const a = u.k !== undefined ? w.A.get(u.k) : null, held = u.use.mem - u.real, stuck = !!m.limit && ['service', 'app'].includes(u.type) && u.use.mem >= 4 * GB && held > u.use.mem * .7, main = [...u.in].sort((x, y) => y[1].v - x[1].v)[0], why = [], c = { key: u.key, type: u.type, name: u.name, title: u.title ?? '', k: u.k, pic: a?.pic ?? '', use: Object.fromEntries(tight.filter(k => u.use[k] / part[k] >= .03).map(k => [k, Math.round(u.use[k] * 10) / 10])) };
    c.told = []; const both = t => { why.push(t); c.told.push(t); }; // told에는 세션, 폴더, 창의 이름이 들지 않은 까닭만 담는다
    const L = u.type === 'model' ? w.llm : null, who = L?.who.map(id => { const s = owner.get(id) ?? near(w.dirs.get(id), live, home); return s ? tr`‘${S.find(x => x.id === s.id)?.name ?? ''}’ 세션` : w.mine1(P.get(id) ?? {}, P) ? 'Taveuni' : P.has(id) ? (d => (d && flat(d) !== flat(home) && !inside(flat(w.exe.get(id)), flat(d)) && flat(d).split(/[\\/]/).length > 1 ? tr`${path.basename(d)} 폴더의 ${name1(P.get(id))}` : name1(P.get(id))))(w.dirs.get(id)) : ''; }).filter(Boolean) ?? [];
    if (u.type === 'session' && main) why.push(main[1].n > 1 ? tr`이 세션에서 실행한 ${main[0]} ${main[1].n}개` : tr`이 세션에서 실행한 ${main[0]}`);
    else if (u.type === 'folder' && main) why.push(main[1].n > 1 ? tr`이 폴더에서 실행한 ${main[0]} ${main[1].n}개` : tr`이 폴더에서 실행한 ${main[0]}`);
    else if (L?.list.length) { L.list.map(x => { const left = x.until - Date.now(); return left > 0 && left < 1440 * MIN ? tr`${x.name} 모델을 메모리에 올려 둠 (사용하지 않으면 ${long(left)} 뒤 내려감)` : tr`${x.name} 모델을 올려 둠`; }).forEach(both); if (who.length) why.push(tr`${[...new Set(who)].slice(0, 2).join(', ')}에서 사용 중`); else c.act = { op: 'unload', id: L.list[0].name }; }
    if (u.type === 'service') both(u.duty ? tr`윈도우 서비스, ${u.duty}` : tr`윈도우 서비스`);
    if (stuck) { both(tr`맡아 둔 메모리 ${size(u.use.mem)} 가운데 ${size(u.real)}만 사용 중`); c.stuck = u.use.mem; }
    if (u.grow && u.grow.mb > Math.max(300, u.use.mem * .05)) both(tr`지난 ${long(u.grow.ms)} 동안 ${size(u.grow.mb)} 늘어남`);
    if (stuck && u.type === 'service') c.cure = tr`컴퓨터를 다시 시작하면 돌아옵니다.`; else if (stuck && !a?.host) c.cure = tr`이 프로그램을 다시 켜면 돌아옵니다.`; if (a?.host) why.push(tr`세션을 실행하는 프로그램`);
    if (a && u.type === 'app') { const by = w.by(a.k); if (by) why.push(tr`‘${by}’ 세션에서 사용 중`); else if (a.front && !a.host) why.push(tr`지금 쓰는 창`); else if (a.loud) why.push(tr`소리, 마이크, 화면 켜 두기 사용 중`); const op = st.mem.at && u.use.mem / part.mem >= .05 && !hold(a, 'quit', w) ? 'quit' : st.cpu.at && u.use.cpu >= 5 && !a.slow && !hold(a, 'slow', w) ? 'slow' : ''; if (op) c.act = { op, k: a.k }; }
    c.why = why; if (stuck) c.age = age(u.born); return c;
  });
}
