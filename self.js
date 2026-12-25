// 페르소나의 비공개 공간: 디렉터가 고른 기록과, 기록 정리가 쓰는 도구.
// 기록은 디렉터가 그 AI에 보내도 된다고 한 것만 꺼내 준다. 직원과 비서의 도구에서는 이 폴더에 닿을 길이 없다.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { put } from './files.js';
import { byId, all, addSelf, changeSelf, nameOf } from './people.js';

const PAGE = 40_000, MOST = 2_000_000;
const flat = s => String(s ?? '').normalize('NFC').replace(/[“”„]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();

export class Self {
  constructor(dir, changed) {
    Object.assign(this, { dir: path.join(dir, 'records'), file: path.join(dir, 'records.json'), changed, later: new Map() });
    fs.mkdirSync(this.dir, { recursive: true });
    try { this.records = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { this.records = []; }
    for (const r of this.records.filter(r => r.gone)) this.erase(r.id);
  }
  keep() {
    put(this.file, JSON.stringify(this.records));
    this.changed();
  }
  view() { return this.records.filter(r => !r.gone).map(({ id, name, size, at, agreed }) => ({ id, name, size, at, agreed: Object.keys(agreed) })); }
  at(id) { return path.join(this.dir, `${id}.txt`); }
  text(r) { try { return fs.readFileSync(this.at(r.id), 'utf8'); } catch { return ''; } }

  add(list, engine) {
    for (const { name, text } of list) {
      const id = randomUUID().slice(0, 8);
      fs.writeFileSync(this.at(id), text.slice(0, MOST));
      this.records.push({ id, name, size: Math.min(text.length, MOST), at: Date.now(), agreed: { [engine]: Date.now() } });
    }
    this.keep();
  }
  agree(id, engine) { const r = this.records.find(x => x.id === id); if (r) { r.agreed[engine] = Date.now(); this.keep(); } }
  // 뺀 기록은 바로 AI에게 보이지 않고, 되돌릴 시간이 지나면 사본을 지운다. 디렉터의 원본은 건드리지 않는다.
  remove(id, gone) {
    const r = this.records.find(x => x.id === id);
    if (!r) return;
    clearTimeout(this.later.get(id));
    if (gone) { r.gone = true; this.later.set(id, setTimeout(() => this.erase(id), 12_000)); } else delete r.gone;
    this.keep();
  }
  erase(id) {
    fs.rmSync(this.at(id), { force: true });
    this.records = this.records.filter(x => x.id !== id);
    this.later.delete(id);
    this.keep();
  }

  // 지금 앉은 AI에 보내도 된다고 한 기록
  open() { const { engine } = byId.mirror; return this.records.filter(r => !r.gone && r.agreed[engine]); }
  state() {
    const rec = this.open(), me = all().filter(s => s.kind === 'self');
    return `<self>\n${rec.length ? `기록:\n${rec.map(r => `  ${r.id}: ${r.name} (${r.size}자)`).join('\n')}` : '기록 없음'}\n${me.length ? `페르소나:\n${me.map(s => `  ${s.id}: ${s.name} (${s.sure ? '확정' : '추측'}), ${s.about}\n${s.rules.split('\n').map(l => `    - ${l}`).join('\n')}`).join('\n')}` : '페르소나 없음'}\n</self>\n\n`;
  }

  tools() {
    const quote = z.object({ record: z.string().describe('기록 id'), quote: z.string().min(4).describe('기록에 있는 말 그대로. 줄이거나 고치지 않는다.') });
    return [
      {
        name: 'records', reads: true, about: '디렉터가 읽어도 된다고 한 기록의 목록을 본다.', input: {}, label: () => '기록 목록',
        run: () => ({ text: this.open().map(r => `${r.id}: ${r.name} (${r.size}자)`).join('\n') || '기록이 없다.' }),
      },
      {
        name: 'recall', reads: true, about: `기록의 본문을 읽는다. 한 번에 ${PAGE}자까지 보인다.`, input: { record: z.string().describe('기록 id'), from: z.number().int().min(0).optional().describe('몇 번째 글자부터 볼지') },
        label: i => this.open().find(r => r.id === i.record)?.name ?? '기록',
        run: ({ record, from = 0 }) => {
          const r = this.open().find(x => x.id === record);
          if (!r) return { text: '그런 기록이 없거나 읽어도 된다고 한 기록이 아니다.' };
          const t = this.text(r), end = Math.min(t.length, from + PAGE);
          return { text: `${r.name}, 전체 ${t.length}자 가운데 ${from}–${end}\n\n${t.slice(from, end)}${end < t.length ? `\n\n(이어서 보려면 from ${end})` : ''}` };
        },
      },
      {
        name: 'propose', asks: true, about: '문답으로 기준이 분명해진 페르소나 하나를 디렉터에게 올려 확정받는다.',
        input: {
          name: z.string().min(1).describe('이 관점을 부를 짧은 이름. 사람 이름이나 진단명을 쓰지 않는다.'), about: z.string().min(1).describe('어떤 관점인지 한 문장'),
          rules: z.array(z.object({ text: z.string().min(1).describe('판단 기준 한 문장'), proof: z.array(quote).describe('이 기준을 뒷받침하는 대목') })).min(1).max(8),
          counter: z.array(z.object({ text: z.string().min(1).describe('이 기준과 맞지 않았던 경우 한 문장'), proof: quote.optional() })).describe('맞지 않는 경우. 기록에서 찾지 못했으면 비운다.'),
          unsure: z.array(z.string()).optional().describe('아직 확인하지 못한 것'), replaces: z.string().optional().describe('이미 있는 페르소나를 고치거나 확정할 때만 그 id'),
        },
        card: i => this.card(i),
        done: part => this.confirm(part),
      },
    ];
  }

  // 근거로 든 말이 기록에 실제로 있는지 앱이 대조한다. 없는 말이 하나라도 있으면 올리지 않는다.
  card({ name, about, rules, counter, unsure = [], replaces }) {
    const rec = this.open(), lost = [], cite = p => {
      const r = rec.find(x => x.id === p.record);
      if (!r || !flat(this.text(r)).includes(flat(p.quote))) { lost.push(p.quote); return null; }
      return { record: r.name, quote: p.quote.trim() };
    };
    const part = {
      t: 'persona', name: nameOf(name), about: about.trim(), rules: rules.map(x => ({ text: x.text.trim(), proof: x.proof.map(cite).filter(Boolean) })),
      counter: counter.map(x => ({ text: x.text.trim(), proof: x.proof ? cite(x.proof) : null })), unsure: unsure.map(x => x.trim()).filter(Boolean),
    };
    if (lost.length) return { error: `기록에 없는 말을 근거로 들었다. 기록을 다시 읽고 있는 그대로 옮긴다: ${lost.map(q => `“${q.slice(0, 80)}”`).join(', ')}` };
    if (!part.name) return { error: '이름을 적는다.' };
    if (replaces) { if (byId[replaces]?.kind !== 'self' || byId[replaces].gone) return { error: '그런 페르소나가 없다.' }; part.replaces = replaces; }
    part.thin = new Set(part.rules.flatMap(x => x.proof.map(p => flat(p.quote)))).size < 3 || !part.counter.some(x => x.proof);
    return { part };
  }
  confirm(part) {
    const card = {
      name: part.name, about: part.about, rules: part.rules.map(x => x.text).join('\n'), counter: part.counter.map(x => x.text).join('\n'),
      proof: [...part.rules.flatMap(x => x.proof.map(p => ({ for: x.text, ...p }))), ...part.counter.filter(x => x.proof).map(x => ({ for: x.text, ...x.proof }))],
    };
    if (part.replaces) { const r = changeSelf(part.replaces, card); if (r.error) return r.error; part.made = part.replaces; } else part.made = addSelf(card, byId.mirror);
    return `디렉터가 확정했다. id ${part.made}`;
  }
}
