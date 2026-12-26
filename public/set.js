// 설정. 왼쪽에서 갈래를 고르고 오른쪽에서 바꾼다. 바꾸면 바로 저장된다.
import { tr, GAP } from './lang.js';
import { ic, DEPTH } from './ui.js';
import { josa, esc, words } from './words.js';
import { put, el } from './draw.js';
import { sure } from './care.js';
import * as cal from './cal.js';
import { inApp, tell } from './frame.js';
import * as voice from './voice.js';

const G = { likes: {}, seats: [], sits: [], use: {}, here: null, form: '', join: '', all: false, busy: '', opts: null, app: {}, shell: false, meter: false };
let zoom = 100, send = () => {}, toast = () => {}, draw = () => {}, folder = () => {}, wear = () => 'g', when = String, part = localStorage.setPart || 'base';
export function wire(o) { ({ send, toast, draw, wear, folder, when } = o); }
export const state = G;
const PARTS = [['base', tr`일반`], ['sec', tr`내 비서`], ['ai', tr`AI`], ['cal', tr`캘린더`], ['win', tr`창과 위젯`, () => G.shell], ['bell', tr`알림`], ['keys', tr`단축키`], ['pc', tr`컴퓨터 관리`, () => G.opts], ['up', tr`업데이트`], ['info', tr`정보`]];
export const go = k => { part = localStorage.setPart = k; G.form = G.join = ''; if (k === 'ai') { send('seek'); send('usage'); } if (k === 'cal') send('cal', { op: 'shelves' }); if (k === 'up') send('update', { op: 'look' }); };
export const parts = () => now().map(([k, n]) => [k, n]);
const now = () => PARTS.filter(p => !p[2] || p[2]());
export const head = () => `<div><h1>${tr`설정`}</h1></div>`;

