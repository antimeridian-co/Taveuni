// AI마다 두는 작업용 사본. 여럿이 함께 고쳐도 서로의 파일을 덮어쓰지 않고, 고른 변경만 원본에 합친다.
// 사본과 그 기록은 앱의 자료 폴더(work)에 있다. 원본에는 합칠 때만 쓰고, 원본의 .git은 읽지도 바꾸지도 않는다.
import { tr } from '../public/lang.js';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { GIT, local } from './setup.js';
import { Files, diff, put } from './files.js';

const WIN = process.platform === 'win32', MOST = 40_000, HEAVY = 1.2e9, DEPS = ['node_modules', '.venv', 'venv'], REST = 3 * 864e5;
// 사본에 넣지 않는 것: 다시 받을 수 있는 부품과 캐시, 비밀번호와 키가 든 파일
const EXTS = 'json yaml yml toml ini cfg conf txt csv properties xml plist'.split(' ');
const LEFT = [...DEPS, '__pycache__', '.next', '.nuxt', '.turbo', '.cache', '.gradle', 'DerivedData', 'Pods', '.DS_Store', 'Thumbs.db', '.env', '.env.*', '!.env.example', '!.env.sample', '!.env.template', '.npmrc', '.netrc', '.pypirc', '.git-credentials', '.ssh', '.aws', '.gnupg',
  '*.pem', '*.key', '*.p8', '*.p12', '*.pfx', '*.jks', '*.keystore', '*.mobileprovision', '*.kdbx', 'id_rsa*', 'id_ed25519*', 'id_ecdsa*', 'google-services.json', 'GoogleService-Info.plist', ...['[Ss]ecret', '[Cc]redential', '[Pp]assword', '[Ss]ervice-account', '[Ss]erviceAccount'].flatMap(w => EXTS.map(x => `*${w}*.${x}`))];
const NONE = '0'.repeat(40), GITLINK = '160000', LINK = '120000';
const env0 = () => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k))), GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'Taveuni', GIT_AUTHOR_EMAIL: 'taveuni@localhost', GIT_COMMITTER_NAME: 'Taveuni', GIT_COMMITTER_EMAIL: 'taveuni@localhost' });

// 이 컴퓨터에서 Git을 쓸 수 있는지. 쓸 수 없으면 사본 없이 원본에서 늘 물어보며 일한다.
let able = null; export const canCopy = () => able === true;
export const seekGit = () => new Promise(ok => { const p = spawn(GIT, ['--version'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }); let s = ''; p.stdout.on('data', d => (s += d)); p.on('error', () => ok(able = false)); p.on('close', () => { const v = s.match(/(\d+)\.(\d+)/); ok(able = !!v && (+v[1] > 2 || (+v[1] === 2 && +v[2] >= 20))); }); });

const gone = p => { try { fs.unlinkSync(p); } catch { try { fs.rmdirSync(p); } catch {} } }, isLink = p => { try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; } };
const text = b => (b === null ? null : b.includes(0) ? undefined : b.toString('utf8')); // 글이 아니면 undefined
const torn = b => { const s = b && text(b); return !!s && /^<{7} .*\r?\n(?:.*\r?\n)*?={7}\r?\n(?:.*\r?\n)*?>{7} /m.test(s); }; // 겹친 자리의 표시가 남은 글

