// 파일 이름 찾기. 윈도우는 care.exe가 드라이브의 목록을 들고 있고, 맥은 Spotlight에 묻는다.
// 쓰는 법: 띄어쓰기는 모두, |는 하나라도, !는 빼기, "따옴표"는 그대로, *와 ?, ext: size: dm: path: folder: file:
import { spawn, execFile } from 'node:child_process';
import { createInterface } from 'node:readline';
import fs from 'node:fs';
import path from 'node:path';

export const TYPES = { doc: 'pdf;doc;docx;xls;xlsx;ppt;pptx;hwp;hwpx;txt;md;rtf;csv;odt;ods;odp;pages;numbers;key;epub', pic: 'jpg;jpeg;png;gif;webp;bmp;tif;tiff;heic;heif;svg;psd;ai;raw;cr2;cr3;nef;arw;dng;exr;hdr;ico;avif', video: 'mp4;mov;mkv;avi;webm;wmv;m4v;mpg;mpeg;ts;flv;mts', audio: 'mp3;wav;flac;m4a;aac;ogg;opus;wma;aif;aiff;mid', zip: 'zip;7z;rar;tar;gz;tgz;bz2;xz;iso;dmg;egg;alz', app: 'exe;msi;msix;bat;cmd;ps1;lnk;app;pkg;jar', model: '3dm;skp;dwg;dxf;rvt;blend;fbx;obj;stl;3ds;max;step;stp;iges;igs;glb;gltf;usdz;ply;rbxl;rbxm;gh;ghx' };
const UNIT = { '': 1, b: 1, k: 1024, kb: 1024, m: 1048576, mb: 1048576, g: 1073741824, gb: 1073741824, t: 1099511627776, tb: 1099511627776 }, MAX = 9e15, DAY = 86400;
const bytes = s => { const m = s.match(/^([\d.]+)\s*([kmgt]?b?)$/); return m ? Math.round(m[1] * UNIT[m[2]]) : null; };
const at = d => Math.floor(d.getTime() / 1000);
function when(s) {
  const n = new Date(), d0 = new Date(n.getFullYear(), n.getMonth(), n.getDate()), w0 = new Date(d0); w0.setDate(d0.getDate() - ((d0.getDay() + 6) % 7)); const add = (d, k) => { const x = new Date(d); x.setDate(x.getDate() + k); return x; }, mo = k => new Date(n.getFullYear(), n.getMonth() + k, 1);
  const T = { today: [d0, add(d0, 1)], yesterday: [add(d0, -1), d0], thisweek: [w0, add(w0, 7)], lastweek: [add(w0, -7), w0], thismonth: [mo(0), mo(1)], lastmonth: [mo(-1), mo(0)], thisyear: [new Date(n.getFullYear(), 0, 1), new Date(n.getFullYear() + 1, 0, 1)] }[s]; if (T) return [at(T[0]), at(T[1]) - 1];
  const m = s.match(/^(\d{4})(?:[-./](\d{1,2}))?(?:[-./](\d{1,2}))?$/); if (!m) return null; const a = new Date(m[1], (m[2] ?? 1) - 1, m[3] ?? 1), b = m[3] ? add(a, 1) : m[2] ? new Date(m[1], +m[2], 1) : new Date(+m[1] + 1, 0, 1); return [at(a), at(b) - 1];
}
function range(s, read) {
  const two = v => { const r = read(v); return r === null ? null : Array.isArray(r) ? r : [r, r]; }; let m;
  if ((m = s.match(/^(.*)\.\.(.*)$/))) { const a = m[1] ? two(m[1]) : [0], b = m[2] ? two(m[2]) : [0, MAX]; return a && b && [a[0], b[1]]; }
  if ((m = s.match(/^(>=|<=|>|<)(.+)$/))) { const r = two(m[2]); return r && { '>': [r[1] + 1, MAX], '>=': [r[0], MAX], '<': [0, r[0] - 1], '<=': [0, r[1]] }[m[1]]; }
  return two(s);
}
const glob = s => `^${s.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`;
// 물음을 묶음과 조건으로 나눈다. [[조건, 조건(또는)], [조건]](그리고)
export function ask(q) {
  const words = String(q).normalize('NFC').match(/(?:[^\s"|]|"[^"]*"?|\|)+/g) ?? [], groups = [];
  for (const w of words) {
    const terms = w.split(/\|(?=(?:[^"]*"[^"]*")*[^"]*$)/).filter(Boolean).flatMap(x => {
      let not = false; if (x[0] === '!') { not = true; x = x.slice(1); } const quoted = x.includes('"'), s = x.replace(/"/g, '').toLowerCase(), m = s.match(/^([a-z]+):(.*)$/); if (!s) return [];
      if (m) { const [, k, v] = m; if (k === 'ext' && v) return [{ not, k: 'ext', a: v.replace(/[,.]/g, x => (x === ',' ? ';' : '')) }]; if (TYPES[k] && !v) return [{ not, k: 'ext', a: TYPES[k] }]; if (k === 'folder' || k === 'file') return [[{ not, k: 'dir', a: k === 'folder' ? '1' : '0' }], ...(v ? [[{ not: false, k: 'name', a: v }]] : [])]; if (k === 'path' && v) return [{ not, k: 'path', a: v.replace(/\//g, path.sep) }]; if (k === 'size') { const r = range(v, bytes); return r ? [{ not, k: 'size', a: r[0], b: r[1] }] : []; } if (k === 'dm') { const r = range(v, when); return r ? [{ not, k: 'time', a: r[0], b: r[1] }] : []; } }
      if (!quoted && /[*?]/.test(s)) return [{ not, k: 'glob', a: glob(s) }]; if (/[\\/]/.test(s)) return [{ not, k: 'path', a: s.replace(/\//g, path.sep) }]; return [{ not, k: 'name', a: s }];
    });
    for (const t of terms.filter(Array.isArray)) groups.push(t); const l = terms.filter(t => !Array.isArray(t)); if (l.length) groups.push(l);
  }
  return groups;
}
const wire = g => g.map(l => l.map(t => [t.not ? 1 : 0, t.k, t.a, t.b ?? ''].join('\x1d')).join('\x1f')).join('\x1e');

// ---- 윈도우. 10분 동안 쓰지 않으면 목록을 내려 메모리를 돌려준다.
class Win {
  constructor(exe, store) { Object.assign(this, { exe, store, asks: new Map(), n: 0, ready: false }); }
  up() { clearTimeout(this.rest); this.rest = setTimeout(() => this.end(), 10 * 6e4); this.rest.unref?.(); if (this.p) return; const p = this.p = spawn(this.exe, ['find', this.store, ...(process.env.TAVEUNI_ROOTS?.split(';') ?? [])], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }); p.stdin.on('error', () => {}); p.on('error', () => {}); p.on('close', () => { if (this.p === p) { this.p = null; this.ready = false; for (const a of this.asks.values()) a.ok({ list: a.list, total: 0, busy: true }); this.asks.clear(); } });
    createInterface({ input: p.stdout }).on('line', l => { const f = l.split('\t'), a = this.asks.get(f[1]); if (f[0] === 'D') { this.ready = true; this.done?.(+f[1]); } else if (f[0] === 'F') a?.list.push({ dir: f[2] === '1', size: +f[3], at: +f[4] * 1000, p: f.slice(5).join('\t') }); else if (a) { this.asks.delete(f[1]); a.ok(f[0] === 'R' ? { list: a.list, total: +f[2], ms: +f[3], busy: f[4] === '1', count: +f[5] } : { list: [], total: 0 }); } }); }
  find(q, { limit = 100, sort = 'name' } = {}) { this.up(); const g = ask(q), id = String(++this.n); return new Promise(ok => { this.asks.set(id, { list: [], ok }); this.p.stdin.write(`Q\t${id}\t${limit}\t${sort}\t${wire(g).replace(/[\t\n]/g, ' ')}\n`); }); }
  end() { clearTimeout(this.rest); this.p?.stdin.end(); this.p = null; this.ready = false; }
}
// ---- 맥
const q1 = s => s.replace(/["\\*]/g, '\\$&'), iso = t => new Date(t * 1000).toISOString();
export const spot = g => g.map(l => `(${l.map(t => { const s = { name: () => `kMDItemFSName == "*${q1(t.a)}*"cd`, glob: () => `kMDItemFSName == "${t.a.slice(1, -1).replace(/\.\*/g, '*').replace(/(?<!\\)\./g, '?').replace(/\\(.)/g, '$1').replace(/"/g, '')}"cd`, ext: () => `(${t.a.split(';').map(e => `kMDItemFSName == "*.${q1(e)}"c`).join(' || ')})`, dir: () => `kMDItemContentType ${t.a === '1' ? '==' : '!='} "public.folder"`, size: () => `(kMDItemFSSize >= ${t.a} && kMDItemFSSize <= ${t.b})`, time: () => `(kMDItemFSContentChangeDate >= $time.iso(${iso(t.a)}) && kMDItemFSContentChangeDate <= $time.iso(${iso(Math.min(t.b, 4e9))}))`, path: () => 'kMDItemFSName == "*"' }[t.k](); return t.not ? `!(${s})` : s; }).join(' || ')})`).join(' && ');
class Mac {
  ready = true; up() {} end() {}
  find(q, { limit = 100, sort = 'name' } = {}) {
    const g = ask(q); if (!g.length) return Promise.resolve({ list: [], total: 0 }); const paths = g.filter(l => l.some(t => t.k === 'path'));
    return new Promise(ok => execFile('mdfind', ['-0', spot(g)], { maxBuffer: 256e6, timeout: 20_000 }, (e, out) => {
      let l = String(out ?? '').split('\0').filter(Boolean); if (paths.length) l = l.filter(p => paths.every(o => o.some(t => t.k !== 'path' || p.toLowerCase().includes(t.a) !== t.not))); const total = l.length;
      const see = p => { try { const s = fs.lstatSync(p); return { dir: s.isDirectory(), size: s.isDirectory() ? 0 : s.size, at: s.mtimeMs, p }; } catch { return null; } }, name = (a, b) => path.basename(a.p ?? a).localeCompare(path.basename(b.p ?? b));
      const r = sort === 'name' ? l.sort(name).slice(0, limit).map(see) : l.slice(0, 20000).map(see).filter(Boolean).sort((a, b) => (sort === 'size' ? b.size - a.size : b.at - a.at)).slice(0, limit); ok({ list: r.filter(Boolean), total, ms: 0, busy: false });
    }));
  }
}
export const finder = (exe, data) => (process.platform === 'darwin' ? new Mac() : new Win(exe, path.join(data, 'names.bin')));
