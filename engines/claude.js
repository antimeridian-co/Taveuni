// Claude를 직원 자리에 앉힌다. Claude Code를 그대로 띄우고, 사용자가 넣은 API 키로 연결한다.
// Claude만의 이름과 규칙은 이 파일 안에만 둔다. API로 쓰는 다른 AI는 api.js가 맡는다.
import { tr } from '../public/lang.js';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { data, setup, save } from '../core/setup.js';
import { kit, exe as got, install } from './claude-kit.js';

export const title = 'Claude', maker = 'Anthropic', keys = 'https://platform.claude.com/settings/keys', web = true, needs = true, local = false, custom = false;
export const here = async () => false;
// 맡은 일의 무게에 맞는 모델. 목록을 아직 받지 못했으면 Claude Code가 늘 받는 이름을 쓴다.
export const pick = big => { const want = big ? 'opus' : 'sonnet', l = now.models; return { model: (l.find(m => m.value === want) ?? l.find(m => m.value.includes(want)))?.value ?? (l.length ? l[0].value : want), effort: 'medium' }; };
let query, createSdkMcpServer, tool; // look이 부품을 찾으면 채운다.
const HAND = 'mcp__room__'; // 방이 쥐여 준 도구에 Claude가 붙이는 앞말
const WEB = { search: 'WebSearch', visit: 'WebFetch' }; // 인터넷은 Claude Code에 들어 있는 것을 쓴다.

// off: 연결 전. key: 넣은 키로. own: 이 컴퓨터에 되어 있는 로그인으로.
export const gate = () => (setup.own ? 'own' : setup.key ? 'key' : 'off');
// 환경에 있는 키는 넘기지 않는다. 키로 연결했으면 Claude Code에 되어 있는 로그인과 섞이지 않게 설정 폴더를 따로 쓴다.
const cleanEnv = () => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC)/i.test(k))),
  CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
  ...(gate() === 'key' && { ANTHROPIC_API_KEY: setup.key, CLAUDE_CONFIG_DIR: path.join(data, 'engine', 'home') }),
});
const plain = (exe = now.exe ?? programs()[0]?.exe) => ({ env: cleanEnv(), ...(exe && { pathToClaudeCodeExecutable: exe }), tools: [], settingSources: [], strictMcpConfig: true, skills: [], stderr: () => {} });

// ---- 쓸 프로그램. 업데이트되면 새 판을 저절로 쓰고, 새 판이 움직이지 않으면 바로 앞의 판을 쓴다.
const now = { exe: null, models: [], key: null };
let looking, failed = new Map(); // 대답하지 않은 판: { at, n }. 1분부터 두 배씩 쉬고, 한 시간을 넘기지 않는다.
const resting = p => { const f = failed.get(p.key); return !!f && Date.now() - f.at < Math.min(60, 2 ** (f.n - 1)) * 60_000; };

export function programs(home = homedir()) {
  const shelf = path.join(home, '.local', 'share', 'claude', 'versions'), usual = path.join(home, '.local', 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude');
  let all = [];
  try { all = fs.readdirSync(shelf).filter(v => /^\d+(\.\d+)+$/.test(v)).sort((a, b) => b.localeCompare(a, 'en', { numeric: true })).map(v => path.join(shelf, v)); } catch {}
  return [...all, usual, got].flatMap(exe => { try { const s = fs.statSync(exe); return s.size ? [{ exe, key: `${exe}|${s.size}|${s.mtimeMs}` }] : []; } catch { return []; } });
}

// 프로그램을 띄워 쓸 수 있는 모델을 묻는다. 말을 걸지 않으므로 사용량이 들지 않는다.
async function probe(exe, what = async q => {
  const l = await q.supportedModels();
  if (!Array.isArray(l) || !l.length) throw new Error(tr`모델이 없다`);
  return names(l);
}) {
  let end;
  const q = query({ prompt: (async function* () { await new Promise(r => (end = r)); })(), options: { ...plain(exe), cwd: homedir(), persistSession: false } });
  try { return await Promise.race([what(q), new Promise((_, no) => setTimeout(no, 20_000, new Error(tr`대답이 없다`)).unref())]); } finally { end?.(); try { q.close?.(); } catch {} }
}

// 요금제에서 쓴 만큼. Claude가 알려 줄 때만 보인다. 이 기능이 없어지거나 모양이 바뀌어도 대화에는 영향이 없다.
let seen = null;
async function limits(q) {
  const l = (await q.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true }))?.rate_limits, one = r => (Number.isFinite(r?.utilization) ? { used: Math.round(r.utilization), resets: r.resets_at } : null);
  const five = one(l?.five_hour), week = one(l?.seven_day); if (!five && !week) throw new Error('no limits');
  return (seen = { at: Date.now(), five, week });
}
export async function left() {
  if (gate() !== 'own') return null;
  await looking; if (!now.exe || !query) throw new Error(OFF);
  const { five, week } = seen && Date.now() - seen.at < 60_000 ? seen : await probe(now.exe, limits);
  return { five, week };
}

