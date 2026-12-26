// iCalendar(RFC 5545)를 읽고 쓴다. 모르는 속성은 그대로 두어 다른 앱이 적은 것을 잃지 않는다.
// 부품은 { name, props: [{ name, params, value }], subs }이다.
const DAY = 864e5, WEEK = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

export function parse(text) {
  const root = { name: '', props: [], subs: [] }, stack = [root];
  for (const l of String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n')) {
    if (!l.trim()) continue;
    const m = l.match(/^([\w-]+)((?:;[\w-]+=(?:"[^"]*"|[^;:",]*)(?:,(?:"[^"]*"|[^;:",]*))*)*):(.*)$/s);
    if (!m) continue;
    const name = m[1].toUpperCase();
    if (name === 'BEGIN') { const c = { name: m[3].trim().toUpperCase(), props: [], subs: [] }; stack.at(-1).subs.push(c); stack.push(c); } else if (name === 'END') { if (stack.length > 1) stack.pop(); } else {
      const params = {};
      for (const p of m[2].matchAll(/;([\w-]+)=((?:"[^"]*"|[^;:",]*)(?:,(?:"[^"]*"|[^;:",]*))*)/g)) params[p[1].toUpperCase()] = p[2].replace(/"/g, '');
      stack.at(-1).props.push({ name, params, value: m[3] });
    }
  }
  return root.subs.find(c => c.name === 'VCALENDAR') ?? { name: 'VCALENDAR', props: [], subs: root.subs };
}
// 한 줄은 75바이트를 넘지 않게 접는다.
function fold(s) {
  let out = '', n = 0;
  for (const ch of s) { const b = Buffer.byteLength(ch); if (n + b > 73) { out += '\r\n '; n = 1; } out += ch; n += b; }
  return out;
}
export function write(c) {
  const lines = [`BEGIN:${c.name}`];
  for (const p of c.props) lines.push(fold(`${p.name}${Object.entries(p.params ?? {}).map(([k, v]) => `;${k}=${/[;:,]/.test(v) && !/^[\w@./+-]+(,[\w@./+-]+)*$/.test(v) ? `"${v}"` : v}`).join('')}:${p.value}`));
  return `${lines.join('\r\n')}\r\n${c.subs.map(write).join('')}END:${c.name}\r\n`;
}
export const get = (c, n) => c.props.find(p => p.name === n);
export const text = v => String(v ?? '').replace(/\\([\\;,nN])/g, (_, x) => (x === 'n' || x === 'N' ? '\n' : x));
const esc = v => String(v).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
export function set(c, name, value, params = {}) {
  const at = c.props.findIndex(p => p.name === name);
  if (value === null || value === undefined || value === '') { c.props = c.props.filter(p => p.name !== name); return; }
  const p = { name, params, value }; if (at < 0) c.props.push(p); else c.props[at] = p;
}

