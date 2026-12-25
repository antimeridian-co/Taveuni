// 회사가 내놓은 프로그램을 받아 둔다. 최신 버전은 공개 등록부(ACP Registry)에서 보고, 파일은 회사가 올린 곳에서만 받아 지문을 맞춰 본다.
import { tr } from '../public/lang.js';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { createBrotliDecompress } from 'node:zlib';

const win = process.platform === 'win32', SYS = `${process.platform}-${process.arch}`;
const SPOT = `${{ win32: 'windows', darwin: 'darwin' }[process.platform] ?? 'linux'}-${process.arch === 'arm64' ? 'aarch64' : 'x86_64'}`;
export const at = { registry: 'https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json', npm: 'https://registry.npmjs.org/', github: 'https://api.github.com/repos/', files: 'https://github.com/' };
const json = async url => { const r = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { accept: 'application/json', 'user-agent': 'taveuni' } }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };
const NONE = () => new Error(tr`이 컴퓨터에서 쓸 수 있는 프로그램이 없습니다.`);

// def.from: 등록부에 적힌 파일을 받을 주소의 앞부분. def.npm: npm에 올린 묶음의 이름. def.release: GitHub에 올린 파일.
// 돌려주는 것: version, url, sum(방식과 지문), file(묶음 안에서 띄울 파일), args
export async function latest(def) {
  const a = (await json(at.registry)).agents?.find(x => x.id === def.agent), b = a?.distribution?.binary?.[SPOT], n = a?.distribution?.npx;
  const version = def.npm || def.release ? n?.package?.match(/^@?[^@]+@([\w.-]+)$/)?.[1] : a?.version;
  if (!version || !/^[\w.-]+$/.test(version)) throw NONE();
  if (def.npm) {
    const { dist } = await json(`${at.npm}${def.npm.name.replace('{sys}', SYS).replace('/', '%2f')}/${version}`), hash = dist?.integrity?.match(/^sha512-(.+)$/)?.[1];
    if (!hash || !dist.tarball.startsWith(at.npm)) throw NONE();
    return { version, url: dist.tarball, sum: ['sha512', 'base64', hash], file: `package/${def.npm.file.replace('{exe}', win ? '.exe' : '')}`, args: n.args ?? [], zip: true };
  }
  if (def.release) {
    const { repo, tag, file, run } = def.release, r = await json(`${at.github}${repo}/releases/tags/${encodeURIComponent(tag.replace('{version}', version))}`), f = r.assets?.find(x => x.name === file.replace('{sys}', SYS)), hash = f?.digest?.match(/^sha256:([0-9a-f]{64})$/)?.[1];
    if (!hash || !f.browser_download_url.startsWith(`${at.files}${repo}/releases/download/`)) throw NONE();
    return { version, url: f.browser_download_url, sum: ['sha256', 'hex', hash], file: run.replace('{exe}', win ? '.exe' : ''), args: n.args ?? [], zip: true };
  }
  if (!b?.sha256 || !b.archive.startsWith(def.from)) throw NONE();
  return { version, url: b.archive, sum: ['sha256', 'hex', b.sha256], file: path.posix.normalize(b.cmd.replaceAll('\\', '/')), args: b.args ?? [], zip: /\.(tar\.gz|tgz|zip)$/.test(new URL(b.archive).pathname) };
}

// 묶음 안에서 파일을 찾는다. 묶음마다 겉을 싼 폴더가 다를 수 있다.
function seek(dir, file) {
  const straight = path.join(dir, file); if (fs.existsSync(straight)) return straight;
  const name = path.basename(file), all = fs.readdirSync(dir, { recursive: true }).map(String).filter(f => path.basename(f) === name);
  return all.length ? path.join(dir, all.sort((a, b) => a.length - b.length)[0]) : null;
}

export async function get(p, dir, tell, signal) {
  const to = path.join(dir, p.version), done1 = exe => ({ exe, args: p.args, version: p.version }), have = fs.existsSync(to) && seek(to, p.file.replace(/\.br$/, ''));
  if (have) return done1(have);
  const r = await fetch(p.url, { signal }); if (!r.ok) throw new Error(tr`내려받지 못했습니다. 잠시 뒤 다시 시도하세요.`);
  const total = Number(r.headers.get('content-length') ?? 0), tmp = `${to}.tmp`, sum = createHash(p.sum[0]), pack = path.join(tmp, p.zip ? 'pack.zip' : path.basename(p.file)); let done = 0;
  fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
  try {
    const out = fs.createWriteStream(pack), end = new Promise((ok, no) => { out.on('error', no); out.on('finish', ok); });
    end.catch(() => {});
    for await (const c of r.body) { sum.update(c); done += c.length; if (!out.write(c)) await Promise.race([new Promise(ok => out.once('drain', ok)), end]); tell?.({ done, total }); }
    out.end(); await end;
    if (sum.digest(p.sum[1]) !== p.sum[2]) throw new Error(tr`받은 파일이 올바르지 않습니다. 다시 시도하세요.`);
    if (p.zip) { await promisify(execFile)(win ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar', ['-xf', path.basename(pack)], { cwd: tmp, windowsHide: true, signal }); fs.rmSync(pack); }
    let exe = seek(tmp, p.file); if (!exe) throw NONE();
    if (exe.endsWith('.br')) { await pipeline(fs.createReadStream(exe), createBrotliDecompress(), fs.createWriteStream(exe.slice(0, -3)), { signal }); fs.rmSync(exe); exe = exe.slice(0, -3); }
    if (!win && !/\.[cm]?js$/.test(exe)) fs.chmodSync(exe, 0o755);
    signal?.throwIfAborted();
    fs.rmSync(to, { recursive: true, force: true });
    for (let n = 0; ; n++) try { fs.renameSync(tmp, to); break; } catch (e) { if (n > 20) throw e; await new Promise(ok => setTimeout(ok, 500)); } // 백신이 새 파일을 살피는 동안은 옮기지 못한다
    return done1(path.join(to, path.relative(tmp, exe)));
  } catch (e) { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {} throw e; }
}