// 모델 이름은 프로그램이 알려 준 것만 쓴다. 같은 모델의 다른 이름은 빼고, 계열마다 처음 나온 것 말고는 이전 모델로 표시한다.
function names(list) {
  const ids = new Set(), kinds = new Set();
  return list.filter(m => m?.value && m.value !== 'default').filter(m => { const id = m.resolvedModel ?? m.value; return !ids.has(id) && ids.add(id); }).map(m => {
    const [, kind, big, small] = String(m.resolvedModel ?? m.value).match(/^claude-([a-z]+)-(\d+)(?:-(\d{1,2})(?!\d))?/) ?? [];
    const name = kind ? `${kind[0].toUpperCase()}${kind.slice(1)} ${big}${small ? '.' + small : ''}` : String(m.displayName ?? m.value), family = kind ?? name;
    const older = kinds.has(family);
    kinds.add(family);
    return { value: m.value, name, older, efforts: Array.isArray(m.supportedEffortLevels) ? m.supportedEffortLevels : [] };
  });
}

// 프로그램이 그대로면 아무것도 하지 않는다. 바뀌었으면 새 것부터 차례로 시험한다. 바뀐 것이 있으면 true.
// 컴퓨터가 바빠 새 판이 늦게 대답했으면 앞의 판을 쓰다가, 새 판이 대답할 때 옮긴다.
export function look(list = programs()) {
  if (gate() === 'off') return Promise.resolve(false);
  const key = [gate(), setup.key, ...list.map(p => p.key)].join('\n');
  const same = key === now.key, ahead = same ? list.slice(0, Math.max(0, list.findIndex(p => p.exe === now.exe))) : list;
  if (same && ahead.every(resting)) return Promise.resolve(false);
  return looking ??= (async () => {
    const was = now.exe + JSON.stringify(now.models);
    if (!kit()) await install(() => {}, false);
    if (!query) ({ query, createSdkMcpServer, tool } = await import(pathToFileURL(kit()).href));
    for (const p of ahead) {
      if (resting(p)) continue;
      try { const models = await probe(p.exe); failed.delete(p.key); Object.assign(now, { exe: p.exe, models, key }); return was !== now.exe + JSON.stringify(models); } catch { failed.set(p.key, { at: Date.now(), n: (failed.get(p.key)?.n ?? 0) + 1 }); }
    }
    return false;
  })().finally(() => { looking = null; });
}
export const state = () => ({ models: now.models, exe: now.exe, why: gate() === 'off' ? OFF : now.models.length || looking ? '' : why('ENOENT') });
const OFF = tr`Claude 연결이 필요합니다.`;

// 키가 맞는지 묻고, 필요한 부품을 받은 뒤 연결한다. 안 된 까닭을 돌려주고, 되면 빈 글이다.
export async function connect({ key }, tell) {
  key = String(key ?? '').trim();
  if (!/^[\x21-\x7e]{20,400}$/.test(key)) return tr`키를 다시 확인하세요.`;
  tell({});
  let r;
  try { r = await fetch('https://api.anthropic.com/v1/models?limit=1', { headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, signal: AbortSignal.timeout(15_000) }); } catch { return tr`인터넷 연결을 확인하세요.`; }
  if (r.status === 401 || r.status === 403) return tr`키가 맞지 않습니다.`;
  if (!r.ok) return tr`Anthropic 서버에서 오류가 발생했습니다. (${r.status})`;
  try { await install(tell, !programs().length); } catch (e) { return /[가-힣]/.test(e.message) ? e.message : tr`내려받지 못했습니다. 잠시 뒤 다시 시도하세요.`; }
  save({ key });
  failed.clear();
  await look();
  return now.models.length ? '' : why('ENOENT');
}
export function disconnect() { save({ key: undefined }); Object.assign(now, { exe: null, models: [], key: null }); }

