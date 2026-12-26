// 이 컴퓨터에서만 쓰는 설정. AI 연결과 고른 설정을 data/setup.json에 두고, 대화와 마찬가지로 밖으로 내보내지 않는다.
// company: 회사 이름. key, links: 넣은 키와 주소. own: 이 컴퓨터에 이미 되어 있는 로그인을 쓴다. likes: 설정 화면에서 고른 것.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { app, data, local } from './spot.js';

export { app, data, local };
const file = path.join(data, 'setup.json');
fs.mkdirSync(data, { recursive: true });

export const setup = {};
export const newborn = !fs.existsSync(file) && !fs.existsSync(path.join(data, 'home', 'room.json')); // 이 컴퓨터에서 처음 켰다
try { Object.assign(setup, JSON.parse(fs.readFileSync(file, 'utf8'))); } catch {}
export function save(more) {
  Object.assign(setup, more);
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(setup), { mode: 0o600 });
  fs.renameSync(`${file}.tmp`, file);
}

// ---- 고르는 설정. 처음 값(v)과 받아 주는 값(ok)을 한곳에 적는다.
const on = v => ({ v, ok: x => typeof x === 'boolean' }), of = (l, v = l[0]) => ({ v, ok: x => l.includes(x) }), text = n => ({ v: '', ok: x => typeof x === 'string' && x.length <= n }), some = (l, v = l) => ({ v, ok: x => Array.isArray(x) && new Set(x).size === x.length && x.every(y => l.includes(y)) });
const clock = { v: '', ok: x => x === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(x) };
// 내 비서 화면. list는 보일 칸과 자리(l 왼쪽, r 오른쪽, w 전체 폭), back은 바탕(색이나 사진), face는 캐릭터 크기, mid는 가운데 놓기
const BLOCKS = ['days', 'todo', 'sess', 'pc', 'memo', 'works'], HOME = { list: [['days', 'l'], ['pc', 'l'], ['todo', 'r'], ['sess', 'r'], ['works', 'w']], back: '', pic: '', face: 'm', mid: false };
const home = x => !!x && Array.isArray(x.list) && new Set(x.list.map(b => b?.[0])).size === x.list.length && x.list.every(b => Array.isArray(b) && b.length === 2 && BLOCKS.includes(b[0]) && ['l', 'r', 'w'].includes(b[1]))
  && /^(|pic|#[\da-f]{6})$/.test(x.back) && /^(|[\da-f]{12})$/.test(x.pic) && ['', 's', 'm', 'l'].includes(x.face) && typeof x.mid === 'boolean' && (x.back !== 'pic' || !!x.pic);
// 비서가 먼저 보내는 메시지의 내용. 하루 시작, 일정 전, 승인과 답변, 오늘까지인 일, 지난 대화, 하루 마무리
export const AHEADS = ['day', 'soon', 'wait', 'todo', 'talk', 'night'];
export const LANGS = ['en', 'ko', 'ja', 'zh', 'es', 'fr', 'de', 'pt'];
// 한 주의 시작은 그 지역의 달력을 따른다. 7은 일요일이다.
const here = new Intl.Locale(process.env.TAVEUNI_LANG || Intl.DateTimeFormat().resolvedOptions().locale), day1 = ((here.getWeekInfo?.() ?? here.weekInfo)?.firstDay ?? 7) % 7;
const LIKES = {
  lang: of(['', ...LANGS]), zoom: of([100, 80, 90, 110, 125, 150]), enter: of(['enter', 'mod']), company: text(60), me: text(20),
  ring: on(true), ask: on(true), quiet: { v: '', ok: x => x === '' || /^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/.test(x) },
  widget: on(false), parts: some(['cal', 'todo', 'memo', 'pc', 'work'], ['cal', 'todo', 'memo']), span: of(['m', 's', 'l']), glass: of([100, 90, 75, 60]),
  icon: of(['glass', 'flat', 'one']), icont: of(['rice', 'rainbow', 'jeung']), // 앱 아이콘. 유리구슬일 때와 떡일 때 고른 것을 따로 둔다
  roll: on(false), roof: of(['desk', 'top']), size: of(['m', 's', 'l']), hot: of(['', 'ctrl+alt+space', 'alt+space', 'ctrl+shift+space']),
  week: { ...of([0, 1, 6]), v: [0, 1, 6].includes(day1) ? day1 : 0 }, lunar: on(false), secal: on(false),
  tone: of(['polite', 'plain']), long: of(['m', 's', 'l']), brief: of(['m', 's', '']), topic: some(['wait', 'todo', 'cal', 'pc'], ['wait', 'todo', 'pc']), hand: some(['pass', 'note', 'pc']), morning: clock,
  ahead: of(['', 's', 'm', 'l']), aheads: some(AHEADS, ['soon', 'wait']), wake: { v: '08:00', ok: x => x !== '' && clock.ok(x) }, rest: { v: '21:00', ok: x => x !== '' && clock.ok(x) }, home: { v: HOME, ok: home },
  read: on(false), ear: text(20), mouth: text(20), voice: text(120), voice1: text(40), rate: of([1, .8, 1.2, 1.5]),
  update: of(['tell', 'auto', 'off']),
};
export const like = k => { const x = k === 'company' ? setup.company : setup.likes?.[k]; return x !== undefined && LIKES[k].ok(x) ? x : LIKES[k].v; };
export const likes = () => Object.fromEntries(Object.keys(LIKES).map(k => [k, like(k)]));
export function prefer(k, v) {
  if (!Object.hasOwn(LIKES, k)) return false;
  if (k === 'company' || k === 'me') v = String(v ?? '').replace(/[<>\n\r]/g, '').trim();
  if (k === 'home' && v) v = Object.fromEntries(Object.keys(HOME).map(x => [x, x === 'pic' ? like('home').pic : v[x]])); // 사진은 올릴 때만 바뀐다
  if (!LIKES[k].ok(v)) return false;
  save(k === 'company' ? { company: v } : { likes: { ...setup.likes, [k]: v } });
  return true;
}

// 내 비서의 바탕 사진. 이 컴퓨터에만 두고, 바꾸면 앞의 것은 지운다.
const photo = id => path.join(data, 'home', `back-${id}.jpg`);
export const backOf = id => { try { return fs.readFileSync(photo(id)); } catch { return null; } };
export function backdrop(buf) {
  const h = like('home'), pic = buf ? createHash('sha256').update(buf).digest('hex').slice(0, 12) : '';
  if (buf) { if (buf[0] !== 0xff || buf[1] !== 0xd8) return false; fs.mkdirSync(path.join(data, 'home'), { recursive: true }); fs.writeFileSync(photo(pic), buf); }
  save({ likes: { ...setup.likes, home: { ...h, pic, back: pic ? 'pic' : h.back === 'pic' ? '' : h.back } } });
  if (h.pic && h.pic !== pic) fs.rmSync(photo(h.pic), { force: true });
  return true;
}

// 맥에서 개발자 도구 없이 git을 부르면 설치 창이 뜬다. 그럴 때는 git이 없는 것으로 본다.
// 윈도우의 cmd\git.exe는 본체를 한 번 더 띄우므로 본체를 바로 부른다.
const direct = () => { for (const d of (process.env.PATH ?? process.env.Path ?? '').split(';')) if (/[\\/]cmd[\\/]?$/i.test(d) && fs.existsSync(path.join(d, 'git.exe'))) { const f = ['mingw64', 'clangarm64', 'mingw32'].map(x => path.join(d, '..', x, 'bin', 'git.exe')).find(x => fs.existsSync(x)); if (f) return f; } return 'git'; };
export const GIT = process.platform === 'win32' ? direct() : process.platform !== 'darwin' ? 'git'
  : ['/opt/homebrew/bin/git', '/usr/local/bin/git'].find(f => fs.existsSync(f)) ?? (spawnSync('xcode-select', ['-p']).status === 0 ? 'git' : 'no-git');
