// 비서의 책상: 사용자가 챙겨 달라고 한 일, 그리고 비서가 쓰는 도구.
import { tr, place } from '../public/lang.js';
import { told } from '../care/help.js';
import fs from 'node:fs';
import { z } from 'zod';
import { put } from './files.js';
import { byId, all } from './people.js';
import { today } from './base.js';

const pad = n => String(n).padStart(2, '0');
const local = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const week = d => d.toLocaleDateString(place, { weekday: 'short' });
const DOING = { rest: tr`쉬는 중`, thinking: tr`생각하는 중`, talking: tr`답하는 중`, reading: tr`읽는 중`, searching: tr`인터넷에서 찾는 중`, writing: tr`파일 쓰는 중`, asking: tr`사용자의 답을 기다림`, running: tr`명령 실행 중`, copying: tr`작업용 사본 만드는 중` };

const seen = r => r.room.team.filter(id => byId[id].kind !== 'self');
export class Desk {
  // base: 사용자의 할 일과 결정 문서. 연결되어 있으면 시간이 없는 일은 거기에 적는다.
  constructor(file, changed, base) {
    Object.assign(this, { file, changed, base });
    try { this.notes = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { this.notes = []; }
  }
  // 끝낸 일은 하루 동안 남겨 두어 되살릴 수 있게 한다.
  keep() {
    this.notes = this.notes.filter(n => !n.done || Date.now() - n.done < 86_400_000);
    put(this.file, JSON.stringify(this.notes));
    this.changed();
  }
  when(at) {
    if (!at) return null;
    const t = new Date(at.replace(' ', 'T')).getTime();
    return Number.isFinite(t) ? t : undefined;
  }
  add(text, at) {
    const n = { id: `n${Date.now().toString(36)}`, text: text.slice(0, 300), at };
    this.notes.push(n);
    this.keep();
    return n;
  }
  find(id) { return this.notes.find(n => n.id === id && !n.done); }
  finish(id, done = true) {
    const n = this.notes.find(x => x.id === id);
    if (!n) return null;
    if (done) n.done = Date.now(); else delete n.done;
    this.keep();
    return n;
  }
  // 시간이 된 일을 골라 낸다. 한 번만 알린다.
  due() {
    const list = this.notes.filter(n => !n.done && n.at && !n.rung && n.at <= Date.now());
    if (list.length) { for (const n of list) n.rung = true; this.keep(); }
    return list;
  }

  // 비서에게 들려줄 지금 상태. 방에서 오간 말은 넣지 않는다.
  // 방에 부른 페르소나는 비서에게 보이지 않는다.
  state(rooms) {
    const lines = [tr`지금: ${local(Date.now())} (${week(new Date())})`];
    const late = rooms.filter(r => r.kind === 'direct').sort((a, b) => (b.room.items.at(-1)?.at ?? 0) - (a.room.items.at(-1)?.at ?? 0)).slice(0, 8); // 대화가 많아지면 최근 것만
    for (const r of rooms) {
      if (r.kind === 'direct' && !late.includes(r) && !r.room.asks.size) continue;
      const doing = seen(r).map(id => `${id}(${byId[id].name}) ${DOING[r.room.people[id].doing]}`).join(', '); lines.push(r.kind === 'work' ? tr`프로젝트 ${r.id} “${r.name}”: ${doing}` : tr`대화 ${r.id} “${r.title || r.name}”: ${doing}`);
      for (const a of r.room.asks.values()) lines.push(tr`  사용자를 기다림: ${byId[a.who].name}, ${{ ask: tr`${a.part.file} 저장 승인`, plan: tr`계획 확인`, question: tr`질문에 대한 답`, run: tr`명령 실행 승인` }[a.part.t]}`);
    }
    for (const [kind, title] of [['staff', tr`직원`], ['critic', tr`외부 비평가`]]) lines.push(`${title}: ${all().filter(s => s.kind === kind).map(s => `${s.id}(${s.name}: ${s.about})`).join(', ')}`);
    const notes = this.notes.filter(n => !n.done);
    lines.push(notes.length ? tr`적어 둔 일:` : tr`적어 둔 일 없음`);
    for (const n of notes) lines.push(`  ${n.id}: ${n.at ? local(n.at) + ' ' : ''}${n.text}`);
    if (this.base?.folder) { lines.push(tr`할 일 문서:`); for (const g of this.base.todo()) { lines.push(`  [${[g.big, g.sub].filter(Boolean).join(' / ')}]`); for (const i of g.items) lines.push(`    ${i.id}: ${i.text.slice(0, 220)}`); } }
    return `<desk>\n${lines.join('\n')}\n</desk>\n\n`;
  }

  // 비서가 첫 화면의 글을 쓸 때 볼 상황. 비서가 전하지 않은 말은 직원과 나눈 대화이므로 넣지 않는다.
  // fresh는 답이 왔지만 사용자가 아직 열어 보지 않은 일이다.
  // topic은 설정에서 고른 것이다. events는 비서에게 캘린더 보기를 켰을 때만 받는다.
  scene(rooms, home, fresh, pc = [], topic = ['wait', 'todo', 'cal', 'pc'], events = null) {
    const now = new Date(), h = now.getHours(), day = t => new Date(t).toDateString();
    const wait = [], work = [], came = [];
    const from = (r, x) => { const s = r.room.items.find(i => i.id === x.re); return s?.via === 'sec' ? tr`맡긴 일은 “${s.text.slice(0, 200)}”이고, ` : ''; };
    if (!topic.includes('pc')) pc = [];
    if (topic.includes('wait')) for (const r of rooms) for (const x of r.room.items) {
      if (x.kind !== 'reply' || byId[x.who].kind === 'self') continue;
      const who = r.kind === 'work' ? tr`‘${r.name}’ 프로젝트의 ${byId[x.who].name}` : tr`일대일 대화의 ${byId[x.who].name}`, open = x.parts.filter(p => p.state === 'open' && p.t !== 'act'), job = from(r, x);
      if (open.length) for (const p of open) wait.push([p.id, `${who}: ${job}${{ ask: tr`${p.made ? tr`새로 만든` : tr`고친`} ${job ? tr`것` : p.file}의 저장 승인을 기다린다.`, plan: tr`일하기 전에 계획을 보이고 확인을 기다린다.`, question: tr`사용자에게 물은 것의 답을 기다린다.`, run: tr`명령을 실행해도 되는지 승인을 기다린다.` }[p.t]}`]);
      else if (x.state === 'working') work.push([x.id, tr`${who}: ${job}일하는 중이다.`]);
      else if (fresh.includes(x.id)) came.push([x.id, `${who}: ${job}${{ done: tr`일을 마치고 답했다.`, stopped: tr`하던 일을 멈췄다.` }[x.state] ?? tr`일을 마치지 못했다.`}`]);
    }
    const todo = topic.includes('todo'), notes = todo ? this.notes.filter(n => !n.done).sort((a, b) => (a.at ?? 9e15) - (b.at ?? 9e15)) : [], paper = todo && this.base?.folder ? this.base.todo() : [], first = paper.filter(g => g.big === paper[0]?.big).flatMap(g => g.items.filter(i => !i.done));
    const phase = n => (!n.at ? 'any' : n.at <= Date.now() ? 'past' : day(n.at) === day(now) ? 'today' : 'later');
    const list = { any: tr`시각 없음`, past: tr`시각이 됐거나 지남`, today: tr`오늘, 아직 시각 전`, later: tr`오늘이 아님` };
    const part = h < 5 || h >= 22 ? tr`밤` : h < 11 ? tr`아침` : h < 17 ? tr`낮` : tr`저녁`;
    const some = (title, l) => `${title}: ${l.length ? tr`${l.length}가지\n${l.map(x => `- ${x[1]}`).join('\n')}` : tr`없음`}`;
    const talk = home.items.slice(-6).flatMap(x => (x.kind === 'say' ? [tr`사용자: ${x.text}`] : x.kind === 'reply' ? x.parts.filter(p => p.t === 'text' || p.t === 'me').map(p => `${p.t === 'me' ? tr`사용자` : tr`비서`}: ${p.text}`) : [])).map(l => l.slice(0, 200));
    return {
      sign: JSON.stringify([day(now), part, [wait, work, came].map(l => l.map(x => x[0])), notes.map(n => [n.id, n.text, n.at, phase(n)]), first.map(i => i.id), pc.map(s => s.key), ...(events ? [events.map(e => [e.id, e.title, e.at])] : [])]),
      text: [
        tr`지금: ${local(now)} (${week(now)}, ${part})`,
        ...(topic.includes('wait') ? [some(tr`사용자가 정할 것`, wait), some(tr`직원이 하고 있는 일`, work), some(tr`답이 왔고 사용자가 아직 열어 보지 않은 것`, came)] : []), ...(topic.includes('pc') ? [some(tr`컴퓨터에서 급한 것`, pc.map(s => [s.key, told(s)]))] : []),
        ...(events ? [some(tr`오늘 일정`, events.map(e => [e.id, `${e.all ? tr`종일` : `${local(e.at).slice(-5)}–${local(e.end).slice(-5)}`} ${e.title.slice(0, 120)}`]))] : []),
        ...(!todo ? [] : [some(tr`비서가 적어 둔 일`, notes.map(n => [n.id, `${n.at ? `${local(n.at)} ` : ''}${n.text} (${list[phase(n)]})`]))]),
        ...(first.length ? [some(tr`할 일 문서의 ‘${paper[0].big}’`, first.slice(0, 8).map(i => [i.id, i.text.slice(0, 160)]))] : []),
        tr`프로젝트: ${rooms.filter(r => r.kind === 'work').map(r => `‘${r.name}’ (${seen(r).map(id => byId[id].name).join(', ')})`).join(', ') || tr`없음`}`, tr`일대일 대화: ${rooms.filter(r => r.kind === 'direct').map(r => `${byId[r.room.team[0]].name}${r.title ? ` ‘${r.title}’` : ''}`).join(', ') || tr`없음`}`,
        ...(talk.length ? [tr`비서와 나눈 마지막 말. 앞뒤를 아는 데만 쓰고 되풀이하지 않는다.\n${talk.join('\n')}`] : []),
      ].join('\n\n'),
    };
  }

  // said: 사용자가 비서에게 한 말. 결정 기록에는 사용자가 실제로 쓴 말만 옮긴다.
  tools(find, said) {
    const at = z.string().optional().describe(tr`알릴 시각. 2026-01-31 16:00 꼴의 이 PC 시각. 시간을 말하지 않았으면 비운다.`);
    const paper = (did, r, text) => (r.error ? { text: r.error } : { text, part: { t: 'desk', did, text: r.text, undo: r.undo } });
    const flat = s => String(s).replace(/[\s"'“”‘’]+/g, '');
    const bad = { text: tr`시각을 읽지 못했다. 2026-01-31 16:00 꼴로 다시 쓴다.` };
    return [
      {
        name: 'pass', about: tr`사용자의 말을 직원이나 비평가에게 전한다. 전하면 바로 일을 시작한다.`,
        input: { room: z.string().describe(tr`프로젝트나 대화의 id. 어느 프로젝트에도 없는 사람이거나 따로 전해 달라고 했으면 사람 id를 쓴다. 그러면 그 사람과의 최근 대화로 간다.`), to: z.array(z.string()).min(1).describe(tr`사람 id`), text: z.string().min(1).describe(tr`전할 말`) },
        run: ({ room, to, text }) => {
          const r = find(room), ids = [...new Set(to)].filter(id => r && seen(r).includes(id));
          if (!r || !ids.length) return { text: tr`그런 프로젝트나 직원이 없다.` };
          r.room.say(ids, text, { via: 'sec', flow: true });
          return { text: tr`전했다.`, part: { t: 'desk', did: 'pass', room: r.id, name: r.name, to: ids, text } };
        },
      },
      {
        name: 'keep', about: tr`사용자가 기억해 달라고 한 일을 적어 둔다. 시각이 있으면 그때 화면에 알리고, 없으면 할 일 문서에 적는다.`,
        input: { text: z.string().min(1).describe(tr`적을 일. 짧은 명사구로 쓴다.`), at, group: z.string().optional().describe(tr`할 일 문서에서 넣을 묶음의 이름. 사용자가 말했을 때만 넣는다.`) },
        run: i => { const t = this.when(i.at); if (t === undefined) return bad; if (!t && this.base?.folder) return paper('todo', this.base.add(i.text, i.group), tr`적었다.`); const n = this.add(i.text, t); return { text: tr`적었다. id ${n.id}`, part: { t: 'desk', did: 'keep', note: n.id, text: n.text, at: n.at } }; },
      },
      {
        name: 'change', about: tr`적어 둔 일의 내용이나 시각을 바꾼다. 바꿀 것만 넣는다.`,
        input: { id: z.string(), text: z.string().optional(), at },
        run: i => {
          if (/^t/.test(i.id) && this.base?.folder) return i.text ? paper('todid', this.base.change(i.id, i.text), tr`바꿨다.`) : { text: tr`할 일 문서의 일은 text만 바꿀 수 있다.` };
          const n = this.find(i.id), t = this.when(i.at);
          if (!n) return { text: tr`그런 일이 없다.` };
          if (t === undefined) return bad;
          if (i.text) n.text = i.text.slice(0, 300);
          if (t) { n.at = t; delete n.rung; }
          this.keep();
          return { text: tr`바꿨다.`, part: { t: 'desk', did: 'change', note: n.id, text: n.text, at: n.at } };
        },
      },
      {
        name: 'finish', about: tr`적어 둔 일을 끝난 것으로 지운다.`, input: { id: z.string() },
        run: ({ id }) => { if (/^t/.test(id) && this.base?.folder) return paper('todone', this.base.finish(id), tr`지웠다.`); const n = this.find(id) && this.finish(id); return n ? { text: tr`지웠다.`, part: { t: 'desk', did: 'finish', note: n.id, text: n.text } } : { text: tr`그런 일이 없다.` }; },
      },
      {
        name: 'decide', about: tr`사용자가 정한 것을 결정 기록에 적는다.`,
        input: { what: z.string().min(1).describe(tr`정한 내용. 평서문 한두 문장`), quote: z.string().min(1).describe(tr`사용자가 이 대화에서 쓴 말 그대로`), by: z.string().optional().describe(tr`그 안을 처음 낸 사람. 사용자가 냈으면 비운다.`), note: z.string().optional().describe(tr`까닭이나 조건. 없으면 비운다.`) },
        run: i => {
          if (!this.base?.folder) return { text: tr`연결된 문서가 없다.` };
          if (!said().some(t => flat(t).includes(flat(i.quote)))) return { text: tr`사용자가 이 대화에서 그렇게 말하지 않았다. 쓴 말 그대로 옮기거나, 정했는지 묻는다.` };
          return paper('decide', this.base.decide({ ...i, note: [i.note, tr`${today()}에 앱의 비서가 적었다.`].filter(Boolean).join(' ') }), tr`적었다.`);
        },
      },
      {
        name: 'decided', reads: true, about: tr`결정 기록에서 전에 정한 것을 찾는다. 최근 것부터 열두 개까지 보인다.`, input: { text: z.string().optional().describe(tr`찾을 말. 비우면 최근 결정`) },
        run: i => ({ text: this.base?.folder ? this.base.look(i.text) : tr`연결된 문서가 없다.` }),
      },
    ];
  }
}
