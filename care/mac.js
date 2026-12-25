// 맥에서 하는 일. 맥에 들어 있는 명령만 쓴다. win.js와 같은 이름의 함수를 내보낸다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { Worker } from 'node:worker_threads';

const H = os.homedir(), LIB = path.join(H, 'Library'), UID = process.getuid?.() ?? 501;
export const can = process.platform === 'darwin', windows = false;
const has = p => { try { return fs.statSync(p); } catch { return null; } }, ls = p => { try { return fs.readdirSync(p, { withFileTypes: true }); } catch { return []; } };
const sh = (cmd, args, ms = 30_000) => new Promise(r => execFile(cmd, args, { timeout: ms, maxBuffer: 1 << 26, env: { ...process.env, LC_ALL: 'C', LANG: 'C' } }, (e, o, err) => r({ ok: !e, out: String(o ?? ''), err: String(err ?? '') || String(e?.message ?? '') })));
// 맥의 기능을 부르는 짧은 스크립트. A로 받은 것을 처리하고 JSON으로 답한다.
const jxa = async (code, arg, ms = 60_000) => { const r = await sh('/usr/bin/osascript', ['-l', 'JavaScript', '-e', `ObjC.import('AppKit');\nfunction run(a) { const A = JSON.parse(a[0]), S = x => (x && !x.isNil() ? ObjC.unwrap(x) : ''); return JSON.stringify((() => { ${code} })()); }`, JSON.stringify(arg)], ms); if (!r.ok) throw new Error(r.err.trim().slice(0, 300)); return JSON.parse(r.out); };

// ---- 드라이브
const pick = (s, k) => s.match(new RegExp(`<key>${k}</key>\\s*<(?:string|integer)>([^<]*)`))?.[1] ?? '', yes = (s, k) => new RegExp(`<key>${k}</key>\\s*<true/>`).test(s);
export async function disks() {
  const at = ['/', ...ls('/Volumes').filter(e => e.isDirectory()).map(e => `/Volumes/${e.name}`)], bin = trashed(), num = bin ? bin.length : -1;
  const out = await Promise.all(at.map(async p => {
    let s; try { s = fs.statfsSync(p === '/' ? '/System/Volumes/Data' : p); } catch { return null; } const i = (await sh('/usr/sbin/diskutil', ['info', '-plist', p])).out; if (p !== '/' && i && !yes(i, 'WritableVolume')) return null; const smart = pick(i, 'SMARTStatus');
    return { id: p, at: p, name: pick(i, 'VolumeName') || path.basename(p) || 'Macintosh HD', total: s.blocks * s.bsize, free: s.bavail * s.bsize, model: pick(i, 'MediaName'), kind: yes(i, 'SolidState') ? 'SSD' : '', health: smart === 'Verified' ? '정상' : smart === 'Failing' ? '이상' : '', bin: p === '/' ? (bin ?? []).reduce((n, f) => n + f.size, 0) : 0, num: p === '/' ? num : 0, room: -1 };
  }));
  return out.filter(Boolean);
}
// 전체 디스크 접근 권한이 있는지. 없으면 다른 앱의 보관 폴더는 건너뛴다. 맥이 하나하나 물어보기 때문이다.
export const full = () => { try { fs.closeSync(fs.openSync('/Library/Application Support/com.apple.TCC/TCC.db', 'r')); return true; } catch { return false; } };
const SKIP = () => ['/System/Volumes', '/Volumes', '/dev', '/cores', '/private/var/vm', path.join(LIB, 'CloudStorage'), path.join(LIB, 'Mobile Documents'), ...(full() ? [] : [path.join(LIB, 'Containers'), path.join(LIB, 'Group Containers')])];

