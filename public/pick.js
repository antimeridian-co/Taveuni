// 시각과 날짜를 고르는 칸. <at-pick type="time|date" name value>를 input처럼 value와 change로 다룬다.
// 시각은 그대로 적거나 시와 분을 눌러 고르고, 날짜는 작은 달력에서 고른다.
import { tr, place } from './lang.js';
import { ic } from './ui.js';
const two = n => String(n).padStart(2, '0'), noon = s => new Date(`${s}T12:00:00`), ymd = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, say = (s, o) => noon(s).toLocaleDateString(place, o), move = (s, n) => { const d = noon(s); d.setDate(d.getDate() + n); return ymd(d); };
// 달을 옮긴다. 31일에서 짧은 달로 가면 그 달의 마지막 날이 된다.
const turn = (s, n) => { const d = noon(`${s.slice(0, 7)}-01`); d.setMonth(d.getMonth() + n); const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); d.setDate(Math.min(+s.slice(8), last)); return ymd(d); };
const field = k => { try { return new Intl.DisplayNames(place, { type: 'dateTimeField' }).of(k); } catch { return ''; } };
export const week = { first: 0 }; // 한 주의 첫날. 0은 일요일

// "8", "830", "8:30", "8시 반", "오후 3시", "3:20 pm"을 읽는다
export function clock(s) {
  const t = s.toLowerCase(), n = t.match(/\d+/g); if (!n) return null;
  let [h, m = /반|半/.test(t) ? 30 : 0] = n.length > 1 ? n.map(Number) : n[0].length > 2 ? [+n[0].slice(0, -2), +n[0].slice(-2)] : [+n[0]];
  if (/오후|저녁|p\.?m|午後|下午|晚上/.test(t) && h < 12) h += 12; if (/오전|새벽|a\.?m|午前|上午/.test(t) && h === 12) h = 0;
  return h < 24 && m < 60 ? `${two(h)}:${two(m)}` : null;
}

let was = null; // 누르기 전에 열려 있던 칸
addEventListener('pointerdown', e => { was = document.querySelector('at-pick > [popover]:popover-open')?.parentNode ?? null; if (was && !was.contains(e.target) && e.target.matches?.('dialog')) addEventListener('click', q => { if (q.target.matches?.('dialog')) q.stopPropagation(); }, { capture: true, once: true }); }, true); addEventListener('pointerup', () => setTimeout(() => { was = null; }), true); // 바깥을 눌러 목록만 닫을 때 창까지 닫히지 않게 한다