// ---- 시각. 벽시계 시각(UTC로 적은 숫자)과 시간대로 나누어 다룬다. all은 종일, tz가 없으면 이 컴퓨터의 시간대다.
export const HERE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const zones = new Map(), OLD = { 'korea standard time': 'Asia/Seoul', 'tokyo standard time': 'Asia/Tokyo', 'china standard time': 'Asia/Shanghai', 'taipei standard time': 'Asia/Taipei', 'singapore standard time': 'Asia/Singapore', 'india standard time': 'Asia/Kolkata', 'se asia standard time': 'Asia/Bangkok', 'w. australia standard time': 'Australia/Perth', 'aus eastern standard time': 'Australia/Sydney', 'new zealand standard time': 'Pacific/Auckland', 'fiji standard time': 'Pacific/Fiji', 'arabian standard time': 'Asia/Dubai', 'russian standard time': 'Europe/Moscow', 'turkey standard time': 'Europe/Istanbul', 'gmt standard time': 'Europe/London', 'greenwich standard time': 'Atlantic/Reykjavik', 'w. europe standard time': 'Europe/Berlin', 'romance standard time': 'Europe/Paris', 'central europe standard time': 'Europe/Budapest', 'central european standard time': 'Europe/Warsaw', 'fle standard time': 'Europe/Kiev', 'gtb standard time': 'Europe/Bucharest', 'israel standard time': 'Asia/Jerusalem', 'south africa standard time': 'Africa/Johannesburg', 'e. south america standard time': 'America/Sao_Paulo', 'argentina standard time': 'America/Buenos_Aires', 'atlantic standard time': 'America/Halifax', 'eastern standard time': 'America/New_York', 'us eastern standard time': 'America/Indianapolis', 'central standard time': 'America/Chicago', 'central standard time (mexico)': 'America/Mexico_City', 'mountain standard time': 'America/Denver', 'us mountain standard time': 'America/Phoenix', 'pacific standard time': 'America/Los_Angeles', 'alaskan standard time': 'America/Anchorage', 'hawaiian standard time': 'Pacific/Honolulu', utc: 'UTC' };
export function zone(z) {
  if (!z) return null;
  if (zones.has(z)) return zones.get(z);
  const name = OLD[z.toLowerCase()] ?? z.replace(/^\/[^/]+\/(?:[^/]+\/)?(?=[A-Z][a-z]+\/)/, '');
  let f = null; try { f = { name, f: new Intl.DateTimeFormat('en-US', { timeZone: name, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }) }; } catch {}
  zones.set(z, f); return f;
}
const drift = (z, t) => { const o = {}; for (const p of z.f.formatToParts(t)) o[p.type] = +p.value; return Date.UTC(o.year, o.month - 1, o.day, o.hour, o.minute, o.second) - Math.floor(t / 1000) * 1000; };
// 시간대를 묻는 일은 느리다. 하루의 처음과 끝이 같으면 그날은 모두 같으므로 날마다 한 번만 묻는다.
const dawn = (z, d) => { z.days ??= new Map(); let v = z.days.get(d); if (v === undefined) { if (z.days.size > 40000) z.days.clear(); z.days.set(d, v = drift(z, d * DAY)); } return v; };
const shift = (z, t) => { const d = Math.floor(t / DAY), v = dawn(z, d); return v === dawn(z, d + 1) ? v : drift(z, t); };
// 벽시계 시각을 실제 시각으로, 실제 시각을 벽시계 시각으로
export function real(w, tz) { const z = zone(tz ?? HERE) ?? zone(HERE); let t = w - shift(z, w); t = w - shift(z, t); return t; }
export const wall = (t, tz) => t + shift(zone(tz ?? HERE) ?? zone(HERE), t);

function time(p) {
  const m = p?.value.trim().match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?/);
  if (!m) return null;
  const all = !m[4]; return { w: Date.UTC(m[1], m[2] - 1, m[3], m[4] ?? 0, m[5] ?? 0, m[6] ?? 0), all, tz: all ? null : m[7] ? 'UTC' : zone(p.params.TZID) ? p.params.TZID : null };
}
export const at = t => (t.all ? real(t.w) : real(t.w, t.tz));
const pad = (n, l = 2) => String(n).padStart(l, '0');
const stamp = (w, all) => { const d = new Date(w), day = `${pad(d.getUTCFullYear(), 4)}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`; return all ? day : `${day}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`; };
export const utc = t => `${stamp(t, false)}Z`;
export const date = w => { const d = new Date(w); return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
function long(v) { const m = String(v).match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/); return m ? (m[1] === '-' ? -1 : 1) * ((+m[2] || 0) * 7 * DAY + (+m[3] || 0) * DAY + (+m[4] || 0) * 36e5 + (+m[5] || 0) * 6e4 + (+m[6] || 0) * 1e3) : null; }

