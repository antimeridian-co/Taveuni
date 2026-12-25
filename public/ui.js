// 아이콘, 얼굴, 그리고 화면을 필요한 만큼만 고쳐 그리는 도구.
import { tr } from './lang.js';
import { cast } from './cast.js';
import './figure.js';

const icons = {
  search: '<circle cx="8" cy="8" r="5"/><path d="m12 12 4 4"/>', plus: '<path d="M9 3.500v11M3.500 9h11"/>', left: '<path d="m11 4-5 5 5 5"/>', right: '<path d="m7 4 5 5-5 5"/>', down: '<path d="m5 7 4 4 4-4"/>',
  panel: '<rect x="2.500" y="3.500" width="13" height="11" rx="2"/><path d="M10 3.500v11"/>', check: '<path d="m4 9.500 3.500 3.500L14 5.500"/>', file: '<path d="M5 2.500h5l3.500 3.500v9.500H5zM10 2.500V6h3.500"/>',
  clock: '<circle cx="9" cy="9" r="6.200"/><path d="M9 5.500V9l2.500 1.500"/>', note: '<path d="M4 3.500h10v7.500l-3.500 3.500H4zM14 11h-3.500v3.500"/>', stop: '<rect x="5" y="5" width="8" height="8" rx="1.500" fill="currentColor"/>',
  slash: '<rect x="2.500" y="2.500" width="13" height="13" rx="3.500"/><path d="m10.500 5.800-3 6.400"/>', shield: '<path d="M9 2.500 14 4.300v4.200c0 3.300-2 5.600-5 7-3-1.400-5-3.700-5-7V4.300z"/>', up: '<path d="M9 14V4.500M4.800 8.500 9 4.300l4.200 4.200"/>', x: '<path d="m5 5 8 8M13 5l-8 8"/>',
  list: '<path d="m2.800 5 1.300 1.300L6.300 4M2.800 11.500l1.300 1.300 2.200-2.300M9 5.300h6M9 11.800h6"/>', folder: '<path d="M2.500 5.200A1.700 1.700 0 0 1 4.200 3.500h2.600l1.700 2h5.300a1.700 1.700 0 0 1 1.700 1.700v5.600a1.700 1.700 0 0 1-1.700 1.700H4.200a1.700 1.700 0 0 1-1.700-1.700z"/>', redo: '<path d="M14.500 8.500A5.700 5.700 0 1 0 13 12.800M14.700 4.500v4h-4"/>', cross: '<path d="M3 6.500h10M10.500 4 13 6.500 10.500 9M15 11.500H5M7.500 9 5 11.500 7.500 14"/>', sum: '<path d="M4 4.500h10M4 9h10M4 13.500h5.500"/>', bell: '<path d="M4 12.500c1-1 1.200-2.300 1.200-4.500a3.800 3.800 0 0 1 7.600 0c0 2.200.200 3.500 1.200 4.500zM7.500 15h3"/>', pen: '<path d="m3.500 14.500.700-3L11.500 4.200l2.300 2.300L6.500 13.800zM10 5.700 12.300 8"/>',
  more: '<g fill="currentColor" stroke="none"><circle cx="4" cy="9" r="1.400"/><circle cx="9" cy="9" r="1.400"/><circle cx="14" cy="9" r="1.400"/></g>', copy: '<rect x="6.500" y="6.500" width="8" height="8.500" rx="1.800"/><path d="M11.500 4.500V4.300A1.800 1.800 0 0 0 9.700 2.500H4.800A1.800 1.800 0 0 0 3 4.300v5.400a1.800 1.800 0 0 0 1.800 1.800h.200"/>',
  point: '<path d="m4 3.500 10.500 4.300-4.600 1.600-1.700 4.600z"/>', desk: '<rect x="2.500" y="3.500" width="13" height="8.500" rx="1.500"/><path d="M6.500 15h5M9 12v3"/>', phone: '<rect x="5" y="2.500" width="8" height="13" rx="1.800"/><path d="M8.200 13.200h1.600"/>', past: '<path d="M3.200 9a5.800 5.800 0 1 0 1.900-4.300L3.200 6.400M3.200 3.200v3.200h3.200M9 6v3.200l2.200 1.300"/>',
  trash: '<path d="M3.500 5h11M7 5V3.300h4V5M5 5l.7 9.200h6.600L13 5M7.700 7.800v3.700M10.300 7.800v3.700"/>', code: '<path d="M6.500 5.500 3 9l3.500 3.500M11.500 5.500 15 9l-3.500 3.500"/>', spark: '<path d="M9 2.800c.6 3.700 2.500 5.600 6.200 6.200-3.700.6-5.600 2.500-6.200 6.200-.6-3.700-2.500-5.600-6.200-6.200C6.500 8.400 8.400 6.500 9 2.800Z"/>',
  cal: '<rect x="2.500" y="3.500" width="13" height="12" rx="2.500"/><path d="M2.500 7.500h13M6 2v2.500M12 2v2.500"/>', min: '<path d="M4.500 9h9"/>', back1: '<rect x="4" y="6" width="8" height="8" rx="1.500"/><path d="M6.500 6V5A1.500 1.500 0 0 1 8 3.500h5A1.500 1.500 0 0 1 14.500 5v5a1.500 1.500 0 0 1-1.500 1.500h-1"/>', max: '<rect x="4.500" y="4.500" width="9" height="9" rx="1.500"/>', send: '<path d="M15.500 2.500 2.800 7.300l5 2.900 2.900 5zM7.800 10.200l3.400-3.400"/>',
  gear: '<path d="M3 5.500h7M13.500 5.500H15M3 12.500h1.500M8 12.500h7"/><circle cx="11.700" cy="5.500" r="1.800"/><circle cx="6.200" cy="12.500" r="1.800"/>',
  app: '<rect x="2.5" y="3" width="13" height="12" rx="2.5"/><path d="M2.5 7h13"/>',
  book: '<path d="M4 3.500h8.500A1.500 1.500 0 0 1 14 5v10H5.500A1.500 1.500 0 0 1 4 13.500zM4 13.500A1.500 1.500 0 0 1 5.500 12H14M7 6.500h4"/>',
  all: '<circle cx="6.500" cy="6.500" r="2.500"/><path d="M2 14.500c0-3 2-4.500 4.500-4.500s4.500 1.500 4.500 4.500M11.500 4.300a2.500 2.500 0 0 1 0 4.400M13 10.300c2 .6 3 2 3 4.200"/>',
};
export const ic = n => `<svg class="ic" viewBox="0 0 18 18" aria-hidden="true">${icons[n]}</svg>`;