export class Work {
  // files: 원본, tell: 바뀐 것을 화면에 알린다
  constructor({ id, files, tell }) {
    Object.assign(this, { root: files.root, files0: files, tell, dir: path.join(local, 'work', id), eyes: new Map(), line: Promise.resolve(), undo: new Map(), full: false });
    this.git0 = path.join(this.dir, '_git'); this.who = {};
    try { this.who = JSON.parse(fs.readFileSync(path.join(this.dir, 'work.json'), 'utf8')).who ?? {}; } catch {}
    for (const w of Object.keys(this.who)) if (fs.existsSync(path.join(this.dir, w, '.git'))) this.eyes.set(w, new Files(path.join(this.dir, w), '', true)); else delete this.who[w];
  }
  get can() { return canCopy() && !this.full; }
  has(id) { return this.eyes.has(id); }
  files(id) { return this.eyes.get(id); }
  // 화면에 보낼 것: 사람마다 아직 합치지 않은 변경
  view() { return Object.entries(this.who).filter(([, w]) => w.files?.length).map(([who, w]) => ({ who, files: w.files, plus: w.files.reduce((n, f) => n + f.plus, 0), minus: w.files.reduce((n, f) => n + f.minus, 0) })); }
  // 사본에서 git을 부르기 전에
  ready(id) { return this.turn(() => this.aim(id)); }
  keep() { fs.mkdirSync(this.dir, { recursive: true }); put(path.join(this.dir, 'work.json'), JSON.stringify({ who: this.who })); }
  // 한 번에 하나씩 한다. 같은 목록을 둘이 함께 고치면 깨진다.
  turn(f) { const p = this.line.then(f, f); this.line = p.catch(() => {}); return p; }

  git(args, { index, tree, cwd = this.dir, input, raw, ok = [0] } = {}) {
    return new Promise((done, no) => {
      const p = spawn(GIT, ['-c', 'core.fsmonitor=false', '-c', `core.hooksPath=${WIN ? 'NUL' : '/dev/null'}`, ...args], { cwd, windowsHide: true, env: { ...env0(), GIT_DIR: this.git0, ...(index && { GIT_INDEX_FILE: index }), ...(tree && { GIT_WORK_TREE: tree }) }, stdio: ['pipe', 'pipe', 'pipe'], timeout: 300_000 }); // 멈춘 Git 때문에 뒤의 일이 끝없이 기다리지 않게 한다
      const out = []; let err = '';  p.stdout.on('data', d => out.push(d)); p.stderr.on('data', d => { if (err.length < 4000) err += d; }); p.stdin.on('error', () => {}); p.stdin.end(input ?? '');
      p.on('error', no); p.on('close', code => { const b = Buffer.concat(out); if (!ok.includes(code)) return no(new Error(`git ${args[0]}: ${err.trim().slice(0, 300)}`)); done(raw ? Object.assign(b, { code }) : b.toString('utf8').trim()); });
    });
  }
  index(id) { return path.join(this.git0, `${id}.index`); }

