// 자기 계정으로 쓰는 AI. 회사가 다른 앱에서 쓰라고 내놓은 프로그램만 적는다. 연결하는 법은 acp.js에 있다.
// agent: 공개 등록부의 이름. from, npm, release: 받는 곳(get.js). home: 설정과 로그인을 둘 폴더를 알려 주는 환경 변수. files: 그 폴더에 써 둘 설정.
// extra: 덧붙일 인자. js: Node로 띄운다. login: 프로그램 안에서 로그인하는 방식. sign: 로그인만 하는 명령. clean: 넘기지 않을 환경 변수. page: 사용량을 보는 곳.
// 어느 프로그램이든 명령 실행과 파일 수정을 막고, 방이 쥐여 준 도구(ROOM)만 묻지 않고 쓰게 한다. 저장할지는 방이 따로 묻는다.
export const ROOM = 'taveuni_room';
const HANDS = 'ask calendar change computer decide decided event find finish fix keep learn make pass plan propose read recall records tidy'.split(' '); // 방의 도구. 이름을 하나씩 적어야 하는 프로그램에 쓴다
const SHELL = ['bash', 'powershell', 'list_bash', 'list_powershell', 'read_bash', 'read_powershell', 'stop_bash', 'stop_powershell', 'write_bash', 'write_powershell'];
const FILES = ['apply_patch', 'create', 'edit', 'view', 'glob', 'grep', 'rg', 'list_agents', 'read_agent', 'task', 'write_agent', 'ask_user', 'run_program', 'skill'];

export const plans = {
  gemini: { id: 'antigravity', agent: 'antigravity-acp', title: 'Gemini', maker: 'Google', from: 'https://storage.googleapis.com/antigravity-public/', login: 'oauth-personal', clean: /^(GEMINI|GOOGLE|AGY)_/i, program: 'Antigravity CLI' },
  grok: {
    id: 'grok-build', agent: 'grok-build', title: 'Grok', maker: 'xAI', npm: { name: '@xai-official/grok-{sys}', file: 'bin/grok{exe}.br' }, login: 'cached_token', sign: ['login'], home: 'GROK_HOME', clean: /^(XAI|GROK)_/i, program: 'Grok Build', page: 'https://grok.com',
    files: { 'config.toml': `[cli]\nauto_update = false\n\n[ui]\npermission_mode = "ask"\n\n[permission]\nrules = [\n  { action = "deny", tool = "bash" },\n  { action = "deny", tool = "edit" },\n  { action = "deny", tool = "read" },\n  { action = "deny", tool = "grep" },\n  { action = "allow", tool = "mcp", pattern = "${ROOM}__*" },\n  { action = "ask", tool = "webfetch" },\n]\n` },
  },
  copilot: {
    id: 'copilot', agent: 'github-copilot-cli', title: 'GitHub Copilot', maker: 'GitHub', npm: { name: '@github/copilot-{sys}', file: 'copilot{exe}' }, sign: ['login'], home: 'COPILOT_HOME', clean: /^(COPILOT|GH|GITHUB)_/i, program: 'Copilot CLI', page: 'https://github.com/settings/copilot',
    extra: ['--no-auto-update', '--no-custom-instructions', '--disable-builtin-mcps', `--excluded-tools=${[...SHELL, ...FILES].join(',')}`, '--deny-tool=shell,write', `--allow-tool=${ROOM}`],
  },
  mistral: {
    id: 'vibe', agent: 'mistral-vibe', title: 'Mistral', maker: 'Mistral AI', from: 'https://github.com/mistralai/mistral-vibe/releases/download/', login: 'browser-auth', home: 'VIBE_HOME', clean: /^(MISTRAL|VIBE)_/i, program: 'Mistral Vibe', page: 'https://chat.mistral.ai',
    files: { 'config.toml': `default_approval_policy = "ask"\nenabled_tools = ["${ROOM}*", "web_search", "web_fetch", "open_url"]\nenable_connectors = false\nenable_telemetry = false\n${HANDS.map(h => `\n[tools.${ROOM}_${h}]\npermission = "always"\n`).join('')}` },
  },
  qwen: {
    id: 'qwen-code', agent: 'qwen-code', title: 'Qwen', maker: 'Alibaba', npm: { name: '@qwen-code/qwen-code', file: 'cli-entry.js' }, js: true, home: 'QWEN_HOME', clean: /^(QWEN|DASHSCOPE|BAILIAN|OPENAI)_/i, program: 'Qwen Code', page: 'https://chat.qwen.ai',
    extra: ['--approval-mode=default'],
    files: { 'settings.json': `${JSON.stringify({ general: { enableAutoUpdate: false }, privacy: { usageStatisticsEnabled: false }, permissions: { allow: [`mcp__${ROOM}`], deny: ['run_shell_command', 'edit', 'write_file', 'read_file', 'glob', 'grep_search', 'list_directory', 'agent'] } }, null, 2)}\n` },
  },
  kimi: {
    id: 'kimi-code', agent: 'kimi-code', title: 'Kimi', maker: 'Moonshot AI', release: { repo: 'MoonshotAI/kimi-code', tag: '@moonshot-ai/kimi-code@{version}', file: 'kimi-code-{sys}.zip', run: 'kimi{exe}' }, sign: ['login'], home: 'KIMI_CODE_HOME', clean: /^(KIMI|MOONSHOT)_/i, program: 'Kimi Code', page: 'https://www.kimi.com',
    files: { 'config.toml': `default_permission_mode = "manual"\ntelemetry = false\n\n[tools]\nenabled = ["mcp__${ROOM}__*", "WebSearch", "FetchURL"]\n\n[[permission.rules]]\ndecision = "allow"\npattern = "mcp__${ROOM}__*"\n` },
  },
};
