// 앱의 창, 알림 영역, 위젯, 구슬을 맡은 프로그램(win.cs, mac.swift)과 말을 주고받는 곳.
// 그 프로그램은 GET /shell로 묻고, 보일 것이 달라지거나 시킬 일이 생기면 답을 받는다. 시킬 일에는 차례를 붙여 한 번만 건넨다.
const HOLD = 25_000, OLD = 60_000;

export class Shell {
  // view(): 지금 보일 것
  constructor(view) { Object.assign(this, { view, boot: Date.now().toString(36), n: 1, jobs: [], ask: null, seen: 0, was: '' }); }
  get on() { return !!this.ask || Date.now() - this.seen < 8000; }
  poll(q, res) {
    this.ask?.reply();
    this.seen = Date.now();
    const same = q.get('b') === this.boot, from = same ? Number(q.get('n')) || 0 : 0;
    const reply = () => {
      if (res.writableEnded) return;
      clearTimeout(late); if (this.ask?.res === res) this.ask = null; this.seen = Date.now();
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ b: this.boot, n: this.n, view: this.view(), jobs: from ? this.jobs.filter(j => j.n > from) : [] }));
    };
    const late = setTimeout(reply, HOLD);
    res.on('close', () => { clearTimeout(late); if (this.ask?.res === res) this.ask = null; });
    if (from < this.n) return reply();
    this.ask = { res, reply };
  }
  // 보일 것이 달라졌으면 알린다.
  moved() { const s = JSON.stringify(this.view()); if (s === this.was) return; this.was = s; this.n++; this.ask?.reply(); }
  // 기다리던 물음이 있어 바로 건넸으면 true. 아니면 다음 물음에 건넨다.
  job(j) { const now = Date.now(); this.jobs = [...this.jobs.filter(x => now - x.at < OLD), { n: ++this.n, at: now, ...j }]; const now1 = !!this.ask; this.ask?.reply(); return now1; }
  say(id, title, text) { this.job({ do: 'say', id, title: String(title).slice(0, 60), text: String(text).slice(0, 240) }); }
}