// 사람마다 유리구슬과 떡 두 모습이 있다. 페르소나는 만든 차례대로 여섯 가지를 돌려 쓴다.
let selves = [], arts = {};
export const setSelves = (ids, own = {}) => { selves = ids; arts = own; };
export const art = id => arts[id] ?? (id.startsWith('me') ? `me${Math.max(0, selves.indexOf(id)) % 6}` : id);
export const face = (id, state = '', kind = '') => {
  const who = art(id);
  return cast[who] ? `<ai-figure class="face ${state}" who="${who}"${kind && ` kind="${kind}"`}></ai-figure>` : `<span class="face d ${state}">${ic(id)}</span>`;
};

// 열쇠(k)가 같은 조각은 그대로 두고, 내용이 달라진 것만 갈아 끼운다. 미리보기 화면과 펼친 곳이 다시 그려지지 않는다.
// list: [{ k, html, kids: { 선택자: list } }]
export function sync(box, list) {
  const old = new Map([...box.children].map(e => [e.dataset.k, e]));
  let at = box.firstElementChild;
  for (const { k, html, kids } of list.filter(Boolean)) {
    let el = old.get(k);
    old.delete(k);
    if (!el || el.made !== html) {
      const t = document.createElement('template');
      t.innerHTML = html;
      const fresh = t.content.firstElementChild;
      fresh.dataset.k = k;
      fresh.made = html;
      if (el) {
        const back = refocus(el);
        if (el.tagName === 'DETAILS') fresh.open = el.open;
        fresh.classList.add('still');
        if (at === el) at = fresh;
        el.replaceWith(fresh);
        back?.(fresh);
      } else if (box.children.length) fresh.classList.add('in');
      el = fresh;
    }
    if (el === at) at = at.nextElementSibling; else box.insertBefore(el, at);
    for (const s in kids) sync(s ? el.querySelector(s) : el, kids[s]);
  }
  for (const e of old.values()) e.remove();
}
function refocus(el) {
  const a = document.activeElement;
  if (!a || a === document.body || !el.contains(a)) return null;
  const sel = [...a.attributes].filter(x => x.name.startsWith('data-') && x.name !== 'data-k').map(x => `[${x.name}="${CSS.escape(x.value)}"]`).join('');
  return sel ? fresh => (fresh.matches(sel) ? fresh : fresh.querySelector(sel))?.focus({ preventScroll: true }) : null;
}

