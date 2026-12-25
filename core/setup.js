// 이 컴퓨터에서만 쓰는 설정. AI 연결과 고른 설정을 data/setup.json에 두고, 대화와 마찬가지로 밖으로 내보내지 않는다.
// company: 회사 이름. key, links: 넣은 키와 주소. own: 이 컴퓨터에 이미 되어 있는 로그인을 쓴다. likes: 설정 화면에서 고른 것.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const app = path.dirname(path.dirname(fileURLToPath(import.meta.url))); // 앱의 맨 위 폴더
export const data = process.env.TAVEUNI_DATA || path.join(app, 'data');
const file = path.join(data, 'setup.json');
fs.mkdirSync(data, { recursive: true });

export const setup = {};
try { Object.assign(setup, JSON.parse(fs.readFileSync(file, 'utf8'))); } catch {}
export function save(more) {
  Object.assign(setup, more);
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(setup), { mode: 0o600 });
  fs.renameSync(`${file}.tmp`, file);
}

// ---- 고르는 설정. 처음 값(v)과 받아 주는 값(ok)을 한곳에 적는다.
const on = v => ({ v, ok: x => typeof x === 'boolean' }), of = (l, v = l[0]) => ({ v, ok: x => l.includes(x) }), text = n => ({ v: '', ok: x => typeof x === 'string' && x.length <= n }), some = (l, v = l) => ({ v, ok: x => Array.isArray(x) && new Set(x).size === x.length && x.every(y => l.includes(y)) });
export const LANGS = ['en', 'ko', 'ja', 'zh', 'es', 'fr', 'de', 'pt'];
// 한 주의 시작은 그 지역의 달력을 따른다. 7은 일요일이다.
const here = new Intl.Locale(process.env.TAVEUNI_LANG || Intl.DateTimeFormat().resolvedOptions().locale), day1 = ((here.getWeekInfo?.() ?? here.weekInfo)?.firstDay ?? 7) % 7;
const LIKES = {
  lang: of(['', ...LANGS]), zoom: of([100, 80, 90, 110, 125, 150]), enter: of(['enter', 'mod']), company: text(60), me: text(20),
  ring: on(true), ask: on(true), quiet: { v: '', ok: x => x === '' || /^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/.test(x) },
  widget: on(false), parts: some(['cal', 'todo', 'memo', 'pc', 'work'], ['cal', 'todo', 'memo']), span: of(['m', 's', 'l']), glass: of([100, 90, 75, 60]),
  roll: on(false), roof: of(['desk', 'top']), size: of(['m', 's', 'l']), hot: of(['', 'ctrl+alt+space', 'alt+space', 'ctrl+shift+space']),
  week: { ...of([0, 1, 6]), v: [0, 1, 6].includes(day1) ? day1 : 0 }, lunar: on(false), secal: on(false), update: of(['tell', 'auto', 'off']),
};
export const like = k => { const x = k === 'company' ? setup.company : setup.likes?.[k]; return x !== undefined && LIKES[k].ok(x) ? x : LIKES[k].v; };
export const likes = () => Object.fromEntries(Object.keys(LIKES).map(k => [k, like(k)]));
export function prefer(k, v) {
  if (!Object.hasOwn(LIKES, k)) return false;
  if (k === 'company' || k === 'me') v = String(v ?? '').replace(/[<>\n\r]/g, '').trim();
  if (!LIKES[k].ok(v)) return false;
  save(k === 'company' ? { company: v } : { likes: { ...setup.likes, [k]: v } });
  return true;
}

// 맥에서 개발자 도구 없이 git을 부르면 설치 창이 뜬다. 그럴 때는 git이 없는 것으로 본다.
export const GIT = process.platform !== 'darwin' ? 'git'
  : ['/opt/homebrew/bin/git', '/usr/local/bin/git'].find(f => fs.existsSync(f)) ?? (spawnSync('xcode-select', ['-p']).status === 0 ? 'git' : 'no-git');
