// 비서가 컴퓨터를 돌볼 때 쓰는 도구. 상태는 바로 읽고, 지우거나 끄는 일은 카드로 올려 사용자가 승인한 것만 한다.
// 창 제목, 파일 이름, 폴더 이름은 비서에게 보내지 않는다. 사양, 프로그램 이름과 크기만 보낸다.
import { tr } from '../public/lang.js';
import { plain } from './spec.js';
import { cleaned } from './index.js';
import { hold } from '../watch/judge.js';
import { createHash } from 'node:crypto';
import { z } from 'zod';

export const tag = k => `p${createHash('sha1').update(k).digest('hex').slice(0, 6)}`;
const size = b => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1)}GB` : `${Math.round(b / 1048576)}MB`);
const ago = ms => (ms < 3600e3 ? tr`${Math.max(1, Math.round(ms / 60e3))}분 전` : ms < 86400e3 ? tr`${Math.round(ms / 3600e3)}시간 전` : tr`${Math.round(ms / 86400e3)}일 전`), DID = { clean: tr`정리`, trash: tr`휴지통으로 이동`, empty: tr`휴지통 비움`, quit: tr`끔`, slow: tr`속도 낮춤`, fast: tr`원래 속도로`, cut: tr`제거`, on: tr`시작 프로그램 켬`, off: tr`시작 프로그램 끔`, renew: tr`업데이트`, get: tr`설치`, stop: tr`서버 끔` };

// 제안과 기록에서 창 제목, 파일과 폴더, 프로젝트의 이름을 뺀다.
export const told = s => (s.src === 'grown' ? tr`용량이 늘어난 폴더` : s.kind === 'mem' ? tr`메모리를 많이 쓰는 프로그램` : s.kind === 'busy' ? tr`프로세서를 많이 쓰는 프로그램` : s.kind === 'work' ? s.title : `${s.title} (${s.why})`);
const past = l => `${{ trash: tr`파일`, stop: tr`개발` }[l.what] ?? l.name} ${DID[l.what] ?? ''}`;

export function helpers(care, watch, keeper = () => null) {
  const live = () => new Map([...(watch.A?.values() ?? [])].filter(a => a.can).map(a => [tag(a.k), a]));
  return [
    {
      name: 'computer', reads: true, input: {},
      about: tr`이 컴퓨터의 사양과 상태를 본다. 프로세서와 메모리를 많이 쓰는 프로그램, 드라이브의 남은 용량, 정리할 수 있는 것과 크기, 시작 프로그램, 최근에 한 일이 나온다.`,
      run: async () => {
        const [now, disks, junk, starts, spec] = await Promise.all([watch.glance(), care.drives(), care.soon(), care.starts(), care.spec().catch(() => null)]), L = [...(spec ? [plain(spec)] : []), tr`프로세서 ${now.point[2]}%, 메모리 ${size(now.point[4] * 1048576)} / ${size(now.total * 1048576)}, 컴퓨터를 켠 지 ${Math.floor(now.up / 86400)}일`];
        const st = now.st, how = v => [tr`여유`, tr`주의`, tr`부족`][v] ?? tr`재는 중`; if (st) L.push(tr`판단: 메모리 ${how(st.mem.at)} (${size(st.mem.left * 1048576)} 남음${st.mem.limit ? tr`, 맡아 둔 메모리는 한도의 ${Math.round(st.mem.commit / st.mem.limit * 100)}%` : ''}), 프로세서 ${how(st.cpu.at)}${st.cpu.avg === null ? '' : tr` (지난 1분 평균 ${Math.round(st.cpu.avg)}%)`}, 디스크 ${how(st.disk.at)}`);
        const why = (now.why ?? []).map(c => `${{ session: tr`세션`, folder: tr`개발 도구`, model: tr`언어 모델` }[c.type] ?? c.name} (${[...Object.entries(c.use).map(([k, v]) => (k === 'mem' || k === 'vram' ? `${k === 'mem' ? tr`메모리` : tr`그래픽 메모리`} ${size(v * 1048576)}` : `${k === 'cpu' ? tr`프로세서` : tr`그래픽`} ${Math.round(v)}%`)), ...c.told].join(', ')})${c.cure ? ` ${c.cure}` : ''}`); if (why.length) L.push(tr`모자란 원인: ${why.join(' / ')}`);
        L.push(tr`켜져 있는 프로그램 (끌 수 있는 것만 id가 있다. ‘제외’는 끄거나 늦추면 다른 일이 멈추는 것이다):`);
        const ids = live(), row = [...(watch.A?.values() ?? [])].sort((a, b) => b.use[1] - a.use[1]).filter(a => a.use[1] >= 150 || a.use[0] >= 2).slice(0, 25); for (const a of row) L.push(tr`  ${ids.has(tag(a.k)) ? `${tag(a.k)} ` : ''}${a.label}: 프로세서 ${Math.round(a.use[0])}%, 메모리 ${size(a.use[1] * 1048576)}${a.front ? tr`, 지금 앞에 있음` : ''}${a.sys ? tr`, 시스템` : a.win ? '' : tr`, 창 없음`}${ids.has(tag(a.k)) && hold(a, 'quit', watch) ? tr`, 제외: ${/‘/.test(hold(a, 'quit', watch)) ? tr`세션에서 사용 중` : hold(a, 'quit', watch)}` : ''}`);
        L.push(tr`드라이브:`); for (const d of disks.list) L.push(tr`  ${d.name} ${d.id}: ${size(d.total)} 가운데 ${size(d.free)} 남음${d.health && d.health !== tr`정상` ? tr`, 디스크 ${d.health}` : ''}${d.bin ? tr`, 휴지통 ${size(d.bin)}` : ''}`);
        L.push(tr`정리할 수 있는 것${junk.more ? tr` (아직 확인하는 중이라 지난번 크기가 섞여 있다)` : ''}:`); for (const j of junk.list) L.push(`  ${j.id}: ${j.name} ${size(j.size)}${j.stuck ? tr`, 사용 중이라 지금은 안 됨` : ''}. ${j.note}`);
        L.push(tr`시작 프로그램: ${starts.list.filter(s => s.on).map(s => `${s.can ? `${tag(s.id)} ` : ''}${s.name}`).join(', ')}`);
        const did = care.did().slice(0, 8); if (did.length) L.push(tr`최근에 한 일:`, ...did.map(l => `  ${ago(Date.now() - l.at)} ${past(l)}${l.size ? ` ${size(l.size)}` : ''}${l.undone ? tr`, 되돌림` : ''}`));
        const k = keeper(), v = k?.view(); if (v) L.push(tr`자동 처리: ${k.auto().map(j => `${j.id} ${j.name} ${j.on ? tr`켜짐` : tr`꺼짐`}`).join(', ')}`, tr`올려 둔 제안: ${v.list.map(told).join(' / ') || tr`없음`}`);
        return { text: L.join('\n') };
      },
    },
    {
      name: 'tidy', asks: true, about: tr`컴퓨터에서 지우거나 끌 것을 사용자에게 카드로 올린다. 사용자가 승인하면 앱이 바로 한다. computer로 본 id만 넣는다.`,
      input: { clean: z.array(z.string()).optional().describe(tr`정리할 것의 id`), quit: z.array(z.string()).optional().describe(tr`끌 프로그램의 id`), slow: z.array(z.string()).optional().describe(tr`속도를 낮출 프로그램의 id`), off: z.array(z.string()).optional().describe(tr`시작 프로그램에서 뺄 것의 id`), auto: z.array(z.string()).optional().describe(tr`앞으로 묻지 않고 자동으로 할 일의 id. junk, busy만 된다. 사용자가 자동으로 하라고 했을 때만 쓴다`) },
      card: ({ clean = [], quit = [], slow = [], off = [], auto = [] }) => {
        const jobs = [], L = live(), lost = [];
        for (const id of clean) { const j = (care.heap?.list ?? care.near)?.find(x => x.id === id); j && !j.stuck ? jobs.push({ op: 'clean', id, name: j.name, size: j.size }) : lost.push(id); }
        for (const [op, ids] of [['quit', quit], ['slow', slow]]) for (const id of ids) { const a = L.get(id); a ? jobs.push({ op, id: a.k, name: a.title ? `${a.label} ${a.title}` : a.label, label: a.label, size: op === 'quit' ? a.use[1] * 1048576 : 0, bare: op === 'quit' && !a.win, no: hold(a, op, watch) }) : lost.push(id); }
        for (const id of off) { const s = care.boot?.find(x => tag(x.id) === id && x.can && x.on); s ? jobs.push({ op: 'off', id: s.id, name: care.called(s) }) : lost.push(id); }
        for (const id of auto) { const j = keeper()?.auto().find(x => x.id === id); j ? jobs.push({ op: 'auto', id, name: j.name }) : lost.push(id); }
        if (lost.length || !jobs.length) return { error: tr`그런 id가 없거나 지금은 할 수 없다: ${lost.join(', ') || tr`비어 있음`}. computer로 다시 본다.` };
        return { part: { t: 'tidy', jobs } };
      },
      done: async (part, moved) => {
        const said = async (j, f) => { j.state = 'going'; moved(); try { j.got = await f(); } catch (e) { console.error(e); j.got = tr`실패`; } j.state = 'done'; moved(); };
        for (const j of part.jobs) await said(j, async () => {
          if (j.op === 'clean') { const d = await care.clean([j.id], null, { key: `ai:${j.id}` }); return d ? cleaned(d) : tr`실패`; }
          // 승인을 기다리는 동안 쓰기 시작했으면 하지 않는다
          if (['quit', 'slow'].includes(j.op) && !j.no) { const why = await watch.held(j.id, j.op); if (why) return tr`하지 않음. ${why}`; }
          if (j.op === 'quit') { const r = await care.quit(j.id, j.bare); return { gone: tr`꺼짐`, asks: tr`저장 확인 중`, back: tr`창은 닫혔지만 실행 중`, no: tr`실패` }[r.state]; }
          if (j.op === 'auto') return keeper().set(j.id, 'auto') ? tr`자동 처리 켜짐` : tr`실패`;
          if (j.op === 'slow') { await care.slow(j.id, true); return tr`속도 낮춤`; } const r = await care.start(j.id, false); return r.ok ? tr`시작 프로그램에서 꺼짐` : r.why || tr`실패`;
        });
        return tr`사용자가 승인했고 앱이 했다.\n${part.jobs.map(j => `${j.label ?? j.name}: ${j.got}`).join('\n')}`;
      },
    },
  ];
}
