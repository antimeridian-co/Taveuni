// 윈도우에서 하는 일. 실제 동작은 care.exe가 하고, 여기서는 부르고 답을 읽는다. mac.js와 같은 이름의 함수를 내보낸다.
import { tr, word } from '../public/lang.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const exe = path.join(path.dirname(fileURLToPath(import.meta.url)), 'care.exe'), E = process.env, H = os.homedir(), L = E.LOCALAPPDATA ?? '', A = E.APPDATA ?? '', W = E.SystemRoot ?? 'C:\\Windows';
export const can = fs.existsSync(exe), windows = true;

// 한 줄에 하나씩 넘기고 한 줄에 하나씩 받는다. 칸은 탭으로 나뉜다.
function run(args, lines = [], each) {
  return new Promise((done, fail) => {
    const p = spawn(exe, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }), out = []; let rest = '';
    const take = l => { if (!l) return; const c = l.split('\t'); if (c[0] === 'X') return fail(new Error(c[1])); if (each?.(c) !== false) out.push(c); };
    p.stdout.setEncoding('utf8').on('data', s => { const a = (rest + s).split(/\r?\n/); rest = a.pop(); a.forEach(take); }); p.on('error', fail); p.on('close', () => { take(rest); done(out); });
    p.stdin.on('error', () => {}); p.stdin.end(lines.map(l => `${l}\n`).join('')); run.last = p;
  });
}
const has = p => { try { return fs.statSync(p); } catch { return null; } }, ls = p => { try { return fs.readdirSync(p, { withFileTypes: true }); } catch { return []; } };

export async function disks() {
  return (await run(['disks'])).filter(c => c[0] === 'V').map(([, at, name, total, free, model, kind, health, bin, num, room, out]) => ({ id: at.slice(0, 2), at, name: name || (out === '1' ? tr`이동식 디스크` : tr`디스크`), total: +total, free: +free, model, kind, health: health === '' ? '' : [tr`정상`, tr`주의`, tr`이상`][health] ?? '', bin: +bin, num: +num, room: +room }));
}
export const scan = (d, min, each) => { const job = run(['scan', d.id, String(min)], [], c => { each(c); return false; }), p = run.last; return { job, stop: () => p.kill() }; };
// at: 마지막으로 쓰인 때. by: 지금 쓰고 있는 프로그램의 이름. part: 폴더째 고르지 않고 쓰지 않는 파일만 센다.
const names = s => (s ? s.split('|').map(n => (n ? `${n}.exe` : tr`다른 프로그램`)) : []);
export const sum = (list, days, self, part) => run(['sum', String(days), self ? '1' : '0', part ? '1' : '0'], list).then(o => new Map(o.map(([, p, size, n, at, by]) => [p, { size: +size, n: +n, at: +at, by: names(by) }])));
// 그 폴더에서 일하고 있는 프로그램
export const using = list => run(['using'], list).then(o => new Map(o.map(([, p, by]) => [p, names(by)])));
// tell: 지금까지 지운 크기. done: 하나를 마칠 때. hold: 그만두게 하는 함수를 넘긴다. 그만두면 그때까지 지운 것만 센다.
export function wipe(list, days, self, { tell, done, hold } = {}, part) {
  let base = 0, now = 0; const job = run(['wipe', String(days), self ? '1' : '0', part ? '1' : '0'], list, c => { if (c[0] === 'P') { now = +c[2]; tell?.(base + now); return false; } if (c[0] === 'Z') { base += +c[2]; now = 0; done?.(c[1], +c[2]); } }), p = run.last; hold?.(() => p.kill());
  return job.then(o => o.reduce((r, [, , size, n, kept]) => ({ size: r.size + +size, n: r.n + +n, kept: r.kept + +kept }), { size: now, n: 0, kept: 0 }));
}
const pairs = o => o.map(([ok, a, b]) => ({ ok: ok === 'ok', at: a, more: word(b ?? '') }));
export const trash = list => run(['trash'], list).then(pairs);
export const restore = list => run(['restore'], list).then(pairs);
export const inBin = d => run(['bin'], [d.at]).then(o => o.map(([, from, size, at, mark = '']) => ({ from, size: +size, at: +at, mark })));
// 휴지통에서 고른 것만 지운다. 내용($R)을 먼저 지우고, 다 지워졌을 때만 이름표($I)를 지운다.
export function purge(mark) { const n = path.basename(mark); if (!/^\$I[^\\/]+$/.test(n) || !/[\\/]\$Recycle\.Bin[\\/]S-[\d-]+$/i.test(path.dirname(mark))) return false; const body = path.join(path.dirname(mark), `$R${n.slice(2)}`); try { fs.rmSync(body, { recursive: true, force: true, maxRetries: 2 }); if (fs.existsSync(body)) return false; fs.rmSync(mark, { force: true }); return true; } catch { return false; } }
export const empty = d => run(['empty'], [d.at]).then(o => o[0]?.[0] === 'ok');

