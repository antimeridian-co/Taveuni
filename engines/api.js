// API로 쓰는 AI를 직원 자리에 앉힌다. 회사마다 다른 것은 index.js의 목록과 wire.js에만 있다.
// 대화는 이 컴퓨터의 data/talks에 남기고, 물을 때마다 처음부터 보낸다. 그래서 어느 서비스든 같은 방식으로 일한다.
import { tr } from '../public/lang.js';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { data, setup, save } from '../core/setup.js';
import * as wire from './wire.js';
import { reach, shape } from './hand.js';

const TALKS = path.join(data, 'talks'), OLD = 90 * 864e5;
try { for (const f of fs.readdirSync(TALKS)) { const p = path.join(TALKS, f); if (Date.now() - fs.statSync(p).mtimeMs > OLD) fs.rmSync(p); } } catch {}
const talk = id => path.join(TALKS, `${id}.json`);

// 키는 암호화된 주소로만 보낸다. 이 컴퓨터와 집 안의 주소는 그냥 연결한다.
const near = h => /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/.test(h) || /\.(local|lan|home|internal)$/.test(h);
export function address(s) {
  try { const u = new URL(/^https?:\/\//i.test(s) ? s : `http${near(s) ? '' : 's'}://${s}`); return u.protocol === 'https:' || (u.protocol === 'http:' && near(u.hostname)) ? (u.origin + u.pathname).replace(/\/+$/, '').replace(/\/chat\/completions$/, '') : null; } catch { return null; }
}

const SUM = tr`지금까지의 대화를 이어서 일할 수 있게 정리한다. 부탁받은 일, 정한 것, 고친 파일과 내용, 남은 일을 빠짐없이 적고 인사나 설명은 쓰지 않는다.`;

export function make(def) {
  const { id, kind, local } = def, spare = new Set(), now = { models: [], at: 0, down: '' };
  const link = () => setup.links?.[id], title = () => link()?.name || def.title;
  const base = () => link()?.url || def.base, call = wire[kind], plan = () => !!(def.plan && link()?.plan), key1 = async () => (plan() ? def.plan.key() : link()?.key);
  const gate = () => (!link() ? 'off' : local ? 'local' : plan() ? 'plan' : 'key');
  const get = async (to, key, ms = 15_000) => {
    const r = await fetch(to, { redirect: 'error', signal: AbortSignal.timeout(ms), headers: key ? { authorization: `Bearer ${key}` } : {} });
    if (!r.ok) throw new wire.Refused(r.status, (await r.text()).slice(0, 200));
    return r.json();
  };

  // 모델 이름은 서비스가 알려 준 것만 쓴다. 대화할 수 없는 모델은 뺀다.
  async function list(at, key) {
    if (kind === 'ollama') {
      const l = (await get(`${at}/api/tags`, '', 4000)).models ?? [];
      return Promise.all(l.map(async m => {
        const s = await fetch(`${at}/api/show`, { method: 'POST', signal: AbortSignal.timeout(8000), body: JSON.stringify({ model: m.name }) }).then(r => r.json()).catch(() => ({})), can = s.capabilities ?? [];
        const most = Object.entries(s.model_info ?? {}).find(([k]) => k.endsWith('.context_length'))?.[1];
        return can.includes('embedding') ? null : { value: m.name, name: m.name.replace(/:latest$/, ''), efforts: [], hands: can.includes('tools'), eyes: can.includes('vision'), thinks: can.includes('thinking'), room: Math.min(most || 16384, 16384) };
      })).then(l => l.filter(Boolean));
    }
    const l = await get(`${at}/models`, key, local ? 4000 : 15_000), kin = new Set(), old = id => { const k = id.toLowerCase().replace(/[\d.]+/g, '').replace(/[\s_-]+/g, '-'); return !local && (kin.has(k) || !kin.add(k)); }; // 이름에서 숫자를 뺀 것이 같으면 한 계열이고, 앞에 있는 것이 새 모델이다
    if (l.models?.[0]?.slug) return l.models.filter(m => m.visibility === 'list').map((m, n) => ({ value: m.slug, name: m.display_name ?? m.slug, older: n > 7 || old(m.display_name ?? m.slug), efforts: def.efforts?.({ id: m.slug }) ?? [], hands: true, eyes: true, room: m.context_window ?? 0 })); // 요금제로 쓸 때의 목록
    const all = (Array.isArray(l) ? l : l.data ?? []).filter(m => m?.id);
    const ids = new Set(all.map(m => m.id));
    return all.filter(m => !/embed|whisper|tts|speech|audio|transcri|realtime|moderation|image|imagen|veo|sora|dall|guard|rerank|ocr|babbage|davinci|instruct-\d|live/i.test(m.id) && (def.only?.(m) ?? true))
      .filter(m => !/-\d{4}-\d{2}-\d{2}$/.test(m.id) || !ids.has(m.id.slice(0, -11)))
      .sort((a, b) => (b.created ?? 0) - (a.created ?? 0) || b.id.localeCompare(a.id, 'en', { numeric: true }))
      .map((m, n) => ({ value: m.id, name: m.name ?? m.id.replace(/^models\//, ''), older: n > 7 || old(m.id), efforts: def.efforts?.(m) ?? [], hands: true, eyes: true, room: m.context_length ?? m.max_context_length ?? 0 }));
  }

  // off: 연결 전. key: 키로. local: 이 컴퓨터에서 돌아가는 것.
  async function look() {
    if (!link() || Date.now() - now.at < (local ? 50_000 : now.models.length ? 6 * 36e5 : 60_000)) return false;
    const was = JSON.stringify([now.models, now.down]);
    now.at = Date.now();
    try { now.models = await list(base(), await key1()); now.down = ''; } catch (e) { now.down = why(e) ?? tr`연결하지 못했습니다.`; if (local || /chatgpt_signin/.test(e.message)) now.models = []; }
    return was !== JSON.stringify([now.models, now.down]);
  }

  async function connect({ key, url, name }) {
    key = String(key ?? '').trim(); url = String(url ?? '').trim();
    if (def.key !== false && !/^[\x21-\x7e]{8,400}$/.test(key)) return tr`키를 다시 확인하세요.`;
    if (key && !/^[\x21-\x7e]+$/.test(key)) return tr`키를 다시 확인하세요.`;
    const at = url ? address(url) : def.base;
    if (!at) return url ? tr`이 주소로는 연결할 수 없습니다. https 주소이거나 이 컴퓨터, 집 안의 주소여야 합니다.` : tr`주소를 입력하세요.`;
    let l, to = at;
    try { try { l = await list(at, key); } catch (e) { if (!url || kind !== 'chat' || !/HTTP 404/.test(e.message) || /\/v1$/.test(at)) throw e; l = await list(to = `${at}/v1`, key); } } catch (e) { return why(e, url ? new URL(at).host : def.title) ?? tr`연결하지 못했습니다. (${String(e.message).slice(0, 120)})`; }
    if (!l.length) return local ? tr`${def.title}에 내려받은 모델이 없습니다.` : tr`쓸 수 있는 모델이 없습니다.`;
    if (plan()) def.plan.leave();
    save({ links: { ...setup.links, [id]: { ...(key && { key }), ...((url || to !== def.base) && { url: to }), ...(def.custom && { name: String(name ?? '').replace(/[<>&"'`\\]/g, '').trim().slice(0, 30) || new URL(at).host }) } } });
    Object.assign(now, { models: l, at: Date.now(), down: '' });
    return '';
  }
  // 내 계정으로 쓴다. 브라우저에서 로그인이 끝날 때까지 기다린다. 그만두면 null이다.
  async function join({ port, open }) {
    if (def.sign) { const got = await new Promise(done => open(def.sign.begin(port, done))); return got && (got.why ?? connect({ key: got.key })); } // 로그인하면 키를 만들어 주는 곳
    const said = await new Promise(done => open(def.plan.begin(port, done)));
    if (said !== '') return said;
    let l; try { l = await list(def.base, await def.plan.key()); } catch (e) { return def.plan.why(String(e.message)) ?? tr`연결하지 못했습니다.`; }
    if (!l.length) return tr`쓸 수 있는 모델이 없습니다.`;
    save({ links: { ...setup.links, [id]: { plan: true } } });
    Object.assign(now, { models: l, at: Date.now(), down: '' });
    return '';
  }
  function disconnect() { if (plan()) def.plan.leave(); const { [id]: _, ...rest } = setup.links ?? {}; save({ links: rest }); Object.assign(now, { models: [], at: 0, down: '' }); }
  // 이 컴퓨터에서 돌아가고 있는지
  const here = () => (local ? get(kind === 'ollama' ? `${def.base}/api/tags` : `${def.base}/models`, '', 700).then(() => true, () => false) : Promise.resolve(false));

  // 남은 돈과 쓴 돈. 알려 주는 곳에서만 묻는다.
  const left = async () => (gate() === 'plan' ? def.plan?.left?.() ?? null : def.left && gate() === 'key' ? def.left.read(await get(`${base()}${def.left.at}`, link().key, 8000)) : null);

  function why(e, name = title()) {
    const s = String(e?.cause?.code ?? '') + ' ' + String(e?.message ?? e);
    if (plan()) { const no = def.plan.why(s); if (no) return no; }
    if (/HTTP 402|insufficient|credit|balance|exceeded your current quota|billing/i.test(s)) return tr`API 잔액이 부족합니다.`;
    if (/HTTP 401|HTTP 403|api.?key|unauthori[sz]ed/i.test(s)) return tr`API 키가 맞지 않습니다. 설정에서 다시 연결하세요.`;
    if (/ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|fetch failed|TimeoutError|aborted due to timeout/i.test(s)) return local || def.custom ? tr`${name}에 연결되지 않습니다. 켜져 있는지 확인하세요.` : tr`인터넷 연결을 확인하세요.`;
    if (/context|too long|too large|maximum.{0,20}token/i.test(s)) return tr`대화가 너무 길어 이 모델로는 답할 수 없습니다. 대화를 요약하거나 다른 모델을 선택하세요.`;
    if (/does not support tools|tool use/i.test(s)) return tr`이 모델은 파일을 다루지 못합니다. 다른 모델을 선택하세요.`;
    if (/HTTP 404|model.{0,40}(not found|not exist)/i.test(s)) return tr`이 모델은 지금 쓸 수 없습니다. 다른 모델을 선택하세요.`;
    return null;
  }
  const model1 = m => now.models.find(x => x.value === m);
  // 맡은 일의 무게에 맞는 모델. 이름에 작은 모델이라고 적힌 것이 없으면 첫 모델을 쓴다.
  const pick = big => { const l = now.models, small = l.find(m => /(?<!ge)mini|flash|small|lite|haiku|fast|nano/i.test(m.value)), large = l.find(m => !/(?<!ge)mini|flash|small|lite|haiku|fast|nano/i.test(m.value)); const m = (big ? large : small) ?? l[0]; return { model: m?.value ?? '', effort: m?.efforts.includes('medium') ? 'medium' : m?.efforts[0] ?? 'medium' }; };

  async function* write({ model, system, text, stop }) {
    const m = model1(model);
    try { for await (const e of call({ base: base(), key: await key1(), plan: plan(), model, system, history: [{ role: 'user', text }], tools: [], still: m?.thinks, room: m?.room || 8192, effort: m?.efforts.includes('low') ? 'low' : '', signal: stop.signal, spare })) if (e.text) yield e.text; }
    catch (e) { throw e.status === 429 && !why(e) ? Object.assign(new Error('rate_limit'), { resets: Date.now() / 1000 + (e.after || 60) }) : e; }
  }

  // ---- 직원 자리
  function open({ prompt, tools, session, model, effort, guard, ask, on }) {
    const sid = session ?? randomUUID(), inbox = [];
    let history = [], used = 0, busy = false, stop, step, talking = false, fresh = !session, ended = false;
    if (session) { try { ({ history, used } = JSON.parse(fs.readFileSync(talk(sid), 'utf8'))); } catch { throw new Error(tr`이어 온 대화가 없다`); } }
    const hands = tools.filter(t => !t.web), shapes = hands.map(shape), web = !!def.web && tools.some(t => t.web);
    const system = `${prompt}${tools.some(t => t.web) && !web ? tr`\n- 이 자리에서는 인터넷을 쓸 수 없다. 찾아야 하는 일이면 그렇게 말한다.` : ''}`;
    const keep = () => { try { fs.mkdirSync(TALKS, { recursive: true }); fs.writeFileSync(`${talk(sid)}.tmp`, JSON.stringify({ history, used }), { mode: 0o600 }); fs.renameSync(`${talk(sid)}.tmp`, talk(sid)); } catch (e) { console.error(e); } };

    // 부른 도구마다 답이 있어야 다음 말을 받는다. 중지되어 답이 없는 것은 그렇게 적는다.
    function mend() { for (let n = 0; n < history.length; n++) { const h = history[n]; if (h.role !== 'ai' || !h.calls.length) continue; let at = n + 1; while (history[at]?.role === 'tool') at++; const got = new Set(history.slice(n + 1, at).map(x => x.id)); history.splice(at, 0, ...h.calls.filter(c => !got.has(c.id)).map(c => ({ role: 'tool', id: c.id, name: c.name, text: tr`중지되어 하지 않았다.` }))); } }
    // 그림은 최근 것만 다시 보낸다. 읽지 못하는 것은 그렇게 알린다.
    function light() {
      const m = model1(model);
      let n = 0;
      return history.toReversed().map(h => {
        if (!h.images?.length) return h;
        const see = h.images.filter(i => (i.type === 'application/pdf' ? kind === 'responses' : m?.eyes !== false)), lost = h.images.length - see.length;
        return n++ < 4 ? { ...h, images: see, text: h.text + (lost ? tr`\n[함께 보낸 그림이나 PDF ${lost}개는 이 AI가 읽지 못한다. 읽지 못했다고 말한다.]` : '') } : { ...h, images: [], text: tr`${h.text}\n[앞서 본 그림]` };
      }).reverse();
    }
    async function once(list, more = {}) {
      const m = model1(model);
      step = new AbortController();
      let end, tries = 0;
      for (;;) try {
        for await (const e of call({ base: base(), key: await key1(), plan: plan(), model, system, history: list, tools: m?.hands === false ? [] : shapes, web, effort: m?.efforts.includes(effort) ? effort : '', room: m?.room || 16384, signal: AbortSignal.any([stop.signal, step.signal]), spare, ...more })) {
          if (e.text) { if (!more.quiet) on({ t: 'text', start: !talking, text: e.text }); if (!talking && !more.quiet) on({ t: 'doing', doing: 'talking' }); talking = true; tries = 9; }
          else if (e.think || e.call) { talking = false; if (!more.quiet) on({ t: 'doing', doing: 'thinking', ...(e.call && { tool: e.call }) }); }
          else if (e.web) { talking = false; on({ t: 'act', id: e.web.id, tool: e.web.tool, input: e.web.input }); on({ t: 'acted', id: e.web.id, ok: true }); }
          else if (e.end) end = e.end;
        }
        break;
      } catch (e) {
        if (plan() && e.status === 401 && !tries) { tries = 1; def.plan.stale(); continue; }
        if (stop.signal.aborted || step.signal.aborted || tries++ > 1 || !(e.status >= 500 || /ECONNRESET|terminated|socket/i.test(`${e.message} ${e.cause?.code}`))) throw e;
        await new Promise(r => setTimeout(r, 1500 * tries));
      } finally { talking = false; }
      if (!end) throw new Error(tr`답변이 중간에 끊겼습니다.`);
      if (end.used) { used = end.used; on({ t: 'used', tokens: end.used }); }
      return end;
    }
    async function shrink() {
      if (history.length < 3) return;
      const { text } = await once([...light(), { role: 'user', text: SUM }], { tools: [], web: false, quiet: true });
      if (text.trim()) { history = [{ role: 'user', text: tr`[앞에서 나눈 대화를 정리한 것]\n${text.trim()}` }]; used = 0; }
    }
    async function use(c) {
      on({ t: 'act', id: c.id, tool: c.name, input: c.args ?? {} });
      const out = await reach(hands, { guard, ask, signal: stop.signal }, c.name, c.args);
      if (out.halt) stop.abort();
      on({ t: 'acted', id: c.id, ok: out.ok });
      history.push({ role: 'tool', id: c.id, name: c.name, text: out.text ?? '', ...(out.images?.length && { images: out.images }) });
    }
    async function run(job) {
      busy = true; stop = new AbortController();
      if (fresh) { fresh = false; on({ t: 'session', id: sid }); }
      let error = '';
      try {
        const room = model1(model)?.room || 0;
        if (job === 'compact' || (room && used > room * .75)) await shrink();
        for (let n = 0; job !== 'compact' && n < 80; n++) {
          history.push(...inbox.splice(0));
          let r;
          try { r = await once(light()); } catch (e) { if (step.signal.aborted && !stop.signal.aborted) continue; throw e; } // 말하던 중에 새 말이 왔다
          history.push({ role: 'ai', text: r.text, calls: r.calls, ...(r.raw && { raw: r.raw }) });
          for (const c of r.calls) { if (stop.signal.aborted) break; await use(c); }
          if (stop.signal.aborted) break;
          keep();
          if (!r.calls.length && !inbox.length) break;
          on({ t: 'doing', doing: 'thinking' });
        }
      } catch (e) {
        if (!stop.signal.aborted) { error = e.status === 429 && !why(e) ? 'rate_limit' : why(e) ? `${e.cause?.code ?? ''} ${e.message}` : String(e.message); if (e.after) on({ t: 'limit', resetsAt: Date.now() / 1000 + e.after }); }
      }
      mend(); keep(); busy = false;
      on({ t: 'done', stopped: stop.signal.aborted, error });
      if (inbox.length && !ended) run();
    }
    const push = (text, images) => inbox.push({ role: 'user', text, ...(images?.length && { images }) });
    return {
      say(text, images) { push(text, images); if (!busy) run(); },
      steer(text, images) { push(text, images); if (!busy) run(); else if (talking) step?.abort(); },
      stop() { if (busy) stop.abort(); },
      async set(m) { if (m.model) model = m.model; if (m.effort) effort = m.effort; },
      compact() { if (!busy) run('compact'); },
      async info() { const room = model1(model)?.room; return { memory: room && used ? Math.min(100, Math.round(used / room * 100)) : null }; },
      close() { ended = true; if (busy) stop.abort(); },
    };
  }
  return { left, get title() { return title(); }, get url() { return local || def.custom ? link()?.url ?? def.base ?? '' : ''; }, maker: def.maker, keys: def.keys, local: !!local, custom: !!def.custom, web: !!def.web, needs: def.key !== false, plan: () => (def.plan || def.sign) && { by: def.title, usage: (def.plan ?? def.sign).usage }, gate, look, connect, join, disconnect, here, why: e => why(e), write, open, pick, state: () => ({ models: now.models, why: gate() === 'off' ? tr`${title()} 연결이 필요합니다.` : now.models.length ? '' : now.down || tr`연결 중입니다.` }) };
}
