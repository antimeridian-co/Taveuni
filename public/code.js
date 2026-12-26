// 코딩 프로젝트의 화면: 명령 카드, 진행 상황, 아직 합치지 않은 변경.
import { tr, place, GAP } from './lang.js';
import { esc } from './words.js';
import { ic, face, sync, diffRows, count } from './ui.js';

// app.js가 건네는 것: 방과 사람을 읽는 함수, 서버로 보내기
let A; export const wire = a => { A = a; };
const live = new Map(), off = new Set(), shown = new Map(), diffs = new Map(), version = new Map(); // 도는 명령의 글, 뺀 파일, 펼친 파일, 바뀐 줄, 결과 화면에 보일 사본
const KIND = { delete: tr`삭제`, install: tr`설치`, outside: tr`폴더 밖 작업`, send: tr`외부 전송`, repo: tr`저장소 변경`, system: tr`컴퓨터 설정 변경`, secret: tr`키 파일 접근` };
const name = id => esc(A.NAME[id] ?? tr`나간 멤버`), dots = '<span class="dots"><u></u><u></u><u></u></span>', btn = (text, attr, cls = '') => `<button type="button" class="btn${cls}" ${attr}>${text}</button>`;
const few = new Intl.NumberFormat(place, { notation: 'compact', maximumFractionDigits: 1 });
export const mine = (r, who) => r.work?.list.find(w => w.who === who);
const sums = w => `${tr`파일 ${w.files.length}개`}${count(w)}`;

// ---- 승인 방식. 사본이 있는 프로젝트에서는 말이 달라진다.
export function modes(r, p, plain) {
  if (r.kind !== 'work' || !r.work || (!p.runs && !r.work.copy && !r.work.full)) return plain;
  return { plan: plain.plan, default: p.runs ? [tr`확인 후 실행`, tr`저장과 명령마다 승인`] : plain.default,
    auto: r.work.copy ? [tr`수정은 바로`, p.runs ? tr`사본에 바로 저장하고 명령만 승인` : tr`사본에 바로 저장`] : r.work.full ? [tr`수정은 바로`, tr`폴더가 커서 사용할 수 없음`, true] : [plain.auto[0], p.runs ? tr`바로 저장하고 명령만 승인` : plain.auto[1]] };
}

// ---- 명령
const where = (r, x) => (x.root ? tr`원본 폴더에서 실행` : x.of ? tr`${name(x.of)}의 사본에서 실행` : x.kinds ? tr`사본에서 실행` : '');
const tags = (r, x) => { const k = (x.kinds ?? []).map(n => KIND[n]).filter(Boolean), w = where(r, x); return k.length || w ? `<p class="tags7">${k.length ? `<b>${ic('warn')}${k.join(', ')}</b>` : ''}${w ? `<span class="sub">${w}</span>` : ''}</p>` : ''; };
const goes = (r, x) => (x.once ? btn(tr`실행`, `data-yes="${x.id}" data-room="${r.id}"`, ' pri') : `<span class="split">${btn(tr`실행`, `data-yes="${x.id}" data-room="${r.id}"`, ' pri')}<details class="menu"><summary class="btn pri" aria-label="${tr`실행 옵션`}" title="${tr`실행 옵션`}">${ic('down')}</summary><div><button type="button" class="opt" data-yes="${x.id}" data-room="${r.id}" data-rest>${tr`이 프로젝트에서 계속 허용`}</button></div></details></span>`);
const acts = (r, x) => `<div class="acts">${goes(r, x)}${btn(tr`실행 안 함`, `data-no="${x.id}" data-room="${r.id}"`)}</div>`;
export const cmd = x => `<pre class="cmd7">${esc(x.command)}</pre>`, title = x => esc(x.about || x.command);
export const askRun = (r, x, head = '') => `<div class="card run7">${head}<h3>${title(x)}</h3>${cmd(x)}${tags(r, x)}${acts(r, x)}</div>`;
const line1 = s => { const l = s.trim().split('\n'); return `<code>${esc(l[0])}${l.length > 1 ? ' …' : ''}</code>`; };
const tail = (id, n) => (live.get(id) ?? '').trimEnd().split('\n').slice(-n).join('\n');
const running = (x, n, room) => `<div class="now7"><p>${dots}${line1(x.command)}<span class="sub" data-since="${x.at}"></span><button type="button" class="icon" data-halt="${x.id}" data-room="${room}" aria-label="${tr`명령 멈추기`}" title="${tr`명령 멈추기`}">${ic('stop')}</button></p>${tail(x.id, n) ? `<pre class="out7">${esc(tail(x.id, n))}</pre>` : ''}</div>`;
export function runPart(r, x) {
  if (x.state === 'open') return askRun(r, x);
  if (x.state === 'going') return running(x, 12, r.id);
  if (x.state === 'declined' || x.state === 'gone') return `<p class="done no">${ic('x')}${line1(x.command)}<span>${x.state === 'gone' ? tr`취소됨` : tr`실행하지 않음`}</span></p>`;
  const bad = x.state === 'failed', t = bad ? tr`실패` : x.state === 'stopped' ? (x.late ? tr`시간 초과` : tr`중지됨`) : tr`완료`;
  return `<details class="did ran7"><summary>${ic('right')}${line1(x.command)}<b${bad ? ' class="hot"' : ''}>${t}</b><span>${A.took(x.ms ?? 0)}</span></summary>${x.command.length > 60 || x.command.includes('\n') ? cmd(x) : ''}${tags(r, x)}<pre class="out7">${esc(x.out?.trim() || tr`출력 없음`)}</pre></details>`;
}

