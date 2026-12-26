// AI가 실행하려는 명령이 무엇을 하는지 가린다. 모르는 명령은 늘 사용자에게 묻고, 여기서 가린 종류는 계속 허용할 수 없다.
// delete 삭제, install 설치, outside 폴더 밖, send 푸시와 배포, repo 저장소 변경, system 컴퓨터 설정, secret 키 파일
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const set = s => new Set(s.split(' '));
const GONE = set('rm rmdir unlink shred del erase rd remove-item ri rimraf clear-content truncate trash');
const SYSTEM = set('sudo su doas runas chmod chown chgrp icacls takeown attrib reg regedit sc net netsh schtasks at crontab launchctl systemctl service shutdown reboot halt poweroff kill pkill killall taskkill stop-process set-executionpolicy new-service set-service stop-service diskpart format mkfs dd mount umount diskutil defaults osascript setx start-process start open explorer wmic bcdedit dism spctl csrutil');
const SEND = set('gh glab ssh scp rsync sftp ftp telnet nc ncat vercel netlify wrangler firebase fly flyctl heroku railway surge amplify eas fastlane supabase convex kubectl helm terraform pulumi ansible ansible-playbook aws gcloud az doctl twine clasp');
const FETCH = set('curl wget invoke-webrequest iwr invoke-restmethod irm');
const INSTALL = set('npx bunx pipx brew apt apt-get yum dnf pacman apk choco scoop winget port gem composer rustup nvm volta fnm corepack conda mamba vcpkg');
const NODE = set('npm pnpm yarn bun'), SHELLS = set('sh bash zsh dash fish cmd powershell pwsh'), CODE = set('node deno python python3 py ruby perl php osascript');
const LEAD = set('env time nohup exec command builtin then do else elif if while until ! { xargs cross-env nice stdbuf'); // 뒤에 진짜 명령이 온다
const LOOK = set('cat head tail wc ls pwd grep diff stat file du echo cd which where'), BARE = set('ls pwd echo cd which where');
const GITLOOK = set('status diff log show blame shortlog describe rev-parse rev-list ls-files ls-tree merge-base name-rev branch tag'), PAST = set('log show blame shortlog describe rev-list ls-tree merge-base name-rev branch tag');
const SECRET = /(^|[\\/:])(\.env(?!\.(example|sample|template)$)[^\\/]*|\.npmrc|\.netrc|\.pypirc|\.git-credentials|id_(rsa|ed25519|ecdsa)[^\\/]*|[^\\/]*\.(pem|key|p8|p12|pfx|jks|keystore|mobileprovision|kdbx)|google-services\.json|GoogleService-Info\.plist|[^\\/]*(secret|credential|password|service-?account)[^\\/]*\.(json|ya?ml|toml|ini|cfg|conf|txt|csv|properties|xml|plist))$|(^|[\\/])\.(ssh|aws|gnupg|kube|docker)([\\/]|$)/i;
export const secret = f => SECRET.test(f);
const ROOTS = /^\/(users|home|root|tmp|etc|usr|var|opt|private|volumes|applications|library|system|bin|sbin|mnt|proc|srv|[a-z])(\/|$)/i;

