// 앱의 새 버전. GitHub에 올라온 최신 릴리스를 읽고, 받은 파일의 지문을 맞춰 본 뒤 앱을 바꾼다. 이 컴퓨터에 관한 것은 보내지 않는다.
// 소스로 켰을 때는 새 버전이 있는지만 알린다.
import { tr } from '../public/lang.js';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn, execFile } from 'node:child_process';

const DAY = 86400_000, newer = (a, b) => { const [x, y] = [a, b].map(v => v.split('.').map(Number)); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
const sh = (cmd, ...a) => new Promise((ok, no) => execFile(cmd, a, { windowsHide: true, timeout: 180_000 }, (e, o) => (e ? no(e) : ok(String(o)))));

const FAIL = tr`업데이트하지 못했습니다. 다시 시도하세요.`; // 바꾸다 실패해 되돌아온 앱은 저절로 다시 하지 않는다

export class Update {
  // app: 앱의 폴더, version: 지금 버전, home: 저장소 주소, open: 앱을 켜는 프로그램(내려받은 앱일 때만), dir: 내려받을 곳
  // how(): 자동 | 알림 | 끔, free(): 지금 바꿔도 되는지, moved(): 화면에 알리기, tell(버전): 새 버전 알림, leave(): 앱을 끄기
  constructor(o) { Object.assign(this, { api: process.env.TAVEUNI_UPDATE || o.home.replace('https://github.com/', 'https://api.github.com/repos/') + '/releases/latest', S: {}, told: '' }, o); this.bad = fs.existsSync(path.join(this.dir, 'swap.log')); if (this.bad) this.S.why = FAIL; fs.rmSync(this.dir, { recursive: true, force: true }); }
  // 앱 폴더째 바꾼다. 윈도우는 Taveuni.exe가 있는 폴더, 맥은 Taveuni.app. 디스크 이미지 안에서 켰거나 쓸 수 없는 곳이면 내려받는 곳만 알린다.
  get root() { return process.platform === 'win32' ? path.dirname(this.app) : path.resolve(this.app, '../../..'); }
  get can() { if (!this.open) return false; try { fs.accessSync(process.platform === 'win32' ? this.root : path.dirname(this.root), fs.constants.W_OK); return process.platform === 'win32' ? fs.existsSync(path.join(this.root, 'Taveuni.exe')) : /\.app$/.test(this.root) && !/^\/(Volumes|private\/var)\//.test(this.root); } catch { return false; } }
  view() { const { state = '', to = '', notes = '', why = '', at = 0, n = 0 } = this.S; return { state, to, notes, why, at, n, can: this.can }; }
  set(p) { Object.assign(this.S, p); this.moved(); }
  begin() { this.timer = setInterval(() => this.how() !== 'off' && this.look(true), DAY / 2); this.timer.unref(); setTimeout(() => this.how() !== 'off' && this.look(true), 20_000).unref(); }
  end() { clearInterval(this.timer); }

  async look(quiet) {
    if (this.S.state) return;
    if (!quiet) this.set({ state: 'look', why: '' });
    try {
      const r = await fetch(this.api, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'Taveuni' }, signal: AbortSignal.timeout(15_000) }); if (!r.ok) throw new Error(String(r.status));
      const j = await r.json(), v = String(j.tag_name ?? '').replace(/^v/, ''); if (!/^\d+\.\d+\.\d+$/.test(v)) throw new Error('');
      const end = process.platform === 'win32' ? '-windows-x64.zip' : `-mac-${process.arch === 'x64' ? 'x86_64' : process.arch}.zip`, a = (j.assets ?? []).find(a => a.name.endsWith(end)), fresh = newer(v, this.version);
      this.file = a && { url: a.browser_download_url, sum: String(a.digest ?? '').replace(/^sha256:/, ''), size: a.size };
      this.set({ state: '', why: '', at: Date.now(), to: fresh ? v : '', notes: fresh ? String(j.body ?? '').slice(0, 4000) : '' });
      if (!fresh) return;
      if (this.how() === 'auto' && this.can && !this.bad) return this.free() ? this.go() : void (this.later = true);
      if (this.told !== v) { this.told = v; this.tell(v); }
    } catch { this.set(quiet ? { state: '' } : { state: '', why: tr`확인하지 못했습니다. 인터넷 연결을 확인하세요.` }); }
  }
  idle() { if (this.later && this.free()) { this.later = false; this.go(); } }

  async go() {
    if (this.S.state || !this.S.to || !this.can || !this.file) return;
    if (!this.free()) { this.later = true; return this.set({ why: tr`작업이 끝나면 업데이트합니다.` }); }
    const { url, sum, size } = this.file; this.set({ state: 'get', n: 0, why: '' });
    try {
      if (!/^[0-9a-f]{64}$/.test(sum)) throw new Error(tr`지문 없음`);
      fs.rmSync(this.dir, { recursive: true, force: true }); fs.mkdirSync(this.dir, { recursive: true });
      const zip = path.join(this.dir, 'new.zip'), h = createHash('sha256'), out = fs.createWriteStream(zip), r = await fetch(url, { signal: AbortSignal.timeout(20 * 60_000) }); if (!r.ok) throw new Error(String(r.status));
      let got = 0, seen = 0; for await (const b of r.body) { h.update(b); got += b.length; if (!out.write(b)) await new Promise(ok => out.once('drain', ok)); if (size && got / size - seen > .02) this.set({ n: seen = got / size }); }
      await new Promise((ok, no) => out.end(e => (e ? no(e) : ok())));
      if (h.digest('hex') !== sum) throw new Error(tr`받은 파일이 올라온 파일과 다릅니다.`);
      this.set({ state: 'set', n: 1 }); await this.swap(zip);
    } catch (e) { console.error(tr`업데이트`, e); fs.rmSync(this.dir, { recursive: true, force: true }); this.set({ state: '', n: 0, why: FAIL }); }
  }
  // 풀어 놓고, 앱을 끈 뒤 자리를 바꾸고 다시 켠다. 바꾸다 실패하면 전의 앱을 되돌린다.
  async swap(zip) {
    const fresh = path.join(this.dir, 'new'), pid = process.pid; fs.mkdirSync(fresh);
    if (process.platform === 'win32') {
      await sh(path.join(process.env.SystemRoot, 'System32/tar.exe'), '-xf', zip, '-C', fresh); const from = path.join(fresh, 'Taveuni'); if (!fs.existsSync(path.join(from, 'app/server.js'))) throw new Error(tr`빈 꾸러미`);
      const exe = path.join(this.dir, 'swap.exe'); fs.copyFileSync(path.join(from, 'Taveuni.exe'), exe);
      spawn(exe, ['--swap', from, this.root, String(pid)], { cwd: this.dir, detached: true, stdio: 'ignore', windowsHide: true, env: process.env }).unref();
    } else {
      await sh('/usr/bin/ditto', '-x', '-k', zip, fresh); const from = path.join(fresh, 'Taveuni.app'); await sh('/usr/bin/codesign', '--verify', '--deep', from);
      const s = path.join(this.dir, 'swap.sh'); fs.writeFileSync(s, `n=0; while kill -0 "$3" 2>/dev/null && [ $n -lt 60 ]; do sleep 0.5; n=$((n+1)); done\nmv "$2" "$2.old" && { ditto "$1" "$2" && rm -rf "$2.old" || { rm -rf "$2"; mv "$2.old" "$2"; : > "$(dirname "$0")/swap.log"; }; }\nopen "$2"\n`);
      spawn('/bin/sh', [s, from, this.root, String(pid)], { cwd: '/', detached: true, stdio: 'ignore' }).unref();
    }
    this.leave();
  }
}
