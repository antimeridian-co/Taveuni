// 사용자가 이미 맞춰 쓰는 폴더(OneDrive, iCloud Drive, Dropbox 등)로 맞춘다. 일정 하나가 .ics 파일 하나이고, 나르는 일은 그 폴더의 프로그램이 한다.
import fs from 'node:fs';
import path from 'node:path';
import { homedir } from 'node:os';
import { hash } from '../core/files.js';
import * as I from './ics.js';
import { Refused } from './dav.js';

const NAME = 'Taveuni', MARK = 'taveuni.json', win = process.platform === 'win32';
const there = d => { try { return fs.statSync(d).isDirectory(); } catch { return false; } }, list = d => { try { return fs.readdirSync(d); } catch { return []; } };

// 이 컴퓨터에 있는 동기화 폴더. 설정 화면을 열었을 때만 찾는다.
export function shelves(home = homedir(), env = process.env) {
  const l = [];
  const add = (name, ...at) => { const dir = at.find(d => d && there(d)); if (dir && !l.some(x => x.dir === dir)) l.push({ name, dir }); };
  if (win) {
    add('OneDrive', env.OneDrive, env.OneDriveConsumer, path.join(home, 'OneDrive')); if (env.OneDriveCommercial && env.OneDriveCommercial !== env.OneDrive) add(path.basename(env.OneDriveCommercial), env.OneDriveCommercial);
    add('iCloud Drive', path.join(home, 'iCloudDrive')); add('Dropbox', path.join(home, 'Dropbox'));
    for (const d of 'GHIDEF') for (const n of ['My Drive', '내 드라이브', 'マイドライブ', '我的云端硬盘', 'Mi unidad', 'Mon Drive', 'Meine Ablage', 'Meu Drive']) add('Google Drive', path.join(`${d}:\\`, n));
  } else {
    add('iCloud Drive', path.join(home, 'Library', 'Mobile Documents', 'com~apple~CloudDocs')); const at = path.join(home, 'Library', 'CloudStorage');
    for (const n of list(at)) if (/^(OneDrive|Dropbox|GoogleDrive)/.test(n)) { const g = n.startsWith('Google'), dir = path.join(at, n), sub = g && list(dir).find(x => !x.startsWith('.') && !/^(Shared|공유)/.test(x)); add(g ? 'Google Drive' : n.split('-')[0], g ? sub && path.join(dir, sub) : dir); }
    add('Dropbox', path.join(home, 'Dropbox')); add('OneDrive', path.join(home, 'OneDrive'));
  }
  return l;
}
// 고른 폴더 안에 Taveuni 폴더를 만들고, 다른 컴퓨터가 만들어 둔 것이면 그대로 쓴다.
export function settle(dir) {
  dir = path.basename(dir) === NAME ? dir : path.join(dir, NAME); fs.mkdirSync(dir, { recursive: true }); const m = path.join(dir, MARK);
  if (!fs.existsSync(m)) fs.writeFileSync(m, '{"v":1}\n'); return dir;
}
const files = dir => fs.readdirSync(dir).filter(f => /\.ics(\.icloud)?$/i.test(f));
const read = f => { try { const t = fs.readFileSync(f, 'utf8'); return /BEGIN:VCALENDAR[\s\S]*END:VCALENDAR/.test(t) ? t : null; } catch (e) { return e.code === 'ENOENT' ? undefined : null; } }; // null: 아직 다 받지 못했거나 잠겨 있다
const when = t => { const c = I.main(I.parse(t)); return I.get(c, 'LAST-MODIFIED')?.value ?? ''; }, uidOf = t => { try { return I.get(I.main(I.parse(t)), 'UID')?.value ?? ''; } catch { return ''; } };
// 폴더가 사라졌거나 비워졌으면 지운 것으로 보지 않는다.
const alive = dir => { if (!fs.existsSync(path.join(dir, MARK))) throw new Refused(-1); };

export async function cals(a) { alive(a.dir); return [{ ref: a.dir, name: a.name, event: true, todo: true, main: true }]; }
export const where = (cal, uid) => `${uid.replace(/[^\w.@-]/g, '_').slice(0, 120)}.ics`;
export async function pull(a, cal, items) {
  alive(a.dir); let moved = false; const seen = new Set();
  for (const f of files(a.dir)) {
    if (/\.icloud$/i.test(f)) { seen.add(f.replace(/^\.|\.icloud$/gi, '')); continue; } // 아직 내려받지 않은 파일
    const p = path.join(a.dir, f), st = fs.statSync(p, { throwIfNoEntry: false }); if (!st) continue; const at = `${st.mtimeMs}|${st.size}`, had = items[f];
    if (had && had.at === at) { seen.add(f); continue; }
    const text = read(p); if (text === undefined) continue; if (text === null) { seen.add(f); continue; }
    // 두 컴퓨터에서 동시에 고치면 동기화 프로그램이 사본을 하나 더 만든다. 나중에 고친 것을 원래 파일에 남긴다.
    const own = where(cal, uidOf(text)); if (own !== '.ics' && own !== f) { const main = read(path.join(a.dir, own)); if (main === null) continue; if (main === undefined || when(text) > when(main)) fs.writeFileSync(path.join(a.dir, own), text); fs.rmSync(p, { force: true }); if (items[f]) { delete items[f]; moved = true; } if (items[own]) items[own].at = ''; a.again = true; continue; }
    seen.add(f); if (had?.edits?.length || had?.gone) continue; if (had?.text !== text) { items[f] = { etag: hash(text), text, at }; moved = true; } else had.at = at;
  }
  for (const f of Object.keys(items)) if (!seen.has(f) && !items[f].fresh && !items[f].edits?.length && !items[f].gone) { delete items[f]; moved = true; }
  if (a.again) { delete a.again; return (await pull(a, cal, items)) || true; }
  return moved;
}
export async function push(a, cal, f, it, redo) {
  alive(a.dir); const p = path.join(a.dir, f); if (it.gone) { fs.rmSync(p, { force: true }); return null; }
  const was = read(p); if (was === null) throw new Refused(503); const text = was !== undefined && it.edits?.length && hash(was) !== it.etag ? redo(was, it.edits) : it.text; // 그사이 다른 컴퓨터가 고쳤으면 거기에 얹는다
  fs.writeFileSync(p, text); const st = fs.statSync(p); return { etag: hash(text), text, at: `${st.mtimeMs}|${st.size}` };
}
// 다른 컴퓨터에서 온 것을 바로 보이게 폴더를 지켜본다
export function look(a, f) { let late; try { const w = fs.watch(a.dir, { persistent: false }, () => { clearTimeout(late); late = setTimeout(f, 700); }); w.on('error', () => w.close()); return () => { clearTimeout(late); w.close(); }; } catch { return () => {}; } }
