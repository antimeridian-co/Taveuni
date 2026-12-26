// 연결한 AI의 음성. ear는 말소리를 글로, say는 글을 말소리로 바꾼다. 회사마다 다른 것은 이 파일에만 있다.
// 키로 연결한 AI만 쓴다. ChatGPT와 Claude의 요금제 로그인은 다른 앱에 음성을 열어 주지 않는다.
// 모델은 그 서비스가 알려 준 목록에서 고르고, 알려 주지 않으면 적어 둔 이름을 쓴다.
import { tr } from '../public/lang.js';
import { setup } from '../core/setup.js';
import { engines } from './index.js';
import { Refused } from './wire.js';

export const at = {
  openai: 'https://api.openai.com/v1', gemini: 'https://generativelanguage.googleapis.com/v1beta', grok: 'https://api.grok.com/v1', mistral: 'https://api.mistral.ai/v1',
  deepseek: 'https://api.deepseek.com/v1', groq: 'https://api.groq.com/openai/v1', openrouter: 'https://openrouter.ai/api/v1',
};
const WAV = 'audio/wav', GEMINI = ['Kore', 'Puck', 'Zephyr', 'Charon', 'Leda', 'Orus', 'Aoede', 'Sulafat'], PLACE = { ko: 'ko-KR', en: 'en-US', ja: 'ja-JP', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', pt: 'pt-BR' };

async function ask(id, to, { body, form, key, ms = 60_000, head }) {
  const r = await fetch(at[id] + to, { method: body || form ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(ms), headers: { ...(id === 'gemini' ? { 'x-goog-api-key': key, 'api-revision': '2026-05-20' } : { authorization: `Bearer ${key}` }), ...(body && { 'content-type': 'application/json' }), ...head }, body: form ?? (body && JSON.stringify(body)) });
  if (!r.ok) throw new Refused(r.status, (await r.text()).slice(0, 200));
  return r;
}
// 여러 칸으로 보내는 요청. 소리는 맨 뒤에 둔다.
const form = (o, wav) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) if (v) f.append(k, v); f.append('file', new Blob([wav], { type: WAV }), 'voice.wav'); return f; };
const json = async (...a) => (await ask(...a)).json(), bytes = async r => ({ type: r.headers.get('content-type')?.split(';')[0] || 'audio/mpeg', data: Buffer.from(await r.arrayBuffer()) });

