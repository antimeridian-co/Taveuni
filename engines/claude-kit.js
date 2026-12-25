// Claude 연결에 필요한 부품. 앱에 넣어 나눠 주지 않고, 사용자가 처음 연결할 때 npm에서 받는다.
// 받을 주소와 지문은 package-lock.json에 적힌 것만 쓰고, 지문이 다르면 버린다.
import { tr } from '../public/lang.js';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { app, data } from '../core/setup.js';

const SDK = '@anthropic-ai/claude-agent-sdk', BIN = `${SDK}-${process.platform}-${process.arch}`, name = process.platform === 'win32' ? 'claude.exe' : 'claude';
const lock = JSON.parse(fs.readFileSync(path.join(app, 'package-lock.json'), 'utf8')).packages, version = lock[`node_modules/${SDK}`].version;
const shelf = path.join(data, 'engine', version, 'node_modules');

// npm install로 받은 것이 있으면 그것을 쓴다.
export const kit = () => [path.join(app, 'node_modules'), shelf].map(d => path.join(d, SDK, 'sdk.mjs')).find(f => fs.existsSync(f)) ?? null;
export const exe = path.join(shelf, BIN, name);

export async function install(tell, program) {
  const list = [!kit() && SDK, program && !fs.existsSync(exe) && BIN].filter(Boolean).map(n => ({ n, ...lock[`node_modules/${n}`] }));
  if (!list.length) return;
  if (list.some(p => !p.resolved || !p.integrity?.startsWith('sha512-'))) throw new Error(tr`이 컴퓨터에서 쓸 수 있는 Claude Code가 없습니다.`);
  const stop = new AbortController();
  try {
    const got = await Promise.all(list.map(p => fetch(p.resolved, { signal: stop.signal })));
    if (got.some(r => !r.ok)) throw new Error(tr`내려받지 못했습니다. 잠시 뒤 다시 해 보세요.`);
    const total = got.reduce((n, r) => n + Number(r.headers.get('content-length') ?? 0), 0);
    let done = 0;
    for (const [i, r] of got.entries()) {
      const part = [], sum = createHash('sha512');
      for await (const c of r.body) { part.push(c); sum.update(c); done += c.length; tell({ done, total }); }
      if (`sha512-${sum.digest('base64')}` !== list[i].integrity) throw new Error(tr`받은 파일이 올바르지 않습니다. 다시 해 보세요.`);
      const to = path.join(shelf, list[i].n), tmp = `${to}.tmp`;
      fs.rmSync(tmp, { recursive: true, force: true });
      untar(await promisify(zlib.gunzip)(Buffer.concat(part)), tmp);
      fs.rmSync(to, { recursive: true, force: true });
      fs.renameSync(tmp, to);
    }
  } catch (e) { stop.abort(); throw e; }
  // 받은 부품이 zod를 찾을 수 있게 앱에 있는 것을 옆에 둔다.
  if (!fs.existsSync(path.join(shelf, 'zod'))) fs.cpSync(path.join(app, 'node_modules', 'zod'), path.join(shelf, 'zod'), { recursive: true });
}

function untar(b, to) {
  let long;
  for (let p = 0; p + 512 <= b.length && b[p];) {
    const str = (at, n) => b.toString('utf8', p + at, p + at + n).replace(/\0[^]*$/, ''), size = parseInt(str(124, 12), 8) || 0, kind = b[p + 156], body = b.subarray(p + 512, p + 512 + size);
    const full = long ?? (str(257, 5) === 'ustar' && str(345, 155) ? `${str(345, 155)}/${str(0, 100)}` : str(0, 100));
    long = undefined;
    if (kind === 120) long = /\d+ path=(.+)\n/.exec(body.toString('utf8'))?.[1];
    else if (kind === 48 || kind === 0) {
      const rel = full.split('/').slice(1).join('/'), f = path.resolve(to, rel);
      if (!rel || !f.startsWith(path.resolve(to) + path.sep)) throw new Error(tr`받은 파일이 올바르지 않습니다. 다시 해 보세요.`);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, body, { mode: path.basename(f) === name ? 0o755 : 0o644 });
    }
    p += 512 + Math.ceil(size / 512) * 512;
  }
}