class Pick extends HTMLElement {
  static formAssociated = true;
  #v = ''; #sent = ''; #io = this.attachInternals(); #off = false;
  get value() { return this.#v; } set value(v) { this.#v = this.#sent = v ?? ''; this.#paint(); }
  get name() { return this.getAttribute('name') ?? ''; } get type() { return this.getAttribute('type'); }
  get disabled() { return this.#off; } set disabled(v) { this.#off = !!v; if (this.box) this.box.disabled = this.#off; }
  focus(o) { this.box?.focus(o); }
  connectedCallback() {
    if (this.box) return; const time = this.type === 'time', name = this.getAttribute('aria-label') ?? '';
    this.innerHTML = `${time ? `<input type="text" inputmode="numeric" autocomplete="off" spellcheck="false" maxlength="12" placeholder="--:--">` : '<button type="button" aria-haspopup="dialog"><span></span></button>'}${ic('down')}<div class="pick1" popover="auto" role="dialog"></div>`;
    [this.box, , this.pop] = this.children; this.pop.setAttribute('aria-label', name); this.box.disabled = this.#off; if (time) this.box.setAttribute('aria-label', name); this.#v = this.#sent = this.getAttribute('value') ?? ''; this.#paint();
    this.addEventListener('click', e => { if (this.pop.contains(e.target)) e.stopPropagation(); if (this.#off) return; const b = e.target.closest('.pick1 button'); if (b) this.#hit(b); else if (!this.pop.contains(e.target) && was !== this) this.open(); });
    this.addEventListener('keydown', e => (time ? this.#dial(e) : this.#walk(e)));
    this.pop.addEventListener('beforetoggle', e => { if (e.newState === 'closed') { this.#send(); removeEventListener('scroll', this.away, true); removeEventListener('resize', this.away); } });
    this.away = e => { if (e.type === 'resize' ? this.wide !== `${innerWidth} ${innerHeight}` : e.target.contains?.(this) && !this.contains(e.target)) this.pop.hidePopover(); }; // 뒤가 움직이면 자리가 어긋나므로 닫는다
    if (!time) return;
    for (const k of ['input', 'change']) this.box.addEventListener(k, e => e.stopPropagation());
    this.box.addEventListener('input', () => { const v = clock(this.box.value); if (v && /\d\D*\d\d|^\D*\d\d\D*$/.test(this.box.value)) this.#set(v, true); });
    this.box.addEventListener('blur', () => { const v = clock(this.box.value); if (v || !this.hasAttribute('required')) this.#set(v ?? ''); this.#paint(); if (!this.pop.matches(':popover-open')) this.#send(); });
  }
  disconnectedCallback() { removeEventListener('scroll', this.away, true); removeEventListener('resize', this.away); }
  formDisabledCallback(v) { this.disabled = v; }
  #set(v, typing) { if (v === this.#v) return; this.#v = v; typing ? this.#io.setFormValue(v) : this.#paint(); if (this.pop.matches(':popover-open')) this.#fill(); this.dispatchEvent(new Event('input', { bubbles: true })); }
  #send() { if (this.#v === this.#sent) return; this.#sent = this.#v; this.dispatchEvent(new Event('change', { bubbles: true })); }
  #paint() {
    this.#io.setFormValue(this.#v); if (!this.box) return; if (this.type === 'time') { this.box.value = this.#v; return; }
    const y = this.#v.slice(0, 4) !== ymd(new Date()).slice(0, 4), t = this.#v ? say(this.#v, { ...(y && { year: 'numeric' }), month: 'long', day: 'numeric', weekday: 'short' }) : tr`없음`; this.box.firstChild.textContent = t; this.box.classList.toggle('none1', !this.#v); this.box.setAttribute('aria-label', [this.getAttribute('aria-label'), t].filter(Boolean).join(', '));
  }
  open() {
    if (this.pop.matches(':popover-open') || this.#off) return; this.at = this.#v || ymd(new Date()); this.far = false; this.#fill(); this.pop.showPopover();
    const a = this.getBoundingClientRect(), w = this.pop.offsetWidth, h = this.pop.offsetHeight, over = a.bottom + 6 + h > innerHeight - 8; Object.assign(this.pop.style, { left: `${Math.max(8, Math.min(a.left, innerWidth - w - 8))}px`, top: `${over && a.top - h - 6 >= 8 ? a.top - h - 6 : Math.max(8, Math.min(a.bottom + 6, innerHeight - h - 8))}px` });
    this.wide = `${innerWidth} ${innerHeight}`; addEventListener('scroll', this.away, true); addEventListener('resize', this.away);
    if (this.type === 'time') this.#part(this.box.selectionStart > 2); else this.#go();
  }
  // 시나 분만 골라 두어 바로 고쳐 적을 수 있게 한다
  #part(min) { if (/^\d\d:\d\d$/.test(this.box.value)) this.box.setSelectionRange(min ? 3 : 0, min ? 5 : 2); }
  #fill() {
    if (this.type === 'time') {
      const [h, m] = this.#v.split(':'), row = (k, l, now) => `<div class="t1" data-k="${k}">${l.map(n => `<button type="button" tabindex="-1" data-${k}="${n}" aria-pressed="${n === now}">${n}</button>`).join('')}</div>`;
      this.pop.innerHTML = `<h5>${field('hour')}</h5>${row('h', Array.from({ length: 24 }, (_, i) => two(i)), h)}<h5>${field('minute')}</h5>${row('m', Array.from({ length: 12 }, (_, i) => two(i * 5)), m)}`; return;
    }
    const at = this.at, now = ymd(new Date()), step = this.far ? 12 : 1, arrow = n => { const to = turn(at, n * step), t = say(to, this.far ? { year: 'numeric' } : { year: 'numeric', month: 'long' }); return `<button type="button" class="icon" data-turn="${n * step}" aria-label="${t}" title="${t}">${ic(n < 0 ? 'left' : 'right')}</button>`; };
    const head = `<div class="ph1"><button type="button" class="pm1" data-far aria-expanded="${this.far}">${say(at, this.far ? { year: 'numeric' } : { year: 'numeric', month: 'long' })}${ic('down')}</button>${arrow(-1)}${arrow(1)}</div>`;
    if (this.far) { this.pop.innerHTML = `${head}<div class="t1 mo1">${Array.from({ length: 12 }, (_, i) => { const d = turn(`${at.slice(0, 4)}-01-01`, i); return `<button type="button" data-mon="${d}" aria-pressed="${d.slice(0, 7) === this.#v.slice(0, 7)}">${say(d, { month: 'short' })}</button>`; }).join('')}</div>`; return; }
    const one = `${at.slice(0, 7)}-01`, from = move(one, -((noon(one).getDay() - week.first + 7) % 7)), red = i => ((i + week.first) % 7 === 0 ? ' class="sun"' : '');
    this.pop.innerHTML = `${head}<div class="t1 dow1" aria-hidden="true">${Array.from({ length: 7 }, (_, i) => `<span${red(i)}>${say(move(from, i), { weekday: 'narrow' })}</span>`).join('')}</div><div class="t1 day1">${Array.from({ length: 42 }, (_, i) => { const d = move(from, i), out = d.slice(0, 7) !== at.slice(0, 7); return `<button type="button" data-day1="${d}" tabindex="${d === at ? 0 : -1}" aria-pressed="${d === this.#v}" aria-label="${say(d, { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })}"${d === now ? ' aria-current="date"' : ''} class="${out ? 'far ' : ''}${(i + week.first) % 7 === 0 ? 'sun' : ''}">${+d.slice(8)}</button>`; }).join('')}</div><div class="pf1"><button type="button" class="txt" data-day1="${now}">${tr`오늘`}</button>${this.#v && !this.hasAttribute('required') ? `<button type="button" class="txt" data-day1="">${tr`없음`}</button>` : ''}</div>`;
  }
  #go() { this.pop.querySelector('[tabindex="0"]')?.focus({ preventScroll: true }); }
  #done() { this.pop.hidePopover(); this.box.focus({ preventScroll: true }); }
  #hit(b) {
    const d = b.dataset, [h = '', m = ''] = this.#v.split(':');
    if (d.h) { this.#set(`${d.h}:${m || '00'}`); this.box.focus({ preventScroll: true }); this.#part(true); } else if (d.m) { this.#set(`${h || two(new Date().getHours())}:${d.m}`); this.#done(); this.#part(true); }
    else if ('day1' in d) { this.#set(d.day1); this.#done(); } else if (d.turn) { this.at = turn(this.at, +d.turn); this.#fill(); this.pop.querySelector(`[data-turn="${d.turn}"]`).focus(); } else if (d.mon) { this.at = turn(this.at, (+d.mon.slice(5, 7)) - (+this.at.slice(5, 7))); this.far = false; this.#fill(); this.#go(); } else if ('far' in d) { this.far = !this.far; this.#fill(); this.pop.querySelector('.pm1').focus(); }
  }
  // 시각 칸: 위아래로 시나 분을 바꾸고, 좌우로 옮겨 간다
  #dial(e) {
    if (e.key === 'Enter') { const v = clock(this.box.value); if (v) this.#set(v); this.#paint(); if (this.pop.matches(':popover-open')) { e.preventDefault(); this.pop.hidePopover(); } else this.#send(); return; }
    if (e.key === 'Escape' && this.pop.matches(':popover-open')) { e.stopPropagation(); return; } if (!/^Arrow/.test(e.key) || e.ctrlKey || e.metaKey || e.shiftKey) return; const min = this.box.selectionStart > 2;
    if (e.altKey) { e.preventDefault(); this.open(); return; } if (/Left|Right/.test(e.key)) { if (/^\d\d:\d\d$/.test(this.box.value)) { e.preventDefault(); this.#part(e.key === 'ArrowRight'); } return; }
    e.preventDefault(); e.stopPropagation(); const d = new Date(), [h, m] = (clock(this.box.value) ?? `${two(d.getHours())}:00`).split(':').map(Number), up = e.key === 'ArrowUp' ? 1 : -1, t = (h * 60 + m + (min ? (up > 0 ? 5 - m % 5 : -(m % 5 || 5)) : up * 60) + 1440) % 1440;
    this.#set(`${two(Math.floor(t / 60))}:${two(t % 60)}`); this.#part(min);
  }
  #walk(e) {
    if (!this.pop.matches(':popover-open')) { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); this.open(); } return; } if (e.key === 'Escape') { e.stopPropagation(); return; } if (this.far || !e.target.dataset.day1) return;
    const w = (noon(this.at).getDay() - week.first + 7) % 7, to = { ArrowLeft: () => move(this.at, -1), ArrowRight: () => move(this.at, 1), ArrowUp: () => move(this.at, -7), ArrowDown: () => move(this.at, 7), PageUp: () => turn(this.at, e.shiftKey ? -12 : -1), PageDown: () => turn(this.at, e.shiftKey ? 12 : 1), Home: () => move(this.at, -w), End: () => move(this.at, 6 - w) }[e.key]; if (!to) return;
    e.preventDefault(); e.stopPropagation(); this.at = to(); this.#fill(); this.#go();
  }
}
customElements.define('at-pick', Pick);