// 위에서 두 단계를 먼저 펼치고, 그 아래를 일꾼 여섯이 나눠 잰다.
export function scan(d, min, each, skip = SKIP()) {
  const no = new Set(skip), W = [], sums = new Map(), kids = new Map(), P = new Map(), jobs = [], twin = new Set(); let off = false, end; const add = (a, b) => { a.size += b.size; a.n += b.n; a.at = Math.max(a.at, b.at); };
  const open = (dir, deep) => { const me = { size: 0, n: 0, at: 0, no: false }; sums.set(dir, me); kids.set(dir, []); let l; try { l = fs.readdirSync(dir, { withFileTypes: true }); } catch { me.no = true; return; } for (const e of l) { const p = path.join(dir, e.name); if (e.isSymbolicLink() || no.has(p)) continue; if (e.isDirectory()) { if (e.name === '.git') each(['G', dir]); kids.get(dir).push(p); if (deep > 0) open(p, deep - 1); else jobs.push(p); } else if (e.isFile()) try { const s = fs.lstatSync(p); if (s.nlink > 1) { const k = `${s.dev}:${s.ino}`; if (twin.has(k)) continue; twin.add(k); } const b = s.blocks === undefined ? s.size : s.blocks * 512; me.size += b; me.n++; me.at = Math.max(me.at, s.mtimeMs); if (b >= min) each(['F', p, String(b), String(Math.round(s.mtimeMs))]); } catch {} } };
  const job = new Promise(done => {
    end = () => { for (const w of W) w.terminate(); done(); }; setImmediate(() => {
      open(d.id, 2); let left = jobs.length, shut = 0; const tell = () => { let f = 0, b = 0; for (const [a, c] of P.values()) { f += a; b += c; } each(['P', String(f), String(b)]); };
      const finish = () => { const fold = dir => { const me = sums.get(dir); for (const k of kids.get(dir) ?? []) { const x = kids.has(k) ? fold(k) : sums.get(k); if (!x) continue; add(me, x); if (x.size >= min || x.no) each(['D', k, String(x.size), String(x.n), String(Math.round(x.at)), x.no ? '1' : '0']); } return me; }; const r = fold(d.id), out = []; out.push(r); each(['D', d.id, String(r.size), String(r.n), String(Math.round(r.at)), '0']); each(['E', String(r.n), String(r.size), String(shut)]); end(); };
      if (!left) return finish(); const past = new Map();
      for (let i = 0; i < Math.min(6, jobs.length); i++) { const w = new Worker(new URL('./walk.js', import.meta.url), { workerData: { min, skip } }); W.push(w); const next = () => { const top = jobs.pop(); if (top) w.postMessage({ do: 'weigh', top }); };
        w.on('message', m => { if (off) return; if (Array.isArray(m)) { if (m[0] === 'P') { const [a, b] = past.get(i) ?? [0, 0]; P.set(i, [a + m[1], b + m[2]]); return tell(); } return each(m.map(String)); } const [a, b] = past.get(i) ?? [0, 0]; past.set(i, [a + m.files, b + m.bytes]); P.set(i, past.get(i)); shut += m.shut; sums.set(m.top, { size: m.size, n: m.n, at: m.at, no: m.no }); tell(); --left ? next() : finish(); });
        w.on('error', e => { console.error(e); if (!--left) finish(); }); next(); }
    });
  });
  return { job, stop: () => { off = true; end(); } };
}
const sweep = (list, days, self, dry, tell) => new Promise(done => { const out = new Map(), w = new Worker(new URL('./walk.js', import.meta.url), { workerData: {} }), q = [...list]; let sum = 0; const next = () => { const top = q.shift(); if (top === undefined) { w.terminate(); done(out); } else w.postMessage({ do: 'sweep', top, days, self, dry }); }; w.on('message', m => { if (Array.isArray(m)) return tell?.(sum + m[1]); sum += m.size; out.set(m.top, m); next(); }); w.on('error', e => { console.error(e); next(); }); next(); });
export const sum = (list, days, self) => sweep(list, days, self, true);
export const wipe = (list, days, self, tell) => sweep(list, days, self, false, tell).then(m => [...m.values()].reduce((r, x) => ({ size: r.size + x.size, n: r.n + x.n, kept: r.kept + x.kept }), { size: 0, n: 0, kept: 0 }));

