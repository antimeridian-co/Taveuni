// 맥에서 자원을 잰다. 맥에 들어 있는 명령을 2초마다 부르고 윈도우용 meter.exe와 같은 모양으로 알린다.
import { tr } from '../public/lang.js';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';

const sh = (cmd, args) => new Promise(r => execFile(cmd, args, { timeout: 15_000, maxBuffer: 1 << 25, env: { ...process.env, LC_ALL: 'C', LANG: 'C' } }, (e, o) => r(String(o ?? '')))), MB = 1048576;
const clock = s => s.split(':').reduce((n, x) => n * 60 + Number(x), 0), UNIT = { B: 1 / MB, K: 1 / 1024, M: 1, G: 1024, T: MB };
// 번호, 부모, 시작한 때, 쓴 시간(초), 메모리(MB), 실행 파일
export const readPs = t => t.split('\n').map(l => l.match(/^\s*(\d+)\s+(\d+)\s+(\w{3}\s+\w{3}\s+\d+\s+[\d:]+\s+\d{4})\s+([\d:.]+)\s+(\d+)\s+(.+?)\s*$/)).filter(Boolean).map(m => ({ id: +m[1], up: +m[2], born: Date.parse(m[3]), time: clock(m[4]), mem: +m[5] / 1024, exe: m[6] }));
export const readTop = t => new Map([...t.matchAll(/^\s*(\d+)\*?\s+(\d+)([BKMGT])[+-]?\s*$/gm)].map(m => [+m[1], +m[2] * UNIT[m[3]]]));
export function readVm(t) { const size = +(t.match(/page size of (\d+)/)?.[1] ?? 4096), g = k => +(t.match(new RegExp(`${k}:\\s+(\\d+)`))?.[1] ?? 0) * size / MB, wired = g('Pages wired down'); return { used: Math.max(0, g('Anonymous pages') - g('Pages purgeable')) + wired + g('Pages occupied by compressor'), wired }; }
// 맥이 스스로 매긴 메모리 압력(1 보통, 2 주의, 4 부족)과 스왑
export function readPress(t) { const [level, ...rest] = t.trim().split('\n'), g = k => { const m = rest.join(' ').match(new RegExp(`${k} = ([\\d.]+)([KMGT])`)); return m ? +m[1] * UNIT[m[2]] : 0; }; return { level: +level || 0, swap: g('used') }; }
// 소리를 내거나 화면이 꺼지지 않게 붙잡은 프로그램
export const readWake = t => [...new Set([...t.matchAll(/^\s+pid (\d+)\([^)]*\):.*?(?:Created for PID: (\d+))?/gm)].map(m => +(m[2] ?? m[1])))];
export const readGpu = t => Math.max(0, ...[...t.matchAll(/"Device Utilization %"=(\d+)/g)].map(m => +m[1]));
export const readOpen = t => [...t.matchAll(/pid = (\d+)[^\n]*?type="(\w+)"/g)].filter(m => m[2] === 'Foreground').map(m => +m[1]);
// 도우미 프로그램은 그것을 품은 앱의 이름으로 묶는다
export function called(exe) { const app = exe.match(/^.*?([^/]+)\.app(\/|$)/)?.[1]; if (app) return app === 'Claude' ? tr`Claude 앱` : app; if (/\/claude\/(versions\/)?[\d.]+$/.test(exe)) return 'claude'; return path.posix.basename(exe).replace(/^-/, ''); }

export function meter(each) {
  let off = false, last = null, core = null, mem = new Map(), round = 0, loud = []; const known = new Set(), n = os.cpus().length;
  const sum = () => os.cpus().reduce((a, c) => { const t = Object.values(c.times).reduce((x, y) => x + y, 0); return [a[0] + t - c.times.idle, a[1] + t]; }, [0, 0]);
  const beat = async () => {
    const t = Date.now(), first = round++ % 3 === 0, [ps, top, vm, gpu, open, front, press, wake] = await Promise.all([sh('/bin/ps', ['-axo', 'pid=,ppid=,lstart=,time=,rss=,comm=']), first ? sh('/usr/bin/top', ['-l', '1', '-stats', 'pid,mem']) : '', sh('/usr/bin/vm_stat', []), sh('/usr/sbin/ioreg', ['-r', '-d', '1', '-w', '0', '-c', 'IOAccelerator']), first ? sh('/usr/bin/lsappinfo', ['list']) : '', sh('/usr/bin/lsappinfo', ['front']).then(a => (a.trim() ? sh('/usr/bin/lsappinfo', ['info', '-only', 'pid', a.trim()]) : '')), sh('/usr/sbin/sysctl', ['-n', 'kern.memorystatus_vm_pressure_level', 'vm.swapusage']), first ? sh('/usr/bin/pmset', ['-g', 'assertions']) : '']); if (off) return;
    if (first) { const m = readTop(top); if (m.size) mem = m; } const list = readPs(ps), was = last, dt = was ? (t - was.t) / 1000 : 0, now = sum(), cpu = core && now[1] > core[1] ? ((now[0] - core[0]) / (now[1] - core[1])) * 100 : 0, v = readVm(vm), pr = readPress(press), exe = []; if (first) loud = readWake(wake);
    for (const p of list) { const k = `${p.id} ${p.born}`; if (!known.has(k)) { known.add(k); exe.push([p.id, p.exe]); } }
    each({ t, cpu: Math.round(cpu * 10) / 10, used: v.used, total: os.totalmem() / MB, gpu: readGpu(gpu), vram: 0, room: 0, pool: v.wired, left: Math.max(0, os.totalmem() / MB - v.used), level: pr.level, swap: pr.swap, spent: now, loud, front: +(front.match(/=\s*(\d+)/)?.[1] ?? 0), wins: first ? readOpen(open).map(p => [p, '']) : [], exe,
      list: list.map(p => { const o = was?.P.get(p.id), c = o && o.born === p.born && dt ? Math.max(0, (p.time - o.time) / dt / n) * 100 : 0; return [p.id, p.up, called(p.exe), p.born, Math.round(c * 10) / 10, mem.get(p.id) ?? p.mem, 0, 0, 0, Math.round(p.time * 1000), 0]; }) });
    last = { t, P: new Map(list.map(p => [p.id, p])) }; core = now; if (!off) wait = setTimeout(beat, Math.max(300, 2000 - (Date.now() - t)));
  };
  let wait = setTimeout(beat, 0); return { kill: () => { off = true; clearTimeout(wait); } };
}
