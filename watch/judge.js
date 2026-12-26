// 자원이 모자란지, 모자라면 무엇을 해도 되는지 판단한다. 재는 일은 index.js가, 끄거나 늦추는 일은 care가 한다.
// 메모리, 프로세서, 디스크의 기준은 마이크로소프트 문서의 값이고, 맥의 메모리는 맥이 스스로 매긴 단계를 따른다. 그래픽은 공개된 기준이 없어 여기서 정했다.
import { tr } from '../public/lang.js';

export const FROM = { win: 'https://learn.microsoft.com/troubleshoot/windows-server/performance/troubleshoot-performance-problems-in-windows', mac: 'https://support.apple.com/guide/activity-monitor/check-if-your-mac-needs-more-ram-actmntr34865/mac' };
const GB = 1024, MIN = 60_000;

// 0 여유, 1 주의, 2 부족. m: 방금 잰 값, avg: 지난 1분의 평균(아직 없으면 null)
export function state(m, avg) {
  const over = (v, a, b) => (v === undefined || v === null ? null : v >= b ? 2 : v >= a ? 1 : 0), part = m.left / m.total, held = m.limit ? m.commit / m.limit * 100 : null;
  const left = m.level ? { 1: 0, 2: 1, 4: 2 }[m.level] ?? 0 : m.left < 500 || part < .01 ? 2 : part < .1 && m.left < 4 * GB ? 1 : 0;
  return {
    cpu: { at: over(avg?.cpu, 80, 90), avg: avg?.cpu ?? null },
    mem: { at: m.total ? Math.max(left, over(held, 60, 80) ?? 0) : null, low: left, left: m.left, commit: m.commit ?? 0, limit: m.limit ?? 0, level: m.level ?? 0, swap: m.swap ?? 0 },
    gpu: { at: over(avg?.gpu, 80, 95), avg: avg?.gpu ?? null },
    vram: { at: m.room ? over(m.vram / m.room * 100, 85, 95) : null },
    disk: { at: over(avg?.lag, 25, 50), avg: avg?.lag ?? null },
  };
}

// 끄거나 늦추면 다른 일이 멈추는 프로그램. 이름으로 가린다.
const KEEP = [
  [tr`파일 동기화와 백업`, /onedrive|google ?drive|dropbox|icloud|^box( |\.|$)|syncthing|nextcloud|mega ?sync|backblaze|carbonite|time machine|resilio|mybox|synology|backup|acronis|macrium/i],
  [tr`보안`, /defender|msmpeng|norton|mcafee|kaspersky|avast|^avg|bitdefender|^eset|^ekrn|malwarebytes|ahnlab|^v3|alyac|sentinel|crowdstrike|sophos|1password|bitwarden|lastpass|dashlane|keepass|veraport|touchen|nprotect|anysign|ipinside/i],
  [tr`네트워크와 원격 연결`, /tailscale|wireguard|openvpn|nordvpn|expressvpn|protonvpn|mullvad|surfshark|cloudflare|zerotier|teamviewer|anydesk|rustdesk|parsec|sunshine|moonlight|splashtop|remote desktop|localsend|\bvpn\b/i],
  [tr`키보드, 마우스, 소리 같은 장치`, /logi|lghub|razer|synapse|corsair|icue|steelseries|nvidia|nvcontainer|radeon|^amd|realtek|^intel|armoury|^asus|wacom|synaptics|autohotkey|powertoys|karabiner|bettertouch|hammerspoon|nahimic|voicemeeter|elgato|stream ?deck|displaylink|f\.lux|rectangle/i],
  [tr`녹화와 방송`, /^obs|streamlabs|bandicam|camtasia|xsplit|screenflow|loom/i],
  [tr`서버와 가상 컴퓨터`, /docker|vmmem|vmware|virtualbox|vbox|qemu|parallels|^wsl|postgres|mysql|mariadb|mongod|redis|sqlservr|elasticsearch|ollama|lm studio/i],
  [tr`다른 프로그램의 화면`, /webview/i],
  [tr`설치와 업데이트`, /setup|install|msiexec|winget|update|patch/i],
];
export const TOOL = /^(git.*|bash|sh|zsh|cmd|powershell|pwsh|node|python.*|java|deno|bun|cargo|rustc|cl|link|ninja|cmake|dotnet|conhost|care|ffmpeg|명령 .*|windows (명령|powershell).*)$/i;
export const kind = a => KEEP.find(([, re]) => [a.name, a.label, a.exe?.split(/[\\/]/).at(-1)].some(n => n && re.test(n)))?.[0] ?? '';

const ago = ms => (ms < MIN ? tr`방금` : ms < 60 * MIN ? tr`${Math.round(ms / MIN)}분 전` : tr`${Math.round(ms / 60 / MIN)}시간 전`);
export const idle = v => v && v.cpu < .5 && v.io < .3; // 지난 몇 분 동안 거의 아무 일도 하지 않았는지

// 이 프로그램을 끄거나(quit) 늦추면(slow) 안 되는 까닭. 없으면 ''.
// 끄기 직전(last)에는 방금 잰 값도 본다. 오래 쉬다가 막 일을 시작했을 수 있다.
export function hold(a, op, w, now = Date.now(), last = false) {
  if (a.host) return tr`세션을 실행하는 프로그램`;
  if (a.sys || !a.can) return tr`시스템에서 쓰는 중`;
  if (a.front) return tr`지금 쓰는 창`;
  const by = w.by(a.k); if (by !== null) return by ? tr`‘${by}’ 세션에서 사용 중` : tr`세션에서 사용 중`;
  if (a.loud) return tr`소리, 마이크, 화면 켜 두기 사용 중`;
  const k = kind(a); if (k) return k;
  if (a.service) return tr`컴퓨터가 켜질 때 함께 도는 서비스`;
  if (a.child) return tr`이 프로그램이 연 ${a.child} 실행 중`;
  if (!a.win && TOOL.test(a.name)) return tr`창 없이 도는 개발 도구`;
  if (a.seen && now - a.seen < 10 * MIN) return tr`${ago(now - a.seen)} 사용`;
  if (op !== 'quit') return '';
  if (!a.win) return tr`창이 없어 저장할지 물을 수 없음`;
  if (!a.avg) return tr`아직 재는 중`;
  if (!idle(a.avg) || a.m1 >= .5 || (last && a.use[0] >= 2)) return tr`뒤에서 작업 중`;
  return '';
}

// 지금 할 수 있는 일과, 많이 쓰지만 뺀 것. 덜 건드리는 방법을 먼저 고른다: 메모리는 쓰지 않는 창 닫기, 프로세서는 속도 낮추기.
export function fixes(A, st, m, w) {
  const out = [], skip = [], each = (op, list, why) => { for (const a of list) { const no = a.slow && op === 'slow' ? '-' : hold(a, op, w); if (no === '-') continue; (no ? skip : out).push({ k: a.k, op, why, ...(no && { no }), mem: a.use[1], cpu: a.m1 ?? a.use[0] }); } };
  const own = [...A.values()].filter(a => !a.by && a.name !== 'Taveuni' && !a.sys);
  if (st.mem.low || st.mem.at === 2) each('quit', own.filter(a => a.use[1] >= Math.max(300, m.total * .01)).sort((a, b) => b.use[1] - a.use[1]).slice(0, 12), 'mem');
  if (st.cpu.at) each('slow', own.filter(a => a.m1 >= 8).sort((a, b) => b.m1 - a.m1).slice(0, 8), 'cpu');
  return { out: out.slice(0, 5), skip: skip.slice(0, 8) };
}
