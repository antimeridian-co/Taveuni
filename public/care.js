// 요약, 저장 공간, 프로그램. 지우거나 끄는 일은 무엇을 하는지 보이고 확인받은 뒤에만 보낸다.
import { tr, place, GAP } from './lang.js';
import { ic, wave } from './ui.js';
import { esc, josa } from './words.js';
import { el, put, rows, big, ago, tip, hm } from './draw.js';

const C = { drive: '', way: 'junk', app: 'all', q: '', order: 'size', off: new Set(), on: new Set(), only: {}, open: new Set(), pick: new Set(), up: new Set(), wait: new Map(), junk: null, say: '', deed: '', deeds: new Map() }, D = {};
let post = () => {}, call = () => {}, note = () => {}, redraw = () => {}, ports = () => {};
export function wire(send, toast, draw, servers) { ports = servers; call = send; post = (op, m = {}) => send('care', { op, ...m }); note = toast; redraw = draw; }
const pic = (p, alt = 'app') => (p ? `<img class="pic" src="/icon/${p}.png" alt="" loading="lazy">` : `<span class="pic no">${ic(alt)}</span>`), attr = o => Object.entries(o).map(([k, v]) => ` data-${k === 'c' ? 'care' : k}="${esc(String(v))}"`).join('');
const btn = (c, text, o = {}, cls = '') => `<button type="button" class="btn ${cls}"${attr({ c, ...o })}${cls === 'off' || C.wait.has(`${c}${o.v ?? ''}`) ? ' disabled' : ''}>${C.wait.get(`${c}${o.v ?? ''}`) ?? text}</button>`;
const seg = (c, now, list) => `<div class="seg" role="group">${list.map(([k, n]) => `<button type="button"${attr({ c, v: k })} aria-pressed="${k === now}">${n}</button>`).join('')}</div>`;
const box = (c, v, on, label) => `<button type="button" class="tick" role="checkbox" aria-checked="${on}" aria-label="${esc(label)}"${attr({ c, v })}>${on ? ic('check') : ''}</button>`;
export { pic };

// ---- 확인 창. 무엇이 어떻게 되는지 적고, 누른 답을 돌려준다.
export function sure({ title, body = '', list = [], go, bad }) {
  const d = document.querySelector('#sure'); d.innerHTML = `<h3>${esc(title)}</h3>${list.length ? `<ul>${list.slice(0, 8).map(l => `<li><span>${esc(l[0])}</span><b>${esc(l[1] ?? '')}</b></li>`).join('')}${list.length > 8 ? `<li><span>${tr`외 ${list.length - 8}개`}</span></li>` : ''}</ul>` : ''}${body ? `<p>${esc(body)}</p>` : ''}<div class="foot"><button type="button" class="btn" value="">${tr`취소`}</button><button type="button" class="btn ${bad ? 'bad' : 'pri'}" value="1">${esc(go)}</button></div>`;
  return new Promise(r => { const end = v => { d.onclose = null; d.close(); r(v); }; d.onclose = () => r(false); d.onclick = e => { const b = e.target.closest('button'); if (b) end(!!b.value); else if (e.target === d) end(false); }; d.showModal(); d.querySelector('.foot button').focus(); });
}

// ---- 서버의 답
export function take(m) {
  const done = k => C.wait.delete(k);
  switch (m.t) {
    case 'drives': D.drives = m.list; D.full = m.full; C.drive = m.list.some(d => d.id === C.drive) ? C.drive : m.list[0]?.id ?? ''; if (!D.folder && m.list.find(d => d.id === C.drive)?.scan) enter(); break;
    case 'scanning': { const d = D.drives?.find(x => x.id === m.drive); if (d) d.scanning = { files: m.files, bytes: m.bytes }; break; }
    case 'scanned': { const d = D.drives?.find(x => x.id === m.drive); if (d) d.scanning = null; if (m.ok) { note(tr`검사 완료`); delete D.folder; delete D.large; delete D.twins; delete D.projects; C.junk = null; if (m.drive === C.drive) { enter(); ask(); } } break; }
    case 'folder': D.folder = m; break; case 'large': D.large = m; break; case 'twins': D.twins = m; C.say = ''; break; case 'twinning': C.say = `${Math.round(m.n * 100)}%`; break; case 'bin': D.bin = m; break;
    case 'junk1': (C.junk ??= { list: [], busy: true }); C.junk.list = [...C.junk.list.filter(j => j.id !== m.x.id), m.x].sort((a, b) => b.size - a.size); break;
    case 'junk': C.junk = { list: m.list, at: m.at }; break;
    // 다른 창에서 시작했거나 창을 다시 연 뒤에 끝난 일이면, 여기서 목록을 새로 읽는다
    case 'doing': { const end = (D.doing ?? []).filter(j => j.what !== 'renew' && !C.wait.has(j.key) && !C.wait.has(`yes${j.key}`) && !m.list.some(x => x.key === j.key)); D.doing = m.list; if (end.length && D.drives) { delete D.bin; delete D.large; post('drives'); if (C.junk) { C.junk = null; if (C.way === 'junk') ask(); } } break; }
    case 'cleaned': done('clean'); done('empty'); C.junk = null; delete D.bin; delete D.large; if (m.text) note(m.text); else if (m.did) note(tr`${big(m.did.size)} 정리됨`); post('drives'); refresh(); break;
    case 'trashed': done('trash'); done('twin'); C.pick.clear(); { const bad = m.no.length ? tr`${m.no.length}개 실패: ${m.no[0].why}` : ''; if (m.did) note(tr`${m.did.name} 휴지통으로 이동됨${bad ? `. ${bad}` : ''}`, () => post('undo', { id: m.did.id })); else note(bad || tr`보낸 파일이 없습니다.`); } delete D.large; delete D.twins; post('drives'); refresh(); break;
    case 'apps': D.apps = m.list; if (!m.more) post('starts'); break; case 'starts': D.starts = m.list; break; case 'news': D.news = m; done('news'); for (const k of [...C.up]) if (!free().some(a => a.id === k)) C.up.delete(k); break; case 'tools': D.tools = m.list; break; case 'projects': D.projects = m; break; case 'did': D.did = m.list; break;
    case 'started': done(`start${m.id}`); if (!m.ok) note(m.why || tr`바꾸지 못했습니다.`); post('starts'); break;
    case 'cut': done(`cut${m.id}`); note(m.ok ? (m.done ? tr`제거됨` : tr`제거 창을 열었습니다.`) : m.why || tr`제거하지 못했습니다.`); if (m.done) post('apps'); break;
    case 'renewed': if (!m.off) note(`${D.news?.list.find(a => a.id === m.id)?.name ?? ''} ${m.ok ? tr`업데이트됨` : tr`업데이트 실패`}`.trim()); if (m.ok) { post('tools'); post('apps'); } break; case 'got': done(`get${m.id}`); note(m.ok ? tr`설치됨` : m.why || tr`설치하지 못했습니다.`); if (m.ok) post('tools'); break; case 'spec': D.spec = m; break;
    case 'undid': done(`undo${m.id}`); note(m.why || tr`되돌림`); post('drives'); refresh(); if (D.starts) post('starts'); break;
    case 'keep': if (D.keep && D.keep.gain.n !== m.gain.n) post('did'); D.keep = m; D.doing = m.doing; break;
    case 'kept': for (const k of [...C.wait.keys()]) if (/^(yes|stay)/.test(k)) done(k); note(m.ok ? m.text || tr`완료` : m.why || tr`실행하지 못했습니다.`); break;
    case 'services': D.serve = m.list; break; case 'tasks': D.plan = m.list; break; case 'health': D.health = m; break;
    case 'served': done(`serve${m.id}`); if (!m.ok) note(m.why || tr`바꾸지 못했습니다.`); post(C.app === 'tasks' ? 'tasks' : 'services'); break;
    case 'net': D.net = m; done('turn'); break; case 'sending': C.wait.set(`to${m.to}`, tr`보내는 중`); break;
    case 'sent': done(`to${m.to ?? ''}`); if (m.off) break; note(m.why || (m.to ? tr`${m.to}에 ${m.n}개 전송됨` : m.app ? tr`LocalSend를 열었습니다.` : tr`LocalSend가 없습니다.`)); break;
    case 'found': if (m.key !== 'page') return false; D.found = m; break;
    case 'cared': C.wait.clear(); note(m.why); break;
    default: return false;
  }
  redraw(); return true;
}
const enter = p => post('folder', { drive: C.drive, p: p ?? '' });
function refresh() { if (C.way === 'folder') enter(D.folder?.p); else if (C.way === 'large') post('large', { drive: C.drive }); else if (C.way === 'junk') ask(); }
function ask() { if (C.way === 'junk') { if (!C.junk) { C.junk = { list: [], busy: true }; post('junk'); } if (C.open.has('bin') && !D.bin) post('bin', { drive: C.drive }); } if (C.way === 'folder' && !D.folder) enter(); if (C.way === 'large' && !D.large) post('large', { drive: C.drive }); }
export function begin(tab) { if (tab === 'net') call('net', { op: 'look' }); if (tab === 'keep') { post('health'); post('keep'); post('did'); if (!D.spec) post('spec'); if (!D.drives) post('drives'); } if (tab === 'disk') { post('drives'); ask(); } if (tab === 'apps' && C.app === 'serve') { if (!D.serve) post('services'); return; } if (tab === 'apps' && C.app === 'tasks') { if (!D.plan) post('tasks'); return; } if (tab === 'apps') { if (!D.starts) post('starts'); if (!D.apps) post('apps'); post('news'); } if (tab === 'dev') { post('news'); if (!D.tools) post('tools'); if (!D.projects) { post('drives'); post('projects'); } } }

