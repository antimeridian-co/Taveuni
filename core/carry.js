// 대화와 설정을 다른 폴더로 옮긴다. 먼저 켜 둔 채로 한 번 복사하고(이 파일을 따로 실행), 다시 켤 때 그사이 달라진 것만 다시 맞춘다.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// 이 컴퓨터에만 맞아서 옮기지 않는 것: 캐시, 창 위치, 기록, 받은 업데이트
export const STAY = /^(web|icons|update|work|window\.json|names\.bin|apps\.json|place\.json|disk-.*\.txt|.*\.log|.*\.tmp)$/i;
const SMALL = 4 << 20, look = p => { try { return fs.lstatSync(p); } catch { return null; } };

export const size = dir => { let n = 0; for (const e of tops(dir)) n += weigh(path.join(dir, e)); return n; };
const tops = dir => fs.readdirSync(dir).filter(n => !STAY.test(n)), weigh = p => { const s = fs.lstatSync(p); return s.isDirectory() ? fs.readdirSync(p).reduce((n, x) => n + weigh(path.join(p, x)), 0) : s.size; };
const same = (a, b, s) => { const t = look(b); return !!t?.isFile() && t.size === s.size && (s.size < SMALL ? fs.readFileSync(a).equals(fs.readFileSync(b)) : Math.abs(t.mtimeMs - s.mtimeMs) < 2500); };

// loose: 앱이 켜진 채로 복사할 때. 그사이 바뀌거나 사라진 파일은 다시 켤 때 맞춘다.
function one(a, b, loose) {
  const s = loose ? look(a) : fs.lstatSync(a); if (!s) return;
  if (s.isSymbolicLink()) { const to = fs.readlinkSync(a); if (look(b)?.isSymbolicLink() && fs.readlinkSync(b) === to) return; fs.rmSync(b, { recursive: true, force: true }); return fs.symlinkSync(to, b, process.platform === 'win32' && fs.existsSync(a) && fs.statSync(a).isDirectory() ? 'junction' : undefined); }
  if (s.isDirectory()) {
    if (look(b) && !look(b).isDirectory()) fs.rmSync(b, { force: true });
    fs.mkdirSync(b, { recursive: true }); const l = new Set(fs.readdirSync(a));
    for (const x of fs.readdirSync(b)) if (!l.has(x)) fs.rmSync(path.join(b, x), { recursive: true, force: true }); // 복사한 뒤에 지운 것
    for (const x of l) one(path.join(a, x), path.join(b, x), loose); return;
  }
  if (!s.isFile() || same(a, b, s)) return;
  if (look(b)?.isDirectory()) fs.rmSync(b, { recursive: true, force: true });
  try { fs.copyFileSync(a, b); } catch (e) { if (loose && ['ENOENT', 'EBUSY', 'EPERM'].includes(e.code)) return; throw e; }
  fs.utimesSync(b, s.atime, s.mtime); if (!loose && !same(a, b, s)) throw new Error(`copy ${path.basename(a)}`);
}
export function carry(from, to, loose = false) { fs.mkdirSync(to, { recursive: true }); for (const n of tops(from)) one(path.join(from, n), path.join(to, n), loose); }
// 옮긴 뒤 원래 자리를 비운다. 다 비웠으면 true
export function clear(from, keep) {
  let ok = true; for (const n of tops(from)) try { fs.rmSync(path.join(from, n), { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); } catch { ok = false; }
  if (from !== keep) try { fs.rmdirSync(from); } catch {}
  return ok;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) try { carry(process.argv[2], process.argv[3], process.argv[4] === 'loose'); } catch (e) { process.stderr.write(e.code ?? e.message); process.exit(1); }
