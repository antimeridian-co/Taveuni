// 제안마다 푸는 방법. 무엇을 고를 수 있고, 고르면 무엇이 달라지는지를 그때의 값으로 만든다.
// op: 하는 일. picks: 고를 것(on은 미리 골라 둔 것). ways: 바로 할 수 없을 때 열어 볼 곳. from, all: 지금 값과 전체
// why: 근거, then: 하고 나면 생기는 일, back: 되돌리는 법, skip: 많이 쓰지만 뺀 것과 그 까닭, note: 그 밖에 알아 둘 것
import { tr } from '../public/lang.js';
import { hold } from '../watch/judge.js';

const MIN = 60_000, HOUR = 3600_000, DAY = 86400_000, MB = 1048576, GB = 1024 * MB;
export const big = b => (b >= 1000 * GB ? `${(b / GB / 1024).toFixed(1)}TB` : b >= 100 * GB ? `${Math.round(b / GB)}GB` : b >= 1000 * MB ? `${(b / GB).toFixed(1)}GB` : `${Math.round(b / MB)}MB`), long = ms => (ms < HOUR ? tr`${Math.max(1, Math.round(ms / MIN))}분` : ms < DAY ? tr`${Math.round(ms / HOUR)}시간` : tr`${Math.round(ms / DAY)}일`);

// 크기를 글로만 적어 둔 앞 판의 제안을 읽는다
const un = t => (parseFloat(t) || 0) * ({ TB: 1024 * GB, GB, MB }[String(t).slice(-2)] ?? 0);