// 사람이 읽을 까닭. 모르는 오류는 null을 돌려주고 방이 그대로 보인다.
export function why(error) {
  if (/credit balance|billing/i.test(error)) return tr`API 잔액이 부족합니다.`;
  if (/auth|login|oauth|401|api.?key/i.test(error)) return gate() !== 'own' ? tr`API 키가 맞지 않습니다. 설정에서 다시 연결하세요.` : tr`Claude Code에 로그인하세요. 터미널에서 claude를 열면 됩니다.`;
  if (/ENOENT|CLI binary|native binary|executable/i.test(error)) return tr`Claude Code를 실행하지 못했습니다.`;
  if (/model/i.test(error) && /not.?found|not exist|invalid|access|404/i.test(error)) return tr`이 모델은 지금 쓸 수 없습니다. 다른 모델을 선택하세요.`;
  return null;
}

// ---- 도구도 기억도 없이 짧은 글 한 편만 쓴다. 쓰는 대로 조각을 내준다.
export async function* write({ cwd, model, system, text, stop }) {
  const q = query({ prompt: text, options: { ...plain(), cwd, model, effort: 'low', systemPrompt: system, maxTurns: 1, abortController: stop, persistSession: false, includePartialMessages: true } });
  let failure = '', resets;
  for await (const m of q) {
    if (m.type === 'stream_event' && m.event.type === 'content_block_delta' && m.event.delta.type === 'text_delta') yield m.event.delta.text;
    else if (m.type === 'assistant' && m.error) failure = m.error;
    else if (m.type === 'rate_limit_event') {
      const i = m.rate_limit_info ?? {};
      if (i.isUsingOverage) { stop.abort(); throw Object.assign(new Error('overage'), { resets: i.resetsAt }); }
      if (i.status === 'rejected') { failure = 'rate_limit'; resets = i.resetsAt; }
    } else if (m.type === 'result' && (failure || m.is_error)) throw Object.assign(new Error(failure || m.errors?.join(' ') || m.result || 'error'), { resets });
  }
}