// ---- 앱이 지금 하는 일. 서버가 들고 있으므로 창을 다시 열어도 그대로 보인다.
const jobOf = key => D.doing?.find(j => j.key === key), pct = j => (j.part == null ? '' : `${Math.floor(j.part * 100)}%`), NOW = { clean: tr`정리하는 중`, empty: tr`비우는 중`, renew: tr`설치 중` };
// 왼쪽 메뉴에 보일 것. 여럿이면 먼저 시작한 것
export const now5 = () => { const j = D.doing?.[0]; return j ? { part: j.part, text: pct(j), tip: `${j.name} ${NOW[j.what]} ${pct(j)}`.trim() } : null; };
function run(e, j, title = esc(j.name)) {
  if (e._run !== j.at) { e._run = j.at; e._h = ''; e.innerHTML = `<span class="gl">${ic({ renew: 'redo' }[j.what] ?? 'trash')}</span><div class="tx"><b></b><span></span></div><div class="deeds"><b class="pc5"></b><span></span></div><div class="plan1 run5"><div class="bar5" role="progressbar" aria-valuemin="0" aria-valuemax="100"><i></i></div><div class="opts5"></div><p>${tr`앱을 닫아도 끝까지 진행합니다.`}</p></div>`; }
  const n = j.list.filter(u => u.state === 'done').length, many = j.list.length, [, tx, deeds, card] = e.children, bar = card.firstChild, text = j.stop ? tr`멈추는 중` : j.list.some(u => u.state === 'look') ? tr`사용 중인지 확인하는 중` : j.what === 'renew' || !many ? NOW[j.what] : many > 1 ? tr`${many}개 중 ${n}개 완료 (${big(j.size)} 확보)` : `${NOW[j.what]}${GAP}${big(j.size)}`;
  put(tx.firstChild, title); put(tx.lastChild, esc(text)); put(deeds.firstChild, pct(j)); put(deeds.lastChild, many ? `<button type="button" class="btn"${attr({ c: 'enough', v: j.key })}${j.stop ? ' disabled' : ''}>${tr`중지`}</button>` : '');
  bar.classList.toggle('any', j.part == null); if (j.part == null) bar.removeAttribute('aria-valuenow'); else bar.ariaValueNow = Math.floor(j.part * 100); bar.ariaLabel = j.name; bar.firstChild.style.width = j.part == null ? '' : `${Math.max(1.5, j.part * 100)}%`;
  const list = card.children[1]; list.hidden = many < 2; rows(list, j.list.map(u => ({ key: u.id, u })), () => el('div', 'op5'), (x, { u }) => { x.className = `op5 ${u.state || 'wait'}5`; put(x, `<span class="st5">${u.state === 'done' ? ic('check') : ''}</span><span class="nm"><b>${esc(u.name)}</b></span><span class="sz2">${u.state === 'skip' ? tr`제외` : u.size ? big(u.size) : ''}</span>`); });
  const on = j.list.findIndex(u => ['on', 'look'].includes(u.state)); if (on >= 0 && e._on !== on) { e._on = on; const x = list.children[on]; if (x && list.scrollHeight > list.clientHeight) list.scrollTop = x.offsetTop - list.offsetTop - list.clientHeight / 2; }
}
const runs = (at, L) => { at.hidden = !L.length; rows(at, L.map(j => ({ key: j.key, j })), () => el('div', 'ar wr open'), (e, { j }) => run(e, j)); };

