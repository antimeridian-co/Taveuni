// 방이 일하는 폴더의 파일: 바깥으로 나가지 못하게 막고, 저장할 때마다 이전 내용을 남긴다.
import { tr } from '../public/lang.js';
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { GIT } from './setup.js';
import { josa } from '../public/words.js';

const TEXT = new Set(('.html .htm .css .scss .less .js .mjs .cjs .ts .tsx .jsx .vue .svelte .astro .json .jsonc .svg .md .mdx .txt .csv .tsv .xml .yml .yaml .toml .ini .cfg .conf .properties .gradle .plist .entitlements .strings .py .pyi .ipynb .java .kt .kts .swift .m .mm .c .cc .cpp .h .hpp .cs .csproj .sln .rs .go .rb .php .lua .luau .sql .sh .bash .ps1 .bat .cmd .r .dart .gd .shader .hlsl .glsl .tex .bib .graphql .proto .log').split(' '));
const NAMED = /(^|\/)(Makefile|Dockerfile|LICENSE|NOTICE|Gemfile|Podfile|Procfile)$/;
export const isText = f => TEXT.has(path.extname(f).toLowerCase()) || NAMED.test(f);
// 점으로 시작하는 것과 열쇠가 든 파일은 목록에도 없고 읽을 수도 없다.
const SHUT = /(^|[._-])(secrets?|credentials?|passwords?|service-?account)([._-]|$)|\.(pem|key|p8|p12|pfx|jks|keystore|mobileprovision|kdbx)$|^id_(rsa|ed25519|ecdsa)|^(google-services\.json|GoogleService-Info\.plist)$/i;
export const shut = rel => rel.split('/').some(x => x.startsWith('.') || SHUT.test(x));
const SKIP = new Set('node_modules build dist out target Pods DerivedData Library Temp __pycache__ venv env vendor bin obj coverage'.split(' '));
const ask = (cmd, args, cwd, most = 1 << 26) => new Promise(done => execFile(cmd, args, { cwd, windowsHide: true, timeout: 20_000, maxBuffer: most, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } }, (e, out) => done(e && e.code !== 1 ? null : out)));
const TYPES = {
  '.html': 'text/html', '.htm': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.md': 'text/plain', '.txt': 'text/plain', '.csv': 'text/plain', '.xml': 'text/xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.woff': 'font/woff', '.woff2': 'font/woff2',
};

// 앱의 기록을 쓴다. 백신 같은 다른 프로그램이 파일을 잠깐 잡고 있으면 놓을 때까지 2초쯤 다시 해 본다.
const HELD = new Set(['EPERM', 'EBUSY', 'EACCES']), clock = new Int32Array(new SharedArrayBuffer(4));
export function put(file, text) {
  fs.writeFileSync(file + '.tmp', text);
  for (let n = 0; ; n++) {
    try { return fs.renameSync(file + '.tmp', file); } catch (e) { if (n >= 80 || !HELD.has(e.code)) throw e; }
    Atomics.wait(clock, 0, 0, 25);
  }
}
export const hash = text => (text === null ? 'none' : createHash('sha1').update(text).digest('hex').slice(0, 12));
export const typeOf = file => TYPES[path.extname(file).toLowerCase()];

export class Files {
  // wide: 원래 있던 프로젝트 폴더. 파일이 아주 많을 수 있어 목록을 따로 훑어 둔다.
  constructor(root, historyFile, wide = false) {
    this.root = fs.realpathSync(root);
    Object.assign(this, { wide, index: [], ready: !wide });
    this.historyFile = historyFile;
    try { this.changes = JSON.parse(fs.readFileSync(historyFile, 'utf8')); } catch { this.changes = []; }
  }

  // 폴더 안의 경로면 { abs, rel }, 아니면 null. 바로 가기 폴더로 빠져나가는 길도 막는다.
  inside(p) {
    if (typeof p !== 'string' || !p || p.includes('\0')) return null;
    const abs = path.resolve(this.root, p);
    if (abs.slice(2).includes(':')) return null;
    let near = abs;
    while (!fs.existsSync(near)) {
      const up = path.dirname(near);
      if (up === near) return null;
      near = up;
    }
    const real = path.join(fs.realpathSync.native(near), path.relative(near, abs));
    const rel = path.relative(this.root, real);
    if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
    return { abs: real, rel: rel.replaceAll('\\', '/') };
  }