// ---- 답 아래에 두는, 합치지 않은 변경
export const under = (r, who, more) => { const w = mine(r, who); return `<div class="under und7"><span class="sum7">${sums(w)}</span>${btn(tr`변경 확인`, `data-open="saves" data-to6="${who}"`)}${btn(tr`원본에 합치기`, `data-merge="${who}" data-all`)}${more}</div>`; };

// ---- 진행 상황: 멤버마다 지금 하는 일, 승인을 기다리는 것, 변경, 쓴 토큰
const waitCard = (r, x) => (x.t === 'run' ? `<div class="wait7"><p>${title(x)}</p>${cmd(x)}${tags(r, x)}${acts(r, x)}</div>`
  : `<div class="wait7"><p>${x.t === 'ask' ? esc(x.about || x.file) : x.t === 'plan' ? tr`계획 확인` : esc(x.questions?.[0]?.question ?? tr`질문`)}</p><div class="acts">${x.t === 'ask' ? btn(tr`승인`, `data-yes="${x.id}" data-room="${r.id}"`, ' pri') : ''}${btn(x.t === 'question' ? tr`답하기` : tr`보기`, `data-show6="${x.id}"`)}</div></div>`);
function row(r, p) {
  const all = A.replies(r).filter(i => i.who === p.id), now = all.findLast(i => i.state === 'working'), last = now ?? all.at(-1), w = mine(r, p.id), ask = A.asks(r).filter(x => x.who === p.id), run = now?.parts.findLast(x => x.t === 'run' && x.state === 'going');
  const state = now ? (ask.length ? (ask[0].t === 'question' ? tr`답변 대기` : tr`승인 대기`) : A.doing(p)) : last ? `${{ done: tr`완료`, stopped: tr`중지됨`, error: tr`오류` }[last.state] ?? ''}${GAP}${A.when(last.end ?? last.at)}` : tr`맡긴 일 없음`;
  return { k: p.id, html: `<article class="crew7${now ? ' on' : ''}"><header>${face(p.id, A.mood(p))}<div><p><b>${name(p.id)}</b><span class="sub">${[esc(A.model(p)), p.used && tr`토큰 ${few.format(p.used)}`].filter(Boolean).join(GAP)}</span></p><p class="st7${ask.length ? ' hot' : ''}">${esc(state)}${now ? `${GAP}<span data-since="${now.at}"></span>` : ''}</p></div><button type="button" class="icon" data-aim6="${p.id}" aria-label="${tr`${name(p.id)}에게 메시지`}" title="${tr`메시지`}">${ic('send')}</button>${now ? `<button type="button" class="icon" data-stop="${p.id}" data-room="${r.id}" aria-label="${tr`멈추기`}" title="${tr`멈추기`}">${ic('stop')}</button>` : ''}</header>${last && A.asked(r, last) ? `<p class="job7">${esc(A.asked(r, last))}</p>` : ''}${ask.slice(0, 1).map(x => waitCard(r, x)).join('')}${run ? running(run, 5, r.id) : ''}${w ? `<div class="ch7"><span class="sum7">${sums(w)}</span>${btn(tr`변경 확인`, `data-open="saves" data-to6="${p.id}"`)}</div>` : ''}</article>` };
}
const still = r => (r.work.copy ? '' : r.work.full ? tr`폴더가 커서 사본을 만들 수 없습니다. 명령은 승인을 받아 원본 폴더에서 실행합니다.` : tr`Git이 없어 사본을 만들 수 없습니다. 명령은 승인을 받아 원본 폴더에서 실행합니다.`);
export function flow(r) {
  const s = still(r); sync(document.querySelector('#flow'), [s && { k: '_', html: `<p class="say7">${s}${r.work.full ? '' : ` <button type="button" class="txt" data-pc="dev">${tr`Git 설치`}</button>`}</p>` }, ...r.people.map(p => row(r, p))]); tick();
}
// 흐르는 시간은 글자만 바꾼다
let clock; export function tick() {
  clearTimeout(clock); const l = [...document.querySelectorAll('[data-since]')].filter(e => e.offsetParent); for (const e of l) { const t = A.took(Date.now() - +e.dataset.since); if (e.textContent !== t) e.textContent = t; } if (l.length) clock = setTimeout(tick, 1000);
}