// ---- 요약. 지금 상태, 제안, 비운 용량, 기록.
const DOES = { clean: tr`정리`, quit: tr`끄기`, slow: tr`속도 낮추기`, off: tr`사용 안 함`, mode: tr`켜기`, bin: tr`지우기`, stop: tr`끄기`, renew: tr`업데이트` };
// 제안에서 고른 것. 손대기 전에는 미리 골라 둔 것을 따른다.
const onOf = s => { const c = C.deeds.get(s.key); return s.plan.picks.filter(p => !['wait', 'on'].includes(p.state) && (c ? c.has(p.id) : p.on)); };
const all1 = L => L.reduce((n, p) => n + (p.size ?? 0), 0);
// 고른 대로 하면 달라지는 것 한 줄
function fixed(s, L = onOf(s)) {
  const { op, ways, picks } = s.plan, n = L.length, size = big(all1(L)); if (!op) { const sum = all1(ways ?? []); return sum ? tr`정리할 수 있는 용량 ${sum ? big(sum) : ''}` : ''; }
  const it = n === 1 ? L[0].name : tr`${n}개`; if (op === 'mode') return tr`자동 정리 켜기`; if (!picks.length) return ''; if (!n) return { quit: tr`끌 프로그램 선택`, stop: tr`끌 서버 선택`, clean: tr`정리할 것 선택`, bin: tr`지울 파일 선택`, off: tr`끌 항목 선택`, renew: picks.some(p => ['wait', 'on'].includes(p.state)) ? tr`설치 중` : tr`업데이트할 것 선택` }[op];
  return { quit: tr`${it} 끄기 (메모리 ${size} 확보)`, stop: tr`${it} 끄기 (메모리 ${size} 확보)`, slow: tr`${it} 속도 낮추기`, clean: tr`${it} 정리 (${size} 확보)`, bin: tr`${it} 지우기 (${size} 확보)`, off: tr`컴퓨터를 켤 때 ${it} 실행 안 함`, renew: tr`${it} 업데이트` }[op];
}
// 하기 전과 뒤의 값
function after(s, L) { const { op, from, all, drive } = s.plan, d = all1(L); if (!d || !from) return ''; const pc = x => `${Math.round(x / all * 100)}%`; return op === 'quit' ? tr`메모리 사용률 ${pc(from)} → ${pc(Math.max(0, from - d))}` : ['clean', 'bin'].includes(op) ? tr`${drive} 남은 용량 ${big(from)} → ${big(Math.min(all, from + d))}` : ''; }
function panel(s) {
  const P = s.plan, L = onOf(s), many = P.picks.length > 1 || ['stop', 'renew'].includes(P.op), busy = C.wait.has(`yes${s.key}`), way = (P.ways ?? []).map((w, i) => `<div class="op5"><span class="nm"><b>${esc(w.name)}</b>${w.sub ? `<span>${esc(w.sub)}</span>` : ''}</span>${w.size ? `<span class="sz2">${big(w.size)}</span>` : ''}${btn(w.p ? 'reveal' : 'way5', w.p ? tr`폴더 열기` : tr`보기`, { v: w.p ?? `${s.key}|${i}` })}</div>`).join(''), go = after(s, L);
  const pick1 = many ? P.picks.map(p => { const on = L.includes(p), run = ['wait', 'on'].includes(p.state); return `<button type="button" class="op5" role="checkbox" aria-checked="${on}"${attr({ c: 'opt5', v: `${s.key}|${p.id}` })}${run || busy ? ' disabled' : ''}><span class="tick" aria-hidden="true">${on ? ic('check') : ''}</span>${p.pic ? pic(p.pic) : ''}<span class="nm"><b>${esc(p.name)}${p.tag ? `<span class="chip1">${esc(p.tag)}</span>` : ''}</b>${p.sub ? `<span${p.used && !p.tag ? ' class="use5r"' : ''}>${esc(p.sub)}</span>` : ''}</span><span class="sz2">${run ? (p.state === 'on' ? tr`설치 중` : tr`대기 중`) : p.size ? big(p.size) : ''}</span></button>`; }).join('') : '';
  if (P.op === 'renew' && !P.picks.length) return `<div class="plan1"><p class="wait">${tr`읽는 중`}</p></div>`;
  const free = P.picks.filter(p => !['wait', 'on'].includes(p.state)), whole = many && free.length > 4 ? `<button type="button" class="txt"${attr({ c: 'all5', v: s.key })}>${L.length === free.length ? tr`선택 취소` : tr`모두 선택`}</button>` : '';
  return `<div class="plan1">${pick1 || way ? `<div class="opts5">${pick1}${way}</div>` : ''}${facts(P)}${P.op || P.note ? `<div class="end5"><div>${P.op ? `<b>${esc(fixed(s, L))}</b>` : ''}${go ? `<span class="go5">${esc(go)}</span>` : ''}${P.note ? `<span>${esc(P.note)}</span>` : ''}${P.op === 'renew' && P.picks.some(p => ['wait', 'on'].includes(p.state)) ? `<span>${tr`앱을 닫아도 끝까지 진행합니다.`}</span>` : ''}</div>${whole}${P.op ? btn('yes', DOES[P.op], { v: s.key }, `${P.op === 'bin' ? 'bad' : 'pri'}${P.picks.length && !L.length ? ' off' : ''}`) : ''}</div>` : ''}</div>`;
}
// 왜 그렇게 하자고 하는지, 하고 나면 어떻게 되는지, 어떻게 되돌리는지
function facts(P) {
  const L = [[tr`근거`, P.why], [tr`영향`, P.then], [tr`되돌리기`, P.back]].filter(x => x[1]), out = P.skip ?? [];
  return L.length || out.length ? `<dl class="why5">${L.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}${out.length ? `<div><dt>${tr`제외`}</dt><dd>${left1(out)}</dd></div>` : ''}</dl>` : '';
}
export const left1 = L => `<ul class="left5">${L.map(p => `<li>${p.pic ? `<img src="/icon/${p.pic}.png" alt="" loading="lazy">` : ''}<b>${esc(p.name)}</b><span>${esc(p.sub)}</span></li>`).join('')}</ul>`;
export function keep(v, now, soon) { // soon: 재는 프로그램이 뜨기 전에 가볍게 읽은 값
  const cpu = now?.point[2] ?? soon?.cpu, mem = now ? now.point[4] * 1048576 : soon?.mem, all = now ? now.total * 1048576 : soon?.all;
  if (!v.firstChild) v.append(el('div', 'nows'), el('section', 'wish', '<div class="sumup"></div><div class="al"></div><div class="al"></div>'), el('section', 'gain'), el('section', 'spec'), el('section', 'vital'), el('section', 'logs', `<h3>${tr`지난 기록`}</h3><div class="al"></div><div class="dock"></div>`), el('section', 'opts', `<h3>${tr`자동 종료`}</h3><div></div>`)); const H = D.spec?.brief ?? {}; const K = D.keep, main = (D.drives ?? []).filter(d => d.total && (d.model || d.kind)).slice(0, 2);
  put(v.children[0], [['use', tr`프로세서`, cpu == null ? '…' : `${Math.round(cpu)}%`, '', cpu ?? 0, H.cpu], ['use', tr`메모리`, mem ? big(mem) : '…', mem ? ` / ${big(all)}` : '', mem ? mem / all * 100 : 0, H.mem], (!now || now.room || now.point[6]) && ['use', tr`그래픽`, now && !now.wait ? `${Math.round(now.point[6])}%` : '…', '', now?.point[6] ?? 0, H.gpu], ...main.map(d => ['disk', d.id[0] === '/' ? d.name : tr`${d.id} 드라이브`, big(d.free), tr` 남음`, (1 - d.free / d.total) * 100, `${d.kind ? `${d.kind} ` : ''}${big(d.total)}`])].filter(Boolean).map(([t, n, a, b, w, hw]) => `<button type="button" data-pc="${t}"><span>${esc(n)}</span><b>${a}<small>${b}</small></b><span class="gauge"><i${w >= 90 ? ' class="hot"' : ''} style="width:${Math.max(1, Math.min(100, w))}%"></i></span><em>${esc(hw ?? '')}</em></button>`).join('')); v.children[0].dataset.n = v.children[0].childElementCount;
  if (!K) return; const [head, now6, list] = v.children[1].children; runs(now6, (D.doing ?? []).filter(j => !K.list.some(s => s.key === j.key || (j.what === 'renew' && s.kind === 'news'))));
  put(head, `<h3>${tr`제안${K.list.length ? ` <span>${K.list.length}</span>` : ''}`}</h3><span class="t">${K.state ? tr`검사 중` : K.looked ? `${K.list.length ? '' : tr`제안 없음` + GAP}${just(K.looked)}` : tr`아직 검사하지 않음`}</span><button type="button" class="btn${K.looked || K.state ? '' : ' pri'}${K.state ? ' off' : ''}"${attr({ c: 'look' })}>${tr`검사`}</button>`);
  rows(list, K.list.map(s => ({ key: s.key, s })), () => el('div', 'ar wr'), (e, { s }) => { const J = jobOf(s.key); if (J) { e.classList.remove('grave'); e.classList.add('open'); return run(e, J, esc(s.title)); } e._run = 0; const open = C.deed === s.key, fix = fixed(s), top = e.querySelector('.opts5')?.scrollTop, has = !!s.plan.op || s.plan.ways?.length > 0 || !!s.plan.note || !!s.plan.why; e.classList.toggle('grave', !!s.urgent); e.classList.toggle('open', open); put(e, `${pic(s.pic, { disk: 'folder', junk: 'trash', news: 'redo', work: 'code', start: 'app', ai: 'spark' }[s.kind] ?? 'desk')}<div class="tx"><b>${esc(s.title)}</b><span>${esc(s.why)}</span>${fix && !open ? `<em class="fix1">${esc(fix)}</em>` : ''}</div><div class="deeds">${has ? `<button type="button" class="btn how1"${attr({ c: 'deed', v: s.key })} aria-expanded="${open}">${tr`해결 방법`}${ic('down')}</button>` : ''}<button type="button" class="icon"${attr({ c: 'no', v: s.key })} aria-label="${tr`숨기기`}" title="${tr`숨기기`}">${ic('x')}</button></div>${open && has ? panel(s) : ''}`); if (top) e.querySelector('.opts5')?.scrollTo(0, top); });
  gain(v.children[2], K.gain); spec(v.children[3]); vital(v.children[4]); did(v.children[5]); sleep1(v.children[6].lastChild);
}
// 비운 용량. 날마다 비운 만큼 앞날 위에 얹어, 갈수록 높아진다.
let was = 0, climb = 0;
function gain(e, G) {
  if (!e.firstChild) { e.append(el('div', 'sum2'), el('div', 'heapup')); was = G.size; } const D = Object.entries(G.days).sort(), t0 = D.length ? Date.parse(D[0][0]) : 0, now = new Date().toLocaleDateString('sv'), n = D.length ? Math.round((Date.parse(now) - t0) / 86400e3) + 1 : 0, week = Math.max(1, Math.ceil(n / 60)), cols = Math.max(14, Math.ceil(n / week)), month = D.filter(([k]) => k.slice(0, 7) === now.slice(0, 7)).reduce((q, [, x]) => q + x[0], 0);
  put(e.firstChild, `<h3>${tr`지금까지 확보한 용량`}</h3><b data-climb>${G.size ? big(G.size) : '0GB'}</b><dl>${[G.size > month && [tr`이번 달`, big(month)], [tr`실행한 작업`, tr`${G.n.toLocaleString(place)}개`], G.auto && [tr`자동 실행`, tr`${G.auto.toLocaleString(place)}개`]].filter(Boolean).map(([k, x]) => `<div><dt>${k}</dt><dd>${x}</dd></div>`).join('')}</dl>`);
  if (G.size > was) { const from = was, to = G.size, at = performance.now(), b = e.querySelector('[data-climb]'); was = to; cancelAnimationFrame(climb); if (!matchMedia('(prefers-reduced-motion: reduce)').matches) { const go = t => { const p = Math.min(1, (t - at) / 900), q = 1 - (1 - p) ** 3; b.textContent = big(from + (to - from) * q); if (p < 1) climb = requestAnimationFrame(go); }; climb = requestAnimationFrame(go); } } else was = G.size;
  const B = Array.from({ length: cols }, () => 0); for (const [k, [size]] of D) { const i = Math.floor((Date.parse(k) - t0) / 86400e3 / week); if (i in B) B[i] += size; } let sum = 0; const max = Math.max(1, G.size), day = i => { const d = new Date(t0 + i * week * 86400e3); return d.toLocaleDateString(place, { month: 'long', day: 'numeric', timeZone: 'UTC' }); };
  put(e.lastChild, G.size ? `<div class="tower">${B.map((size, i) => { const low = sum; sum += size; const past = i * week < n; return `<i${past ? ` data-tip="${tr`${day(i)}${week > 1 ? tr`부터` : ''} ${size ? `${big(size)}, ` : ''}합계 ${big(sum)}`}"` : ''}>${past ? `<s style="height:${low / max * 100}%"></s>${size ? `<u style="height:max(3px, ${size / max * 100}%)"></u>` : ''}` : ''}</i>`; }).join('')}</div><p><span>${day(0)}</span><span>${n > 1 ? tr`오늘` : ''}</span></p>` : ''); e.classList.toggle('bare', !G.size);
}
// 앱이 이 컴퓨터에서 한 것
const DID1 = { on: tr`켬`, off: tr`사용 안 함` }, DID = { clean: tr`정리`, trash: tr`휴지통으로 이동`, empty: tr`비움`, quit: tr`끔`, slow: tr`속도 낮춤`, fast: tr`원래 속도로`, cut: tr`제거`, on: tr`시작 프로그램 켬`, off: tr`시작 프로그램 끔`, renew: tr`업데이트`, get: tr`설치`, stop: tr`서버 끔` };
function did(e) {
  const L = D.did ?? [], n = C.open.has('did') ? L.length : 5; e.hidden = !L.length; const now = new Date().toDateString();
  rows(e.children[1], L.slice(0, n).map(l => ({ key: l.id, l })), () => el('div', 'ar'), (x, { l }) => { const d = new Date(l.at); put(x, `<span class="t tm">${d.toDateString() === now ? '' : `${d.toLocaleDateString(place, { month: 'short', day: 'numeric' })} `}${hm(l.at)}</span><div class="tx"><b>${esc(l.name)}</b><span>${[`${(l.service ? DID1 : DID)[l.what] ?? ''}${l.auto ? tr` (자동)` : ''}`, l.more && esc(l.more), l.cut && tr`중지됨`, l.kept && tr`사용 중인 파일 ${l.kept.toLocaleString(place)}개 제외`].filter(Boolean).join(GAP)}</span></div><span class="sz2">${l.size ? big(l.size) : ''}</span>${l.undone ? `<span class="t">${tr`되돌림`}</span>` : l.back ? btn('undo', tr`되돌리기`, { v: l.id }) : ''}`); });
  put(e.lastChild, L.length > 5 ? `<button type="button" class="txt"${attr({ c: 'open', v: 'did' })}>${n > 5 ? tr`접기` : tr`${L.length - 5}개 더 보기`}</button>` : '');
}
// 사양
function spec(e) {
  const m = D.spec; e.hidden = !m; if (!m) return;
  put(e, `<div class="sumup"><h3>${tr`사양`}</h3>${btn('copy', tr`복사`)}</div><dl>${m.rows.map(r => `<div><dt>${r.name}</dt><dd>${r.list.map(([a, b]) => `<p><b>${esc(a)}</b>${b ? `<span>${b.split(GAP).map(x => esc(x).replaceAll(' ', '&nbsp;')).join(GAP)}</span>` : ''}</p>`).join('')}</dd></div>`).join('')}</dl>`);
}
// 설정
const HOWS = [['off', tr`종료`], ['again', tr`다시 시작`], ['sleep', tr`절전`]]; let plan = null;
export const power = p => { plan = p; };
export async function warn(how) { if (await sure({ title: tr`1분 뒤 ${{ off: tr`컴퓨터가 꺼집니다`, again: tr`다시 시작합니다`, sleep: tr`절전 모드로 들어갑니다` }[how]}`, go: tr`멈추기` })) { call('power', {}); note(tr`취소됨`); } }
function sleep1(e) {
  const t = C.at1 ?? '', how = C.how ?? 'off'; put(e, plan ? `<div class="ar"><div class="tx"><b>${tr`${hm(plan.at)}에 ${HOWS.find(h => h[0] === plan.how)[1]}`}</b><span>${tr`1분 전에 알립니다.`}</span></div>${btn('unpower', tr`취소`)}</div>` : `<div class="ar pw"><div class="seg" role="group">${HOWS.map(([k, n]) => `<button type="button"${attr({ c: 'how', v: k })} aria-pressed="${k === how}">${n}</button>`).join('')}</div><at-pick type="time" data-at1 aria-label="${tr`시각`}"></at-pick><span class="gap"></span>${[30, 60, 120].map(n => btn('after', tr`${n < 60 ? tr`${n}분` : tr`${n / 60}시간`} 뒤`, { v: n })).join('')}${btn('power', tr`예약`, {}, 'pri')}</div>`);
  const q = e.querySelector('[data-at1]'); if (q) { if (q.value !== t) q.value = t; e.querySelector('[data-care=power]').disabled = !t || C.wait.has('power'); }
}
// 저장 장치와 그래픽 카드의 온도, 갑자기 꺼진 기록
function vital(e) {
  const m = D.health, C1 = v => (v > 0 ? `${Math.round(v)}°C` : ''), year = h => (h >= 8760 ? tr`${(h / 8760).toFixed(1)}년` : tr`${Math.round(h / 24).toLocaleString(place)}일`); e.hidden = !m || !(m.drives.length + m.cards.length + m.stops.length); if (e.hidden) return;
  put(e, `<h3>${tr`상태`}</h3><div class="al">${[...m.cards.map(c => [c.name, [c.temp && C1(c.temp), c.watt && `${Math.round(c.watt)}W`], c.temp >= 88]), ...m.drives.map(d => [d.name, [C1(d.temp), d.hours && tr`사용 시간 ${year(d.hours)}`, d.used >= 0 && d.temp && tr`수명 ${Math.max(0, 100 - d.used)}% 남음`, d.bad > 0 && tr`오류 ${d.bad}개`], d.temp >= 70 || d.used >= 90 || d.bad > 0])].map(([n, l, hot]) => `<div class="ar"><div class="tx"><b>${esc(n)}</b><span${hot ? ' class="bad1"' : ''}>${l.filter(Boolean).join(GAP)}</span></div></div>`).join('')}${m.stops.length ? `<div class="ar"><div class="tx"><b>${tr`비정상 종료 ${m.stops.length}번`}</b><span>${m.stops.slice(0, C.open.has('stops') ? 30 : 3).map(s => `${new Date(s.at).toLocaleDateString(place, { month: 'long', day: 'numeric' })} ${hm(s.at)} ${s.kind === 'blue' ? tr`블루스크린 ${esc(s.code)}` : tr`갑자기 꺼짐`}`).join('<br>')}</span></div>${m.stops.length > 3 ? `<button type="button" class="txt"${attr({ c: 'open', v: 'stops' })}>${C.open.has('stops') ? tr`접기` : tr`모두 보기`}</button>` : ''}</div>` : ''}</div>`);
}
export const wishes = () => D.keep?.list ?? [];
export const first = m => { if (m) { D.keep = m; D.doing = m.doing; } };
// 제안이 가리키는 화면으로
export function aim(l) { // 볼 탭을 돌려준다
  if (l.drive) C.drive = l.drive; if (l.pc === 'disk' && l.way) { if (l.way === 'bin') C.open.add('bin'); C.way = l.way === 'bin' ? 'junk' : l.way; delete D.folder; if (l.way === 'folder') post('folder', { drive: C.drive, p: l.p ?? '' }); } if (l.pc === 'apps' && l.way === 'dev') return 'dev'; if (l.pc === 'apps' && l.way) C.app = l.way; return l.pc; }