// ---- 되풀이. 벽시계 시각의 목록을 차례로 낸다.
export function rule(v) {
  const r = Object.fromEntries(String(v).toUpperCase().split(';').map(x => x.split('=')));
  return { freq: r.FREQ, every: Math.max(1, +r.INTERVAL || 1), count: +r.COUNT || 0, until: r.UNTIL ? time({ value: r.UNTIL, params: {} }) : null, days: (r.BYDAY ?? '').split(',').filter(Boolean).map(x => ({ n: parseInt(x) || 0, d: WEEK.indexOf(x.slice(-2)) })), dates: (r.BYMONTHDAY ?? '').split(',').filter(Boolean).map(Number), months: (r.BYMONTH ?? '').split(',').filter(Boolean).map(Number), pos: (r.BYSETPOS ?? '').split(',').filter(Boolean).map(Number), start: Math.max(0, WEEK.indexOf(r.WKST ?? 'MO')) };
}
function* walk(first, r, tz, all) {
  const d0 = new Date(first), clock = first % DAY + (first < 0 && first % DAY ? DAY : 0), y0 = d0.getUTCFullYear(), m0 = d0.getUTCMonth(), day0 = d0.getUTCDate(), dow = w => new Date(w).getUTCDay();
  const until = r.until ? (r.until.all || all ? r.until.w + (r.until.all && !all ? DAY - 1 : 0) : r.until.tz === 'UTC' ? wall(r.until.w, tz) : r.until.w) : Infinity, inMonth = w => !r.months.length || r.months.includes(new Date(w).getUTCMonth() + 1);
  const month = (y, m) => {
    const start = Date.UTC(y, m, 1), n = Math.round((Date.UTC(y, m + 1, 1) - start) / DAY), out = new Set();
    const byDate = () => r.dates.map(x => (x < 0 ? n + x + 1 : x)).filter(x => x >= 1 && x <= n), byDay = () => r.days.flatMap(({ n: k, d }) => { const l = []; for (let i = 1 + ((d - dow(start) + 7) % 7); i <= n; i += 7) l.push(i); return !k ? l : l[k > 0 ? k - 1 : l.length + k] ?? []; });
    let l = r.dates.length && r.days.length ? byDate().filter(x => byDay().includes(x)) : r.dates.length ? byDate() : r.days.length ? byDay() : day0 <= n ? [day0] : [];
    for (const x of l) out.add(start + (x - 1) * DAY);
    return [...out].sort((a, b) => a - b);
  };
  let n = 0, empty = 0;
  for (let i = 0; i < 20000 && empty < 1000; i++) {
    let set = [];
    if (r.freq === 'DAILY') { const w = first - clock + i * r.every * DAY; if (inMonth(w) && (!r.days.length || r.days.some(x => x.d === dow(w))) && (!r.dates.length || r.dates.includes(new Date(w).getUTCDate()))) set = [w]; }
    else if (r.freq === 'WEEKLY') { const base = first - clock, head = base - ((dow(base) - r.start + 7) % 7) * DAY + i * r.every * 7 * DAY; set = (r.days.length ? r.days.map(x => x.d) : [dow(base)]).map(d => head + ((d - r.start + 7) % 7) * DAY).filter(inMonth).sort((a, b) => a - b); }
    else if (r.freq === 'MONTHLY') { const k = m0 + i * r.every; set = month(y0 + Math.floor(k / 12), k % 12).filter(inMonth); }
    else if (r.freq === 'YEARLY') {
      const y = y0 + i * r.every;
      if (r.days.length && !r.months.length && r.days.some(x => x.n)) { const a = Date.UTC(y, 0, 1), len = Math.round((Date.UTC(y + 1, 0, 1) - a) / DAY); set = r.days.flatMap(({ n: k, d }) => { const l = []; for (let j = (d - dow(a) + 7) % 7; j < len; j += 7) l.push(a + j * DAY); return !k ? l : l[k > 0 ? k - 1 : l.length + k] ?? []; }).sort((a, b) => a - b); }
      else set = (r.months.length ? r.months.map(x => x - 1) : [m0]).flatMap(m => month(y, m)).sort((a, b) => a - b);
    } else { yield first; return; }
    if (r.pos.length) set = r.pos.map(p => set[p > 0 ? p - 1 : set.length + p]).filter(x => x !== undefined).sort((a, b) => a - b);
    empty = set.length ? 0 : empty + 1;
    for (const d of set) { const w = d + clock; if (w < first) continue; if (w > until || (r.count && n >= r.count)) return; n++; yield w; }
  }
}

