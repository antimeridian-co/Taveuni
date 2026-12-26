// 말로 적고, 답변을 소리로 듣는다. 설정에서 고른 AI의 음성을 쓰고, 고르지 않았으면 컴퓨터의 것을 쓴다.
// 컴퓨터의 것: 앱 창에서는 받아쓰기를 켜고, 브라우저에서 열었으면 브라우저의 음성 인식을 쓴다.
import { lang, place } from './lang.js';
import { inApp, tell } from './frame.js';
const Rec = window.SpeechRecognition ?? window.webkitSpeechRecognition, talk = window.speechSynthesis, canTape = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
export const canHear = inApp || !!Rec || canTape, canSay = !!talk;
let rec = null, turn = 0, told = () => {}, G = null;
export const now = { ear: false, wait: false, id: null, from: 0 }; // ear: 듣는 중, wait: 글로 옮기는 중, id: 읽고 있는 답변, from: 듣기 시작한 때
export function watch(f) { told = f; talk?.addEventListener?.('voiceschanged', f); }
// 서버와 설정. ask는 보내기, likes와 list는 지금의 설정과 음성이 되는 AI, wrong은 안 되었을 때 알리기
export function wire(g) { G = g; }
export const via = k => { const id = G?.likes()[k]; return (id && G.list().find(v => v.id === id && v.on && (k === 'ear' || v.voices.length))) || null; };
const waits = new Map(); let count = 0;
const ask = m => new Promise(ok => { const n = ++count, end = r => { clearTimeout(late); waits.delete(n); ok(r); }, late = setTimeout(() => end({ why: ' ' }), 90_000); waits.set(n, end); if (!G.ask({ ...m, n })) end({ why: ' ' }); });
export const got = m => waits.get(m.n)?.(m);

// ---- 말로 적기
const put = (box, a, b, t) => { const s = a + (a && t && !/\s$/.test(a) ? ' ' : '') + t; box.value = s + b; box.setSelectionRange(s.length, s.length); box.dispatchEvent(new Event('input', { bubbles: true })); };
export function hear(box, wrong) {
  const ai = canTape && via('ear'); if (ai) return tape(box, wrong, ai);
  if (inApp) { box.focus(); tell('voice'); return; }
  if (!Rec) return wrong('none');
  if (rec) return rec.stop();
  const a = box.value.slice(0, box.selectionStart), b = box.value.slice(box.selectionEnd);
  rec = Object.assign(new Rec(), { lang: place, continuous: true, interimResults: true }); const mine = rec;
  rec.onresult = e => { if (rec === mine) put(box, a, b, [...e.results].map(r => r[0].transcript.trim()).join(' ')); };
  rec.onerror = e => { if (!['no-speech', 'aborted'].includes(e.error)) wrong(e.error); }; rec.onend = () => { if (rec === mine) { rec = null; now.ear = false; told(); } };
  try { rec.start(); now.ear = true; now.from = 0; } catch { rec = null; wrong(''); } box.focus(); told();
}
// 녹음해서 AI에게 보낸다. 한 번 더 누르면 멈추고 옮긴다.
let reel = null;
async function tape(box, wrong, ai) {
  if (now.wait) return; if (reel) return reel.stop?.();
  const mine = reel = {}; let mic;
  try { mic = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }); } catch (e) { if (reel === mine) reel = null; return wrong(e.name === 'NotFoundError' ? 'no-mic' : 'not-allowed'); }
  const free = () => mic.getTracks().forEach(t => t.stop()); if (reel !== mine) return free();
  const r = new MediaRecorder(mic), parts = [], end = setTimeout(() => mine.stop(), ai.most * 1000); r.ondataavailable = e => parts.push(e.data);
  mine.stop = () => { if (r.state !== 'inactive') r.stop(); }; mine.drop = () => { mine.off = true; mine.stop(); };
  r.onstop = async () => {
    clearTimeout(end); free(); if (reel === mine) { reel = null; now.ear = false; } if (mine.off) return told();
    now.wait = true; told(); let m; try { const w = await wav(new Blob(parts, { type: r.mimeType })); m = w.quiet ? { why: 'quiet' } : await ask({ op: 'ear', data: w.data, lang }); } catch { m = { why: ' ' }; } now.wait = false; told();
    if (m.why || !m.text) return wrong(m.why === 'quiet' || !m.why ? 'quiet' : 'said', m.why?.trim());
    if (!box.isConnected || mine.off) return; put(box, box.value.slice(0, box.selectionStart), box.value.slice(box.selectionEnd), m.text); box.focus();
  };
  r.start(); now.ear = true; now.from = Date.now(); box.focus(); told();
}
// 어느 AI나 받는 형식(16kHz, 한 줄기, WAV)으로 바꾼다. 조용하기만 하면 보내지 않는다.
async function wav(blob) {
  const RATE = 16000, a = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await blob.arrayBuffer()), n = a.length, v = new DataView(new ArrayBuffer(44 + n * 2)), l = Array.from({ length: a.numberOfChannels }, (_, i) => a.getChannelData(i)); let top = 0;
  for (const [i, x] of [[0, 'RIFF'], [8, 'WAVEfmt '], [36, 'data']]) for (let k = 0; k < x.length; k++) v.setUint8(i + k, x.charCodeAt(k));
  v.setUint32(4, 36 + n * 2, true); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { let s = 0; for (const c of l) s += c[i]; s = Math.max(-1, Math.min(1, s / l.length)); top = Math.max(top, Math.abs(s)); v.setInt16(44 + i * 2, s * 32767, true); }
  const data = await new Promise(ok => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1]); f.readAsDataURL(new Blob([v])); }); return { data, quiet: n < RATE * .3 || top < .008 };
}
export function deaf() { if (reel) { const r = reel; reel = null; now.ear = false; r.drop?.(); told(); } if (rec) { const r = rec; rec = null; now.ear = false; r.abort(); told(); } }