// 명령을 낱말로 나눈다. 따옴표 안에 든 명령($(…), `…`)도 따로 꺼낸다.
function split(text) {
  const out = [], inner = []; let words = [], w = '', on = false, q = '', ops = new Set();
  const word = () => { if (on) words.push(w); w = ''; on = false; }, end = op => { word(); if (words.length) out.push(words); words = []; if (op) ops.add(op); };
  const until = (i, open, close) => { let n = 1, j = i; for (; j < text.length && n; j++) { if (text[j] === '\\') j++; else if (open && text[j] === open) n++; else if (text[j] === close) n--; } return j; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q === "'") { if (c === q) q = ''; else w += c; continue; }
    if (c === '$' && text[i + 1] === '(') { const j = until(i + 2, '(', ')'); inner.push(text.slice(i + 2, j - 1)); w += '$()'; on = true; i = j - 1; continue; }
    if (c === '`') { const j = until(i + 1, '', '`'); inner.push(text.slice(i + 1, j - 1)); w += '$()'; on = true; i = j - 1; continue; }
    if (q) { if (c === q) q = ''; else if (c === '\\' && /["\\$`]/.test(text[i + 1] ?? '')) w += text[++i]; else w += c; continue; }
    if (c === '"' || c === "'") { q = c; on = true; }
    else if (c === '\\' && text[i + 1] === '\n') i++;
    else if (c === '\\' && /[\s"'\\;&|<>()$`]/.test(text[i + 1] ?? '')) { w += text[++i]; on = true; }
    else if (c === '#' && !on) { while (i + 1 < text.length && text[i + 1] !== '\n') i++; }
    else if (/\s/.test(c)) { if (c === '\n') end(';'); else word(); }
    else if (c === '&' && text[i + 1] === '>') { ops.add('>'); word(); i++; }
    else if (';&|()'.includes(c)) { const two = c === text[i + 1] && '&|'.includes(c); if (two) i++; end(two ? '&&' : c === '&' ? 'bg' : c); }
    else if (c === '>' || c === '<') { if (/^\d$/.test(w)) { w = ''; on = false; } word(); if (text[i + 1] === '&') { i += 2; continue; } while (text[i + 1] === c) i++; if (!/^\s*\/dev\/null\b/.test(text.slice(i + 1, i + 20))) ops.add(c); }
    else { w += c; on = true; }
  }
  end(); return { list: out, inner, ops };
}

// root: 명령이 도는 폴더. 돌려주는 것: kinds 가린 종류, plain 읽기만 함, where 'root'면 원본에서 돌아야 함, mixed 섞어 쓸 수 없음, print 허용한 뒤 달라졌는지 볼 지문
export function judge(command, root) {
  const kinds = new Set(), read = [], names = new Set(); let plain = true, bare = true, past = false, repo = false, other = false, more = '', loose = false;
  const inside = p => { const r = path.relative(root, p); return !r.startsWith('..') && !path.isAbsolute(r); };
  function far(w, at) {
    const v = w.replace(/^--?[\w-]+=/, ''); if (/^[a-z][\w+.-]+:\/\//i.test(v) || /^\/dev\/(null|stdout|stderr)$/.test(v) || v === '/dev/null') return false;
    if (/^~|\$\{?(HOME|USERPROFILE|APPDATA|LOCALAPPDATA|TEMP|TMP|TMPDIR)\b|\$env:|%\w+%/i.test(v) || /^\\\\/.test(v)) return true;
    if (/^[a-z]:([\\/]|$)/i.test(v)) return !inside(path.resolve(v));
    if (v.startsWith('/')) { const m = v.match(/^\/([a-z])(\/.*)?$/i); if (process.platform === 'win32' && m) return !inside(path.resolve(`${m[1]}:${m[2] ?? '/'}`)); return ROOTS.test(v) && !inside(v); }
    return /(^|[\\/=])\.\.([\\/]|$)/.test(v) && !inside(path.resolve(at, v));
  }
  const file = (at, f) => { try { const p = path.resolve(at, f); return inside(p) && fs.statSync(p).size < 200_000 ? fs.readFileSync(p, 'utf8') : ''; } catch { return ''; } };
  function script(at, name, depth) { let s; for (let d = at; inside(d); d = path.dirname(d)) { try { s = JSON.parse(fs.readFileSync(path.join(d, 'package.json'), 'utf8')).scripts ?? {}; break; } catch {} if (d === path.dirname(d)) break; } for (const k of [`pre${name}`, name, `post${name}`]) if (typeof s?.[k] === 'string') { more += `\n${k}=${s[k]}`; walk(s[k], at, depth + 1); } }
  function one(words, at, depth) {
    let l = [...words];
    while (l.length > 1 && (/^\w+=/.test(l[0]) || LEAD.has(l[0].toLowerCase()) || (l[0].startsWith('-') && l.lead))) { const x = l.shift(); l.lead = true; if (!depth) plain = false; if (/^\w+=/.test(x) && far(x.replace(/^\w+=/, ''), at)) kinds.add('outside'); }
    const name = path.basename(l[0].replaceAll('\\', '/')).toLowerCase().replace(/\.(exe|cmd|bat|ps1|sh)$/, ''), a = l.slice(1), sub = a.find(x => !x.startsWith('-')) ?? '', rest = a.slice(a.indexOf(sub) + 1), has = (...f) => a.some(x => f.includes(x)), low = sub.toLowerCase();
    if (!depth) names.add(name);
    if (l.some(x => !(/^(cmd|findstr|taskkill|tasklist|schtasks|reg|attrib|icacls|xcopy|robocopy)$/.test(name) && /^\/[a-z]$/i.test(x)) && far(x, at))) kinds.add('outside');
    if (l.some(x => secret(x))) kinds.add('secret');
    if (GONE.has(name)) { kinds.add('delete'); if (a.some(x => /node_modules|venv|[*?]/.test(x))) loose = true; }
    if (SYSTEM.has(name) && !(name === 'start' && !depth && !a.length)) kinds.add('system');
    if (SEND.has(name)) kinds.add('send');
    if (FETCH.has(name)) { const url = a.filter(x => /^[a-z]+:\/\/|^[\w-]+(\.[\w-]+)+/i.test(x)); if (!url.length || !url.every(u => /^(https?:\/\/)?(localhost|127\.0\.0\.1|\[::1\])([:/]|$)/i.test(u))) kinds.add('send'); }
    if (INSTALL.has(name) && !has('--version', '-v', '-V')) { kinds.add('install'); loose = true; if (['npx', 'bunx'].includes(name) && sub) one([sub, ...rest], at, depth + 1); }
    if (name === 'git') return gitOf(a, low, rest, at, depth);
    if (!depth && !['cd', 'echo'].includes(name)) other = true;
    if (NODE.has(name)) {
      if (has('publish') || low === 'publish') kinds.add('send');
      else if (/^(i|install|ci|add|remove|rm|uninstall|un|update|up|upgrade|link|unlink|dlx|exec|x|create|init|dedupe|prune|rebuild|import|audit)$/.test(low) || (!sub && name === 'yarn' && !has('--version', '-v'))) { kinds.add('install'); loose = true; if (/^(x|exec|dlx)$/.test(low) && rest.length) one(rest.filter(x => x !== '--'), at, depth + 1); }
      else if (/^(config|set|login|logout|adduser|token|owner|access|dist-tag|deprecate|unpublish|version)$/.test(low)) kinds.add('system');
      else if (sub && depth < 5) script(at, ['run', 'run-script'].includes(low) ? rest.find(x => !x.startsWith('-')) ?? '' : low === 't' ? 'test' : sub, depth);
      const task = low === 'run' ? rest[0] ?? '' : sub; if (/(^|[:_-])(deploy|publish|release)([:_-]|$)/i.test(task)) kinds.add('send');
    }
    if (/^(pip3?|uv|poetry|bundle|cargo|go|dotnet|deno|mix|flutter|dart|pod|docker|podman|make|just|gradle|gradlew|mvn|swift|xcodebuild|cap|expo)$/.test(name)) {
      if (/^(install|add|sync|update|upgrade|remove|uninstall|get|tool|restore|workload|lock|fetch|pip|pub)$/.test(low)) kinds.add('install');
      if (/^(publish|push|deploy|login|release|upload|nuget)$/.test(low) || a.some(x => /^(deploy|publish|release)$/i.test(x))) kinds.add('send');
      if (/^(docker|podman)$/.test(name)) { kinds.add('system'); if (/^(rm|rmi|prune|system|volume|down)$/.test(low)) kinds.add('delete'); }
      if (low === 'clean') kinds.add('delete');
    }
    if (/^(python3?|py)$/.test(name) && a[a.indexOf('-m') + 1] && has('-m')) { const m = a[a.indexOf('-m') + 1]; one([m, ...a.slice(a.indexOf(m) + 1)], at, depth + 1); if (m === 'venv') kinds.add('install'); }
    if (name === 'find') { if (has('-delete')) kinds.add('delete'); const i = a.findIndex(x => /^-(exec|execdir|ok)$/.test(x)); if (i >= 0 && a[i + 1]) one(a.slice(i + 1), at, depth + 1); }
    if (SHELLS.has(name)) { const i = a.findIndex(x => /^(-\w*c|\/c|\/k|-command)$/i.test(x)); if (i >= 0) walk(a.slice(i + 1).join(' '), at, depth + 1); else if (sub) { const t = file(at, sub); more += t; walk(t, at, depth + 1); } }
    else if (/\.(sh|ps1|bat|cmd)$/i.test(l[0]) && depth < 5) { const t = file(at, l[0]); more += t; walk(t, at, depth + 1); }
    if (['eval', 'invoke-expression', 'iex'].includes(name)) { kinds.add('system'); walk(a.join(' '), at, depth + 1); }
    if (CODE.has(name) && a.some(x => /^-(e|c|p|pe|r|-eval|-print)$/.test(x))) { const t = a.join(' '); if (/\b(rm|rmdir|unlink|rmtree|remove|removedirs|rimraf|delete_file)(Sync)?\s*\(|\brm\s+-|send2trash/i.test(t)) kinds.add('delete'); if (/child_process|subprocess|os\.system|exec\s*\(|spawn|homedir|expanduser|environ|process\.env/i.test(t)) kinds.add('system'); if (/https?:|fetch\s*\(|requests\.|urllib|socket/i.test(t)) kinds.add('send'); }
    if (/\b(drop\s+(table|database|schema)|truncate\s+table|delete\s+from)\b/i.test(a.join(' '))) kinds.add('delete');
    if (depth) return;
    const version = a.length === 1 && /^(--version|-v|-V|version)$/.test(a[0]) && /^[\w.-]+$/.test(l[0]) && !SYSTEM.has(name) && !SEND.has(name);
    if (!(LOOK.has(name) || version)) plain = false;
    if (name === 'cat' && a.some(x => x === '-')) plain = false;
    if (!version && !BARE.has(name)) bare = false;
  }
  function gitOf(a, sub, rest, at, depth) {
    const odd = a.some((x, i) => /^(-c|-C|--git-dir|--work-tree|--exec-path|--namespace|--config-env)(=|$)/.test(x) && i < a.indexOf(sub)), out = a.some(x => /^(--output|--ext-diff|--textconv|-O|--open-files-in-pager|--no-index)/.test(x)), args = rest.filter(x => !x.startsWith('-'));
    let look = GITLOOK.has(sub) && !odd && !out;
    if (sub === 'branch') look &&= !args.length && rest.every(x => /^(-a|-r|-v|-vv|--all|--list|--show-current|--remotes|--no-color|--sort=.*|--format=.*)$/.test(x));
    if (sub === 'tag') look &&= !rest.length || (rest[0] === '-l' || rest[0] === '--list' || rest[0] === '-n');
    if (a.length === 1 && /^(--version|version)$/.test(a[0])) look = true;
    if (look) { if (!depth) { read.push('git'); if (PAST.has(sub) || (sub === 'diff' && args.some(x => !fs.existsSync(path.resolve(at, x))))) past = true; } return; }
    if (sub === 'push' || sub === 'send-email') kinds.add('send');
    if (['clean', 'rm', 'gc', 'prune', 'filter-branch', 'filter-repo'].includes(sub) || (sub === 'reset' && rest.includes('--hard')) || (['checkout', 'switch'].includes(sub) && rest.some(x => /^(--|\.|-f|--force)$/.test(x))) || sub === 'restore' || (['branch', 'tag'].includes(sub) && rest.some(x => /^(-d|-D|--delete)$/.test(x))) || (sub === 'stash' && /^(drop|clear)$/.test(rest[0] ?? '')) || (sub === 'worktree' && rest[0] === 'remove')) kinds.add('delete');
    if (sub === 'config' || odd) kinds.add('system');
    kinds.add('repo'); plain = false; if (!depth) repo = true;
  }
  function walk(text, at, depth) {
    if (depth > 6 || !text) return; const { list, inner, ops } = split(text);
    if (!depth && (inner.length || ops.has('>') || ops.has('<') || ops.has('bg'))) plain = false;
    for (const w of list) {
      one(w, at, depth);
      if (/^(cd|pushd|set-location|chdir)$/i.test(w[0])) { const to = w.find((x, i) => i && !x.startsWith('-')); if (!to || /[$`%]/.test(to) || far(to, at)) kinds.add('outside'); else at = path.resolve(at, to); }
    }
    for (const t of inner) walk(t, at, depth + 1);
  }
  walk(String(command), root, 0);
  if (!names.size) plain = false;
  return { kinds: [...kinds], plain: plain && !kinds.size, bare: plain && bare, where: repo || (past && plain) ? 'root' : 'copy', mixed: repo && other, loose, git: read.length > 0 || repo, print: createHash('sha1').update(more).digest('hex').slice(0, 12) };
}
