// 첫 화면 맨 위의 글. 미리 박아 두지 않고, 비서 자리의 AI가 그때의 상황을 보고 직접 쓴다.
// 보고 있는 창이 있고 상황이 달라졌을 때만 새로 쓴다. 쓰지 못하면 대신할 말을 꾸미지 않고 까닭을 알린다.
import { tr } from '../public/lang.js';
import fs from 'node:fs';
import { put } from './files.js';
import { engines } from '../engines/index.js';
import { tally } from './usage.js';

const HOME = tr`너는 사용자의 비서다. 사용자가 앱을 열면 네가 쓴 글이 화면 맨 위에 큰 글씨로 보인다. 아래 상황을 읽고, 사용자가 지금 알아야 할 것을 네가 골라 말한다.

- 한두 문장, 모두 합쳐 예순 자를 넘기지 않는다. 문장마다 줄을 바꾼다.
- 합니다체로 담백하게 쓴다. 인사, 칭찬, 격려, 사용법 안내, 느낌표, 그림 문자, 따옴표를 쓰지 않는다. “조용한 저녁”처럼 분위기를 꾸미는 말, “챙기다”, “기다리고 있다”처럼 일을 사람같이 꾸미는 말도 쓰지 않는다.
- 상황에 적힌 사실만 말하고, 개수와 시각을 바꾸지 않는다. 없는 일이나 까닭을 지어내지 않는다. “곧”, “방금”, “20분 뒤”처럼 금세 틀려지는 말 대신 시각을 쓴다.
- 바로 아래에 목록이 따로 보인다. 그대로 읊지 말고 무엇을 먼저 보면 되는지 말한다. 프로젝트 이름과 파일 이름 대신 맡긴 일로 말한다.
- 알릴 일이 없으면 없다는 사실만 한 문장으로 쓰고 끝낸다. 할 일을 권하지 않는다.
- 승인과 답은 사용자가 이 화면에서 직접 한다. 네가 대신 한다고 말하지 않는다. 사용자를 부르는 말을 쓰지 않는다.`;

// 설정에서 고른 말투와 길이
const HOW = { plain: tr`- 합니다체 대신 반말로 쓴다.`, s: tr`- 두 문장이 아니라 한 문장만 쓰고 서른 자를 넘기지 않는다.` };

export class Pen {
  constructor({ file, cwd, send, explain }) {
    Object.assign(this, { file, cwd, send, explain, until: 0 });
    let saved = {};
    try { saved = JSON.parse(fs.readFileSync(file, 'utf8')).home ?? {}; } catch {}
    this.now = { sign: saved.sign, text: saved.text ?? '', whole: saved.text ?? '', state: 'ready' };
  }
  // 비서가 끝까지 쓴 마지막 글. 쓰다 만 글은 넘기지 않는다.
  get last() { return this.now.whole; }
  view() { const { state, text, why } = this.now; return { state, text, why }; }
  set(more) { Object.assign(this.now, more); this.send({ t: 'pen', pen: this.view() }); }
  again() { if (this.now.state === 'failed') { this.now.sign = null; this.until = 0; } }

  // sign은 상황의 지문이다. 지난번과 같으면 다시 쓰지 않는다. hold는 아직 상황이 움직이는 중이라는 뜻이다.
  want({ sign, text, engine, model, hold, how = [] }) {
    const s = this.now;
    const more = how.map(k => HOW[k]).filter(Boolean).join('\n');
    sign = `${HOME.length}${more && ` ${how.join()}`} ${sign}`;
    if (s.sign === sign) { if (s.held) { s.held = false; this.set({ state: 'ready' }); } return; }
    if (s.stop) { s.stop.abort(); s.stop = s.sign = null; }
    if (s.state !== 'writing') this.set({ state: 'writing', why: '' });
    if ((s.held = !!hold)) return;
    s.sign = sign;
    this.write({ engine, model, system: more ? `${HOME}\n${more}` : HOME, text: `${text}${this.last ? tr`\n\n지난번에 네가 쓴 글. 되풀이하지 않는다.\n${this.last}` : ''}` });
  }

  async write({ engine, model, system, text }) {
    const s = this.now, stop = s.stop = new AbortController(), mine = () => s.stop === stop;
    const tidy = t => t.trim().split(/\n+/).map(l => l.trim()).filter(Boolean).join('\n');
    let got = '';
    try {
      if (Date.now() < this.until) throw Object.assign(new Error('rate_limit'), { resets: this.until / 1000 });
      // 상황이 잇따라 바뀔 때 마지막 것만 쓰도록 조금 기다린다.
      await new Promise(r => setTimeout(r, 250));
      if (!mine()) return;
      for await (const more of engines[engine].write({ cwd: this.cwd, model, system, text, stop })) {
        if (!mine()) return;
        got += more;
        if (tidy(got)) this.set({ state: 'live', text: tidy(got) });
      }
      tally(engine);
      if (!mine()) return;
      if (!tidy(got)) throw new Error(tr`빈 글`);
      s.stop = null;
      this.set({ state: 'ready', text: tidy(got), whole: tidy(got) });
      put(this.file, JSON.stringify({ home: { sign: s.sign, text: s.text } }));
    } catch (e) {
      if (!mine()) return;
      s.stop = null;
      if (e.resets) this.until = e.resets * 1000;
      this.set({ state: 'failed', text: '', why: this.explain(e.message, { resets: e.resets }, engine) });
    }
  }
  close() { this.now.stop?.abort(); this.now.stop = null; }
}
