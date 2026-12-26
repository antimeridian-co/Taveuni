// 명령 하나를 끝까지 돌린다. 나온 글은 그때그때 건네고, 멈추면 이 명령이 띄운 프로그램까지 함께 끝낸다.
import fs from 'node:fs';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { secret } from './judge.js';

const WIN = process.platform === 'win32', MAC = process.platform === 'darwin';
const has = f => { try { return fs.statSync(f).isFile(); } catch { return false; } };
// 윈도우에서는 Git에 들어 있는 bash를 쓰고, 없으면 PowerShell을 쓴다.
const bash = !WIN ? '' : [...(process.env.PATH ?? '').split(';').filter(d => has(path.join(d, 'git.exe'))).map(d => path.join(path.dirname(d), 'bin', 'bash.exe')), ...[process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs')].filter(Boolean).map(d => path.join(d, 'Git', 'bin', 'bash.exe'))].find(has) ?? '';
export const shell = WIN ? (bash ? 'Bash' : 'PowerShell') : MAC ? 'zsh' : 'sh';
const line = c => WIN ? (bash ? [bash, ['-c', 'c=$TAVEUNI_DO; unset TAVEUNI_DO; eval "$c"']] : ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8; ${c}`]]) : MAC ? ['/bin/zsh', ['-lc', c]] : ['/bin/sh', ['-c', c]];

// AI 연결과 비밀번호가 든 환경 변수는 넘기지 않는다.
const LEAK = /^(TAVEUNI|ANTHROPIC|CLAUDE|OPENAI|CODEX|GEMINI|XAI|MCP_|GIT_)|TOKEN|SECRET|PASSW|CREDENTIAL|API_?KEY|PRIVATE_?KEY|ACCESS_?KEY|_KEY$|_PAT$/i;
let paths; // 맥은 창에서 켠 앱에 터미널의 PATH를 주지 않는다. 한 번 물어 둔다.
const pathOf = () => paths ??= !MAC ? Promise.resolve(process.env.PATH) : new Promise(ok => execFile('/bin/zsh', ['-ilc', 'printf "\\n@%s@" "$PATH"'], { timeout: 6000 }, (e, out) => ok([out?.match(/@([^@]+)@\s*$/)?.[1], process.env.PATH, '/opt/homebrew/bin', '/usr/local/bin'].filter(Boolean).join(':'))));
const envOf = async (c, own) => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !LEAK.test(k) && (own || k !== 'SSH_AUTH_SOCK'))), ...(MAC && { PATH: await pathOf() }), CI: 'true', NO_COLOR: '1', FORCE_COLOR: '0', TERM: 'dumb', PAGER: 'cat', GIT_PAGER: 'cat', GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', npm_config_yes: 'true', npm_config_fund: 'false', npm_config_update_notifier: 'false', ...(bash && { TAVEUNI_DO: c }) });

// 줄마다 UTF-8인지 보고, 아니면 이 컴퓨터의 언어로 읽는다.
const OLD = { 949: 'euc-kr', 932: 'shift_jis', 936: 'gbk', 950: 'big5', 866: 'ibm866', 874: 'windows-874', 1250: 'windows-1250', 1251: 'windows-1251' }, utf = new TextDecoder('utf-8', { fatal: true }); let old;
const page = () => old ??= !WIN ? Promise.resolve(new TextDecoder('windows-1252')) : new Promise(ok => execFile('cmd.exe', ['/d', '/c', 'chcp'], { windowsHide: true, timeout: 5000 }, (e, out) => ok(new TextDecoder(OLD[String(out ?? '').match(/(\d{3,5})/)?.[1]] ?? 'windows-1252'))));
const plain = s => s.replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)|\x1b\[[\d;?]*[ -/]*[@-~]|\x1b[()][A-Z\d]|\x1b[=>]/g, '').replace(/[^\n]*\r(?!\n)/g, '').replaceAll('\r', '').replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '');
// 앞과 뒤만 남긴다. 오류는 대개 끝에 있어 뒤를 더 많이 남긴다.
export const cut = (s, head, tail) => (s.length <= head + tail ? s : `${s.slice(0, head).replace(/[^\n]*$/, '')}\n… ${s.slice(head, -tail).split('\n').length} …\n${s.slice(-tail).replace(/^[^\n]*\n/, '')}`);

// 남은 프로그램. 이 명령이 띄운 것만, 부모를 따라 찾는다. 끝난 프로그램의 번호는 다른 프로그램이 물려받을 수 있어 켜진 때도 맞춰 본다.
function kin(pid, since, till = Infinity) {
  return new Promise(ok => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId) $([DateTimeOffset]::new($_.CreationDate).ToUnixTimeMilliseconds())" }'], { windowsHide: true, timeout: 15_000 }, (e, out) => {
    const all = (out ?? '').split('\n').map(l => l.trim().split(' ').map(Number)).filter(l => l.length === 3 && l[2] >= since - 1000), got = [], todo = [[pid, since - 1000, till]];
    while (todo.length) { const [p, from, to] = todo.shift(); for (const [id, up, at] of all) if (up === p && id !== p && at >= from && at <= to && !got.includes(id)) { got.push(id); todo.push([id, at, Infinity]); } }
    ok(got);
  }));
}
const end = pids => new Promise(ok => (pids.length ? execFile('taskkill', [...pids.flatMap(p => ['/PID', String(p)]), '/T', '/F'], { windowsHide: true }, () => ok()) : ok()));

// 돌려주는 것: code 끝난 값, out 나온 글, ms 걸린 시간, why 'time' 시간이 다 됨, 'stop' 멈춤
export async function run(command, { cwd, seconds = 600, signal, on = () => {}, own }) {
  const [exe, args] = line(command), env = await envOf(command, own), older = await page(), since = Date.now(), read = b => { try { return utf.decode(b); } catch { return older.decode(b); } };
  return new Promise(done => {
    let out = '', why = '', over = false, hide = false, left = 0, timer;
    const p = spawn(exe, args, { cwd, env, windowsHide: true, detached: !WIN, stdio: ['ignore', 'pipe', 'pipe'] });
    const stop = async how => {
      if (why || over) return; why = how;
      if (!WIN) { try { process.kill(-p.pid, 'SIGTERM'); } catch {} setTimeout(() => { try { process.kill(-p.pid, 'SIGKILL'); } catch {} }, 3000).unref(); return; }
      const l = await kin(p.pid, since); await end([p.pid, ...l]);
    };
    // Git이 보인 변경에 키 파일이 있으면 그 부분은 뺀다.
    const clean = s => s.split('\n').filter(l => { const m = l.match(/^diff --git a\/.* b\/(.*)$/); if (m) hide = secret(m[1]); else if (/^commit [\da-f]{7,}/.test(l)) hide = false; return !hide; }).join('\n');
    const take = s => { if (!s) return; s = clean(plain(s)); if (!s) return; if (out.length > 400_000) { left += out.length - 200_000; out = `${out.slice(0, 40_000)}\n…\n${out.slice(-160_000)}`; } out += s; on(s); };
    for (const s of [p.stdout, p.stderr]) { let b = Buffer.alloc(0); s.on('data', d => { b = Buffer.concat([b, d]); const n = b.lastIndexOf(10); if (n >= 0) { take(read(b.subarray(0, n + 1))); b = b.subarray(n + 1); } else if (b.length > 100_000) { take(read(b)); b = Buffer.alloc(0); } }); s.on('error', () => {}); s.last = () => { take(b.length ? read(b) : ''); b = Buffer.alloc(0); }; }
    const finish = code => { if (over) return; over = true; clearTimeout(timer); signal?.removeEventListener('abort', off); for (const s of [p.stdout, p.stderr]) { s.last(); s.destroy(); } done({ code, out: out.trimEnd(), ms: Date.now() - since, why, left }); };
    const off = () => stop('stop');
    timer = setTimeout(() => stop('time'), seconds * 1000);
    if (signal?.aborted) off(); else signal?.addEventListener('abort', off, { once: true });
    p.on('error', e => { out ||= e.message; finish(-1); });
    let shut = false; p.on('close', code => { shut = true; finish(code ?? -1); });
    // 끝났는데 나오는 길이 열려 있으면 뒤에 남긴 프로그램이 있는 것이다. 그것까지 끝낸다.
    p.on('exit', code => { const till = Date.now(); setTimeout(async () => { if (shut || over) return; if (WIN) await end(await kin(p.pid, since, till)); else try { process.kill(-p.pid, 'SIGKILL'); } catch {} setTimeout(() => finish(code ?? -1), 400); }, 1500); });
  });
}