// ---- 휴지통. 되돌릴 때 쓰도록 옮긴 곳과 있던 곳을 함께 적는다.
const BIN = path.join(H, '.Trash'), trashed = () => { try { return fs.readdirSync(BIN).filter(n => n !== '.DS_Store').map(n => { const p = path.join(BIN, n), s = fs.lstatSync(p); return { from: `/${n}`, size: s.isDirectory() ? 0 : s.size, at: s.ctimeMs }; }); } catch { return null; } };
export const trash = list => jxa(`return A.map(p => { const out = Ref(), err = Ref(), ok = $.NSFileManager.defaultManager.trashItemAtURLResultingItemURLError($.NSURL.fileURLWithPath(p), out, err); return { ok, at: p, more: ok ? S(out[0].path) + '\\n' + p : S(err[0].localizedDescription) }; });`, list);
export const restore = marks => jxa(`return A.map(m => { const [from, to] = m.split('\\n'), F = $.NSFileManager.defaultManager, err = Ref(); if (F.fileExistsAtPath(to)) return { ok: false, at: to, more: '그 자리에 같은 이름이 있습니다.' }; const ok = F.moveItemAtPathToPathError(from, to, err); return { ok, at: to, more: ok ? '' : S(err[0].localizedDescription) }; });`, marks);
export const inBin = async () => trashed() ?? [];
export async function empty() { const l = trashed(); if (l) { for (const f of l) try { fs.rmSync(path.join(BIN, f.from.slice(1)), { recursive: true, force: true }); } catch {} return !(trashed() ?? []).length; } return (await sh('/usr/bin/osascript', ['-e', 'tell application "Finder" to empty trash'], 600_000)).ok; }

// ---- 켜져 있는 프로그램
export const quit = l => jxa(`let n = 0; for (const p of A) { const a = $.NSRunningApplication.runningApplicationWithProcessIdentifier(p); if (a.isNil() || Number(a.activationPolicy) === 2) continue; if (a.terminate) n++; } return n;`, l.map(p => p.pid));
export async function kill(l) { let n = 0; for (const p of l) { const s = Date.parse((await sh('/bin/ps', ['-o', 'lstart=', '-p', String(p.pid)])).out.trim()); if (!s || Math.abs(s - p.born) > 2000) continue; try { process.kill(p.pid, 'SIGKILL'); n++; } catch {} } return n; }
export const show = l => jxa(`for (const p of A) { const a = $.NSRunningApplication.runningApplicationWithProcessIdentifier(p); if (!a.isNil() && Number(a.activationPolicy) === 0) { a.activateWithOptions(3); return true; } } return false;`, l.map(p => p.pid));
export const slow = async (l, on) => (await Promise.all(l.map(p => sh('/usr/sbin/taskpolicy', [on ? '-b' : '-B', '-p', String(p.pid)])))).filter(r => r.ok).length;

// ---- 이름과 그림. 앱 묶음이면 그 앱의 것을 쓴다.
export const bundle = p => p.match(/^(.*?\.app)(\/|$)/)?.[1] ?? '';
const DRAW = `const draw = (p, to) => { const i = $.NSWorkspace.sharedWorkspace.iconForFile(p), r = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel($(), 96, 96, 8, 4, true, false, $.NSDeviceRGBColorSpace, 0, 0); $.NSGraphicsContext.saveGraphicsState; $.NSGraphicsContext.setCurrentContext($.NSGraphicsContext.graphicsContextWithBitmapImageRep(r)); i.drawInRectFromRectOperationFraction($.NSMakeRect(0, 0, 96, 96), $.NSZeroRect, 2, 1); $.NSGraphicsContext.restoreGraphicsState; return r.representationUsingTypeProperties(4, $.NSDictionary.dictionary).writeToFileAtomically(to, true); };`;
const INFO = `const info = b => { const d = $.NSBundle.bundleWithPath(b); if (d.isNil()) return null; const k = n => { const v = d.objectForInfoDictionaryKey(n); return v.isNil() ? '' : String(ObjC.unwrap(v)); }; return { name: S($.NSFileManager.defaultManager.displayNameAtPath(b)).replace(/\\.app$/, ''), ver: k('CFBundleShortVersionString'), id: k('CFBundleIdentifier'), maker: k('NSHumanReadableCopyright') }; };`;
export const about = async l => new Map(await jxa(`${DRAW}${INFO} return A.map(([p, to, b]) => { const i = b ? info(b) : null; return [p, { what: i ? i.name : '', product: '', maker: '', pic: b ? draw(b, to) : false }]; });`, l.map(([p, to]) => [p, to, bundle(p)])));
export const icons = l => jxa(`${DRAW} return A.map(([p, to]) => draw(p, to));`, l);

