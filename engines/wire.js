// AI 서비스마다 다른 말하기 방식 세 가지를 하나로 맞춘다. 대화는 아래 모양으로만 다룬다.
// { role: 'user', text, images }, { role: 'ai', text, calls: [{ id, name, args }], raw }, { role: 'tool', id, name, text, images }
// 내놓는 조각: { text }, { think }, { call: 도구 이름 }, { web: { id, tool, input } }, { end: { text, calls, raw, used } }
const url = i => `data:${i.type};base64,${i.data}`, isPdf = i => i.type === 'application/pdf';
const parse = s => { if (s && typeof s === 'object') return s; try { return JSON.parse(s || '{}'); } catch { return null; } };

async function* lines(res) {
  const read = new TextDecoder();
  let rest = '';
  for await (const b of res.body) { rest += read.decode(b, { stream: true }); const l = rest.split(/\r?\n/); rest = l.pop(); yield* l; }
  if (rest) yield rest;
}
async function* events(res) { for await (const l of lines(res)) if (l.startsWith('data:')) { const d = l.slice(5).trim(); if (d && d !== '[DONE]') yield JSON.parse(d); } }

// 요청을 보낸다. 서비스가 모르는 선택 항목(extra)을 거절하면 그것을 빼고 한 번 더 보낸다.
export class Refused extends Error { constructor(status, text, after) { super(`HTTP ${status}: ${text}`); Object.assign(this, { status, after }); } }
async function post(to, { key, signal, body, extra = {}, spare }) {
  const go = b => fetch(to, { method: 'POST', redirect: 'error', signal, headers: { 'content-type': 'application/json', ...(key && { authorization: `Bearer ${key}` }) }, body: JSON.stringify(b) });
  const bare = spare.has(body.model), more = !bare && Object.keys(extra).length > 0;
  let res = await go(more ? { ...body, ...extra } : body);
  if (more && (res.status === 400 || res.status === 422)) { const again = await go(body); if (again.ok) { spare.add(body.model); await res.body?.cancel(); res = again; } else await again.body?.cancel(); }
  if (res.ok) return res;
  const text = await res.text().catch(() => ''), said = parse(text);
  throw new Refused(res.status, [said?.error?.code, String(said?.error?.message ?? said?.message ?? said?.detail ?? said?.error ?? text)].filter(Boolean).join(' ').slice(0, 400), Number(res.headers.get('retry-after')) || 0);
}

// ---- OpenAI Responses 방식
export async function* responses({ base, key, model, system, history, tools, effort, web, plan, signal, spare }) {
  const show = i => (isPdf(i) ? { type: 'input_file', filename: i.title ?? 'file.pdf', file_data: url(i) } : { type: 'input_image', image_url: url(i) });
  const input = history.flatMap(h => (h.role === 'user' ? [{ role: 'user', content: [...(h.images ?? []).map(show), { type: 'input_text', text: h.text }] }]
    : h.role === 'ai' ? h.raw?.filter(i => i.type !== 'reasoning' || i.encrypted_content) ?? (h.text ? [{ role: 'assistant', content: h.text }] : [])
      : [{ type: 'function_call_output', call_id: h.id, output: h.text || '-' }, ...(h.images?.length ? [{ role: 'user', content: h.images.map(show) }] : [])]));
  // 도구의 답이 잇따를 때는 그림을 뒤로 모은다.
  for (let n = 0; n < input.length - 1; n++) if (input[n].role === 'user' && input[n - 1]?.type === 'function_call_output' && input[n + 1].type === 'function_call_output') input.splice(n + 1, 0, ...input.splice(n, 1));
  const res = await post(`${base}/responses`, { key, signal, spare, body: { model, instructions: system, input, store: false, stream: true, ...((tools.length || web) && { tools: [...(plan && tools.length ? [{ type: 'namespace', name: 'room', description: 'Tools of this room', tools: tools.map(t => ({ type: 'function', ...t, strict: false })) }] : tools.map(t => ({ type: 'function', ...t, strict: false }))), ...(web ? [{ type: 'web_search' }] : [])] }) }, extra: { include: ['reasoning.encrypted_content'], ...(effort && { reasoning: { effort } }) } });
  const raw = [], calls = [];
  let text = '', used = 0;
  for await (const e of events(res)) {
    if (e.type === 'response.output_text.delta') { text += e.delta; yield { text: e.delta }; }
    else if (e.type === 'response.output_item.added' && e.item?.type === 'function_call') yield { call: e.item.name };
    else if (e.type === 'response.output_item.added') yield { think: true };
    else if (e.type === 'response.output_item.done') {
      const i = e.item;
      raw.push(i);
      if (i.type === 'function_call') calls.push({ id: i.call_id, name: i.name, args: parse(i.arguments) });
      if (i.type === 'web_search_call' && i.action) yield { web: { id: i.id, ...(i.action.url ? { tool: 'visit', input: { url: i.action.url } } : { tool: 'search', input: { query: i.action.query ?? i.action.queries?.join(', ') ?? '' } }) } };
    } else if (e.type === 'response.completed' || e.type === 'response.incomplete') used = (e.response?.usage?.input_tokens ?? 0) + (e.response?.usage?.output_tokens ?? 0);
    else if (e.type === 'response.failed' || e.type === 'error') { const x = e.response?.error ?? e.error ?? e; throw new Error([x.code, x.message].filter(Boolean).join(' ') || 'error'); }
  }
  yield { end: { text, calls, raw, used } };
}

