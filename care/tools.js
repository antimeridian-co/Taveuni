// 이 컴퓨터에 있는 AI 도구와 개발 도구. 이름과 판만 묻고, 로그인이나 설정은 읽지 않는다.
import { execFile } from 'node:child_process';

// winget, brew: 없을 때 설치할 이름
export const TOOLS = [
  { id: 'claude', kind: 'ai', name: 'Claude Code', cmd: 'claude', winget: 'Anthropic.ClaudeCode', brew: 'claude-code' },
  { id: 'codex', kind: 'ai', name: 'Codex', cmd: 'codex', winget: 'OpenAI.Codex', brew: 'codex' },
  { id: 'gemini', kind: 'ai', name: 'Gemini CLI', cmd: 'gemini', brew: 'gemini-cli' },
  { id: 'copilot', kind: 'ai', name: 'GitHub Copilot CLI', cmd: 'copilot', winget: 'GitHub.Copilot', brew: 'copilot-cli' },
  { id: 'ollama', kind: 'ai', name: 'Ollama', cmd: 'ollama', winget: 'Ollama.Ollama', brew: 'ollama' },
  { id: 'git', kind: 'dev', name: 'Git', cmd: 'git', winget: 'Git.Git', brew: 'git' },
  { id: 'gh', kind: 'dev', name: 'GitHub CLI', cmd: 'gh', winget: 'GitHub.cli', brew: 'gh' },
  { id: 'code', kind: 'dev', name: 'VS Code', cmd: 'code', winget: 'Microsoft.VisualStudioCode', brew: 'visual-studio-code' },
  { id: 'node', kind: 'dev', name: 'Node.js', cmd: 'node', winget: 'OpenJS.NodeJS.LTS', brew: 'node' },
  { id: 'python', kind: 'dev', name: 'Python', cmd: 'python', mac: 'python3', winget: 'Python.Python.3.13', brew: 'python' },
  { id: 'uv', kind: 'dev', name: 'uv', cmd: 'uv', winget: 'astral-sh.uv', brew: 'uv' },
  { id: 'docker', kind: 'dev', name: 'Docker', cmd: 'docker', winget: 'Docker.DockerDesktop', brew: 'docker-desktop' },
  { id: 'rust', kind: 'dev', name: 'Rust', cmd: 'rustc', winget: 'Rustlang.Rustup', brew: 'rustup' },
  { id: 'java', kind: 'dev', name: 'Java', cmd: 'java', winget: 'Microsoft.OpenJDK.21', brew: 'openjdk' },
  { id: 'dotnet', kind: 'dev', name: '.NET', cmd: 'dotnet', winget: 'Microsoft.DotNet.SDK.9', brew: 'dotnet' },
  { id: 'ffmpeg', kind: 'dev', name: 'FFmpeg', cmd: 'ffmpeg', arg: '-version', winget: 'Gyan.FFmpeg', brew: 'ffmpeg' },
];
// 맥에서 앱으로 켜면 PATH가 짧다. 흔히 설치하는 곳을 더해 찾는다.
const PATHS = [process.env.PATH, ...(process.platform === 'win32' ? [] : ['/opt/homebrew/bin', '/usr/local/bin', `${process.env.HOME}/.local/bin`, `${process.env.HOME}/.cargo/bin`, '/usr/bin'])].join(process.platform === 'win32' ? ';' : ':');
const ask = (t, windows) => new Promise(r => {
  const arg = t.arg ?? '--version', [cmd, args] = windows ? [process.env.ComSpec ?? 'cmd.exe', ['/d', '/c', t.cmd, arg]] : [t.mac ?? t.cmd, [arg]];
  execFile(cmd, args, { windowsHide: true, timeout: 12_000, env: { ...process.env, PATH: PATHS } }, (e, o, err) => { const v = `${o}\n${err}`.match(/\d+\.\d+(?:\.\d+)*/)?.[0]; r({ id: t.id, kind: t.kind, name: t.name, ver: e ? '' : v ?? '', on: !e && !!v, shop: !!t[windows ? 'winget' : 'brew'], pack: (windows ? t.winget : t.brew)?.replace(/\.(LTS|3\.13|21|9)$/, '') ?? '' }); });
});
export async function probe(windows) { const out = [], q = [...TOOLS]; await Promise.all([1, 2, 3, 4].map(async () => { while (q.length) out.push(await ask(q.shift(), windows)); })); return TOOLS.map(t => out.find(o => o.id === t.id)); }
