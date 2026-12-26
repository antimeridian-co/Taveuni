// 새 방 만드는 창과 폴더 고르는 창
import { tr } from './lang.js';
import { ic, face } from './ui.js';
import { esc } from './words.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const box = $('#make'), form = $('form', box), drop = $('#places'), pick = $('#pick');
let W = {}; // app.js가 건네는 것: send, people(kind), kinds, usual, rooms
export const wire = w => { W = w; };

const M = { dir: '', auto: '', got: { projects: [], made: '' } }; // dir: 고른 폴더. 비면 새로 만든다. auto: 폴더에서 따온 방 이름
export const base = d => d.split(/[\\/]/).filter(Boolean).pop() ?? d;
// 긴 경로는 가운데를 줄인다. 앞의 드라이브와 끝의 폴더는 남긴다.
export function short(p, most = 52) {
  if (p.length <= most) return p;
  const cut = p.includes('\\') ? '\\' : '/', l = p.split(cut), end = [l.pop()];
  while (l.length > 1 && l[0].length + end.join(cut).length + l.at(-1).length + 4 <= most) end.unshift(l.pop());
  return [l[0], '…', ...end].join(cut);
}

// ---- 새 방
export function open(dir = '') {
  M.dir = dir; M.auto = ''; form.name.value = ''; if (dir) named();
  const on = W.usual();
  $('.cast', box).innerHTML = ['staff', 'critic', 'self'].map(kind => { const l = W.people(kind); return l.length ? `<fieldset><legend>${W.kinds[kind]}${kind === 'self' ? `<span class="sub">${tr`답변이 프로젝트 멤버에게도 보입니다`}</span>` : ''}</legend>${l.map(c => `<button type="button" data-cast="${c.id}" aria-pressed="${on.includes(c.id)}" title="${esc(c.about)}">${face(c.id)}<span><b>${esc(c.name)}</b><span class="sub">${esc(c.about)}</span></span><i>${ic('check')}</i></button>`).join('')}</fieldset>` : ''; }).join('');
  calm(); shut(); paint(); W.send('browse', { dir: '' }); box.showModal(); $('.body1', box).scrollTop = 0; form.name.focus();
}
const team = () => $$('[data-cast][aria-pressed=true]', box).map(b => b.dataset.cast);
function named() { if (!form.name.value.trim() || form.name.value === M.auto) form.name.value = M.auto = M.dir ? base(M.dir).slice(0, 40) : ''; }
function paint() {
  const name = form.name.value.replace(/[\\/:*?"<>|]/g, '').trim(), made = M.got.made, cut = made.includes('\\') ? '\\' : '/', l = team();
  $('#place').innerHTML = `<span class="gl">${ic(M.dir ? 'folder' : 'plus')}</span><span><b>${esc(M.dir ? base(M.dir) : tr`새 폴더`)}</b><span class="sub" title="${esc(M.dir || made)}">${esc(M.dir ? short(M.dir) : made && short(name ? `${made}${cut}${name}` : made))}</span></span>${ic('down')}`;
  $('.who5', box).innerHTML = l.length ? `<span class="heap">${l.slice(0, 6).map(id => face(id)).join('')}</span><span>${tr`${l.length}명`}</span>` : `<span class="bad5">${tr`한 명 이상 선택하세요.`}</span>`;
}
// 폴더 목록: 새 폴더, 프로젝트와 앞서 쓴 폴더, 직접 찾기
function places() {
  const used = new Map(W.rooms().filter(r => r.wide && !r.away).map(r => [r.folder, r.name])), l = [...M.got.projects];
  for (const d of [...used.keys(), M.dir]) if (d && !l.some(x => x.dir === d)) l.push({ dir: d, name: base(d) });
  const row = (dir, icon, name, sub, note = '') => `<button type="button" class="opt" role="option" data-place="${esc(dir)}" aria-selected="${dir === M.dir}"><span class="gl">${ic(icon)}</span><span><b>${esc(name)}</b>${sub ? `<span class="sub" title="${esc(dir)}">${esc(sub)}</span>` : ''}</span>${note ? `<span class="r">${esc(note)}</span>` : ''}${ic('check')}</button>`;
  return row('', 'plus', tr`새 폴더`, '') + (l.length ? '<hr>' + l.map(p => row(p.dir, 'folder', p.name, short(p.dir, 46), used.has(p.dir) ? tr`‘${used.get(p.dir)}’ 프로젝트` : '')).join('') : '') + `<hr><button type="button" class="opt" role="option" data-place="?"><span class="gl">${ic('search')}</span><span><b>${tr`다른 폴더 찾기`}</b></span></button>`;
}
function unfold() {
  drop.innerHTML = places(); drop.hidden = false; $('#place').setAttribute('aria-expanded', true);
  const a = $('#place').getBoundingClientRect(), b = box.getBoundingClientRect(); drop.style.cssText = `left:${a.left - b.left}px;top:${a.bottom - b.top + 6}px;width:${a.width}px;max-height:${Math.max(180, Math.min(320, innerHeight - a.bottom - 22))}px`;
  const on = $('[aria-selected=true]', drop) ?? $('.opt', drop); on.focus({ preventScroll: true }); on.scrollIntoView({ block: 'nearest' });
}
function shut() { drop.hidden = true; $('#place').setAttribute('aria-expanded', false); }
function choose(dir) { M.dir = dir; named(); calm(); shut(); paint(); $('#place').focus(); }
const calm = () => { $('.fld .bad5', box).textContent = ''; form.name.removeAttribute('aria-invalid'); };

box.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b?.id === 'place') return drop.hidden ? unfold() : shut();
  if (!e.target.closest('#places')) shut();
  if (e.target === box) return box.close();
  if (!b) return;
  if ('shut' in b.dataset) box.close();
  else if (b.dataset.cast) { b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'); paint(); }
  else if (b.dataset.place === '?') { shut(); find('room', ''); }
  else if ('place' in b.dataset) choose(b.dataset.place);
});
// 펼친 목록에서는 위아래로 고르고, Esc는 목록만 닫는다.
box.addEventListener('keydown', e => {
  if (drop.hidden) { if (e.target.id === 'place' && e.key === 'ArrowDown') { e.preventDefault(); unfold(); } return; }
  const l = $$('.opt', drop), n = l.indexOf(document.activeElement), to = { ArrowDown: n + 1, ArrowUp: n - 1, Home: 0, End: l.length - 1 }[e.key];
  if (to !== undefined) { e.preventDefault(); l[(to + l.length) % l.length].focus(); }
  if (e.key === 'Tab') shut();
});
box.addEventListener('cancel', e => { if (!drop.hidden) { e.preventDefault(); shut(); $('#place').focus(); } });
form.addEventListener('input', () => { calm(); paint(); });
form.addEventListener('submit', e => {
  e.preventDefault(); const name = form.name.value.trim(), l = team();
  if (!name) { $('.fld .bad5', box).textContent = tr`이름을 입력하세요.`; form.name.setAttribute('aria-invalid', true); return form.name.focus(); }
  if (l.length && W.send('make', { name, team: l, folder: M.dir })) box.close();
});