// ---- 저장 공간
const WAYS = [['find', tr`찾기`], ['junk', tr`정리`], ['folder', tr`폴더`], ['large', tr`큰 파일`], ['twins', tr`중복 파일`]];
export function disk(v) {
  if (!v.firstChild) v.append(el('div', 'drives'), el('div', 'bar3'), el('div', 'way'));
  if (!D.drives) return put(v.firstChild, wave(tr`읽는 중`)); if (v.firstChild._h) { v.firstChild._h = ''; v.firstChild.innerHTML = ''; }
  rows(v.children[0], D.drives.map(d => ({ key: d.id, d })), () => el('div', 'drv'), (e, { d }) => {
    const used = d.total - d.free, full = used / d.total, s = d.scanning, now = Date.now(); e.className = `drv${d.id === C.drive ? ' on' : ''}`;
    put(e, `<button type="button" class="hit"${attr({ c: 'drive', v: d.id })} aria-pressed="${d.id === C.drive}"><h3>${esc(d.name)}${d.id[0] === '/' ? '' : ` <span>${esc(d.id)}</span>`}</h3><p class="${full > .9 ? 'hot' : ''}"><b>${big(d.free)}</b> ${tr`남음`} <span>/ ${big(d.total)}</span></p></button><div class="gauge" role="img" aria-label="${tr`${Math.round(full * 100)}% 사용`}"><i style="width:${full * 100}%"${full > .9 ? ' class="hot"' : ''}></i></div><p class="foot1"><span>${[d.kind, d.health && tr`디스크 ${d.health}`].filter(Boolean).join(GAP)}</span>${s ? `<span>${tr`${s.files.toLocaleString(place)}개`}${GAP}${big(s.bytes)}</span><button type="button" class="txt"${attr({ c: 'halt', v: d.id })}>${tr`중지`}</button>` : `<span>${d.scan ? just(d.scan) : ''}</span><button type="button" class="txt"${attr({ c: 'scan', v: d.id })}>${d.scan ? tr`다시 검사` : tr`폴더 검사`}</button>`}</p>`);
  });
  const d = D.drives.find(x => x.id === C.drive); if (!d) return; put(v.children[1], `${seg('way', C.way, WAYS)}${D.full ? '' : `<span class="t">${tr`전체 디스크 접근 권한이 없어 일부 폴더는 표시되지 않습니다.`}</span><button type="button" class="txt"${attr({ c: 'settings', v: 'full' })}>${tr`설정 열기`}</button>`}`); const W = v.children[2]; if (W.dataset.way !== C.way) { W.dataset.way = C.way; W._h = ''; W.innerHTML = ''; W._made = null; }
  ({ find, junk, folder, large, twins })[C.way](W, d);
}
// 파일 이름 찾기. 치는 대로 바로 나온다.
const ORD = [['name', tr`이름`], ['size', tr`크기`], ['time', tr`수정한 날짜`]]; let hold = 0;
const look1 = () => { clearTimeout(hold); hold = setTimeout(() => { if (C.fq?.trim()) call('find', { q: C.fq.trim(), sort: C.fs ?? 'name', key: 'page' }); else { delete D.found; redraw(); } }, 120); };
export function seek(q) { C.way = 'find'; C.fq = q; look1(); }
function find(W) {
  const [bar, head, list] = frame(W, 'bar3', 'sumup thin', 'al'), m = D.found; if (!bar.firstChild) { bar.innerHTML = `<label class="seek wide">${ic('search')}<input type="search" data-fq aria-label="${tr`파일 이름`}" placeholder="${tr`파일 이름`}" autocomplete="off" spellcheck="false"></label><span></span>`; bar.querySelector('input').value = C.fq ?? ''; setTimeout(() => bar.querySelector('input').focus()); }
  put(bar.lastChild, seg('fsort', C.fs ?? 'name', ORD)); put(head, C.fq?.trim() ? `<p><span>${!m ? tr`찾는 중` : m.busy ? tr`색인 만드는 중${m.count ? GAP + tr`${m.count.toLocaleString(place)}개` : ''}` : tr`${m.total.toLocaleString(place)}개${m.total > m.list.length ? GAP + tr`${m.list.length}개 표시` : ''}`}</span></p>` : `<p><span>*.pdf, ext:jpg;png, size:&gt;100mb, dm:today, "${tr`정확한 이름`}"${tr`, !제외할 단어`}</span></p>`);
  rows(list, C.fq?.trim() ? (m?.list ?? []).map(f => ({ key: f.p, f })) : [], () => el('div', 'ar fd1'), (e, { f }) => put(e, `<span class="gl">${ic(f.folder ? 'folder' : 'file')}</span><button type="button" class="tx"${attr({ c: 'fopen', v: f.p })}><b>${esc(f.name)}</b><span title="${esc(f.p)}">${esc(f.dir)}</span></button><span class="t">${f.at > 0 ? ago(Date.now() - f.at) : ''}</span><span class="sz2">${f.folder ? '' : big(f.size)}</span><div class="deeds"><button type="button" class="icon"${attr({ c: 'fshow', v: f.p })} aria-label="${tr`폴더에서 보기`}" title="${tr`폴더에서 보기`}">${ic('folder')}</button><button type="button" class="icon"${attr({ c: 'fcopy', v: f.p })} aria-label="${tr`경로 복사`}" title="${tr`경로 복사`}">${ic('copy')}</button><button type="button" class="icon"${attr({ c: 'fsend', v: f.p })} aria-label="${tr`다른 기기로 보내기`}" title="${tr`다른 기기로 보내기`}"${f.folder ? ' hidden' : ''}>${ic('send')}</button></div>`));
}
// ---- 기기. 이미 쓰는 LocalSend와 Tailscale로 보낸다.
export function net(v) {
  const m = D.net; if (!v.firstChild) v.append(el('div', 'giv'), el('section', 'tw1', '<header></header><div class="al"></div>'), el('section', 'tw1', '<header></header><div class="al"></div>')); const [giv, a, b] = v.children; if (!m) return put(giv, wave(tr`읽는 중`)); const T = m.tail, file = C.give;
  put(giv, file ? `<div class="ar"><span class="gl">${ic('file')}</span><div class="tx"><b>${esc(file.split(/[\\/]/).pop())}</b><span>${esc(file)}</span></div>${btn('ungive', tr`취소`)}</div>` : '');
  const site = (name, url, sub) => `<div class="ar"><div class="tx"><b>${tr`설치 안 됨`}</b><span>${sub}</span></div><a class="btn" href="${url}" target="_blank" rel="noreferrer">${tr`${name} 받기`}</a></div>`;
  put(a.firstChild, '<h3>LocalSend</h3>'); put(a.lastChild, m.send ? `<div class="ar"><div class="tx"><b>${tr`같은 와이파이의 기기`}</b><span>${tr`받을 기기는 LocalSend에서 고릅니다.`}</span></div>${btn('give', file ? tr`보내기` : tr`파일 보내기`, {}, 'pri')}</div>` : site('LocalSend', 'https://localsend.org/download', tr`같은 와이파이의 기기로 파일을 보냅니다.`));
  put(b.firstChild, `<h3>Tailscale</h3>${T && T.state !== 'login' ? `<span class="t">${T.on ? esc(T.me?.name ?? '') : tr`꺼짐`}</span><button type="button" class="sw" role="switch" aria-checked="${T.on}" aria-label="Tailscale"${attr({ c: 'turn', on: T.on ? '' : 1 })}${C.wait.has('turn') ? ' disabled' : ''}><i></i></button>` : ''}`);
  put(b.lastChild, !T ? site('Tailscale', 'https://tailscale.com/download', tr`멀리 있는 내 기기도 같은 네트워크처럼 연결합니다.`) : T.state === 'login' ? `<div class="ar"><div class="tx"><b>${tr`로그인 필요`}</b><span>${tr`Tailscale에서 로그인하세요.`}</span></div></div>` : !T.on ? '' : T.list.map(p => `<div class="ar${p.on ? '' : ' dim'}"><i class="dot${p.on ? ' on' : ''}"></i><div class="tx"><b>${esc(p.name)}</b><span>${[p.os, p.ip, p.on ? '' : p.seen ? tr`마지막 접속 ${last(p.seen)}` : tr`꺼짐`].filter(Boolean).map(esc).join(GAP)}</span></div><button type="button" class="icon"${attr({ c: 'ip', v: p.ip })} aria-label="${tr`주소 복사`}" title="${tr`주소 복사`}">${ic('copy')}</button>${p.on && p.file ? btn('give', tr`파일 보내기`, { v: p.name }) : ''}</div>`).join('') || `<p class="wait">${tr`다른 기기 없음`}</p>`);
}
const need = (W, d) => { if (d.scan) return false; W._made = null; put(W, d.scanning ? `<p class="wait">${tr`폴더 검사 중`}${GAP}${tr`${d.scanning.files.toLocaleString(place)}개`}</p>` : `<p class="wait">${btn('scan', tr`폴더 검사`, { v: d.id }, 'pri')}</p>`); return true; };
const frame = (W, ...kids) => { if (!W._made) { W._h = ''; W.replaceChildren(...kids.map(c => el('div', c))); W._made = true; } return W.children; };

