// 비서가 캘린더를 볼 때 쓰는 도구. 사용자가 설정에서 켠 동안만 답한다.
import { tr, place } from '../public/lang.js';
import { z } from 'zod';
const OFF = { text: tr`사용자가 비서의 캘린더 보기를 꺼 두었다. 설정의 내 비서에서 켤 수 있다.` }, DAY = 864e5;
const day = t => new Date(t).toLocaleDateString('sv'), time = t => new Date(t).toLocaleTimeString('sv').slice(0, 5), W = t => new Date(t).toLocaleDateString(place, { weekday: 'short' }), from = s => (/^\d{4}-\d\d-\d\d$/.test(s ?? '') ? new Date(`${s}T00:00`).getTime() : null);
const line = e => `${e.day} (${W(e.at)}) ${e.all ? tr`종일` : `${time(e.at)}–${time(e.end)}`} ${e.kind === 'todo' ? tr`할 일: ` : e.kind === 'memo' ? tr`메모: ` : ''}${e.title}${e.place ? `, ${e.place}` : ''}${e.done ? tr` (끝냄)` : ''}`;
export const calTools = (cal, ok) => [
  {
    name: 'calendar', reads: true, about: tr`사용자의 캘린더를 본다. 일정, 날짜 있는 할 일, 메모가 나온다.`,
    input: { from: z.string().optional().describe(tr`첫날. 2026-01-31 꼴. 비우면 오늘`), to: z.string().optional().describe(tr`마지막 날. 비우면 첫날부터 이레`) },
    run: i => { if (!ok()) return OFF; const a = from(i.from) ?? from(day(Date.now())), b = Math.min((from(i.to) ?? a + 6 * DAY) + DAY, a + 92 * DAY), l = cal.range(a, b); return { text: l.length ? l.slice(0, 200).map(line).join('\n') : tr`그 사이에 적힌 것이 없다.` }; },
  },
  {
    name: 'event', about: tr`사용자가 시킨 일정을 캘린더에 적는다.`,
    input: { title: z.string().min(1), start: z.string().describe(tr`시작. 종일이면 2026-01-31, 시각이 있으면 2026-01-31T16:00`), end: z.string().optional().describe(tr`끝. 시작과 같은 꼴`), place: z.string().optional(), note: z.string().optional() },
    run: i => { if (!ok()) return OFF; const r = cal.add({ kind: 'event', ...i }); return r.error ? { text: r.error } : { text: tr`적었다.`, part: { t: 'desk', did: 'event', text: `${i.start.replace('T', ' ')} ${i.title}`.slice(0, 300), undo: r.undo } }; },
  },
];