// 지금은 할 수 없게 된 제안이면 null
export function plan(s, { care, watch }) {
  const a = s.act, A = watch.A, now = Date.now(), main = care.disk?.[0], room = d => (d ? { from: d.free, all: d.total, drive: d.id[0] === '/' ? d.name : d.id } : {});
  if (a?.op === 'quit' || s.key === 'mem') {
    if (!A) return { op: 'quit', picks: a ? [{ id: a.k, name: a.name, size: a.size, on: true }] : [], note: '' };
    const me = a && A.get(a.k), L = [...A.values()].filter(x => x.can && x.name !== 'Taveuni'); if (a && !me && s.key !== 'mem') return null;
    const pool = s.key === 'mem' ? L.filter(x => x.use[1] >= 300).sort((x, y) => y.use[1] - x.use[1]).slice(0, 14) : [me, ...L.filter(x => x !== me && x.label === me.label && !!x.win === !!me.win).sort((x, y) => y.use[1] - x.use[1])], no = new Map(pool.map(x => [x, hold(x, 'quit', watch)])), name = x => x.title || x.label;
    const picks = pool.filter(x => !no.get(x)).map(x => ({ id: x.k, name: name(x), pic: x.title && s.key !== 'mem' ? '' : x.pic, size: x.use[1] * MB, sub: x.seen ? tr`${long(now - x.seen)} 동안 사용 안 함` : tr`${long(now - watch.start0)} 넘게 사용 안 함`, idle: now - (x.seen || watch.start0) }));
    const best = picks.find(p => p.id === a?.k) ?? picks.filter(p => p.idle > 30 * MIN).at(a ? -1 : 0); if (best) best.on = true; for (const p of picks) delete p.idle; if (!picks.length && s.key !== 'mem') return null;
    const n = watch.now, st = n?.st?.mem, skip = pool.filter(x => no.get(x)).map(x => ({ name: name(x), pic: x.pic, size: x.use[1] * MB, sub: no.get(x) }));
    const why = a?.usual ? tr`평소 ${big(a.usual)}, 지금 ${big(me.use[1] * MB)}. 오래 켜 두면 이렇게 늘어나는 프로그램이 있습니다.` : !st ? '' : st.level ? tr`macOS의 메모리 상태는 ‘${st.level === 4 ? tr`부족` : tr`주의`}’입니다.` : st.low ? tr`남은 메모리가 ${big(st.left * MB)}, 전체의 ${Math.round(st.left / n.total * 100)}%입니다. 10%보다 적으면 느려지기 시작합니다.` : tr`프로그램이 예약한 메모리가 한도의 ${Math.round(st.commit / st.limit * 100)}%입니다. 80%를 넘으면 프로그램이 멈출 수 있습니다.`;
    return { op: picks.length ? 'quit' : '', picks, skip, from: (n?.point[4] ?? 0) * MB, all: (n?.total ?? 0) * MB, why, ...(n?.why?.some(c => c.stuck && c.type === 'service') && { note: (c => tr`${c.name}에서 메모리 ${big(c.stuck * MB)}를 차지하고 있지만 사용하지 않습니다. ${c.cure}`)(n.why.find(c => c.stuck && c.type === 'service')) }), then: picks.length ? tr`창이 닫힙니다. 저장하지 않은 내용이 있으면 프로그램이 먼저 묻습니다.` : '', back: picks.length ? tr`프로그램을 다시 열면 됩니다.` : '' };
  }
  if (a?.op === 'slow') { const x = A?.get(a.k); if (A && (!x || x.slow)) return null; if (x && hold(x, 'slow', watch)) return null; const all = watch.now?.st?.cpu.avg;
    return { op: 'slow', picks: [{ id: a.k, name: a.name, on: true }], why: [a.cpu && tr`지난 ${long(a.ms)} 동안 평균 ${Math.round(a.cpu)}%를 사용했습니다.`, all >= 80 && tr`전체 사용률은 ${Math.round(all)}%입니다.`].filter(Boolean).join(' '), then: tr`이 프로그램은 느려지고 다른 프로그램이 먼저 처리됩니다. 꺼지지는 않습니다.`, back: x && !x.win ? tr`‘자원’에서 원래 속도로 되돌릴 수 있습니다.` : tr`창을 열면 원래대로 돌아옵니다.` }; }
  if (a?.op === 'off') {
    const L = care.boot?.filter(x => x.on && x.can), me = L?.find(x => x.id === a.id); if (L && !me) return null;
    return { op: 'off', picks: L ? [me, ...L.filter(x => x !== me)].slice(0, 14).map(x => ({ id: x.id, name: care.called(x), pic: x.pic, sub: care.book[x.exe]?.maker ?? '', on: x === me })) : [{ id: a.id, name: a.name, on: true }], then: tr`컴퓨터를 켤 때 실행되지 않습니다. 열기 전까지 알림과 업데이트를 받지 못할 수 있습니다.`, back: tr`‘프로그램’의 ${process.platform === 'darwin' ? tr`로그인 항목` : tr`시작 프로그램`}에서 다시 켤 수 있습니다.` };
  }
  if (a?.op === 'clean') {
    const had = a.picks ?? a.ids.map((id, i) => ({ id, name: a.list[i]?.[0] ?? id, size: a.ids.length === 1 ? a.size : un(a.list[i]?.[1]) })), ids = new Set(a.ids), more = (care.heap?.list ?? []).filter(j => !ids.has(j.id) && !j.stuck && !j.items && !j.trash && j.size >= 500 * MB).map(j => ({ id: j.id, name: j.name, sub: j.note, size: j.size }));
    return { op: 'clean', picks: [...had.map(p => ({ ...p, on: true })), ...more], ...room(main), why: tr`프로그램을 빨리 열기 위해 저장해 둔 파일입니다. 지우기 전에 다시 확인해 사용 중인 파일은 제외합니다.`, then: tr`처음 한 번은 느리게 열리거나 다시 내려받을 수 있습니다.`, back: tr`되돌릴 수 없지만, 필요한 파일은 프로그램이 다시 만듭니다.` };
  }
  if (a?.op === 'remake') return { op: 'clean', only: 'remake', picks: a.picks, ...room(main), why: tr`두 달 넘게 바뀌지 않은 코드 폴더의 패키지입니다.`, then: tr`그 코드를 실행하려면 패키지를 다시 설치해야 합니다.`, back: tr`설치 명령으로 다시 받을 수 있습니다.` };
  if (a?.op === 'bin') { const d = care.disk?.find(d => d.id === a.drive); return { op: 'bin', picks: a.picks.map(p => ({ ...p, on: true, sub: tr`${long(now - p.at)} 전에 ${p.dir}에서 삭제` })), ...room(d), why: tr`버린 지 한 달이 넘은 파일입니다.`, back: tr`되돌릴 수 없습니다.` }; }
  if (a?.op === 'stop') { const picks = a.picks.filter(p => !watch.P || watch.P.get(p.pid)?.born === p.born).map(p => ({ id: String(p.pid), name: `${p.name} ${p.port}`, size: p.mem * MB, sub: tr`${long(now - p.at)} 동안 실행` })); return picks.length ? { op: 'stop', picks, why: tr`3일 넘게 켜져 있고, 지금 접속한 곳이 없고, 프로세서를 거의 쓰지 않습니다.`, then: tr`이 주소로 접속할 수 없습니다. 서버가 메모리에만 둔 내용은 사라집니다.`, back: tr`처음 실행한 명령으로 다시 켤 수 있습니다.` } : null; }
  if (a?.op === 'mode') return { op: 'mode', picks: [], note: tr`설치 파일, 휴지통, 코드 폴더는 제외합니다.` };
  if (s.kind === 'news') { const L = care.newer().list.filter(x => x.state !== 'done' && !x.mine); if (care.fresh && !L.length) return null; return { op: 'renew', picks: L.sort((x, y) => !!y.tool - !!x.tool || (x.kind === 'part') - (y.kind === 'part') || x.run - y.run).map(x => ({ id: x.id, name: x.name, pic: x.pic, sub: x.state === 'no' ? x.why : `${x.from} → ${x.to}`, used: x.run, tag: x.run ? tr`실행 중` : '', state: x.state ?? '', on: !x.run && x.kind !== 'part' })), note: tr`하나씩 차례로 설치합니다. 실행 중인 프로그램은 닫힐 수 있습니다.` }; }
  if (/^full:/.test(s.key)) {
    const d = care.disk?.find(d => d.id === s.look.drive), safe = d === main ? (care.heap?.list ?? []).filter(j => j.on && !j.trash && !j.items).reduce((n, j) => n + j.size, 0) : 0, look = way => ({ pc: 'disk', drive: s.look.drive, way });
    return { picks: [], ways: [safe >= GB && { name: tr`캐시 정리`, size: safe, look: look('junk') }, d?.bin >= GB && { name: tr`휴지통`, size: d.bin, look: look('junk') }, { name: tr`큰 파일`, look: look('large') }, { name: tr`큰 폴더`, look: look('folder') }].filter(Boolean), ...room(d), note: '' };
  }
  if (/^sick:/.test(s.key)) return { picks: [], ways: [{ name: tr`큰 폴더`, look: s.look }], note: tr`중요한 파일부터 다른 드라이브나 클라우드에 복사하세요.` };
  return { picks: [], ways: s.look?.pc ? [{ name: s.look.p ?? tr`전체 보기`, look: s.look }] : [], note: '' };
}
