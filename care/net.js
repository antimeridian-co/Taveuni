// 이미 쓰는 LocalSend와 Tailscale을 찾아 잇는다. 두 앱이 하는 일은 그 앱이 하고, 여기서는 켜져 있는지 보고 파일을 넘긴다.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';

const win = process.platform === 'win32', E = process.env, first = l => l.find(p => p && fs.existsSync(p)) ?? '';
const SEND = () => first(win ? [`${E.ProgramFiles}\\LocalSend\\localsend_app.exe`, `${E.LOCALAPPDATA}\\Programs\\LocalSend\\localsend_app.exe`, `${E.LOCALAPPDATA}\\LocalSend\\localsend_app.exe`] : ['/Applications/LocalSend.app', `${E.HOME}/Applications/LocalSend.app`]);
const TAIL = () => first(win ? [`${E.ProgramFiles}\\Tailscale\\tailscale.exe`] : ['/Applications/Tailscale.app/Contents/MacOS/Tailscale', '/opt/homebrew/bin/tailscale', '/usr/local/bin/tailscale']);
const run = (args, ms = 10_000) => new Promise(r => { const at = TAIL(); if (!at) return r({ ok: false, out: '', err: '' }); execFile(at, args, { windowsHide: true, timeout: ms, maxBuffer: 1 << 24, env: { ...E, TAILSCALE_BE_CLI: '1' } }, (e, o, err) => r({ ok: !e, out: String(o), err: String(err).trim() })); });

const OS = { windows: 'Windows', macos: 'macOS', macOS: 'macOS', ios: 'iOS', iOS: 'iOS', android: 'Android', linux: 'Linux' };
export function readTail(j) {
  const one = p => ({ id: p.ID, name: (p.DNSName ?? '').split('.')[0] || p.HostName, os: OS[p.OS] ?? p.OS ?? '', ip: p.TailscaleIPs?.[0] ?? '', on: !!p.Online, seen: p.Online ? 0 : Date.parse(p.LastSeen ?? '') > 0 ? Date.parse(p.LastSeen) : 0, file: p.TaildropTarget === undefined || p.TaildropTarget === 1 });
  return { on: j.BackendState === 'Running', state: { Running: 'on', Stopped: 'off', NeedsLogin: 'login' }[j.BackendState] ?? 'wait', me: j.Self ? one(j.Self) : null, list: Object.values(j.Peer ?? {}).filter(p => !p.Tags?.length || p.Online).map(one).sort((a, b) => b.on - a.on || a.name.localeCompare(b.name)) };
}
export async function look() {
  const send = SEND(), tail = TAIL(); let t = null; if (tail) { const r = await run(['status', '--json']); try { t = readTail(JSON.parse(r.out)); } catch { t = { on: false, state: 'wait', me: null, list: [] }; } }
  return { t: 'net', send: !!send, tail: t };
}
// 파일을 LocalSend에 넘긴다. 받을 기기는 LocalSend에서 고른다.
export function send(files) { const at = SEND(); if (!at) return false; const [c, a] = win ? [at, files] : ['/usr/bin/open', ['-a', at, ...files]]; spawn(c, a, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref(); return true; }
export async function drop(files, name) { if (!/^[\w-]+$/.test(name)) return 'x'; const r = await run(['file', 'cp', ...files, `${name}:`], 3600_000); return r.ok ? '' : r.err.split('\n').at(-1).slice(0, 200) || 'x'; }
export const turn = on => run([on ? 'up' : 'down'], 20_000).then(r => r.ok);
