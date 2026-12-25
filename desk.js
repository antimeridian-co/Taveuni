// 비서의 책상: 디렉터가 챙겨 달라고 한 일, 그리고 비서가 쓰는 도구.
import { told } from './care/help.js';
import fs from 'node:fs';
import { z } from 'zod';
import { put } from './files.js';
import { byId, all } from './people.js';
import { today } from './base.js';

const pad = n => String(n).padStart(2, '0');
const local = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const DAY = '일월화수목금토';
const DOING = { rest: '쉬는 중', thinking: '생각하는 중', talking: '답하는 중', reading: '읽는 중', searching: '인터넷에서 찾는 중', writing: '파일 쓰는 중', asking: '디렉터의 답을 기다림' };

export class Desk {
  // base: 디렉터의 할 일과 결정 문서. 연결되어 있으면 시간이 없는 일은 거기에 적는다.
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
  state(rooms) {
    const lines = [`지금: ${local(Date.now())} (${DAY[new Date().getDay()]})`];
    for (const r of rooms) {
      lines.push(`방 ${r.id} “${r.name}”: ${r.room.team.map(id => `${id}(${byId[id].name}) ${DOING[r.room.people[id].doing]}`).join(', ')}`);
      for (const a of r.room.asks.values()) lines.push(`  디렉터를 기다림: ${byId[a.who].name}, ${{ ask: `${a.part.file} 저장 승인`, plan: '계획 확인', question: '질문에 대한 답' }[a.part.t]}`);
    }
    for (const [kind, title] of [['staff', '직원'], ['critic', '외부 비평가']]) lines.push(`${title}: ${all().filter(s => s.kind === kind).map(s => `${s.id}(${s.name}: ${s.about})`).join(', ')}`);
    const notes = this.notes.filter(n => !n.done);
    lines.push(notes.length ? '적어 둔 일:' : '적어 둔 일 없음');
    for (const n of notes) lines.push(`  ${n.id}: ${n.at ? local(n.at) + ' ' : ''}${n.text}`);
    if (this.base?.folder) { lines.push('할 일 문서:'); for (const g of this.base.todo()) { lines.push(`  [${[g.big, g.sub].filter(Boolean).join(' / ')}]`); for (const i of g.items) lines.push(`    ${i.id}: ${i.text.slice(0, 220)}`); } }
    return `<desk>\n${lines.join('\n')}\n</desk>\n\n`;
  }

