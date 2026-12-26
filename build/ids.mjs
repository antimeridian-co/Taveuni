// 캘린더 로그인에 쓰는 앱 번호를 cal/ids.json에 적는다. 이 파일은 저장소에 올리지 않는다.
// node build/ids.mjs [구글에서 내려받은 파일]   파일을 적지 않으면 다운로드 폴더에서 가장 새것을 찾는다
// 배포할 때는 저장소의 비밀 값 CAL_IDS에 cal/ids.json의 내용을 넣어 둔다. 값은 화면에 쓰지 않는다.
import fs from 'node:fs'; import path from 'node:path'; import { homedir } from 'node:os'; import { fileURLToPath } from 'node:url';
const to = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'cal', 'ids.json'), stop = (text, n = 1) => { console.log(text); process.exit(n); };
if (process.env.CI && !process.env.CAL_IDS) stop('CAL_IDS가 없어 로그인으로 잇는 캘린더를 빼고 만든다.', 0);
let ids = {}; try { ids = JSON.parse(fs.readFileSync(to, 'utf8')); } catch {}
if (process.env.CAL_IDS) ids = JSON.parse(process.env.CAL_IDS);
else {
  const dir = path.join(homedir(), 'Downloads'), time = f => fs.statSync(f).mtimeMs;
  const from = process.argv[2] ?? fs.readdirSync(dir).filter(f => /^client_secret.*\.json$/i.test(f)).map(f => path.join(dir, f)).sort((a, b) => time(b) - time(a))[0];
  if (!from) stop('다운로드 폴더에 client_secret으로 시작하는 파일이 없습니다.');
  const all = JSON.parse(fs.readFileSync(from, 'utf8')), g = all.installed; if (!g?.client_id) stop(all.web ? '웹 애플리케이션용 파일입니다. 데스크톱 앱으로 다시 만드세요.' : '구글에서 받은 파일이 아닙니다.');
  ids.google = { id: g.client_id, ...(g.client_secret && { secret: g.client_secret }) };
}
fs.writeFileSync(to, JSON.stringify(ids), { mode: 0o600 }); console.log(`저장했습니다: ${Object.keys(ids).join(', ')}`);
