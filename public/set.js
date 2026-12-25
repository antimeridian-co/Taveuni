// 설정. 왼쪽에서 갈래를 고르고 오른쪽에서 바꾼다. 바꾸면 바로 저장된다.
import { tr } from './lang.js';
import { ic, face } from './ui.js';
import { esc, words } from './words.js';
import { put, ago, el } from './draw.js';
import { sure } from './care.js';
import * as cal from './cal.js';
import { inApp, tell } from './frame.js';

const G = { likes: {}, seats: [], here: null, form: '', join: '', busy: '', opts: null, app: {}, shell: false, meter: false };
let zoom = 100, send = () => {}, toast = () => {}, draw = () => {}, folder = () => {}, wear = () => 'g', part = localStorage.setPart || 'base';
export function wire(o) { ({ send, toast, draw, wear, folder } = o); }
export const state = G;
const PARTS = [['base', tr`일반`], ['ai', tr`AI`], ['cal', tr`캘린더`], ['win', tr`창과 위젯`, () => G.shell], ['bell', tr`알림`], ['keys', tr`단축키`], ['pc', tr`컴퓨터 관리`, () => G.opts], ['up', tr`업데이트`], ['info', tr`정보`]];
export const go = k => { part = localStorage.setPart = k; G.form = G.join = ''; if (k === 'ai') send('seek'); if (k === 'cal') send('cal', { op: 'shelves' }); if (k === 'up') send('update', { op: 'look' }); };
const now = () => PARTS.filter(p => !p[2] || p[2]());
export const head = () => `<div><h1>${tr`설정`}</h1></div>`;