// 앞에 적은 모양부터 맞는 모델을 찾고, 여럿이면 숫자가 큰 새것을 쓴다.
const kept = new Map();
async function model(id, key, to, want, or) {
  const k = id + to; let l = kept.get(k);
  if (!l || Date.now() - l.at > 6 * 36e5) { const j = await json(id, to, { key, ms: 10_000 }).catch(() => null), ids = (j?.data ?? j?.models ?? []).map(m => String(m.id ?? m.name ?? '').replace(/^models\//, '')); if (!ids.length) return or; kept.set(k, l = { at: Date.now(), ids }); }
  for (const w of want) { const hit = l.ids.filter(x => w.test(x)).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))[0]; if (hit) return hit; }
  return or;
}
const spoken = (j, type) => (j.steps ?? []).filter(s => s.type === 'model_output').flatMap(s => s.content ?? []).filter(c => c.type === type);
// 말소리를 multipart로 받는 곳
const plain = (id, to, want, or) => async (key, wav, lang) => { const m = await model(id, key, '/models', want, or); return (await json(id, to, { key, form: form({ model: m, [/^gpt-transcribe/.test(m) ? 'languages[]' : 'language']: lang }, wav) })).text; };

// most: 한 번에 보낼 수 있는 길이(초). voices: 고를 수 있는 목소리.
const ALL = {
  openai: { title: 'OpenAI', ear: plain('openai', '/audio/transcriptions', [/^gpt-transcribe$/, /^gpt-.*transcribe$/, /^whisper/], 'gpt-transcribe') },
  gemini: {
    title: 'Gemini', voices: GEMINI,
    async ear(key, wav, lang) {
      const m = await model('gemini', key, '/models?pageSize=1000', [/^gemini-transcribe-[\d.]+$/, /transcribe/], 'gemini-transcribe-1');
      return spoken(await json('gemini', '/interactions', { key, body: { model: m, input: [{ type: 'audio', data: wav.toString('base64'), mime_type: WAV }], ...(PLACE[lang] && { generation_config: { transcription_config: { language_codes: [PLACE[lang]] } } }), store: false } }), 'text').map(c => c.text).join('');
    },
    async say(key, text, voice) {
      const m = await model('gemini', key, '/models?pageSize=1000', [/^gemini-[\d.]+-flash-tts$/, /^gemini-.*tts$/], 'gemini-3.8-flash-tts');
      const a = spoken(await json('gemini', '/interactions', { key, body: { model: m, input: [{ type: 'user_input', content: [{ type: 'text', text }] }], response_format: { type: 'audio' }, generation_config: { speech_config: [{ voice }] }, store: false } }), 'audio')[0];
      return a?.data ? { type: a.mime_type ?? WAV, data: Buffer.from(a.data, 'base64') } : null;
    },
  },
  grok: { title: 'Grok', voices: ['eve', 'ara', 'rex', 'sal', 'leo'], ear: async (key, wav, lang) => (await json('grok', '/stt', { key, form: form({ language: lang }, wav) })).text, say: async (key, text, voice_id, lang) => bytes(await ask('grok', '/tts', { key, body: { text, voice_id, language: lang || 'auto', output_format: { codec: 'mp3' } } })) },
  mistral: { title: 'Mistral', ear: plain('mistral', '/audio/transcriptions', [/^voxtral-mini-transcribe-[\d-]+$/, /transcribe/], 'voxtral-mini-transcribe-3') },
  deepseek: { title: 'DeepSeek', most: 120, voices: ['stella', 'tide'], ear: async (key, wav) => (await json('deepseek', '/tools/asr', { key, form: form({}, wav) })).text, say: async (key, text, voice_id) => bytes(await ask('deepseek', '/tools/tts', { key, body: { text, voice_id, format: 'wav' } })) },
  groq: { title: 'Groq', ear: plain('groq', '/audio/transcriptions', [/^whisper-.*turbo$/, /whisper/], 'whisper-large-v3-turbo') },
  openrouter: {
    title: 'OpenRouter', voices: GEMINI,
    async ear(key, wav, lang) { const m = await model('openrouter', key, '/audio/transcriptions/models', [/^openai\/whisper-large-v\d+$/, /whisper/, /./], 'openai/whisper-large-v3'); return (await json('openrouter', '/audio/transcriptions', { key, body: { model: m, input_audio: { data: wav.toString('base64'), format: 'wav' }, ...(lang && { language: lang }) } })).text; },
    async say(key, input, voice) { const m = await model('openrouter', key, '/audio/speech/models', [/^google\/gemini-[\d.]+-flash-tts$/, /^google\/.*tts$/], 'google/gemini-3.8-flash-lite-tts'); return bytes(await ask('openrouter', '/audio/speech', { key, body: { model: m, input, voice, response_format: 'mp3' } })); },
  },
};
const key = id => { const l = setup.links?.[id]; return l && !l.plan ? l.key : ''; };
// 화면에 보일 것. on은 지금 쓸 수 있는지다.
export const list = () => Object.entries(ALL).map(([id, v]) => ({ id, title: v.title, on: !!key(id), most: v.most ?? 300, voices: v.voices ?? [] }));

async function use(id, f) {
  const v = Object.hasOwn(ALL, id) ? ALL[id] : null, k = v && key(id); if (!k) return { why: tr`연결한 AI가 없습니다. 설정에서 다시 고르세요.` };
  try { return await f(v, k); } catch (e) { return { why: e.name === 'TimeoutError' ? tr`${v.title}에서 응답이 없습니다. 다시 시도하세요.` : engines[id].why(e) ?? tr`${v.title} 음성을 사용하지 못했습니다. (${String(e.message).slice(0, 120)})` }; }
}
export const ear = (id, wav, lang) => use(id, async (v, k) => ({ text: String((await v.ear(k, wav, lang)) ?? '').trim() }));
export const say = (id, text, voice, lang) => use(id, async (v, k) => (v.say && (await v.say(k, text, v.voices.includes(voice) ? voice : v.voices[0], lang))) || { why: tr`${v.title} 음성을 사용하지 못했습니다.` });
