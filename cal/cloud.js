// Google 캘린더와 Outlook(Microsoft 365)을 로그인으로 잇는다. 두 회사는 CalDAV 대신 자기 방식만 받는다.
// 로그인 창구의 번호(client id)는 앱을 만든 쪽이 두 회사에 등록해 받는다. ids.json에 없으면 이 방법은 화면에 나오지 않는다.
import fs from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import * as I from './ics.js';
import { Refused } from './dav.js';

let ids = {}; try { ids = JSON.parse(fs.readFileSync(new URL('./ids.json', import.meta.url), 'utf8')); } catch {}
const T = process.env.TAVEUNI_CLOUD ?? ''; // 시험할 때 가짜 서버의 주소
const at = u => (T ? `${T}/${u.replace(/^https:\/\//, '')}` : u);
const HOW = {
  google: { auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', need: ['https://www.googleapis.com/auth/calendar.events', 'https://www.googleapis.com/auth/calendar.calendarlist.readonly'], scope: 'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist.readonly openid email', more: { access_type: 'offline', prompt: 'consent' } },
  microsoft: { auth: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize', token: 'https://login.microsoftonline.com/common/oauth2/v2.0/token', scope: 'offline_access openid email Calendars.ReadWrite', more: { prompt: 'select_account' } },
};
export const can = kind => !!ids[kind]?.id;
const waits = new Map();
export function begin(kind, port) {
  const h = HOW[kind], state = randomBytes(18).toString('base64url'), check = randomBytes(36).toString('base64url'), back = `http://${kind === 'google' ? '127.0.0.1' : 'localhost'}:${port}/auth`;
  waits.clear(); waits.set(state, { kind, check, back, at: Date.now() });
  return `${at(h.auth)}?${new URLSearchParams({ client_id: ids[kind].id, redirect_uri: back, response_type: 'code', scope: h.scope, state, code_challenge: createHash('sha256').update(check).digest('base64url'), code_challenge_method: 'S256', ...h.more })}`;
}
async function token(kind, more) {
  const r = await fetch(at(HOW[kind].token), { method: 'POST', signal: AbortSignal.timeout(20_000), body: new URLSearchParams({ client_id: ids[kind].id, ...(ids[kind].secret && { client_secret: ids[kind].secret }), ...more }) }), j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Refused(j.error === 'invalid_grant' ? 401 : r.status, j.error); return j;
}
export async function finish(q) {
  const w = waits.get(q.get('state') ?? ''); waits.delete(q.get('state') ?? ''); if (!w || Date.now() - w.at > 6e5 || !q.get('code')) return null;
  const j = await token(w.kind, { grant_type: 'authorization_code', code: q.get('code'), redirect_uri: w.back, code_verifier: w.check }); let who = '';
  // 구글의 허락 화면에서는 권한을 하나씩 뺄 수 있다. 하나라도 빠지면 일정을 맞출 수 없다.
  const got = String(j.scope ?? '').split(' '); if (!j.refresh_token || HOW[w.kind].need?.some(s => !got.includes(s))) throw new Refused(-2);
  try { const p = JSON.parse(Buffer.from(j.id_token.split('.')[1], 'base64url')); who = p.email ?? p.preferred_username ?? ''; } catch {}
  return { kind: w.kind, user: who, pass: j.refresh_token, key: j.access_token, till: Date.now() + (j.expires_in - 60) * 1000 };
}
async function call(acc, method, url, body, ok = []) {
  if (!acc.key || Date.now() > (acc.till ?? 0)) { const j = await token(acc.kind, { grant_type: 'refresh_token', refresh_token: acc.pass }); acc.key = j.access_token; acc.till = Date.now() + (j.expires_in - 60) * 1000; if (j.refresh_token) acc.pass = j.refresh_token; }
  const r = await fetch(url.startsWith('http://') ? url : at(url), { method, signal: AbortSignal.timeout(40_000), body: body && JSON.stringify(body), headers: { authorization: `Bearer ${acc.key}`, ...(body && { 'content-type': 'application/json' }), ...(acc.kind === 'microsoft' && { prefer: 'outlook.timezone="UTC"' }) } });
  if (!r.ok && !ok.includes(r.status)) throw new Refused(r.status, (await r.text()).slice(0, 200)); return r.status === 204 || !r.ok ? { status: r.status } : r.json();
}
const p = (name, value, params = {}) => ({ name, params, value }), E = encodeURIComponent, iso = t => new Date(t).toISOString(), plain = h => h.replace(/<br\s*\/?>|<\/(p|div)>/gi, '\n').replace(/<style[\s\S]*?<\/style>|<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim();
const day2 = d => d.replace(/-/g, ''), mins = c => { const b = I.read(c).bell; return typeof b === 'number' ? b : null; };

// ---- Google
const G = 'https://www.googleapis.com/calendar/v3';
const gt = (name, t) => (t.date ? p(name, day2(t.date), { VALUE: 'DATE' }) : t.timeZone ? p(name, day2(iso(I.wall(Date.parse(t.dateTime), t.timeZone))).replace(/[:]|\.\d+Z/g, ''), { TZID: t.timeZone }) : p(name, I.utc(Date.parse(t.dateTime))));
function fromG(l) {
  const comp = e => { const x = e.extendedProperties?.private ?? {}, c = { name: 'VEVENT', subs: [], props: [p('UID', e.recurringEventId ?? e.id), ...(e.start ? [gt('DTSTART', e.start), gt('DTEND', e.end ?? e.start)] : []), ...(e.recurringEventId ? [gt('RECURRENCE-ID', e.originalStartTime)] : []), ...(e.recurrence ?? []).flatMap(r => I.parse(`BEGIN:VCALENDAR\n${r}\nEND:VCALENDAR`).props), ...(e.created ? [p('CREATED', I.utc(Date.parse(e.created)))] : [])] }; const m = { title: e.summary ?? '', note: plain(e.description ?? ''), place: e.location ?? '' }, b = e.reminders?.overrides?.find(r => r.method === 'popup')?.minutes; if (b !== undefined) m.bell = b; I.change(c, m); if (x.taveuni) I.set(c, 'X-TAVEUNI-KIND', x.taveuni); if (x.done === '1') I.set(c, 'X-TAVEUNI-DONE', '1'); if (x.loose === '1') I.set(c, 'X-TAVEUNI-LOOSE', '1'); if (x.color) I.set(c, 'X-TAVEUNI-COLOR', x.color); if (e.status === 'cancelled') I.set(c, 'STATUS', 'CANCELLED'); return c; };
  return I.write(I.wrap(l.map(comp)));
}
function toG(c) {
  const e = I.read(c), t = x => (x.all ? { date: I.date(x.w), dateTime: null, timeZone: null } : { dateTime: iso(I.at(x)), date: null, timeZone: x.tz && x.tz !== 'UTC' ? I.zone(x.tz).name : I.HERE }), end = { ...e.start, w: e.start.w + e.len };
  return { summary: e.title, description: e.note, location: e.place, start: t(e.start), end: t(end), ...(e.rule ? { recurrence: [`RRULE:${e.rule}`, ...c.props.filter(x => x.name === 'EXDATE').map(x => `EXDATE${x.params.VALUE ? `;VALUE=${x.params.VALUE}` : ''}${x.params.TZID ? `;TZID=${x.params.TZID}` : ''}:${x.value}`)] } : I.get(c, 'RECURRENCE-ID') ? {} : { recurrence: [] }), reminders: mins(c) === null ? { useDefault: false, overrides: [] } : { useDefault: false, overrides: [{ method: 'popup', minutes: mins(c) }] }, ...(e.kind !== 'event' && { transparency: 'transparent' }), extendedProperties: { private: { taveuni: e.kind === 'event' ? null : e.kind, done: e.done ? '1' : null, loose: e.loose ? '1' : null, color: e.color || null } } };
}
const google = {
  async cals(acc) { const out = []; let n = ''; do { const j = await call(acc, 'GET', `${G}/users/me/calendarList?maxResults=250${n && `&pageToken=${E(n)}`}`); out.push(...(j.items ?? [])); n = j.nextPageToken; } while (n); return out.filter(c => !c.deleted).map(c => ({ ref: c.id, name: c.summaryOverride ?? c.summary, color: c.backgroundColor, ro: !['owner', 'writer'].includes(c.accessRole), event: true, todo: false, main: !!c.primary, hide: c.selected === false })); },
  async pull(acc, cal, items, keep) {
    let n = '', moved = false, l = []; const full = !keep.token;
    do { const j = await call(acc, 'GET', `${G}/calendars/${E(cal.ref)}/events?maxResults=2500&${full ? `timeMin=${E(iso(Date.now() - 400 * 864e5))}` : `syncToken=${E(keep.token)}`}${n && `&pageToken=${E(n)}`}`, null, [410]); if (j.status === 410) { delete keep.token; keep.raw = {}; for (const k in items) if (!items[k].edits?.length && !items[k].fresh) delete items[k]; return this.pull(acc, cal, items, keep); } l.push(...(j.items ?? [])); n = j.nextPageToken; if (j.nextSyncToken) keep.token = j.nextSyncToken; } while (n);
    const raw = keep.raw ??= {}, hit = new Set(); for (const e of l) { const k = e.recurringEventId ?? e.id; hit.add(k); if (e.status === 'cancelled' && !e.recurringEventId) delete raw[k]; else (raw[k] ??= {})[e.id] = e; }
    for (const k of hit) { const g = raw[k] && Object.values(raw[k]); if (items[k]?.edits?.length) continue; moved = true; if (g?.some(e => !e.recurringEventId)) items[k] = { etag: '', text: fromG(g.sort((a, b) => !!a.recurringEventId - !!b.recurringEventId)) }; else delete items[k]; }
    return moved;
  },
  async push(acc, cal, href, it) {
    const url = `${G}/calendars/${E(cal.ref)}/events`; if (it.gone) { await call(acc, 'DELETE', `${url}/${E(href)}`, null, [404, 410]); return null; }
    const c = I.parse(it.text), m = I.main(c); if (it.fresh) { const e = await call(acc, 'POST', url, { ...toG(m), id: href }, [409]); return { etag: '', text: it.text }; }
    const inst = k => `${href}_${I.read(m).start.all ? day2(I.date(I.wall(+k))) : I.utc(+k)}`;
    for (const e of it.edits) { if (e.do === 'skip') await call(acc, 'DELETE', `${url}/${E(inst(e.key))}`, null, [404, 410]); else if (e.do === 'single') { const o = I.items(c).find(x => I.get(x, 'RECURRENCE-ID') && String(I.at(I.read({ ...x, props: [p('DTSTART', I.get(x, 'RECURRENCE-ID').value, I.get(x, 'RECURRENCE-ID').params)] }).start)) === String(e.key)); if (o) await call(acc, 'PATCH', `${url}/${E(inst(e.key))}`, toG(o)); } else await call(acc, 'PATCH', `${url}/${E(href)}`, toG(m)); }
    return { etag: '', text: it.text };
  },
};

// ---- Microsoft. 되풀이하는 일정은 저쪽이 하루씩 펴서 준다. 고칠 때는 하나 또는 전체를 가리킨다.
const M = 'https://graph.microsoft.com/v1.0/me', DAYS = { SU: 'sunday', MO: 'monday', TU: 'tuesday', WE: 'wednesday', TH: 'thursday', FR: 'friday', SA: 'saturday' };
function toM(c) {
  const e = I.read(c), z = 'UTC', w = t => ({ dateTime: iso(t).slice(0, 19), timeZone: z }), all = e.start.all, a = all ? e.start.w : I.at(e.start), out = { subject: e.title, body: { contentType: 'text', content: e.note }, location: { displayName: e.place }, isAllDay: all, start: w(a), end: w(a + (all ? Math.max(864e5, e.len) : e.len)), isReminderOn: mins(c) !== null, reminderMinutesBeforeStart: mins(c) ?? 0, categories: e.kind === 'event' ? [] : [`Taveuni ${e.kind}`, ...(e.done ? ['Taveuni done'] : []), ...(e.loose ? ['Taveuni loose'] : [])], ...(e.kind !== 'event' && { showAs: 'free' }) };
  if (e.rule) { const r = I.rule(e.rule), d = new Date(e.start.w), type = { DAILY: 'daily', WEEKLY: 'weekly', MONTHLY: 'absoluteMonthly', YEARLY: 'absoluteYearly' }[r.freq]; if (!e.start.all) { out.start = { dateTime: iso(e.start.w).slice(0, 19), timeZone: I.HERE }; out.end = { dateTime: iso(e.start.w + e.len).slice(0, 19), timeZone: I.HERE }; } out.recurrence = { pattern: { type, interval: r.every, ...(type === 'weekly' && { daysOfWeek: (e.rule.match(/BYDAY=([^;]+)/)?.[1].split(',').map(x => DAYS[x]) ?? [Object.values(DAYS)[d.getUTCDay()]]) }), ...(/Monthly|Yearly/.test(type) && { dayOfMonth: d.getUTCDate() }), ...(type === 'absoluteYearly' && { month: d.getUTCMonth() + 1 }) }, range: { type: r.count ? 'numbered' : r.until ? 'endDate' : 'noEnd', startDate: I.date(e.start.w), ...(r.count && { numberOfOccurrences: r.count }), ...(r.until && { endDate: I.date(r.until.w) }) } }; }
  return out;
}
const microsoft = {
  async cals(acc) { return ((await call(acc, 'GET', `${M}/calendars?$top=100`)).value ?? []).map(c => ({ ref: c.id, name: c.name, color: /^#[\da-f]{6}/i.test(c.hexColor) ? c.hexColor : undefined, ro: !c.canEdit, event: true, todo: false, main: !!c.isDefaultCalendar })); },
  async pull(acc, cal, items) {
    let url = `${M}/calendars/${E(cal.ref)}/calendarView?startDateTime=${iso(Date.now() - 100 * 864e5)}&endDateTime=${iso(Date.now() + 400 * 864e5)}&$top=250&$select=id,subject,bodyPreview,start,end,isAllDay,location,categories,isReminderOn,reminderMinutesBeforeStart,seriesMasterId,isCancelled,createdDateTime`; const seen = new Set(); let moved = false;
    while (url) { const j = await call(acc, 'GET', url); for (const e of j.value ?? []) { if (e.isCancelled) continue; seen.add(e.id); if (items[e.id]?.edits?.length) continue; const t = x => (e.isAllDay ? p('', day2(x.dateTime.slice(0, 10)), { VALUE: 'DATE' }) : p('', I.utc(Date.parse(`${x.dateTime.slice(0, 19)}Z`)))), c = { name: 'VEVENT', subs: [], props: [p('UID', e.id), { ...t(e.start), name: 'DTSTART' }, { ...t(e.end), name: 'DTEND' }, p('CREATED', I.utc(Date.parse(e.createdDateTime)))] }; I.change(c, { title: e.subject ?? '', note: e.bodyPreview ?? '', place: e.location?.displayName ?? '', ...(e.isReminderOn && { bell: e.reminderMinutesBeforeStart }) }); c.props = c.props.filter(x => !['LAST-MODIFIED', 'DTSTAMP'].includes(x.name)); const k = e.categories?.find(x => /^Taveuni (todo|memo)$/.test(x)); if (k) I.set(c, 'X-TAVEUNI-KIND', k.slice(8)); if (e.categories?.includes('Taveuni done')) I.set(c, 'X-TAVEUNI-DONE', '1'); if (e.categories?.includes('Taveuni loose')) I.set(c, 'X-TAVEUNI-LOOSE', '1'); const text = I.write(I.wrap([c])); if (items[e.id]?.text !== text) { items[e.id] = { etag: '', text, ...(e.seriesMasterId && { series: e.seriesMasterId }) }; moved = true; } } url = j['@odata.nextLink']; }
    for (const k in items) if (!seen.has(k) && !items[k].fresh && !items[k].edits?.length) { delete items[k]; moved = true; } return moved;
  },
  async push(acc, cal, href, it) {
    const one = `${M}/events/${E(it.whole && it.series ? it.series : href)}`; if (it.gone) { await call(acc, 'DELETE', one, null, [404, 410]); return null; } const m = I.main(I.parse(it.text));
    if (it.fresh) { await call(acc, 'POST', `${M}/calendars/${E(cal.ref)}/events`, toM(m)); return null; } // 새 번호로 다시 받는다
    const b = toM(m); if (it.whole && it.series) { delete b.start; delete b.end; delete b.isAllDay; } await call(acc, 'PATCH', one, b); return { etag: '', text: it.text, ...(it.series && { series: it.series }) };
  },
};
export const clouds = { google, microsoft };