  // 프로젝트 폴더의 목록을 다시 훑는다. Git이 있으면 Git이 아는 파일만, 없으면 위에서부터 만 개까지 본다.
  async scan() {
    if (!this.wide) return;
    const out = await ask(GIT, ['ls-files', '-co', '--exclude-standard', '-z', '--', '.'], this.root), list = [];
    this.git = !!out;
    if (out) list.push(...new Set(out.split('\0').filter(Boolean)));
    else for (const todo = ['']; todo.length && list.length < 10_000;) {
      const at = todo.shift();
      let l = [];
      try { l = await fs.promises.readdir(path.join(this.root, at), { withFileTypes: true }); } catch {}
      for (const e of l) { const rel = at ? `${at}/${e.name}` : e.name; if (e.name.startsWith('.') || e.isSymbolicLink()) continue; if (!e.isDirectory()) list.push(rel); else if (!SKIP.has(e.name)) todo.push(rel); }
    }
    this.index = list.filter(f => !shut(f)).map(file => ({ file, text: isText(file) })).sort((a, b) => a.file.localeCompare(b.file, 'en'));
    this.ready = true;
  }
  // 화면에 보낼 목록. 글과 그림만, 많으면 글을 먼저 보낸다.
  view() {
    const all = this.list();
    if (all.length <= 3000) return all;
    const text = all.filter(f => f.text);
    return text.length >= 3000 ? text.slice(0, 3000) : [...text, ...all.filter(f => !f.text && typeOf(f.file)).slice(0, 3000 - text.length)].sort((a, b) => a.file.localeCompare(b.file, 'en'));
  }
  list(dir = this.root, out = []) {
    if (this.wide) return this.index;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.name === 'node_modules' || e.isSymbolicLink()) continue;
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) this.list(abs, out);
      else { const file = path.relative(this.root, abs).replaceAll('\\', '/'); if (!shut(file)) out.push({ file, text: isText(file) }); }
    }
    return dir === this.root ? out.sort((a, b) => a.file.localeCompare(b.file)) : out;
  }

  read(file) {
    const at = this.inside(file);
    if (!at) return null;
    try { return fs.readFileSync(at.abs, 'utf8'); } catch { return null; }
  }

  // 직원에게 파일을 보인다. 사진은 사진으로 보인다.
  show(file) {
    const at = this.inside(file), type = at && typeOf(at.rel), size = at && fs.statSync(at.abs, { throwIfNoEntry: false })?.size;
    if (size === undefined || size === null) throw new Error(tr`${file} 파일이 없다. ${this.list().length > 200 ? tr`find로 이름을 찾는다.` : tr`있는 파일: ${this.list().map(f => f.file).join(', ') || tr`없음`}`}`);
    if (/^image\/(png|jpeg|gif|webp)$/.test(type)) {
      if (size > 4_500_000) throw new Error(tr`사진이 너무 커서 볼 수 없다.`);
      return { text: at.rel, images: [{ type, data: fs.readFileSync(at.abs).toString('base64') }] };
    }
    if (!isText(at.rel)) throw new Error(tr`글이나 사진이 아니라서 읽을 수 없다.`);
    if (size > 8_000_000) throw new Error(tr`파일이 너무 커서 읽을 수 없다. find로 필요한 줄을 찾는다.`);
    const text = this.read(at.rel);
    return { text: text.length > 200_000 ? tr`${text.slice(0, 200_000)}\n(뒤가 더 있다)` : text || tr`(빈 파일)` };
  }
  // 글을 주면 그 글이 있는 줄을, 주지 않으면 파일 이름을 모두 꼽는다.
  async find(text, name) {
    const part = name?.toLowerCase(), all = this.list().filter(f => !part || f.file.toLowerCase().includes(part));
    if (!text) return all.length > 1500 ? tr`파일이 ${all.length}개라 폴더만 보인다. name에 폴더나 파일 이름을 넣어 좁힌다.\n${[...all.reduce((m, f) => { const d = f.file.split('/').slice(0, -1).slice(0, 2).join('/') || tr`(맨 위)`; return m.set(d, (m.get(d) ?? 0) + 1); }, new Map())].map(([d, n]) => `${d} (${n})`).slice(0, 300).join('\n')}` : all.map(f => f.file).join('\n') || (this.ready ? tr`맞는 파일이 없다.` : tr`아직 목록을 훑는 중이다. 잠시 뒤에 다시 찾는다.`);
    if (this.git) {
      const got = await ask(GIT, ['grep', '-n', '-I', '-i', '-F', '-z', '--untracked', '-e', text], this.root);
      if (got !== null) return got.split('\n').map(l => l.split('\0')).filter(([f, , t]) => t !== undefined && !shut(f) && (!part || f.toLowerCase().includes(part))).slice(0, 200).map(([f, n, t]) => `${f}:${n}: ${t.trim().slice(0, 300)}`).join('\n') || tr`찾은 것이 없다.`;
    }
    const want = text.toLowerCase(), out = [], until = Date.now() + 5000;
    for (const f of all) {
      if (out.length > 200 || Date.now() > until) break;
      if (!f.text || (this.wide && (fs.statSync(path.join(this.root, f.file), { throwIfNoEntry: false })?.size ?? 0) > 2_000_000)) continue;
      (this.read(f.file) ?? '').split('\n').forEach((l, n) => { if (l.toLowerCase().includes(want)) out.push(`${f.file}:${n + 1}: ${l.trim().slice(0, 300)}`); });
    }
    return out.slice(0, 200).join('\n') || tr`찾은 것이 없다.`;
  }

  // 직원이 낸 것을 실제로 쓰지 않고, 저장하면 어떻게 될지만 계산한다.
  whole(input) {
    const at = this.inside(input.file);
    if (!at) return null;
    if (!isText(at.rel)) return { error: tr`글로 된 파일만 만들 수 있다.` };
    const before = this.read(at.rel), after = String(input.content ?? '');
    return before === after ? { error: tr`바뀌는 것이 없다.` } : { file: at.rel, before, after };
  }

  // 한 파일의 여러 곳을 한 번에 고친다. 적은 줄이 파일에 꼭 하나씩 있어야 하고, 나머지 줄은 건드리지 않는다.
  patch(input) {
    const at = this.inside(input.file), before = at && this.read(at.rel);
    if (!at) return null;
    if (before === null) return { error: tr`${at.rel} 파일이 없다. 새 파일은 make로 만든다.` };
    const crlf = before.includes('\r\n'), flat = s => String(s ?? '').replaceAll('\r\n', '\n');
    let after = flat(before);
    for (const e of input.edits ?? []) {
      const from = flat(e.old), n = from ? after.split(from).length - 1 : 0;
      if (!n) return { error: tr`파일에 없는 글이다: ${from.slice(0, 120)}` };
      if (n > 1 && !e.all) return { error: tr`${n}곳에 있어 어디인지 알 수 없다. 앞뒤 줄을 더 넣는다: ${from.slice(0, 120)}` };
      after = after.split(from).join(flat(e.new));
    }
    if (after === flat(before)) return { error: tr`바뀌는 것이 없다.` };
    return { file: at.rel, before, after: crlf ? after.replaceAll('\n', '\r\n') : after };
  }
  apply({ file, before, after }) {
    if (this.read(file) !== before) throw new Error(tr`그사이 파일이 바뀌었다. 다시 읽고 고친다.`);
    const { abs } = this.inside(file);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, after);
  }

  record(who, file, before, after, why) {
    if (before === after) return null;
    const c = { id: randomUUID(), at: Date.now(), who, file, before, after, ...(why && { why }) };
    this.changes.push(c);
    this.keep();
    return c;
  }

  // 여러 파일을 한 번에 적는다. list: [파일, 전, 후]를 Buffer나 null로. 글이 아닌 파일은 base64로, 아주 큰 파일은 바뀐 사실만 적는다.
  recordAll(who, list) {
    const out = list.map(([file, a, b]) => { const bin = [a, b].some(x => x?.includes(0)), huge = (a?.length ?? 0) + (b?.length ?? 0) > 10_000_000, s = x => (x === null ? null : huge ? '' : x.toString(bin ? 'base64' : 'utf8')); return { id: randomUUID(), at: Date.now(), who, file, before: s(a), after: s(b), ...(bin && { bin }), ...(huge && { huge }) }; });
    if (out.length) { this.changes.push(...out); this.keep(); } return out.map(c => c.id);
  }
  keep() {
    put(this.historyFile, JSON.stringify(this.changes));
  }

  // 사용자가 코드를 직접 고쳐 저장한다. 그사이 파일이 바뀌었으면 덮어쓰지 않는다.
  // 답을 문서로 남긴다. 같은 이름이 있으면 번호를 붙인다.
  paper(title, text) {
    const name = title.replace(/[\\/:*?"<>|\x00-\x1f]/g, '').replace(/^[. ]+|[. ]+$/g, '').slice(0, 60).trim().replace(/^(.{12,28})\s.*$/, '$1') || tr`문서`;
    let file = `${name}.md`;
    for (let n = 2; fs.existsSync(path.join(this.root, file)); n++) file = `${name} ${n}.md`;
    fs.writeFileSync(path.join(this.root, file), text);
    return this.record('me', file, null, text);
  }
  save(file, text, base) {
    const at = this.inside(file);
    if (!at || shut(at.rel) || !isText(at.rel)) return { error: tr`이 파일은 여기서 고칠 수 없습니다.` };
    const before = this.read(at.rel);
    if (hash(before) !== base) return { error: tr`파일이 그사이 변경되었습니다. 다시 불러온 뒤 수정하세요.`, stale: true };
    fs.writeFileSync(at.abs, text);
    return { change: this.record('me', at.rel, before, text) };
  }

  // 고른 저장이 있기 전으로 폴더를 되돌린다. 뒤에 저장한 것까지 함께 물린다.
  // 방 밖에서 고친 파일이 있으면 그 내용을 잃지 않도록 멈춘다.
  revert(id) {
    const from = this.changes.findIndex(c => c.id === id);
    if (from < 0) return { error: tr`되돌릴 변경이 없습니다.` };
    const first = new Map(), last = new Map(), bins = new Set(), get = f => (bins.has(f) ? (this.inside(f) && fs.existsSync(this.inside(f).abs) ? fs.readFileSync(this.inside(f).abs).toString('base64') : null) : this.read(f));
    for (const c of this.changes.slice(from)) {
      if (c.huge) return { error: tr`${josa(c.file, '은/는')} 너무 커서 되돌릴 수 없습니다.` };
      if (c.bin) bins.add(c.file);
      if (!first.has(c.file)) first.set(c.file, c.before);
      last.set(c.file, c.after);
    }
    for (const [file, after] of last) {
      if (hash(get(file)) !== hash(after)) return { error: tr`${josa(file, '이/가')} 다른 곳에서 변경되어 되돌리지 않았습니다. 코드에서 확인하세요.` };
    }
    const done = [];
    for (const [file, before] of first) {
      const at = this.inside(file), now = get(file), bin = bins.has(file);
      if (!at || now === before) continue;
      if (before === null) fs.rmSync(at.abs);
      else { fs.mkdirSync(path.dirname(at.abs), { recursive: true }); fs.writeFileSync(at.abs, before, bin ? 'base64' : 'utf8'); }
      const c = this.record('me', file, now, before, tr`되돌림`); if (bin) { c.bin = true; this.keep(); } done.push(c);
    }
    return { done };
  }
}

// 줄 단위로 비교해 바뀐 곳과 그 위아래 한 줄만 남긴다.
export function diff(before, after) {
  const a = before === null ? [] : before.replaceAll('\r\n', '\n').split('\n');
  const b = after === null ? [] : after.replaceAll('\r\n', '\n').split('\n');
  let s = 0, e = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const x = a.slice(s, a.length - e), y = b.slice(s, b.length - e), mid = [];
  if (x.length * y.length > 4e6) mid.push(...x.map((t, i) => ['-', t, s + i + 1]), ...y.map((t, j) => ['+', t, s + j + 1]));
  else {
    const w = y.length + 1, L = new Uint32Array((x.length + 1) * w);
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) {
      L[i * w + j] = x[i] === y[j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
    }
    let i = 0, j = 0;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) { mid.push([' ', x[i++], s + ++j]); }
      else if (i < x.length && (j >= y.length || L[(i + 1) * w + j] >= L[i * w + j + 1])) mid.push(['-', x[i++], s + i]);
      else mid.push(['+', y[j++], s + j]);
    }
  }
  const all = [...(s ? [[' ', a[s - 1], s]] : []), ...mid, ...(e ? [[' ', a[a.length - e], b.length - e + 1]] : [])];
  const near = all.map((l, i) => l[0] !== ' ' || all[i - 1]?.[0] > ' ' || all[i + 1]?.[0] > ' ');
  const out = [];
  all.forEach((l, i) => { if (near[i]) out.push(l); else if (out.length && out.at(-1)[0] !== '…') out.push(['…', '']); });
  if (out.at(-1)?.[0] === '…') out.pop();
  return {
    lines: out.slice(0, 400).map(l => l.slice(0, 2)), at: out.slice(0, 400).map(l => l[2] ?? 0), more: Math.max(0, out.length - 400),
    plus: mid.filter(l => l[0] === '+').length, minus: mid.filter(l => l[0] === '-').length,
  };
}