// ---- 일정 하나를 앱이 쓰는 모양으로 옮긴다.
const KINDS = ['VEVENT', 'VTODO', 'VJOURNAL'];
export const mark = c => (get(c, 'X-TAVEUNI-KIND')?.value ?? (/(^|,)Taveuni memo(,|$)/.test(get(c, 'CATEGORIES')?.value ?? '') ? 'memo' : /(^|,)Taveuni todo(,|$)/.test(get(c, 'CATEGORIES')?.value ?? '') ? 'todo' : ''));
export function read(c) {
  const start = time(get(c, 'DTSTART')) ?? time(get(c, 'DUE')), due = time(get(c, 'DUE')), kind = c.name === 'VTODO' ? 'todo' : mark(c) || (c.name === 'VJOURNAL' ? 'memo' : 'event');
  const endP = time(get(c, 'DTEND')), dur = long(get(c, 'DURATION')?.value), len = !start ? 0 : endP ? Math.max(0, start.all ? endP.w - start.w : at(endP) - at(start)) : dur !== null ? Math.max(0, dur) : start.all ? DAY : 0;
  const bell = c.subs.find(x => x.name === 'VALARM' && /DISPLAY|AUDIO/i.test(get(x, 'ACTION')?.value ?? 'DISPLAY')), trig = bell && long(get(bell, 'TRIGGER')?.value);
  return {
    uid: get(c, 'UID')?.value ?? '', kind, title: text(get(c, 'SUMMARY')?.value).trim(), note: text(get(c, 'DESCRIPTION')?.value).trim(), place: text(get(c, 'LOCATION')?.value).trim(), start: due && kind === 'todo' ? due : start, len, rule: get(c, 'RRULE')?.value ?? '',
    done: /COMPLETED/i.test(get(c, 'STATUS')?.value ?? '') || !!get(c, 'COMPLETED') || get(c, 'X-TAVEUNI-DONE')?.value === '1', off: /CANCELLED/i.test(get(c, 'STATUS')?.value ?? ''), bell: typeof trig === 'number' ? Math.round(-trig / 6e4) : null, loose: get(c, 'X-TAVEUNI-LOOSE')?.value === '1' || (kind === 'todo' && !start), color: get(c, 'X-TAVEUNI-COLOR')?.value ?? get(c, 'COLOR')?.value ?? '', made: time(get(c, 'CREATED'))?.w ?? time(get(c, 'DTSTAMP'))?.w ?? 0,
  };
}
// 한 파일 안의 일정을 from과 to 사이의 하루하루로 편다. key는 되풀이 가운데 어느 것인지 가리킨다.
export function spread(cal, from, to, want) {
  const l = cal.subs.filter(c => KINDS.includes(c.name)), out = [];
  for (const c of l.filter(c => !get(c, 'RECURRENCE-ID'))) {
    const e = read(c); if (e.off || (want && !want(e))) continue;
    if (!e.start) { out.push({ ...e, key: '', at: null, end: null }); continue; }
    const s = e.start, over = new Map(l.filter(x => get(x, 'RECURRENCE-ID') && (get(x, 'UID')?.value ?? '') === e.uid).map(x => [at(time(get(x, 'RECURRENCE-ID')) ?? s), x]));
    const skip = new Set(c.props.filter(p => p.name === 'EXDATE').flatMap(p => p.value.split(',').map(v => { const t = time({ value: v, params: p.params }); return t && at(t); })));
    const one = (e, w, key, st = s) => { const a = st.all ? real(w) : real(w, st.tz), z = st.all ? real(w + Math.max(DAY, e.len)) : a + e.len; if (z > from || (a >= from && z === a)) if (a < to) out.push({ ...e, key, at: a, end: z, all: st.all, day: date(st.all ? w : wall(a)), last: date(st.all ? w + Math.max(DAY, e.len) - DAY : wall(Math.max(a, z - 1))) }); };
    if (!e.rule || e.loose) { one(e, s.w, ''); continue; }
    const more = c.props.filter(p => p.name === 'RDATE').flatMap(p => p.value.split(',').map(v => time({ value: v, params: p.params })?.w).filter(x => x !== undefined));
    const r = rule(e.rule), far = (s.all ? to + DAY : wall(to, s.tz)) + DAY, near = Math.min(from, ...[]) - e.len - 2 * DAY; let guard = 0;
    const each = w => { const t = s.all ? real(w) : real(w, s.tz); if (skip.has(t)) return; const o = over.get(t); if (o) { over.delete(t); const x = read(o); if (!x.off && x.start) one({ ...x, rule: e.rule }, x.start.w, String(t), x.start); return; } if (t < near) return; one(e, w, String(t)); };
    for (const w of walk(s.w, r, s.tz, s.all)) { if (w > far || guard++ > 30000) break; if (w >= near) each(w); } // 보는 날짜보다 앞선 것은 시간대를 따지지 않고 넘긴다
    for (const w of more) each(w);
    for (const [t, o] of over) { const x = read(o); if (!x.off && x.start) one({ ...x, rule: e.rule }, x.start.w, String(t), x.start); }
  }
  return out;
}

