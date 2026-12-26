// 대화와 설정을 두는 폴더. 처음에는 앱이 정한 폴더(local)이고, 설정에서 다른 폴더로 옮길 수 있다.
// 옮긴 자리는 local의 place.json에 적는다. dir: 지금 자리, next: 다시 켤 때 갈 자리, how: move 옮기기, use 그 폴더에 있는 것 쓰기
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { setTimeout as rest } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { carry, clear, STAY } from './carry.js';

export const app = path.dirname(path.dirname(fileURLToPath(import.meta.url))); // 앱의 맨 위 폴더
export const local = process.env.TAVEUNI_DATA ? path.resolve(process.env.TAVEUNI_DATA) : path.join(app, 'data'); // 캐시와 창 위치처럼 이 컴퓨터에만 맞는 것은 늘 여기에 둔다
const file = path.join(local, 'place.json'), there = d => { try { return fs.statSync(d).isDirectory(); } catch { return false; } };
fs.mkdirSync(local, { recursive: true });
let now = {}; try { now = JSON.parse(fs.readFileSync(file, 'utf8')) ?? {}; } catch {}
function write(v) { now = v; if (!v.dir && !v.next) return fs.rmSync(file, { force: true }); fs.writeFileSync(`${file}.tmp`, JSON.stringify(v)); fs.renameSync(`${file}.tmp`, file); }

export let data = now.dir || local;
export let moved = null; // 이번에 켜면서 한 일. { to } 또는 { why }
if (data !== local && !there(data)) await wait();
if (now.next) {
  const { next, how, pid } = now, from = data, set = d => write(d === local ? {} : { dir: d });
  // 앞의 서버가 다 쓰고 끝날 때까지 기다린다
  for (let n = 0; pid && pid !== process.pid && n < 60; n++) { try { process.kill(pid, 0); } catch { break; } await rest(250); }
  try {
    if (how === 'move') { carry(from, next); rooms(from, next); }
    data = next; set(next); moved = { to: next, how, left: how === 'move' && !clear(from, local) };
  } catch (e) { data = from; set(from); moved = { why: e.code ?? e.message }; console.error(e); }
}
// 다시 켤 때 갈 자리를 적어 둔다
export const go = (next, how) => write({ ...(data !== local && { dir: data }), next, how, pid: process.pid });

// 이 폴더 안에 있던 방의 자리를 새 자리로 고쳐 적는다
function rooms(from, to) {
  const f = path.join(to, 'rooms.json'); if (!fs.existsSync(f)) return;
  const l = JSON.parse(fs.readFileSync(f, 'utf8')); for (const r of l) { const rel = path.relative(from, r.folder ?? ''); if (r.folder && rel && !rel.startsWith('..') && !path.isAbsolute(rel)) r.folder = path.join(to, rel); }
  fs.writeFileSync(f, JSON.stringify(l));
}
// 비었는지, Taveuni의 자료가 있는지
export function inside(dir) {
  let l = []; try { l = fs.readdirSync(dir).filter(n => !STAY.test(n) && !/^(desktop\.ini|\.DS_Store|Thumbs\.db)$/i.test(n)); } catch {}
  return !l.length ? '' : l.includes('setup.json') || (l.includes('rooms.json') && l.includes('home')) ? 'ours' : 'full';
}

// 옮겨 둔 폴더가 없으면(드라이브를 뺐을 때) 빈 앱을 켜지 않고, 그 폴더가 보일 때까지 까닭을 적은 화면을 보인다.
async function wait() {
  const read = l => { try { return JSON.parse(fs.readFileSync(path.join(app, 'public', 'lang', `${l}.json`), 'utf8')); } catch { return {}; } }, lang = (process.env.TAVEUNI_LANG || Intl.DateTimeFormat().resolvedOptions().locale).slice(0, 2).toLowerCase();
  const book = lang === 'ko' ? {} : { ...read('en'), ...read(lang) }, tr = ([s]) => book[s] ?? s, esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`), port = Number(process.env.TAVEUNI_PORT) || 4317, key = `/new-${randomUUID()}`;
  const html = fs.readFileSync(path.join(app, 'public', 'plain.html'), 'utf8').replace('lang="ko"', `lang="${lang}"`), page = v => html.replace(/\{(title|body|to|go)\}/g, (_, k) => esc(v[k]));
  const lost = { title: tr`저장 위치를 찾지 못했습니다.`, body: `${data}\n${tr`드라이브를 연결하면 다시 열립니다.`}`, to: key, go: tr`기본 위치에서 새로 시작` }, open = { title: tr`여는 중`, body: data, to: '/', go: tr`다시 시도` };
  await new Promise((done, fail) => {
    let bye = false, tries = 0;
    const s = http.createServer((q, r) => {
      const url = String(q.url), end = (code, type, body, more = {}) => { r.writeHead(code, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', connection: 'close', 'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'", ...more }); r.end(body); };
      if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(q.headers.host)) return end(403, 'text/plain', '');
      if (url === '/icon.png' || url === '/mark.svg') return end(200, url === '/icon.png' ? 'image/png' : 'image/svg+xml', fs.readFileSync(path.join(app, 'public', url.slice(1))));
      if (url.startsWith('/shell')) {
        if (q.headers['x-taveuni'] !== 'shell') return end(403, 'text/plain', '');
        if (url.includes('do=quit')) { bye = true; setTimeout(() => process.exit(0), 4000); return end(200, 'text/plain', ''); }
        return bye ? end(200, 'application/json', JSON.stringify({ b: 'x', n: 1, view: {}, jobs: [{ n: 1, do: 'quit' }] })) : end(503, 'text/plain', '');
      }
      const fresh = url === key; if (fresh) { write({}); data = local; }
      const ok = fresh || there(data); if (ok) r.on('finish', () => { s.close(() => done()); s.closeAllConnections(); });
      if (url !== '/' && !fresh) return end(302, 'text/plain', '', { location: '/' });
      end(200, 'text/html', page(ok ? { ...open, body: fresh ? '' : data } : lost), { refresh: ok ? '4; url=/' : '3; url=/' });
    });
    s.on('error', e => { if (e.code === 'EADDRINUSE' && process.env.TAVEUNI_WAIT && tries++ < 20) return void setTimeout(() => s.listen(port, '127.0.0.1'), 1000); if (e.code === 'EADDRINUSE') process.exit(0); fail(e); });
    s.listen(port, '127.0.0.1');
  });
}
