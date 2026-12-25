// 요약, 저장 공간, 프로그램. 지우거나 끄는 일은 무엇을 하는지 보이고 확인받은 뒤에만 보낸다.
import { ic } from './ui.js';
import { esc, josa } from './words.js';
import { el, put, rows, big, ago, tip, hm } from './draw.js';

const C = { drive: '', way: 'junk', app: 'all', q: '', order: 'size', off: new Set(), on: new Set(), only: {}, open: new Set(), pick: new Set(), up: new Set(), wait: new Map(), junk: null, say: '' }, D = {};
let post = () => {}, note = () => {}, redraw = () => {}, ports = () => {};
export function wire(send, toast, draw, servers) { ports = servers; post = (op, m = {}) => send('care', { op, ...m }); note = toast; redraw = draw; }
const pic = (p, alt = 'app') => (p ? `<img class="pic" src="/icon/${p}.png" alt="" loading="lazy">` : `<span class="pic no">${ic(alt)}</span>`), attr = o => Object.entries(o).map(([k, v]) => ` data-${k === 'c' ? 'care' : k}="${esc(String(v))}"`).join('');
const btn = (c, text, o = {}, cls = '') => `<button type="button" class="btn ${cls}"${attr({ c, ...o })}${C.wait.has(`${c}${o.v ?? ''}`) ? ' disabled' : ''}>${C.wait.get(`${c}${o.v ?? ''}`) ?? text}</button>`;
const seg = (c, now, list) => `<div class="seg" role="group">${list.map(([k, n]) => `<button type="button"${attr({ c, v: k })} aria-pressed="${k === now}">${n}</button>`).join('')}</div>`;
const box = (c, v, on, label) => `<button type="button" class="tick" role="checkbox" aria-checked="${on}" aria-label="${esc(label)}"${attr({ c, v })}>${on ? ic('check') : ''}</button>`;
export { pic };

// ---- 확인 창. 무엇이 어떻게 되는지 적고, 누른 답을 돌려준다.
export function sure({ title, body = '', list = [], go, bad }) {
  const d = document.querySelector('#sure'); d.innerHTML = `<h3>${esc(title)}</h3>${list.length ? `<ul>${list.slice(0, 8).map(l => `<li><span>${esc(l[0])}</span><b>${esc(l[1] ?? '')}</b></li>`).join('')}${list.length > 8 ? `<li><span>그 밖에 ${list.length - 8}개</span></li>` : ''}</ul>` : ''}${body ? `<p>${esc(body)}</p>` : ''}<div class="foot"><button type="button" class="btn" value="">취소</button><button type="button" class="btn ${bad ? 'bad' : 'pri'}" value="1">${esc(go)}</button></div>`;
  return new Promise(r => { const end = v => { d.onclose = null; d.close(); r(v); }; d.onclose = () => r(false); d.onclick = e => { const b = e.target.closest('button'); if (b) end(!!b.value); else if (e.target === d) end(false); }; d.showModal(); d.querySelector('.foot button').focus(); });
}

// ---- 서버의 답
export function take(m) {
  const done = k => C.wait.delete(k);
  switch (m.t) {
    case 'drives': D.drives = m.list; D.full = m.full; C.drive = m.list.some(d => d.id === C.drive) ? C.drive : m.list[0]?.id ?? ''; if (!D.folder && m.list.find(d => d.id === C.drive)?.scan) enter(); break;
    case 'scanning': { const d = D.drives?.find(x => x.id === m.drive); if (d) d.scanning = { files: m.files, bytes: m.bytes }; break; }
    case 'scanned': { const d = D.drives?.find(x => x.id === m.drive); if (d) d.scanning = null; if (m.ok) { note('검사 완료'); delete D.folder; delete D.large; delete D.twins; delete D.projects; C.junk = null; if (m.drive === C.drive) { enter(); ask(); } } break; }
    case 'folder': D.folder = m; break; case 'large': D.large = m; break; case 'twins': D.twins = m; C.say = ''; break; case 'twinning': C.say = `${Math.round(m.n * 100)}%`; break; case 'bin': D.bin = m; break;
    case 'junk1': (C.junk ??= { list: [], busy: true }); C.junk.list = [...C.junk.list.filter(j => j.id !== m.x.id), m.x].sort((a, b) => b.size - a.size); break;
    case 'junk': C.junk = { list: m.list, at: m.at }; break;
    case 'cleaning': C.say = `${m.name} ${big(m.size)}`; break;
    case 'cleaned': C.say = ''; done('clean'); done('empty'); C.junk = null; delete D.bin; delete D.large; if (m.did) note(`${big(m.did.size)} 정리됨${m.did.kept ? `. 사용 중인 파일 ${m.did.kept.toLocaleString()}개 제외` : ''}`); post('drives'); refresh(); break;
    case 'trashed': done('trash'); done('twin'); C.pick.clear(); { const bad = m.no.length ? `${m.no.length}개 실패: ${m.no[0].why}` : ''; if (m.did) note(`${m.did.name} 휴지통으로 보냄${bad ? `. ${bad}` : ''}`, () => post('undo', { id: m.did.id })); else note(bad || '보낸 파일이 없습니다.'); } delete D.large; delete D.twins; post('drives'); refresh(); break;
    case 'apps': D.apps = m.list; if (!m.more) post('starts'); break; case 'starts': D.starts = m.list; break; case 'news': D.news = m; done('news'); for (const k of [...C.up]) if (!free().some(a => a.id === k)) C.up.delete(k); break; case 'tools': D.tools = m.list; break; case 'projects': D.projects = m; break; case 'did': D.did = m.list; break;
    case 'started': done(`start${m.id}`); if (!m.ok) note(m.why || '바꾸지 못했습니다.'); post('starts'); break;
    case 'cut': done(`cut${m.id}`); note(m.ok ? (m.done ? '제거됨' : '제거 창을 열었습니다.') : m.why || '제거하지 못했습니다.'); if (m.done) post('apps'); break;
    case 'renewed': if (!m.off) note(`${D.news?.list.find(a => a.id === m.id)?.name ?? ''} ${m.ok ? '업데이트됨' : '업데이트 실패'}`.trim()); if (m.ok) { post('tools'); post('apps'); } break; case 'got': done(`get${m.id}`); note(m.ok ? '설치됨' : m.why || '설치하지 못했습니다.'); if (m.ok) post('tools'); break; case 'spec': D.spec = m; break;
    case 'undid': done(`undo${m.id}`); note(m.why || '되돌림'); post('drives'); refresh(); if (D.starts) post('starts'); break;
    case 'keep': if (D.keep && D.keep.gain.n !== m.gain.n) post('did'); D.keep = m; break;
    case 'kept': C.say = ''; for (const k of [...C.wait.keys()]) if (/^(yes|stay)/.test(k)) done(k); note(m.ok ? m.text || '완료' : m.why || '실행하지 못했습니다.'); break;
    case 'cared': C.wait.clear(); C.say = ''; note(m.why); break;
    default: return false;
  }
  redraw(); return true;
}
const enter = p => post('folder', { drive: C.drive, p: p ?? '' });
function refresh() { if (C.way === 'folder') enter(D.folder?.p); else if (C.way === 'large') post('large', { drive: C.drive }); else if (C.way === 'junk') ask(); }
function ask() { if (C.way === 'junk') { if (!C.junk) { C.junk = { list: [], busy: true }; post('junk'); } if (C.open.has('bin') && !D.bin) post('bin', { drive: C.drive }); } if (C.way === 'folder' && !D.folder) enter(); if (C.way === 'large' && !D.large) post('large', { drive: C.drive }); }
export function begin(tab) { if (tab === 'keep') { post('keep'); post('did'); if (!D.spec) post('spec'); if (!D.drives) post('drives'); } if (tab === 'disk') { post('drives'); ask(); } if (tab === 'apps') { if (!D.starts) post('starts'); if (!D.apps) post('apps'); post('news'); } if (tab === 'dev') { post('news'); if (!D.tools) post('tools'); if (!D.projects) { post('drives'); post('projects'); } } }

