// 이 컴퓨터의 프로세스와 그래픽 사용량을 읽기만 해서 한 줄에 하나씩 JSON으로 내보낸다.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

static class Meter
{
    [DllImport("ntdll.dll")] static extern int NtQuerySystemInformation(int c, IntPtr p, int n, out int need);
    [DllImport("kernel32.dll")] static extern bool GetSystemTimes(out long idle, out long kernel, out long user);
    [StructLayout(LayoutKind.Sequential)] struct Mem { public uint len, load; public ulong total, free, pageTotal, pageFree, vTotal, vFree, ext; }
    [DllImport("kernel32.dll")] static extern bool GlobalMemoryStatusEx(ref Mem m);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    delegate bool Each(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumWindows(Each e, IntPtr l);
    [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern uint PdhOpenQueryW(string s, IntPtr u, out IntPtr q);
    [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern uint PdhAddEnglishCounterW(IntPtr q, string p, IntPtr u, out IntPtr c);
    [DllImport("pdh.dll")] static extern uint PdhCollectQueryData(IntPtr q);
    [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern uint PdhGetFormattedCounterArrayW(IntPtr c, uint f, ref uint size, ref uint n, IntPtr buf);

    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint a, bool i, int p);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageNameW(IntPtr h, uint f, StringBuilder s, ref int n);
    static string Exe(int pid) { IntPtr h = OpenProcess(0x1000, false, pid); if (h == IntPtr.Zero) return ""; var s = new StringBuilder(1024); int n = 1024; bool ok = QueryFullProcessImageNameW(h, 0, s, ref n); CloseHandle(h); return ok ? s.ToString() : ""; }

    [StructLayout(LayoutKind.Sequential)] struct Perf { public int cb; public IntPtr commit, limit, peak, total, avail, cache, kernel, paged, nonpaged, page; public int handles, procs, threads; }
    [DllImport("psapi.dll")] static extern bool GetPerformanceInfo(out Perf p, int n);

    static Dictionary<string, double> Read(IntPtr c)
    {
        var r = new Dictionary<string, double>(); uint size = 0, n = 0;
        if (PdhGetFormattedCounterArrayW(c, 0x8200, ref size, ref n, IntPtr.Zero) != 0x800007D2) return r;
        IntPtr b = Marshal.AllocHGlobal((int)size);
        if (PdhGetFormattedCounterArrayW(c, 0x8200, ref size, ref n, b) == 0)
            for (int i = 0; i < n; i++)
            {
                IntPtr e = IntPtr.Add(b, i * 24); if ((uint)Marshal.ReadInt32(e, 8) > 1) continue;
                string k = Marshal.PtrToStringUni(Marshal.ReadIntPtr(e)); double v = BitConverter.Int64BitsToDouble(Marshal.ReadInt64(e, 16)), o; r.TryGetValue(k, out o); r[k] = o + v;
            }
        Marshal.FreeHGlobal(b); return r;
    }
    static int Pid(string s) { int a = s.IndexOf("pid_"); if (a < 0) return -1; int e = s.IndexOf('_', a + 4), v; return int.TryParse(s.Substring(a + 4, (e < 0 ? s.Length : e) - a - 4), out v) ? v : -1; }
    static string Q(string s) { var b = new StringBuilder("\""); foreach (char c in s ?? "") { if (c == '"' || c == '\\') b.Append('\\').Append(c); else if (c < 32) b.Append(' '); else b.Append(c); } return b.Append('"').ToString(); }
    static string N(double v) { return Math.Round(v, 1).ToString(CultureInfo.InvariantCulture); }

    static void Main(string[] a)
    {
        int gap = a.Length > 0 ? int.Parse(a[0]) : 1000, count = a.Length > 1 ? int.Parse(a[1]) : 0;
        Console.OutputEncoding = new UTF8Encoding(false);
        IntPtr q, util, mem, card; PdhOpenQueryW(null, IntPtr.Zero, out q);
        PdhAddEnglishCounterW(q, "\\GPU Engine(*)\\Utilization Percentage", IntPtr.Zero, out util);
        PdhAddEnglishCounterW(q, "\\GPU Process Memory(*)\\Dedicated Usage", IntPtr.Zero, out mem);
        PdhAddEnglishCounterW(q, "\\GPU Adapter Memory(*)\\Dedicated Usage", IntPtr.Zero, out card);
        PdhCollectQueryData(q);
        double room = 0; try { using (var k = Microsoft.Win32.Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}")) foreach (string n in k.GetSubKeyNames()) try { using (var g = k.OpenSubKey(n)) { object v = g == null ? null : g.GetValue("HardwareInformation.qwMemorySize"); if (v is long) room = Math.Max(room, (long)v / 1048576.0); } } catch {} } catch {}
        var last = new Dictionary<long, long[]>(); var known = new HashSet<long>(); long i0, k0, u0; GetSystemTimes(out i0, out k0, out u0); long t0 = DateTime.UtcNow.Ticks;
        int size = 4 << 20; IntPtr buf = Marshal.AllocHGlobal(size); int cores = Environment.ProcessorCount;
        for (int round = 0; count == 0 || round <= count; round++)
        {
            int need, st; while ((st = NtQuerySystemInformation(5, buf, size, out need)) == unchecked((int)0xC0000004)) { size = need + (1 << 20); buf = Marshal.ReAllocHGlobal(buf, (IntPtr)size); }
            long t = DateTime.UtcNow.Ticks, i1, k1, u1; GetSystemTimes(out i1, out k1, out u1); PdhCollectQueryData(q);
            var gu = new Dictionary<int, Dictionary<string, double>>(); var gm = new Dictionary<int, double>(); var eng = new Dictionary<string, double>();
            if (round > 0)
            {
                foreach (var e in Read(util)) { int p = Pid(e.Key); if (p < 0 || e.Value <= 0) continue; int z = e.Key.IndexOf("engtype_"); string ty = z < 0 ? "" : e.Key.Substring(z + 8); Dictionary<string, double> d; if (!gu.TryGetValue(p, out d)) gu[p] = d = new Dictionary<string, double>(); double o; d.TryGetValue(ty, out o); d[ty] = o + e.Value; eng.TryGetValue(ty, out o); eng[ty] = o + e.Value; }
                foreach (var e in Read(mem)) { int p = Pid(e.Key); if (p < 0) continue; double o; gm.TryGetValue(p, out o); gm[p] = o + e.Value; }
            }
            var next = new Dictionary<long, long[]>(); var s = new StringBuilder(); var born1 = new StringBuilder(); double dt = Math.Max(1, t - t0); IntPtr x = buf; bool first = true;
            while (true)
            {
                int step = Marshal.ReadInt32(x), id = (int)Marshal.ReadInt64(x, 80); long born = Marshal.ReadInt64(x, 32), cpu = Marshal.ReadInt64(x, 40) + Marshal.ReadInt64(x, 48), io = Marshal.ReadInt64(x, 232) + Marshal.ReadInt64(x, 240);
                if (id != 0)
                {
                    long key = born ^ ((long)id << 40); long[] was; if (round > 0 && !known.Contains(key)) { known.Add(key); if (born1.Length > 0) born1.Append(','); born1.Append('[').Append(id).Append(',').Append(Q(Exe(id))).Append(']'); } next[key] = new long[] { cpu, io }; double c = 0, d = 0; if (last.TryGetValue(key, out was)) { c = (cpu - was[0]) / dt / cores * 100; d = (io - was[1]) / (dt / 1e7) / 1048576; }
                    double g = 0, m; Dictionary<string, double> ge; if (gu.TryGetValue(id, out ge)) foreach (double v in ge.Values) g = Math.Max(g, v); gm.TryGetValue(id, out m);
                    int len = (ushort)Marshal.ReadInt16(x, 56); IntPtr nm = Marshal.ReadIntPtr(x, 64);
                    if (!first) s.Append(','); first = false;
                    s.Append('[').Append(id).Append(',').Append(Marshal.ReadInt64(x, 88)).Append(',').Append(Q(nm == IntPtr.Zero ? "" : Marshal.PtrToStringUni(nm, len / 2))).Append(',').Append(born / 10000).Append(',').Append(N(c)).Append(',').Append(N(Marshal.ReadInt64(x, 8) / 1048576.0)).Append(',').Append(N(g)).Append(',').Append(N(m / 1048576)).Append(',').Append(N(d)).Append(']');
                }
                if (step == 0) break; x = IntPtr.Add(x, step);
            }
            double busy = 100.0 * (1 - (double)(i1 - i0) / Math.Max(1, (k1 - k0) + (u1 - u0))), top = 0, vram = 0; foreach (double v in eng.Values) top = Math.Max(top, v); if (round > 0) foreach (double v in Read(card).Values) vram = Math.Max(vram, v);
            Mem me = new Mem(); me.len = 64; GlobalMemoryStatusEx(ref me);
            Perf pf; GetPerformanceInfo(out pf, Marshal.SizeOf(typeof(Perf))); uint fp; GetWindowThreadProcessId(GetForegroundWindow(), out fp); var w = new StringBuilder();
            if (round % 5 <= 1) EnumWindows(delegate(IntPtr h, IntPtr l) { if (!IsWindowVisible(h)) return true; var tt = new StringBuilder(200); if (GetWindowTextW(h, tt, 200) == 0) return true; uint p; GetWindowThreadProcessId(h, out p); if (w.Length > 0) w.Append(','); w.Append('[').Append(p).Append(',').Append(Q(tt.ToString())).Append(']'); return true; }, IntPtr.Zero);
            if (round > 0) { Console.Out.WriteLine("{\"t\":" + (t - 621355968000000000) / 10000 + ",\"cpu\":" + N(busy) + ",\"used\":" + N((me.total - me.free) / 1048576.0) + ",\"total\":" + N(me.total / 1048576.0) + ",\"gpu\":" + N(Math.Min(100, top)) + ",\"vram\":" + N(vram / 1048576) + ",\"room\":" + N(room) + ",\"pool\":" + N(((long)pf.paged + (long)pf.nonpaged) * (double)(long)pf.page / 1048576) + ",\"front\":" + fp + ",\"exe\":[" + born1 + "],\"wins\":[" + w + "],\"list\":[" + s + "]}"); Console.Out.Flush(); }
            last = next; t0 = t; i0 = i1; k0 = k1; u0 = u1; Thread.Sleep(Math.Max(50, gap - (int)((DateTime.UtcNow.Ticks - t) / 10000)));
        }
        Console.Error.WriteLine("cost " + System.Diagnostics.Process.GetCurrentProcess().TotalProcessorTime.TotalMilliseconds + "ms, memory " + System.Diagnostics.Process.GetCurrentProcess().WorkingSet64 / 1048576 + "MB");
    }
}
