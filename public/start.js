// 처음 켰을 때의 설정. 비서, AI, 캘린더, 먼저 보내는 메시지를 차례로 정한다. 칸과 단추는 설정 화면의 것을 그대로 쓴다.
// 어디까지 했는지는 서버가 기억한다. 건너뛰어도 되고, 설정의 일반에서 다시 할 수 있다.
import { tr } from './lang.js';
import { ic, face } from './ui.js';
import { put, el } from './draw.js';
import * as set from './set.js';

const LAST = 4;
let step = 0, send = () => {}, done = () => {};
export function wire(o) { ({ send, done } = o); }
export const at = n => { const was = step; step = n; return was !== n; };
const STEPS = {
  1: () => ({ title: tr`비서 설정`, sub: tr`나중에 설정에서 바꿀 수 있습니다.`, body: set.mine() }),
  2: () => ({ title: tr`AI 연결`, sub: tr`비서와 멤버가 답할 때 쓰는 AI입니다. 하나만 연결해도 됩니다.`, body: set.minds(), later: !set.linked() }),
  3: () => ({ title: tr`캘린더 연결`, sub: tr`연결한 일정이 앱과 위젯에 표시됩니다.`, body: set.days(), later: !set.dated() }),
  4: () => ({ title: tr`먼저 보내는 메시지`, sub: tr`물어보지 않아도 비서가 보낼 메시지를 고르세요.`, body: set.reach() }),
};
export const head = () => `<div><h1></h1><div class="end"><span class="dot4" role="img" aria-label="${step} / ${LAST}">${Array.from({ length: LAST }, (_, n) => `<i${n < step ? ' class="on"' : ''}></i>`).join('')}</span><button type="button" class="btn" data-start="end">${tr`건너뛰기`}</button></div></div>`;
export function page(v) {
  if (!v.firstChild) v.append(el('header', 'top0'), el('div', 'sts'), el('footer', 'foot0')); const s = (STEPS[step] ?? STEPS[1])(), [a, , c] = v.children;
  const top = `${face('sec', 'big')}<div><h2>${s.title}</h2><p>${s.sub}</p></div>`; if (a._h !== top) put(a, top);
  set.fill(v.children[1], s.body, `start${step}`);
  const foot = `${step > 1 ? `<button type="button" class="btn" data-start="back">${ic('left')}${tr`이전`}</button>` : '<span></span>'}<button type="button" class="btn${s.later ? '' : ' pri'}" data-start="next">${step === LAST ? tr`시작` : s.later ? tr`나중에` : tr`다음`}</button>`; if (c._h !== foot) put(c, foot);
  if (v._step !== step) { v._step = step; v.scrollTop = 0; if (!matchMedia('(prefers-reduced-motion: reduce)').matches) v.children[1].animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' }); }
}
export function press(k) {
  if (k === 'ai') { set.go2(2); send('start', { op: 'step', n: 2 }); }
  else if (k === 'next' && step < LAST) { set.go2(step + 1); send('start', { op: 'step', n: step + 1 }); }
  else if (k === 'back' && step > 1) { set.go2(step - 1); send('start', { op: 'step', n: step - 1 }); }
  else if (k === 'again') { set.go2(1); send('start', { op: 'again' }); }
  else if (k === 'end' || k === 'next') { send('start', { op: 'end' }); done(k === 'next'); }
}
