// 묶은 앱을 빈 자료 폴더로 켜서 화면과 첫 연결 상태를 확인한다. node build/try.mjs <대상>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';

const out = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'out'), target = process.argv[2], win = target.startsWith('win'), port = 24317;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'taveuni-')), data = path.join(tmp, 'data'), env = { ...process.env, TAVEUNI_DATA: data, TAVEUNI_PORT: String(port), TAVEUNI_QUIET: '1' };
const pick = end => path.join(out, fs.readdirSync(out).find(f => f.startsWith('Taveuni-') && f.endsWith(end) && (win || f.includes(target.replace('x64', 'x86_64')))));
const must = (ok, what) => { if (!ok) throw new Error(`실패: ${what}`); console.log(`확인: ${what}`); };
const sh = (cmd, ...args) => { const r = spawnSync(cmd, args, { env, encoding: 'utf8', timeout: 90_000 }); if (r.status !== 0) throw new Error(`${path.basename(cmd)} ${r.status} ${r.error ?? ''} ${r.stderr ?? ''}`); return r.stdout; };

const kinds = win ? [['zip', () => { sh('C:/Windows/System32/tar.exe', '-xf', pick('.zip'), '-C', tmp); return path.join(tmp, 'Taveuni/Taveuni.exe'); }], ['setup', () => { sh(pick('-setup.exe'), `--to=${path.join(tmp, 'setup')}`); return path.join(tmp, 'setup/Taveuni.exe'); }]]
  : [['zip', () => { sh('ditto', '-x', '-k', pick('.zip'), tmp); sh('codesign', '--verify', '--deep', path.join(tmp, 'Taveuni.app')); return path.join(tmp, 'Taveuni.app/Contents/MacOS/Taveuni'); }], ['dmg', () => { const at = path.join(tmp, 'dmg'); sh('hdiutil', 'attach', pick('.dmg'), '-mountpoint', at, '-nobrowse', '-readonly'); return path.join(at, 'Taveuni.app/Contents/MacOS/Taveuni'); }]];
for (const [kind, unpack] of kinds) {
  const exe = unpack();
  if (spawnSync(exe, [], { env, stdio: 'ignore', timeout: 60_000 }).status !== 0) throw new Error(`${kind}: 켜지지 않음`);
  const html = await (await fetch(`http://127.0.0.1:${port}/`)).text();
  must(html.includes('content="Taveuni"'), `${kind} 화면`);
  const all = await new Promise((ok, no) => { const ws = new WebSocket(`ws://127.0.0.1:${port}/`, { origin: `http://127.0.0.1:${port}` }); ws.on('message', m => { m = JSON.parse(m); if (m.t === 'all') { ws.close(); ok(m); } }); ws.on('error', no); setTimeout(no, 10_000, new Error('답이 없다')).unref(); });
  must(all.seats[0].gate === 'off', `${kind} 연결 전 상태`);
  must(all.rooms.some(r => r.kind === 'home') && !all.rooms.some(r => r.kind === 'work'), `${kind} 빈 방 목록`);
  must(all.meter && all.care && all.keep, `${kind} 자원과 관리 화면`);
  const ask = (say, want, ms = 40_000) => new Promise((ok, no) => { const ws = new WebSocket(`ws://127.0.0.1:${port}/`, { origin: `http://127.0.0.1:${port}` }); ws.on('open', () => ws.send(JSON.stringify(say))); ws.on('message', m => { m = JSON.parse(m); if (want(m)) { ws.close(); ok(m); } }); ws.on('error', no); setTimeout(no, ms, new Error(`${JSON.stringify(say)}에 답이 없다`)).unref(); });
  const pc = await ask({ t: 'watch', tab: 'use' }, m => m.t === 'pc' && m.point?.[4] > 0);
  must(pc.total > 1000, `${kind} 메모리 ${Math.round(pc.point[4])} / ${Math.round(pc.total)}MB`);
  const disks = await ask({ t: 'care', op: 'drives' }, m => m.t === 'drives');
  must(disks.list.length && disks.list[0].total > 1e9, `${kind} 드라이브 ${disks.list.length}개`);
  const spec = await ask({ t: 'care', op: 'spec' }, m => m.t === 'spec');
  must(['os', 'cpu', 'mem'].every(id => spec.rows.some(x => x.id === id)), `${kind} 사양 ${spec.rows.map(x => `${x.name} ${x.list.map(l => l.filter(Boolean).join(' ')).join(' / ')}`).join(', ')}`);
  if (kind === kinds[0][0]) { const junk = await ask({ t: 'care', op: 'junk' }, m => m.t === 'junk' && m.list, 90_000); must(junk.list.length >= 0, `${kind} 정리할 것 ${junk.list.length}가지`); }
  must(all.cards.every(c => c.kind !== 'self' || c.gone), `${kind} 빈 페르소나`);
  const pid = win ? Number(sh('powershell', '-NoProfile', '-Command', `(Get-NetTCPConnection -LocalPort ${port} -State Listen).OwningProcess`)) : Number(sh('lsof', '-ti', `tcp:${port}`, '-sTCP:LISTEN'));
  process.kill(pid);
  await new Promise(r => setTimeout(r, 2500));
  if (kind === 'dmg') sh('hdiutil', 'detach', path.join(tmp, 'dmg'), '-force');
}
fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
