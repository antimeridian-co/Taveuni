// 회사가 내놓은 프로그램을 띄워 직원 자리에 앉힌다. 편집기와 AI를 잇는 공개 규격(ACP)만 쓰므로 프로그램이 업데이트되어도 그대로 이어진다.
// 프로그램은 빈 폴더에서 일하고, 방의 파일은 방이 쥐여 준 도구로만 다룬다. 로그인은 프로그램이 맡고 앱은 표를 보지 않는다.
import { tr } from '../public/lang.js';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { data, setup, save } from '../core/setup.js';
import { get, latest } from './get.js';
import { reach, shape } from './hand.js';
import { ROOM as NAME } from './plans.js';

const win = process.platform === 'win32', REST = 10 * 60_000, DAY = 864e5, WAIT = 15 * 60_000;
export const KEYS = /(API_?KEY|TOKEN|SECRET|PASSWORD|CREDENTIALS)$/i; // 다른 서비스의 키는 넘기지 않는다
export const at = { trace: null }; // 시험할 때 오가는 줄을 본다(build/meet.mjs)
const SMALL = /(?<!ge)mini|flash|lite|small|haiku|fast|nano|auto/i;
const SUM = tr`지금까지의 대화를 이어서 일할 수 있게 정리한다. 부탁받은 일, 정한 것, 고친 파일과 내용, 남은 일을 빠짐없이 적고 인사나 설명은 쓰지 않는다.`;