  // 처음 한 번만 만든다. 파일이 너무 많거나 크면 사본을 두지 않는다.
  async born() {
    if (fs.existsSync(path.join(this.git0, 'info', 'exclude'))) return;
    fs.mkdirSync(this.dir, { recursive: true });
    const up = path.join(local, 'work', 'package.json'); if (!fs.existsSync(up)) fs.writeFileSync(up, '{"private":true}\n'); // 사본에서 위로 올라가며 찾는 도구가 여기서 멈춘다
    for (const d of ['objects/info', 'objects/pack', 'refs/heads', 'refs/tags', 'info']) fs.mkdirSync(path.join(this.git0, d), { recursive: true });
    fs.writeFileSync(path.join(this.git0, 'HEAD'), 'ref: refs/heads/base\n');
    fs.writeFileSync(path.join(this.git0, 'config'), `[core]\n\trepositoryformatversion = 0\n\tbare = true\n\tfilemode = ${!WIN}\n\tsymlinks = ${!WIN}\n\tignorecase = ${WIN || process.platform === 'darwin'}\n\tprecomposeunicode = true\n\tautocrlf = false\n\tsafecrlf = false\n\tlongpaths = true\n\tquotepath = false\n\tlooseCompression = 1\n[gc]\n\tauto = 0\n[maintenance]\n\tauto = false\n[advice]\n\tdetachedHead = false\n[user]\n\tname = Taveuni\n\temail = taveuni@localhost\n[commit]\n\tgpgsign = false\n`);
    fs.writeFileSync(path.join(this.git0, 'info', 'attributes'), '* -text -ident -filter -working-tree-encoding\n'); // 줄바꿈까지 그대로 옮긴다
    fs.writeFileSync(path.join(this.git0, 'info', 'exclude.new'), `${[...this.outer(), ...LEFT].join('\n')}\n`); fs.renameSync(path.join(this.git0, 'info', 'exclude.new'), path.join(this.git0, 'info', 'exclude'));
    const list = (await this.git(['ls-files', '-o', '-z', '--exclude-standard'], { index: this.index('_0'), tree: this.root, cwd: this.root })).split('\0').filter(Boolean);
    let n = 0; if (list.length <= MOST) for (const f of list) { n += fs.lstatSync(path.join(this.root, f), { throwIfNoEntry: false })?.size ?? 0; if (n > HEAVY) break; }
    if (list.length > MOST || n > HEAVY) { this.full = true; fs.rmSync(this.git0, { recursive: true, force: true }); throw new Error('full'); }
  }
  // 저장소의 한 폴더에서만 일할 때, 위쪽 폴더에 적힌 제외 목록도 따른다.
  outer() {
    const out = [], read = f => { try { return fs.readFileSync(f, 'utf8').split(/\r?\n/).filter(l => l && !l.startsWith('#')); } catch { return []; } };
    if (fs.existsSync(path.join(this.root, '.git'))) return read(path.join(this.root, '.git', 'info', 'exclude'));
    for (let d = path.dirname(this.root), n = 0; n < 8; n++) { const l = read(path.join(d, '.gitignore')).filter(x => !/\/./.test(x.replace(/^!/, '')) && !x.startsWith('!')); if (fs.existsSync(path.join(d, '.git'))) return [...out, ...l]; out.push(...l); if (d === path.dirname(d)) break; d = path.dirname(d); }
    return [];
  }
  // 폴더의 지금 모습을 나무로 적는다. 잠겨서 읽지 못한 파일은 건너뛴다.
  async tree(id) { const at = id ? path.join(this.dir, id) : this.root, o = { index: this.index(id ?? '_0'), tree: at, cwd: at }; await this.git(['add', '-A', '--ignore-errors'], { ...o, ok: [0, 1] }); return this.git(['write-tree'], o); }
  async commit(tree) { return this.git(['commit-tree', tree, '-m', 'base']); }
  // 두 나무에서 달라진 파일. sum이면 더하고 뺀 줄 수도 센다.
  async delta(a, b, sum) {
    if (a === b) return []; const l = (await this.git(['diff-tree', '-r', '-z', '--raw', ...(sum ? ['--numstat'] : []), '--no-renames', '--abbrev=40', a, b])).split('\0'), out = []; let i = 0;
    for (; l[i]?.startsWith(':'); i += 2) { const [m1, m2, s1, s2] = l[i].slice(1).split(' '); if ([m1, m2].includes(GITLINK)) continue; out.push({ file: l[i + 1], old: s1 === NONE ? null : { mode: m1, sha: s1 }, now: s2 === NONE ? null : { mode: m2, sha: s2 } }); }
    const at = new Map(out.map(x => [x.file, x])); for (; i < l.length; i++) { const [p, m, f] = l[i].split('\t'), x = at.get(f); if (x) Object.assign(x, { plus: +p || 0, minus: +m || 0, bin: p === '-' }); }
    return out;
  }
  // 나무에서 몇 파일만 바꾼 새 나무. to: [파일, { mode, sha } 또는 null]
  async graft(tree, to) {
    if (!to.length) return tree; const o = { index: path.join(this.git0, 'graft.index'), tree: this.root }; fs.rmSync(o.index, { force: true });
    await this.git(['read-tree', tree], o); await this.git(['update-index', '-z', '--index-info'], { ...o, input: to.map(([f, e]) => (e ? `${e.mode} ${e.sha} 0\t${f}\0` : `0 ${NONE} 0\t${f}\0`)).join('') });
    return this.git(['write-tree'], o);
  }
  async blobs(shas) {
    const want = [...new Set(shas)], out = new Map(); if (!want.length) return out;
    const b = await this.git(['cat-file', '--batch'], { raw: true, input: `${want.join('\n')}\n` });
    for (let i = 0; i < b.length;) { const n = b.indexOf(10, i), [sha, kind, size] = b.toString('latin1', i, n).split(' '); i = n + 1; if (kind !== 'blob') continue; out.set(sha, b.subarray(i, i + +size)); i += +size + 1; }
    return out;
  }
  // 파일을 쓴다. 바로 가기를 따라 폴더 밖으로 나가는 자리에는 쓰지 않는다.
  set(files, file, entry, body) {
    const at = files.inside(file); if (!at || at.rel !== file) return false;
    if (!entry) { fs.rmSync(at.abs, { force: true }); for (let d = path.dirname(at.abs); d !== files.root && d.startsWith(files.root); d = path.dirname(d)) try { fs.rmdirSync(d); } catch { break; } return true; }
    fs.mkdirSync(path.dirname(at.abs), { recursive: true }); fs.writeFileSync(at.abs, body); if (!WIN && entry.mode === '100755') fs.chmodSync(at.abs, 0o755); return true;
  }
  // 사본의 Git이 합치지 않은 변경만 보이게 기준을 옮긴다. 사본에서 git을 부를 때만 한다.
  async aim(id) { if (this.who[id].aim === this.who[id].base) return; this.who[id].aim = this.who[id].base; const at = path.join(this.dir, id), c = await this.commit(this.who[id].base); await new Promise(ok => { const p = spawn(GIT, ['reset', '-q', c], { cwd: at, windowsHide: true, env: env0(), stdio: 'ignore', timeout: 300_000 }); p.on('error', ok); p.on('close', ok); }); }

