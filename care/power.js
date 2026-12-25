// 정한 시각에 컴퓨터를 끄거나 잠재운다. 끄기 1분 전에 알리고, 그동안 취소할 수 있다.
import { spawn } from 'node:child_process';
const win = process.platform === 'win32', W = process.env.SystemRoot ?? 'C:\\Windows';
const act = { // 저장하지 않은 문서가 있으면 그 프로그램이 묻도록 강제로 닫지 않는다
  off: () => (win ? [`${W}\\System32\\shutdown.exe`, ['/s', '/t', '0']] : ['/usr/bin/osascript', ['-e', 'tell application "System Events" to shut down']]),
  again: () => (win ? [`${W}\\System32\\shutdown.exe`, ['/r', '/t', '0']] : ['/usr/bin/osascript', ['-e', 'tell application "System Events" to restart']]),
  sleep: exe => (win ? [exe, ['sleep']] : ['/usr/bin/pmset', ['sleepnow']]),
};
export class Power {
  // run: 실제로 하는 것. 시험할 때는 바꿔 끼운다.
  constructor({ exe, tell, warn, run }) { Object.assign(this, { tell, warn, run: run ?? (how => { const [c, a] = act[how](exe); spawn(c, a, { detached: true, windowsHide: true, stdio: 'ignore' }).on('error', () => {}).unref(); }), plan: null }); }
  view() { return this.plan && { at: this.plan.at, how: this.plan.how }; }
  set(how, at) {
    this.stop(true); if (!Object.hasOwn(act, how) || !(at > Date.now() + 1000) || at > Date.now() + 7 * 86400e3) return this.tell();
    const p = this.plan = { how, at, said: false }; this.beat = setInterval(() => { const left = p.at - Date.now(); if (!p.said && left <= 60_000) { p.said = true; this.warn(how, p.at); } if (left <= 0) { const late = left < -120_000; this.stop(true); this.tell(); if (!late) this.run(how); } }, 500); this.tell(); // 잠들었다 깨서 때를 놓쳤으면 하지 않는다
  }
  stop(quiet) { clearInterval(this.beat); this.plan = null; if (!quiet) this.tell(); }
}
