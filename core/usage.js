// AI마다 이 앱에서 답한 횟수를 날마다 센다. 대화의 내용은 적지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import { data } from './setup.js';

const file = path.join(data, 'usage.json'), DAY = 86_400_000, key = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
let days = {}, late;
try { const d = JSON.parse(fs.readFileSync(file, 'utf8')).days; if (d && typeof d === 'object') days = d; } catch {}

export function tally(id) {
  const k = key(Date.now()), old = key(Date.now() - 60 * DAY); (days[k] ??= {})[id] = (days[k][id] ?? 0) + 1;
  for (const d of Object.keys(days)) if (d < old) delete days[d];
  late ??= setTimeout(() => { late = null; try { fs.writeFileSync(`${file}.tmp`, JSON.stringify({ days })); fs.renameSync(`${file}.tmp`, file); } catch (e) { console.error(e); } }, 1000);
}
// 오늘과, 오늘까지 이레
export const count = id => { const now = Date.now(); let week = 0; for (let n = 0; n < 7; n++) week += days[key(now - n * DAY)]?.[id] ?? 0; return { day: days[key(now)]?.[id] ?? 0, week }; };
