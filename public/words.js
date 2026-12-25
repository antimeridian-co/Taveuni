// 글자 다루기: 조사, 시각, 직원이 쓴 글을 화면에 옮기기.
export function josa(word, pair) {
  const [has, none] = pair.split('/'), c = word.at(-1) ?? '', n = c.charCodeAt(0);
  const batchim = n >= 0xac00 && n <= 0xd7a3 ? (n - 0xac00) % 28 > 0 : /[lmnr013678]/i.test(c);
  return word + (batchim ? has : none);
}

export const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const clock = at => new Date(at).toLocaleString('ko-KR', { ...(new Date(at).toDateString() !== new Date().toDateString() && { month: 'long', day: 'numeric' }), hour: 'numeric', minute: '2-digit' });

// 직원이 쓴 글(마크다운)을 화면의 글로 옮긴다. 태그는 여기서 만든 것만 들어간다.
const inline = s => s.split(/(`[^`]+`)/).map((x, i) => (i % 2 ? `<code>${esc(x.slice(1, -1))}</code>` : esc(x)
  .replace(/\*\*(\S(?:[^*]*\S)?)\*\*/g, '<strong>$1</strong>')
  .replace(/\[([^\]]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<>)\]]+)/g, (_, name, to, bare) => { const at = to ?? bare; return /^https?:/.test(at) ? `<a href="${at}" target="_blank" rel="noopener noreferrer">${name ?? bare}</a>` : name; }))).join('');

const ITEM = /^(\s*)(?:([-*•])|\d+[.)])\s+(.*)/, cells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => inline(c.trim()));
export function words(text) {
  const out = [], lines = text.split('\n');
  let para = [];
  const flush = () => { if (para.length) out.push(`<p>${para.map(inline).join('<br>')}</p>`); para = []; };
  // 들여쓴 항목은 앞 항목 안의 목록으로 넣는다.
  const list = (i, deep) => {
    const tag = lines[i].match(ITEM)[2] ? 'ul' : 'ol', rows = [];
    while (i < lines.length) {
      const m = lines[i].match(ITEM);
      if (m && m[1].length > deep) { const [html, next] = list(i, m[1].length); rows[rows.length - 1] += html; i = next; }
      else if (m && m[1].length === deep && (m[2] ? 'ul' : 'ol') === tag) { rows.push(inline(m[3])); i++; }
      else if (!m && rows.length && /^\s{2,}\S/.test(lines[i])) { rows[rows.length - 1] += ` ${inline(lines[i].trim())}`; i++; }
      else if (!lines[i].trim() && ITEM.test(lines[i + 1] ?? '')) i++;
      else break;
    }
    return [`<${tag}>${rows.map(r => `<li>${r}</li>`).join('')}</${tag}>`, i];
  };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], item = l.match(ITEM);
    if (/^\s*```/.test(l)) {
      flush();
      const code = [];
      while (++i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i]);
      out.push(`<pre>${esc(code.join('\n'))}</pre>`);
    } else if (item) { flush(); const [html, next] = list(i, item[1].length); out.push(html); i = next - 1; }
    else if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|?[\s:|-]*-[\s:|-]*\|?\s*$/.test(lines[i + 1] ?? '')) {
      flush();
      const head = cells(l), rows = [];
      for (i += 2; i < lines.length && /^\s*\|/.test(lines[i]); i++) rows.push(cells(lines[i]));
      i--;
      out.push(`<div class="grid"><table><thead><tr>${head.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    }
    else if (!l.trim()) flush();
    else if (/^#+\s/.test(l)) { flush(); out.push(`<h4>${inline(l.replace(/^#+\s+/, ''))}</h4>`); }
    else if (/^\s*(?:-{3,}|\*{3,})\s*$/.test(l)) { flush(); out.push('<hr>'); }
    else if (/^>\s?/.test(l)) { flush(); const q = []; for (; i < lines.length && /^>\s?/.test(lines[i]); i++) q.push(inline(lines[i].replace(/^>\s?/, ''))); i--; out.push(`<blockquote>${q.join('<br>')}</blockquote>`); }
    else para.push(l);
  }
  flush();
  return out.join('');
}
