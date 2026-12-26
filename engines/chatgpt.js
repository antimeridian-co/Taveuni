// ChatGPT 요금제로 쓰기. OpenAI가 공개한 'ChatGPT로 로그인'으로 허락받고, 받은 표로 같은 API를 부른다.
// 표는 data/setup.json에만 두고, 화면이나 기록으로 내보내지 않는다.
import { tr } from '../public/lang.js';
import { createHash, createPublicKey, randomBytes, randomUUID, verify } from 'node:crypto';
import { setup, save } from '../core/setup.js';

export const at = { auth: 'https://auth.openai.com' };
const FOR = 'https://api.openai.com/v1', USE = 'chatgpt.tokens.use.direct';
const SCOPE = `openid profile email offline_access resource.invoke ${USE}`, WAIT = 15 * 60_000;
export const usage = 'https://chatgpt.com/settings/usage';
export { left } from './codex.js'; // ChatGPT는 남은 양을 알려 주지 않는다. 같은 요금제를 쓰는 Codex의 한도를 대신 보여 준다.

const mine = () => setup.chatgpt ?? {}, keep = more => save({ chatgpt: { ...mine(), ...more } });
const rand = n => randomBytes(n).toString('base64url');
let trial, renewing;
export const held = () => !!mine().refresh;

async function ask(what, body) {
  const r = await fetch(`${at.auth}/api/accounts/oauth/${what}`, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000), headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
  const said = await r.json().catch(() => ({})), code = typeof said.error === 'string' ? said.error : said.error?.code ?? '';
  if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}: ${code}`), { status: r.status, code });
  return said;
}

// 로그인한 사람의 표가 OpenAI가 준 것인지 확인한다.
async function person(jwt, client, nonce) {
  const [h, p, s] = String(jwt).split('.'), read = x => JSON.parse(Buffer.from(x, 'base64url').toString('utf8')), head = read(h), it = read(p);
  const { keys } = await (await fetch(`${at.auth}/.well-known/jwks.json`, { redirect: 'error', signal: AbortSignal.timeout(15_000) })).json(), jwk = keys.find(k => k.kid === head.kid);
  const ok = head.alg === 'RS256' && jwk && verify('RSA-SHA256', Buffer.from(`${h}.${p}`), createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(s, 'base64url'));
  if (!ok || it.iss !== at.auth || ![it.aud].flat().includes(client) || !(it.exp * 1000 > Date.now()) || it.nonce !== nonce) throw new Error('id_token');
  return it.sub;
}

// 브라우저에서 열 주소를 주고, 로그인이 끝나면 done을 부른다. 앞서 하다 만 로그인이 있으면 새로 등록한다.
export function begin(port, done) {
  const old = trial, k = mine(), host = k.host ?? `urn:uuid:${randomUUID()}`, client = old?.client ? undefined : k.client;
  if (!k.host) keep({ host });
  old?.done(null);
  const verifier = rand(48), t = trial = { client, verifier, state: rand(24), nonce: rand(24), back: `http://127.0.0.1:${port}/auth/callback`, at: Date.now(), done };
  return `${at.auth}/api/accounts/authorize?${new URLSearchParams({
    client_id: client ?? 'dynamic_agent_client', ...(!client && { agent_name_hint: 'Taveuni' }), ext_agent_host_id: host, ...(client && k.id && { id_token_hint: k.id }), response_type: 'code', redirect_uri: t.back,
    scope: SCOPE, resource: FOR, state: t.state, nonce: t.nonce, code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  })}`;
}
export function cancel() { trial?.done(null); trial = null; }

// 브라우저가 돌아왔을 때. 안 된 까닭을 돌려주고, 되면 빈 글이다.
export async function finish(q) {
  const t = trial;
  if (!t || q.get('state') !== t.state || Date.now() - t.at > WAIT) return tr`로그인을 다시 시작하세요.`;
  trial = null;
  const why = await take(t, q).catch(e => (e.code === 'invalid_client' ? (keep({ client: undefined }), tr`로그인을 다시 시작하세요.`) : tr`로그인하지 못했습니다. 다시 시도하세요.`));
  t.done(why);
  return why;
}
async function take(t, q) {
  if (q.get('error')) return q.get('error') === 'access_denied' ? tr`로그인을 취소했습니다.` : tr`로그인하지 못했습니다. 다시 시도하세요.`;
  const given = q.get('client_id'), client = t.client ?? given;
  if (!client || client === 'dynamic_agent_client' || !/^[\w-]{4,200}$/.test(client) || (given && given !== client) || !q.get('code')) return tr`로그인을 다시 시작하세요.`;
  keep({ client });
  const got = await ask('token', { grant_type: 'authorization_code', client_id: client, code: q.get('code'), code_verifier: t.verifier, redirect_uri: t.back, resource: FOR }), sub = await person(got.id_token, client, t.nonce);
  if (!String(got.scope ?? q.get('scope') ?? '').split(/[ +]/).includes(USE) || !got.refresh_token) return tr`ChatGPT에서 요금제 사용을 허용해야 연결됩니다.`;
  keep({ client, sub, id: got.id_token, access: got.access_token, refresh: got.refresh_token, until: Date.now() + (got.expires_in ?? 3600) * 1000 });
  return '';
}

// 부를 때마다 쓸 표. 곧 끝나면 새로 받는다. 새로 받을 때마다 다음에 쓸 것도 바뀌므로 한 번에 하나만 받는다.
const DEAD = /^(invalid_grant|invalid_refresh_token|token_expired|refresh_token_(expired|invalidated|reused))$/;
export async function key() {
  const k = mine();
  if (!k.refresh) throw new Error('chatgpt_signin');
  if (k.until - Date.now() > 120_000) return k.access;
  return renewing ??= (async () => {
    try {
      const got = await ask('token', { grant_type: 'refresh_token', client_id: k.client, refresh_token: k.refresh, resource: FOR });
      keep({ access: got.access_token, refresh: got.refresh_token ?? k.refresh, until: Date.now() + (got.expires_in ?? 3600) * 1000, ...(got.id_token && { id: got.id_token }) });
      return got.access_token;
    } catch (e) {
      if (DEAD.test(e.code)) { keep({ access: undefined, refresh: undefined, until: 0 }); throw new Error('chatgpt_signin'); }
      if (k.until > Date.now()) return k.access;
      throw e;
    }
  })().finally(() => { renewing = null; });
}
// 받아 주지 않은 표는 다음에 새로 받는다.
export const stale = () => keep({ until: 0 });
export async function leave() {
  const k = mine();
  keep({ sub: undefined, id: undefined, access: undefined, refresh: undefined, until: undefined });
  if (k.refresh) await ask('revoke', { token: k.refresh, token_type_hint: 'refresh_token', client_id: k.client }).catch(() => {});
}

export function why(s) {
  if (/chatgpt_signin|subscription_sharing_invalid_user|HTTP 401/.test(s)) return tr`ChatGPT에 다시 로그인하세요.`;
  if (/usage_limit_exceeded|HTTP 429/.test(s)) return tr`ChatGPT 사용 한도에 도달했습니다. 설정의 AI에서 사용량을 확인하세요.`;
  if (/user_not_eligible|HTTP 403/.test(s)) return tr`이 ChatGPT 계정으로는 쓸 수 없습니다.`;
  if (/HTTP 503/.test(s)) return tr`ChatGPT가 응답하지 않습니다. 잠시 뒤 다시 시도하세요.`;
  return null;
}
