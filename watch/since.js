// 컴퓨터를 켠 때(on)와 마지막으로 다시 시작한 때(boot).
// 윈도우의 빠른 시작은 껐다가 켜도 가동 시간이 이어지므로, 켠 때는 시스템 기록에서 따로 읽는다.
import { uptime } from 'node:os';
import { execFile } from 'node:child_process';

export const since = { boot: Date.now() - uptime() * 1000 }; since.on = since.boot;
export function read(xml) { const at = Date.parse(xml.match(/SystemTime='([^']+)'/)?.[1] ?? ''), kind = xml.match(/Name='BootType'>(\d+)</)?.[1]; return kind === '1' && at > 0 ? at : 0; } // 1은 빠른 시작
if (process.platform === 'win32') execFile('wevtutil.exe', ['qe', 'System', "/q:*[System[Provider[@Name='Microsoft-Windows-Kernel-Boot'] and (EventID=27)]]", '/c:1', '/rd:true', '/f:xml'], { windowsHide: true, timeout: 30_000 }, (e, out) => { const at = e ? 0 : read(out); if (at > since.boot + 60_000 && at < Date.now()) since.on = at; });