// ---- 직원 자리. tools는 방이 쥐여 주는 도구이고, guard는 도구마다 거치는 문, ask는 사용자에게 묻는 창구다.
export function open({ prompt, tools, cwd, session, model, effort, guard, ask, on }) {
  const queue = [];
  const waiting = new Set();   // 보냈지만 아직 답이 끝나지 않은 말
  let wake, ended = false, stopping = false, talking = false, sessionId = session;
  const web = tools.filter(t => t.web && WEB[t.name]), found = new Set(); // found: 답을 기다리는 인터넷 도구
  const bare = name => (name.startsWith(HAND) ? name.slice(HAND.length) : web.find(t => WEB[t.name] === name)?.name ?? null);
  const wrote = c => (typeof c === 'string' ? c : (c ?? []).map(x => x.text ?? '').join('\n'));
  const give = ({ text, images = [] }) => ({ content: [...images.map(i => ({ type: 'image', data: i.data, mimeType: i.type })), { type: 'text', text }] });

  async function* feed() {
    for (;;) {
      while (queue.length) yield queue.shift();
      if (ended) return;
      await new Promise(r => (wake = r));
    }
  }

  const q = query({
    prompt: feed(),
    options: {
      ...plain(), tools: web.map(t => WEB[t.name]), cwd, model, effort, systemPrompt: prompt, includePartialMessages: true, permissionMode: 'default',
      ...(session && { resume: session }),
      mcpServers: { room: createSdkMcpServer({ name: 'room', alwaysLoad: true, tools: tools.filter(t => !t.web).map(t => tool(t.name, t.about, t.input, async i => give(await t.run(i)), t.reads && { annotations: { readOnlyHint: true } })) }) },
      hooks: { PreToolUse: [{ hooks: [async i => { const { act, why } = guard(bare(i.tool_name), i.tool_input ?? {}); return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: act, ...(why && { permissionDecisionReason: why }) } }; }] }] },
      canUseTool: async (name, input, o) => {
        const a = bare(name) ? await ask(bare(name), input, o.signal) : { ok: false, why: tr`여기서는 쓰지 않는 도구다.` };
        return a.ok ? { behavior: 'allow', updatedInput: input } : { behavior: 'deny', message: a.why, ...(a.halt && { interrupt: true }) };
      },
    },
  });

  const push = (text, priority, images = []) => {
    const content = images.length ? [...images.map(i => ({ type: i.type === 'application/pdf' ? 'document' : 'image', source: { type: 'base64', media_type: i.type, data: i.data }, ...(i.title && { title: i.title }) })), { type: 'text', text }] : text;
    const uuid = randomUUID();
    waiting.add(uuid);
    queue.push({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null, uuid, ...(priority && { priority }) });
    wake?.();
  };

  (async () => {
    let failure = '';
    try {
      for await (const m of q) {
        if (m.session_id && m.session_id !== sessionId) on({ t: 'session', id: (sessionId = m.session_id) });
        if (m.type === 'stream_event') stream(m.event);
        else if (m.type === 'assistant') {
          if (m.error) failure = m.error;
          for (const c of m.message.content) if (c.type === 'tool_use' && bare(c.name)) { if (WEB[bare(c.name)]) found.add(c.id); on({ t: 'act', id: c.id, tool: bare(c.name), input: c.input ?? {} }); }
        } else if (m.type === 'user' && Array.isArray(m.message.content)) {
          for (const c of m.message.content) if (c.type === 'tool_result') on({ t: 'acted', id: c.tool_use_id, ok: !c.is_error, ...(found.delete(c.tool_use_id) && { text: wrote(c.content) }) });
          on({ t: 'doing', doing: 'thinking' });
        } else if (m.type === 'rate_limit_event') {
          const i = m.rate_limit_info ?? {};
          if (i.isUsingOverage) { stop(); on({ t: 'overage' }); }
          else if (i.status === 'rejected') { failure = 'rate_limit'; on({ t: 'limit', resetsAt: i.resetsAt }); }
        } else if (m.type === 'result') {
          talking = false; const u = m.usage; if (u) on({ t: 'used', tokens: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.output_tokens ?? 0) });
          const done = m.user_message_uuids ?? [...waiting].slice(0, 1);
          done.forEach(u => waiting.delete(u));
          if (stopping && waiting.size) { q.interrupt().catch(() => {}); continue; }
          if (waiting.size) continue;
          const stopped = stopping;
          stopping = false;
          on({ t: 'done', stopped, error: stopped ? '' : failure || (m.is_error ? m.errors?.join(' ') || m.result || 'error' : '') });
          failure = '';
        }
      }
      on({ t: 'closed' });
    } catch (e) {
      on({ t: 'closed', error: String(e?.message ?? e) });
    }
  })();

  function stream(e) {
    if (e.type === 'content_block_start') {
      const c = e.content_block, hand = c.type === 'tool_use' && bare(c.name);
      talking = c.type === 'text';
      on({ t: 'doing', doing: talking ? 'talking' : 'thinking', ...(hand && { tool: hand }) });
      if (talking) on({ t: 'text', start: true, text: c.text ?? '' });
    } else if (e.type === 'content_block_delta' && e.delta.type === 'text_delta') on({ t: 'text', text: e.delta.text });
    else if (e.type === 'content_block_stop') talking = false;
  }

  function stop() {
    if (!waiting.size) return;
    stopping = true;
    q.interrupt().catch(() => {});
  }

  const quiet = async f => { try { return await f(); } catch { return null; } };
  return {
    say: (text, images) => push(text, undefined, images),
    // 일하는 중에 얹는 말. 글을 쓰던 중이면 바로 끊고 듣고, 도구를 쓰던 중이면 그 단계가 끝나자마자 듣는다.
    steer: (text, images) => push(text, talking ? 'now' : 'next', images),
    stop,
    async set({ model, effort }) {
      if (model) await q.setModel(model);
      if (effort) await q.applyFlagSettings({ effortLevel: effort });
    },
    compact: () => push('/compact'),
    async info() {
      const [, room] = await Promise.all([gate() === 'own' && quiet(() => limits(q)), quiet(() => q.getContextUsage({ detail: 'summary' }))]);
      return { memory: Number.isFinite(room?.percentage) ? Math.round(room.percentage) : null };
    },
    close() { ended = true; wake?.(); setTimeout(() => { try { q.close?.(); } catch {} }, 1500).unref(); },
  };
}
