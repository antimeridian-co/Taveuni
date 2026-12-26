// 첨부한 문서에서 글을 꺼낸다. 워드, 파워포인트, 엑셀, 한글(hwpx)은 압축된 XML이라 풀어서 읽고, PDF는 AI에게 그대로 건넨다.
import { tr } from '../public/lang.js';
import zlib from 'node:zlib';
import path from 'node:path';

const PLAIN = /\.(txt|md|markdown|csv|tsv|json|xml|html?|css|m?js|tsx?|jsx|py|java|kt|swift|cs|c|cpp|h|rs|go|rb|php|lua|luau|sql|ya?ml|toml|ini|tex|bib|srt|vtt|log|svg)$/i, MOST = 120_000, BIG = 40_000_000;
export const decode = b => { const t = new TextDecoder().decode(b); return t.includes('\uFFFD') ? new TextDecoder('euc-kr').decode(b) : t; };

function unzip(b) {
  let e = b.length - 22;
  while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('zip');
  const out = new Map();
  let at = b.readUInt32LE(e + 16), sum = 0;
  for (let n = b.readUInt16LE(e + 10); n > 0 && b.readUInt32LE(at) === 0x02014b50; n--) {
    const how = b.readUInt16LE(at + 10), size = b.readUInt32LE(at + 20), full = b.readUInt32LE(at + 24), l = b.readUInt16LE(at + 28), x = b.readUInt16LE(at + 30), c = b.readUInt16LE(at + 32), from = b.readUInt32LE(at + 42), name = b.toString('utf8', at + 46, at + 46 + l);
    if (/\.xml$/i.test(name)) out.set(name, () => {
      if (full > BIG || (sum += full) > BIG) throw new Error('big');
      const s = from + 30 + b.readUInt16LE(from + 26) + b.readUInt16LE(from + 28), body = b.subarray(s, s + size);
      return (how ? zlib.inflateRawSync(body, { maxOutputLength: BIG }) : body).toString('utf8');
    });
    at += 46 + l + x + c;
  }
  return out;
}
const plain = x => x.replace(/<[^>]+>/g, '').replace(/&(lt|gt|quot|apos|amp|#(\d+)|#x([\da-f]+));/gi, (_, n, d, h) => (d ? String.fromCodePoint(+d) : h ? String.fromCodePoint(parseInt(h, 16)) : { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[n.toLowerCase()]));
const lines = (xml, para) => [...xml.matchAll(new RegExp(`<${para}[ >][\\s\\S]*?</${para}>`, 'g'))].map(m => plain(m[0].replace(/<(?:w:tab|w:br|a:br|hp:lineBreak)\b[^>]*>/g, ' ')).trim()).filter(Boolean).join('\n');
const nth = (z, re) => [...z.keys()].filter(k => re.test(k)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));

const OFFICE = {
  '.docx': z => lines(z.get('word/document.xml')(), 'w:p'),
  '.pptx': z => nth(z, /^ppt\/slides\/slide\d+\.xml$/).map((k, i) => tr`[${i + 1}쪽]\n${lines(z.get(k)(), 'a:p')}`).join('\n\n'),
  '.hwpx': z => nth(z, /^Contents\/section\d+\.xml$/i).map(k => lines(z.get(k)(), 'hp:p')).join('\n'),
  '.xlsx': z => {
    const S = z.has('xl/sharedStrings.xml') ? [...z.get('xl/sharedStrings.xml')().matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => plain(m[1])) : [];
    return nth(z, /^xl\/worksheets\/sheet\d+\.xml$/).map((k, i) => tr`[시트 ${i + 1}]\n${[...z.get(k)().matchAll(/<row[ >][\s\S]*?<\/row>/g)].map(r => [...r[0].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(([, a, v = '']) => { const n = v.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? ''; return /t="s"/.test(a) ? S[+n] ?? '' : /inlineStr/.test(a) ? plain(v) : plain(n); }).join('\t')).join('\n')}`).join('\n\n');
  },
};

// { text } 글, { pdf: true } 그대로 건넬 PDF, { error } 읽을 수 없음
export function paper(name, b) {
  const ext = path.extname(name).toLowerCase();
  try {
    if (ext === '.pdf') return b.subarray(0, 1024).includes('%PDF-') ? { pdf: true } : { error: tr`손상된 PDF입니다.` };
    const text = OFFICE[ext] ? OFFICE[ext](unzip(b)) : PLAIN.test(ext) ? decode(b) : null;
    if (text === null) return { error: ext === '.hwp' ? tr`hwp 파일은 hwpx나 PDF로 저장한 뒤 첨부하세요.` : tr`읽을 수 없는 형식입니다.` };
    if (!text.trim()) return { error: tr`텍스트가 없는 문서입니다.` };
    return { text: text.length > MOST ? tr`${text.slice(0, MOST)}\n(뒤가 더 있다)` : text };
  } catch { return { error: tr`읽지 못했습니다.` }; }
}