// ---- 변경 내역 맨 위: 멤버마다 아직 합치지 않은 변경. 고른 파일만 원본에 합친다.
const key = (w, f) => `${w.who}|${f.file}`, picked = w => w.files.filter(f => !f.link && !off.has(key(w, f)));
function fileRow(r, w, f) {
  const k = key(w, f), on = !off.has(k) && !f.link, open = shown.has(k), d = diffs.get(`${r.id}|${k}|${f.id}`); if (open && d === undefined && !f.bin) { diffs.set(`${r.id}|${k}|${f.id}`, 'wait'); A.send('delta', { room: r.id, by: w.who, file: f.file, id: f.id }); }
  return { k, html: `<div class="cf7"><div><button type="button" class="tick" role="checkbox" aria-checked="${on}" aria-label="${esc(f.file)}" data-cf="${esc(k)}"${f.link ? ' disabled' : ''}>${on ? ic('check') : ''}</button><button type="button" class="fn7" data-df="${esc(k)}" aria-expanded="${open}"><span title="${esc(f.file)}">${esc(f.file)}</span>${f.clash ? `<em class="hot">${tr`원본과 겹침`}</em>` : f.made ? `<em>${tr`새 파일`}</em>` : f.gone ? `<em>${tr`삭제`}</em>` : ''}${count(f)}</button></div>${open ? (f.bin || d === null ? `<p class="sub">${tr`미리 볼 수 없는 파일`}</p>` : d && d !== 'wait' ? diffRows(d) : `<p class="sub">${tr`불러오는 중`}</p>`) : ''}</div>` };
}
export function unmerged(r) {
  return (r.work?.list ?? []).map(w => {
    const n = picked(w).length, clash = w.files.filter(f => f.clash).length, busy = A.who(w.who, r)?.doing, at = busy && busy !== 'rest';
    return { k: `w${w.who}`, html: `<section class="un7"><header>${face(w.who)}<div><b>${tr`${name(w.who)}의 변경`}</b><p class="sub">${[tr`파일 ${w.files.length}개`, at && tr`작업 중`].filter(Boolean).join(GAP)}</p></div>${btn(tr`버리기`, `data-toss="${w.who}"${n ? '' : ' disabled'}`)}${btn(n && n < w.files.length ? tr`${n}개 합치기` : tr`원본에 합치기`, `data-merge="${w.who}"${n ? '' : ' disabled'}`, ' pri')}</header>${clash ? `<p class="clash7">${ic('warn')}<span>${tr`원본에서도 같은 곳이 바뀐 파일 ${clash}개`}</span>${btn(tr`정리 맡기기`, `data-untangle="${w.who}"${at ? ' disabled' : ''}`)}</p>` : ''}<div class="fs7"></div>${w.files.length > 300 ? `<p class="sub">${tr`외 ${w.files.length - 300}개`}</p>` : ''}</section>`, kids: { '.fs7': w.files.slice(0, 300).map(f => fileRow(r, w, f)) } };
  });
}