// ---- 설치한 앱
export async function apps() {
  const list = ['/Applications', path.join(H, 'Applications')].flatMap(d => ls(d).flatMap(e => (e.name.endsWith('.app') ? [path.join(d, e.name)] : e.isDirectory() ? ls(path.join(d, e.name)).filter(x => x.name.endsWith('.app')).map(x => path.join(d, e.name, x.name)) : []))); if (!list.length) return [];
  const [info, spot] = await Promise.all([jxa(`${INFO} return A.map(info);`, list), Promise.all(list.map(p => sh('/usr/bin/mdls', ['-name', 'kMDItemFSSize', '-name', 'kMDItemDateAdded', p]).then(r => r.out)))]);
  return list.map((p, i) => { const maker = (info[i]?.maker ?? '').replace(/copyright|©|\(c\)|all rights reserved\.?|\d{4}(\s*[-–]\s*\d{4})?/gi, '').replace(/^[\s,.]+|[\s,.]+$/g, ''); return { id: p, name: info[i]?.name || path.basename(p, '.app'), maker: maker.length < 40 ? maker : '', size: +(spot[i].match(/kMDItemFSSize\s*=\s*(\d+)/)?.[1] ?? 0), at: p, icon: p, when: spot[i].match(/kMDItemDateAdded\s*=\s*(\d{4}-\d\d-\d\d)/)?.[1] ?? '', ver: info[i]?.ver ?? '', part: false, store: false }; });
}
export async function cut(a) { if (![`/Applications/`, `${H}/Applications/`].some(d => a.id.startsWith(d)) || !a.id.endsWith('.app')) return { ok: false, why: '지울 수 없는 앱입니다.' }; const [o] = await trash([a.id]); return { ok: o.ok, done: o.ok, why: o.ok ? '' : o.more, ...(o.ok && { marks: [o.more] }) }; }