// ---- 소리로 듣기
// 읽을 글만 남긴다. 코드는 건너뛰고, 표는 칸을 쉼표로 잇는다.
export const bare = t => t.replace(/```[\s\S]*?(?:```|$)/g, '\n').replace(/^\s*\|(.*?)\|?\s*$/gm, (_, r) => (/^[\s|:-]+$/.test(r) ? '' : r.split('|').map(x => x.trim()).filter(Boolean).join(', '))).replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/<?https?:\/\/\S+/g, '').replace(/^\s*(?:[-*•>]|#{1,6})\s+/gm, '').replace(/\*+|`+|~~/g, '').trim();
// 문장마다 끊고, 짧은 문장은 이어 붙인다. 한 번에 긴 글을 주면 도중에 멈추는 목소리가 있다.
const cut = (t, most = () => 160) => t.split(/(?<=[.!?。！？])\s+|(?<=[。！？])|\n+/).map(x => x.trim()).filter(x => /[\p{L}\p{N}]/u.test(x)).reduce((l, x) => { const p = l.at(-1); if (p && p.length + x.length < most(l.length)) l[l.length - 1] = `${p} ${x}`; else l.push(x); return l; }, []);
const good = v => v.localService * 2 + /natural|premium|enhanced/i.test(v.name); // 이 컴퓨터 안에서 말하는 목소리를 먼저 쓴다. 온라인 목소리는 읽을 글을 그 회사로 보내므로 고를 때만 쓴다.
const tongue = s => (/[가-힣]/.test(s) ? 'ko' : /[ぁ-ヿ]/.test(s) ? 'ja' : /[一-龥]/.test(s) ? 'zh' : ['ko', 'ja', 'zh'].includes(lang) ? 'en' : lang);
export const voices = (l = lang) => (talk?.getVoices() ?? []).filter(v => v.lang.slice(0, 2).toLowerCase() === l).sort((a, b) => good(b) - good(a) || b.default - a.default);
export const label = v => v.name.replace(/^(Microsoft|Google)\s+/, '').replace(/\s+-\s+.*$/, '').replace(/\s+Online(\s+\(Natural\))?$/, '');
export function speak(id, text, { voice = '', rate = 1, more = false } = {}) {
  if (!talk) return; if (!more || now.id === null) hush(); const mine = turn;
  if (via('mouth')) { line.push(...cut(bare(text), n => (n < 2 ? 160 : 480)).flatMap(s => s.match(/[\s\S]{1,900}/g)).map(s => ({ id, s, rate }))); if (!line.length) return; now.id ??= id; told(); if (going !== mine) read(mine); return; }
  const l = cut(bare(text)); if (!l.length) return;
  l.forEach((s, i) => {
    const u = new SpeechSynthesisUtterance(s), own = voices(tongue(s)), v = own.find(x => x.name === voice) ?? (own[0]?.localService ? own[0] : null); if (v) u.voice = v; u.lang = v?.lang ?? tongue(s); u.rate = rate;
    if (!i) u.onstart = () => { if (mine === turn) { now.id = id; told(); } }; if (i === l.length - 1) u.onend = u.onerror = () => { if (mine === turn && now.id === id) { now.id = null; told(); } }; talk.speak(u);
  });
  now.id ??= id; told();
}
// AI의 목소리로 읽는다. 읽는 동안 다음 조각을 미리 받아 끊기지 않게 한다.
const line = []; let going = -1, sound = null;
const fetch1 = a => (a.got ??= ask({ op: 'say', text: a.s, lang: tongue(a.s) }));
async function read(mine) {
  going = mine;
  while (line.length && mine === turn) {
    const a = line[0], r = await fetch1(a); if (mine !== turn) return;
    if (!r.data) { hush(); G.wrong(r.why?.trim()); return; }
    if (line[1]) fetch1(line[1]); now.id = a.id; told(); await play(r, a.rate); if (mine !== turn) return; line.shift();
  }
  if (mine === turn) { going = -1; now.id = null; told(); }
}
const play = (r, rate) => new Promise(ok => {
  const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(r.data), c => c.charCodeAt(0))], { type: r.type })), a = sound = new Audio(url), end = () => { URL.revokeObjectURL(url); if (sound === a) sound = null; ok(); };
  a.onended = a.onerror = end; a.stop = () => { a.pause(); end(); }; a.preservesPitch = true; a.defaultPlaybackRate = a.playbackRate = rate; a.play().catch(end);
});
export function hush() { turn++; line.length = 0; going = -1; sound?.stop(); if (now.id === null) return; now.id = null; talk.cancel(); told(); }
