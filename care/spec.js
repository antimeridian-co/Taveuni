// 이 컴퓨터의 사양을 화면에 보일 말로 바꾼다. 읽는 일은 win.js와 mac.js가 한다.
const round = n => `${+n.toFixed(n < 10 && n % 1 ? 1 : 0)}`, disk = n => (n >= 1e12 ? `${round(n / 1e12)}TB` : `${round(n / 1e9)}GB`), ram = n => `${Math.round(n / 1024 ** 3)}GB`;
const clean = s => String(s ?? '').replace(/\((r|tm|c)\)/gi, ' ').replace(/[®™]/g, ' ').replace(/\s+/g, ' ').trim();
const maker = s => clean(s).replace(/,? ?(co\.,? ?ltd\.?|inc\.?|corporation|corp\.?|computer|technology|llc|gmbh)(?=[\s,.]|$)/gi, '').replace(/[\s,.]+$/, '').trim(), list = l => l.filter(Boolean).join(', ');

export function speak(r) {
  const cpu = clean(r.cpu?.name).replace(/\s*(\d+-core processor|cpu)?(\s*@.*)?$/i, '').trim(), G = (r.gpu ?? []).filter(g => g.size > 0 || !/virtual|basic|remote|mirror|indirect/i.test(g.name)).map(g => ({ ...g, name: clean(g.name) })).sort((a, b) => b.size - a.size);
  const M = r.ram ?? {}, S = M.sticks ?? [], total = M.total || S.reduce((n, s) => n + s, 0), same = S.length && S.every(s => s === S[0]);
  const rows = [
    ['model', '모델', r.model && [[r.model, r.more ?? '']]],
    ['os', '운영체제', r.os?.name && [[clean(r.os.name).replace(/^Microsoft /, ''), list([[r.os.ver, r.os.build && `빌드 ${r.os.build}`].filter(Boolean).join(' '), r.os.date && `${r.os.date.replace(/^(\d+)-0?(\d+)-0?(\d+)$/, '$1년 $2월 $3일')} 설치`])]]],
    ['cpu', '프로세서', cpu && [[cpu, list([r.cpu.cores && `${r.cpu.cores}코어${r.cpu.threads > r.cpu.cores ? ` ${r.cpu.threads}스레드` : ''}`, r.cpu.detail, r.cpu.mhz && `${(r.cpu.mhz / 1000).toFixed(1)}GHz`])]]],
    ['mem', '메모리', total && [[`${ram(total)}${M.kind ? ` ${M.kind}` : ''}`, list([M.mhz && `${M.mhz}MHz`, S.length > 1 && (same ? `${ram(S[0])} ${S.length}개` : S.map(ram).join(' + ')), M.slots > S.length && S.length && `빈 슬롯 ${M.slots - S.length}개`])]]],
    ['board', '메인보드', r.board?.name && [[`${maker(r.board.maker)} ${clean(r.board.name)}`.trim(), r.board.bios ? `BIOS ${r.board.bios}` : '']]],
    ['gpu', '그래픽', G.map(g => [g.name, list([g.size >= 1024 ** 3 ? ram(g.size) : g.size > 0 || /radeon graphics|uhd|iris/i.test(g.name) ? '내장' : '', g.cores && `${g.cores}코어`, g.driver && `드라이버 ${g.driver}`])])],
    ['disk', '드라이브', (r.disk ?? []).map(d => [clean(d.name), list([d.size && disk(d.size), d.kind])])],
    ['screen', '모니터', (r.screen ?? []).map(s => [clean(s.name) || '이름 없음', list([s.w && `${s.w}×${s.h}`, s.hz > 1 && `${Math.round(s.hz)}Hz`])])],
  ].filter(x => x[2] && x[2].length).map(([id, name, l]) => ({ id, name, list: l }));
  const short = s => s.replace(/^(AMD|Intel|NVIDIA|Apple)\s+/i, '').replace(/^(GeForce|Core)\s+(?=\S)/i, '');
  return { rows, brief: { cpu: short(cpu), mem: total ? `${M.kind ? `${M.kind} ` : ''}${ram(total)}` : '', gpu: G[0] ? short(G[0].name) : '' } };
}
export const plain = s => s.rows.map(r => `${r.name}: ${r.list.map(([a, b]) => (b ? `${a} (${b})` : a)).join(' / ')}`).join('\n');
