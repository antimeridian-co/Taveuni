// 이을 수 있는 캘린더. 주소는 서비스가 정한 것이고, 여기 없는 곳도 CalDAV 주소를 적으면 이어진다.
// how: dav는 아이디와 앱 암호로, link는 받아 볼 주소로, google과 microsoft는 로그인으로 잇는다. help는 앱 암호나 주소를 만드는 곳이다.
import { tr, lang } from '../public/lang.js';
export const places = [
  { id: 'google', name: 'Google', how: ['google', 'link'], help: 'https://calendar.google.com/calendar/u/0/r/settings' },
  { id: 'icloud', name: 'Apple iCloud', how: ['dav'], url: 'https://caldav.icloud.com/', help: 'https://account.apple.com/account/manage' },
  { id: 'outlook', name: 'Outlook', how: ['microsoft', 'link'], help: 'https://outlook.live.com/calendar/0/options/calendar/SharedCalendars' },
  { id: 'naver', name: tr`네이버`, how: ['dav'], url: 'https://caldav.calendar.naver.com/', help: 'https://nid.naver.com/user2/help/myInfoV2?m=viewSecurity' },
  { id: 'yahoo', name: 'Yahoo', how: ['dav'], url: 'https://caldav.calendar.yahoo.com/', help: 'https://login.yahoo.com/account/security' },
  { id: 'fastmail', name: 'Fastmail', how: ['dav'], url: 'https://caldav.fastmail.com/', help: 'https://app.fastmail.com/settings/security/integrations' },
  { id: 'gmx', name: 'GMX', how: ['dav'], url: 'https://caldav.gmx.net/' }, { id: 'webde', name: 'WEB.DE', how: ['dav'], url: 'https://caldav.web.de/' },
  { id: 'mailbox', name: 'mailbox.org', how: ['dav'], url: 'https://dav.mailbox.org/caldav/' }, { id: 'posteo', name: 'Posteo', how: ['dav'], url: 'https://posteo.de:8443/' },
  { id: 'infomaniak', name: 'Infomaniak', how: ['dav'], url: 'https://sync.infomaniak.com/' }, { id: 'runbox', name: 'Runbox', how: ['dav'], url: 'https://dav.runbox.com/' },
  { id: 'yandex', name: 'Yandex', how: ['dav'], url: 'https://caldav.yandex.ru/', help: 'https://id.yandex.com/security/app-passwords' },
  { id: 'feishu', name: 'Feishu 飞书', how: ['dav'], url: 'https://caldav.feishu.cn/' }, { id: 'lark', name: 'Lark', how: ['dav'], url: 'https://caldav.larksuite.com/' },
  { id: 'nextcloud', name: 'Nextcloud', how: ['dav'], ask: true }, { id: 'synology', name: 'Synology', how: ['dav'], ask: true },
  { id: 'dav', name: 'CalDAV', how: ['dav'], ask: true }, { id: 'link', name: 'iCal', how: ['link'] },
];
// Google이 공개한 나라별 공휴일. 이름은 쓰는 언어로 받는다.
export const days = { AR: 'es.ar', AU: 'en.australian', AT: 'de.austrian', BR: 'pt-br.brazilian', CA: 'en.canadian', CL: 'es.cl', CN: 'zh.china', CO: 'es.co', DE: 'de.german', DK: 'da.danish', ES: 'es.spain', FI: 'fi.finnish', FR: 'fr.french', GB: 'en.uk', HK: 'zh.hong_kong', ID: 'id.indonesian', IE: 'en.irish', IN: 'en.indian', IT: 'it.italian', JP: 'ja.japanese', KR: 'ko.south_korea', MX: 'es.mexican', MY: 'en.malaysia', NL: 'nl.dutch', NO: 'no.norwegian', NZ: 'en.new_zealand', PH: 'en.philippines', PL: 'pl.polish', PT: 'pt.portuguese', SE: 'sv.swedish', SG: 'en.singapore', TH: 'th.th', TR: 'tr.turkish', TW: 'zh.taiwan', US: 'en.usa', VN: 'vi.vietnamese', ZA: 'en.sa' };
export const holiday = c => (Object.hasOwn(days, c) ? `https://calendar.google.com/calendar/ical/${lang === 'pt' ? 'pt-br' : lang}.${days[c].split('.')[1]}%23holiday%40group.v.calendar.google.com/public/basic.ics` : null);