  // 비서가 첫 화면의 글을 쓸 때 볼 상황. 비서가 전하지 않은 말은 직원과 나눈 대화이므로 넣지 않는다.
  // fresh는 답이 왔지만 디렉터가 아직 열어 보지 않은 일이다.
  scene(rooms, home, fresh, pc = []) {
    const now = new Date(), h = now.getHours(), day = t => new Date(t).toDateString();
    const wait = [], work = [], came = [];
    const from = (r, x) => { const s = r.room.items.find(i => i.id === x.re); return s?.via === 'sec' ? `맡긴 일은 “${s.text.slice(0, 200)}”이고, ` : ''; };
    for (const r of rooms) for (const x of r.room.items) {
      if (x.kind !== 'reply') continue;
      const who = `‘${r.name}’ 방의 ${byId[x.who].name}`, open = x.parts.filter(p => p.state === 'open' && p.t !== 'act'), job = from(r, x);
      if (open.length) for (const p of open) wait.push([p.id, `${who}: ${job}${{ ask: `${p.made ? '새로 만든' : '고친'} ${job ? '것' : p.file}의 저장 승인을 기다린다.`, plan: '일하기 전에 계획을 보이고 확인을 기다린다.', question: '디렉터에게 물은 것의 답을 기다린다.' }[p.t]}`]);
      else if (x.state === 'working') work.push([x.id, `${who}: ${job}일하는 중이다.`]);
      else if (fresh.includes(x.id)) came.push([x.id, `${who}: ${job}${{ done: '일을 마치고 답했다.', stopped: '하던 일을 멈췄다.' }[x.state] ?? '일을 마치지 못했다.'}`]);
    }
    const notes = this.notes.filter(n => !n.done).sort((a, b) => (a.at ?? 9e15) - (b.at ?? 9e15)), paper = this.base?.folder ? this.base.todo() : [], first = paper.filter(g => g.big === paper[0]?.big).flatMap(g => g.items.filter(i => !i.done));
    const phase = n => (!n.at ? 'any' : n.at <= Date.now() ? 'past' : day(n.at) === day(now) ? 'today' : 'later');
    const list = { any: '시각 없음', past: '시각이 됐거나 지남', today: '오늘, 아직 시각 전', later: '오늘이 아님' };
    const part = h < 5 || h >= 22 ? '밤' : h < 11 ? '아침' : h < 17 ? '낮' : '저녁';
    const some = (title, l) => `${title}: ${l.length ? `${l.length}가지\n${l.map(x => `- ${x[1]}`).join('\n')}` : '없음'}`;
    const talk = home.items.slice(-6).flatMap(x => (x.kind === 'say' ? [`디렉터: ${x.text}`] : x.kind === 'reply' ? x.parts.filter(p => p.t === 'text' || p.t === 'me').map(p => `${p.t === 'me' ? '디렉터' : '비서'}: ${p.text}`) : [])).map(l => l.slice(0, 200));
    return {
      sign: JSON.stringify([day(now), part, [wait, work, came].map(l => l.map(x => x[0])), notes.map(n => [n.id, n.text, n.at, phase(n)]), first.map(i => i.id), pc.map(s => s.key)]),
      text: [
        `지금: ${local(now)} (${DAY[now.getDay()]}요일 ${part})`,
        some('디렉터가 정할 것', wait), some('직원이 하고 있는 일', work), some('답이 왔고 디렉터가 아직 열어 보지 않은 것', came), some('컴퓨터에서 급한 것', pc.map(s => [s.key, told(s)])),
        some('비서가 적어 둔 일', notes.map(n => [n.id, `${n.at ? `${local(n.at)} ` : ''}${n.text} (${list[phase(n)]})`])),
        ...(first.length ? [some(`할 일 문서의 ‘${paper[0].big}’`, first.slice(0, 8).map(i => [i.id, i.text.slice(0, 160)]))] : []),
        `방: ${rooms.map(r => `‘${r.name}’ (${r.room.team.map(id => byId[id].name).join(', ')})`).join(', ') || '없음'}`,
        ...(talk.length ? [`비서와 나눈 마지막 말. 앞뒤를 아는 데만 쓰고 되풀이하지 않는다.\n${talk.join('\n')}`] : []),
      ].join('\n\n'),
    };
  }