// ---- 프로그램과 주고받는 줄
export class Line {
  constructor(exe, args, cwd, env) {
    this.wait = new Map(); this.seats = new Map(); this.n = 0; this.last = '';
    this.p = spawn(exe, args, { cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env });
    this.p.stdin.on('error', () => {}); this.p.stderr.on('data', d => { this.last = String(d).slice(-400); at.trace?.('!', String(d)); });
    createInterface({ input: this.p.stdout }).on('line', l => { let m; try { m = JSON.parse(l); } catch { return; } this.take(m); });
    const end = e => { if (this.dead) return; this.dead = true; const no = e instanceof Error ? e : new Error('closed'); for (const w of this.wait.values()) w.no(no); this.wait.clear(); for (const s of this.seats.values()) s.lost?.(); };
    this.p.on('error', end); this.p.on('exit', end);
  }
  send(m) { at.trace?.('>', m); if (!this.dead) this.p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`); }
  note(method, params) { this.send({ method, params }); }
  call(method, params, ms) {
    if (this.dead) return Promise.reject(new Error('closed'));
    const id = ++this.n;
    return new Promise((ok, no) => { const t = ms && setTimeout(() => { this.wait.delete(id); no(new Error('timeout')); }, ms), end = f => x => { clearTimeout(t); f(x); }; this.wait.set(id, { ok: end(ok), no: end(no) }); this.send({ id, method, params }); });
  }
  async take(m) {
    at.trace?.('<', m);
    if (m.method === undefined) { const w = this.wait.get(m.id); this.wait.delete(m.id); if (m.error) w?.no(Object.assign(new Error(`${m.error.code} ${m.error.message ?? ''}`), { code: m.error.code })); else w?.ok(m.result ?? {}); return; }
    const seat = this.seats.get(m.params?.sessionId);
    if (m.method === 'session/update') return void seat?.update(m.params.update ?? {});
    if (m.id === undefined) return;
    if (m.method === 'session/request_permission') this.send({ id: m.id, result: { outcome: permit(m.params, seat) } });
    else this.send({ id: m.id, error: { code: -32601, message: 'Method not found' } });
  }
  end() { this.p.stdin.end(); setTimeout(() => this.p.kill(), 1500).unref(); }
}

// 허락을 물으면 방의 도구만 받아 준다. 저장할지는 방이 사용자에게 따로 묻는다. 명령 실행과 파일 수정은 거절한다.
const OURS = new RegExp(`^\\W*(mcp[\\W_]*)?${NAME}(?![a-z0-9])|\\(${NAME} MCP Server\\)`, 'i'); // 도구 이름을 적는 법은 프로그램마다 다르다
export function permit({ toolCall = {}, options = [] }, seat) {
  const c = { ...seat?.seen.get(toolCall.toolCallId), ...toolCall }, raw = c.rawInput && typeof c.rawInput === 'object' ? c.rawInput : {};
  const risky = /^(execute|edit|delete|move)$/.test(c.kind) || ['command', 'CommandLine', 'cmd'].some(k => k in raw), named = ['server', 'serverName', 'server_name', 'ServerName', 'mcpServer'].some(k => raw[k] === NAME);
  const yes = !!seat && !risky && (named || OURS.test(c.title ?? '') || (seat.web && /^(fetch|search)$/.test(c.kind)));
  const o = (yes ? ['allow_once', 'allow_always'] : ['reject_once', 'reject_always']).flatMap(k => options.filter(x => x.kind === k))[0];
  return o ? { outcome: 'selected', optionId: o.optionId } : { outcome: 'cancelled' };
}

// ---- 방의 도구를 프로그램에 건네는 창구. 이 컴퓨터 안에서만 열리고, 자리마다 다른 열쇠를 쓴다.
const doors = new Map();
let gate1;
const door = () => (gate1 ??= new Promise((ok, no) => {
  const s = http.createServer(async (req, res) => {
    const hands = doors.get(req.headers.authorization?.replace(/^Bearer /, '')), end = (n, b = '') => { res.writeHead(n, b ? { 'content-type': 'application/json' } : {}); res.end(b); };
    if (req.headers.host !== `127.0.0.1:${s.address().port}` || req.headers.origin || !hands) return end(403);
    if (req.method !== 'POST') return end(405);
    let b = ''; for await (const c of req) if ((b += c).length > 2e7) return end(413);
    let m; try { m = JSON.parse(b); } catch { return end(400); }
    if (m.id === undefined) return end(202);
    // 승인을 기다리는 동안 끊기지 않게, 도구의 답은 이어지는 줄로 보낸다.
    const long = m.method === 'tools/call' && /event-stream/.test(req.headers.accept ?? ''), token = m.params?._meta?.progressToken; let n = 0, beat;
    if (long) { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); beat = setInterval(() => res.write(token === undefined ? ': \n\n' : `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/progress', params: { progressToken: token, progress: ++n } })}\n\n`), 8000); }
    const said = await serve(m, hands).then(result => ({ result }), e => ({ error: { code: e.code ?? -32603, message: String(e.message) } })), text = JSON.stringify({ jsonrpc: '2.0', id: m.id, ...said });
    clearInterval(beat);
    if (long) res.end(`event: message\ndata: ${text}\n\n`); else end(200, text);
  });
  s.on('error', no); s.listen(0, '127.0.0.1', () => ok(s.address().port)); s.unref();
}));
async function serve({ method, params }, hands) {
  if (method === 'initialize') return { protocolVersion: params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: NAME, version: '1' } };
  if (method === 'ping') return {};
  if (method === 'tools/list') return { tools: hands.list.map(t => { const { parameters, ...s } = shape(t); return { ...s, inputSchema: parameters, ...(t.reads && { annotations: { readOnlyHint: true } }) }; }) };
  if (method === 'tools/call') return hands.use(params.name, params.arguments ?? {});
  throw Object.assign(new Error('Method not found'), { code: -32601 });
}