// ---- 요약. 지금 상태, 제안, 비운 용량, 기록.
const DOES = { clean: '정리', quit: '끄기', slow: '속도 낮추기', off: '사용 안 함', mode: '켜기' };
export function keep(v, now) {
  if (!v.firstChild) v.append(el('div', 'nows'), el('section', 'wish', '<div class="sumup"></div><div class="al"></div>'), el('section', 'gain'), el('section', 'spec'), el('section', 'logs', '<h3>기록</h3><div class="al"></div><div class="dock"></div>'), el('section', 'opts', '<h3>설정</h3><div class="al"></div>')); const H = D.spec?.brief ?? {}; const K = D.keep, main = (D.drives ?? []).filter(d => d.total && (d.model || d.kind)).slice(0, 2);
  put(v.children[0], [['use', '프로세서', now ? `${Math.round(now.point[2])}%` : '…', '', now?.point[2] ?? 0, H.cpu], ['use', '메모리', now ? big(now.point[4] * 1048576) : '…', now ? ` / ${big(now.total * 1048576)}` : '', now ? now.point[4] / now.total * 100 : 0, H.mem], (!now || now.room || now.point[6]) && ['use', '그래픽', now ? `${Math.round(now.point[6])}%` : '…', '', now?.point[6] ?? 0, H.gpu], ...main.map(d => ['disk', d.id[0] === '/' ? d.name : `${d.id} 드라이브`, big(d.free), ' 남음', (1 - d.free / d.total) * 100, `${d.kind ? `${d.kind} ` : ''}${big(d.total)}`])].filter(Boolean).map(([t, n, a, b, w, hw]) => `<button type="button" data-pc="${t}"><span>${esc(n)}</span><b>${a}<small>${b}</small></b><span class="gauge"><i${w >= 90 ? ' class="hot"' : ''} style="width:${Math.max(1, Math.min(100, w))}%"></i></span><em>${esc(hw ?? '')}</em></button>`).join('')); v.children[0].dataset.n = v.children[0].childElementCount;
  if (!K) return; const [head, list] = v.children[1].children;
  put(head, `<p><b>${K.list.length ? `제안 ${K.list.length}개` : K.looked || K.state ? '제안 없음' : '검사 전'}</b> <span>${K.state ? '검사 중' : K.looked ? just(K.looked) : ''}</span></p><button type="button" class="btn${K.state ? ' off' : ''}"${attr({ c: 'look' })}>검사</button>`);
  rows(list, K.list.map(s => ({ key: s.key, s })), () => el('div', 'ar wr'), (e, { s }) => { e.classList.toggle('grave', !!s.urgent); put(e, `${pic(s.pic, { disk: 'folder', junk: 'trash', news: 'redo', work: 'code', start: 'app', ai: 'spark' }[s.kind] ?? 'desk')}<div class="tx"><b>${esc(s.title)}</b><span>${esc(C.wait.has(`yes${s.key}`) && C.say ? C.say : s.why)}</span></div><div class="deeds">${s.look && s.look.pc ? `<button type="button" class="btn"${attr({ c: 'see', v: s.key })}>보기</button>` : ''}${s.act ? btn('yes', DOES[s.act.op], { v: s.key }, 'pri') : ''}<button type="button" class="icon"${attr({ c: 'no', v: s.key })} aria-label="숨기기" title="숨기기">${ic('x')}</button></div>`); });
  gain(v.children[2], K.gain); spec(v.children[3]); did(v.children[4]); opts(v.children[5].lastChild);
}
// 비운 용량. 날마다 비운 만큼 앞날 위에 얹어, 갈수록 높아진다.
let was = 0, climb = 0;
function gain(e, G) {
  if (!e.firstChild) { e.append(el('div', 'sum2'), el('div', 'heapup')); was = G.size; } const D = Object.entries(G.days).sort(), t0 = D.length ? Date.parse(D[0][0]) : 0, now = new Date().toLocaleDateString('sv'), n = D.length ? Math.round((Date.parse(now) - t0) / 86400e3) + 1 : 0, week = Math.max(1, Math.ceil(n / 60)), cols = Math.max(14, Math.ceil(n / week)), month = D.filter(([k]) => k.slice(0, 7) === now.slice(0, 7)).reduce((q, [, x]) => q + x[0], 0);
  put(e.firstChild, `<h3>지금까지 비운 용량</h3><b data-climb>${G.size ? big(G.size) : '0GB'}</b><dl>${[G.size > month && ['이번 달', big(month)], ['실행한 작업', `${G.n.toLocaleString()}개`], G.auto && ['자동 실행', `${G.auto.toLocaleString()}개`]].filter(Boolean).map(([k, x]) => `<div><dt>${k}</dt><dd>${x}</dd></div>`).join('')}</dl>`);
  if (G.size > was) { const from = was, to = G.size, at = performance.now(), b = e.querySelector('[data-climb]'); was = to; cancelAnimationFrame(climb); if (!matchMedia('(prefers-reduced-motion: reduce)').matches) { const go = t => { const p = Math.min(1, (t - at) / 900), q = 1 - (1 - p) ** 3; b.textContent = big(from + (to - from) * q); if (p < 1) climb = requestAnimationFrame(go); }; climb = requestAnimationFrame(go); } } else was = G.size;
  const B = Array.from({ length: cols }, () => 0); for (const [k, [size]] of D) { const i = Math.floor((Date.parse(k) - t0) / 86400e3 / week); if (i in B) B[i] += size; } let sum = 0; const max = Math.max(1, G.size), day = i => { const d = new Date(t0 + i * week * 86400e3); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`; };
  put(e.lastChild, G.size ? `<div class="tower">${B.map((size, i) => { const low = sum; sum += size; const past = i * week < n; return `<i${past ? ` data-tip="${day(i)}${week > 1 ? '부터' : ''} ${size ? `${big(size)}, ` : ''}합계 ${big(sum)}"` : ''}>${past ? `<s style="height:${low / max * 100}%"></s>${size ? `<u style="height:max(3px, ${size / max * 100}%)"></u>` : ''}` : ''}</i>`; }).join('')}</div><p><span>${day(0)}</span><span>${n > 1 ? '오늘' : ''}</span></p>` : ''); e.classList.toggle('bare', !G.size);
}
// 앱이 이 컴퓨터에서 한 것
const DID = { clean: '정리', trash: '휴지통으로 이동', empty: '비움', quit: '끔', slow: '속도 낮춤', fast: '원래 속도로', cut: '제거', on: '시작 프로그램 켬', off: '시작 프로그램 끔', renew: '업데이트', get: '설치', stop: '서버 끔' };
function did(e) {
  const L = D.did ?? [], n = C.open.has('did') ? L.length : 5; e.hidden = !L.length; const now = new Date().toDateString();
  rows(e.children[1], L.slice(0, n).map(l => ({ key: l.id, l })), () => el('div', 'ar'), (x, { l }) => { const d = new Date(l.at); put(x, `<span class="t tm">${d.toDateString() === now ? '' : `${d.getMonth() + 1}월 ${d.getDate()}일 `}${hm(l.at)}</span><div class="tx"><b>${esc(l.name)}</b><span>${[`${DID[l.what] ?? ''}${l.auto ? ' (자동)' : ''}`, l.more && esc(l.more), l.kept && `사용 중인 파일 ${l.kept.toLocaleString()}개 제외`].filter(Boolean).join(', ')}</span></div><span class="sz2">${l.size ? big(l.size) : ''}</span>${l.undone ? '<span class="t">되돌림</span>' : l.back ? btn('undo', '되돌리기', { v: l.id }) : ''}`); });
  put(e.lastChild, L.length > 5 ? `<button type="button" class="txt"${attr({ c: 'open', v: 'did' })}>${n > 5 ? '접기' : `${L.length - 5}개 더 보기`}</button>` : '');
}
// 사양
function spec(e) {
  const m = D.spec; e.hidden = !m; if (!m) return;
  put(e, `<div class="sumup"><h3>사양</h3>${btn('copy', '복사')}</div><dl>${m.rows.map(r => `<div><dt>${r.name}</dt><dd>${r.list.map(([a, b]) => `<p><b>${esc(a)}</b>${b ? `<span>${esc(b)}</span>` : ''}</p>`).join('')}</dd></div>`).join('')}</dl>`);
}
// 설정
const OPTS = [['stay', '항상 실행', '컴퓨터를 켤 때 함께 실행되고, 창을 닫아도 꺼지지 않습니다.'], ['tell', '제안 알림', '새 제안이 있으면 알림으로 보냅니다. 하루 최대 4번입니다.'], ['junk', '캐시 자동 정리', '다시 만들어지는 파일만 지웁니다.'], ['busy', '무거운 프로그램 자동으로 속도 낮추기', '10분 넘게 뒤에서 프로세서를 많이 쓰는 프로그램만 낮춥니다. 앞으로 꺼내면 되돌립니다.'], ['ai', 'AI 제안', '하루 한 번 사양, 프로그램 이름과 크기를 AI로 보냅니다.']];
function opts(e) { rows(e, OPTS.map(([k, n, t]) => ({ key: k, n, t, on: D.keep.opts[k] })), () => el('div', 'ar wr'), (x, o) => put(x, `<div class="tx"><b>${o.n}</b><span>${o.t}</span></div><button type="button" class="sw" role="switch" aria-checked="${o.on}" aria-label="${o.n}"${attr({ c: 'opt', v: o.key, on: o.on ? '' : 1 })}${C.wait.has(`stay${o.key}`) ? ' disabled' : ''}><i></i></button>`)); }
export const wishes = () => D.keep?.list ?? [];
export const first = m => { if (m) D.keep = m; };
// 제안이 가리키는 화면으로
export function aim(l) { // 볼 탭을 돌려준다
  if (l.drive) C.drive = l.drive; if (l.pc === 'disk' && l.way) { if (l.way === 'bin') C.open.add('bin'); C.way = l.way === 'bin' ? 'junk' : l.way; delete D.folder; if (l.way === 'folder') post('folder', { drive: C.drive, p: l.p ?? '' }); } if (l.pc === 'apps' && l.way === 'dev') return 'dev'; if (l.pc === 'apps' && l.way) C.app = l.way; return l.pc; }

// ---- 저장 공간
const WAYS = [['junk', '정리'], ['folder', '폴더'], ['large', '큰 파일'], ['twins', '중복 파일']];
export function disk(v) {
  if (!v.firstChild) v.append(el('div', 'drives'), el('div', 'bar3'), el('div', 'way'));
  if (!D.drives) return put(v.firstChild, '<p class="wait">읽는 중</p>'); if (v.firstChild._h) { v.firstChild._h = ''; v.firstChild.innerHTML = ''; }
  rows(v.children[0], D.drives.map(d => ({ key: d.id, d })), () => el('div', 'drv'), (e, { d }) => {
    const used = d.total - d.free, full = used / d.total, s = d.scanning, now = Date.now(); e.className = `drv${d.id === C.drive ? ' on' : ''}`;
    put(e, `<button type="button" class="hit"${attr({ c: 'drive', v: d.id })} aria-pressed="${d.id === C.drive}"><h3>${esc(d.name)}${d.id[0] === '/' ? '' : ` <span>${esc(d.id)}</span>`}</h3><p class="${full > .9 ? 'hot' : ''}"><b>${big(d.free)}</b> 남음 <span>/ ${big(d.total)}</span></p></button><div class="gauge" role="img" aria-label="${Math.round(full * 100)}% 사용"><i style="width:${full * 100}%"${full > .9 ? ' class="hot"' : ''}></i></div><p class="foot1"><span>${[d.kind, d.health && `디스크 ${d.health}`].filter(Boolean).join(', ')}</span>${s ? `<span>${s.files.toLocaleString()}개, ${big(s.bytes)}</span><button type="button" class="txt"${attr({ c: 'halt', v: d.id })}>중지</button>` : `<span>${d.scan ? `${ago(now - d.scan)} 검사` : ''}</span><button type="button" class="txt"${attr({ c: 'scan', v: d.id })}>${d.scan ? '다시 검사' : '폴더 검사'}</button>`}</p>`);
  });
  const d = D.drives.find(x => x.id === C.drive); if (!d) return; put(v.children[1], `${seg('way', C.way, WAYS)}${D.full ? '' : `<span class="t">전체 디스크 접근 권한이 없어 일부 폴더가 빠집니다.</span><button type="button" class="txt"${attr({ c: 'settings', v: 'full' })}>설정 열기</button>`}`); const W = v.children[2]; if (W.dataset.way !== C.way) { W.dataset.way = C.way; W._h = ''; W.innerHTML = ''; W._made = null; }
  ({ junk, folder, large, twins })[C.way](W, d);
}
const need = (W, d) => { if (d.scan) return false; W._made = null; put(W, d.scanning ? `<p class="wait">폴더 검사 중, ${d.scanning.files.toLocaleString()}개</p>` : `<p class="wait">${btn('scan', '폴더 검사', { v: d.id }, 'pri')}</p>`); return true; };
const frame = (W, ...kids) => { if (!W._made) { W._h = ''; W.replaceChildren(...kids.map(c => el('div', c))); W._made = true; } return W.children; };

const chosen = j => (C.on.has(j.id) || (j.on && !C.off.has(j.id))) && !j.stuck, part1 = j => { const o = C.only[j.id]; return !j.items || !o ? j.size : j.items.filter(i => o.has(i.p)).reduce((n, i) => n + i.size, 0); };
function junk(W, d) {
  const [head, body, can, foot] = frame(W, 'sumup', 'jl', 'jl', 'foot2'), J = C.junk?.list ?? [], on = J.filter(chosen), sum = on.reduce((n, j) => n + part1(j), 0), going = C.wait.has('clean');
  put(head, !J.length ? `<p><b>${C.junk?.busy ? '찾는 중' : '정리할 파일 없음'}</b></p>` : `<p><b>${big(sum)}</b> <span>${going ? esc(C.say) || '정리하는 중' : `${on.length}개 선택${C.junk?.busy ? ', 찾는 중' : ''}`}</span></p>${btn('clean', '정리', {}, `pri${sum && !going ? '' : ' off'}`)}`);
  if (!J.length) body.innerHTML = ''; else { const top = J[0].size;
    rows(body, J.map(j => ({ key: j.id, j })), () => el('div', 'jr'), (e, { j }) => { const o = C.only[j.id], open = C.open.has(j.id); put(e, `<div class="jm">${j.stuck ? '<span class="tick none"></span>' : box('jon', j.id, chosen(j), j.name)}<div class="tx"><b>${esc(j.name)}</b><span>${j.stuck ? '실행 중이라 제외됩니다.' : esc(j.note)}</span></div>${j.items ? `<button type="button" class="txt"${attr({ c: 'open', v: j.id })} aria-expanded="${open}">${j.items.length}개 ${open ? '접기' : '보기'}</button>` : ''}<div class="sz"><b>${big(j.size)}</b><i style="width:${Math.max(2, (j.size / top) * 100)}%"></i></div></div>${open && j.items ? `<div class="sub1">${j.items.map(i => `<div>${box('jone', `${j.id}|${i.p}`, !o || o.has(i.p), i.name)}<span title="${esc(i.p)}">${esc(i.name)}</span>${i.at ? `<span class="t">${ago(Date.now() - i.at)}</span>` : ''}<b>${big(i.size)}</b></div>`).join('')}</div>` : ''}`); }); }
  // 휴지통. 비우기 전에 무엇이 들었는지 볼 수 있다.
  const open = C.open.has('bin'), m = D.bin?.drive === d.id ? D.bin : null; put(can, d.num ? `<div class="jr"><div class="jm"><span class="tick none">${ic('trash')}</span><div class="tx"><b>${d.id[0] === '/' ? '' : `${esc(d.id)} `}휴지통</b><span>${d.num < 0 ? '권한이 없어 크기를 읽지 못했습니다.' : `${d.num.toLocaleString()}개`}</span></div>${d.num > 0 ? `<button type="button" class="txt"${attr({ c: 'bin' })} aria-expanded="${open}">${open ? '접기' : '보기'}</button>` : ''}${btn('empty', '비우기')}<div class="sz"><b>${d.num < 0 ? '' : big(d.bin)}</b></div></div>${open ? `<div class="sub1">${m ? m.list.slice(0, 100).map(f => `<div><span title="${esc(f.from)}">${esc(f.name)}</span><span class="t">${esc(f.dir)}, ${ago(Date.now() - f.at)}</span><b>${big(f.size)}</b></div>`).join('') : '<div><span>읽는 중</span></div>'}</div>` : ''}</div>` : '');
  put(foot, D.drives && /Win/.test(navigator.platform) ? `<span>윈도우 업데이트 파일은 윈도우 설정에서 지웁니다.</span><button type="button" class="txt"${attr({ c: 'settings', v: 'disk' })}>설정 열기</button>` : '');
}

// 칸 나누기. 되도록 정사각형에 가깝게 놓는다.
function squares(list, w, h) {
  const total = list.reduce((n, x) => n + x.size, 0) || 1, out = []; let x = 0, y = 0, W = w, H = h, left = list.map(i => ({ i, a: (i.size / total) * w * h })), row = [];
  const worst = (r, s) => { const t = r.reduce((n, q) => n + q.a, 0), hi = Math.max(...r.map(q => q.a)), lo = Math.min(...r.map(q => q.a)); return Math.max((s * s * hi) / (t * t), (t * t) / (s * s * lo)); };
  const lay = () => { const t = row.reduce((n, q) => n + q.a, 0), wide = W >= H, s = t / (wide ? H : W); let p = 0; for (const q of row) { const l = q.a / s; out.push({ i: q.i, x: wide ? x : x + p, y: wide ? y + p : y, w: wide ? s : l, h: wide ? l : s }); p += l; } if (wide) { x += s; W -= s; } else { y += s; H -= s; } row = []; };
  while (left.length) { const s = Math.min(W, H); if (s < 2) break; if (!row.length || worst([...row, left[0]], s) <= worst(row, s)) row.push(left.shift()); else lay(); } if (row.length) lay(); return out;
}
const line = (f, top, extra = '') => `${f.held || f.shut ? '<span class="tick none"></span>' : box('pick', f.p, C.pick.has(f.p), f.name)}<span class="gl">${ic(f.file ? 'file' : 'folder')}</span>${f.file ? `<span class="nm1" title="${esc(f.p)}">${esc(f.name)}</span>` : `<button type="button" class="nm1" title="${esc(f.p)}"${attr({ c: 'in', v: f.p })}>${esc(f.name)}</button>`}<span class="t">${extra || (f.shut ? '읽을 수 없음' : f.held || (f.at ? ago(Date.now() - f.at) : ''))}</span><button type="button" class="txt"${attr({ c: 'reveal', v: f.p })}>열기</button><div class="sz"><b>${big(f.size)}</b><i style="width:${Math.max(1, (f.size / top) * 100)}%"></i></div>`;
const tray = (list, c = 'trash') => { const p = list.filter(f => C.pick.has(f.p)); return p.length ? `<div class="tray"><span><b>${p.length}개, ${big(p.reduce((n, f) => n + f.size, 0))}</b></span><button type="button" class="txt"${attr({ c: 'unpick' })}>선택 취소</button>${btn(c, '휴지통으로 보내기', {}, 'pri')}</div>` : ''; };
function folder(W, d) {
  if (need(W, d)) return; const [head, map, list, foot] = frame(W, 'crumb', 'map', 'fl', 'dock'), m = D.folder; if (!m || m.drive !== d.id) return put(head, '<span class="t">읽는 중</span>');
  put(head, `${m.up.map((u, i) => (i === m.up.length - 1 ? `<b>${esc(u.name)}</b>` : `<button type="button"${attr({ c: 'in', v: u.p })}>${esc(u.name)}</button>${ic('right')}`)).join('')}<span class="t">${big(m.size)}</span>`);
  const w = map.clientWidth, h = map.clientHeight, all = [...m.list.filter(f => f.size > 0), ...(m.rest > 0 ? [{ p: '…', name: '기타', size: m.rest, rest: true }] : [])], sign = `${m.p}|${m.size}|${w}x${h}|${all.length}`;
  if (w && h && map._s !== sign) { map._s = sign; const minor = m.size * .0015, main = all.filter(f => f.size > minor), dust = all.filter(f => f.size <= minor).reduce((n, f) => n + f.size, 0), cells = squares([...main, ...(dust ? [{ p: '..', name: '기타', size: dust, rest: true }] : [])].sort((a, b) => b.size - a.size), w, h);
    map.innerHTML = cells.map(({ i: f, x, y, w: cw, h: ch }) => `<${f.file || f.rest ? 'span' : 'button type="button"'} class="cl${f.rest ? ' rest' : f.held ? ' sys' : f.file ? ' f' : ''}"${f.file || f.rest ? '' : attr({ c: 'in', v: f.p })} data-tip="${esc(`${f.name} ${big(f.size)}`)}" style="left:${x}px;top:${y}px;width:${Math.max(0, cw - 2)}px;height:${Math.max(0, ch - 2)}px">${cw > 58 && ch > 26 ? `<b>${esc(f.name)}</b>${ch > 46 ? `<small>${big(f.size)}</small>` : ''}` : ''}</${f.file || f.rest ? 'span' : 'button'}>`).join(''); }
  const top = m.list[0]?.size || 1; rows(list, m.list.slice(0, C.open.has(`f${m.p}`) ? 200 : 14).map(f => ({ key: f.p, f })), () => el('div', 'fr'), (e, { f }) => put(e, line(f, top)));
  put(foot, `${m.list.length > 14 && !C.open.has(`f${m.p}`) ? `<button type="button" class="txt"${attr({ c: 'open', v: `f${m.p}` })}>${m.list.length - 14}개 더 보기</button>` : ''}${tray(m.list)}`);
}
function large(W, d) { if (need(W, d)) return; const [list, foot] = frame(W, 'fl', 'dock'), m = D.large; if (!m || m.drive !== d.id) return put(foot, '<p class="wait">읽는 중</p>'); const top = m.list[0]?.size || 1, n = C.open.has('large') ? 300 : 30; rows(list, m.list.slice(0, n).map(f => ({ key: f.p, f })), () => el('div', 'fr'), (e, { f }) => put(e, line(f, top, esc(f.held ? `${f.dir}` : `${f.dir}, ${ago(Date.now() - f.at)}`)))); put(foot, `${m.list.length > n ? `<button type="button" class="txt"${attr({ c: 'open', v: 'large' })}>${m.list.length - n}개 더 보기</button>` : m.list.length ? '' : '<p class="wait">100MB가 넘는 파일이 없습니다.</p>'}${tray(m.list)}`); }
function twins(W, d) {
  if (need(W, d)) return; const [head, list, foot] = frame(W, 'sumup', 'tw', 'dock'), m = D.twins?.drive === d.id ? D.twins : null, G = m?.list ?? [], can = G.reduce((n, g) => n + g.size * (g.list.length - 1), 0), all = G.flatMap(g => g.list);
  put(head, m ? `<p><b>${big(can)}</b> <span>${G.length ? `${G.length}종류` : '중복 파일이 없습니다.'}</span></p>${G.length ? btn('auto', '하나만 남기고 선택') : ''}` : `<p><b>중복 파일</b> <span>${C.say ? `비교 중 ${C.say}` : '8MB 이상'}</span></p>${btn('twins', '찾기', {}, `pri${C.say ? ' off' : ''}`)}`);
  rows(list, G.map(g => ({ key: g.list[0].p, g })), () => el('section'), (e, { g }) => put(e, `<h4>${esc(g.list[0].name)} <span>${big(g.size)}</span></h4>${g.list.map(f => `<div class="fr two">${box('pick', f.p, C.pick.has(f.p), f.name)}<span class="nm1" title="${esc(f.p)}">${esc(f.dir)}</span><span class="t">${ago(Date.now() - f.at)}</span><button type="button" class="txt"${attr({ c: 'reveal', v: f.p })}>열기</button></div>`).join('')}`)); put(foot, tray(all, 'twin'));
}

// ---- 프로그램
const STARTS = /Mac/.test(navigator.platform) ? '로그인 항목' : '시작 프로그램';
export function apps(v) {
  if (!v.firstChild) v.append(el('div', 'bar3'), el('div', 'way')); const n = news1(); put(v.firstChild, `${seg('app', C.app, [['all', '설치됨'], ['starts', STARTS], ['news', `업데이트${n ? ` ${n}` : ''}`]])}${C.app === 'all' ? `<label class="seek">${ic('search')}<input type="search" placeholder="검색" value="${esc(C.q)}" data-q aria-label="프로그램 검색"></label>${seg('order', C.order, [['size', '크기'], ['name', '이름'], ['when', '설치일']])}` : ''}`);
  const W = v.children[1]; if (W.dataset.way !== C.app) { W.dataset.way = C.app; W._h = ''; W.innerHTML = ''; W._made = null; } ({ starts, all, news })[C.app](W);
}
// 켜짐, 꺼짐, 관리자 권한이 필요한 것으로 나누고 지금 메모리를 많이 쓰는 것부터 보인다.
const GROUPS = [['on', '켜짐', s => s.can && s.on], ['off', '꺼짐', s => s.can && !s.on], ['admin', '관리자 권한 필요', s => !s.can]];
function starts(W) {
  const [head, list] = frame(W, 'sumup', 'groups'), L = D.starts; if (!L) return put(head, '<p class="wait">읽는 중</p>'); const on = L.filter(s => s.on), mem = on.reduce((n, s) => n + s.mem, 0);
  put(head, `<p><b>${on.length}개</b> <span>컴퓨터를 켤 때 함께 실행됩니다.</span></p>${mem ? `<span class="t">지금 메모리 ${big(mem)}</span>` : ''}`);
  rows(list, GROUPS.map(([key, name, is]) => ({ key, name, l: L.filter(is).sort((a, b) => b.on - a.on || b.mem - a.mem || a.name.localeCompare(b.name, 'ko')) })).filter(g => g.l.length), () => el('section', '', '<header></header><div class="al"></div>'), (e, g) => {
    put(e.firstChild, `<h3>${g.name} <span>${g.l.length}</span></h3>${g.key === 'admin' ? `<button type="button" class="txt"${attr({ c: 'settings', v: 'start' })}>시스템 설정 열기</button>` : ''}`);
    rows(e.lastChild, g.l.map(s => ({ key: s.id, s })), () => el('div', 'ar'), (x, { s }) => { x.classList.toggle('dim', !s.on); put(x, `${pic(s.pic)}<div class="tx"><b>${esc(s.name)}</b><span>${esc([s.maker, s.lost && '파일 없음'].filter(Boolean).join(', '))}</span></div><span class="sz2">${s.mem > 1048576 ? big(s.mem) : ''}</span>${s.can ? `<button type="button" class="sw" role="switch" aria-checked="${s.on}" aria-label="${esc(s.name)}"${attr({ c: 'start', v: s.id, on: s.on ? '' : 1 })}${C.wait.has(`start${s.id}`) ? ' disabled' : ''}><i></i></button>` : `<span class="t onoff">${s.on ? '켜짐' : '꺼짐'}</span>`}`); });
  });
}
function all(W) {
  const [list, foot] = frame(W, 'al', 'dock'), L = D.apps; if (!L) return put(foot, '<p class="wait">읽는 중</p>'); const q = C.q.trim().toLowerCase(), hit = L.filter(a => !q || `${a.name} ${a.maker}`.toLowerCase().includes(q)), main = hit.filter(a => !a.part || q), parts = hit.filter(a => a.part && !q), by = { size: (a, b) => b.size - a.size, name: (a, b) => a.name.localeCompare(b.name, 'ko'), when: (a, b) => b.when.localeCompare(a.when) }[C.order];
  const show = [...main.sort(by), ...(C.open.has('parts') ? parts.sort(by) : [])];
  rows(list, show.map(a => ({ key: a.id, a })), () => el('div', 'ar'), (e, { a }) => put(e, `${pic(a.pic)}<div class="tx"><b>${esc(a.name)}</b><span>${esc([a.maker, a.ver, a.when].filter(Boolean).join(', '))}</span></div><span class="sz2">${a.size > 1e6 ? big(a.size) : ''}</span>${btn('cut', '제거', { v: a.id })}`));
  put(foot, parts.length ? `<button type="button" class="txt"${attr({ c: 'open', v: 'parts' })}>구성 요소 ${parts.length}개 ${C.open.has('parts') ? '접기' : '보기'}</button>` : show.length ? '' : '<p class="wait">결과 없음</p>');
}
// 업데이트. 하나씩 누르거나 여럿을 골라 차례로 설치한다.
const just = t => { const a = ago(Date.now() - t); return `${a === '지금' ? '방금' : a} 확인`; };
const free = () => (D.news?.list ?? []).filter(a => !a.mine && !['wait', 'on', 'done'].includes(a.state));
const later = (from, to) => { const a = from.split('.'), b = to.split('.'); let i = 0; while (i < b.length - 1 && a[i] === b[i]) i++; return `${i ? `${esc(b.slice(0, i).join('.'))}.` : ''}<em>${esc(b.slice(i).join('.'))}</em>`; };
const doing = a => ({ wait: `<span class="t">대기 중</span><button type="button" class="txt"${attr({ c: 'unrenew', v: a.id })}>취소</button>`, on: '<span class="t going">설치 중</span>', done: `<span class="t yes">${ic('check')}업데이트됨</span>` })[a.state] ?? (a.mine ? '<span class="t">Taveuni 실행에 사용 중</span>' : btn('renew', a.state === 'no' ? '다시 시도' : '업데이트', { v: a.id }));
function news(W) {
  const [head, list, foot] = frame(W, 'sumup', 'groups ups', 'dock'), m = D.news, L = m?.list ?? [], now = L.find(a => a.state === 'on'), left = L.filter(a => a.state === 'wait').length;
  if (!m || C.wait.has('news') && !L.length) return put(head, '<p class="wait">확인 중</p>'); if (!m.shop) return put(head, '<p><span>winget 또는 Homebrew가 필요합니다.</span></p>');
  put(head, `<p><b>${news1() ? `${news1()}개` : '모두 최신 버전'}</b> <span>${now ? `${esc(now.name)} 설치 중${left ? `, ${left}개 대기` : ''}` : news1() ? '새 버전이 있습니다. 설치 중에 관리자 확인 창이 나올 수 있습니다.' : ''}</span></p><span class="t">${just(m.at)}</span>${btn('news', '다시 확인')}`);
  rows(list, [['app', '프로그램', ''], ['part', '구성 요소', '다른 프로그램이 함께 쓰는 파일']].map(([key, name, sub]) => ({ key, name, sub, l: L.filter(a => a.kind === key) })).filter(g => g.l.length), () => el('section', '', '<header></header><div class="al"></div>'), (e, g) => {
    const can = g.l.filter(a => free().includes(a)), on = can.length > 0 && can.every(a => C.up.has(a.id)); put(e.firstChild, `${can.length ? box('upall', g.key, on, `${g.name} 모두 선택`) : ''}<h3>${g.name} <span>${g.l.filter(a => a.state !== 'done').length}</span></h3>${g.sub ? `<span class="t">${g.sub}</span>` : ''}`);
    rows(e.lastChild, g.l.map(a => ({ key: a.id, a })), () => el('div', 'ar'), (x, { a }) => { x.classList.toggle('grave', a.state === 'no'); put(x, `${free().includes(a) ? box('up', a.id, C.up.has(a.id), a.name) : '<span class="tick none"></span>'}${pic(a.pic)}<div class="tx"><b>${esc(a.name)}${a.run && !a.mine && !a.state ? '<span class="chip1">실행 중</span>' : ''}</b><span>${a.state === 'no' ? esc(a.why) : `${esc(a.from)} → ${later(a.from, a.to)}`}</span></div>${doing(a)}`); });
  });
  put(foot, C.up.size ? `<div class="tray"><span><b>${C.up.size}개</b> 선택</span><button type="button" class="txt"${attr({ c: 'unup' })}>선택 취소</button>${btn('renews', '업데이트', {}, 'pri')}</div>` : '');
}
async function renew(L) {
  const on = L.filter(a => a.run), one = L.length === 1; if (!L.length || ((on.length || !one) && !await sure({ title: one ? `${josa(L[0].name, '을/를')} 업데이트할까요?` : `${L.length}개를 업데이트할까요?`, list: one ? [] : on.map(a => [a.name, '실행 중']), body: on.length ? '실행 중인 프로그램은 업데이트하면서 닫힐 수 있습니다. 작업을 저장한 뒤 진행하세요.' : '하나씩 차례로 설치합니다.', go: '업데이트' }))) return;
  for (const a of L) { a.state = 'wait'; C.up.delete(a.id); post('renew', { id: a.id }); } redraw();
}

// ---- 개발. 도구, 프로젝트, 서버. 서버의 줄은 pc.js가 그린다.
const upOf = t => t.pack && (D.news?.list ?? []).find(a => { const i = a.id.toLowerCase(), k = t.pack.toLowerCase(); return i === k || i.startsWith(`${k}.`) || i.startsWith(`${k}@`); });
export function dev(v) {
  if (!v.firstChild) v.append(...['ai', 'dev'].map(() => el('section', 'kit', '<header></header><div class="kl"></div>')), el('section', 'proj', '<header><h3>프로젝트</h3></header><div class="pl"></div>'), el('section', 'srv', '<header><h3>실행 중인 서버</h3></header><div></div>'));
  ['ai', 'dev'].forEach((k, i) => {
    const S = v.children[i], L = D.tools?.filter(t => t.kind === k && (t.on || t.shop)).sort((a, b) => b.on - a.on), ups = (L ?? []).filter(t => t.on).map(upOf).filter(a => a && free().includes(a)); S.hidden = !!L && !L.length;
    put(S.firstChild, `<h3>${k === 'ai' ? 'AI 도구' : '개발 도구'}</h3>${ups.length > 1 ? btn('kit', `${ups.length}개 모두 업데이트`, { v: k }) : ''}`); const B = S.lastChild; if (!L) return put(B, '<p class="wait">읽는 중</p>'); if (B._h) { B._h = ''; B.innerHTML = ''; }
    rows(B, L.map(t => ({ key: t.id, t })), () => el('div', 'kt'), (e, { t }) => { const up = t.on && upOf(t); e.classList.toggle('dim', !t.on); put(e, `<div class="tx"><b>${esc(t.name)}</b><span>${t.on ? (up && up.state !== 'done' ? `${esc(up.from)} → ${later(up.from, up.to)}` : esc(t.ver)) : '설치 안 됨'}</span></div>${up?.mine ? '<span class="t" title="Taveuni 실행에 사용 중">사용 중</span>' : up ? doing(up) : !t.on ? btn('get', '설치', { v: t.id }) : ''}`); });
  });
  projects(v.children[2].lastChild); ports(v.children[3].lastChild);
}
function projects(P) {
  const m = D.projects, risk = p => (!p.remote ? 3 : p.ahead ? 2 : p.dirty ? 1 : 0); if (!m) return put(P, '<p class="wait">읽는 중</p>'); if (!m.known) return put(P, `<p class="wait">폴더 검사 후 Git 프로젝트가 표시됩니다. <button type="button" class="txt"${attr({ c: 'scan', v: D.drives?.[0]?.id ?? '' })}>폴더 검사</button></p>`); if (!m.list.length) return put(P, '<p class="wait">Git 프로젝트가 없습니다.</p>'); if (P._h) { P._h = ''; P.innerHTML = ''; }
  const L = [...m.list].sort((a, b) => b.at - a.at), n = C.open.has('proj') ? L.length : 8; rows(P, [...L.slice(0, n).map(p => ({ key: p.p, p })), ...(L.length > n ? [{ key: '+', more: L.length - n }] : [])], x => el('div', x.more ? 'dock' : 'pr'), (e, { p, more }) => put(e, more ? `<button type="button" class="txt"${attr({ c: 'open', v: 'proj' })}>${more}개 더 보기</button>` : `<span class="gl">${ic('folder')}</span><div class="tx"><b>${esc(p.name)}</b><span title="${esc(p.p)}">${esc(p.p)}</span></div><div class="flags">${p.remote ? '' : '<span class="chip1 warn">원격 저장소 없음</span>'}${p.remote && p.ahead ? `<span class="chip1 warn">푸시 안 한 커밋 ${p.ahead}개</span>` : ''}${p.dirty ? `<span class="chip1">커밋 안 한 파일 ${p.dirty}개</span>` : ''}${risk(p) ? '' : '<span class="t">모두 푸시됨</span>'}</div><span class="t when1">${p.at ? ago(Date.now() - p.at) : ''}</span>${btn('room', '방 만들기', { v: p.p })}`));
}

// ---- 누른 것
let making = () => {}; export const onRoom = f => { making = f; };
const wait = (k, text) => { C.wait.set(k, text); redraw(); };
export async function press(b) {
  const { care: c, v } = b.dataset, J = C.junk?.list ?? [], pool = () => [...(D.folder?.list ?? []), ...(D.large?.list ?? []), ...(D.twins?.list.flatMap(g => g.list) ?? [])], picked = () => [...C.pick].map(p => pool().find(f => f.p === p)).filter(Boolean); if (b.classList.contains('off')) return;
  switch (c) {
    case 'look': post('look'); return; case 'no': post('no', { id: v }); return;
    case 'opt': { const on = b.dataset.on === '1'; if (v === 'stay') { wait('staystay', ''); post('stay', { on }); return; } if (v === 'junk' && on && !await sure({ title: '캐시를 자동으로 정리할까요?', body: `${big(D.keep.much)} 넘게 쌓이면 묻지 않고 지웁니다. 설치 파일, 휴지통, 프로젝트 폴더는 제외합니다.`, go: '켜기' })) return; post('opt', { id: v, on }); return; }
    case 'yes': { const s = wishes().find(x => x.key === v), a = s?.act; if (!a) return; if (a.op === 'clean' && !await sure({ title: `${big(a.size)} 정리할까요?`, list: a.list, body: '휴지통을 거치지 않고 지웁니다.', go: '정리' })) return; if (a.op === 'quit' && !await sure({ title: `${josa(a.name, '을/를')} 끌까요?`, body: a.bare ? '저장하지 않은 내용은 사라집니다.' : '저장하지 않은 내용이 있으면 프로그램이 먼저 묻습니다.', go: '끄기', bad: a.bare })) return; if (a.op === 'mode' && !await sure({ title: '캐시를 자동으로 정리할까요?', body: `${big(D.keep.much)} 넘게 쌓이면 묻지 않고 지웁니다. 설치 파일, 휴지통, 프로젝트 폴더는 제외합니다.`, go: '켜기' })) return; wait(`yes${v}`, '진행 중'); post('yes', { id: v }); return; }
    case 'drive': C.drive = v; C.pick.clear(); delete D.folder; delete D.large; delete D.twins; delete D.bin; ask(); break;
    case 'scan': post('scan', { drive: v }); break; case 'halt': post('halt', { drive: v }); break;
    case 'way': C.way = v; C.pick.clear(); ask(); break; case 'in': post('folder', { drive: C.drive, p: v }); break; case 'reveal': post('reveal', { p: v }); break; case 'settings': post('settings', { at: v }); break;
    case 'open': C.open.has(v) ? C.open.delete(v) : C.open.add(v); break; case 'pick': C.pick.has(v) ? C.pick.delete(v) : C.pick.add(v); break; case 'unpick': C.pick.clear(); break; case 'bin': C.open.has('bin') ? C.open.delete('bin') : C.open.add('bin'); ask(); break;
    case 'jon': { const j = J.find(x => x.id === v), on = chosen(j); on ? (C.on.delete(v), C.off.add(v)) : (C.off.delete(v), C.on.add(v)); break; }
    case 'jone': { const i = v.indexOf('|'), id = v.slice(0, i), p = v.slice(i + 1), j = J.find(x => x.id === id), s = C.only[id] ??= new Set(j.items.map(x => x.p)); s.has(p) ? s.delete(p) : s.add(p); if (s.size) { C.on.add(id); C.off.delete(id); } break; }
    case 'clean': { const l = J.filter(chosen), only = Object.fromEntries(l.filter(j => C.only[j.id]).map(j => [j.id, [...C.only[j.id]]])); if (!await sure({ title: `${big(l.reduce((n, j) => n + part1(j), 0))} 정리할까요?`, list: l.map(j => [j.name, big(part1(j))]), body: l.some(j => j.trash) ? '설치 파일은 휴지통으로 보내고, 나머지는 휴지통을 거치지 않고 지웁니다.' : '휴지통을 거치지 않고 지웁니다.', go: '정리' })) return; wait('clean', '정리하는 중'); post('clean', { ids: l.map(j => j.id), only }); return; }
    case 'trash': case 'twin': { const l = picked(); if (!l.length || !await sure({ title: `${l.length}개를 휴지통으로 보낼까요?`, list: l.map(f => [f.p, big(f.size)]), body: '요약의 기록에서 되돌릴 수 있습니다.', go: '보내기' })) return; wait(c, '보내는 중'); post(c, { list: l.map(f => f.p) }); return; }
    case 'auto': for (const g of D.twins?.list ?? []) for (const f of g.list.slice(1)) C.pick.add(f.p); break; case 'twins': C.say = '0%'; post('twins', { drive: C.drive }); break;
    case 'empty': { const d = D.drives.find(x => x.id === C.drive); if (!await sure({ title: `${d.id === '/' ? '' : `${d.id} `}휴지통을 비울까요?`, body: `${d.num < 0 ? '모든 파일이' : `${d.num.toLocaleString()}개, ${big(d.bin)}가`} 영구 삭제됩니다.`, go: '영구 삭제', bad: true })) return; wait('empty', '비우는 중'); post('empty', { drive: C.drive }); return; }
    case 'app': C.app = v; begin('apps'); break; case 'order': C.order = v; break; case 'start': wait(`start${v}`, ''); post('start', { id: v, on: b.dataset.on === '1' }); return; case 'news': wait('news', '확인 중'); post('news', { again: true }); return;
    case 'up': C.up.has(v) ? C.up.delete(v) : C.up.add(v); break; case 'unup': C.up.clear(); break; case 'upall': { const L = free().filter(a => a.kind === v), on = L.every(a => C.up.has(a.id)); for (const a of L) on ? C.up.delete(a.id) : C.up.add(a.id); break; }
    case 'renew': return renew(free().filter(a => a.id === v)); case 'renews': return renew(free().filter(a => C.up.has(a.id))); case 'kit': return renew(D.tools.filter(t => t.kind === v && t.on).map(upOf).filter(a => a && free().includes(a))); case 'unrenew': post('unrenew', { id: v }); return;
    case 'copy': navigator.clipboard.writeText(D.spec.rows.map(x => `${x.name}: ${x.list.map(([a, b]) => (b ? `${a} (${b})` : a)).join(' / ')}`).join('\n')).then(() => note('복사됨'), () => note('복사하지 못했습니다.')); return;
    case 'cut': { const a = D.apps.find(x => x.id === v); if (!await sure({ title: `${josa(a.name, '을/를')} 제거할까요?`, body: v.startsWith('s|') ? '바로 제거합니다.' : v.startsWith('/') ? '앱을 휴지통으로 보냅니다.' : '이 프로그램의 제거 창을 엽니다.', go: '제거', bad: true })) return; wait(`cut${v}`, '제거 중'); post('cut', { id: v }); return; }
    case 'get': wait(`get${v}`, '설치 중'); post('get', { id: v }); return; case 'undo': wait(`undo${v}`, '되돌리는 중'); post('undo', { id: v }); return; case 'room': making(v); return;
    default: return false;
  }
  redraw();
}
export function typing(e) { if ('q' in e.dataset) { C.q = e.value; redraw(); } }
export const news1 = () => (D.news?.list ?? []).filter(a => a.state !== 'done').length;
