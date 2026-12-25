// CalDAV(RFC 4791). iCloud, 네이버, Yahoo, Fastmail, Nextcloud처럼 이 약속을 지키는 곳은 모두 같은 코드로 맞춘다.
import * as I from './ics.js';

export class Refused extends Error { constructor(status, more = '') { super(`${status} ${more}`); this.status = status; } }
// 이름표만 보고 읽는 작은 XML 읽개
export function xml(s) {
  const root = { n: '', a: {}, c: [], t: '' }, st = [root], un = v => v.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[e] ?? m));
  for (const m of s.matchAll(/<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<\/([^>\s]+)\s*>|<([^\s/>!]+)((?:\s+[^\s=>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g)) {
    if (m[1] !== undefined) st.at(-1).t += m[1]; else if (m[2]) { if (st.length > 1) st.pop(); } else if (m[3]) { const e = { n: m[3].replace(/^.*:/, '').toLowerCase(), a: Object.fromEntries([...m[4].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(x => [x[1].replace(/^.*:/, '').toLowerCase(), un(x[2] ?? x[3])])), c: [], t: '' }; st.at(-1).c.push(e); if (!m[5]) st.push(e); } else if (m[6]) st.at(-1).t += un(m[6]);
  }
  return root;
}
const all = (e, n) => e.c.flatMap(x => [...(x.n === n ? [x] : []), ...all(x, n)]), one = (e, n) => all(e, n)[0];
const NS = 'xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:s="http://calendarserver.org/ns/" xmlns:a="http://apple.com/ns/ical/"';
const ask = props => `<?xml version="1.0" encoding="utf-8"?><d:propfind ${NS}><d:prop>${props}</d:prop></d:propfind>`;
const near = h => /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/.test(h) || /\.(local|lan|home|internal)$/.test(h) || !h.includes('.');
const site = h => h.split('.').slice(-2).join('.');

// 비밀번호는 암호화된 주소, 처음 적은 곳과 같은 사이트에만 보낸다.
async function call(acc, method, url, { depth, body, head = {}, ok = [] } = {}) {
  const home = new URL(acc.url);
  for (let n = 0; n < 6; n++) {
    const u = new URL(url); if (!(u.protocol === 'https:' || near(u.hostname)) || site(u.hostname) !== site(home.hostname)) throw new Refused(0, u.hostname);
    const r = await fetch(u, { method, redirect: 'manual', signal: AbortSignal.timeout(40_000), body, headers: { authorization: `Basic ${Buffer.from(`${acc.user}:${acc.pass}`).toString('base64')}`, 'user-agent': 'Taveuni', ...(depth !== undefined && { depth: String(depth) }), ...(body && !head['content-type'] && { 'content-type': 'application/xml; charset=utf-8' }), ...head } });
    if ([301, 302, 303, 307, 308].includes(r.status) && r.headers.get('location')) { url = new URL(r.headers.get('location'), u).href; continue; }
    const t = await r.text(); if (!r.ok && !ok.includes(r.status)) throw new Refused(r.status, t.slice(0, 200));
    return { status: r.status, text: t, head: r.headers, url: u.href };
  }
  throw new Refused(310);
}
const rows = r => all(xml(r.text), 'response').map(e => { const good = all(e, 'propstat').filter(p => / 2\d\d/.test(one(p, 'status')?.t ?? ' 200')); return { href: new URL(e.c.find(x => x.n === 'href')?.t.trim() ?? '', r.url).href, status: +(e.c.find(x => x.n === 'status')?.t.match(/ (\d{3})/)?.[1] ?? 200), p: { n: '', a: {}, t: '', c: good.flatMap(p => p.c.filter(x => x.n === 'prop').flatMap(x => x.c)) } }; });

// 주소에서 내 캘린더가 있는 곳을 찾는다.
async function home(acc) {
  if (acc.home) return acc.home;
  const o = new URL(acc.url).origin, tries = [acc.url, `${o}/.well-known/caldav`, `${o}/`, `${o}/remote.php/dav/`, `${o}/caldav/`, `${o}/dav/`]; let last;
  for (const at of [...new Set(tries)]) {
    try {
      const r = await call(acc, 'PROPFIND', at, { depth: 0, body: ask('<d:current-user-principal/><c:calendar-home-set/><d:resourcetype/>') }), p = rows(r)[0]?.p; if (!p) continue;
      const set = q => { const h = one(one(q, 'calendar-home-set') ?? { c: [] }, 'href')?.t.trim(); return h && new URL(h, r.url).href; };
      if (set(p)) return (acc.home = set(p)); const me = one(one(p, 'current-user-principal') ?? { c: [] }, 'href')?.t.trim();
      if (me) { const r2 = await call(acc, 'PROPFIND', new URL(me, r.url).href, { depth: 0, body: ask('<c:calendar-home-set/>') }), h = one(one(rows(r2)[0]?.p ?? { c: [] }, 'calendar-home-set') ?? { c: [] }, 'href')?.t.trim(); if (h) return (acc.home = new URL(h, r2.url).href); }
      if (one(one(p, 'resourcetype') ?? { c: [] }, 'calendar')) return (acc.home = r.url);
    } catch (e) { if (e.status === undefined) throw e; if (last?.status !== 401) last = e; }
  }
  throw last ?? new Refused(404);
}
export async function cals(acc) {
  const at = await home(acc), props = '<d:displayname/><d:resourcetype/><c:supported-calendar-component-set/><a:calendar-color/><s:getctag/><d:sync-token/><d:current-user-privilege-set/>';
  const read = async depth => rows(await call(acc, 'PROPFIND', at, { depth, body: ask(props) }));
  return (await read(1)).filter(r => one(one(r.p, 'resourcetype') ?? { c: [] }, 'calendar') && !one(r.p, 'subscribed')).map(r => {
    const kinds = all(one(r.p, 'supported-calendar-component-set') ?? { c: [] }, 'comp').map(x => x.a.name?.toUpperCase()), may = one(r.p, 'current-user-privilege-set'), can = !may || !may.c.length || ['write', 'write-content', 'bind', 'all'].some(k => one(may, k)), c = (one(r.p, 'calendar-color')?.t ?? '').trim().match(/^#[\da-f]{6}/i)?.[0];
    return { ref: r.href, name: one(r.p, 'displayname')?.t.trim() || decodeURIComponent(r.href.split('/').filter(Boolean).pop()), color: c, ro: !can, event: !kinds.length || kinds.includes('VEVENT'), todo: kinds.includes('VTODO'), tag: one(r.p, 'getctag')?.t || one(r.p, 'sync-token')?.t || '' };
  });
}
// 바뀐 것만 받는다. 이름표(etag)가 같은 파일은 다시 받지 않는다.
export async function pull(acc, cal, items) {
  let l; const filter = k => `<?xml version="1.0" encoding="utf-8"?><c:calendar-query ${NS}><d:prop><d:getetag/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="${k}"/></c:comp-filter></c:filter></c:calendar-query>`;
  try { l = (await Promise.all([cal.event && 'VEVENT', cal.todo && 'VTODO'].filter(Boolean).map(async k => rows(await call(acc, 'REPORT', cal.ref, { depth: 1, body: filter(k) }))))).flat(); } catch (e) { if (e.status === 401) throw e; l = rows(await call(acc, 'PROPFIND', cal.ref, { depth: 1, body: ask('<d:getetag/><d:resourcetype/>') })).filter(r => !one(one(r.p, 'resourcetype') ?? { c: [] }, 'collection')); }
  const now = new Map(l.filter(r => r.status < 300).map(r => [r.href, one(r.p, 'getetag')?.t.trim() ?? ''])), want = [...now].filter(([h, t]) => !items[h] || !t || (items[h].etag !== t && !items[h].edits?.length)).map(([h]) => h); let moved = false;
  for (const h of Object.keys(items)) if (!now.has(h) && !items[h].fresh && !items[h].edits?.length) { delete items[h]; moved = true; }
  for (let i = 0; i < want.length; i += 60) {
    const part = want.slice(i, i + 60), body = `<?xml version="1.0" encoding="utf-8"?><c:calendar-multiget ${NS}><d:prop><d:getetag/><c:calendar-data/></d:prop>${part.map(h => `<d:href>${new URL(h).pathname.replace(/&/g, '&amp;')}</d:href>`).join('')}</c:calendar-multiget>`;
    for (const r of rows(await call(acc, 'REPORT', cal.ref, { depth: 1, body }))) { const t = one(r.p, 'calendar-data')?.t; if (t) { items[r.href] = { etag: one(r.p, 'getetag')?.t.trim() ?? '', text: t }; moved = true; } }
  }
  return moved;
}
const type = { 'content-type': 'text/calendar; charset=utf-8' };
// 내가 고친 사이에 다른 곳에서도 고쳤으면, 저쪽 것을 받아 내가 고친 칸만 다시 얹는다.
export async function push(acc, cal, href, it, redo) {
  if (it.gone) { const r = await call(acc, 'DELETE', href, { head: it.etag ? { 'if-match': it.etag } : {}, ok: [404, 410, 412] }); if (r.status === 412) await call(acc, 'DELETE', href, { ok: [404, 410] }); return null; }
  for (let n = 0; n < 3; n++) {
    const r = await call(acc, 'PUT', href, { body: it.text, head: { ...type, ...(it.fresh ? { 'if-none-match': '*' } : it.etag ? { 'if-match': it.etag } : {}) }, ok: [412, 409] });
    if (r.status < 300) return { etag: r.head.get('etag') ?? '', text: it.text };
    const got = await call(acc, 'GET', href, { ok: [404, 410] }); if (got.status >= 400) { it = { ...it, fresh: true }; continue; }
    it = { etag: got.head.get('etag') ?? '', text: redo(got.text, it.edits), edits: it.edits }; if (!it.etag) { await call(acc, 'PUT', href, { body: it.text, head: type }); return { etag: '', text: it.text }; }
  }
  throw new Refused(412);
}
export const where = (cal, uid) => `${cal.ref.replace(/\/?$/, '/')}${encodeURIComponent(uid)}.ics`;
