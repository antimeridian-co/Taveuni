// 화면과 서버가 함께 쓰는 번역. 한국어 글이 그대로 열쇠가 된다. 고른 언어에 없는 글은 영어로, 영어에도 없으면 한국어로 보인다.
// 번역문의 {0}은 끼워 넣는 값이고, {0|file|files}는 그 값의 개수에 맞는 낱말이다. {lang}은 고른 언어의 영어 이름, {bin}은 휴지통의 이름이다.
// lang/ai.json은 AI에게 주는 글이다. 한국어가 아니면 모두 이것을 쓴다.
const node = typeof document === 'undefined';
export let lang = 'ko', book = {}; // book: 화면에 쓰는 글
let more = {}; // AI에게 주는 글
let own = node ? process.env.TAVEUNI_LANG || Intl.DateTimeFormat().resolvedOptions().locale : navigator.language;
if (node) {
  const [{ like, LANGS }, fs] = await Promise.all([import('../core/setup.js'), import('node:fs')]), read = l => { try { return JSON.parse(fs.readFileSync(new URL(`./lang/${l}.json`, import.meta.url), 'utf8')); } catch (e) { console.error(e); return {}; } };
  const sys = own.slice(0, 2).toLowerCase(); lang = like('lang') || (LANGS.includes(sys) ? sys : 'en');
  if (lang !== 'ko') {
    book = { ...read('en'), ...(lang !== 'en' && read(lang)) }; more = read('ai');
    const bin = book['@bin'].split('|')[process.platform === 'win32' ? 0 : 1]; for (const b of [book, more]) for (const k in b) b[k] = b[k].replaceAll('{bin}', bin);
  }
} else { lang = document.documentElement.lang || 'ko'; if (lang !== 'ko') book = await (await fetch('/words.json')).json(); }
if (!own.toLowerCase().startsWith(lang)) own = { zh: 'zh-CN', pt: 'pt-BR', en: 'en-US' }[lang] ?? lang;
export const place = own; // 날짜와 숫자를 적는 방식

const count = new Intl.PluralRules(lang), name = new Intl.DisplayNames(['en'], { type: 'language' }).of(lang), keys = new WeakMap();
const fill = (s, v) => s.replace(/\{(?:(\d+)(?:\|([^{}|]*)\|([^{}|]*))?|lang)\}/g, (_, i, one, many) => (i === undefined ? name : one === undefined && many === undefined ? v[i] ?? '' : count.select(Number(String(v[i]).replace(/[^\d.]/g, '')) || 0) === 'one' ? one : many));
// 글 안의 값은 화면에 넣을 수 있게 이미 다듬은 것이다
export function tr(s, ...v) {
  if (lang === 'ko') return s.length === 1 ? s[0] : s.reduce((a, x, i) => a + v[i - 1] + x);
  let k = keys.get(s); if (k === undefined) keys.set(s, k = s.reduce((a, x, i) => `${a}{${i - 1}}${x}`));
  return fill(book[k] ?? more[k] ?? k, v);
}
// 나란히 놓는 사실 사이의 넓은 빈칸
export const GAP = '\u2003';
export const word = s => (lang === 'ko' ? s : fill(book[s] ?? more[s] ?? s, []));
// 처음부터 한국어로 적힌 화면(index.html)을 옮긴다
export const sheet = html => html.replace('<html lang="ko">', `<html lang="${lang}">`).replace(/(>\s*)([^<>]*[가-힣][^<>]*?)(\s*<)|((?:aria-label|title|placeholder)=")([^"]*[가-힣][^"]*)(")/g, (_, a, s, b, c, t, d) => (s ? a + word(s) + b : c + word(t) + d));
