// 이 컴퓨터에서만 쓰는 설정. 회사 이름과 AI 연결을 data/setup.json에 두고, 대화와 마찬가지로 밖으로 내보내지 않는다.
// company: 회사 이름. key: API 키. own: 이 컴퓨터에 이미 되어 있는 로그인을 쓴다.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const app = path.dirname(fileURLToPath(import.meta.url));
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

// 맥에서 개발자 도구 없이 git을 부르면 설치 창이 뜬다. 그럴 때는 git이 없는 것으로 본다.
export const GIT = process.platform !== 'darwin' ? 'git'
  : ['/opt/homebrew/bin/git', '/usr/local/bin/git'].find(f => fs.existsSync(f)) ?? (spawnSync('xcode-select', ['-p']).status === 0 ? 'git' : 'no-git');
