// 지난 24시간의 기록을 따로 떨어진 일꾼에서 훑는다. 앱의 대화는 멈추지 않는다.
import fs from 'node:fs';
import { parentPort, workerData } from 'node:worker_threads';
import { files, fresh, scan } from './claude.js';
const { from, part, parts } = workerData;
for (const { f, id, dir, size } of files(from).sort((a, b) => b.size - a.size).filter((_, n) => n % parts === part)) {
  const s = fresh(); s.dir = dir; let fd;
  try { fd = fs.openSync(f, 'r'); const end = scan(fd, size, from, s); delete s.out; parentPort.postMessage({ f, id, end, s }); } catch {} finally { if (fd) fs.closeSync(fd); }
}
parentPort.postMessage(null);
