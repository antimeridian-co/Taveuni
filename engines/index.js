// 쓸 수 있는 AI. 방은 아래 다섯 가지만 알고, 어느 회사의 AI인지는 모른다.
// look: 지금 쓸 수 있는 모델을 다시 살핀다. state: 그 목록. open: 직원 자리에 앉힌다. pick: 맡은 일에 맞는 모델을 고른다.
// gate: 연결된 방식(off, key, plan, own, local). connect, disconnect: 연결하고 끊는다. join: 내 계정으로 연결한다. plan: 내 계정으로 쓸 때 보일 것. keys: 키를 만드는 곳.
// write: 짧은 글 한 편을 쓰게 한다. why: 오류를 사람이 읽을 말로 옮긴다. title과 maker는 화면에 보일 이름과 만든 회사다.
import { tr } from '../public/lang.js';
import * as claude from './claude.js';
import * as chatgpt from './chatgpt.js';
import * as openrouter from './openrouter.js';
import { make } from './api.js';
import { agent, either } from './acp.js';
import { plans } from './plans.js';

const DEEP = ['low', 'medium', 'high'];
const list = [
  { id: 'openai', title: 'ChatGPT', maker: 'OpenAI', kind: 'responses', plan: chatgpt, base: 'https://api.openai.com/v1', keys: 'https://platform.openai.com/api-keys', web: true, only: m => /^(gpt|o\d|chatgpt|codex)/.test(m.id), efforts: m => (/^(gpt-([5-9]|\d\d)|o\d|codex)/.test(m.id) ? DEEP : []) },
  { id: 'gemini', title: 'Gemini', maker: 'Google', kind: 'chat', base: 'https://generativelanguage.googleapis.com/v1beta/openai', keys: 'https://aistudio.google.com/apikey', only: m => /gemini|gemma/.test(m.id), efforts: m => (/gemini-(2\.5|[3-9])/.test(m.id) ? DEEP : []) },
  { id: 'grok', title: 'Grok', maker: 'xAI', kind: 'responses', base: 'https://api.x.ai/v1', keys: 'https://console.x.ai', web: true },
  { id: 'copilot' },
  { id: 'mistral', title: 'Mistral', maker: 'Mistral AI', kind: 'chat', base: 'https://api.mistral.ai/v1', keys: 'https://console.mistral.ai/api-keys', only: m => m.capabilities?.function_calling !== false },
  { id: 'qwen', title: 'Qwen', maker: 'Alibaba', kind: 'chat', base: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', keys: 'https://modelstudio.console.alibabacloud.com/?tab=api#/api-key', only: m => /^qw/.test(m.id) },
  { id: 'kimi', title: 'Kimi', maker: 'Moonshot AI', kind: 'chat', base: 'https://api.moonshot.ai/v1', keys: 'https://platform.moonshot.ai/console/api-keys' },
  { id: 'deepseek', title: 'DeepSeek', maker: 'DeepSeek', kind: 'chat', base: 'https://api.deepseek.com', keys: 'https://platform.deepseek.com/api_keys' },
  { id: 'groq', title: 'Groq', maker: 'Groq', kind: 'chat', base: 'https://api.groq.com/openai/v1', keys: 'https://console.groq.com/keys' },
  { id: 'openrouter', title: 'OpenRouter', maker: 'OpenRouter', kind: 'chat', sign: openrouter, base: 'https://openrouter.ai/api/v1', keys: 'https://openrouter.ai/settings/keys', only: m => m.supported_parameters?.includes('tools'), efforts: m => (m.supported_parameters?.includes('reasoning_effort') || m.supported_parameters?.includes('reasoning') ? DEEP : []) },
  { id: 'ollama', title: 'Ollama', maker: 'Ollama', kind: 'ollama', base: 'http://127.0.0.1:11434', local: true, key: false, keys: 'https://ollama.com/download' },
  { id: 'lmstudio', title: 'LM Studio', maker: 'LM Studio', kind: 'chat', base: 'http://127.0.0.1:1234/v1', local: true, key: false, keys: 'https://lmstudio.ai/download' },
  { id: 'custom', title: tr`직접 입력`, maker: '', kind: 'chat', custom: true, key: false },
];
// 회사가 다른 앱에서 쓰라고 내놓은 프로그램이 있으면 내 계정으로도 쓴다.
const seat = d => { const api = d.kind && make(d), own = plans[d.id] && agent(plans[d.id]); return api && own ? either(api, own) : api ?? own; };
export const engines = { claude, ...Object.fromEntries(list.map(d => [d.id, seat(d)])) };
export const ready = () => Object.keys(engines).filter(id => engines[id].gate() !== 'off');
