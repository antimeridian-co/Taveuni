// 회사들이 내놓은 프로그램을 실제로 받아 인사까지 나눠 본다. 로그인은 하지 않는다. node build/meet.mjs [이름…]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const data = process.env.TAVEUNI_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'taveuni-meet-')), names = process.argv.slice(2);
const { plans } = await import('../engines/plans.js'), { agent, at } = await import('../engines/acp.js');
let bad = 0;
const hide = s => s.replace(/\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/g, '****-****').replace(/([?&](?:user_code|code|state|nonce|code_challenge)=)[^&\s"]+/g, '$1…');
for (const [id, def] of Object.entries(plans).filter(([id]) => !names.length || names.includes(id))) {
  const t = Date.now(), said = [], stop = new AbortController(), e = agent(def), late = setTimeout(() => stop.abort(), 240_000);
  at.trace = (way, m) => { if (said.length < 40) said.push(`${way} ${hide(typeof m === 'string' ? m.trim() : JSON.stringify(m))}`); };
  // 로그인할 차례가 되면 그만둔다. 거기까지 왔으면 받고, 켜고, 로그인을 묻는 데까지 된 것이다.
  let step = '', code = false; const no = await e.join({ port: 0, signal: stop.signal, open: () => { stop.abort(); }, tell: p => { if (p.login) { step = p.window ? 'window' : 'login'; code ||= !!p.code; if (p.code || p.window || !def.sign) setTimeout(() => stop.abort(), p.window ? 0 : 1500); else setTimeout(() => stop.abort(), 25_000); } } });
  clearTimeout(late); const ok = step !== '' || no === ''; if (!ok) bad++;
  console.log(`\n${ok ? 'ok ' : 'BAD'} ${id} ${((Date.now() - t) / 1000).toFixed(0)}s step=${step}${code ? ' code' : ''} ${no ?? ''}`); for (const x of said) console.log('   ', x.slice(0, 1800));
}
// 글자 화면에서 로그인하는 프로그램: 창이 뜨고, 닫히면 이어지는지 흉내 내는 프로그램으로 본다.
if (!names.length || names.includes('window')) {
  const cli = path.join(data, 'my program', 'cli.mjs'), mark = path.join(data, 'signed'); fs.mkdirSync(path.dirname(cli));
  fs.writeFileSync(cli, `import fs from 'node:fs'; import { createInterface } from 'node:readline';
const mark = ${JSON.stringify(mark)};
if (process.argv.includes('--login')) { fs.writeFileSync(mark, [process.env.FAKE_WAY, !!process.env.FAKE_HOME, process.stdout.isTTY].join(' ')); process.exit(0); }
createInterface({ input: process.stdin }).on('line', l => { const m = JSON.parse(l), say = x => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, ...x }) + '\\n'); if (m.method === 'initialize') say({ result: { protocolVersion: 1, authMethods: [{ id: 'x', type: 'terminal', args: ['--login'], env: { FAKE_WAY: 'a b' } }] } }); else if (!fs.existsSync(mark)) say({ error: { code: -32000, message: 'sign in' } }); else say({ result: { sessionId: 's', models: { availableModels: [{ modelId: 'm', name: 'M' }], currentModelId: 'm' } } }); });
`);
  const { save } = await import('../core/setup.js'); save({ links: { fake: { exe: cli, args: ['--acp'], version: '1' } } });
  const stop = new AbortController(), late = setTimeout(() => stop.abort(), 45_000), e = agent({ id: 'fake', title: 'Fake', maker: 'Fake', js: true, home: 'FAKE_HOME', clean: /^NONE_/ }); at.trace = null;
  const no = await e.join({ port: 0, signal: stop.signal, open() {}, tell() {} }); clearTimeout(late); const saw = fs.existsSync(mark) ? fs.readFileSync(mark, 'utf8') : ''; if (no !== '' || saw !== 'a b true true') bad++;
  console.log(`\n${no === '' && saw === 'a b true true' ? 'ok ' : 'BAD'} window ${no ?? 'stopped'} [${saw}]`);
}
await new Promise(ok => setTimeout(ok, 3000));
try { fs.rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch {}
process.exit(bad ? 1 : 0);