const who = l => l.map(p => `${p.pid} ${p.born}`);
export const quit = l => run(['quit'], who(l)).then(o => +(o[0]?.[1] ?? 0)); // 닫으라고 전한 창의 수
export const kill = l => run(['kill'], who(l)).then(o => o.filter(c => c[0] === 'ok').length);
export const show = l => run(['show'], who(l)).then(o => +(o[0]?.[1] ?? 0) > 0);
export const slow = (l, on) => run(['slow', on ? 'on' : 'off'], who(l)).then(o => o.filter(c => c[0] === 'ok').length);
// [실행 파일, 그림을 둘 곳] → 실행 파일마다 이름과 만든 곳
export const about = l => run(['who'], l.map(x => x.join('\t'))).then(o => new Map(o.map(([, p, what, product, maker, pic]) => [p, { what, product, maker, pic: pic === '1' }])));
export const icons = l => run(['icon'], l.map(x => x.join('\t')));

const day = s => { const m = s.match(/^(\d{4})-?(\d\d)-?(\d\d)$/); return m ? `${m[1]}-${m[2]}-${m[3]}` : ''; };
const PART = /redistributable|runtime|\bsdk\b|driver|드라이버|\.net|update|updater|vulkan|directx|helper|prerequisite|package|maintenance service|shared|language pack|library|framework|webview/i; // 다른 프로그램이 쓰는 부품
export const isPart = name => PART.test(name);
const flat = t => t.toLowerCase().replace(/[^a-z0-9가-힣]/g, '');
export async function apps() {
  const seen = new Set(), [list, menu] = await Promise.all([run(['apps']), run(['menu']).catch(() => [])]), M = menu.filter(m => m[2]).map(([, name, to, icon]) => ({ n: flat(name), to, icon: icon && icon[0] !== ',' ? icon : to }));
  const short = name => { const n = flat(name.replace(/\s*[(]?v?\d+(\.\d+)+.*$/i, '')), w = n.length > 3 && (M.find(m => m.n === n) ?? M.find(m => m.n.startsWith(n) && m.n.length - n.length < 5)); return w || null; };
  return list.map(([, id, name, maker, size, at, icon, when, ver]) => { name = name.split('\0')[0].trim(); const m = icon ? null : short(name); return m ? [, id, name, maker, size, at || (/\\Windows\\/i.test(m.to) ? '' : path.dirname(m.to)), m.icon, when, ver] : [, id, name, maker, size, at, icon, when, ver]; }).map(([, id, name, maker, size, at, icon, when, ver]) => ({ id, name, maker, size: +size, at, icon, when: day(when), ver, part: PART.test(name) || id.startsWith('s|Microsoft.') && /extension|codec|filepicker|speech|language|engagement|notification/i.test(id), store: id.startsWith('s|') }))
    .filter(a => { const k = `${a.name}|${a.ver}`; return !seen.has(k) && seen.add(k); });
}
// 프로그램을 지우는 일은 그 프로그램의 지우기 창이나 윈도우가 맡는다.
export async function cut(a) {
  if (a.store) return new Promise(r => execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', `Remove-AppxPackage -Package '${a.id.slice(2).replace(/[^\w.~-]/g, '')}'`], { windowsHide: true, timeout: 120_000 }, (e, o, err) => r({ ok: !e, done: !e, why: e ? String(err).split('\n')[0].slice(0, 160) : '' })));
  const [[ok, why] = ['no', '']] = await run(['cut', a.id]); return { ok: ok === 'ok', done: false, why: ok === 'ok' ? '' : word(why ?? '') };
}
export const starts = () => run(['starts']).then(o => o.map(([, id, name, cmd, on, can1]) => ({ id, name, cmd, on: on === '1', can: can1 === '1', exe: id[0] === 'p' ? '' : (cmd.match(/^"([^"]+)"|^(.+?\.exe)/i)?.slice(1).find(Boolean) ?? cmd), fam: id[0] === 'p' ? cmd : '' })));
export const start = (id, on) => run(['start', id, on ? 'on' : 'off']).then(([[ok, why] = ['no', '']]) => ({ ok: ok === 'ok', why: word(why ?? '') }));
// ---- 서비스, 예약 작업, 비정상 종료, 드라이브의 온도와 수명
const real = m => (/^(microsoft|windows)/i.test(m) ? 'Microsoft' : m);
export const services = () => run(['services']).then(o => o.filter(c => c[0] === 'S').map(([, id, name, on, start, late, exe1, maker, stop]) => ({ id, name: name.replace(` (${id})`, ''), on: on === '1', how: start === '4' ? 'off' : start === '2' ? 'auto' : 'hand', late: late === '1', exe: exe1, maker: real(maker), stop: stop === '1' })));
export const service = (id, how) => run(['service', id, how]).then(([[ok, why] = ['no', '']]) => ({ ok: ok === 'ok', why: why === 'stop' ? '' : word(why ?? ''), off: why === 'stop' }));
export const tasks = () => run(['tasks']).then(o => o.filter(c => c[0] === 'T' && !/^\\SoftLanding\\/i.test(c[1])).map(([, id, name, on, next, last, exe1, maker]) => ({ id, name: name.replace(/[-_]?S-1-5-[\d-]+$/, '').replace(/\{[\w-]+\}$/, ''), on: on === '1', next: +next, last: +last, exe: exe1, maker: real(maker) })));
export const task = (id, on) => run(['task', id, on ? 'on' : 'off']).then(([[ok, why] = ['no', '']]) => ({ ok: ok === 'ok', why: why === 'stop' ? '' : word(why ?? ''), off: why === 'stop' }));
export const stops = () => run(['stops']).then(o => o.filter(c => c[0] === 'Z').map(([, at, kind, code, file]) => ({ at: +at, kind, code: code ? `0x${parseInt(code, 16).toString(16).toUpperCase()}` : '', file })));
export const vitals = () => run(['drives']).then(o => o.filter(c => c[0] === 'H').map(([, , name, temp, hours, used, spare, wrote, bad]) => ({ name: name.replace(/\s+/g, ' '), temp: +temp, hours: +hours, used: +used, spare: +spare, wrote: +wrote, bad: +bad })));
export const card = () => new Promise(r => execFile(path.join(W, 'System32', 'nvidia-smi.exe'), ['--query-gpu=name,temperature.gpu,fan.speed,power.draw', '--format=csv,noheader,nounits'], { windowsHide: true, timeout: 5000 }, (e, o) => r(e ? [] : String(o).trim().split('\n').map(l => l.split(',').map(s => s.trim())).map(([name, temp, fan, watt]) => ({ name, temp: +temp || 0, fan: +fan || 0, watt: Math.round(+watt) || 0 })))));
export const pick = () => run(['pick']).then(o => o.map(c => c[1]));
export { exe };
export const settings = { start: 'ms-settings:startupapps', disk: 'ms-settings:storagesense', update: 'ms-settings:windowsupdate' };
// 파일이나 주소를 늘 쓰는 프로그램으로 연다
export const launch = p => { spawn('explorer.exe', [p], { detached: true, stdio: 'ignore' }).unref(); };
export const open = u => { if (/^ms-settings:[\w-]+$/.test(u)) spawn('explorer.exe', [u], { detached: true, stdio: 'ignore' }).unref(); };
export const reveal = p => { spawn('explorer.exe', has(p)?.isDirectory() ? [p] : [`/select,${p}`], { detached: true, stdio: 'ignore', windowsVerbatimArguments: false }).unref(); };

// 사양. 조립 컴퓨터는 모델 칸에 주문 번호가 들어 있기도 하므로, 숫자가 길면 쓰지 않는다.
const RAM = { 20: 'DDR', 21: 'DDR2', 24: 'DDR3', 26: 'DDR4', 27: 'LPDDR', 28: 'LPDDR2', 29: 'LPDDR3', 30: 'LPDDR4', 34: 'DDR5', 35: 'LPDDR5' }, BUS = { 17: 'NVMe', 7: 'USB' };
export const readSpec = o => {
  const all = k => o.filter(l => l[0] === k).map(l => l.slice(1).map(s => (s ?? '').trim())), one = k => all(k)[0] ?? [], [os, ver, build, date] = one('os'), [maker, model] = one('model'), [bm, bn] = one('board'), [bios, bd] = one('bios'), cpus = all('cpu'), sticks = all('ram'), blank = /to be filled|o\.e\.m|default string|system (product|manufacturer)|not applicable/i;
  return {
    os: { name: os, ver, build, date: day(date ?? '') }, model: model && !/\d{6,}/.test(model) && !blank.test(model) && !blank.test(maker) ? `${maker} ${model}` : '', board: { maker: bm, name: blank.test(bn ?? '') ? '' : bn, bios: bios && `${bios}${day(bd ?? '') ? ` (${day(bd)})` : ''}` },
    cpu: cpus[0] && { name: cpus[0][0], cores: cpus.reduce((n, c) => n + +c[1], 0), threads: cpus.reduce((n, c) => n + +c[2], 0), mhz: +cpus[0][3] }, ram: { kind: RAM[sticks[0]?.[2]] ?? '', mhz: +(sticks[0]?.[1] ?? 0), sticks: sticks.map(s => +s[0]), slots: all('slots').reduce((n, s) => n + +s[0], 0) },
    gpu: all('gpu').map(([name, size, v]) => ({ name, size: +size, driver: /nvidia/i.test(name) ? v.replace(/\D/g, '').slice(-5).replace(/^(\d{3})(\d\d)$/, '$1.$2') : '' })), disk: all('disk').filter(d => +d[3] > 0).map(([name, kind, bus, size]) => ({ name, size: +size, kind: [BUS[bus], { 3: 'HDD', 4: 'SSD' }[kind]].filter(Boolean).join(' ') })),
    screen: all('screen').sort((a, b) => b[4] - a[4]).map(([name, w, h, hz]) => ({ name, w: +w, h: +h, hz: +hz })),
  };
};
export const spec = () => run(['spec']).then(readSpec);

// 새 판. winget의 표는 칸이 빈칸으로 나뉘므로 오른쪽부터 읽는다.
const winget = (args, ms) => new Promise(r => execFile('winget', [...args, '--source', 'winget', '--disable-interactivity'], { windowsHide: true, timeout: ms, maxBuffer: 1 << 24, encoding: 'utf8' }, (e, o) => r({ code: e?.code ?? 0, none: e?.code === 'ENOENT', text: String(o) })));
export const readNew = t => t.split(/\r?\n/).map(l => l.split('\r').pop().match(/^(\S.*?)\s+((?=\S*[A-Za-z])[\w+-]+(?:\.[\w+-]+)+)\s+((?:[<>] )?\S+(?: \(\S+\))?)\s+(\d\S*)\s*$/)).filter(Boolean).map(([, name, id, from, to]) => ({ id, name: name.replace(/…$/, ''), from: from.replace(/^[<>] ?/, ''), to }));
export async function news() { const o = await winget(['upgrade'], 60_000); return o.none ? null : readNew(o.text); }
export async function renew(id) { const o = await winget(['upgrade', '--id', id, '--exact', '--silent'], 1200_000); return { ok: o.code === 0, why: o.code === 0 ? '' : o.text.split(/\r?\n|\r/).map(l => l.trim()).filter(l => /[가-힣A-Za-z]{3}/.test(l)).at(-1)?.slice(0, 160) ?? '' }; }
export async function get(id) { const o = await winget(['install', '--id', id, '--exact', '--silent'], 1200_000); return { ok: o.code === 0, why: o.code === 0 ? '' : o.text.split(/\r?\n|\r/).map(l => l.trim()).filter(l => /[가-힣A-Za-z]{3}/.test(l)).at(-1)?.slice(0, 160) ?? '' }; }
export const shop = 'winget';

// ---- 건드리지 않는 곳. never는 그 안까지, keep은 그 폴더 자체와 그것을 담은 폴더를 지키고 안의 것은 허용한다.
const pf = [E.ProgramFiles, E['ProgramFiles(x86)'], E.ProgramData].filter(Boolean);
export const never = () => [W, ...pf, path.join(H, 'AppData'), ...['.claude', '.codex', '.ssh', '.gnupg', '.openclaw', '.config', '.aws', '.gemini'].map(d => path.join(H, d)), ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').flatMap(c => ['$Recycle.Bin', 'System Volume Information', 'Recovery', '$WinREAgent', 'Boot', 'EFI', 'pagefile.sys', 'hiberfil.sys', 'swapfile.sys', 'DumpStack.log.tmp'].map(d => `${c}:\\${d}`))];
export const keep = () => [path.dirname(H), H, ...['Desktop', 'Documents', 'Downloads', 'Pictures', 'Videos', 'Music', 'OneDrive'].map(d => path.join(H, d)), E.OneDrive].filter(Boolean);
export const same = p => path.resolve(p).toLowerCase();

// ---- 정리할 것. 지워도 프로그램이 다시 만들거나 다시 내려받는 것만 고른다.
// on: 처음부터 골라 둔다. days: 그보다 오래 손대지 않은 파일만. busy: 켜져 있으면 건너뛸 프로그램. part: 쓰지 않는 파일만 골라 지운다.
const CACHES = ['Cache', 'Code Cache', 'GPUCache', 'DawnGraphiteCache', 'DawnWebGPUCache', 'DawnCache'];
const BROWSERS = [['Chrome', 'Google\\Chrome', 'chrome.exe'], ['Edge', 'Microsoft\\Edge', 'msedge.exe'], ['Brave', 'BraveSoftware\\Brave-Browser', 'brave.exe'], ['Whale', 'Naver\\Naver Whale', 'whale.exe'], ['Vivaldi', 'Vivaldi', 'vivaldi.exe']];
export function junk() {
  const at = (...p) => p.filter(has), out = [
    { id: 'gpu', name: tr`그래픽 셰이더 캐시`, note: tr`게임과 3D 프로그램의 첫 실행이 잠깐 느려질 수 있습니다.`, on: true, part: true, at: at(`${L}\\NVIDIA\\DXCache`, `${L}\\NVIDIA\\GLCache`, `${H}\\AppData\\LocalLow\\NVIDIA\\PerDriverVersion\\DXCache`, `${L}\\D3DSCache`, `${L}\\AMD\\DxCache`, `${L}\\AMD\\DxcCache`, `${L}\\AMD\\VkCache`, `${L}\\Intel\\ShaderCache`) },
    { id: 'pip', name: tr`Python 패키지 캐시`, note: tr`필요할 때 다시 내려받습니다.`, on: true, at: at(`${L}\\pip\\Cache`, `${L}\\pypoetry\\Cache`) },
    { id: 'uv', name: tr`uv 패키지 캐시`, note: tr`필요할 때 다시 내려받습니다. 코드 폴더에서 사용하는 파일은 남으므로 실제로 확보되는 용량은 더 적을 수 있습니다.`, on: true, at: at(`${L}\\uv\\cache`) },
    { id: 'npm', name: tr`Node 패키지 캐시`, note: tr`필요할 때 다시 내려받습니다.`, on: true, at: at(`${L}\\npm-cache\\_cacache`, `${L}\\npm-cache\\_logs`, `${L}\\Yarn\\Cache`, `${L}\\pnpm-cache`, `${H}\\.bun\\install\\cache`) },
    { id: 'build', name: tr`그 밖의 개발 캐시`, note: tr`Gradle, NuGet, Go, Cargo. 다음 빌드 때 다시 내려받습니다.`, at: at(`${H}\\.gradle\\caches`, `${L}\\NuGet\\v3-cache`, `${L}\\go-build`, `${H}\\.cargo\\registry\\cache`) },
    { id: 'temp', name: tr`임시 파일`, note: tr`일주일 넘게 바뀌지 않은 파일만 지웁니다.`, on: true, days: 7, self: true, at: ls(os.tmpdir()).filter(f => !/^claude/i.test(f.name)).map(f => path.join(os.tmpdir(), f.name)) },
    { id: 'crash', name: tr`오류 기록`, note: tr`프로그램 오류 때 저장된 파일입니다.`, on: true, at: at(`${L}\\CrashDumps`, `${L}\\Microsoft\\Windows\\WER\\ReportArchive`, `${L}\\Microsoft\\Windows\\WER\\ReportQueue`) },
    { id: 'model', name: tr`내려받은 AI 모델`, note: tr`Hugging Face 모델입니다. 필요할 때 다시 내려받습니다.`, at: at(`${H}\\.cache\\huggingface\\hub`, `${H}\\.cache\\torch\\hub`) },
  ];
  for (const [name, dir, proc] of BROWSERS) {
    const root = `${L}\\${dir}\\User Data`, all = ls(root).filter(d => d.isDirectory() && /^(Default|Profile \d+)$/.test(d.name)).flatMap(d => CACHES.map(c => path.join(root, d.name, c)));
    if (all.length) out.push({ id: `b-${proc}`, name: tr`${name} 캐시`, note: tr`로그인과 방문 기록은 지우지 않습니다.`, busy: [proc], at: at(...all, `${root}\\ShaderCache`, `${root}\\GrShaderCache`, `${root}\\GraphiteDawnCache`) });
  }
  const electron = [A, L].flatMap(r => ls(r).filter(d => d.isDirectory() && !/claude|anthropic/i.test(d.name) && has(path.join(r, d.name, 'Cache', 'Cache_Data'))).map(d => [d.name, CACHES.map(c => path.join(r, d.name, c)).filter(has)]));
  if (electron.length) out.push({ id: 'apps', name: tr`앱 캐시`, note: electron.map(e => e[0]).slice(0, 6).join(', '), each: electron.map(([n, l]) => ({ busy: n.toLowerCase().replace(/[^a-z0-9]/g, ''), at: l })) });
  const get1 = path.join(H, 'Downloads'), old = Date.now() - 30 * 86400_000;
  out.push({ id: 'setup', name: tr`오래된 설치 파일`, note: tr`30일 넘은 설치 파일입니다. 휴지통으로 보냅니다.`, trash: true, at: ls(get1).filter(f => f.isFile() && /\.(exe|msi|msix|msixbundle|iso|appx)$/i.test(f.name)).map(f => path.join(get1, f.name)).filter(p => (has(p)?.birthtimeMs ?? Infinity) < old) });
  return out.filter(j => j.at?.length || j.each?.length);
}
// 다시 만들 수 있는 폴더. 짝이 되는 파일이 곁에 있을 때만 그렇게 본다.
export const REMAKE = { node_modules: ['package.json'], '.next': ['package.json'], '.turbo': ['package.json'], target: ['Cargo.toml', 'pom.xml'], '.venv': ['pyproject.toml', 'requirements.txt'], venv: ['pyproject.toml', 'requirements.txt'], Library: ['Assets', 'ProjectSettings'], DerivedDataCache: ['../Saved'], '.gradle': ['build.gradle', 'build.gradle.kts', 'settings.gradle'] };

// 컴퓨터를 켤 때 함께 켜기. 설치한 앱은 여는 프로그램을, 받은 폴더에서 켠 앱은 서버를 적는다.
const RUN = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', OKS = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run', reg = (...a) => new Promise(r => execFile(path.join(W, 'System32', 'reg.exe'), a, { windowsHide: true }, (e, o) => r({ ok: !e, out: String(o ?? '') })));
export async function boot(on, server) {
  if (!on) { await reg('delete', RUN, '/v', 'Taveuni', '/f'); return !(await reg('query', RUN, '/v', 'Taveuni')).ok; }
  const app = E.TAVEUNI_OPEN, line = app ? `"${app}" --quiet` : `"${exe}" wake "${process.execPath}" "${server}"`; await reg('delete', OKS, '/v', 'Taveuni', '/f'); await reg('add', RUN, '/v', 'Taveuni', '/t', 'REG_SZ', '/d', line, '/f'); return (await reg('query', RUN, '/v', 'Taveuni')).out.includes(line);
}