  // ---- 사본 만들기와 맞추기
  open(id) {
    return this.turn(async () => {
      if (this.eyes.has(id)) return this.eyes.get(id); if (!canCopy()) throw new Error('git'); if (this.full) throw new Error('full');
      await this.born(); const at = path.join(this.dir, id), base = await this.tree(), c = await this.commit(base);
      if (fs.existsSync(at)) this.erase(id); await this.git(['worktree', 'add', '-q', '-f', '--detach', at, c]);
      try { fs.copyFileSync(path.join(this.git0, 'worktrees', id, 'index'), this.index(id)); } catch {}
      this.who[id] = { base, aim: base, used: Date.now(), files: [] }; this.keep(); const f = new Files(at, '', true); await f.scan(); this.eyes.set(id, f); return f;
    });
  }
  // 새 일을 시작할 때 원본에서 바뀐 것을 사본에 가져온다. 사본에서 고친 파일은 건드리지 않고 합칠 때 맞춘다.
  begin(id, keeps = true) {
    if (!this.eyes.has(id)) return null;
    return this.turn(async () => {
      const w = this.who[id], [now, t] = await Promise.all([this.tree(), this.tree(id)]); if (now === w.base && (keeps || t === w.base)) { w.used = Date.now(); return this.keep(); }
      const [mine, up] = await Promise.all([this.delta(w.base, t), this.delta(w.base, now)]), held = new Map(keeps ? mine.map(x => [x.file, x]) : []);
      const take = [...up.filter(x => !held.has(x.file)), ...(keeps ? [] : mine.filter(x => !up.some(y => y.file === x.file)).map(x => ({ file: x.file, now: x.old })))], met = up.filter(x => held.has(x.file) && held.get(x.file).now?.sha === x.now?.sha);
      w.used = Date.now(); if (!take.length && !met.length) return this.keep();
      const body = await this.blobs(take.filter(x => x.now).map(x => x.now.sha)); for (const x of take) this.set(this.eyes.get(id), x.file, x.now, body.get(x.now?.sha));
      w.base = await this.graft(w.base, [...take, ...met].map(x => [x.file, x.now])); this.keep(); await this.eyes.get(id).scan();
    });
  }
  // 받아 둔 부품은 원본의 것을 이어 쓴다. 설치하거나 지우는 명령 앞에서는 떼어 원본의 것이 바뀌지 않게 한다.
  async link(id, on) {
    const at = path.join(this.dir, id), w = this.who[id];
    if (!on) { for (const l of w.links ?? []) if (isLink(path.join(at, l))) gone(path.join(at, l)); w.links = []; return; }
    const dirs = new Set(['']); for (const f of this.eyes.get(id).list()) if (/(^|\/)(package\.json|pyproject\.toml|requirements\.txt)$/.test(f.file) && f.file.split('/').length < 5) dirs.add(path.posix.dirname(f.file).replace(/^\.$/, ''));
    const links = []; for (const d of dirs) for (const n of DEPS) { const rel = d ? `${d}/${n}` : n, from = path.join(this.root, rel), to = path.join(at, rel); let s; try { s = fs.lstatSync(from); } catch {} if (!s?.isDirectory()) continue; if (isLink(to)) { let same = false; try { same = path.resolve(fs.readlinkSync(to)) === path.resolve(from); } catch {} if (same) { links.push(rel); continue; } gone(to); } if (fs.existsSync(to) || !fs.existsSync(path.dirname(to))) continue; try { fs.symlinkSync(from, to, WIN ? 'junction' : 'dir'); links.push(rel); } catch {} }
    w.links = links;
  }
  // 합치지 않은 변경을 다시 센다
  look(id) { return this.eyes.has(id) ? this.turn(() => this.count(id)) : Promise.resolve([]); }
  async count(id) {
    const w = this.who[id], was = JSON.stringify(w.files), now = await this.tree(id); if (w.seen === `${w.base}${now}`) return w.files;
    const l = await this.delta(w.base, now, true); w.seen = `${w.base}${now}`; const old = new Map((w.files ?? []).map(f => [f.file, f]));
    w.files = l.map(x => { const id1 = `${x.old?.sha.slice(0, 8)}${x.now?.sha.slice(0, 8)}`; return { file: x.file, id: id1, plus: x.plus ?? 0, minus: x.minus ?? 0, ...(!x.old && { made: true }), ...(!x.now && { gone: true }), ...(x.bin && { bin: true }), ...([x.old?.mode, x.now?.mode].includes(LINK) && { link: true }), ...(old.get(x.file)?.id === id1 && old.get(x.file).clash && { clash: true }) }; });
    if (w.marks?.length) { w.marks = w.marks.filter(f => l.some(x => x.file === f && x.now) && torn(this.body1(id, f))); for (const f of w.files) if (w.marks.includes(f.file)) f.clash = true; }
    w.used = Date.now(); if (JSON.stringify(w.files) !== was) { this.keep(); await this.eyes.get(id).scan(); this.tell(); } return w.files;
  }
  body1(id, file) { const at = this.eyes.get(id).inside(file); try { return at && fs.readFileSync(at.abs); } catch { return null; } }
  // 한 파일의 바뀐 줄
  delta1(id, file) {
    return this.turn(async () => {
      const x = (await this.delta(this.who[id].base, await this.tree(id))).find(y => y.file === file); if (!x) return null; const b = await this.blobs([x.old?.sha, x.now?.sha].filter(Boolean)), a = text(x.old ? b.get(x.old.sha) : null), c = text(x.now ? b.get(x.now.sha) : null);
      return a === undefined || c === undefined ? null : diff(a, c);
    });
  }

