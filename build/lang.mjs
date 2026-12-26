// 번역 살피기. node build/lang.mjs        빠진 글, 남은 글, 자리표({0})가 어긋난 글을 말한다
//              node build/lang.mjs list   모든 글을 [글, 쓰인 파일]로 적는다
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8'), KO = /[가-힣]/;
const files = ['.', 'cal', 'care', 'core', 'engines', 'public', 'shell', 'watch'].flatMap(d => fs.readdirSync(path.join(root, d)).filter(f => f.endsWith('.js')).map(f => path.posix.join(d, f)));
export const keys = new Map(), add = (k, f, any) => { if (any || KO.test(k)) keys.set(k, new Set([...(keys.get(k) ?? []), f])); };
// s[i]는 ` 바로 뒤. 글과 끝 자리를 돌려준다. 끼운 값 안의 글도 함께 읽는다.
function text(s, i, f, tagged) {
  let out = '', raw = '', n = 0; const cook = () => { out += Function(`return \`${raw}\``)(); raw = ''; };
  for (;;) {
    if (s[i] === '\\') { raw += s[i] + s[i + 1]; i += 2; continue; }
    if (s[i] === '`') { cook(); if (tagged) add(out, f, true); return i + 1; }
    if (s[i] === '$' && s[i + 1] === '{') { cook(); out += `{${n++}}`; i = code(s, i + 2, f, true); continue; }
    if (i >= s.length) throw new Error(`${f}: 끝나지 않은 글`); raw += s[i++];
  }
}
function code(s, i, f, inner) {
  let deep = 0, last = '';
  while (i < s.length) {
    const c = s[i], two = s.slice(i, i + 2);
    if (two === '//') { i = s.indexOf('\n', i); if (i < 0) break; continue; } if (two === '/*') { i = s.indexOf('*/', i) + 2; continue; }
    if (c === '/' && (!last || '(,=:[!&|?{};+>'.includes(last) || /\breturn\s*$/.test(s.slice(Math.max(0, i - 8), i)))) { let set = false; for (i++; s[i] !== '/' || set; i++) { if (s[i] === '\\') i++; else if (s[i] === '[') set = true; else if (s[i] === ']') set = false; } i++; last = '/'; continue; }
    if (c === "'" || c === '"') { for (i++; s[i] !== c; i++) if (s[i] === '\\') i++; i++; last = c; continue; }
    if (c === '`') { i = text(s, i + 1, f, /\btr$/.test(s.slice(Math.max(0, i - 3), i))); last = '`'; continue; }
    if (c === '{') deep++; if (c === '}') { if (inner && !deep) return i + 1; deep--; }
    if (!/\s/.test(c)) last = c; i++;
  }
  return i;
}
for (const f of files) if (f !== 'public/lang.js') code(read(f), 0, f);
for (const f of ['public/index.html', 'public/widget.html']) for (const m of read(f).matchAll(/>\s*([^<>]*[가-힣][^<>]*?)\s*<|(?:aria-label|title|placeholder)="([^"]*[가-힣][^"]*)"/g)) add(m[1] ?? m[2], f);
for (const m of read('public/pointer.js').matchAll(/'([^'\n]*[가-힣][^'\n]*)'/g)) add(m[1], 'public/pointer.js');
for (const l of read('care/care.cs').split('\n')) if (/Say\("no"/.test(l)) for (const m of l.matchAll(/"([^"]*[가-힣][^"]*)"/g)) add(m[1], 'care/care.cs');

if (process.argv[2] === 'list') console.log(JSON.stringify([...keys].map(([k, f]) => [k, [...f]])));
else {
  const ai = JSON.parse(read('public/lang/ai.json')), holes = s => [...new Set([...s.matchAll(/\{(\d+)/g)].map(m => m[1]))].sort().join(), book = l => JSON.parse(read(`public/lang/${l}.json`)); let bad = 0; const say = (...a) => { bad++; console.log(...a); };
  for (const f of ['en.json', ...fs.readdirSync(path.join(root, 'public/lang')).filter(f => f !== 'en.json')]) {
    const l = f.slice(0, -5), b = book(l);
    if (l !== 'ai' && !b['@bin']) say(l, '휴지통 이름(@bin)이 없음');
    for (const [k, v] of Object.entries(b)) { if (k === '@bin') continue; if (!keys.has(k)) say(l, '쓰지 않는 글:', k.slice(0, 80)); if (holes(k) !== holes(v)) say(l, '자리표가 다름:', k.slice(0, 80), '→', v.slice(0, 80)); if (l !== 'ko' && KO.test(v)) say(l, '한국어가 남음:', v.slice(0, 80)); if (/[<>"]/.test(v) && !/[<>"]/.test(k) && [...keys.get(k) ?? []].some(f => f.startsWith('public/'))) say(l, '화면에 쓸 수 없는 글자:', v.slice(0, 80)); }
    if (l !== 'ai') for (const [k, w] of keys) if (!(k in b) && !(k in ai)) say(l, '빠진 글:', [...w][0], k.slice(0, 80));
  }
  console.log(`글 ${keys.size}개, 어긋난 곳 ${bad}개`); process.exitCode = bad ? 1 : 0;
}