// ---- 여러 서비스가 함께 쓰는 Chat Completions 방식
export async function* chat({ base, key, model, system, history, tools, effort, signal, spare }) {
  const see = l => l.filter(i => !isPdf(i)).map(i => ({ type: 'image_url', image_url: { url: url(i) } }));
  const messages = [{ role: 'system', content: system }];
  let late = [];
  const flush = () => { if (late.length) messages.push({ role: 'user', content: late }); late = []; };
  for (const h of history) {
    if (h.role !== 'tool') flush();
    if (h.role === 'user') messages.push({ role: 'user', content: h.images?.some(i => !isPdf(i)) ? [...see(h.images), { type: 'text', text: h.text }] : h.text });
    else if (h.role === 'ai') messages.push({ role: 'assistant', content: h.text || (h.calls.length ? null : '-'), ...h.raw, ...(h.calls.length && { tool_calls: h.calls.map(c => ({ id: c.id, type: 'function', ...c.more, function: { name: c.name, arguments: JSON.stringify(c.args ?? {}) } })) }) });
    else { messages.push({ role: 'tool', tool_call_id: h.id, content: h.text || '-' }); late.push(...see(h.images ?? [])); }
  }
  flush();
  const res = await post(`${base}/chat/completions`, { key, signal, spare, body: { model, messages, stream: true, ...(tools.length && { tools: tools.map(t => ({ type: 'function', function: t })) }) }, extra: { stream_options: { include_usage: true }, ...(effort && { reasoning_effort: effort }) } });
  const calls = [];
  let text = '', think = '', used = 0;
  for await (const e of events(res)) {
    if (e.error) throw new Error(e.error.message ?? String(e.error));
    if (e.usage) used = e.usage.total_tokens ?? used;
    const d = e.choices?.[0]?.delta;
    if (!d) continue;
    const said = Array.isArray(d.content) ? d.content.filter(x => x.type === 'text').map(x => x.text).join('') : d.content;
    if (d.reasoning_content) { think += d.reasoning_content; yield { think: true }; } else if (d.reasoning) yield { think: true };
    if (said) { text += said; yield { text: said }; }
    for (const c of d.tool_calls ?? []) {
      let at = c.index !== undefined ? calls.find(x => x.index === c.index) : c.id ? calls.find(x => x.id === c.id) : c.function?.name ? null : calls.at(-1);
      if (!at) { const { id, index, type, function: f, ...more } = c; calls.push(at = { index, id: id || `call${Date.now().toString(36)}${calls.length}`, name: '', args: '', more }); if (f?.name) yield { call: f.name }; }
      if (c.function?.name && !at.name) at.name = c.function.name;
      const a = c.function?.arguments;
      if (a) at.args = typeof a === 'string' ? at.args + a : a;
    }
  }
  yield { end: { text, calls: calls.map(({ id, name, args, more }) => ({ id, name, args: parse(args), ...(more && Object.keys(more).length && { more }) })), raw: think ? { reasoning_content: think } : undefined, used } };
}

// ---- Ollama 방식. 대화가 앞에서부터 잘리지 않게 받을 수 있는 길이를 함께 보낸다.
export async function* ollama({ base, model, system, history, tools, room, still, signal, spare }) {
  const see = l => l.filter(i => !isPdf(i)).map(i => i.data);
  const messages = [{ role: 'system', content: system }];
  let late = [];
  const flush = () => { if (late.length) messages.push({ role: 'user', content: '-', images: late }); late = []; };
  for (const h of history) {
    if (h.role !== 'tool') flush();
    if (h.role === 'user') { const l = see(h.images ?? []); messages.push({ role: 'user', content: h.text, ...(l.length && { images: l }) }); }
    else if (h.role === 'ai') messages.push({ role: 'assistant', content: h.text, ...(h.calls.length && { tool_calls: h.calls.map(c => ({ function: { name: c.name, arguments: c.args ?? {} } })) }) });
    else { messages.push({ role: 'tool', tool_name: h.name, content: h.text || '-' }); late.push(...see(h.images ?? [])); }
  }
  flush();
  const res = await post(`${base}/api/chat`, { signal, spare, body: { model, messages, stream: true, options: { num_ctx: room }, ...(still && { think: false }), ...(tools.length && { tools: tools.map(t => ({ type: 'function', function: t })) }) } });
  const calls = [];
  let text = '', used = 0;
  for await (const l of lines(res)) {
    if (!l.trim()) continue;
    const e = JSON.parse(l), m = e.message ?? {};
    if (e.error) throw new Error(e.error);
    if (m.content) { text += m.content; yield { text: m.content }; } else if (m.thinking) yield { think: true };
    for (const c of m.tool_calls ?? []) { calls.push({ id: `call${Date.now().toString(36)}${calls.length}`, name: c.function.name, args: parse(c.function.arguments) }); yield { call: c.function.name }; }
    if (e.done) used = (e.prompt_eval_count ?? 0) + (e.eval_count ?? 0);
  }
  yield { end: { text, calls, used } };
}