  // ---- 원본에 합치기
  // 셋을 줄 단위로 합친다. hit면 겹친 곳이 있고, 그 자리를 표시한 글이 들어 있다.
  async blend(ours, was, theirs) {
    const names = [tr`원본`, tr`이전`, tr`사본`];
    const d = path.join(this.git0, `m-${randomUUID()}`); fs.mkdirSync(d);
    try {
      for (const [n, b] of [['a', ours], ['b', was], ['c', theirs]]) fs.writeFileSync(path.join(d, n), b);
      const body = await this.git(['merge-file', '-p', ...names.flatMap(n => ['-L', n]), ...['a', 'b', 'c'].map(n => path.join(d, n))], { raw: true, ok: [...Array(128).keys()] }); // 겹친 곳의 수로 끝난다
      return { hit: body.code > 0, body };
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
  }
  async hash(body) { return this.git(['hash-object', '-w', '--stdin', '--no-filters'], { input: body }); }

  // 사본에서 바뀐 것과 그사이 원본에서 바뀐 것
  async both(id) { const { base } = this.who[id], [a, b] = await Promise.all([this.tree(id), this.tree()]), [mine, up] = await Promise.all([this.delta(base, a), this.delta(base, b)]); return { mine, up: new Map(up.map(x => [x.file, x])) }; }
  // 고른 파일을 원본에 쓴다. 원본도 그사이 바뀌었으면 줄 단위로 합치고, 겹치면 두고 알린다.
  merge(id, picked) {
    return this.turn(async () => {
      const w = this.who[id], want = new Set(picked), { mine: all, up } = await this.both(id), mine = all.filter(x => want.has(x.file) && x.now?.mode !== LINK && x.old?.mode !== LINK);
      const body = await this.blobs(mine.flatMap(x => [x.old?.sha, x.now?.sha, up.get(x.file)?.now?.sha]).filter(Boolean)), get = e => (e ? body.get(e.sha) : null), done = [], clash = [], saved = [], graft = [];
      for (const x of mine) {
        const u = up.get(x.file), here = u ? u.now : x.old; let next = x.now, out = get(x.now);
        if (torn(out) && !torn(get(x.old))) { clash.push(x.file); w.marks = [...new Set([...w.marks ?? [], x.file])]; continue; } // 겹친 자리의 표시가 남아 있다
        if (u && u.now?.sha !== x.now?.sha) {
          const [a, b, c] = [get(u.now), get(x.old), get(x.now)], ok = a && c && text(a) !== undefined && text(c) !== undefined && (!b || text(b) !== undefined) ? await this.blend(a, b ?? Buffer.alloc(0), c) : { hit: true };
          if (ok.hit) { clash.push(x.file); continue; } out = ok.body; next = { mode: x.now.mode, sha: await this.hash(out) };
        }
        const at = this.files0.inside(x.file); let was = null; try { was = at && fs.readFileSync(at.abs); } catch {}
        if (!at || at.rel !== x.file || (was === null ? !!here : !here || !was.equals(get(here)))) { clash.push(x.file); continue; } // 읽은 뒤에 또 바뀌었다
        if (here?.sha !== next?.sha) { try { this.set(this.files0, x.file, next, out); } catch { clash.push(x.file); continue; } saved.push([x.file, was, next ? out : null]); }
        if (next?.sha !== x.now?.sha) this.set(this.eyes.get(id), x.file, next, out);
        graft.push([x.file, next]); done.push(x.file);
      }
      w.base = await this.graft(w.base, graft); for (const f of w.files ?? []) if (want.has(f.file)) f.clash = clash.includes(f.file) || undefined; const changes = this.files0.recordAll(id, saved);
      const list = await this.count(id); for (const f of list) if (clash.includes(f.file)) f.clash = true; this.keep(); this.tell(); return { done, clash, changes };
    });
  }
  // 겹친 파일을 사본에서 정리할 수 있게 원본의 내용을 함께 적어 둔다. 표시할 수 없는 파일은 이름만 돌려준다.
  mark(id, files) {
    return this.turn(async () => {
      const w = this.who[id], want = new Set(files), { mine: all, up } = await this.both(id), mine = all.filter(x => want.has(x.file)), body = await this.blobs(mine.flatMap(x => [x.old?.sha, x.now?.sha, up.get(x.file)?.now?.sha]).filter(Boolean)), marked = [], bare = [], graft = [];
      for (const x of mine) { if (w.marks?.includes(x.file) && torn(this.body1(id, x.file))) { marked.push(x.file); continue; } const u = up.get(x.file); if (!u) continue; const a = u.now && body.get(u.now.sha), b = x.old ? body.get(x.old.sha) : Buffer.alloc(0), c = x.now && body.get(x.now.sha); graft.push([x.file, u.now]);
        if (a && c && [a, b, c].every(t => text(t) !== undefined)) { const r = await this.blend(a, b, c); this.set(this.eyes.get(id), x.file, x.now, r.body); marked.push(x.file); } else bare.push(x.file); }
      w.marks = [...new Set([...w.marks ?? [], ...marked])]; w.base = await this.graft(w.base, graft); await this.count(id); this.tell(); return { marked, bare };
    });
  }
  // 고른 변경을 버린다. 되돌릴 수 있게 버리기 전의 모습을 적어 둔다.
  drop(id, picked) {
    return this.turn(async () => {
      const w = this.who[id], want = new Set(picked), t = await this.tree(id), l = (await this.delta(w.base, t)).filter(x => want.has(x.file)), body = await this.blobs(l.filter(x => x.old).map(x => x.old.sha)), undo = randomUUID();
      this.undo.set(undo, { id, l }); if (this.undo.size > 20) this.undo.delete(this.undo.keys().next().value);
      for (const x of l) this.set(this.eyes.get(id), x.file, x.old, body.get(x.old?.sha)); await this.count(id); this.tell(); return { undo, n: l.length };
    });
  }
  undrop(undo) {
    const u = this.undo.get(undo); if (!u || !this.eyes.has(u.id)) return null; this.undo.delete(undo);
    return this.turn(async () => { const body = await this.blobs(u.l.filter(x => x.now).map(x => x.now.sha)); for (const x of u.l) this.set(this.eyes.get(u.id), x.file, x.now, body.get(x.now?.sha)); await this.count(u.id); this.tell(); });
  }
  // 승인받아 원본에 바로 저장할 글을 사본의 다른 변경과 맞춘다. now: 원본의 지금 글. 겹치면 사본에 표시해 두고 null을 돌려준다.
  fold(id, file, after) {
    return this.turn(async () => {
      const w = this.who[id], here = this.files0.read(file), x = (await this.delta(w.base, await this.tree())).find(y => y.file === file); if (!x) return { before: here, after };
      const e = x.old, b = e ? (await this.blobs([e.sha])).get(e.sha) : Buffer.alloc(0), r = here === null ? { hit: true, body: Buffer.from(after) } : await this.blend(Buffer.from(here), b, Buffer.from(after));
      if (!r.hit) return { before: here, after: r.body.toString('utf8') };
      this.set(this.eyes.get(id), file, { mode: '100644' }, r.body); w.base = await this.graft(w.base, [[file, x.now]]); await this.count(id); return null;
    });
  }
  // 원본에 저장한 글을 사본에도 적고 기준을 맞춘다
  settle(id, file, after) { return this.turn(async () => { const w = this.who[id]; this.set(this.eyes.get(id), file, { mode: '100644' }, Buffer.from(after)); const e = (await this.git(['ls-tree', '-z', await this.tree(id), '--', file])).match(/^(\d+) blob ([\da-f]{40})/); if (e) w.base = await this.graft(w.base, [[file, { mode: e[1], sha: e[2] }]]); await this.count(id); }); }

  // ---- 치우기. 합치지 않은 변경이 있으면 두고, 오래 쓰지 않은 사본만 치운다.
  // 프로젝트를 아주 지울 때. 합치지 않은 변경도 함께 없어진다.
  end() { for (const id of Object.keys(this.who)) this.erase(id); fs.rmSync(this.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  erase(id) { const at = path.join(this.dir, id); for (const l of new Set([...(this.who[id]?.links ?? []), ...DEPS])) if (isLink(path.join(at, l))) gone(path.join(at, l)); fs.rmSync(at, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); fs.rmSync(this.index(id), { force: true }); fs.rmSync(path.join(this.git0, 'worktrees', id), { recursive: true, force: true }); }
  tidy(busy = () => false) {
    if (!Object.keys(this.who).length && !fs.existsSync(this.git0)) return null;
    return this.turn(async () => {
      for (const [id, w] of Object.entries(this.who)) { if (busy(id) || Date.now() - w.used < REST || (await this.count(id)).length) continue; this.eyes.delete(id); delete this.who[id]; this.erase(id); }
      if (Object.keys(this.who).length) return this.keep(); fs.rmSync(this.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    });
  }
}