// ---- 고치기. m에 있는 것만 바꾼다. start와 end는 'YYYY-MM-DD' 또는 'YYYY-MM-DDTHH:mm'이고 이 컴퓨터의 시각이다.
const given = s => { const m = String(s ?? '').match(/^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d))?$/); return m ? { w: Date.UTC(m[1], m[2] - 1, m[3], m[4] ?? 0, m[5] ?? 0), all: !m[4] } : null; };
export function stampOf(w, all) { return all ? { value: stamp(w, true), params: { VALUE: 'DATE' } } : { value: `${stamp(real(w), false)}Z`, params: {} }; }
export function change(c, m) {
  const todo = c.name === 'VTODO', now = Date.now();
  if ('title' in m) set(c, 'SUMMARY', esc(m.title || ' '));
  if ('note' in m) set(c, 'DESCRIPTION', m.note && esc(m.note));
  if ('place' in m) set(c, 'LOCATION', m.place && esc(m.place));
  if ('color' in m) set(c, 'X-TAVEUNI-COLOR', m.color);
  if ('start' in m) {
    const s = given(m.start), e = given(m.end);
    if (!s) { for (const k of ['DTSTART', 'DUE', 'DTEND', 'DURATION', 'RRULE']) set(c, k, null); } else {
      // 되풀이하는 일정은 이름 있는 시간대로 적어야 서머타임이 바뀌어도 같은 시각에 온다.
      const put = (k, t) => { if (t.all) set(c, k, stamp(t.w, true), { VALUE: 'DATE' }); else if (get(c, 'RRULE') || m.rule) set(c, k, stamp(t.w, false), { TZID: HERE }); else { const x = stampOf(t.w, false); set(c, k, x.value, x.params); } };
      set(c, 'DURATION', null);
      if (todo) { put('DUE', s); set(c, 'DTSTART', null); if (get(c, 'RRULE') || m.rule) put('DTSTART', s); } else { put('DTSTART', s); const end = e && e.w >= s.w && e.all === s.all ? e : { w: s.w + (s.all ? 0 : 36e5), all: s.all }; put('DTEND', s.all ? { w: end.w + DAY, all: true } : end); }
    }
  }
  if ('rule' in m) set(c, 'RRULE', m.rule || null);
  if ('bell' in m) { c.subs = c.subs.filter(x => x.name !== 'VALARM'); if (typeof m.bell === 'number') c.subs.push({ name: 'VALARM', subs: [], props: [{ name: 'ACTION', params: {}, value: 'DISPLAY' }, { name: 'DESCRIPTION', params: {}, value: get(c, 'SUMMARY')?.value ?? '' }, { name: 'TRIGGER', params: {}, value: `-PT${Math.max(0, Math.round(m.bell))}M` }] }); }
  if ('done' in m) { if (todo) { set(c, 'STATUS', m.done ? 'COMPLETED' : 'NEEDS-ACTION'); set(c, 'COMPLETED', m.done ? utc(now) : null); set(c, 'PERCENT-COMPLETE', m.done ? '100' : null); } else set(c, 'X-TAVEUNI-DONE', m.done ? '1' : null); }
  if ('loose' in m) set(c, 'X-TAVEUNI-LOOSE', m.loose ? '1' : null);
  set(c, 'LAST-MODIFIED', utc(now)); set(c, 'DTSTAMP', utc(now)); set(c, 'SEQUENCE', String((+get(c, 'SEQUENCE')?.value || 0) + 1));
  return c;
}
// kind가 todo이고 그 캘린더가 할 일을 받으면 VTODO로, 아니면 종일 일정으로 적는다. 날짜 없는 메모는 적은 날에 둔다.
export function make(m, { todo = false, uid }) {
  const as = m.kind === 'todo' && todo ? 'VTODO' : 'VEVENT', c = { name: as, subs: [], props: [{ name: 'UID', params: {}, value: uid }, { name: 'CREATED', params: {}, value: utc(Date.now()) }] };
  if (as === 'VEVENT' && m.kind !== 'event') { set(c, 'X-TAVEUNI-KIND', m.kind); set(c, 'CATEGORIES', `Taveuni ${m.kind}`); set(c, 'TRANSP', 'TRANSPARENT'); if (!m.start) m = { ...m, start: date(wall(Date.now())), loose: true }; }
  change(c, m); set(c, 'SEQUENCE', '0'); if (as === 'VTODO' && !('done' in m)) set(c, 'STATUS', 'NEEDS-ACTION');
  return wrap([c]);
}
export const wrap = subs => { const cal = { name: 'VCALENDAR', props: [{ name: 'VERSION', params: {}, value: '2.0' }, { name: 'PRODID', params: {}, value: '-//Antimeridian//Taveuni//EN' }], subs }; zoned(cal); return cal; };
// 이름 있는 시간대를 쓴 일정에는 그 시간대의 정의를 함께 적는다.
export function zoned(cal) {
  const used = new Set(cal.subs.filter(c => c.name !== 'VTIMEZONE').flatMap(c => c.props.map(p => p.params?.TZID).filter(Boolean))), have = new Set(cal.subs.filter(c => c.name === 'VTIMEZONE').map(c => get(c, 'TZID')?.value));
  const off = ms => { const a = Math.abs(ms) / 6e4; return `${ms < 0 ? '-' : '+'}${pad(Math.floor(a / 60))}${pad(a % 60)}`; };
  for (const id of used) if (!have.has(id) && zone(id)) {
    const z = zone(id), y = new Date().getUTCFullYear(), a = shift(z, Date.UTC(y, 0, 1)), subs = []; let was = a;
    const part = (name, w, from, to, r) => subs.push({ name, subs: [], props: [{ name: 'DTSTART', params: {}, value: stamp(w, false) }, { name: 'TZOFFSETFROM', params: {}, value: off(from) }, { name: 'TZOFFSETTO', params: {}, value: off(to) }, ...(r ? [{ name: 'RRULE', params: {}, value: r }] : [])] });
    for (let h = 0; h < 366 * 24; h++) { const t = Date.UTC(y, 0, 1) + h * 36e5, o = shift(z, t); if (o !== was) { const w = t + was, d = new Date(w), n = Math.ceil(d.getUTCDate() / 7), last = d.getUTCDate() + 7 > new Date(Date.UTC(y, d.getUTCMonth() + 1, 0)).getUTCDate(); part(o > was ? 'DAYLIGHT' : 'STANDARD', Date.UTC(1970, d.getUTCMonth(), 1, d.getUTCHours()) + 0, was, o, `FREQ=YEARLY;BYMONTH=${d.getUTCMonth() + 1};BYDAY=${last ? -1 : n}${WEEK[d.getUTCDay()]}`); was = o; } }
    if (!subs.length) part('STANDARD', Date.UTC(1970, 0, 1), a, a);
    cal.subs.unshift({ name: 'VTIMEZONE', props: [{ name: 'TZID', params: {}, value: id }], subs });
  }
  return cal;
}
// 되풀이 가운데 하나만 빼거나 고친다. key는 spread가 준 것이다.
export function skip(cal, uid, key) { const c = cal.subs.find(x => KINDS.includes(x.name) && !get(x, 'RECURRENCE-ID') && get(x, 'UID')?.value === uid), s = c && time(get(c, 'DTSTART') ?? get(c, 'DUE')); if (!s) return; cal.subs = cal.subs.filter(x => !(get(x, 'RECURRENCE-ID') && get(x, 'UID')?.value === uid && at(time(get(x, 'RECURRENCE-ID'))) === +key)); const w = s.all ? wall(+key) : +key; c.props.push({ name: 'EXDATE', params: s.all ? { VALUE: 'DATE' } : {}, value: s.all ? stamp(w, true) : `${stamp(+key, false)}Z` }); }
export function single(cal, uid, key, m) {
  const was = cal.subs.find(x => get(x, 'RECURRENCE-ID') && get(x, 'UID')?.value === uid && at(time(get(x, 'RECURRENCE-ID'))) === +key); if (was) return void change(was, m);
  const c = cal.subs.find(x => KINDS.includes(x.name) && !get(x, 'RECURRENCE-ID') && get(x, 'UID')?.value === uid); if (!c) return;
  const o = structuredClone(c), s = time(get(c, 'DTSTART')), e = read(c), n = d => { const w = s.all ? wall(+key) + d : +key + d; return s.all ? [stamp(w, true), { VALUE: 'DATE' }] : [`${stamp(w, false)}Z`, {}]; };
  o.props = o.props.filter(p => !['RRULE', 'EXDATE', 'RDATE', 'DURATION'].includes(p.name)); set(o, 'DTSTART', ...n(0)); set(o, 'DTEND', ...n(e.len)); set(o, 'RECURRENCE-ID', ...n(0)); change(o, { ...m, rule: '' }); cal.subs.push(o);
}
// 되풀이 전체의 시각을 옮기면, 빼 둔 날과 따로 고친 날도 같은 만큼 옮겨 짝을 맞춘다.
export function slide(cal, uid, a, b) {
  if (!a.rule || !b.rule || !a.start || !b.start) return; const d = (b.start.all ? b.start.w : wall(at(b.start), HERE)) - (a.start.all ? a.start.w : wall(at(a.start), HERE)), flip = a.start.all !== b.start.all; if (!d && !flip) return;
  const move = (p, v) => { const t = time({ value: v, params: p.params }); if (!t) return v; return t.all ? stamp(t.w + d, true) : t.tz === 'UTC' ? `${stamp(real(wall(t.w, HERE) + d, HERE), false)}Z` : stamp(t.w + d, false); };
  cal.subs = cal.subs.filter(c => !(flip && get(c, 'RECURRENCE-ID') && get(c, 'UID')?.value === uid));
  for (const c of cal.subs.filter(c => get(c, 'UID')?.value === uid)) { if (flip) c.props = c.props.filter(p => p.name !== 'EXDATE'); for (const p of c.props) if (p.name === 'EXDATE' || p.name === 'RECURRENCE-ID') p.value = p.value.split(',').map(v => move(p, v)).join(','); }
}
export const main = (cal, uid) => cal.subs.find(c => KINDS.includes(c.name) && !get(c, 'RECURRENCE-ID') && (!uid || get(c, 'UID')?.value === uid));
export const items = cal => cal.subs.filter(c => KINDS.includes(c.name));