// ---- 결과 화면에 누구의 사본을 보일지
export const copyOf = r => { const v = version.get(r.id); return mine(r, v) ? v : ''; };
export const pickCopy = r => (r.work?.list.length ? `<select data-copy6 aria-label="${tr`볼 버전`}"><option value="">${tr`원본`}</option>${r.work.list.map(w => `<option value="${w.who}"${copyOf(r) === w.who ? ' selected' : ''}>${tr`${name(w.who)}의 사본`}</option>`).join('')}</select>` : '');
export const setCopy = (r, who) => { version.set(r.id, who); };

// ---- 계속 허용한 명령. 프로젝트 설정에서 뺄 수 있다.
export const okay = r => (r.work?.okay.length ? [{ k: 'h', html: `<h4>${tr`계속 허용한 명령`}</h4>` }, ...r.work.okay.map(c => ({ k: c, html: `<div class="ok7"><code title="${esc(c)}">${esc(c)}</code><button type="button" class="icon" data-unokay="${esc(c)}" aria-label="${tr`허용 취소`}" title="${tr`허용 취소`}">${ic('x')}</button></div>` }))] : []);

// ---- 누른 것과 받은 것
export function press(d, r) {
  if (d.halt) A.send('halt', { room: d.room, id: d.halt });
  else if (d.unokay) A.send('unokay', { command: d.unokay });
  else if (d.cf) off.has(d.cf) ? off.delete(d.cf) : off.add(d.cf);
  else if (d.df) shown.has(d.df) ? shown.delete(d.df) : shown.set(d.df, 1);
  else if (d.merge) { const w = mine(r, d.merge); if (w) A.send('merge', { by: w.who, files: ('all' in d ? w.files : picked(w)).map(f => f.file) }); }
  else if (d.toss) { const w = mine(r, d.toss); if (w) A.send('toss', { by: w.who, files: picked(w).map(f => f.file) }); }
  else if (d.untangle) { const w = mine(r, d.untangle); if (w) A.send('untangle', { by: w.who, files: w.files.filter(f => f.clash).map(f => f.file) }); }
  else if (d.aim6) A.aim(d.aim6);
  else if (d.show6) A.show(d.show6);
  else return false;
  return true;
}
export const got = {
  ran(m) { live.set(m.part, ((live.get(m.part) ?? '') + m.text).slice(-6000)); if (live.size > 40) live.delete(live.keys().next().value); },
  work(m, r) { r.work = m.work; r.stamp = (r.stamp ?? 0) + 1; for (const k of diffs.keys()) if (diffs.size > 200) diffs.delete(k); },
  delta(m) { diffs.set(`${m.room}|${m.by}|${m.file}|${m.id}`, m.diff ?? null); },
  merged(m, r) {
    for (const f of m.done) { off.delete(`${m.by}|${f}`); shown.delete(`${m.by}|${f}`); }
    if (m.clash.length) A.toast(tr`원본과 겹친 파일 ${m.clash.length}개는 합치지 않았습니다.`); else if (m.done.length) A.toast(tr`원본에 합쳤습니다.`, m.change && (() => A.send('revert', { room: m.room, id: m.change })));
  },
  dropped: m => { if (m.n) A.toast(tr`변경 ${m.n}개를 버렸습니다.`, () => A.send('untoss', { room: m.room, undo: m.undo })); },
};