// def: plans.js에 적은 것
export function agent(def) {
  const now = { models: [], at: 0, down: '', line: null, starting: null, can: {}, ways: [] }, dir = path.join(data, 'engine', def.id), desk = path.join(dir, 'desk'), home = path.join(dir, 'home');
  const link = () => setup.links?.[def.id], put = more => save({ links: { ...setup.links, [def.id]: { ...link(), ...more } } });
  const env = () => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !def.clean.test(k) && !KEYS.test(k))), ...(def.home && { [def.home]: home }) });
  const cmd = (p, args) => (def.js ? [process.execPath, [p.exe, ...args]] : [p.exe, args]); // 띄울 파일과 인자
  let using = 0, rest;

  const old = keep => { try { for (const f of fs.readdirSync(dir)) if (f !== 'desk' && f !== 'home' && !keep.includes(f)) fs.rmSync(path.join(dir, f), { recursive: true, force: true }); } catch {} };
  // 처음 띄울 때 설정을 써 둔다. 로그인하면 프로그램이 같은 파일에 덧붙이므로 다시 쓰지 않는다.
  function lay() { fs.mkdirSync(desk, { recursive: true }); if (!def.home) return; fs.mkdirSync(home, { recursive: true }); for (const [f, text] of Object.entries(def.files ?? {})) try { fs.writeFileSync(path.join(home, f), text, { flag: 'wx', mode: 0o600 }); } catch {} }
  const NEED = () => Object.assign(new Error('sign in'), { code: -32000 });

  async function start(p = link()) {
    if (now.line && !now.line.dead) return now.line;
    return now.starting ??= (async () => {
      lay();
      const line = new Line(...cmd(p, [...p.args, ...(def.extra ?? [])]), desk, env());
      try {
        const i = await line.call('initialize', { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false, auth: { terminal: true } }, clientInfo: { name: 'taveuni', title: 'Taveuni', version: '1' } }, 60_000); now.can = i.agentCapabilities ?? {}; now.ways = i.authMethods ?? [];
        // 저장해 둔 로그인을 띄울 때마다 켜야 하는 프로그램이 있다.
        if (def.login === 'cached_token') { if (!now.ways.some(w => w.id === def.login)) throw NEED(); await line.call('authenticate', { methodId: def.login, _meta: { headless: true } }, 60_000); }
      } catch (e) { line.end(); throw e; }
      return now.line = line;
    })().finally(() => { now.starting = null; });
  }
  const free = () => { clearTimeout(rest); if (using < 1) { rest = setTimeout(() => { if (using < 1) { now.line?.end(); now.line = null; } }, REST); rest.unref(); } };
  const make = (line, more = {}) => line.call('session/new', { cwd: desk, mcpServers: [], ...more }, 60_000);
  const close = (line, sessionId) => { line.seats.delete(sessionId); if (now.can.sessionCapabilities?.close) line.call('session/close', { sessionId }, 10_000).catch(() => {}); };
  const find = (s, id) => s?.configOptions?.find(o => o.id === id || o.category === id), values = o => (o?.options ?? []).flatMap(x => x.options ?? [x]);
  const turn1 = async (line, sessionId, s, id, value) => { const r = await line.call('session/set_config_option', { sessionId, configId: find(s, id).id, value }, 15_000); return { ...s, ...(r.configOptions && { configOptions: r.configOptions }) }; };

  // 계정에서 쓸 수 있는 모델과 추론 강도. 말을 걸지 않으므로 사용량이 들지 않는다.
  async function list(line) {
    const { sessionId, ...first } = await make(line); let s = first;
    try {
      const out = [];
      for (const v of values(find(s, 'model')).slice(0, 24)) {
        let l = null; try { s = l = await turn1(line, sessionId, s, 'model', v.value); } catch {}
        out.push({ value: v.value, name: v.name ?? v.value, older: out.length > 7, efforts: values(find(l, 'thought_level')).map(x => x.value) });
      }
      if (!out.length) for (const m of s.models?.availableModels ?? []) out.push({ value: m.modelId, name: m.name ?? m.modelId, older: out.length > 7, efforts: [] }); // 모델을 따로 알려 주는 프로그램
      return out.length ? out : [{ value: 'default', name: def.title, efforts: [] }];
    } finally { close(line, sessionId); }
  }

  // ---- 로그인. 프로그램이 직접 맡고, 앱은 화면을 열어 주기만 한다.
  // 로그인 명령이 적어 주는 확인 코드를 화면에 보이고, 그 주소를 브라우저로 연다.
  const command = (p, { tell, open, signal }) => new Promise((ok, no) => {
    const [exe, args] = cmd(p, def.sign), c = spawn(exe, args, { cwd: desk, env: env(), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], signal, timeout: WAIT }); let text = '', shown = false;
    const read = d => {
      at.trace?.('login', String(d)); if (shown) return; text = (text + d).slice(-8000);
      const t = text.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, ''), url = t.match(/https:\/\/[^\s"'<>)\]]+/)?.[0].replace(/[.,]+$/, ''), code = t.match(/\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/)?.[0];
      if (url && code) { shown = true; tell({ login: true, code }); if (!/opening (your |the )?browser/i.test(t)) open(url); } // 스스로 여는 프로그램도 있다
    };
    c.stdout.on('data', read); c.stderr.on('data', read); c.on('error', no); c.on('exit', n => (n === 0 ? ok() : no(new Error(tr`로그인하지 못했습니다. 다시 시도하세요.`))));
  });
  // 글자 화면에서만 로그인하는 프로그램은 창을 띄우고, 닫힐 때까지 기다린다.
  async function shown(p, way, signal) {
    const [exe, args] = cmd(p, [...p.args, ...(way.args ?? [])]), more = { ...way.env };
    if (win) return new Promise((ok, no) => { const c = spawn(process.env.ComSpec ?? 'cmd.exe', ['/d', '/c', `start "Taveuni" /wait ${[exe, ...args].map(x => `"${x}"`).join(' ')}`], { cwd: desk, env: { ...env(), ...more }, windowsHide: true, windowsVerbatimArguments: true, stdio: 'ignore', signal }); c.on('error', no); c.on('exit', () => ok()); });
    const file = path.join(dir, 'login.command'), done = path.join(dir, 'login.done'), q = x => `'${String(x).replaceAll("'", "'\\''")}'`, until = Date.now() + WAIT;
    fs.rmSync(done, { force: true });
    fs.writeFileSync(file, `#!/bin/sh\n${Object.entries({ ...(def.home && { [def.home]: home }), ...more }).map(([k, v]) => `export ${k}=${q(v)}\n`).join('')}trap ${q(`touch ${q(done)}`)} EXIT HUP TERM\ncd ${q(desk)}\n${[exe, ...args].map(q).join(' ')}\nexit\n`, { mode: 0o700 });
    try { spawn('open', ['-a', 'Terminal', file], { stdio: 'ignore' }); while (!fs.existsSync(done) && Date.now() < until) { signal.throwIfAborted(); await new Promise(r => setTimeout(r, 800)); } } finally { fs.rmSync(file, { force: true }); fs.rmSync(done, { force: true }); }
  }
  async function sign(p, o) {
    if (def.login && def.login !== 'cached_token' && now.line && now.ways.some(w => w.id === def.login)) { o.tell({ login: true }); return now.line.call('authenticate', { methodId: def.login }, WAIT); }
    const term = now.ways.find(w => w.type === 'terminal'); now.line?.end(); now.line = null;
    if (def.sign) { o.tell({ login: true }); return command(p, o); }
    if (!term) throw new Error(tr`이 프로그램으로는 로그인할 수 없습니다.`);
    o.tell({ login: true, window: true }); return shown(p, term, o.signal);
  }

  const gate = () => (link()?.exe ? 'plan' : 'off');
  async function look() {
    if (gate() === 'off') return false;
    if (!now.models.length && link().models?.length) { now.models = link().models; now.at = link().at ?? 0; return true; }
    if (Date.now() - now.at < (now.down ? 5 * 60_000 : DAY) || using) return false;
    const was = JSON.stringify([now.models, now.down]); now.at = Date.now();
    try {
      const p = Date.now() - (link().got ?? 0) > 7 * DAY && await latest(def).then(x => get(x, dir)).catch(() => null); // 새 버전은 일주일에 한 번 받는다
      if (p) { if (p.version !== link().version) { now.line?.end(); now.line = null; try { await start(p); put(p); } catch { now.line = null; } old([link().version]); } put({ got: Date.now() }); }
      now.models = await list(await start()); now.down = ''; put({ models: now.models, at: now.at });
    } catch (e) { now.down = why(e) ?? tr`연결하지 못했습니다.`; } finally { free(); }
    return was !== JSON.stringify([now.models, now.down]);
  }

  // 프로그램이 없으면 받고, 로그인이 필요하면 로그인한다.
  async function join({ tell, open, signal }) {
    let p = link()?.exe && fs.existsSync(link().exe) ? link() : null;
    const stop = () => { now.line?.end(); now.line = null; };
    signal.addEventListener('abort', stop, { once: true });
    try {
      tell({}); p ??= await get(await latest(def), dir, tell, signal); signal.throwIfAborted(); tell({});
      let l; try { l = await list(await start(p)); } catch (e) { if (e.code !== -32000) throw e; await sign(p, { tell, open, signal }); signal.throwIfAborted(); tell({}); l = await list(await start(p)); }
      Object.assign(now, { models: l, at: Date.now(), down: '' }); put({ exe: p.exe, args: p.args, version: p.version, got: p.got ?? now.at, models: l, at: now.at });
      return '';
    } catch (e) {
      if (signal.aborted) return null;
      stop(); return e.code === -32000 ? tr`로그인하지 못했습니다. 다시 시도하세요.` : why(e) ?? (/[가-힣]/.test(e.message) ? e.message : tr`연결하지 못했습니다. (${String(e.message).slice(0, 120)})`);
    } finally { signal.removeEventListener('abort', stop); free(); }
  }
  // 이 앱에서만 쓰는 로그인이면 함께 지운다.
  function disconnect() {
    const wipe = () => { for (let n = 0; def.home && n < 3; n++) try { fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); break; } catch {} }, l = now.line;
    if (l && !l.dead) { l.p.once('exit', wipe); l.end(); } else wipe();
    const { [def.id]: _, ...more } = setup.links ?? {}; save({ links: more }); Object.assign(now, { models: [], at: 0, down: '', line: null });
  }

  function why(e) {
    const s = `${e?.code ?? ''} ${e?.message ?? e}`;
    if (/-32000|authenticat|unauthori[sz]ed|sign.?in/i.test(s)) return tr`${def.maker}에 다시 로그인하세요. 설정의 AI에서 할 수 있습니다.`;
    if (/quota|RESOURCE_EXHAUSTED|rate.?limit|\b429\b|usage limit/i.test(s)) return tr`${def.title} 사용 한도에 도달했습니다.`;
    if (/ENOENT|EACCES|ENOEXEC|UNKNOWN/.test(s)) return tr`${def.title} 프로그램을 실행하지 못했습니다. 설정의 AI에서 다시 연결하세요.`;
    if (/ECONN|ENOTFOUND|fetch failed|network|\btimeout\b/i.test(s)) return tr`인터넷 연결을 확인하세요.`;
    return null;
  }
  const pick = big => { const l = now.models, small = l.find(m => SMALL.test(m.name)), large = l.find(m => /\b(pro|ultra|opus|max|large)\b/i.test(m.name)) ?? l.find(m => !SMALL.test(m.name)); const m = (big ? large : small) ?? l[0]; return { model: m?.value ?? '', effort: m?.efforts.includes('medium') ? 'medium' : m?.efforts[0] ?? 'medium' }; };
  const said = u => (u.content?.type === 'text' ? u.content.text : '');

  // 모델과 추론 강도를 맞춘다. 파일을 고치기 전에 묻는 방식으로 둔다.
  async function tune(line, sessionId, have, { model, effort }) {
    const to = async (id, want) => { const o = find(have, id), v = [want].flat().find(x => x && values(o).some(y => y.value === x)); if (o && v && o.currentValue !== v) have = await turn1(line, sessionId, have, id, v); };
    const mode = def.modes ?? ['default'], old = have?.modes, m1 = !find(have, 'mode') && mode.find(x => old?.availableModes?.some(y => y.id === x));
    if (m1 && old.currentModeId !== m1) { await line.call('session/set_mode', { sessionId, modeId: m1 }, 15_000); have = { ...have, modes: { ...old, currentModeId: m1 } }; }
    await to('mode', mode); await to('model', model); await to('thought_level', effort);
    const l = have?.models; if (!find(have, 'model') && model && l?.currentModelId !== model && l?.availableModels?.some(m => m.modelId === model)) { await line.call('session/set_model', { sessionId, modelId: model }, 15_000); have = { ...have, models: { ...l, currentModelId: model } }; }
    return have;
  }

  async function* write({ model, system, text, stop }) {
    using++; const line = await start().catch(e => { using--; throw e; }); let id, wake, end, bad; const got = [];
    try {
      const s = await make(line); id = s.sessionId;
      line.seats.set(id, { seen: new Map(), update: u => { if (u.sessionUpdate === 'agent_message_chunk') { got.push(said(u)); wake?.(); } }, lost: () => { end = true; bad = new Error('closed'); wake?.(); } });
      await tune(line, id, s, { model, effort: 'low' });
      stop.signal.addEventListener('abort', () => line.note('session/cancel', { sessionId: id }), { once: true });
      line.call('session/prompt', { sessionId: id, prompt: [{ type: 'text', text: `${system}\n\n${text}` }] }).catch(e => { bad = e; }).finally(() => { end = true; wake?.(); });
      while (!end || got.length) { if (got.length) yield got.shift(); else await new Promise(r => { wake = r; if (end) r(); }); }
      if (bad) throw bad;
    } finally { if (id) close(line, id); using--; free(); }
  }

  // ---- 직원 자리
  function open({ prompt, tools, session, model, effort, guard, ask, on }) {
    const inbox = [], pass = randomUUID(), list1 = tools.filter(t => !t.web), web = tools.some(t => t.web);
    let sid = session, line = null, have = null, busy = false, stop = null, ended = false, talking = false, quiet = null, use = null, cut = false, lead = !session, note = '';
    const seat = {
      web, seen: new Map(),
      update(u) {
        if (!busy) return;
        if (u.sessionUpdate === 'agent_message_chunk') { const text = said(u); if (!text) return; if (quiet !== null) { quiet += text; return; } on({ t: 'text', start: !talking, text }); if (!talking) on({ t: 'doing', doing: 'talking' }); talking = true; }
        else if (u.sessionUpdate === 'agent_thought_chunk') { talking = false; if (quiet === null) on({ t: 'doing', doing: 'thinking' }); }
        else if (u.sessionUpdate === 'tool_call' || u.sessionUpdate === 'tool_call_update') {
          talking = false; const was = seat.seen.get(u.toolCallId), c = { ...was, ...u }; seat.seen.set(u.toolCallId, c);
          if (!web || !/^(fetch|search)$/.test(c.kind)) return;
          const raw = c.rawInput ?? {}, url = raw.url ?? raw.Url; if (!was) on({ t: 'act', id: u.toolCallId, ...(url ? { tool: 'visit', input: { url: String(url) } } : { tool: 'search', input: { query: String(raw.query ?? c.title ?? '') } }) });
          if (/^(completed|failed)$/.test(u.status)) on({ t: 'acted', id: u.toolCallId, ok: u.status === 'completed' });
        } else if (u.sessionUpdate === 'usage_update') use = u; else if (u.sessionUpdate === 'config_option_update') have = { ...have, configOptions: u.configOptions ?? have?.configOptions };
      },
    };
    doors.set(pass, { list: list1, use: async (name, args) => {
      const id = randomUUID(); talking = false; on({ t: 'act', id, tool: name, input: args });
      const out = await reach(list1, { guard, ask, signal: stop?.signal ?? AbortSignal.abort() }, name, args);
      on({ t: 'acted', id, ok: out.ok }); if (out.halt) halt(); else on({ t: 'doing', doing: 'thinking' });
      return { content: [...(out.images ?? []).map(i => ({ type: 'image', data: i.data, mimeType: i.type })), { type: 'text', text: out.text || '-' }], ...(!out.ok && { isError: true }) };
    } });
    const halt = () => { if (!busy) return; stop.abort(); if (line && sid) line.note('session/cancel', { sessionId: sid }); };
    // 프로그램이 새로 떴으면 하던 대화를 이어 붙인다.
    async function attach() {
      const l = await start(); if (line === l) return;
      const caps = now.can.sessionCapabilities ?? {}, room = { cwd: desk, mcpServers: list1.length ? [{ type: 'http', name: NAME, url: `http://127.0.0.1:${await door()}/mcp`, headers: [{ name: 'Authorization', value: `Bearer ${pass}` }] }] : [], ...(caps.systemPrompt && { systemPrompt: { mode: 'append', content: [{ type: 'text', text: prompt }] } }) };
      let s;
      if (sid) { if (!caps.resume && !now.can.loadSession) throw new Error(tr`이어 온 대화가 없다`); s = await l.call(caps.resume ? 'session/resume' : 'session/load', { sessionId: sid, ...room }, 60_000); }
      else { s = await make(l, room); sid = s.sessionId; on({ t: 'session', id: sid }); }
      l.seats.set(sid, seat); have = await tune(l, sid, s, { model, effort }); line = l; lead &&= !caps.systemPrompt;
    }
    const blocks = l => l.flatMap(({ text, images = [] }) => [...images.map(i => (i.type.startsWith('image/') ? { type: 'image', data: i.data, mimeType: i.type } : { type: 'resource', resource: { uri: `file:///${encodeURIComponent(i.title ?? 'file.pdf')}`, mimeType: i.type, blob: i.data } })), { type: 'text', text }]);
    async function turn(l) {
      const r = await line.call('session/prompt', { sessionId: sid, prompt: [...(lead || note ? [{ type: 'text', text: [lead && `<instructions>\n${prompt}\n</instructions>`, note].filter(Boolean).join('\n\n') }] : []), ...blocks(l)] });
      lead = false; note = ''; return r;
    }
    seat.lost = () => { line = null; };
    async function run(job) {
      busy = true; stop = new AbortController(); using++; clearTimeout(rest); let error = '';
      try {
        await attach();
        if (job === 'compact') { quiet = ''; await turn([{ text: SUM }]); const sum = quiet.trim(); quiet = null; if (sum) { close(line, sid); sid = line = null; use = null; lead = true; note = tr`[앞에서 나눈 대화를 정리한 것]\n${sum}`; await attach(); } }
        while (inbox.length && !stop.signal.aborted) { cut = false; await turn(inbox.splice(0)); talking = false; if (inbox.length) on({ t: 'doing', doing: 'thinking' }); }
      } catch (e) { if (!stop.signal.aborted) error = `${e.message}`; line = line?.dead ? null : line; }
      quiet = null; talking = false; busy = false; using--; free();
      on({ t: 'done', stopped: stop.signal.aborted, error });
      if (ended) bye(); else if (inbox.length && !error) run();
    }
    const bye = () => { doors.delete(pass); if (line && sid) close(line, sid); };
    const push = (text, images) => inbox.push({ text, images });
    return {
      say(text, images) { push(text, images); if (!busy) run(); },
      steer(text, images) { push(text, images); if (!busy) run(); else if (talking && !cut && line) { cut = true; line.note('session/cancel', { sessionId: sid }); } },
      stop: halt,
      async set(m) { if (m.model) model = m.model; if (m.effort) effort = m.effort; if (line && !line.dead && sid) have = await tune(line, sid, have, { model, effort }).catch(() => have); },
      compact() { if (!busy && sid) run('compact'); },
      async info() { return { memory: use?.size ? Math.min(100, Math.round(use.used / use.size * 100)) : null }; },
      close() { ended = true; if (busy) halt(); else bye(); },
    };
  }
  return { title: def.title, maker: def.maker, web: true, plan: () => ({ by: def.maker, program: def.program, usage: def.page, got: !!link()?.exe }), gate, look, join, disconnect, why, write, open, pick, state: () => ({ models: now.models, why: gate() === 'off' ? tr`${def.title} 연결이 필요합니다.` : now.models.length ? '' : now.down || tr`연결 중입니다.` }) };
}

// 같은 AI를 API 키로도, 요금제로도 쓴다. 나중에 고른 쪽 하나만 쓴다.
export function either(api, plan) {
  const on = () => (plan.gate() !== 'off' ? plan : api);
  return {
    ...api, title: api.title, plan: plan.plan, gate: () => on().gate(), look: () => on().look(), left: async () => on().left?.() ?? null, state: () => on().state(), why: e => on().why(e), pick: big => on().pick(big), write: o => on().write(o), open: o => on().open(o),
    async join(o) { const no = await plan.join(o); if (no === '' && api.gate() !== 'off') api.disconnect(); return no; },
    async connect(...o) { const no = await api.connect(...o); if (!no) plan.disconnect(); return no; },
    disconnect() { on().disconnect(); },
  };
}
