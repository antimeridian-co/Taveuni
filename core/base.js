// 사용자의 문서: 할 일(todo.md)과 결정 기록(decisions.md). 다른 AI와 함께 쓰는 원본을 그대로 읽고, 고칠 줄만 고친다.
// 쓰기 직전에 다시 읽으므로 밖에서 고친 내용을 덮지 않는다.
import { tr } from '../public/lang.js';
import fs from 'node:fs';
import path from 'node:path';
import { hash } from './files.js';
import { like } from './setup.js';

const TODO = 'todo.md', DONE = 'decisions.md', HEAD = tr`| 결정 | 내가 한 말 | 제안 | 비고 |\n|---|---|---|---|`, BAR = /^\|[\s:|-]+\|\s*$/;
const ITEM = /^(\s*)- (\[[ xX]\] )?(\S.*)$/, pad = n => String(n).padStart(2, '0');
const one = (s, n = 1000) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const cell = s => one(s, 2000).replaceAll('|', '\\|');
export const today = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export class Base {
  constructor(file, changed, folder = '') {
    Object.assign(this, { file, changed, folder, back: new Map() });
    try { this.folder = JSON.parse(fs.readFileSync(file, 'utf8')).folder || folder; } catch {}
    this.watch();
  }
  link(folder) { this.folder = folder; fs.writeFileSync(this.file, JSON.stringify({ folder })); this.watch(); this.changed(); }
  watch() {
    this.eye?.close(); this.eye = null;
    if (!this.folder) return;
    try { this.eye = fs.watch(this.folder, (_, f) => { if (f && f !== TODO && f !== DONE) return; clearTimeout(this.soon); this.soon = setTimeout(() => this.changed(), 250); }).on('error', () => {}); } catch {}
  }
  read(name) { if (!this.folder) return null; try { return fs.readFileSync(path.join(this.folder, name), 'utf8'); } catch { return null; } }
  // 고친 뒤에는 되돌릴 표를 준다. 그 뒤로 파일이 또 바뀌었으면 되돌리지 않는다.
  write(name, before, after) {
    const crlf = before?.includes('\r\n'), text = crlf ? after.replace(/\r?\n/g, '\r\n') : after;
    fs.writeFileSync(path.join(this.folder, name), text);
    const id = `u${Date.now().toString(36)}${this.back.size}`;
    this.back.set(id, { name, before, after: hash(text) });
    if (this.back.size > 40) this.back.delete(this.back.keys().next().value);
    this.changed();
    return id;
  }
  undo(id) {
    const u = this.back.get(id);
    if (!u) return tr`되돌릴 변경이 없습니다.`;
    if (hash(this.read(u.name)) !== u.after) return tr`문서가 그사이 변경되어 되돌리지 못했습니다.`;
    fs.writeFileSync(path.join(this.folder, u.name), u.before ?? '');
    this.back.delete(id);
    this.changed();
  }

  // ---- 할 일. 제목(##)과 번호 붙은 굵은 줄로 묶는다.
  parse(text = this.read(TODO)) {
    const groups = [], seen = new Map();
    if (text === null) return { lines: [], groups };
    const lines = text.replaceAll('\r\n', '\n').split('\n');
    let big = '', sub = '', at = null, code = false;
    const open = n => { at = { big, sub, items: [], line: n }; groups.push(at); };
    lines.forEach((l, n) => {
      if (/^\s*```/.test(l)) code = !code;
      if (code) return;
      const h = l.match(/^#{2,6}\s+(.+)/), num = l.match(/^\d+[.)]\s+(.+)/), it = l.match(ITEM);
      if (h) { big = h[1].trim(); sub = ''; open(n); } else if (num) { sub = num[1].replaceAll('**', '').trim(); if (at && !at.items.length && !at.sub) groups.pop(); open(n); } else if (it) {
        if (!at) open(n);
        const k = hash(it[3]), c = seen.get(k) ?? 0;
        seen.set(k, c + 1);
        at.items.push({ id: `t${k}${c || ''}`, text: it[3], done: /x/i.test(it[2] ?? ''), box: !!it[2], line: n });
      }
    });
    return { lines, groups };
  }
  todo() { return this.parse().groups.filter(g => g.items.length || !g.sub).map(({ big, sub, items }) => ({ big, sub, items: items.map(({ id, text, done }) => ({ id, text, done })) })); }
  spot(id) { const { lines, groups } = this.parse(); for (const g of groups) for (const i of g.items) if (i.id === id) return { lines, i, g }; return null; }
  // 끝난 일은 지운다. 딸린 줄이 있으면 함께 지운다.
  finish(id) {
    const s = this.spot(id), before = this.read(TODO);
    if (!s) return { error: tr`문서에 없는 할 일입니다.` };
    const deep = s.lines[s.i.line].match(/^\s*/)[0].length;
    let end = s.i.line + 1;
    while (end < s.lines.length && s.lines[end].trim() && s.lines[end].match(/^\s*/)[0].length > deep) end++;
    s.lines.splice(s.i.line, end - s.i.line);
    return { text: s.i.text, undo: this.write(TODO, before, s.lines.join('\n')) };
  }
  change(id, text) {
    const s = this.spot(id), before = this.read(TODO), t = one(text);
    if (!s || !t) return { error: tr`문서에 없는 할 일입니다.` };
    s.lines[s.i.line] = s.lines[s.i.line].replace(ITEM, (_, a, b = '') => `${a}- ${b}${t}`);
    return { text: t, undo: this.write(TODO, before, s.lines.join('\n')) };
  }
  add(text, group) {
    const t = one(text), before = this.read(TODO), { lines, groups } = this.parse(before ?? tr`# 할 일\n\n## 지금\n`);
    if (!this.folder || !t) return { error: tr`연결된 문서가 없습니다.` };
    const near = group ? groups.filter(g => g.big === group || g.sub === group) : [], top = groups.filter(g => g.big === (near[0] ?? groups[0])?.big), g = near.find(g => g.sub === group) ?? top.find(g => !g.sub) ?? top.at(-1);
    if (!g) { lines.push('', tr`## 지금`, '', `- [ ] ${t}`, ''); return { text: t, undo: this.write(TODO, before, lines.join('\n')) }; }
    const last = g.items.at(-1), at = group && g.sub === group ? last : null; // 번호 묶음을 골랐을 때만 그 안에 넣는다
    let n = (last?.line ?? g.line) + 1;
    while (last && n < lines.length && lines[n].trim() && !/^#|^\d+[.)]\s/.test(lines[n]) && !ITEM.test(lines[n])) n++;
    const pre = at ? lines[at.line].match(/^\s*/)[0] : g.sub && group === g.sub ? '   ' : '';
    lines.splice(n, 0, ...(last ? [] : ['']), ...(last && !pre && /^\s/.test(lines[last.line]) ? [''] : []), `${pre}- [ ] ${t}`);
    return { text: t, undo: this.write(TODO, before, lines.join('\n')) };
  }

  // ---- 결정 기록
  decisions() {
    const out = [];
    let date = '';
    const lines = (this.read(DONE) ?? '').replaceAll('\r\n', '\n').split('\n');
    for (const [n, l] of lines.entries()) {
      const h = l.match(/^##\s+(.+)/);
      if (h) { date = h[1].trim(); continue; }
      if (!date || !/^\|.*\|\s*$/.test(l) || BAR.test(l) || BAR.test(lines[n + 1] ?? '')) continue;
      const [what = '', quote = '', by = '', note = ''] = l.trim().slice(1, -1).split(/(?<!\\)\|/).map(c => c.trim().replaceAll('\\|', '|'));
      out.push({ date, what, quote, by, note });
    }
    return out;
  }
  decide({ what, quote, by, note }) {
    const before = this.read(DONE), t = today();
    if (!this.folder || !one(what)) return { error: tr`연결된 문서가 없습니다.` };
    const row = `| ${cell(what)} | "${cell(quote).replaceAll('"', "'")}" | ${cell(by) || like('me') || tr`나`} | ${cell(note)} |`;
    const lines = (before ?? tr`# 결정 기록\n`).replaceAll('\r\n', '\n').split('\n'), h = lines.findIndex(l => l.trim() === `## ${t}`);
    const next = h < 0 ? -1 : lines.findIndex((l, n) => n > h && /^## /.test(l)), bar = h < 0 ? -1 : lines.findIndex((l, n) => n > h && (next < 0 || n < next) && BAR.test(l)), old = lines.findIndex((l, n) => n && BAR.test(l)), head = old < 0 ? HEAD.split('\n') : lines.slice(old - 1, old + 1);
    if (bar > 0) lines.splice(bar + 1, 0, row);
    else if (h >= 0) lines.splice(h + 1, 0, '', ...head, row);
    else { const top = lines.findIndex(l => /^## /.test(l)), at = top < 0 ? lines.length : top; lines.splice(at, 0, `## ${t}`, '', ...head, row, ''); }
    return { text: one(what), undo: this.write(DONE, before, lines.join('\n')) };
  }
  look(find) {
    const q = one(find).toLowerCase(), l = this.decisions().filter(d => !q || `${d.what} ${d.quote} ${d.note}`.toLowerCase().includes(q)).slice(0, 12);
    return l.map(d => `${d.date}: ${d.what}${d.quote ? tr` (사용자의 말: ${d.quote.slice(0, 200)})` : ''}`).join('\n') || tr`맞는 결정이 없다.`;
  }
  // 프로젝트 문서에 적힌 폴더. 원본 자료로 묶인 것은 빼고, 이 PC에 있는 것만 꺼낸다.
  projects() {
    const out = [], text = this.read('projects.md') ?? '';
    for (const l of text.split(/^##.*원본.*$/m)[0].split(/\r?\n/)) for (const m of l.matchAll(/`([A-Za-z]:\\[^`]+|\/[^`]+)`/g)) {
      const dir = m[1].replace(/[\\/]+$/, '');
      try { if (fs.statSync(dir).isDirectory() && !out.some(x => x.dir === dir)) out.push({ dir, name: path.basename(dir) }); } catch {}
    }
    return out;
  }
  view() { return { folder: this.folder, todo: this.todo(), decisions: this.decisions(), missing: !!this.folder && this.read(TODO) === null }; }
}
