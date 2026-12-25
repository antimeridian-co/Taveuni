// 이 컴퓨터의 화면들이 함께 쓰는 그리기 도구
import { tr, place } from './lang.js';
export const el = (tag, cls = '', html = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
export const put = (e, s) => { if (e._h !== s) { e._h = s; e.innerHTML = s; } };
// 줄은 이름표로 찾아 그 자리에서 값만 바꾼다
export function rows(at, list, make, fill) { const have = new Map([...at.children].map(e => [e.dataset.k, e])); list.forEach((x, i) => { let e = have.get(x.key); if (!e) { e = make(x); e.dataset.k = x.key; } have.delete(x.key); if (at.children[i] !== e) at.insertBefore(e, at.children[i] ?? null); fill(e, x); }); for (const e of have.values()) e.remove(); }
export function canvas(c, draw1) { const w = c.clientWidth, h = c.clientHeight, d = devicePixelRatio || 1; if (!w || !h) return; if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); } const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); draw1(g, w, h); }
export const hm = t => new Date(t).toLocaleTimeString(place, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), hms = t => new Date(t).toLocaleTimeString(place, { hourCycle: 'h23' });
export const gb = v => (v >= 1000 ? `${(v / 1024).toFixed(1)}GB` : `${Math.round(v)}MB`), pct = v => (v > 0 && v < 1 ? tr`1% 미만` : `${Math.round(v)}%`);
export const big = b => { const v = b / 1048576; return v >= 1024000 ? `${(v / 1048576).toFixed(1)}TB` : v >= 102400 ? `${Math.round(v / 1024)}GB` : v >= 1000 ? `${(v / 1024).toFixed(1)}GB` : v >= 1 ? `${Math.round(v)}MB` : v > 0 ? tr`1MB 미만` : '0'; };
export const low = s => s.charAt(0).toLowerCase() + s.slice(1), ago = ms => low(ms < 5000 ? tr`지금` : ms < 60000 ? tr`${Math.round(ms / 1000)}초 전` : ms < 3600000 ? tr`${Math.floor(ms / 60000)}분 전` : ms < 86400000 ? tr`${Math.floor(ms / 3600000)}시간 전` : ms < 86400000 * 60 ? tr`${Math.floor(ms / 86400000)}일 전` : ms < 86400000 * 730 ? tr`${Math.floor(ms / 86400000 / 30.4)}개월 전` : tr`${Math.floor(ms / 86400000 / 365)}년 전`);
export const span = m => (m >= 60 ? tr`${Math.floor(m / 60)}시간${m % 60 ? tr` ${m % 60}분` : ''}` : tr`${m}분`);
const T = document.querySelector('#tip');
export function tip(e, s) { T.hidden = !s; if (!s) return; T.textContent = s; const w = T.offsetWidth; T.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, e.clientX - w / 2))}px`; T.style.top = `${Math.max(8, e.clientY - 12 - T.offsetHeight)}px`; }