// ---- 폴더 고르기. 이름만 보이고 파일은 열지 않는다. done은 고른 뒤에 할 일이다.
let at = null, done = null, how = ''; // how: 저장 위치를 고를 때 data나 rooms
export function find(then, dir = '', kind = '') { done = then; how = kind; at = null; $('.list', pick).innerHTML = ''; draw({ dir: '', up: null, list: [], wait: true }); pick.showModal(); $('.path', pick).focus(); W.send('browse', { dir, how }); }
export function browsed(m) { M.got = m; if (box.open) paint(); if (!drop.hidden) unfold(); if (pick.open) draw(m); }
const HEAD = { Desktop: ['desk', tr`바탕화면`], Documents: ['file', tr`문서`], Downloads: ['down1', tr`다운로드`] };
function draw(m) {
  at = m; const cut = m.dir.includes('\\') ? '\\' : '/', l = m.dir.split(cut).filter(Boolean), to = n => (cut === '\\' ? l.slice(0, n + 1).join(cut) + (n ? '' : cut) : cut + l.slice(0, n + 1).join(cut));
  // 경로가 길면 가운데를 접는다
  const steps = [[tr`이 컴퓨터`, ''], ...l.map((x, n) => [x, to(n)])], seen = steps.length > 5 ? [steps[0], steps[1], ['…', steps.at(-4)[1]], ...steps.slice(-3)] : steps;
  $('.path', pick).innerHTML = seen.map(([n, d], i) => `${i ? ic('right') : ''}<button type="button" data-dir="${esc(d)}"${i === seen.length - 1 ? ' aria-current="true"' : ''}>${esc(n)}</button>`).join('');
  $('.list', pick).innerHTML = m.list.map(x => `<button type="button" class="opt" data-dir="${esc(x.dir)}"><span class="gl">${ic(m.dir ? 'folder' : HEAD[x.name]?.[0] ?? (/^([A-Z]:|)$/.test(x.name) ? 'disk' : 'folder'))}</span><span class="cut">${esc((!m.dir && HEAD[x.name]?.[1]) || x.name || x.dir)}</span>${ic('right')}</button>`).join('') || (m.wait ? '' : `<p class="none5">${esc(m.error ?? tr`하위 폴더 없음`)}</p>`);
  $('.list', pick).scrollTop = 0; $('.foot .sub', pick).textContent = m.dir && !m.ok ? m.why || tr`선택할 수 없는 폴더입니다` : m.to && m.to !== m.dir ? short(m.to, 40) : ''; $('.foot .sub', pick).title = m.to ?? ''; $('.pri', pick).disabled = !m.ok;
}
pick.addEventListener('click', e => {
  const b = e.target.closest('button'); if (e.target === pick || (b && 'shut' in b.dataset)) return pick.close();
  if (b && 'dir' in b.dataset) return void W.send('browse', { dir: b.dataset.dir, how });
  if (b?.classList.contains('pri')) { const d = at.dir; pick.close(); done === 'room' ? choose(d) : done(d); }
});
