// 방이 일할 폴더를 고른다. 시스템 폴더, 비밀이 든 폴더, 드라이브 전체는 고를 수 없다.
import { tr, place } from '../public/lang.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { GIT } from './setup.js';

const win = process.platform === 'win32', home = os.homedir(), low = p => (win ? p.toLowerCase() : p);
export const within = (p, root) => { const r = path.relative(low(root), low(p)); return !r || (!r.startsWith('..') && !path.isAbsolute(r)); };
const env = process.env, CLOSED = (win ? [env.SystemRoot, env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramData, path.join(home, 'AppData'), 'C:\\$Recycle.Bin'] : ['/System', '/Library', '/usr', '/bin', '/sbin', '/etc', '/private', '/var', path.join(home, 'Library')]).filter(Boolean);
const TEMP = (() => { try { return fs.realpathSync.native(os.tmpdir()); } catch { return os.tmpdir(); } })();
const dot = p => p.split(/[\\/]/).some(x => x.startsWith('.') || x.startsWith('$'));

// 고를 수 있으면 { dir }, 아니면 { error }
// top: 드라이브와 사용자 폴더도 받는다. 그 안에 새 폴더를 만들 때 쓴다.
export function check(dir, own, top = false) {
  let real;
  try { real = fs.realpathSync.native(path.resolve(String(dir))); if (!fs.statSync(real).isDirectory()) throw 0; } catch { return { error: tr`폴더를 찾지 못했습니다.` }; }
  if (!(top && (path.dirname(real) === real || low(real) === low(home))) && (path.dirname(real) === real || low(real) === low(home) || within(home, real))) return { error: tr`더 안쪽 폴더를 고르세요.` };
  if (dot(real) || (CLOSED.some(c => within(real, c)) && !within(real, TEMP)) || own.some(c => within(real, c) || within(c, real))) return { error: tr`이 폴더는 연결할 수 없습니다.` };
  return { dir: real };
}
// 한 단계씩 열어 보기. 맨 위에서는 드라이브와 자주 쓰는 폴더를 보인다.
export function browse(dir) {
  if (!dir) {
    const drives = win ? 'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(d => `${d}:\\`).filter(d => fs.existsSync(d)) : ['/'];
    return { dir: '', up: null, list: [...['Desktop', 'Documents', 'Downloads'].map(n => path.join(home, n)).filter(d => fs.existsSync(d)), ...(win ? drives : [home])].map(d => ({ dir: d, name: path.basename(d) || d.replace(/\\$/, '') })) };
  }
  const at = path.resolve(String(dir));
  let list = [];
  try { list = fs.readdirSync(at, { withFileTypes: true }).filter(e => e.isDirectory() && !dot(e.name) && !CLOSED.some(c => within(path.join(at, e.name), c))).map(e => ({ dir: path.join(at, e.name), name: e.name })).sort((a, b) => a.name.localeCompare(b.name, place, { numeric: true })).slice(0, 400); } catch { return { dir: at, up: path.dirname(at), list: [], error: tr`열 수 없는 폴더입니다.` }; }
  return { dir: at, up: path.dirname(at) === at ? '' : path.dirname(at), list };
}
// 폴더의 지침 파일과 Git 상태. 읽기만 한다.
const GUIDES = ['AGENTS.md', 'CLAUDE.md', 'README.md'];
export const guides = dir => GUIDES.filter(f => fs.existsSync(path.join(dir, f)));
export function git(dir) {
  return new Promise(done => execFile(GIT, ['-C', dir, '-c', 'core.quotepath=false', 'status', '--porcelain=v1', '-b'], { windowsHide: true, timeout: 8000, maxBuffer: 1 << 24, env: { ...env, GIT_OPTIONAL_LOCKS: '0' } }, (e, out) => {
    if (e) return done(null);
    const [head, ...rest] = out.split('\n').filter(Boolean);
    done({ branch: head.replace(/^## (No commits yet on )?/, '').split('...')[0], ahead: +(head.match(/ahead (\d+)/)?.[1] ?? 0), behind: +(head.match(/behind (\d+)/)?.[1] ?? 0), dirty: rest.length });
  }));
}
