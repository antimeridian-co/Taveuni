// 이 컴퓨터에 Codex가 있으면 남은 한도를 물어본다. OpenAI가 공개한 통로(codex app-server)만 쓰고, 로그인 파일은 보지 않는다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Line, KEYS } from './acp.js';

const win = process.platform === 'win32', KEEP = 5 * 60_000;
// 띄울 파일과 인자. npm으로 깐 것은 cmd 창을 거치지 않고 바로 연다.
export function find(dirs = [...(process.env.PATH ?? '').split(path.delimiter), ...(win ? [] : ['/opt/homebrew/bin', '/usr/local/bin', path.join(os.homedir(), '.local/bin')])]) {
  for (const d of dirs.filter(path.isAbsolute)) {
    const exe = path.join(d, win ? 'codex.exe' : 'codex'), js = path.join(d, 'node_modules/@openai/codex/bin/codex.js');
    if (win && fs.existsSync(js)) return [process.execPath, [js]];
    if (fs.existsSync(exe)) return [exe, []];
  }
  return null;
}
// 한도는 기간의 길이로 가린다. 어느 칸에 어느 기간이 오는지는 요금제마다 다르다.
export function read(r) {
  const of = min => { const w = [r?.primary, r?.secondary].find(w => w?.windowDurationMins === min); return w && Number.isFinite(w.usedPercent) ? { used: Math.round(w.usedPercent), resets: w.resetsAt ? w.resetsAt * 1000 : null } : null; };
  const five = of(300), week = of(10080);
  return five || week ? { by: 'Codex', five, week } : null;
}
let was, asking;
export async function left() {
  if (was && Date.now() - was.at < KEEP) return was.left;
  return asking ??= (async () => {
    const p = find(); if (!p) return null;
    const line = new Line(p[0], [...p[1], 'app-server'], os.tmpdir(), Object.fromEntries(Object.entries(process.env).filter(([k]) => !KEYS.test(k))));
    try {
      await line.call('initialize', { clientInfo: { name: 'taveuni', title: 'Taveuni', version: '1' } }, 15_000); line.note('initialized');
      return read((await line.call('account/rateLimits/read', undefined, 15_000)).rateLimits);
    } catch { return null; } finally { line.end(); }
  })().then(left => { was = { left, at: Date.now() }; return left; }).finally(() => { asking = null; });
}