const chosen = j => (C.on.has(j.id) || (j.on && !C.off.has(j.id))) && !j.stuck, part1 = j => { const o = C.only[j.id]; return !j.items || !o ? j.size : j.items.filter(i => o.has(i.p)).reduce((n, i) => n + i.size, 0); };
function junk(W, d) {
  const [top5, head, body, can, foot] = frame(W, 'al now6', 'sumup', 'jl', 'jl', 'foot2'), J = C.junk?.list ?? [], on = J.filter(chosen), sum = on.reduce((n, j) => n + part1(j), 0), going = C.wait.has('clean') || !!jobOf('clean'); runs(top5, (D.doing ?? []).filter(j => j.what !== 'renew'));
  put(head, !J.length ? `<p><b>${C.junk?.busy ? tr`찾는 중` : tr`정리할 파일 없음`}</b></p>` : `<p><b>${big(sum)}</b> <span>${going ? tr`정리하는 중` : tr`${on.length}개 선택${C.junk?.busy ? GAP + tr`찾는 중` : ''}`}</span></p>${btn('clean', tr`정리`, {}, `pri${sum && !going ? '' : ' off'}`)}`);
  if (!J.length) body.innerHTML = ''; else { const top = J[0].size;
    rows(body, J.map(j => ({ key: j.id, j })), () => el('div', 'jr'), (e, { j }) => { const o = C.only[j.id], open = C.open.has(j.id); put(e, `<div class="jm">${j.stuck ? '<span class="tick none"></span>' : box('jon', j.id, chosen(j), j.name)}<div class="tx"><b>${esc(j.name)}</b><span>${esc(j.stuck ? j.why : j.note)}</span></div>${j.items ? `<button type="button" class="txt"${attr({ c: 'open', v: j.id })} aria-expanded="${open}">${tr`${j.items.length}개 ${open ? tr`접기` : tr`보기`}`}</button>` : ''}<div class="sz"><b>${big(j.size)}</b><i style="width:${Math.max(2, (j.size / top) * 100)}%"></i></div></div>${open && j.items ? `<div class="sub1">${j.items.map(i => `<div>${box('jone', `${j.id}|${i.p}`, !o || o.has(i.p), i.name)}<span title="${esc(i.p)}">${esc(i.name)}</span>${i.at ? `<span class="t">${ago(Date.now() - i.at)}</span>` : ''}<b>${big(i.size)}</b></div>`).join('')}</div>` : ''}`); }); }
  // 휴지통. 비우기 전에 무엇이 들었는지 볼 수 있다.
  const open = C.open.has('bin'), m = D.bin?.drive === d.id ? D.bin : null; put(can, d.num ? `<div class="jr"><div class="jm"><span class="tick none">${ic('trash')}</span><div class="tx"><b>${tr`${d.id[0] === '/' ? '' : `${esc(d.id)} `}휴지통`}</b><span>${d.num < 0 ? tr`권한이 없어 크기를 읽지 못했습니다.` : tr`항목 ${d.num.toLocaleString(place)}개`}</span></div>${d.num > 0 ? `<button type="button" class="txt"${attr({ c: 'bin' })} aria-expanded="${open}">${open ? tr`접기` : tr`보기`}</button>` : ''}${btn('empty', tr`비우기`, {}, jobOf('empty') ? 'off' : '')}<div class="sz"><b>${d.num < 0 ? '' : big(d.bin)}</b></div></div>${open ? `<div class="sub1">${m ? m.list.slice(0, 100).map(f => `<div><span title="${esc(f.from)}">${esc(f.name)}</span><span class="t">${esc(f.dir)}${GAP}${ago(Date.now() - f.at)}</span><b>${big(f.size)}</b></div>`).join('') : `<div><span>${tr`읽는 중`}</span></div>`}</div>` : ''}</div>` : '');
  put(foot, D.drives && /Win/.test(navigator.platform) ? `<span>${tr`윈도우 업데이트 파일은 윈도우 설정에서 지웁니다.`}</span><button type="button" class="txt"${attr({ c: 'settings', v: 'disk' })}>${tr`설정 열기`}</button>` : '');
}

// 칸 나누기. 되도록 정사각형에 가깝게 놓는다.
function squares(list, w, h) {
  const total = list.reduce((n, x) => n + x.size, 0) || 1, out = []; let x = 0, y = 0, W = w, H = h, left = list.map(i => ({ i, a: (i.size / total) * w * h })), row = [];
  const worst = (r, s) => { const t = r.reduce((n, q) => n + q.a, 0), hi = Math.max(...r.map(q => q.a)), lo = Math.min(...r.map(q => q.a)); return Math.max((s * s * hi) / (t * t), (t * t) / (s * s * lo)); };
  const lay = () => { const t = row.reduce((n, q) => n + q.a, 0), wide = W >= H, s = t / (wide ? H : W); let p = 0; for (const q of row) { const l = q.a / s; out.push({ i: q.i, x: wide ? x : x + p, y: wide ? y + p : y, w: wide ? s : l, h: wide ? l : s }); p += l; } if (wide) { x += s; W -= s; } else { y += s; H -= s; } row = []; };
  while (left.length) { const s = Math.min(W, H); if (s < 2) break; if (!row.length || worst([...row, left[0]], s) <= worst(row, s)) row.push(left.shift()); else lay(); } if (row.length) lay(); return out;
}
const line = (f, top, extra = '') => `${f.held || f.shut ? '<span class="tick none"></span>' : box('pick', f.p, C.pick.has(f.p), f.name)}<span class="gl">${ic(f.file ? 'file' : 'folder')}</span>${f.file ? `<span class="nm1" title="${esc(f.p)}">${esc(f.name)}</span>` : `<button type="button" class="nm1" title="${esc(f.p)}"${attr({ c: 'in', v: f.p })}>${esc(f.name)}</button>`}<span class="t">${extra || (f.shut ? tr`읽을 수 없음` : f.held || (f.at ? ago(Date.now() - f.at) : ''))}</span><button type="button" class="txt"${attr({ c: 'reveal', v: f.p })}>${tr`열기`}</button><div class="sz"><b>${big(f.size)}</b><i style="width:${Math.max(1, (f.size / top) * 100)}%"></i></div>`;
const tray = (list, c = 'trash') => { const p = list.filter(f => C.pick.has(f.p)); return p.length ? `<div class="tray"><span><b>${tr`${p.length}개`}${GAP}${big(p.reduce((n, f) => n + f.size, 0))}</b></span><button type="button" class="txt"${attr({ c: 'unpick' })}>${tr`선택 취소`}</button>${btn(c, tr`휴지통으로 보내기`, {}, 'pri')}</div>` : ''; };
function folder(W, d) {
  if (need(W, d)) return; const [head, map, list, foot] = frame(W, 'crumb', 'map', 'fl', 'dock'), m = D.folder; if (!m || m.drive !== d.id) return put(head, `<span class="t">${tr`읽는 중`}</span>`);
  put(head, `${m.up.map((u, i) => (i === m.up.length - 1 ? `<b>${esc(u.name)}</b>` : `<button type="button"${attr({ c: 'in', v: u.p })}>${esc(u.name)}</button>${ic('right')}`)).join('')}<span class="t">${big(m.size)}</span>`);
  const w = map.clientWidth, h = map.clientHeight, all = [...m.list.filter(f => f.size > 0), ...(m.rest > 0 ? [{ p: '…', name: tr`기타`, size: m.rest, rest: true }] : [])], sign = `${m.p}|${m.size}|${w}x${h}|${all.length}`;
  if (w && h && map._s !== sign) { map._s = sign; const minor = m.size * .0015, main = all.filter(f => f.size > minor), dust = all.filter(f => f.size <= minor).reduce((n, f) => n + f.size, 0), cells = squares([...main, ...(dust ? [{ p: '..', name: tr`기타`, size: dust, rest: true }] : [])].sort((a, b) => b.size - a.size), w, h);
    map.innerHTML = cells.map(({ i: f, x, y, w: cw, h: ch }) => `<${f.file || f.rest ? 'span' : 'button type="button"'} class="cl${f.rest ? ' rest' : f.held ? ' sys' : f.file ? ' f' : ''}"${f.file || f.rest ? '' : attr({ c: 'in', v: f.p })} data-tip="${esc(`${f.name} ${big(f.size)}`)}" style="left:${x}px;top:${y}px;width:${Math.max(0, cw - 2)}px;height:${Math.max(0, ch - 2)}px">${cw > 58 && ch > 26 ? `<b>${esc(f.name)}</b>${ch > 46 ? `<small>${big(f.size)}</small>` : ''}` : ''}</${f.file || f.rest ? 'span' : 'button'}>`).join(''); }
  const top = m.list[0]?.size || 1; rows(list, m.list.slice(0, C.open.has(`f${m.p}`) ? 200 : 14).map(f => ({ key: f.p, f })), () => el('div', 'fr'), (e, { f }) => put(e, line(f, top)));
  put(foot, `${m.list.length > 14 && !C.open.has(`f${m.p}`) ? `<button type="button" class="txt"${attr({ c: 'open', v: `f${m.p}` })}>${tr`${m.list.length - 14}개 더 보기`}</button>` : ''}${tray(m.list)}`);
}
function large(W, d) { if (need(W, d)) return; const [list, foot] = frame(W, 'fl', 'dock'), m = D.large; if (!m || m.drive !== d.id) return put(foot, wave(tr`읽는 중`)); const top = m.list[0]?.size || 1, n = C.open.has('large') ? 300 : 30; rows(list, m.list.slice(0, n).map(f => ({ key: f.p, f })), () => el('div', 'fr'), (e, { f }) => put(e, line(f, top, esc(f.held ? `${f.dir}` : `${f.dir}${GAP}${ago(Date.now() - f.at)}`)))); put(foot, `${m.list.length > n ? `<button type="button" class="txt"${attr({ c: 'open', v: 'large' })}>${tr`${m.list.length - n}개 더 보기`}</button>` : m.list.length ? '' : `<p class="wait">${tr`100MB가 넘는 파일이 없습니다.`}</p>`}${tray(m.list)}`); }
function twins(W, d) {
  if (need(W, d)) return; const [head, list, foot] = frame(W, 'sumup', 'tw', 'dock'), m = D.twins?.drive === d.id ? D.twins : null, G = m?.list ?? [], can = G.reduce((n, g) => n + g.size * (g.list.length - 1), 0), all = G.flatMap(g => g.list);
  put(head, m ? `<p><b>${big(can)}</b> <span>${G.length ? tr`${G.length}종류` : tr`중복 파일이 없습니다.`}</span></p>${G.length ? btn('auto', tr`하나만 남기고 선택`) : ''}` : `<p><b>${tr`중복 파일`}</b> <span>${C.say ? tr`비교 중 ${C.say}` : tr`8MB 이상`}</span></p>${btn('twins', tr`찾기`, {}, `pri${C.say ? ' off' : ''}`)}`);
  rows(list, G.map(g => ({ key: g.list[0].p, g })), () => el('section'), (e, { g }) => put(e, `<h4>${esc(g.list[0].name)} <span>${big(g.size)}</span></h4>${g.list.map(f => `<div class="fr two">${box('pick', f.p, C.pick.has(f.p), f.name)}<span class="nm1" title="${esc(f.p)}">${esc(f.dir)}</span><span class="t">${ago(Date.now() - f.at)}</span><button type="button" class="txt"${attr({ c: 'reveal', v: f.p })}>${tr`열기`}</button></div>`).join('')}`)); put(foot, tray(all, 'twin'));
}

