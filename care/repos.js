// 프로젝트의 Git 상태를 읽기만 한다. 어떤 명령도 폴더를 바꾸지 않고, 프로젝트 안의 설정이 다른 프로그램을 부르지 못하게 한다.
import path from 'node:path';
import { execFile } from 'node:child_process';
import { GIT } from '../core/setup.js';

const git = (at, ...a) => new Promise(r => execFile(GIT, ['--no-optional-locks', '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-C', at, ...a], { windowsHide: true, timeout: 20_000, maxBuffer: 1 << 25, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }, (e, o) => r(e ? null : String(o))));
async function one(at) {
  const s = await git(at, 'status', '--porcelain=v2', '--branch'); if (s === null) return null;
  const l = s.split('\n'), pick = k => l.find(x => x.startsWith(`# branch.${k} `))?.slice(k.length + 10) ?? '', [remote, last, ahead] = await Promise.all([git(at, 'remote'), git(at, 'log', '-1', '--format=%ct'), git(at, 'rev-list', '--count', '--branches', '--not', '--remotes')]);
  return { p: at, name: path.basename(at), branch: pick('head'), dirty: l.filter(x => x && x[0] !== '#').length, remote: !!remote?.trim(), ahead: +(ahead ?? 0), at: +(last ?? 0) * 1000 };
}
export async function look(list) {
  const out = [], q = [...list]; await Promise.all([1, 2, 3, 4, 5].map(async () => { while (q.length) { const r = await one(q.shift()); if (r) out.push(r); } }));
  return out.sort((a, b) => b.at - a.at);
}