// ---- 로그인할 때 켜지는 것. 맥이 따로 관리하는 로그인 항목은 시스템 설정에서 바꾼다.
export const readOff = t => new Map([...t.matchAll(/"([^"]+)"\s*=>\s*(\w+)/g)].map(m => [m[1], /^(true|disabled)$/.test(m[2])]));
export async function starts() {
  const files = [[path.join(LIB, 'LaunchAgents'), true], ['/Library/LaunchAgents', true], ['/Library/LaunchDaemons', false]].flatMap(([d, can1]) => ls(d).filter(e => e.name.endsWith('.plist')).map(e => [path.join(d, e.name), can1])); if (!files.length) return [];
  const [info, off] = await Promise.all([jxa(`return A.map(p => { const d = $.NSDictionary.dictionaryWithContentsOfFile(p); if (d.isNil()) return null; const o = ObjC.deepUnwrap(d); return { label: o.Label || '', exe: o.Program || (o.ProgramArguments || [])[0] || '', run: !!(o.RunAtLoad || o.KeepAlive) }; });`, files.map(f => f[0])), sh('/bin/launchctl', ['print-disabled', `gui/${UID}`]).then(r => readOff(r.out))]);
  return files.map(([p, can1], i) => ({ p, can1, i: info[i] })).filter(x => x.i?.label && x.i.run).map(({ p, can1, i }) => ({ id: `${can1 ? 'a' : 'd'}|${i.label}`, name: path.basename(bundle(i.exe) || i.label, '.app'), cmd: i.exe, on: !off.get(i.label), can: can1, exe: i.exe, fam: '' }));
}
export async function start(id, on) { if (id[0] !== 'a' || !/^[\w.@ -]+$/.test(id.slice(2))) return { ok: false, why: '관리자만 바꿀 수 있습니다.' }; const r = await sh('/bin/launchctl', [on ? 'enable' : 'disable', `gui/${UID}/${id.slice(2)}`]); return { ok: r.ok, why: r.ok ? '' : r.err.trim().slice(0, 160) }; }
const PANE = 'x-apple.systempreferences:';
export const settings = { start: `${PANE}com.apple.LoginItems-Settings.extension`, disk: `${PANE}com.apple.settings.Storage`, update: `${PANE}com.apple.Software-Update-Settings.extension`, full: `${PANE}com.apple.preference.security?Privacy_AllFiles` };
export const open = u => { if (u.startsWith(PANE)) spawn('/usr/bin/open', [u], { detached: true, stdio: 'ignore' }).unref(); };
export const reveal = p => { spawn('/usr/bin/open', has(p)?.isDirectory() && !p.endsWith('.app') ? [p] : ['-R', p], { detached: true, stdio: 'ignore' }).unref(); };

// ---- 사양. 일련번호와 사용자 이름은 쓰지 않는다.
export const readSpec = o => {
  const hw = o.SPHardwareDataType?.[0] ?? {}, sw = o.SPSoftwareDataType?.[0] ?? {}, mem = o.SPMemoryDataType ?? [], gb = s => { const m = String(s ?? '').match(/([\d.]+)\s*(GB|TB|MB)/i); return m ? +m[1] * { MB: 1, GB: 1024, TB: 1048576 }[m[2].toUpperCase()] * 1048576 : 0; }, n = String(hw.number_processors ?? '').match(/\d+/g)?.map(Number) ?? [];
  const sticks = mem.flatMap(m => m._items ?? []).map(s => ({ size: gb(s.dimm_size), kind: s.dimm_type, mhz: parseInt(s.dimm_speed) || 0 })).filter(s => s.size), os = String(sw.os_version ?? '').match(/^(.*?)\s*\((\w+)\)/);
  return {
    os: { name: os?.[1] ?? sw.os_version ?? '', build: os?.[2] ?? '' }, model: hw.machine_name ?? '', more: hw.machine_model ?? '',
    cpu: { name: hw.chip_type ?? hw.cpu_type ?? '', cores: n[0] ?? 0, detail: n.length > 2 ? `성능 ${n[1]}, 효율 ${n[2]}` : '', mhz: hw.chip_type ? 0 : (parseFloat(hw.current_processor_speed) || 0) * 1000 }, ram: { total: gb(hw.physical_memory), kind: sticks[0]?.kind ?? mem[0]?.dimm_type ?? '', mhz: sticks[0]?.mhz ?? 0, sticks: sticks.map(s => s.size) },
    gpu: (o.SPDisplaysDataType ?? []).map(g => ({ name: g.sppci_model ?? g._name ?? '', size: gb(g.spdisplays_vram), cores: +g.sppci_cores || 0 })), disk: (o.SPNVMeDataType ?? []).flatMap(c => c._items ?? []).map(d => ({ name: d.device_model ?? d._name ?? '', size: +d.size_in_bytes || 0, kind: 'SSD' })),
    screen: (o.SPDisplaysDataType ?? []).flatMap(g => g.spdisplays_ndrvs ?? []).sort((a, b) => (b.spdisplays_main === 'spdisplays_yes') - (a.spdisplays_main === 'spdisplays_yes')).map(s => { const p = String(s._spdisplays_pixels ?? s._spdisplays_resolution ?? '').match(/(\d+)\s*x\s*(\d+)/), hz = String(s._spdisplays_resolution ?? '').match(/@\s*([\d.]+)/); return { name: s.spdisplays_connection_type === 'spdisplays_internal' ? '내장 화면' : s._name, w: +(p?.[1] ?? 0), h: +(p?.[2] ?? 0), hz: +(hz?.[1] ?? 0) }; }),
  };
};
export async function spec() { const r = await sh('/usr/sbin/system_profiler', ['-json', 'SPHardwareDataType', 'SPSoftwareDataType', 'SPMemoryDataType', 'SPDisplaysDataType', 'SPNVMeDataType'], 40_000); try { return readSpec(JSON.parse(r.out)); } catch { return {}; } }

// ---- 새 판은 Homebrew가 있을 때만
const BREW = ['/opt/homebrew/bin/brew', '/usr/local/bin/brew'].find(p => has(p)), brew = (args, ms) => sh(BREW, args, ms);
export const shop = 'brew';
export const readNew = t => { const o = JSON.parse(t), last = v => (Array.isArray(v) ? v.at(-1) : v) ?? ''; return [...(o.casks ?? []).map(x => ({ ...x, kind: 'app' })), ...(o.formulae ?? []).map(x => ({ ...x, kind: 'part' }))].filter(x => !x.pinned).map(x => ({ kind: x.kind, id: x.name, name: x.name, from: last(x.installed_versions), to: x.current_version })); };
export async function news() { if (!BREW) return null; const r = await brew(['outdated', '--json=v2'], 180_000); try { return readNew(r.out); } catch { return []; } }
const tail = r => ({ ok: r.ok, why: r.ok ? '' : r.err.trim().split('\n').filter(l => /[A-Za-z가-힣]{3}/.test(l)).at(-1)?.slice(0, 160) ?? '' }), named = id => /^[\w@.+/-]+$/.test(id) && id[0] !== '-';
export const isPart = () => false;
export const renew = async id => (named(id) ? tail(await brew(['upgrade', id], 1200_000)) : { ok: false });
export const get = async id => (!BREW ? { ok: false, why: 'Homebrew가 필요합니다.' } : named(id) ? tail(await brew(['install', id], 1200_000)) : { ok: false });

// ---- 건드리지 않는 곳
export const never = () => ['/System', '/Library', '/Applications', '/usr', '/bin', '/sbin', '/etc', '/private', '/var', '/opt', '/dev', '/cores', '/tmp', LIB, BIN, ...['.claude', '.codex', '.ssh', '.gnupg', '.openclaw', '.config', '.aws', '.gemini', 'Applications'].map(d => path.join(H, d))];
export const keep = () => ['/Users', '/Volumes', H, ...['Desktop', 'Documents', 'Downloads', 'Pictures', 'Movies', 'Music', 'Public'].map(d => path.join(H, d))];
export const same = p => path.resolve(p).normalize('NFC').toLowerCase();

// ---- 정리할 것. 기기 지원 파일(iOS DeviceSupport)과 Claude가 쓰는 폴더는 넣지 않는다.
const CACHES = ['Cache', 'Code Cache', 'GPUCache', 'DawnGraphiteCache', 'DawnWebGPUCache', 'DawnCache'], BROWSERS = [['Chrome', 'Google/Chrome', 'google chrome'], ['Edge', 'Microsoft Edge', 'microsoft edge'], ['Brave', 'BraveSoftware/Brave-Browser', 'brave browser'], ['Whale', 'Naver/Whale', 'whale'], ['Vivaldi', 'Vivaldi', 'vivaldi']];
export function junk() {
  const C = path.join(LIB, 'Caches'), S = path.join(LIB, 'Application Support'), at = (...p) => p.filter(has), tmp = os.tmpdir(), out = [
    { id: 'xcode', name: 'Xcode 빌드 파일', note: '다음 빌드 때 다시 만들어집니다.', on: true, busy: ['xcode'], at: at(`${LIB}/Developer/Xcode/DerivedData`) },
    { id: 'brew', name: 'Homebrew 내려받기', note: '설치하고 남은 파일입니다.', on: true, at: at(`${C}/Homebrew`) },
    { id: 'pip', name: 'Python 패키지 캐시', note: '필요할 때 다시 내려받습니다.', on: true, at: at(`${C}/pip`, `${C}/pypoetry`) },
    { id: 'uv', name: 'uv 패키지 캐시', note: '필요할 때 다시 내려받습니다. 프로젝트가 쓰는 파일은 남아 실제로 비는 용량은 더 적을 수 있습니다.', on: true, at: at(`${H}/.cache/uv`) },
    { id: 'npm', name: 'Node 패키지 캐시', note: '필요할 때 다시 내려받습니다.', on: true, at: at(`${H}/.npm/_cacache`, `${H}/.npm/_logs`, `${C}/Yarn`, `${C}/pnpm`, `${H}/.bun/install/cache`) },
    { id: 'build', name: '그 밖의 개발 캐시', note: 'Gradle, Go, Cargo, CocoaPods. 다음 빌드 때 다시 내려받습니다.', at: at(`${H}/.gradle/caches`, `${C}/go-build`, `${H}/.cargo/registry/cache`, `${C}/CocoaPods`) },
    { id: 'temp', name: '임시 파일', note: '일주일 넘게 바뀌지 않은 파일만 지웁니다.', on: true, days: 7, self: true, at: ls(tmp).filter(f => !/^claude/i.test(f.name)).map(f => path.join(tmp, f.name)) },
    { id: 'crash', name: '오류 기록', note: '프로그램 오류 때 저장된 파일입니다.', on: true, at: at(`${LIB}/Logs/DiagnosticReports`) },
    { id: 'model', name: '내려받은 AI 모델', note: 'Hugging Face 모델입니다. 필요할 때 다시 내려받습니다.', at: at(`${H}/.cache/huggingface/hub`, `${H}/.cache/torch/hub`) },
  ];
  for (const [name, dir, proc] of BROWSERS) { const root = path.join(S, dir), all = ls(root).filter(d => d.isDirectory() && /^(Default|Profile \d+)$/.test(d.name)).flatMap(d => CACHES.map(c => path.join(root, d.name, c))); if (all.length || has(path.join(C, dir))) out.push({ id: `b-${proc.replace(/ /g, '')}`, name: `${name} 캐시`, note: '로그인과 방문 기록은 지우지 않습니다.', busy: [proc], at: at(path.join(C, dir), ...all) }); }
  const electron = ls(S).filter(d => d.isDirectory() && !/claude|anthropic/i.test(d.name) && has(path.join(S, d.name, 'Cache', 'Cache_Data'))).map(d => [d.name, CACHES.map(c => path.join(S, d.name, c)).filter(has)]); if (electron.length) out.push({ id: 'apps', name: '앱 캐시', note: electron.map(e => e[0]).slice(0, 6).join(', '), each: electron.map(([n, l]) => ({ busy: n.toLowerCase().replace(/[^a-z0-9]/g, ''), at: l })) });
  const D = path.join(H, 'Downloads'), old = Date.now() - 30 * 86400_000; out.push({ id: 'setup', name: '오래된 설치 파일', note: '30일 넘은 설치 파일입니다. 휴지통으로 보냅니다.', trash: true, at: ls(D).filter(f => f.isFile() && /\.(dmg|pkg|xip|iso)$/i.test(f.name)).map(f => path.join(D, f.name)).filter(p => (has(p)?.birthtimeMs ?? Infinity) < old) });
  return out.filter(j => j.at?.length || j.each?.length);
}
export const REMAKE = { node_modules: ['package.json'], '.next': ['package.json'], '.turbo': ['package.json'], target: ['Cargo.toml', 'pom.xml'], '.venv': ['pyproject.toml', 'requirements.txt'], venv: ['pyproject.toml', 'requirements.txt'], Pods: ['Podfile'], Library: ['ProjectSettings'], '.gradle': ['build.gradle', 'build.gradle.kts', 'settings.gradle'] };

// ---- 메뉴 막대의 아이콘과 알림. 알림을 눌러 앱을 여는 것은 맥이 서명한 앱에만 허락하므로, 메뉴에서 연다.
const BAR = `ObjC.import('Cocoa'); ObjC.import('unistd'); const out = s => $.NSFileHandle.fileHandleWithStandardOutput.writeData($(s + '\\n').dataUsingEncoding(4)); let bar;
ObjC.registerSubclass({ name: 'TaveuniBar', methods: { 'open:': { types: ['void', ['id']], implementation: () => out('O') }, 'quit:': { types: ['void', ['id']], implementation: () => out('Q') }, 'beat:': { types: ['void', ['id']], implementation: () => { if ($.getppid() === 1) $.NSApplication.sharedApplication.terminate(null); } } } });
function run(a) { const app = $.NSApplication.sharedApplication, me = $.TaveuniBar.alloc.init; app.setActivationPolicy(1); bar = $.NSStatusBar.systemStatusBar.statusItemWithLength(-1); const i = $.NSImage.alloc.initWithContentsOfFile(a[0]); if (i.isNil()) bar.button.setTitle('Taveuni'); else { i.setSize($.NSMakeSize(18, 18)); bar.button.setImage(i); }
  const m = $.NSMenu.alloc.init; for (const [t, s] of [['열기', 'open:'], ['끄기', 'quit:']]) { const x = $.NSMenuItem.alloc.initWithTitleActionKeyEquivalent(t, s, ''); x.setTarget(me); m.addItem(x); } bar.setMenu(m); $.NSTimer.scheduledTimerWithTimeIntervalTargetSelectorUserInfoRepeats(5, me, 'beat:', null, true); out('R'); app.run; }`;
export function tray(ico, each) {
  const p = spawn('/usr/bin/osascript', ['-l', 'JavaScript', '-e', BAR, ico], { stdio: ['ignore', 'pipe', 'ignore'] }); p.on('error', e => console.error(e)); p.stdout.setEncoding('utf8').on('data', s => { for (const l of s.split('\n')) { if (l === 'O') each('open', '', false); if (l === 'Q') each('quit'); if (l === 'R') each('ready'); } });
  return { say: (id, title, text) => sh('/usr/bin/osascript', ['-l', 'JavaScript', '-e', "function run(a) { const x = Application.currentApplication(); x.includeStandardAdditions = true; x.displayNotification(a[1], { withTitle: 'Taveuni', subtitle: a[0] }); }", title, text]).then(r => r.ok && each('shown', id)), end: () => p.kill() };
}
export function window(url) { const c = has('/Applications/Google Chrome.app'); spawn('/usr/bin/open', c ? ['-na', 'Google Chrome', '--args', `--app=${url}`] : [url], { detached: true, stdio: 'ignore' }).unref(); }
const AGENT = path.join(LIB, 'LaunchAgents', 'io.github.kwanuph.taveuni.plist'), xml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
export const agent = args => `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict><key>Label</key><string>io.github.kwanuph.taveuni</string><key>ProgramArguments</key><array>${args.map(a => `<string>${xml(a)}</string>`).join('')}</array><key>RunAtLoad</key><true/><key>AbandonProcessGroup</key><true/></dict></plist>\n`;
export async function boot(on, server) {
  if (!on) { fs.rmSync(AGENT, { force: true }); return !has(AGENT); } const app = process.env.TAVEUNI_OPEN; fs.mkdirSync(path.dirname(AGENT), { recursive: true }); fs.writeFileSync(AGENT, agent(app ? [app, '--quiet'] : [process.execPath, server])); await start('a|io.github.kwanuph.taveuni', true); return !!has(AGENT);
}