// ---- 줄과 고르는 것
const row = (name, more, control = '', cls = '') => `<div class="st ${cls}"><div><b>${name}</b>${more ? `<span>${more}</span>` : ''}</div>${control}</div>`;
const sw = (k, on, name, kind = 'like') => `<button type="button" class="sw" role="switch" aria-checked="${!!on}" aria-label="${name}" data-${kind}="${k}" data-on="${on ? '' : 1}"><i></i></button>`;
const seg = (k, list, v = G.likes[k]) => `<div class="seg" role="group">${list.map(([x, n]) => `<button type="button" data-like="${k}" data-v='${JSON.stringify(x)}' aria-pressed="${x === v}">${n}</button>`).join('')}</div>`;
const sel = (k, list, v = G.likes[k]) => `<select data-pick="${k}" aria-label="${k}">${list.map(([x, n]) => `<option value='${esc(JSON.stringify(x))}'${x === v ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
const text = (k, hint = '') => `<input data-text="${k}" value="${esc(G.likes[k] ?? '')}" placeholder="${hint}" maxlength="60" autocomplete="off">`;
// 저장 위치 한 줄: 무엇이 들어 있는지, 지금 어디인지, 열기와 바꾸기
const spot = (k, name, about) => { const at = G.app[k] ?? '', wait = k === 'data' && G.app.moving; return `<div class="st kept1"><div><b>${name}</b><span>${about}</span><span class="at1">${esc(at)}</span></div><div class="do1">${wait ? `<span class="t going">${tr`옮기는 중`}</span>` : `${G.app[`${k}0`] ? '' : `<button type="button" class="btn" data-spot0="${k}">${tr`기본 위치로`}</button>`}<button type="button" class="btn" data-folder="${k}">${tr`열기`}</button><button type="button" class="btn" data-spot="${k}">${tr`변경`}</button>`}</div></div>`; };
// 모델 고르기. 예전 것은 아래에 따로 묶는다. 목록이 아직 없으면 고를 수 없게 둔다.
export const modelsOf = (seat, v) => { const l = seat.models, one = m => `<option value="${esc(m.value)}"${m.value === v ? ' selected' : ''}>${esc(m.name)}</option>`, old = l.filter(m => m.older), hit = l.some(m => m.value === v); return (hit ? '' : `<option value="" selected disabled hidden>${l.length ? tr`모델 선택` : tr`불러오는 중`}</option>`) + l.filter(m => !m.older).map(one).join('') + (old.length ? `<optgroup label="${tr`이전 모델`}">${old.map(one).join('')}</optgroup>` : ''); };
// 대화에서 기억한 것. 지우기만 한다.
export const known = (id, notes) => notes.map((n, i) => `<div class="st mem1"><div>${esc(n)}</div><button type="button" class="icon" data-forget="${i}" data-of="${id}" aria-label="${tr`잊기`}" title="${tr`잊기`}">${ic('x')}</button></div>`).join('');
export const forget = (id, notes, i) => send('card', { id, notes: notes.filter((_, n) => n !== +i) });
const box = (title, ...l) => `<section>${title ? `<h3>${title}</h3>` : ''}<div class="grp">${l.filter(Boolean).join('')}</div></section>`;
export const LANG = [['', tr`시스템 언어`], ['en', 'English'], ['ko', '한국어'], ['ja', '日本語'], ['zh', '简体中文'], ['es', 'Español'], ['fr', 'Français'], ['de', 'Deutsch'], ['pt', 'Português']];
const like = k => G.likes[k], mac = /Mac/.test(navigator.platform), mod = mac ? '⌘' : 'Ctrl';

// AI 하나에서 쓴 만큼과 남은 만큼. 남은 양을 알려 주지 않는 곳은 그 회사의 화면으로 보낸다.
export function used(s) {
  const u = G.use[s.id]; if (!u) return ''; const l = u.left, cash = n => new Intl.NumberFormat(document.documentElement.lang || 'ko', { style: 'currency', currency: l.unit }).format(n);
  const bar = (name, r) => (r ? `<div class="lim"><span>${name}</span><div class="meter"><i${r.used >= 90 ? ' class="hot"' : ''} style="width:${Math.min(100, r.used)}%"></i></div><b>${r.used}%</b><small>${r.resets ? tr`${when(r.resets)}에 초기화` : ''}</small></div>` : '');
  const facts = [Number.isFinite(l?.left) && [tr`남은 금액`, cash(l.left)], Number.isFinite(l?.used) && [tr`이번 달 사용량`, cash(l.used)], [tr`오늘 답변`, tr`${u.day}개`], [tr`최근 7일`, tr`${u.week}개`]].filter(Boolean), page = s.gate === 'plan' && s.plan?.usage;
  return `<div class="use5">${bar(l?.by ? tr`${l.by} 5시간 한도` : tr`5시간 한도`, l?.five)}${bar(l?.by ? tr`${l.by} 이번 주 한도` : tr`이번 주 한도`, l?.week)}${u.wait ? `<p class="sub">${tr`남은 사용량 확인 중`}</p>` : ''}${facts.length ? `<dl>${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>` : ''}${page ? `<a class="txt" href="${esc(page)}" target="_blank" rel="noreferrer">${l?.week || l?.five ? tr`사용량 관리` : tr`${esc(s.name)}에서 남은 사용량 보기`}</a>` : ''}</div>`;
}

// 음성을 맡길 곳. 이 컴퓨터와, 키로 연결한 AI 가운데 음성이 되는 것
const via = (k, name) => { const l = (G.voices ?? []).filter(v => v.on && (k === 'ear' || v.voices.length)); return l.length ? `<select data-pick="${k}" aria-label="${name}">${[['', mac ? 'macOS' : inApp || /Windows/.test(navigator.userAgent) ? 'Windows' : tr`브라우저`], ...l.map(v => [v.id, v.title])].map(([x, n]) => `<option value='${esc(JSON.stringify(x))}'${x === (voice.via(k)?.id ?? '') ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>` : ''; };
const heard = () => { const ai = voice.via('ear'); return row(tr`음성 입력`, ai ? tr`녹음한 음성을 ${ai.title}에 보내 글로 바꿉니다. 사용한 만큼 요금이 발생할 수 있습니다.` : !inApp ? tr`브라우저의 음성 인식을 사용합니다.` : mac ? tr`macOS의 받아쓰기를 사용합니다.` : tr`Windows의 음성 입력(⊞ H)을 사용합니다. 음성은 Microsoft로 전송됩니다.`, via('ear', tr`음성 입력`)); };
// 음성이 되는 AI를 아직 연결하지 않았으면 무엇을 연결하면 되는지 알린다
const none5 = () => { const l = G.voices ?? []; return l.length && !l.some(v => v.on) ? row(tr`AI 음성`, tr`${josa(l.filter(v => v.voices.length).map(v => v.title).join(', '), '을/를')} API 키로 연결하면 음성 입력과 읽어 주기에 사용할 수 있습니다. ChatGPT와 Claude 요금제 로그인으로는 음성을 사용할 수 없습니다.`, `<button type="button" class="btn" data-goset="ai">${tr`연결`}</button>`) : ''; };
const RATES = () => row(tr`읽는 속도`, '', sel('rate', [.8, 1, 1.2, 1.5].map(n => [n, `${n}×`]))), TRY = () => `<button type="button" class="btn" data-act="try">${tr`들어 보기`}</button>`;
// 답변을 읽는 목소리. 이 컴퓨터에 있는 것 가운데 화면의 언어로 말하는 것을 보인다.
const speech = () => { const read = row(tr`답변 읽기`, tr`답변이 끝나면 소리 내어 읽습니다.`, sw('read', like('read'), tr`답변 읽기`)), ai = voice.via('mouth');
  if (ai) { const v = ai.voices.includes(like('voice1')) ? like('voice1') : ai.voices[0]; return [read, row(tr`목소리`, tr`AI가 만든 목소리입니다. 답변이 ${ai.title}에 전송되며, 사용한 만큼 요금이 발생할 수 있습니다.`, `<div class="two1">${TRY()}${via('mouth', tr`음성 서비스`)}${sel('voice1', ai.voices.map(x => [x, x[0].toUpperCase() + x.slice(1)]), v)}</div>`), RATES()]; }
  const l = voice.voices(), now = l.find(v => v.name === like('voice')) ?? (l[0]?.localService ? l[0] : null), some = f => l.filter(f).map(v => `<option value='${esc(JSON.stringify(v.name))}'${v === now ? ' selected' : ''}>${esc(voice.label(v))}</option>`).join(''), far = some(v => !v.localService); return [read, l.length ? row(tr`목소리`, far ? tr`온라인 목소리를 사용하면 답변이 ${/^Google/.test(l.at(-1).name) ? 'Google' : 'Microsoft'}로 전송됩니다.` : '', `<div class="two1">${TRY()}${via('mouth', tr`음성 서비스`)}<select data-pick="voice" aria-label="${tr`목소리`}">${now ? '' : `<option value="" selected disabled hidden>${tr`선택`}</option>`}${some(v => v.localService)}${far ? `<optgroup label="${tr`온라인`}">${far}</optgroup>` : ''}</select></div>`) : row(tr`목소리`, tr`이 컴퓨터에 이 언어의 목소리가 없습니다.`, via('mouth', tr`음성 서비스`)), l.length && RATES()]; };
// 켜고 끄는 여러 단추. no가 있으면 고를 수 없고 까닭을 보인다.
const pick = (k, list) => `<div class="picks">${list.map(([x, n, no]) => `<button type="button" class="chip2" data-some="${k}" data-v="${x}" aria-pressed="${like(k)?.includes(x) && !no}"${no ? ` disabled title="${no}"` : ''}>${n}</button>`).join('')}</div>`;
const time = (k, name) => `<at-pick type="time" data-text="${k}" value="${like(k)}" required aria-label="${name}"></at-pick>`;
const seat9 = () => G.seats.find(s => s.id === G.sec?.engine), dark = () => !seat9() || seat9().gate === 'off';
const secal = more => row(tr`캘린더 보기`, more ?? (like('topic')?.includes('cal') ? tr`일정을 묻거나 추가해 달라고 할 때, 첫 화면 글을 쓸 때 비서의 AI로 일정이 전송됩니다.` : tr`일정을 묻거나 추가해 달라고 하면 비서의 AI로 일정이 전송됩니다.`), sw('secal', like('secal'), tr`캘린더 보기`));
const always = more => row(tr`항상 실행`, more ?? tr`컴퓨터를 켤 때 함께 실행되고, 창을 닫아도 꺼지지 않습니다.`, sw('stay', G.opts?.stay, tr`항상 실행`, 'opt'));
// 비서가 먼저 보내는 메시지. 빈도를 고르면 내용이 함께 정해지고, 하나씩 더하거나 뺄 수 있다.
export const AHEAD = { day: tr`하루 시작`, soon: tr`일정 전`, wait: tr`승인과 답변`, todo: tr`오늘까지인 일`, talk: tr`지난 대화`, night: tr`하루 마무리` };
const MOST = { s: 4, m: 8, l: 15 };
function ahead(first) {
  const lv = like('ahead'), l = like('aheads') ?? [], on = lv && !dark();
  return [row(tr`빈도`, lv ? tr`하루 최대 ${MOST[lv]}번` : tr`물어볼 때만 답합니다.`, seg('ahead', [['', tr`없음`], ['s', tr`중요할 때만`], ['m', tr`보통`], ['l', tr`자주`]])),
    lv && row(tr`내용`, l.length ? '' : tr`하나 이상 선택하세요.`, pick('aheads', Object.entries(AHEAD))),
    lv && l.includes('day') && row(tr`하루 시작`, '', time('wake', tr`하루 시작`)), lv && l.includes('night') && row(tr`하루 마무리`, '', time('rest', tr`하루 마무리`)),
    lv && l.includes('soon') && !like('secal') && row(tr`일정 전`, tr`캘린더 보기를 켜야 보낼 수 있습니다. 켜면 비서의 AI로 일정이 전송됩니다.`, `<button type="button" class="btn" data-like="secal" data-on="1">${tr`켜기`}</button>`),
    lv && seat9()?.gate === 'key' && row(tr`요금`, tr`메시지를 보낼 때마다 ${esc(seat9().name)}에서 요금이 청구됩니다.`),
    lv && dark() && row(tr`AI를 연결해야 보낼 수 있습니다.`, '', `<button type="button" class="btn" ${first ? 'data-start="ai"' : 'data-goset="ai"'}>${tr`연결`}</button>`),
    lv && G.opts && (first || !G.opts.stay) && always(tr`창을 닫아도 메시지를 받습니다.`), lv && !like('ring') && row(tr`알림이 꺼져 있습니다.`, '', `<button type="button" class="btn" data-like="ring" data-on="1">${tr`켜기`}</button>`),
    on && !first && row(tr`미리 받아 보기`, '', `<button type="button" class="btn" data-try1${G.busy === 'ahead' ? ' disabled' : ''}>${G.busy === 'ahead' ? tr`작성 중` : tr`받기`}</button>`)];
}
// ---- 처음 설정에서 쓰는 칸
export const linked = () => G.seats.some(s => s.gate !== 'off'), dated = () => !!cal.view()?.accs.some(a => a.place !== 'day');
export const mine = () => box('', row(tr`비서 이름`, '', `<input data-card="name" value="${esc(G.sec?.name ?? '')}" maxlength="20" autocomplete="off" aria-label="${tr`비서 이름`}">`), row(tr`부를 이름`, tr`비서가 나를 부를 때 씁니다.`, text('me')), row(tr`캐릭터`, '', dressing()), row(tr`말투`, '', TONE()), row(tr`답변 길이`, '', LONG()), row(tr`언어`, '', sel('lang', LANG)));
export const minds = () => DRAW.ai(true), days = () => DRAW.cal(true), reach = () => box('', ...ahead(true));
export const go2 = n => { G.form = G.join = G.said = G.why = ''; if (n === 2) { send('seek'); send('usage'); } if (n === 3) send('cal', { op: 'shelves' }); };
// 앱 아이콘은 캐릭터를 따라간다
const ICONS = { g: ['icon', [['glass', tr`유리구슬`], ['flat', tr`단순한 구슬`], ['one', tr`단색`]]], t: ['icont', [['rice', tr`인절미`], ['rainbow', tr`무지개떡`], ['jeung', tr`증편`]]] }, icons = () => ICONS[wear()] ?? ICONS.g;
const dressing = () => `<div class="seg" role="group">${[['g', tr`유리구슬`], ['t', tr`떡`]].map(([k, n]) => `<button type="button" data-dress="${k}" aria-pressed="${wear() === k}">${n}</button>`).join('')}</div>`;
const TONE = () => seg('tone', [['polite', tr`존댓말`], ['plain', tr`반말`]]), LONG = () => seg('long', [['s', tr`짧게`], ['m', tr`보통`], ['l', tr`자세히`]]);
const DRAW = {
  base: () => box('', row(tr`언어`, '', sel('lang', LANG)), inApp && row(tr`글자 크기`, '', sel('zoom', [80, 90, 100, 110, 125, 150].map(n => [n, `${n}%`]))), row(tr`보내기`, like('enter') === 'mod' ? tr`Enter를 누르면 줄이 바뀝니다.` : tr`Shift + Enter를 누르면 줄이 바뀝니다.`, seg('enter', [['enter', 'Enter'], ['mod', `${mod} + Enter`]])), row(tr`캐릭터`, '', dressing()), G.shell && row(tr`앱 아이콘`, mac ? tr`실행 중일 때 Dock에 표시됩니다.` : tr`창, 작업 표시줄, 바로가기에 적용됩니다.`, `<div class="icon1" role="group" aria-label="${tr`앱 아이콘`}">${icons()[1].map(([k, n]) => `<button type="button" data-like="${icons()[0]}" data-v='"${k}"' aria-pressed="${like(icons()[0]) === k}" aria-label="${n}" title="${n}"><img src="/face/${k}.png" width="36" height="36" alt=""></button>`).join('')}</div>`))
    + (voice.canHear || voice.canSay ? box(tr`음성`, voice.canHear && heard(), ...(voice.canSay ? speech() : []), none5()) : '')
    + box(tr`AI에게 알려 줄 정보`, row(tr`부를 이름`, '', text('me')), row(tr`회사 이름`, '', text('company')))
    + box('', row(tr`처음 설정`, tr`비서, AI, 캘린더, 먼저 보내는 메시지`, `<button type="button" class="btn" data-start="again">${tr`다시 하기`}</button>`)),

  sec: () => {
    const c = G.sec; if (!c) return ''; const seat = G.seats.find(s => s.id === c.engine), seats = G.seats.filter(s => s.gate !== 'off' || s === seat), m = seat?.models.find(x => x.value === c.model), auto = ['own', 'local'].includes(seat?.gate), off = !seat || seat.gate === 'off';
    const card = (k, list, v) => `<select data-card="${k}" aria-label="${tr`AI`}">${list.map(([x, n]) => `<option value="${esc(x)}"${x === v ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
    const hand = (x, name, more) => row(name, more, `<button type="button" class="sw" role="switch" aria-checked="${like('hand')?.includes(x)}" aria-label="${name}" data-some="hand" data-v="${x}"><i></i></button>`);
    return box('', row(tr`이름`, '', `<input data-card="name" value="${esc(c.name)}" maxlength="20" autocomplete="off" aria-label="${tr`이름`}">`), row(tr`화면`, tr`배경, 캐릭터, 배치`, `<button type="button" class="btn" data-act="deck">${tr`꾸미기`}</button>`),
        row(tr`AI`, '', off ? `<button type="button" class="btn" data-goset="ai">${tr`연결`}</button>` : `<div class="two1">${seats.length > 1 ? card('engine', seats.map(s => [s.id, s.name]), c.engine) : ''}<select data-card="model" aria-label="${tr`모델`}"${seat.models.length ? '' : ' disabled'}>${modelsOf(seat, c.model)}</select>${m?.efforts.length ? card('effort', m.efforts.map(e => [e, tr`추론 ${DEPTH[e] ?? e}`]), c.effort) : ''}</div>`))
      + box(tr`답변`, row(tr`말투`, '', TONE()), row(tr`길이`, '', LONG()))
      + box(tr`먼저 보내는 메시지`, ...ahead())
      + box(tr`기억`, known('sec', c.notes) || `<p class="st sub">${tr`대화에서 앞으로도 지켜 달라고 한 내용을 비서가 기억합니다.`}</p>`)
      + box(tr`첫 화면 글`, row(tr`비서가 작성`, auto || off ? '' : tr`${esc(seat.name)}에서는 요금이 발생할 수 있어 작성하지 않습니다.`, seg('brief', [['', tr`없음`], ['s', tr`한 문장`], ['m', tr`두 문장`]])), like('brief') && row(tr`내용`, '', pick('topic', [['wait', tr`승인과 답변`], ['todo', tr`할 일`], ['pc', tr`컴퓨터`], ['cal', tr`일정`, like('secal') ? '' : tr`캘린더 보기를 켜면 선택할 수 있습니다.`]])))
      + (like('ahead') && like('aheads').includes('day') ? '' : box(tr`아침 알림`, row(tr`하루 한 번 알림`, G.opts?.stay ? tr`오늘 일정과 할 일` : tr`오늘 일정과 할 일. 앱이 켜져 있을 때만 알립니다.`, `<div class="two1">${like('morning') ? `<at-pick type="time" data-text="morning" value="${like('morning')}" required aria-label="${tr`시각`}"></at-pick>` : ''}<button type="button" class="sw" role="switch" aria-checked="${!!like('morning')}" aria-label="${tr`하루 한 번 알림`}" data-like="morning" data-v='${like('morning') ? '""' : '"08:00"'}'><i></i></button></div>`), like('morning') && !like('ring') && row(tr`알림이 꺼져 있습니다.`, '', `<button type="button" class="btn" data-like="ring" data-on="1">${tr`켜기`}</button>`)))
      + box(tr`비서에게 맡길 일`, hand('pass', tr`직원에게 전달`, ''), hand('note', tr`할 일과 결정 기록`, ''), G.opts && hand('pc', tr`컴퓨터 정리 제안`, tr`지우거나 끄기 전에 묻습니다.`), secal());
  },

  ai: first => {
    const line = s => {
      const on = s.gate !== 'off', here = s.local && G.here?.includes(s.id), open = G.form === s.id, state = on ? (s.why && s.gate !== 'own' ? esc(s.why) : { key: tr`API 키`, own: tr`이 컴퓨터의 로그인`, plan: tr`내 계정`, local: tr`이 컴퓨터에서 실행 중` }[s.gate]) : here ? tr`이 컴퓨터에서 실행 중` : s.local ? tr`이 컴퓨터에서 실행` : s.plan ? (s.keys ? tr`내 계정 또는 API 키` : tr`내 계정`) : tr`API 키`;
      return `<div class="st ai2${on ? ' on' : ''}"><div><b>${esc(s.id === 'custom' && !on ? tr`직접 입력` : s.name)}</b><span>${[state, on && s.models.length && tr`모델 ${s.models.length}개`].filter(Boolean).join(GAP)}</span></div>${s.gate === 'own' ? '' : `<button type="button" class="btn${!on && here ? ' pri' : ''}" data-form="${s.id}" aria-expanded="${open}">${on ? tr`관리` : tr`연결`}</button>`}${on && !first ? used(s) : ''}${open ? form(s, on) : ''}</div>`;
    }, on = G.seats.filter(s => s.gate !== 'off'), one = one1();
    if (first) { // 이미 쓸 수 있는 것과 많이 쓰는 것부터 보이고 나머지는 접어 둔다
      const off = G.seats.filter(s => s.gate === 'off'), near = s => G.here?.includes(s.id) || ['claude', 'openai', 'gemini', 'copilot'].includes(s.id) || G.form === s.id, rest = off.filter(s => !near(s));
      return box(on.length ? tr`연결된 AI` : '', ...on.map(line)) + box(on.length ? tr`다른 AI 연결` : '', ...off.filter(near).map(line), ...(G.all ? rest.map(line) : [rest.length && `<button type="button" class="st more9" data-all9>${tr`더 보기`}${ic('down')}</button>`]));
    }
    return (on.length > 1 ? box('', row(tr`답변에 사용할 AI`, one ? tr`비서, 직원, 비평가, 페르소나 모두` : tr`멤버마다 다름`, `<select data-seat aria-label="${tr`답변에 사용할 AI`}">${one ? '' : `<option value="" selected disabled>${tr`여러 AI`}</option>`}${on.map(s => `<option value="${s.id}"${s.id === one ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select>`)) : '')
      + box(on.length ? tr`연결된 AI` : '', ...on.map(line)) + box(on.length ? tr`다른 AI 연결` : '', ...G.seats.filter(s => s.gate === 'off').map(line));
  },

  cal: first => {
    const V = cal.view(); if (!V) return ''; const P = V.places, place = id => P.find(p => p.id === id)?.name ?? '', acc = V.accs.filter(a => a.place !== 'day'), hol = V.accs.filter(a => a.place === 'day'), only = !V.accs.some(a => a.place !== 'day' && V.cals.some(c => c.acc === a.id && !c.ro));
    const line = (a, c) => `<div class="st cl2"><label class="ink1" style="--c:${c.color}"><input type="color" data-ink="${c.id}" value="${c.color}" aria-label="${tr`${esc(c.name)} 색`}"></label><div><b>${esc(c.name)}</b>${c.ro && a.place !== 'day' ? `<span>${tr`읽기 전용`}</span>` : !c.acc && only ? `<span>${tr`이 컴퓨터에만 저장`}</span>` : ''}</div>${sw(c.id, c.on, esc(c.name), 'show')}</div>`, sec = (a, l) => l.map(c => line(a, c)).join('');
    const kinds = [['event', tr`일정`], ['todo', tr`할 일`], ['memo', tr`메모`]], names = new Intl.DisplayNames([document.documentElement.lang || 'ko'], { type: 'region' }), spots = V.cals.filter(c => !c.ro).length > 1, shelf = acc.find(a => a.dir);
    const main = ['google', 'icloud', 'outlook', ...(document.documentElement.lang === 'ko' ? ['naver'] : [])], more = P.filter(p => !main.includes(p.id)), other = more.find(p => p.id === G.join), nameOf = p => (p.id === 'link' ? tr`iCal 주소` : p.id === 'dav' ? tr`CalDAV 주소` : p.name);
    const logs = p => ['google', 'microsoft'].includes(p.how[0]); // 로그인만 하면 되는 곳은 바로 브라우저를 연다
    const join = p => logs(p) ? `<div class="st"><div><b>${esc(p.name)}</b>${G.log === p.id ? `<span${G.why ? ' class="bad1"' : ''} role="status">${G.why ? esc(G.why) : tr`브라우저에서 로그인하세요.`}</span>` : ''}</div><button type="button" class="btn" data-login="${p.how[0]}" data-at="${p.id}">${G.log === p.id && !G.why ? tr`다시 열기` : tr`연결`}</button></div>` : `<div class="st ai2"><div><b>${esc(nameOf(p))}</b></div><button type="button" class="btn" data-join="${p.id}" aria-expanded="${G.join === p.id}">${tr`연결`}</button>${G.join === p.id ? joiner(p) : ''}</div>`;
    const links = [...main.map(id => join(P.find(p => p.id === id))), `<div class="st ai2"><div><b>${tr`다른 캘린더`}</b></div><select data-join1 aria-label="${tr`다른 캘린더`}"><option value="">${tr`선택`}</option>${more.map(p => `<option value="${p.id}"${p === other ? ' selected' : ''}>${esc(nameOf(p))}</option>`).join('')}</select>${other ? joiner(other) : ''}</div>`];
    if (first) return box(acc.length ? tr`연결된 캘린더` : '', ...acc.map(a => row(esc(a.name), a.busy ? tr`동기화 중` : esc(a.why || a.dir || a.user || ''), `<button type="button" class="btn" data-leave="${a.id}">${tr`연결 끊기`}</button>`))) + box(acc.length ? tr`다른 캘린더 연결` : '', ...links) + box(tr`비서`, secal(tr`일정을 묻거나 일정 전에 알림을 보낼 때 비서의 AI로 일정이 전송됩니다.`));
    return box('', sec({}, V.cals.filter(c => !c.acc)), ...acc.map(a => `<div class="acc"><header><div><b>${esc(a.name)}</b><span${a.why ? ' class="bad1"' : ''}>${a.busy ? tr`동기화 중` : a.why ? esc(a.why) : [a.dir || a.user, a.at ? tr`마지막 동기화 ${when(a.at)}` : '', a.wait && tr`동기화 대기 ${a.wait}개`].filter(Boolean).map(esc).join(GAP)}</span></div>${a.again ? `<button type="button" class="btn pri" data-login="${a.again}">${tr`다시 로그인`}</button>` : ''}<button type="button" class="icon" data-sync="${a.id}" aria-label="${tr`지금 동기화`}" title="${tr`지금 동기화`}">${ic('redo')}</button><button type="button" class="btn" data-leave="${a.id}">${tr`연결 끊기`}</button></header>${sec(a, V.cals.filter(c => c.acc === a.id))}</div>`))
      + (shelf ? '' : box(tr`다른 컴퓨터와 동기화`, `<div class="st"><div><b>${tr`동기화 폴더`}</b><span>${tr`일정, 할 일, 메모를 이 폴더에 저장합니다. 다른 컴퓨터에서도 같은 폴더를 고르세요.`}</span></div><div class="picks">${(G.shelves ?? []).map(x => `<button type="button" class="chip2" data-shelf="${esc(x.dir)}" title="${esc(x.dir)}">${esc(x.name)}</button>`).join('')}<button type="button" class="chip2" data-shelf="">${tr`폴더 선택`}</button></div>${G.join === 'folder' && G.why ? `<p class="said1 bad1" role="status">${esc(G.why)}</p>` : ''}</div>`))
      + box(tr`캘린더 연결`, ...links)
      + (spots ? box(tr`저장할 곳`, ...kinds.map(([k, n]) => row(n, '', `<select data-to="${k}" aria-label="${n}">${cal.spots(k).map(c => `<option value="${c.id}"${V.to[k] === c.id ? ' selected' : ''}>${esc(cal.full(c))}</option>`).join('')}</select>`)), V.mine && Object.values(V.to).some(t => t !== 'me') ? row(tr`이 컴퓨터에만 저장된 항목 ${V.mine}개`, '', `<button type="button" class="btn" data-move>${tr`옮기기`}</button>`) : '') : '')
      + box(tr`표시`, row(tr`한 주의 시작`, '', seg('week', [[0, tr`일요일`], [1, tr`월요일`], [6, tr`토요일`]])), row(tr`음력`, '', sw('lunar', like('lunar'), tr`음력`)), row(tr`공휴일`, '', `<select data-day1 aria-label="${tr`공휴일`}"><option value="">${tr`추가`}</option>${V.days.map(d => [d, names.of(d)]).sort((a, b) => a[1].localeCompare(b[1])).map(([d, n]) => `<option value="${d}">${esc(n)}</option>`).join('')}</select>`), ...hol.map(a => `<div class="st sub2"><div><b>${esc(a.name)}</b></div><button type="button" class="icon" data-leave="${a.id}" aria-label="${tr`${esc(a.name)} 빼기`}" title="${tr`빼기`}">${ic('x')}</button></div>`));
  },

  win: () => box('', always(), row(tr`창 여는 단축키`, '', sel('hot', [['', tr`사용 안 함`], ['ctrl+alt+space', mac ? '⌃⌥Space' : 'Ctrl + Alt + Space'], ['alt+space', mac ? '⌥Space' : 'Alt + Space'], ['ctrl+shift+space', mac ? '⌃⇧Space' : 'Ctrl + Shift + Space']])))
    + box(tr`바탕화면 위젯`, row(tr`위젯`, '', sw('widget', like('widget'), tr`위젯`)), row(tr`내용`, '', `<div class="picks">${[['cal', tr`캘린더`], ['todo', tr`할 일`], ['memo', tr`메모`], ['pc', tr`컴퓨터`], ['work', tr`작업`]].map(([k, n]) => `<button type="button" class="chip2" data-part="${k}" aria-pressed="${like('parts')?.includes(k)}">${n}</button>`).join('')}</div>`), row(tr`크기`, '', seg('span', [['s', tr`작게`], ['m', tr`보통`], ['l', tr`크게`]])), row(tr`불투명도`, '', seg('glass', [60, 75, 90, 100].map(n => [n, `${n}%`]))))
    + box(tr`바탕화면 캐릭터`, row(tr`캐릭터`, tr`누르면 창이 열립니다.`, sw('roll', like('roll'), tr`바탕화면 캐릭터`)), row(tr`위치`, '', seg('roof', [['desk', tr`바탕화면`], ['top', tr`모든 창 위`]])), row(tr`크기`, '', seg('size', [['s', tr`작게`], ['m', tr`보통`], ['l', tr`크게`]]))),

  bell: () => { const [a, b] = (like('quiet') || '-').split('-'); return box('', row(tr`알림`, tr`답변, 승인 요청, 일정`, sw('ring', like('ring'), tr`알림`)), row(tr`승인 요청 알림`, '', sw('ask', like('ask'), tr`승인 요청 알림`)), G.opts && row(tr`컴퓨터 제안 알림`, tr`하루 최대 4번`, sw('tell', G.opts.tell, tr`컴퓨터 제안 알림`, 'opt')), row(tr`방해 금지`, '', `<div class="two1">${like('quiet') ? `<at-pick type="time" data-quiet value="${a}" aria-label="${tr`시작`}"></at-pick><span>–</span><at-pick type="time" data-quiet value="${b}" aria-label="${tr`끝`}"></at-pick>` : ''}${sw('quiet', !!like('quiet'), tr`방해 금지`)}</div>`)); },

  keys: () => {
    const mod1 = like('enter') === 'mod', key = (name, ...k) => row(name, '', `<span class="kbds">${k.map(x => `<kbd>${x}</kbd>`).join('')}</span>`), hot = { 'ctrl+alt+space': mac ? '⌃⌥Space' : 'Ctrl + Alt + Space', 'alt+space': mac ? '⌥Space' : 'Alt + Space', 'ctrl+shift+space': mac ? '⌃⇧Space' : 'Ctrl + Shift + Space' }[like('hot')], with1 = k => (mac ? `⌘${k}` : `Ctrl + ${k}`);
    return box(tr`대화`, key(tr`보내기`, mod1 ? `${mod} + Enter` : 'Enter'), key(tr`줄 바꿈`, mod1 ? 'Enter' : 'Shift + Enter'), key(tr`작업 멈추기`, 'Esc'), key(tr`명령`, '/'), key(tr`프로젝트에서 멤버 고르기`, '@'), key(tr`그림과 파일 붙여 넣기`, with1('V')))
      + box(tr`앱`, key(tr`찾기`, with1('K')), key(tr`코드와 카드 저장`, with1('S')), G.shell && hot && key(tr`창 열기`, hot));
  },

  pc: () => box('', row(tr`캐시 자동 정리`, tr`다시 만들어지는 파일만 지웁니다.`, sw('junk', G.opts.junk, tr`캐시 자동 정리`, 'opt')), row(tr`무거운 프로그램 속도 낮추기`, tr`10분 넘게 백그라운드에서 프로세서를 많이 쓰는 프로그램이 대상입니다. 창을 열면 원래 속도로 돌아옵니다.`, sw('busy', G.opts.busy, tr`무거운 프로그램 속도 낮추기`, 'opt')), row(tr`AI 제안`, tr`하루 한 번 컴퓨터 사양과 프로그램 이름, 크기를 AI로 보냅니다.`, sw('ai', G.opts.ai, tr`AI 제안`, 'opt'))),

  up: () => { const u = G.app.update ?? {}, can = u.can; return box('', row(`Taveuni ${esc(G.app.version ?? '')}`, u.state === 'look' ? tr`확인 중` : u.why ? esc(u.why) : u.to ? tr`새 버전 ${esc(u.to)}` : u.at ? tr`최신 버전입니다` : '', u.state === 'get' ? `<span class="t going">${u.n ? `${Math.round(u.n * 100)}%` : tr`내려받는 중`}</span>` : u.state === 'set' ? `<span class="t going">${tr`설치 중`}</span>` : u.to ? `<button type="button" class="btn pri" data-up="${can ? 'go' : 'page'}">${can ? tr`업데이트` : tr`내려받기`}</button>` : `<button type="button" class="btn" data-up="look">${tr`새 버전 확인`}</button>`)) + (u.to && u.notes ? `<section class="notes1">${words(u.notes)}</section>` : '') + box('', row(tr`새 버전이 나오면`, '', seg('update', [...(can ? [['auto', tr`자동 설치`]] : []), ['tell', tr`알림`], ['off', tr`사용 안 함`]]))); },

  info: () => `<section class="about1"><img src="/face/${G.shell ? like(icons()[0]) : 'glass'}.png" width="112" height="112" alt=""><h2><img src="/word.svg" height="34" alt="Taveuni"></h2><p>${esc(G.app.version ?? '')}</p></section>${box('', row(tr`제작`, '', '<span class="t">Antimeridian</span>'), G.app.mail && row(tr`문의`, '', `<a class="txt" href="mailto:${esc(G.app.mail)}">${esc(G.app.mail)}</a>`), row('GitHub', '', `<a class="txt" href="${esc(G.app.home ?? '')}" target="_blank" rel="noreferrer">${esc((G.app.home ?? '').replace('https://github.com/', ''))}</a>`), row(tr`라이선스`, '', '<span class="t">MIT</span>'))}${box(tr`저장 위치`, spot('data', tr`대화와 설정`, tr`대화, 첨부 파일, 일정, 할 일, 메모, 멤버, 기록, AI 연결 정보`), spot('rooms', tr`작업 파일`, tr`멤버가 만든 파일. 새 프로젝트와 대화마다 폴더를 하나씩 만듭니다.`))}`,
};
// AI 하나를 잇는 칸
const PLANS = { openai: tr`ChatGPT 요금제로 사용합니다. Go, Plus, Pro, Business에서 사용할 수 있습니다.`, openrouter: tr`OpenRouter 크레딧으로 사용합니다.` }, SIGN = { openai: tr`ChatGPT로 계속하기`, gemini: tr`Google 로그인`, copilot: tr`GitHub 로그인` };
const planOf = s => PLANS[s.id] ?? [tr`${esc(s.name)} 계정으로 사용합니다. ${esc(s.plan.by)}의 ${esc(s.plan.program)}에 로그인합니다.`, !s.plan.got && tr`프로그램은 ${esc(s.plan.by)}에서 내려받습니다.`].filter(Boolean).join(' ');
function form(s, on) {
  const wait = G.busy === s.id, ask = s.local || s.custom, way = s.plan && (!s.keys ? 'plan' : G.way || (s.gate === 'key' ? 'key' : 'plan')), ways = way && s.keys ? `<div class="seg" role="group">${[['plan', tr`내 계정`], ['key', tr`API 키`]].map(([k, n]) => `<button type="button" data-way="${k}" aria-pressed="${way === k}"${wait ? ' disabled' : ''}>${n}</button>`).join('')}</div>` : '';
  if (way === 'plan') {
    const used = s.gate === 'plan'; return `<form class="fm" data-engine="${s.id}" data-plan>${ways}<p class="sub">${planOf(s)}</p>${G.said && G.form === s.id ? `<p class="said1${wait ? '' : ' bad1'}" role="status">${esc(G.said)}</p>${wait && G.code ? `<p class="code1">${tr`확인 코드`} <b>${esc(G.code)}</b></p>` : ''}` : ''}<div class="acts">${wait ? `<button type="button" class="btn" data-unhook>${tr`취소`}</button>` : `<button class="btn${used && !s.why ? '' : ' pri'}">${used && !s.why ? tr`다시 로그인` : SIGN[s.id] ?? tr`${esc(s.name)} 로그인`}</button>${used ? `<button type="button" class="btn" data-cut="${s.id}">${tr`연결 끊기`}</button>` : ''}`}</div></form>`;
  }
  on &&= s.gate !== 'plan';
  return `<form class="fm" data-engine="${s.id}">${ways}${s.custom ? `<label>${tr`이름`}<input name="name" maxlength="40" autocomplete="off" value="${esc(on ? s.name : '')}"></label>` : ''}${ask ? `<label>${tr`주소`}<input name="url" maxlength="300" autocomplete="off" spellcheck="false" value="${esc(s.url ?? '')}" placeholder="${s.custom ? 'https://…/v1' : ''}"${s.custom ? ' required' : ''}></label>` : ''}${s.local ? '' : `<label>${tr`API 키`}<input name="key" type="password" maxlength="500" autocomplete="off" spellcheck="false" placeholder="${on ? tr`저장됨` : ''}"${s.custom || on ? '' : ' required'}></label>`}<p class="sub">${s.local ? tr`대화가 이 컴퓨터 밖으로 나가지 않습니다.` : s.custom ? tr`OpenAI 호환 주소를 입력하세요.` : tr`사용한 만큼 ${esc(s.maker)}에서 요금이 청구됩니다. 키는 이 컴퓨터에만 저장됩니다.`} ${s.keys ? `<a class="txt" href="${esc(s.keys)}" target="_blank" rel="noreferrer">${s.local ? tr`프로그램 받기` : tr`키 만들기`}</a>` : ''}</p>${G.said && G.form === s.id ? `<p class="said1${wait ? '' : ' bad1'}" role="status">${esc(G.said)}</p>` : ''}<div class="acts"><button class="btn pri"${wait ? ' disabled' : ''}>${on ? tr`저장` : tr`연결`}</button>${on ? `<button type="button" class="btn" data-cut="${s.id}">${tr`연결 끊기`}</button>` : ''}</div></form>`;
}
// 캘린더 하나를 잇는 칸. 할 일을 차례로 적고, 필요한 화면은 단추로 연다.
const LINKS = { google: tr`내 캘린더를 누르고, 맨 아래 'iCal 형식의 비공개 주소'를 복사합니다.`, outlook: tr`'일정 게시'에서 캘린더를 게시하고, ICS 링크를 복사합니다.` };
function joiner(p) {
  const how = p.how.includes(G.how) ? G.how : p.how[0], wait = G.busy === 'join'; if (!how) return '';
  const go = p.help ? `<a class="btn" href="${esc(p.help)}" target="_blank" rel="noreferrer">${how === 'link' ? tr`${esc(p.name)} 설정 열기` : tr`앱 암호 만들기`}</a>` : '', field = (name, label, more = '') => `<label>${label}<input name="${name}" autocomplete="off" spellcheck="false" required ${more}></label>`;
  const steps = how === 'link' ? [go && `<p>${LINKS[p.id] ?? ''}</p>${go}`, `${p.id === 'link' ? field('name', tr`이름`, 'maxlength="60"') : ''}${field('url', tr`주소`, 'maxlength="1000" placeholder="https://…ics" data-paste')}<p class="sub">${tr`읽기 전용입니다. 30분마다 새로 고칩니다.`}</p>`]
    : [go && `<p>${tr`로그인 비밀번호 대신 사용할 앱 암호를 만드세요.`}</p>${go}`, `${p.ask ? field('url', tr`주소`, 'maxlength="1000" placeholder="https://"') : ''}${field('user', tr`아이디`, 'maxlength="200"')}${field('pass', tr`앱 암호`, 'type="password" maxlength="200" data-paste')}<p class="sub">${tr`이 컴퓨터에만 저장됩니다.`}</p>`];
  const l = steps.filter(Boolean); return `<form class="fm" data-place="${p.id}" data-how="${how}">${l.length > 1 ? `<ol class="how1">${l.map(x => `<li>${x}</li>`).join('')}</ol>` : l[0]}${G.why ? `<p class="said1 bad1" role="status">${esc(G.why)}</p>` : ''}<div class="acts"><button class="btn pri"${wait ? ' disabled' : ''}>${wait ? tr`확인 중` : tr`연결`}</button></div></form>`;
}
const one1 = () => (new Set(G.sits).size === 1 ? G.sits[0] : '');
const put1 = (what, dir) => send('spot', { what, dir, ask: what === 'data' });
// 대화와 설정은 어디로 어떻게 가는지 보이고, 고른 뒤에 옮긴다
export async function spotted(m) {
  const use = m.how === 'use'; if (await sure({ title: use ? tr`이 폴더에 있는 대화와 설정을 사용할까요?` : tr`대화와 설정을 옮길까요?`, list: [[tr`지금`, m.from], [use ? tr`사용할 폴더` : tr`옮길 곳`, m.to]], body: use ? tr`지금까지의 대화와 설정은 원래 폴더에 남습니다. Taveuni가 다시 시작됩니다.` : tr`원래 폴더에서는 삭제됩니다. Taveuni가 다시 시작됩니다.`, go: use ? tr`사용` : tr`옮기기` })) send('spot', { what: 'data', dir: m.dir });
}
export const shelf = dir => { G.join = 'folder'; G.why = ''; send('cal', { op: 'folder', dir }); };

const OPEN = CSS.supports('selector(select:open)'); // 고르는 목록이 펼쳐져 있으면 닫힐 때까지 다시 그리지 않는다
export function page(v) {
  if (!v.firstChild) v.append(el('nav', 'toc'), el('div', 'sts'), el('footer', 'ver')); if (!now().some(p => p[0] === part)) part = 'base';
  put(v.firstChild, now().map(([k, n]) => `<button type="button" data-goset="${k}" aria-current="${k === part}">${n}${k === 'up' && G.app.update?.to ? '<i class="new"></i>' : ''}</button>`).join(''));
  put(v.lastChild, `<button type="button" data-goset="up">Taveuni ${esc(G.app.version ?? '')}</button>`);
  fill(v.children[1], DRAW[part](), part);
}
// 적던 글과 펼친 목록을 지키면서 다시 그린다
export function fill(b, html, part) {
  if (b._h === html || b.querySelector('at-pick > :popover-open') || (OPEN && b.querySelector('select:open'))) return; const keep = b._part === part ? [...b.querySelectorAll('.fm input')].map(i => [i.name, i.value]) : [], f = document.activeElement?.closest?.('at-pick') ?? document.activeElement, at = b.contains(f) && (f.name || f.dataset.text); put(b, html); b._part = part;
  for (const [n, x] of keep) { const i = b.querySelector(`.fm [name="${n}"]`); if (i && x) i.value = x; } if (at) (b.querySelector(`[name="${at}"]`) ?? b.querySelector(`[data-text="${at}"]`))?.focus();
}
export function take(m) {
  switch (m.t) {
    case 'used': G.use[m.id] = m; break; case 'likes': G.likes = m.likes; cal.like(m.likes); size(); break; case 'sought': G.here = m.list; break; case 'shelves': G.shelves = m.list; break;
    case 'linking': G.code = m.code ?? ''; G.said = m.window ? tr`열린 창에서 로그인한 뒤 창을 닫으세요.` : m.login ? tr`브라우저에서 로그인하세요.` : m.total ? tr`내려받는 중 ${Math.round(m.done / 1e6)}/${Math.round(m.total / 1e6)}MB` : tr`확인 중`; break;
    case 'linked': G.busy = ''; if (m.why) G.said = m.why; else { G.form = G.said = ''; toast(tr`연결됨`); } break;
    case 'joined': G.busy = ''; G.why = m.why ?? ''; if (!m.why) { G.join = G.log = ''; toast(tr`연결됨`); } break;
    case 'ahead': G.busy = ''; break;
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
      if (d.opt === 'junk' && on && !await sure({ title: tr`캐시를 자동으로 정리할까요?`, body: tr`많이 쌓이면 묻지 않고 지웁니다. 설치 파일, 휴지통, 코드 폴더는 지우지 않습니다.`, go: tr`켜기` })) return; send('care', { op: 'opt', id: d.opt, on });
    } else if (d.part) { const l = G.likes.parts, all = ['cal', 'todo', 'memo', 'pc', 'work'], n = l.includes(d.part) ? l.filter(x => x !== d.part) : all.filter(x => l.includes(x) || x === d.part); if (n.length) set('parts', n); }
    else if (d.some) { const l = like(d.some); set(d.some, l.includes(d.v) ? l.filter(x => x !== d.v) : [...l, d.v]); }
    else if (d.form) { G.form = G.form === d.form ? '' : d.form; G.said = G.way = ''; } else if (d.way) { G.way = d.way; G.said = ''; } else if ('unhook' in d) { send('unhook'); G.busy = G.said = ''; } else if (d.cut) { send('disconnect', { engine: d.cut }); G.form = ''; toast(tr`연결 끊김`); }
    else if (d.forget) forget('sec', G.sec.notes, d.forget); else if ('try1' in d) { G.busy = 'ahead'; send('ahead'); } else if ('all9' in d) G.all = true;
    else if (d.login) { G.log = d.at ?? ''; G.join = G.why = ''; send('cal', { op: 'login', how: d.login }); }
    else if (d.join) { G.join = G.join === d.join ? '' : d.join; G.why = G.how = G.log = ''; } else if ('shelf' in d) { if (d.shelf) shelf(d.shelf); else folder(shelf); }
    else if (d.show) send('cal', { op: 'show', id: d.show, on: d.on === '1' }); else if (d.sync) send('cal', { op: 'sync', id: d.sync }); else if ('move' in d) send('cal', { op: 'move' });
    else if (d.leave) { const a = cal.view().accs.find(x => x.id === d.leave); if (a.place === 'day' || await sure({ title: tr`${a.name} 연결을 끊을까요?`, body: a.dir ? tr`폴더의 파일과 이 컴퓨터에 있는 내용은 그대로 있습니다.` : tr`이 컴퓨터에서만 사라집니다. ${a.name}에 저장된 일정은 그대로 있습니다.${a.wait ? tr` 아직 보내지 못한 ${a.wait}개는 사라집니다.` : ''}`, go: tr`연결 끊기` })) send('cal', { op: 'leave', id: d.leave }); }
    else if (d.up) send('update', { op: d.up }); else if (d.folder) send('folder', { what: d.folder }); else if (d.spot) folder(dir => put1(d.spot, dir), d.spot); else if (d.spot0) put1(d.spot0, ''); draw();
  });
  v.addEventListener('change', async e => { const t = e.target, d = t.dataset; if ('seat' in d) { const s = G.seats.find(x => x.id === t.value); if (await sure({ title: tr`답변에 쓰는 AI를 바꿀까요?`, body: tr`비서, 직원, 비평가, 페르소나 모두 다음 답변부터 적용됩니다.`, go: tr`${s.name} 사용` })) send('seatall', { engine: s.id }); else t.value = one1(); } else if (d.card) send('card', { id: 'sec', [d.card]: t.value }); else if (d.pick) set(d.pick, JSON.parse(t.value)); else if (d.text) set(d.text, t.value); else if ('join1' in d) { G.join = t.value; G.why = G.log = ''; draw(); } else if (d.to) send('cal', { op: 'to', kind: d.to, id: t.value }); else if (d.ink) send('cal', { op: 'show', id: d.ink, color: t.value }); else if ('quiet' in d) { const [a, b] = [...v.querySelectorAll('[data-quiet]')].map(x => x.value); if (a && b) set('quiet', `${a}-${b}`); } else if ('day1' in d && t.value) { send('cal', { op: 'join', place: 'day', country: t.value, name: tr`${t.selectedOptions[0].textContent} 공휴일` }); t.value = ''; } });
  v.addEventListener('paste', e => { const i = e.target; if ('paste' in (i.dataset ?? {}) && i.form.checkValidity !== undefined) setTimeout(() => { if ((i.name === 'pass' ? /^\S{8,}$/ : /^(https?|webcals?):\/\/\S+$/).test(i.value.trim()) && i.form.checkValidity()) i.form.requestSubmit(); }); });
  // 주소나 앱 암호를 복사해 돌아오면 바로 붙여 넣을 수 있게 빈 칸으로 간다
  addEventListener('focus', () => { const l = [...v.querySelectorAll('.fm[data-place] input')], i = l.find(x => !x.value); if (i && v.getClientRects().length && !l.includes(document.activeElement)) i.focus(); });
  v.addEventListener('submit', e => {
    e.preventDefault(); const f = e.target, d = f.dataset, m = Object.fromEntries(new FormData(f));
    if (d.engine) { G.busy = d.engine; G.said = tr`확인 중`; send('connect', { engine: d.engine, ...m, ...('plan' in d && { plan: true }) }); }
    else { G.busy = 'join'; G.why = ''; send('cal', { op: 'join', place: d.place, how: d.how, ...m }); } draw();
  });
}
