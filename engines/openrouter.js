// OpenRouter에 로그인해 연결하기. 공개된 방식(OAuth PKCE)으로 허락받으면 이 앱에서 쓸 키를 만들어 준다.
import { tr } from '../public/lang.js';
import { createHash, randomBytes } from 'node:crypto';

export const at = { page: 'https://openrouter.ai/auth', keys: 'https://openrouter.ai/api/v1/auth/keys' };
export const usage = 'https://openrouter.ai/activity';
const rand = () => randomBytes(32).toString('base64url');
let trial;

// 브라우저에서 열 주소를 준다. done은 { key }나 { why }를 받고, 그만두면 null이다.
export function begin(port, done) {
  trial?.done(null);
  const t = trial = { verifier: rand(), state: rand(), at: Date.now(), done };
  return `${at.page}?${new URLSearchParams({ callback_url: `http://localhost:${port}/auth/openrouter`, code_challenge: createHash('sha256').update(t.verifier).digest('base64url'), code_challenge_method: 'S256', key_label: 'Taveuni', state: t.state })}`;
}
export function cancel() { trial?.done(null); trial = null; }
export async function finish(q) {
  const t = trial, again = tr`로그인을 다시 시작하세요.`;
  if (!t || Date.now() - t.at > 10 * 60_000 || (q.get('code') && q.get('state') !== t.state)) return again;
  trial = null;
  const end = why => { t.done({ why }); return why; };
  if (!q.get('code')) return end(tr`로그인을 취소했습니다.`);
  try {
    const r = await fetch(at.keys, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: q.get('code'), code_verifier: t.verifier, code_challenge_method: 'S256' }) }), { key } = r.ok ? await r.json() : {};
    if (!key) throw new Error(`HTTP ${r.status}`);
    t.done({ key }); return '';
  } catch { return end(tr`로그인하지 못했습니다. 다시 시도하세요.`); }
}