// ---- 줄과 고르는 것
const row = (name, more, control = '', cls = '') => `<div class="st ${cls}"><div><b>${name}</b>${more ? `<span>${more}</span>` : ''}</div>${control}</div>`;
const sw = (k, on, name, kind = 'like') => `<button type="button" class="sw" role="switch" aria-checked="${!!on}" aria-label="${name}" data-${kind}="${k}" data-on="${on ? '' : 1}"><i></i></button>`;
const seg = (k, list, v = G.likes[k]) => `<div class="seg" role="group">${list.map(([x, n]) => `<button type="button" data-like="${k}" data-v='${JSON.stringify(x)}' aria-pressed="${x === v}">${n}</button>`).join('')}</div>`;
const sel = (k, list, v = G.likes[k]) => `<select data-pick="${k}" aria-label="${k}">${list.map(([x, n]) => `<option value='${esc(JSON.stringify(x))}'${x === v ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
const text = (k, hint = '') => `<input data-text="${k}" value="${esc(G.likes[k] ?? '')}" placeholder="${hint}" maxlength="60" autocomplete="off">`;
const box = (title, ...l) => `<section>${title ? `<h3>${title}</h3>` : ''}<div class="grp">${l.filter(Boolean).join('')}</div></section>`;
export const LANG = [['', tr`시스템 언어`], ['en', 'English'], ['ko', '한국어'], ['ja', '日本語'], ['zh', '简体中文'], ['es', 'Español'], ['fr', 'Français'], ['de', 'Deutsch'], ['pt', 'Português']];
const like = k => G.likes[k], mac = /Mac/.test(navigator.platform), mod = mac ? '⌘' : 'Ctrl';

const DRAW = {
  base: () => box('', row(tr`언어`, '', sel('lang', LANG)), inApp && row(tr`글자 크기`, '', sel('zoom', [80, 90, 100, 110, 125, 150].map(n => [n, `${n}%`]))), row(tr`보내기`, like('enter') === 'mod' ? tr`Enter는 줄 바꿈` : tr`Shift + Enter는 줄 바꿈`, seg('enter', [['enter', 'Enter'], ['mod', `${mod} + Enter`]])), row(tr`캐릭터`, '', `<div class="seg" role="group">${[['g', tr`유리구슬`], ['t', tr`떡`]].map(([k, n]) => `<button type="button" data-dress="${k}" aria-pressed="${wear() === k}">${n}</button>`).join('')}</div>`))
    + box(tr`AI에게 알려 줄 것`, row(tr`부를 이름`, '', text('me')), row(tr`회사 이름`, '', text('company'))),

  ai: () => box('', ...G.seats.map(s => {
    const on = s.gate !== 'off', here = s.local && G.here?.includes(s.id), open = G.form === s.id;
    const state = on ? ({ key: tr`연결됨`, own: tr`이 컴퓨터의 로그인 사용`, plan: s.why ? esc(s.why) : tr`내 계정 사용 중`, local: s.why ? esc(s.why) : tr`연결됨` }[s.gate]) : here ? tr`이 컴퓨터에서 실행 중` : s.local ? tr`이 컴퓨터에서 실행` : s.plan ? (s.keys ? tr`내 계정 또는 API 키` : tr`내 계정`) : tr`API 키`;
    return `<div class="st ai2${on ? ' on' : ''}"><div><b>${esc(s.id === 'custom' && !on ? tr`직접 입력` : s.name)}</b><span>${[state, on && s.models.length && tr`모델 ${s.models.length}개`].filter(Boolean).join(', ')}</span></div>${on && G.seats.filter(x => x.gate !== 'off').length > 1 ? `<button type="button" class="txt" data-seat="${s.id}">${tr`모두 이 AI로`}</button>` : ''}${s.gate === 'plan' && s.plan.usage ? `<a class="btn" href="${esc(s.plan.usage)}" target="_blank" rel="noreferrer">${tr`사용량 관리`}</a>` : ''}${s.gate === 'own' ? '' : `<button type="button" class="btn${!on && here ? ' pri' : ''}" data-form="${s.id}" aria-expanded="${open}">${on ? tr`관리` : tr`연결`}</button>`}${open ? form(s, on) : ''}</div>`;
  })),

  cal: () => {
    const V = cal.view(); if (!V) return ''; const P = V.places, place = id => P.find(p => p.id === id)?.name ?? '', acc = V.accs.filter(a => a.place !== 'day'), hol = V.accs.filter(a => a.place === 'day'), only = !V.accs.some(a => a.place !== 'day' && V.cals.some(c => c.acc === a.id && !c.ro));
    const line = (a, c) => `<div class="st cl2"><label class="ink1" style="--c:${c.color}"><input type="color" data-ink="${c.id}" value="${c.color}" aria-label="${tr`${esc(c.name)} 색`}"></label><div><b>${esc(c.name)}</b>${c.ro && a.place !== 'day' ? `<span>${tr`읽기 전용`}</span>` : !c.acc && only ? `<span>${tr`이 컴퓨터에만 저장`}</span>` : ''}</div>${sw(c.id, c.on, esc(c.name), 'show')}</div>`, sec = (a, l) => l.map(c => line(a, c)).join('');
    const kinds = [['event', tr`일정`], ['todo', tr`할 일`], ['memo', tr`메모`]], names = new Intl.DisplayNames([document.documentElement.lang || 'ko'], { type: 'region' }), spots = V.cals.filter(c => !c.ro).length > 1, shelf = acc.find(a => a.dir);
    const main = ['google', 'icloud', 'outlook', ...(document.documentElement.lang === 'ko' ? ['naver'] : [])], more = P.filter(p => !main.includes(p.id)), other = more.find(p => p.id === G.join), nameOf = p => (p.id === 'link' ? tr`iCal 주소` : p.id === 'dav' ? tr`CalDAV 주소` : p.name);
    const join = p => `<div class="st ai2"><div><b>${esc(nameOf(p))}</b></div><button type="button" class="btn" data-join="${p.id}" aria-expanded="${G.join === p.id}">${tr`연결`}</button>${G.join === p.id ? joiner(p) : ''}</div>`;
    return box('', sec({}, V.cals.filter(c => !c.acc)), ...acc.map(a => `<div class="acc"><header><div><b>${esc(a.name)}</b><span${a.why ? ' class="bad1"' : ''}>${a.busy ? tr`맞추는 중` : a.why ? esc(a.why) : [a.dir || a.user, a.at ? tr`${ago(Date.now() - a.at)} 동기화` : '', a.wait && tr`보낼 것 ${a.wait}개`].filter(Boolean).map(esc).join(', ')}</span></div><button type="button" class="icon" data-sync="${a.id}" aria-label="${tr`지금 동기화`}" title="${tr`지금 동기화`}">${ic('redo')}</button><button type="button" class="btn" data-leave="${a.id}">${tr`연결 끊기`}</button></header>${sec(a, V.cals.filter(c => c.acc === a.id))}</div>`))
      + (shelf ? '' : box(tr`다른 컴퓨터와 동기화`, `<div class="st"><div><b>${tr`동기화 폴더`}</b><span>${tr`일정, 할 일, 메모를 이 폴더에 저장합니다. 다른 컴퓨터에서도 같은 폴더를 고르세요.`}</span></div><div class="picks">${(G.shelves ?? []).map(x => `<button type="button" class="chip2" data-shelf="${esc(x.dir)}" title="${esc(x.dir)}">${esc(x.name)}</button>`).join('')}<button type="button" class="chip2" data-shelf="">${tr`폴더 선택`}</button></div>${G.join === 'folder' && G.why ? `<p class="said1 bad1" role="status">${esc(G.why)}</p>` : ''}</div>`))
      + box(tr`캘린더 연결`, ...main.map(id => join(P.find(p => p.id === id))), `<div class="st ai2"><div><b>${tr`다른 캘린더`}</b></div><select data-join1 aria-label="${tr`다른 캘린더`}"><option value="">${tr`선택`}</option>${more.map(p => `<option value="${p.id}"${p === other ? ' selected' : ''}>${esc(nameOf(p))}</option>`).join('')}</select>${other ? joiner(other) : ''}</div>`)
      + (spots ? box(tr`저장할 곳`, ...kinds.map(([k, n]) => row(n, '', `<select data-to="${k}" aria-label="${n}">${cal.spots(k).map(c => `<option value="${c.id}"${V.to[k] === c.id ? ' selected' : ''}>${esc([c.name, cal.placeOf(c)].filter((x, i, l) => x && l.indexOf(x) === i).join(', '))}</option>`).join('')}</select>`)), V.mine && Object.values(V.to).some(t => t !== 'me') ? row(tr`이 컴퓨터에만 있는 것 ${V.mine}개`, '', `<button type="button" class="btn" data-move>${tr`옮기기`}</button>`) : '') : '')
      + box(tr`표시`, row(tr`한 주의 시작`, '', seg('week', [[0, tr`일요일`], [1, tr`월요일`], [6, tr`토요일`]])), row(tr`음력`, '', sw('lunar', like('lunar'), tr`음력`)), row(tr`공휴일`, '', `<select data-day1 aria-label="${tr`공휴일`}"><option value="">${tr`추가`}</option>${V.days.map(d => [d, names.of(d)]).sort((a, b) => a[1].localeCompare(b[1])).map(([d, n]) => `<option value="${d}">${esc(n)}</option>`).join('')}</select>`), ...hol.map(a => `<div class="st sub2"><div><b>${esc(a.name)}</b></div><button type="button" class="icon" data-leave="${a.id}" aria-label="${tr`${esc(a.name)} 빼기`}" title="${tr`빼기`}">${ic('x')}</button></div>`))
      + box(tr`비서`, row(tr`비서가 캘린더 보기`, tr`물어보거나 적어 달라고 할 때 비서의 AI로 일정이 전송됩니다.`, sw('secal', like('secal'), tr`비서가 캘린더 보기`)));
  },

  win: () => box('', row(tr`항상 실행`, tr`컴퓨터를 켤 때 함께 실행되고, 창을 닫아도 꺼지지 않습니다.`, sw('stay', G.opts?.stay, tr`항상 실행`, 'opt')), row(tr`창 여는 단축키`, '', sel('hot', [['', tr`사용 안 함`], ['ctrl+alt+space', mac ? '⌃⌥Space' : 'Ctrl + Alt + Space'], ['alt+space', mac ? '⌥Space' : 'Alt + Space'], ['ctrl+shift+space', mac ? '⌃⇧Space' : 'Ctrl + Shift + Space']])))
    + box(tr`바탕화면 위젯`, row(tr`위젯`, '', sw('widget', like('widget'), tr`위젯`)), row(tr`내용`, '', `<div class="picks">${[['cal', tr`캘린더`], ['todo', tr`할 일`], ['memo', tr`메모`], ['pc', tr`컴퓨터`], ['work', tr`작업`]].map(([k, n]) => `<button type="button" class="chip2" data-part="${k}" aria-pressed="${like('parts')?.includes(k)}">${n}</button>`).join('')}</div>`), row(tr`크기`, '', seg('span', [['s', tr`작게`], ['m', tr`보통`], ['l', tr`크게`]])), row(tr`불투명도`, '', seg('glass', [60, 75, 90, 100].map(n => [n, `${n}%`]))))
    + box(tr`바탕화면 캐릭터`, row(tr`캐릭터`, tr`누르면 창이 열립니다.`, sw('roll', like('roll'), tr`바탕화면 캐릭터`)), row(tr`위치`, '', seg('roof', [['desk', tr`바탕화면`], ['top', tr`모든 창 위`]])), row(tr`크기`, '', seg('size', [['s', tr`작게`], ['m', tr`보통`], ['l', tr`크게`]]))),

  bell: () => { const [a, b] = (like('quiet') || '-').split('-'); return box('', row(tr`알림`, tr`답변, 승인 요청, 일정`, sw('ring', like('ring'), tr`알림`)), row(tr`승인 요청 알림`, '', sw('ask', like('ask'), tr`승인 요청 알림`)), G.opts && row(tr`컴퓨터 제안 알림`, tr`하루 최대 4번`, sw('tell', G.opts.tell, tr`컴퓨터 제안 알림`, 'opt')), row(tr`방해 금지`, '', `<div class="two1">${like('quiet') ? `<input type="time" data-quiet value="${a}" aria-label="${tr`시작`}"><span>–</span><input type="time" data-quiet value="${b}" aria-label="${tr`끝`}">` : ''}${sw('quiet', !!like('quiet'), tr`방해 금지`)}</div>`)); },

  keys: () => {
    const mod1 = like('enter') === 'mod', key = (name, ...k) => row(name, '', `<span class="kbds">${k.map(x => `<kbd>${x}</kbd>`).join('')}</span>`), hot = { 'ctrl+alt+space': mac ? '⌃⌥Space' : 'Ctrl + Alt + Space', 'alt+space': mac ? '⌥Space' : 'Alt + Space', 'ctrl+shift+space': mac ? '⌃⇧Space' : 'Ctrl + Shift + Space' }[like('hot')], with1 = k => (mac ? `⌘${k}` : `Ctrl + ${k}`);
    return box(tr`대화`, key(tr`보내기`, mod1 ? `${mod} + Enter` : 'Enter'), key(tr`줄 바꿈`, mod1 ? 'Enter' : 'Shift + Enter'), key(tr`작업 멈추기`, 'Esc'), key(tr`명령`, '/'), key(tr`방에서 사람 고르기`, '@'), key(tr`그림과 파일 붙여 넣기`, with1('V')))
      + box(tr`앱`, key(tr`찾기`, with1('K')), key(tr`코드와 카드 저장`, with1('S')), G.shell && hot && key(tr`창 열기`, hot));
  },

  pc: () => box('', row(tr`캐시 자동 정리`, tr`다시 만들어지는 파일만 지웁니다.`, sw('junk', G.opts.junk, tr`캐시 자동 정리`, 'opt')), row(tr`무거운 프로그램 속도 낮추기`, tr`10분 넘게 뒤에서 프로세서를 많이 쓰는 프로그램만 낮춥니다. 앞으로 꺼내면 되돌립니다.`, sw('busy', G.opts.busy, tr`무거운 프로그램 속도 낮추기`, 'opt')), row(tr`AI 제안`, tr`하루 한 번 사양, 프로그램 이름과 크기를 AI로 보냅니다.`, sw('ai', G.opts.ai, tr`AI 제안`, 'opt'))),

  up: () => { const u = G.app.update ?? {}, can = u.can; return box('', row(`Taveuni ${esc(G.app.version ?? '')}`, u.state === 'look' ? tr`확인 중` : u.why ? esc(u.why) : u.to ? tr`새 버전 ${esc(u.to)}` : u.at ? tr`최신 버전, ${ago(Date.now() - u.at)} 확인` : '', u.state === 'get' ? `<span class="t going">${u.n ? `${Math.round(u.n * 100)}%` : tr`내려받는 중`}</span>` : u.state === 'set' ? `<span class="t going">${tr`설치 중`}</span>` : u.to ? `<button type="button" class="btn pri" data-up="${can ? 'go' : 'page'}">${can ? tr`업데이트` : tr`내려받기`}</button>` : `<button type="button" class="btn" data-up="look">${tr`새 버전 확인`}</button>`)) + (u.to && u.notes ? `<section class="notes1">${words(u.notes)}</section>` : '') + box('', row(tr`새 버전이 나오면`, '', seg('update', [...(can ? [['auto', tr`자동 설치`]] : []), ['tell', tr`알림`], ['off', tr`사용 안 함`]]))); },

  info: () => `<section class="about1">${face('sec', 'big')}<h2>Taveuni</h2><p>${esc(G.app.version ?? '')}</p></section>${box('', row(tr`제작`, '', '<span class="t">Antimeridian</span>'), G.app.mail && row(tr`문의`, '', `<a class="txt" href="mailto:${esc(G.app.mail)}">${esc(G.app.mail)}</a>`), row('GitHub', '', `<a class="txt" href="${esc(G.app.home ?? '')}" target="_blank" rel="noreferrer">${esc((G.app.home ?? '').replace('https://github.com/', ''))}</a>`), row(tr`라이선스`, '', '<span class="t">MIT</span>'), row(tr`저장 위치`, esc(G.app.data ?? ''), `<button type="button" class="btn" data-folder>${tr`열기`}</button>`))}`,
};
// AI 하나를 잇는 칸
const PLANS = { openai: tr`ChatGPT 요금제의 사용량을 씁니다. Go, Plus, Pro, Business에서 됩니다.`, openrouter: tr`OpenRouter 크레딧을 씁니다.` }, SIGN = { openai: tr`ChatGPT로 계속하기`, gemini: tr`Google 로그인`, copilot: tr`GitHub 로그인` };
const planOf = s => PLANS[s.id] ?? [tr`${esc(s.name)} 계정의 사용량을 씁니다. ${esc(s.plan.by)}의 ${esc(s.plan.program)}에 로그인합니다.`, !s.plan.got && tr`프로그램은 ${esc(s.plan.by)}에서 내려받습니다.`].filter(Boolean).join(' ');
function form(s, on) {
  const wait = G.busy === s.id, ask = s.local || s.custom, way = s.plan && (!s.keys ? 'plan' : G.way || (s.gate === 'key' ? 'key' : 'plan')), ways = way && s.keys ? `<div class="seg" role="group">${[['plan', tr`내 계정`], ['key', tr`API 키`]].map(([k, n]) => `<button type="button" data-way="${k}" aria-pressed="${way === k}"${wait ? ' disabled' : ''}>${n}</button>`).join('')}</div>` : '';
  if (way === 'plan') {
    const used = s.gate === 'plan'; return `<form class="fm" data-engine="${s.id}" data-plan>${ways}<p class="sub">${planOf(s)}</p>${G.said && G.form === s.id ? `<p class="said1${wait ? '' : ' bad1'}" role="status">${esc(G.said)}</p>${wait && G.code ? `<p class="code1">${tr`확인 코드`} <b>${esc(G.code)}</b></p>` : ''}` : ''}<div class="acts">${wait ? `<button type="button" class="btn" data-unhook>${tr`취소`}</button>` : `<button class="btn${used && !s.why ? '' : ' pri'}">${used && !s.why ? tr`다시 로그인` : SIGN[s.id] ?? tr`${esc(s.name)} 로그인`}</button>${used ? `<button type="button" class="btn" data-cut="${s.id}">${tr`연결 끊기`}</button>` : ''}`}</div></form>`;
  }
  on &&= s.gate !== 'plan';
  return `<form class="fm" data-engine="${s.id}">${ways}${s.custom ? `<label>${tr`이름`}<input name="name" maxlength="40" autocomplete="off" value="${esc(on ? s.name : '')}"></label>` : ''}${ask ? `<label>${tr`주소`}<input name="url" maxlength="300" autocomplete="off" spellcheck="false" value="${esc(s.url ?? '')}" placeholder="${s.custom ? 'https://…/v1' : ''}"${s.custom ? ' required' : ''}></label>` : ''}${s.local ? '' : `<label>${tr`API 키`}<input name="key" type="password" maxlength="500" autocomplete="off" spellcheck="false" placeholder="${on ? tr`저장됨` : ''}"${s.custom || on ? '' : ' required'}></label>`}<p class="sub">${s.local ? tr`대화가 이 컴퓨터 밖으로 나가지 않습니다.` : s.custom ? tr`OpenAI 호환 주소를 넣습니다.` : tr`쓴 만큼 ${esc(s.maker)}에서 요금을 청구합니다. 키는 이 컴퓨터에만 저장합니다.`} ${s.keys ? `<a class="txt" href="${esc(s.keys)}" target="_blank" rel="noreferrer">${s.local ? tr`프로그램 받기` : tr`키 만들기`}</a>` : ''}</p>${G.said && G.form === s.id ? `<p class="said1${wait ? '' : ' bad1'}" role="status">${esc(G.said)}</p>` : ''}<div class="acts"><button class="btn pri"${wait ? ' disabled' : ''}>${on ? tr`저장` : tr`연결`}</button>${on ? `<button type="button" class="btn" data-cut="${s.id}">${tr`연결 끊기`}</button>` : ''}</div></form>`;
}
// 캘린더 하나를 잇는 칸. 할 일을 차례로 적고, 필요한 화면은 단추로 연다.
const LINKS = { google: tr`내 캘린더를 누르고, 맨 아래 'iCal 형식의 비공개 주소'를 복사합니다.`, outlook: tr`'일정 게시'에서 캘린더를 게시하고, ICS 링크를 복사합니다.` };
function joiner(p) {
  const how = p.how.includes(G.how) ? G.how : p.how[0], wait = G.busy === 'join'; if (!how) return ''; const log = how === 'google' || how === 'microsoft';
  const go = p.help ? `<a class="btn" href="${esc(p.help)}" target="_blank" rel="noreferrer">${how === 'link' ? tr`${esc(p.name)} 설정 열기` : tr`앱 암호 만들기`}</a>` : '', field = (name, label, more = '') => `<label>${label}<input name="${name}" autocomplete="off" spellcheck="false" required ${more}></label>`;
  const steps = log ? [`<p>${tr`브라우저에서 로그인합니다.`}</p>`] : how === 'link' ? [go && `<p>${LINKS[p.id] ?? ''}</p>${go}`, `${p.id === 'link' ? field('name', tr`이름`, 'maxlength="60"') : ''}${field('url', tr`주소`, 'maxlength="1000" placeholder="https://…ics" data-paste')}<p class="sub">${tr`읽기 전용입니다. 30분마다 새로 받습니다.`}</p>`]
    : [go && `<p>${tr`로그인 비밀번호 대신 쓸 앱 암호를 만듭니다.`}</p>${go}`, `${p.ask ? field('url', tr`주소`, 'maxlength="1000" placeholder="https://"') : ''}${field('user', tr`아이디`, 'maxlength="200"')}${field('pass', tr`앱 암호`, 'type="password" maxlength="200"')}<p class="sub">${tr`이 컴퓨터에만 저장합니다.`}</p>`];
  const l = steps.filter(Boolean); return `<form class="fm" data-place="${p.id}" data-how="${how}">${l.length > 1 ? `<ol class="how1">${l.map(x => `<li>${x}</li>`).join('')}</ol>` : l[0]}${G.why ? `<p class="said1 bad1" role="status">${esc(G.why)}</p>` : ''}<div class="acts"><button class="btn pri"${wait ? ' disabled' : ''}>${wait ? tr`확인 중` : log ? tr`로그인` : tr`연결`}</button></div></form>`;
}
export const shelf = dir => { G.join = 'folder'; G.why = ''; send('cal', { op: 'folder', dir }); };

export function page(v) {
  if (!v.firstChild) v.append(el('nav', 'toc'), el('div', 'sts'), el('footer', 'ver')); if (!now().some(p => p[0] === part)) part = 'base';
  put(v.firstChild, now().map(([k, n]) => `<button type="button" data-goset="${k}" aria-current="${k === part}">${n}${k === 'up' && G.app.update?.to ? '<i class="new"></i>' : ''}</button>`).join(''));
  put(v.lastChild, `<button type="button" data-goset="up">Taveuni ${esc(G.app.version ?? '')}</button>`);
  const b = v.children[1], html = DRAW[part](); if (b._h === html) return; const keep = b._part === part ? [...b.querySelectorAll('.fm input')].map(i => [i.name, i.value]) : [], f = document.activeElement, at = b.contains(f) && (f.name || f.dataset.text); put(b, html); b._part = part;
  for (const [n, x] of keep) { const i = b.querySelector(`.fm [name="${n}"]`); if (i && x) i.value = x; } if (at) (b.querySelector(`[name="${at}"]`) ?? b.querySelector(`[data-text="${at}"]`))?.focus();
}
export function take(m) {
  switch (m.t) {
    case 'likes': G.likes = m.likes; cal.like(m.likes); size(); break; case 'sought': G.here = m.list; break; case 'shelves': G.shelves = m.list; break;
    case 'linking': G.code = m.code ?? ''; G.said = m.window ? tr`열린 창에서 로그인한 뒤 창을 닫으세요.` : m.login ? tr`브라우저에서 로그인하세요.` : m.total ? tr`내려받는 중 ${Math.round(m.done / 1e6)}/${Math.round(m.total / 1e6)}MB` : tr`확인 중`; break;
    case 'linked': G.busy = ''; if (m.why) G.said = m.why; else { G.form = G.said = ''; toast(tr`연결됨`); } break;
    case 'joined': G.busy = ''; G.why = m.why ?? ''; if (!m.why) { G.join = ''; toast(tr`연결됨`); } break;
    case 'app': G.app = { ...G.app, ...m.app }; break; default: return false;
  }
  draw(); return true;
}
// 글자 크기는 앱 창이 화면째 키운다. 브라우저에서는 브라우저의 확대를 쓴다.
export const size = () => { if (inApp && zoom !== G.likes.zoom) tell(`zoom:${zoom = G.likes.zoom}`); };
export const set = (k, v) => send('like', { k, v });
export function hands(v) {
  v.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset;
    if (d.goset) go(d.goset); else if (d.like) { if (d.like === 'quiet') set('quiet', d.on ? '23:00-08:00' : ''); else set(d.like, d.v === undefined ? d.on === '1' : JSON.parse(d.v)); }
    else if (d.opt) {
      const on = d.on === '1'; if (d.opt === 'stay') return void send('care', { op: 'stay', on });
      if (d.opt === 'junk' && on && !await sure({ title: tr`캐시를 자동으로 정리할까요?`, body: tr`많이 쌓이면 묻지 않고 지웁니다. 설치 파일, 휴지통, 프로젝트 폴더는 제외합니다.`, go: tr`켜기` })) return; send('care', { op: 'opt', id: d.opt, on });
    } else if (d.part) { const l = G.likes.parts, all = ['cal', 'todo', 'memo', 'pc', 'work'], n = l.includes(d.part) ? l.filter(x => x !== d.part) : all.filter(x => l.includes(x) || x === d.part); if (n.length) set('parts', n); }
    else if (d.form) { G.form = G.form === d.form ? '' : d.form; G.said = G.way = ''; } else if (d.way) { G.way = d.way; G.said = ''; } else if ('unhook' in d) { send('unhook'); G.busy = G.said = ''; } else if (d.cut) { send('disconnect', { engine: d.cut }); G.form = ''; toast(tr`연결 끊김`); }
    else if (d.seat) { const s = G.seats.find(x => x.id === d.seat); if (await sure({ title: tr`모두 ${s.name}로 바꿀까요?`, body: tr`비서, 직원, 비평가, 페르소나가 모두 이 AI로 답합니다.`, go: tr`바꾸기` })) send('seatall', { engine: d.seat }); }
    else if (d.join) { G.join = G.join === d.join ? '' : d.join; G.why = G.how = ''; } else if ('shelf' in d) { if (d.shelf) shelf(d.shelf); else folder(); }
    else if (d.show) send('cal', { op: 'show', id: d.show, on: d.on === '1' }); else if (d.sync) send('cal', { op: 'sync', id: d.sync }); else if ('move' in d) send('cal', { op: 'move' });
    else if (d.leave) { const a = cal.view().accs.find(x => x.id === d.leave); if (a.place === 'day' || await sure({ title: tr`${a.name} 연결을 끊을까요?`, body: a.dir ? tr`폴더의 파일과 이 컴퓨터에 있는 내용은 그대로 있습니다.` : tr`이 컴퓨터에서만 사라집니다. ${a.name}에 저장된 일정은 그대로 있습니다.${a.wait ? tr` 아직 보내지 못한 ${a.wait}개는 사라집니다.` : ''}`, go: tr`연결 끊기` })) send('cal', { op: 'leave', id: d.leave }); }
    else if (d.up) send('update', { op: d.up }); else if ('folder' in d) send('folder'); draw();
  });
  v.addEventListener('change', e => { const t = e.target, d = t.dataset; if (d.pick) set(d.pick, JSON.parse(t.value)); else if (d.text) set(d.text, t.value); else if ('join1' in d) { G.join = t.value; G.why = ''; draw(); } else if (d.to) send('cal', { op: 'to', kind: d.to, id: t.value }); else if (d.ink) send('cal', { op: 'show', id: d.ink, color: t.value }); else if ('quiet' in d) { const [a, b] = [...v.querySelectorAll('[data-quiet]')].map(x => x.value); if (a && b) set('quiet', `${a}-${b}`); } else if ('day1' in d && t.value) { send('cal', { op: 'join', place: 'day', country: t.value, name: tr`${t.selectedOptions[0].textContent} 공휴일` }); t.value = ''; } });
  v.addEventListener('paste', e => { const i = e.target; if ('paste' in (i.dataset ?? {}) && i.form.checkValidity !== undefined) setTimeout(() => { if (/^(https?|webcals?):\/\/\S+$/.test(i.value.trim()) && i.form.checkValidity()) i.form.requestSubmit(); }); });
  v.addEventListener('submit', e => {
    e.preventDefault(); const f = e.target, d = f.dataset, m = Object.fromEntries(new FormData(f));
    if (d.engine) { G.busy = d.engine; G.said = tr`확인 중`; send('connect', { engine: d.engine, ...m, ...('plan' in d && { plan: true }) }); }
    else if (d.how === 'google' || d.how === 'microsoft') send('cal', { op: 'login', how: d.how }); else { G.busy = 'join'; G.why = ''; send('cal', { op: 'join', place: d.place, how: d.how, ...m }); } draw();
  });
}
