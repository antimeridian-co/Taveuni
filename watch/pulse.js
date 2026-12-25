// 위젯에 보일 컴퓨터의 상태. 재는 프로그램을 띄우지 않고 가볍게 읽는다.
import os from 'node:os';
import fs from 'node:fs';
import { execFile } from 'node:child_process';

const sum = () => os.cpus().reduce((a, c) => { const t = Object.values(c.times).reduce((x, y) => x + y, 0); return [a[0] + t - c.times.idle, a[1] + t]; }, [0, 0]);
let was = sum();
const used = () => process.platform !== 'darwin' ? Promise.resolve(os.totalmem() - os.freemem()) : new Promise(ok => execFile('/usr/bin/vm_stat', (e, s) => {
  if (e) return ok(os.totalmem() - os.freemem());
  const page = +(s.match(/page size of (\d+)/)?.[1] ?? 16384), n = k => +(s.match(new RegExp(`${k}:\\s+(\\d+)`))?.[1] ?? 0); ok((n('Pages active') + n('Pages wired down') + n('Pages occupied by compressor')) * page);
}));
export async function pulse() {
  const now = sum(), cpu = Math.max(0, Math.min(100, (now[0] - was[0]) / Math.max(1, now[1] - was[1]) * 100)); was = now;
  let disk = null; try { const s = fs.statfsSync(process.platform === 'win32' ? `${process.env.SystemDrive || 'C:'}\\` : process.platform === 'darwin' ? '/System/Volumes/Data' : '/'); disk = { free: s.bavail * s.bsize, all: s.blocks * s.bsize }; } catch {}
  return { t: 'pulse', cpu, mem: await used(), all: os.totalmem(), disk };
}