// ---- 프로그램
const STARTS = /Mac/.test(navigator.platform) ? tr`로그인 항목` : tr`시작 프로그램`;
export function apps(v) {
  if (!v.firstChild) v.append(el('div', 'bar3'), el('div', 'way')); const n = news1(); put(v.firstChild, `${seg('app', C.app, [['all', tr`설치됨`], ['starts', STARTS], ['serve', tr`서비스`], ...(/Mac/.test(navigator.platform) ? [] : [['tasks', tr`예약 작업`]]), ['news', tr`업데이트${n ? ` ${n}` : ''}`]])}${C.app === 'all' ? `<label class="seek">${ic('search')}<input type="search" placeholder="${tr`검색`}" value="${esc(C.q)}" data-q aria-label="${tr`프로그램 검색`}"></label>${seg('order', C.order, [['size', tr`크기`], ['name', tr`이름`], ['when', tr`설치일`]])}` : ''}`);
  const W = v.children[1]; if (W.dataset.way !== C.app) { W.dataset.way = C.app; W._h = ''; W.innerHTML = ''; W._made = null; } ({ starts, serve, tasks, all, news })[C.app](W);
}
// 서비스와 예약 작업. 처음에는 윈도우가 넣은 것을 빼고 보인다.
const HOW = { auto: tr`자동`, hand: tr`수동`, off: tr`사용 안 함` };
function serve(W) {
  const [head, list, foot] = frame(W, 'sumup', 'al', 'dock'), L = D.serve; if (!L) return put(head, wave(tr`읽는 중`)); 
  put(head, `<p><b>${tr`${L.filter(s => s.on).length}개`}</b> <span>${tr`실행 중`}</span></p><span class="t">${tr`변경할 때 관리자 확인 창이 나타납니다.`}</span>`);
  rows(list, L.map(s => ({ key: s.id, s })), () => el('div', 'ar'), (e, { s }) => { e.classList.toggle('dim', !s.on); put(e, `${pic(s.pic)}<div class="tx"><b>${esc(s.name)}</b><span>${esc([s.maker, s.on ? tr`실행 중` : tr`멈춤`].filter(Boolean).join(GAP))}</span></div><select data-serve="${esc(s.id)}" aria-label="${tr`${esc(s.name)} 시작 방식`}"${C.wait.has(`serve${s.id}`) ? ' disabled' : ''}>${Object.entries(HOW).map(([k, n]) => `<option value="${k}"${k === s.how ? ' selected' : ''}>${n}</option>`).join('')}</select>${btn('serve', s.on ? tr`중지` : tr`시작`, { v: s.id, on: s.on ? 'stop' : 'run' }, s.on && !s.stop ? 'off' : '')}`); });
  put(foot, L.length ? '' : `<p class="wait">${tr`없음`}</p>`);
}
function tasks(W) {
  const [head, list, foot] = frame(W, 'sumup', 'al', 'dock'), L = D.plan; if (!L) return put(head, wave(tr`읽는 중`)); 
  put(head, `<p><b>${tr`${L.filter(s => s.on).length}개`}</b> <span>${tr`정해진 시간에 실행되는 작업`}</span></p>`);
  rows(list, L.map(s => ({ key: s.id, s })), () => el('div', 'ar'), (e, { s }) => { e.classList.toggle('dim', !s.on); put(e, `${pic(s.pic)}<div class="tx"><b>${esc(s.name)}</b><span>${esc([s.maker, s.next && tr`다음 실행 ${new Date(s.next).toLocaleString(place, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`].filter(Boolean).join(GAP))}</span></div><button type="button" class="sw" role="switch" aria-checked="${s.on}" aria-label="${esc(s.name)}"${attr({ c: 'task', v: s.id, on: s.on ? '' : 1 })}${C.wait.has(`serve${s.id}`) ? ' disabled' : ''}><i></i></button>`); });
  put(foot, L.length ? '' : `<p class="wait">${tr`없음`}</p>`);
}
// 켜짐, 꺼짐, 관리자 권한이 필요한 것으로 나누고 지금 메모리를 많이 쓰는 것부터 보인다.
const GROUPS = [['on', tr`켜짐`, s => s.can && s.on], ['off', tr`꺼짐`, s => s.can && !s.on], ['admin', tr`관리자 권한 필요`, s => !s.can]];
function starts(W) {
  const [head, list] = frame(W, 'sumup', 'groups'), L = D.starts; if (!L) return put(head, wave(tr`읽는 중`)); const on = L.filter(s => s.on), mem = on.reduce((n, s) => n + s.mem, 0);
  put(head, `<p><b>${tr`${on.length}개`}</b> <span>${tr`컴퓨터를 켤 때 함께 실행됩니다.`}</span></p>${mem ? `<span class="t">${tr`지금 메모리 ${big(mem)}`}</span>` : ''}`);
  rows(list, GROUPS.map(([key, name, is]) => ({ key, name, l: L.filter(is).sort((a, b) => b.on - a.on || b.mem - a.mem || a.name.localeCompare(b.name, place)) })).filter(g => g.l.length), () => el('section', '', '<header></header><div class="al"></div>'), (e, g) => {
    put(e.firstChild, `<h3>${g.name} <span>${g.l.length}</span></h3>${g.key === 'admin' ? `<button type="button" class="txt"${attr({ c: 'settings', v: 'start' })}>${tr`시스템 설정 열기`}</button>` : ''}`);
    rows(e.lastChild, g.l.map(s => ({ key: s.id, s })), () => el('div', 'ar'), (x, { s }) => { x.classList.toggle('dim', !s.on); put(x, `${pic(s.pic)}<div class="tx"><b>${esc(s.name)}</b><span>${esc([s.maker, s.lost && tr`파일 없음`].filter(Boolean).join(GAP))}</span></div><span class="sz2">${s.mem > 1048576 ? big(s.mem) : ''}</span>${s.can ? `<button type="button" class="sw" role="switch" aria-checked="${s.on}" aria-label="${esc(s.name)}"${attr({ c: 'start', v: s.id, on: s.on ? '' : 1 })}${C.wait.has(`start${s.id}`) ? ' disabled' : ''}><i></i></button>` : `<span class="t onoff">${s.on ? tr`켜짐` : tr`꺼짐`}</span>`}`); });
  });
}
function all(W) {
  const [list, foot] = frame(W, 'al', 'dock'), L = D.apps; if (!L) return put(foot, wave(tr`읽는 중`)); const q = C.q.trim().toLowerCase(), hit = L.filter(a => !q || `${a.name} ${a.maker}`.toLowerCase().includes(q)), main = hit.filter(a => !a.part || q), parts = hit.filter(a => a.part && !q), by = { size: (a, b) => b.size - a.size, name: (a, b) => a.name.localeCompare(b.name, place), when: (a, b) => b.when.localeCompare(a.when) }[C.order];
  const show = [...main.sort(by), ...(C.open.has('parts') ? parts.sort(by) : [])];
  rows(list, show.map(a => ({ key: a.id, a })), () => el('div', 'ar'), (e, { a }) => put(e, `${pic(a.pic)}<div class="tx"><b>${esc(a.name)}</b><span>${esc([a.maker, a.ver, a.when].filter(Boolean).join(GAP))}</span></div><span class="sz2">${a.size > 1e6 ? big(a.size) : ''}</span>${btn('cut', tr`제거`, { v: a.id })}`));
  put(foot, parts.length ? `<button type="button" class="txt"${attr({ c: 'open', v: 'parts' })}>${tr`구성 요소 ${parts.length}개 ${C.open.has('parts') ? tr`접기` : tr`보기`}`}</button>` : show.length ? '' : `<p class="wait">${tr`결과 없음`}</p>`);
}
// 업데이트. 하나씩 누르거나 여럿을 골라 차례로 설치한다.
const last = t => (new Date(t).toDateString() === new Date().toDateString() ? hm(t) : `${new Date(t).toLocaleDateString(place, { month: 'long', day: 'numeric' })} ${hm(t)}`), just = t => tr`마지막 검사 ${last(t)}`;
const free = () => (D.news?.list ?? []).filter(a => !a.mine && !['wait', 'on', 'done'].includes(a.state));
const later = (from, to) => { const a = from.split('.'), b = to.split('.'); let i = 0; while (i < b.length - 1 && a[i] === b[i]) i++; return `${i ? `${esc(b.slice(0, i).join('.'))}.` : ''}<em>${esc(b.slice(i).join('.'))}</em>`; };
const doing = a => ({ wait: `<span class="t">${tr`대기 중`}</span><button type="button" class="txt"${attr({ c: 'unrenew', v: a.id })}>${tr`취소`}</button>`, on: `<span class="t going">${tr`설치 중`}</span>`, done: `<span class="t yes">${ic('check')}${tr`업데이트됨`}</span>` })[a.state] ?? (a.mine ? `<span class="t">${tr`Taveuni 실행에 사용 중`}</span>` : btn('renew', a.state === 'no' ? tr`다시 시도` : tr`업데이트`, { v: a.id }));
function news(W) {
  const [head, list, foot] = frame(W, 'sumup', 'groups ups', 'dock'), m = D.news, L = m?.list ?? [], now = L.find(a => a.state === 'on'), left = L.filter(a => a.state === 'wait').length;
  if (!m || C.wait.has('news') && !L.length) return put(head, `<p class="wait">${tr`확인 중`}</p>`); if (!m.shop) return put(head, `<p><span>${tr`winget 또는 Homebrew가 필요합니다.`}</span></p>`);
  put(head, `<p><b>${news1() ? tr`${news1()}개` : tr`모두 최신 버전입니다`}</b> <span>${now ? tr`${esc(now.name)} 설치 중${left ? GAP + tr`${left}개 대기` : ''}` : news1() ? tr`새 버전이 있습니다. 설치 중에 관리자 확인 창이 나타날 수 있습니다.` : ''}</span></p><span class="t">${just(m.at)}</span>${btn('news', tr`다시 검사`)}`);
  rows(list, [['app', tr`프로그램`, ''], ['part', tr`구성 요소`, tr`다른 프로그램이 함께 쓰는 파일`]].map(([key, name, sub]) => ({ key, name, sub, l: L.filter(a => a.kind === key) })).filter(g => g.l.length), () => el('section', '', '<header></header><div class="al"></div>'), (e, g) => {
    const can = g.l.filter(a => free().includes(a)), on = can.length > 0 && can.every(a => C.up.has(a.id)); put(e.firstChild, `${can.length ? box('upall', g.key, on, tr`${g.name} 모두 선택`) : ''}<h3>${g.name} <span>${g.l.filter(a => a.state !== 'done').length}</span></h3>${g.sub ? `<span class="t">${g.sub}</span>` : ''}`);
    rows(e.lastChild, g.l.map(a => ({ key: a.id, a })), () => el('div', 'ar'), (x, { a }) => { x.classList.toggle('grave', a.state === 'no'); put(x, `${free().includes(a) ? box('up', a.id, C.up.has(a.id), a.name) : '<span class="tick none"></span>'}${pic(a.pic)}<div class="tx"><b>${esc(a.name)}${a.run && !a.mine && !a.state ? `<span class="chip1">${tr`실행 중`}</span>` : ''}</b><span>${a.state === 'no' ? esc(a.why) : `${esc(a.from)} → ${later(a.from, a.to)}`}</span></div>${doing(a)}`); });
  });
  put(foot, C.up.size ? `<div class="tray"><span><b>${tr`${C.up.size}개`}</b> ${tr`선택`}</span><button type="button" class="txt"${attr({ c: 'unup' })}>${tr`선택 취소`}</button>${btn('renews', tr`업데이트`, {}, 'pri')}</div>` : '');
}
async function renew(L) {
  const on = L.filter(a => a.run), one = L.length === 1; if (!L.length || ((on.length || !one) && !await sure({ title: one ? tr`${josa(L[0].name, '을/를')} 업데이트할까요?` : tr`${L.length}개를 업데이트할까요?`, list: one ? [] : on.map(a => [a.name, tr`실행 중`]), body: on.length ? tr`실행 중인 프로그램은 업데이트하면서 닫힐 수 있습니다. 작업을 저장한 뒤 진행하세요.` : tr`하나씩 차례로 설치합니다.`, go: tr`업데이트` }))) return;
  for (const a of L) { a.state = 'wait'; C.up.delete(a.id); post('renew', { id: a.id }); } redraw();
}

// ---- 개발. 도구, 프로젝트, 서버. 서버의 줄은 pc.js가 그린다.
const upOf = t => t.pack && (D.news?.list ?? []).find(a => { const i = a.id.toLowerCase(), k = t.pack.toLowerCase(); return i === k || i.startsWith(`${k}.`) || i.startsWith(`${k}@`); });
export function dev(v) {
  if (!D.tools && !D.projects) return put(v, wave(tr`읽는 중`)); if (v._h) { v._h = ''; v.innerHTML = ''; }
  if (!v.firstChild) v.append(...['ai', 'dev'].map(() => el('section', 'kit', '<header></header><div class="kl"></div>')), el('section', 'proj', `<header><h3>${tr`코드 폴더`}</h3></header><div class="pl"></div>`), el('section', 'srv', `<header><h3>${tr`실행 중인 서버`}</h3></header><div></div>`));
  ['ai', 'dev'].forEach((k, i) => {
    const S = v.children[i], L = D.tools?.filter(t => t.kind === k && (t.on || t.shop)).sort((a, b) => b.on - a.on), ups = (L ?? []).filter(t => t.on).map(upOf).filter(a => a && free().includes(a)); S.hidden = !!L && !L.length;
    put(S.firstChild, `<h3>${k === 'ai' ? tr`AI 도구` : tr`개발 도구`}</h3>${ups.length > 1 ? btn('kit', tr`${ups.length}개 모두 업데이트`, { v: k }) : ''}`); const B = S.lastChild; if (!L) return put(B, wave(tr`읽는 중`)); if (B._h) { B._h = ''; B.innerHTML = ''; }
    rows(B, L.map(t => ({ key: t.id, t })), () => el('div', 'kt'), (e, { t }) => { const up = t.on && upOf(t); e.classList.toggle('dim', !t.on); put(e, `<div class="tx"><b>${esc(t.name)}</b><span>${t.on ? (up && up.state !== 'done' ? `${esc(up.from)} → ${later(up.from, up.to)}` : esc(t.ver)) : tr`설치 안 됨`}</span></div>${up?.mine ? `<span class="t" title="${tr`Taveuni 실행에 사용 중`}">${tr`사용 중`}</span>` : up ? doing(up) : !t.on ? btn('get', tr`설치`, { v: t.id }) : ''}`); });
  });
  projects(v.children[2].lastChild); ports(v.children[3].lastChild);
}
function projects(P) {
  const m = D.projects, risk = p => (!p.remote ? 3 : p.ahead ? 2 : p.dirty ? 1 : 0); if (!m) return put(P, wave(tr`읽는 중`)); if (!m.known) return put(P, `<p class="wait">${tr`폴더 검사 후 코드 폴더가 표시됩니다.`} <button type="button" class="txt"${attr({ c: 'scan', v: D.drives?.[0]?.id ?? '' })}>${tr`폴더 검사`}</button></p>`); if (!m.list.length) return put(P, `<p class="wait">${tr`코드 폴더가 없습니다.`}</p>`); if (P._h) { P._h = ''; P.innerHTML = ''; }
  const L = [...m.list].sort((a, b) => b.at - a.at), n = C.open.has('proj') ? L.length : 8; rows(P, [...L.slice(0, n).map(p => ({ key: p.p, p })), ...(L.length > n ? [{ key: '+', more: L.length - n }] : [])], x => el('div', x.more ? 'dock' : 'pr'), (e, { p, more }) => put(e, more ? `<button type="button" class="txt"${attr({ c: 'open', v: 'proj' })}>${tr`${more}개 더 보기`}</button>` : `<span class="gl">${ic('folder')}</span><div class="tx"><b>${esc(p.name)}</b><span title="${esc(p.p)}">${esc(p.p)}</span></div><div class="flags">${p.remote ? '' : `<span class="chip1 warn">${tr`원격 저장소 없음`}</span>`}${p.remote && p.ahead ? `<span class="chip1 warn">${tr`푸시하지 않은 커밋 ${p.ahead}개`}</span>` : ''}${p.dirty ? `<span class="chip1">${tr`커밋하지 않은 파일 ${p.dirty}개`}</span>` : ''}${risk(p) ? '' : `<span class="t">${tr`모두 푸시됨`}</span>`}</div><span class="t when1">${p.at ? ago(Date.now() - p.at) : ''}</span>${btn('room', tr`프로젝트 만들기`, { v: p.p })}`));
}

// ---- 누른 것
let making = () => {}; export const onRoom = f => { making = f; };
const wait = (k, text) => { C.wait.set(k, text); redraw(); };
export async function press(b) {
  const { care: c, v } = b.dataset, J = C.junk?.list ?? [], pool = () => [...(D.folder?.list ?? []), ...(D.large?.list ?? []), ...(D.twins?.list.flatMap(g => g.list) ?? [])], picked = () => [...C.pick].map(p => pool().find(f => f.p === p)).filter(Boolean); if (b.classList.contains('off')) return;
  switch (c) {
    case 'look': post('look'); return; case 'enough': post('enough', { id: v }); return; case 'no': post('no', { id: v }); return;
    case 'opt': { const on = b.dataset.on === '1'; if (v === 'stay') { wait('staystay', ''); post('stay', { on }); return; } if (v === 'junk' && on && !await sure({ title: tr`캐시를 자동으로 정리할까요?`, body: tr`${big(D.keep.much)} 넘게 쌓이면 묻지 않고 지웁니다. 설치 파일, 휴지통, 코드 폴더는 제외합니다.`, go: tr`켜기` })) return; post('opt', { id: v, on }); return; }
    case 'yes': {
      const s = wishes().find(x => x.key === v), P = s?.plan; if (!P?.op) return; const L = onOf(s); if (P.picks.length && !L.length) return;
      if (P.op === 'bin' && !await sure({ title: tr`휴지통의 파일 ${L.length}개를 지울까요?`, list: L.map(p => [p.name, big(p.size)]), body: tr`휴지통에서 지우면 되돌릴 수 없습니다.`, go: tr`지우기`, bad: true })) return;
      if (P.op === 'quit' && L.length > 1 && !await sure({ title: tr`${L.length}개를 끌까요?`, list: L.map(p => [p.name, big(p.size)]), body: P.then, go: tr`끄기` })) return;
      wait(`yes${v}`, tr`진행 중`); post('yes', { id: v, list: L.map(p => p.id) }); return;
    }
    case 'deed': C.deed = C.deed === v ? '' : v; if (C.deed) post('plan', { id: v }); break;
    case 'opt5': { const s = wishes().find(x => v.startsWith(`${x.key}|`)); if (!s) return; const id = v.slice(s.key.length + 1), c = new Set(onOf(s).map(p => p.id)); c.has(id) ? c.delete(id) : c.add(id); C.deeds.set(s.key, c); break; }
    case 'all5': { const s = wishes().find(x => x.key === v); if (!s) return; const l = s.plan.picks.filter(p => !['wait', 'on'].includes(p.state)), on = onOf(s).length === l.length; C.deeds.set(v, new Set(on ? [] : l.map(p => p.id))); break; }
    case 'drive': C.drive = v; C.pick.clear(); delete D.folder; delete D.large; delete D.twins; delete D.bin; ask(); break;
    case 'scan': post('scan', { drive: v }); break; case 'halt': post('halt', { drive: v }); break;
    case 'way': C.way = v; C.pick.clear(); ask(); break; case 'in': post('folder', { drive: C.drive, p: v }); break; case 'reveal': post('reveal', { p: v }); break; case 'settings': post('settings', { at: v }); break;
    case 'open': C.open.has(v) ? C.open.delete(v) : C.open.add(v); break; case 'pick': C.pick.has(v) ? C.pick.delete(v) : C.pick.add(v); break; case 'unpick': C.pick.clear(); break; case 'bin': C.open.has('bin') ? C.open.delete('bin') : C.open.add('bin'); ask(); break;
    case 'jon': { const j = J.find(x => x.id === v), on = chosen(j); on ? (C.on.delete(v), C.off.add(v)) : (C.off.delete(v), C.on.add(v)); break; }
    case 'jone': { const i = v.indexOf('|'), id = v.slice(0, i), p = v.slice(i + 1), j = J.find(x => x.id === id), s = C.only[id] ??= new Set(j.items.map(x => x.p)); s.has(p) ? s.delete(p) : s.add(p); if (s.size) { C.on.add(id); C.off.delete(id); } break; }
    case 'clean': { const l = J.filter(chosen), only = Object.fromEntries(l.filter(j => C.only[j.id]).map(j => [j.id, [...C.only[j.id]]])); if (!await sure({ title: tr`${big(l.reduce((n, j) => n + part1(j), 0))} 정리할까요?`, list: l.map(j => [j.name, big(part1(j))]), body: l.some(j => j.trash) ? tr`설치 파일은 휴지통으로 보내고, 나머지는 휴지통을 거치지 않고 지웁니다.` : tr`휴지통을 거치지 않고 지웁니다.`, go: tr`정리` })) return; wait('clean', tr`정리하는 중`); post('clean', { ids: l.map(j => j.id), only }); return; }
    case 'trash': case 'twin': { const l = picked(); if (!l.length || !await sure({ title: tr`${l.length}개를 휴지통으로 보낼까요?`, list: l.map(f => [f.p, big(f.size)]), body: tr`‘요약’의 기록에서 되돌릴 수 있습니다.`, go: tr`보내기` })) return; wait(c, tr`보내는 중`); post(c, { list: l.map(f => f.p) }); return; }
    case 'auto': for (const g of D.twins?.list ?? []) for (const f of g.list.slice(1)) C.pick.add(f.p); break; case 'twins': C.say = '0%'; post('twins', { drive: C.drive }); break;
    case 'empty': { const d = D.drives.find(x => x.id === C.drive); if (!await sure({ title: tr`${d.id === '/' ? '' : `${d.id} `}휴지통을 비울까요?`, body: tr`${d.num < 0 ? tr`모든 파일이` : tr`${d.num.toLocaleString(place)}개, ${big(d.bin)}가`} 영구 삭제됩니다.`, go: tr`영구 삭제`, bad: true })) return; wait('empty', tr`비우는 중`); post('empty', { drive: C.drive }); return; }
    case 'app': C.app = v; begin('apps'); break; case 'serve': wait(`serve${v}`, ''); post('service', { id: v, how: b.dataset.on }); return; case 'task': wait(`serve${v}`, ''); post('task', { id: v, on: b.dataset.on === '1' }); return;
    case 'fsort': C.fs = v; look1(); break; case 'fopen': call('file', { op: 'open', p: v }); return; case 'fshow': call('file', { op: 'show', p: v }); return; case 'fcopy': case 'ip': navigator.clipboard.writeText(v).then(() => note(tr`복사됨`), () => note(tr`복사하지 못했습니다.`)); return;
    case 'fsend': C.give = v; document.querySelector('#head [data-pc=net]')?.click(); return; case 'ungive': C.give = ''; break; case 'give': call('net', { op: 'send', to: v ?? '', ...(C.give ? { files: [C.give] } : { pick: true }) }); C.give = ''; break; case 'turn': wait('turn', ''); call('net', { op: 'turn', on: b.dataset.on === '1' }); return;
    case 'how': C.how = v; break; case 'after': call('power', { how: C.how ?? 'off', at: Date.now() + v * 60_000 }); return; case 'unpower': call('power', {}); return; case 'power': { const [h, n] = C.at1.split(':'), d = new Date(); d.setHours(h, n, 0, 0); if (d <= Date.now()) d.setDate(d.getDate() + 1); call('power', { how: C.how ?? 'off', at: +d }); return; } case 'order': C.order = v; break; case 'start': wait(`start${v}`, ''); post('start', { id: v, on: b.dataset.on === '1' }); return; case 'news': wait('news', tr`확인 중`); post('news', { again: true }); return;
    case 'up': C.up.has(v) ? C.up.delete(v) : C.up.add(v); break; case 'unup': C.up.clear(); break; case 'upall': { const L = free().filter(a => a.kind === v), on = L.every(a => C.up.has(a.id)); for (const a of L) on ? C.up.delete(a.id) : C.up.add(a.id); break; }
    case 'renew': return renew(free().filter(a => a.id === v)); case 'renews': return renew(free().filter(a => C.up.has(a.id))); case 'kit': return renew(D.tools.filter(t => t.kind === v && t.on).map(upOf).filter(a => a && free().includes(a))); case 'unrenew': post('unrenew', { id: v }); return;
    case 'copy': navigator.clipboard.writeText(D.spec.rows.map(x => `${x.name}: ${x.list.map(([a, b]) => (b ? `${a} (${b})` : a)).join(' / ')}`).join('\n')).then(() => note(tr`복사됨`), () => note(tr`복사하지 못했습니다.`)); return;
    case 'cut': { const a = D.apps.find(x => x.id === v); if (!await sure({ title: tr`${josa(a.name, '을/를')} 제거할까요?`, body: v.startsWith('s|') ? tr`확인 창 없이 바로 제거됩니다.` : v.startsWith('/') ? tr`앱을 휴지통으로 보냅니다.` : tr`이 프로그램의 제거 창을 엽니다.`, go: tr`제거`, bad: true })) return; wait(`cut${v}`, tr`제거 중`); post('cut', { id: v }); return; }
    case 'get': wait(`get${v}`, tr`설치 중`); post('get', { id: v }); return; case 'undo': wait(`undo${v}`, tr`되돌리는 중`); post('undo', { id: v }); return; case 'room': making(v); return;
    default: return false;
  }
  redraw();
}
export function typing(e) { if ('fq' in e.dataset) { C.fq = e.value; look1(); } if ('at1' in e.dataset) { C.at1 = e.value; const b = e.closest('.ar').querySelector('[data-care=power]'); if (b) b.disabled = !e.value; } if (e.dataset.serve && e.tagName === 'SELECT') { C.wait.set(`serve${e.dataset.serve}`, ''); post('service', { id: e.dataset.serve, how: e.value }); redraw(); } if ('q' in e.dataset) { C.q = e.value; redraw(); } }
export const news1 = () => (D.news?.list ?? []).filter(a => a.state !== 'done').length;