export const diffRows = d => `<div class="diff" tabindex="0" role="region" aria-label="${tr`바뀌는 줄`}">${d.lines.map(([k, s], n) => `<span class="${{ '-': 'd', '+': 'a', '…': 'gap' }[k] ?? ''}"><s>${d.at?.[n] || ''}</s><i>${k === '-' ? '−' : k === '…' ? '' : k}</i>${k === '…' ? '⋯' : s.replace(/[&<>]/g, c => `&#${c.charCodeAt(0)};`) || ' '}</span>`).join('')}${d.more ? `<span class="gap"><s></s><i></i>${tr`${d.more}줄 더 있음`}</span>` : ''}</div>`;
export const count = d => `<span class="n2">${d.plus ? `<b class="p">+${d.plus}</b>` : ''}${d.minus ? `<b class="m">−${d.minus}</b>` : ''}</span>`;

// 코드에 색을 입힌다. 순서대로 주석, 글자, 숫자, 이름, 그 밖의 정해진 말.
const TINT = {
  css: /(\/\*[\s\S]*?(?:\*\/|$))|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|(#[\da-f]{3,8}\b|(?<![\w-])-?(?:\d*\.)?\d+(?:[a-z]+|%)?)|([\w-]+(?=\s*:\s[^{}]*?(?:;|\}|$)))|(@[\w-]+|!important)/gim,
  html: /(<!--[\s\S]*?(?:-->|$))|((?<==)(?:"[^"]*"|'[^']*'))|((?!))|(<\/?[a-z][\w-]*|(?<=[\w"'\s/])\/?>|<!doctype[^>]*>)|((?<=\s)[a-z][\w:-]*(?==["']))/gi,
  js: /(\/\*[\s\S]*?(?:\*\/|$)|(?<!:)\/\/[^\n]*)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)|((?<![\w$])\d[\d.]*)|((?!))|(\b(?:const|let|var|function|return|if|else|for|while|of|in|new|class|extends|import|export|from|default|await|async|try|catch|throw|true|false|null|undefined|this)\b)/g,
};
TINT.htm = TINT.svg = TINT.html;
TINT.mjs = TINT.js;
const safe = s => s.replace(/[&<>]/g, c => `&#${c.charCodeAt(0)};`);
export function tint(text, file) {
  const rule = TINT[file.split('.').at(-1).toLowerCase()];
  if (!rule || text.length > 80_000) return null;
  let out = '', at = 0;
  for (const m of text.matchAll(rule)) {
    const n = m.slice(1).findIndex(Boolean);
    if (n < 0) continue;
    out += `${safe(text.slice(at, m.index))}<span class="${'csnkw'[n]}">${safe(m[0])}</span>`;
    at = m.index + m[0].length;
  }
  return out + safe(text.slice(at));
}