  // said: 디렉터가 비서에게 한 말. 결정 기록에는 디렉터가 실제로 쓴 말만 옮긴다.
  tools(find, said) {
    const at = z.string().optional().describe('알릴 시각. 2026-01-31 16:00 꼴의 이 PC 시각. 시간을 말하지 않았으면 비운다.');
    const paper = (did, r, text) => (r.error ? { text: r.error } : { text, part: { t: 'desk', did, text: r.text, undo: r.undo } });
    const flat = s => String(s).replace(/[\s"'“”‘’]+/g, '');
    const bad = { text: '시각을 읽지 못했다. 2026-01-31 16:00 꼴로 다시 쓴다.' };
    return [
      {
        name: 'pass', about: '디렉터의 말을 직원이나 비평가에게 전한다. 전하면 바로 일을 시작한다.',
        input: { room: z.string().describe('방 id. 어느 방에도 없는 사람이거나 따로 전해 달라고 했으면 d-사람id를 쓴다. 그러면 그 사람과의 일대일 대화로 간다.'), to: z.array(z.string()).min(1).describe('사람 id'), text: z.string().min(1).describe('전할 말') },
        run: ({ room, to, text }) => {
          const r = find(room), ids = [...new Set(to)].filter(id => r?.room.team.includes(id));
          if (!r || !ids.length) return { text: '그런 방이나 직원이 없다.' };
          r.room.say(ids, text, { via: 'sec' });
          return { text: '전했다.', part: { t: 'desk', did: 'pass', room: r.id, name: r.name, to: ids, text } };
        },
      },
      {
        name: 'keep', about: '디렉터가 기억해 달라고 한 일을 적어 둔다. 시각이 있으면 그때 화면에 알리고, 없으면 할 일 문서에 적는다.',
        input: { text: z.string().min(1).describe('적을 일. 짧은 명사구로 쓴다.'), at, group: z.string().optional().describe('할 일 문서에서 넣을 묶음의 이름. 디렉터가 말했을 때만 넣는다.') },
        run: i => { const t = this.when(i.at); if (t === undefined) return bad; if (!t && this.base?.folder) return paper('todo', this.base.add(i.text, i.group), '적었다.'); const n = this.add(i.text, t); return { text: `적었다. id ${n.id}`, part: { t: 'desk', did: 'keep', note: n.id, text: n.text, at: n.at } }; },
      },
      {
        name: 'change', about: '적어 둔 일의 내용이나 시각을 바꾼다. 바꿀 것만 넣는다.',
        input: { id: z.string(), text: z.string().optional(), at },
        run: i => {
          if (/^t/.test(i.id) && this.base?.folder) return i.text ? paper('todid', this.base.change(i.id, i.text), '바꿨다.') : { text: '할 일 문서의 일은 text만 바꿀 수 있다.' };
          const n = this.find(i.id), t = this.when(i.at);
          if (!n) return { text: '그런 일이 없다.' };
          if (t === undefined) return bad;
          if (i.text) n.text = i.text.slice(0, 300);
          if (t) { n.at = t; delete n.rung; }
          this.keep();
          return { text: '바꿨다.', part: { t: 'desk', did: 'change', note: n.id, text: n.text, at: n.at } };
        },
      },
      {
        name: 'finish', about: '적어 둔 일을 끝난 것으로 지운다.', input: { id: z.string() },
        run: ({ id }) => { if (/^t/.test(id) && this.base?.folder) return paper('todone', this.base.finish(id), '지웠다.'); const n = this.find(id) && this.finish(id); return n ? { text: '지웠다.', part: { t: 'desk', did: 'finish', note: n.id, text: n.text } } : { text: '그런 일이 없다.' }; },
      },
      {
        name: 'decide', about: '디렉터가 정한 것을 결정 기록에 적는다.',
        input: { what: z.string().min(1).describe('정한 내용. 평서문 한두 문장'), quote: z.string().min(1).describe('디렉터가 이 대화에서 쓴 말 그대로'), by: z.string().optional().describe('그 안을 처음 낸 사람. 디렉터가 냈으면 비운다.'), note: z.string().optional().describe('까닭이나 조건. 없으면 비운다.') },
        run: i => {
          if (!this.base?.folder) return { text: '연결된 문서가 없다.' };
          if (!said().some(t => flat(t).includes(flat(i.quote)))) return { text: '디렉터가 이 대화에서 그렇게 말하지 않았다. 쓴 말 그대로 옮기거나, 정했는지 묻는다.' };
          return paper('decide', this.base.decide({ ...i, note: [i.note, `${today()}에 앱의 비서가 적었다.`].filter(Boolean).join(' ') }), '적었다.');
        },
      },
      {
        name: 'decided', reads: true, about: '결정 기록에서 전에 정한 것을 찾는다. 최근 것부터 열두 개까지 보인다.', input: { text: z.string().optional().describe('찾을 말. 비우면 최근 결정') },
        run: i => ({ text: this.base?.folder ? this.base.look(i.text) : '연결된 문서가 없다.' }),
      },
    ];
  }
}
