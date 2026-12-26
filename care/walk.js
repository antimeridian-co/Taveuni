// 폴더를 훑는 일꾼. 맥에서 크기를 재고, 오래된 파일을 비운다. 바로 가기(심볼릭 링크)는 따라가지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';

const room = s => (s.blocks === undefined || s.blocks === null ? s.size : s.blocks * 512), ls = p => fs.readdirSync(p, { withFileTypes: true });
// 사진, 음악, 영상 보관함은 맥이 따로 지키는 자료라 열지 않는다.
export const SHELF = /\.(photoslibrary|musiclibrary|tvlibrary|aplibrary)$/i;
const say = (...c) => parentPort.postMessage(c);

// 크기 재기. 폴더 하나를 받아 그 아래를 모두 더하고, min보다 큰 것만 알린다.
export function weigh(top, min, skip, seen, out) {
  let files = 0, bytes = 0, shut = 0, last = Date.now();
  const go = dir => {
    let list, size = 0, n = 0, at = 0, no = false; if (skip.has(dir)) return { size: 0, n: 0, at: 0, no: true };
    try { list = ls(dir); } catch { shut++; return { size: 0, n: 0, at: 0, no: true }; }
    for (const e of list) {
      const p = dir === '/' ? `/${e.name}` : path.join(dir, e.name); if (e.isSymbolicLink() || SHELF.test(e.name)) continue;
      if (e.isDirectory()) { if (e.name === '.git') out('G', dir); const k = go(p); size += k.size; n += k.n; if (k.at > at) at = k.at; if (k.size >= min || (k.no && !skip.has(p))) out('D', p, k.size, k.n, Math.round(k.at), k.no ? 1 : 0); continue; }
      if (!e.isFile()) continue; let s; try { s = fs.lstatSync(p); } catch { continue; }
      if (s.nlink > 1) { const key = `${s.dev}:${s.ino}`; if (seen.has(key)) continue; seen.add(key); }
      const b = room(s); size += b; n++; if (s.mtimeMs > at) at = s.mtimeMs; if (b >= min) out('F', p, b, Math.round(s.mtimeMs)); files++; bytes += b;
      if (files % 2000 === 0 && Date.now() - last > 300) { last = Date.now(); out('P', files, bytes); }
    }
    return { size, n, at, no };
  };
  const r = go(top); return { ...r, files, bytes, shut };
}

// 비우기. 폴더를 받으면 속을 비우고, self이면 그 폴더까지 지운다. dry이면 세기만 한다.
// 오래된 것만 지울 때, 안에 최근 것이 하나라도 있으면 폴더째 남긴다. last는 마지막으로 쓰인 때다.
export function sweep(top, days, self, dry, tell) {
  const before = days ? Date.now() - days * 86400_000 : 0; let size = 0, n = 0, kept = 0, last = 0;
  const fresh = dir => { let l; try { l = ls(dir); } catch { return true; } return l.some(e => { const p = path.join(dir, e.name); let s; try { s = fs.lstatSync(p); } catch { return false; } return Math.max(s.mtimeMs, s.birthtimeMs) > before || (e.isDirectory() && fresh(p)); }); };
  const one = (p, s) => { last = Math.max(last, s.mtimeMs, s.birthtimeMs); if (before && Math.max(s.mtimeMs, s.birthtimeMs) > before) { kept++; return false; } if (!dry) try { fs.unlinkSync(p); } catch { kept++; return false; } size += room(s); if (++n % 200 === 0) tell?.(size); return true; };
  const all = (dir, me) => {
    let list, clear = true; try { list = ls(dir); } catch { return false; }
    for (const e of list) { const p = path.join(dir, e.name); if (e.isDirectory()) { if (!all(p, true)) clear = false; continue; } if (e.isSymbolicLink()) { clear = false; continue; } let s; try { s = fs.lstatSync(p); } catch { continue; } if (!one(p, s)) clear = false; }
    if (!me || !clear) return false; if (!dry) try { fs.rmdirSync(dir); } catch { return false; } return true;
  };
  let s; try { s = fs.lstatSync(top); } catch { return { size, n, kept, last }; } if (s.isSymbolicLink()) return { size, n, kept, last }; if (before && s.isDirectory() && fresh(top)) return { size, n, kept: 1, last }; s.isDirectory() ? all(top, self) : one(top, s); return { size, n, kept, last };
}

if (parentPort) parentPort.on('message', m => {
  if (m.do === 'weigh') { const r = weigh(m.top, workerData.min, new Set(workerData.skip), (globalThis.seen ??= new Set()), say); parentPort.postMessage({ top: m.top, ...r }); }
  if (m.do === 'sweep') parentPort.postMessage({ top: m.top, ...sweep(m.top, m.days, m.self, m.dry, b => say('P', b)) });
});
