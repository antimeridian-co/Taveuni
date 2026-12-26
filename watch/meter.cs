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

    // 어느 폴더에서 실행됐는지. 명령과 환경 변수는 읽지 않는다.
    [StructLayout(LayoutKind.Sequential)] struct Basic { public IntPtr a, peb, b, c, pid, up; }
    [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr h, int c, ref Basic b, int n, out int got);
    [DllImport("kernel32.dll")] static extern bool ReadProcessMemory(IntPtr h, IntPtr at, byte[] b, IntPtr n, out IntPtr got);
    static byte[] Peek(IntPtr h, long at, int n) { var b = new byte[n]; IntPtr got; return at != 0 && ReadProcessMemory(h, (IntPtr)at, b, (IntPtr)n, out got) && (int)got == n ? b : null; }
    static string Dir(int pid)
    {
        IntPtr h = OpenProcess(0x1010, false, pid); if (h == IntPtr.Zero) return "";
        try { var b = new Basic(); int got; if (NtQueryInformationProcess(h, 0, ref b, Marshal.SizeOf(b), out got) != 0 || b.peb == IntPtr.Zero) return ""; var q = Peek(h, (long)b.peb + 0x20, 8); if (q == null) return ""; q = Peek(h, BitConverter.ToInt64(q, 0) + 0x38, 16); if (q == null) return ""; int n = BitConverter.ToUInt16(q, 0); if (n == 0 || n > 2000) return ""; q = Peek(h, BitConverter.ToInt64(q, 8), n); return q == null ? "" : Encoding.Unicode.GetString(q); }
        catch { return ""; } finally { CloseHandle(h); }
    }

    // 윈도우 서비스의 이름. 여러 서비스가 svchost라는 한 이름으로 돌아서, 번호로 이어야 무엇인지 알 수 있다.
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode)] static extern IntPtr OpenSCManagerW(string m, string d, uint a);
    [DllImport("advapi32.dll")] static extern bool CloseServiceHandle(IntPtr h);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode)] static extern bool EnumServicesStatusExW(IntPtr h, int level, int type, int state, IntPtr b, int n, out int need, out int count, ref int next, string group);
    static string Services()
    {
        var s = new StringBuilder(); IntPtr h = OpenSCManagerW(null, null, 4); if (h == IntPtr.Zero) return ""; int size = 1 << 18; IntPtr b = Marshal.AllocHGlobal(size);
        try { int need, n, next = 0; if (!EnumServicesStatusExW(h, 0, 0x30, 1, b, size, out need, out n, ref next, null) && n == 0) return ""; for (int i = 0; i < n; i++) { IntPtr e = IntPtr.Add(b, i * 56); int id = Marshal.ReadInt32(e, 44); if (id <= 0) continue; if (s.Length > 0) s.Append(','); s.Append('[').Append(id).Append(',').Append(Q(Marshal.PtrToStringUni(Marshal.ReadIntPtr(e, 8)))).Append(',').Append(Q(Marshal.PtrToStringUni(Marshal.ReadIntPtr(e)))).Append(']'); } }
        finally { Marshal.FreeHGlobal(b); CloseServiceHandle(h); } return s.ToString();
    }

    [StructLayout(LayoutKind.Sequential)] struct Perf { public int cb; public IntPtr commit, limit, peak, total, avail, cache, kernel, paged, nonpaged, page; public int handles, procs, threads; }
    [DllImport("psapi.dll")] static extern bool GetPerformanceInfo(out Perf p, int n);

    // 소리를 내거나 마이크를 쓰는 프로그램의 번호. 소리의 내용은 다루지 않는다.
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class DevEnum { }
    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IDevEnum { [PreserveSig] int EnumAudioEndpoints(int flow, int mask, out IDevs l); }
    [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IDevs { [PreserveSig] int GetCount(out int n); [PreserveSig] int Item(int i, out IDev d); }
    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IDev { [PreserveSig] int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
    [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IMgr { void a(); void b(); [PreserveSig] int GetSessionEnumerator(out ISess e); }
    [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ISess { [PreserveSig] int GetCount(out int n); [PreserveSig] int GetSession(int i, [MarshalAs(UnmanagedType.IUnknown)] out object c); }
    [ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ICtl { [PreserveSig] int GetState(out int s); void a(); void b(); void c(); void d(); void e(); void f(); void g(); void h(); void i(); void j(); [PreserveSig] int GetProcessId(out int p); }
    static string Loud()
    {
        var on = new HashSet<int>(); object root = null;
        try
        {
            root = new DevEnum(); IDevs l; int n; if (((IDevEnum)root).EnumAudioEndpoints(2, 1, out l) != 0) return ""; l.GetCount(out n);
            for (int i = 0; i < n; i++)
            {
                IDev d; if (l.Item(i, out d) != 0) continue; var id = new Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"); object o; ISess s;
                if (d.Activate(ref id, 23, IntPtr.Zero, out o) == 0 && ((IMgr)o).GetSessionEnumerator(out s) == 0)
                {
                    int m; s.GetCount(out m); for (int j = 0; j < m; j++) { object c; int st, p; if (s.GetSession(j, out c) != 0) continue; var x = c as ICtl; if (x != null && x.GetState(out st) == 0 && st == 1 && x.GetProcessId(out p) == 0 && p > 0) on.Add(p); Marshal.ReleaseComObject(c); }
                    Marshal.ReleaseComObject(s); Marshal.ReleaseComObject(o);
                }
                Marshal.ReleaseComObject(d);
            }
            Marshal.ReleaseComObject(l);
        }
        catch { }
        finally { if (root != null) Marshal.ReleaseComObject(root); }
        return string.Join(",", on);
    }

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
        // 그래픽 사용량은 첫 준비에 몇 초가 걸리므로 따로 준비하고, 그동안 나머지부터 알린다.
        IntPtr q = IntPtr.Zero, util = IntPtr.Zero, mem = IntPtr.Zero, card = IntPtr.Zero, disk = IntPtr.Zero; string loud = ""; int gpuAt = -1; bool gpuOn = false;
        var open = new Thread(delegate() { PdhOpenQueryW(null, IntPtr.Zero, out q);
        PdhAddEnglishCounterW(q, "\\GPU Engine(*)\\Utilization Percentage", IntPtr.Zero, out util);
        PdhAddEnglishCounterW(q, "\\GPU Process Memory(*)\\Dedicated Usage", IntPtr.Zero, out mem);
        PdhAddEnglishCounterW(q, "\\GPU Adapter Memory(*)\\Dedicated Usage", IntPtr.Zero, out card);
        PdhAddEnglishCounterW(q, "\\PhysicalDisk(_Total)\\Avg. Disk sec/Transfer", IntPtr.Zero, out disk);
        PdhCollectQueryData(q); Volatile.Write(ref gpuOn, true); }); open.IsBackground = true; open.Start();
        double room = 0; try { using (var k = Microsoft.Win32.Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}")) foreach (string n in k.GetSubKeyNames()) try { using (var g = k.OpenSubKey(n)) { object v = g == null ? null : g.GetValue("HardwareInformation.qwMemorySize"); if (v is long) room = Math.Max(room, (long)v / 1048576.0); } } catch {} } catch {}
        var last = new Dictionary<long, long[]>(); var known = new HashSet<long>(); long i0, k0, u0; GetSystemTimes(out i0, out k0, out u0); long t0 = DateTime.UtcNow.Ticks;
        int size = 4 << 20; IntPtr buf = Marshal.AllocHGlobal(size); int cores = Environment.ProcessorCount;
        for (int round = 0; count == 0 || round <= count; round++)
        {
            int need, st; while ((st = NtQuerySystemInformation(5, buf, size, out need)) == unchecked((int)0xC0000004)) { size = need + (1 << 20); buf = Marshal.ReAllocHGlobal(buf, (IntPtr)size); }
            long t = DateTime.UtcNow.Ticks, i1, k1, u1; GetSystemTimes(out i1, out k1, out u1); bool gpu = gpuAt >= 0 || Volatile.Read(ref gpuOn); if (gpu) { PdhCollectQueryData(q); gpuAt++; }
            var gu = new Dictionary<int, Dictionary<string, double>>(); var gm = new Dictionary<int, double>(); var eng = new Dictionary<string, double>();
            if (gpu)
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
                    long key = born ^ ((long)id << 40); long[] was; if (round > 0 && !known.Contains(key)) { known.Add(key); if (born1.Length > 0) born1.Append(','); born1.Append('[').Append(id).Append(',').Append(Q(Exe(id))).Append(',').Append(Q(Dir(id))).Append(']'); } next[key] = new long[] { cpu, io }; double c = 0, d = 0; if (last.TryGetValue(key, out was)) { c = (cpu - was[0]) / dt / cores * 100; d = (io - was[1]) / (dt / 1e7) / 1048576; }
                    double g = 0, m; Dictionary<string, double> ge; if (gu.TryGetValue(id, out ge)) foreach (double v in ge.Values) g = Math.Max(g, v); gm.TryGetValue(id, out m);
                    int len = (ushort)Marshal.ReadInt16(x, 56); IntPtr nm = Marshal.ReadIntPtr(x, 64);
                    if (!first) s.Append(','); first = false;
                    s.Append('[').Append(id).Append(',').Append(Marshal.ReadInt64(x, 88)).Append(',').Append(Q(nm == IntPtr.Zero ? "" : Marshal.PtrToStringUni(nm, len / 2))).Append(',').Append(born / 10000).Append(',').Append(N(c)).Append(',').Append(N(Marshal.ReadInt64(x, 8) / 1048576.0)).Append(',').Append(N(g)).Append(',').Append(N(m / 1048576)).Append(',').Append(N(d)).Append(',').Append(cpu / 10000).Append(',').Append(io >> 20).Append(',').Append(Marshal.ReadInt64(x, 200) >> 20).Append(']');
                }
                if (step == 0) break; x = IntPtr.Add(x, step);
            }
            double busy = 100.0 * (1 - (double)(i1 - i0) / Math.Max(1, (k1 - k0) + (u1 - u0))), top = 0, vram = 0; foreach (double v in eng.Values) top = Math.Max(top, v); if (gpu) foreach (double v in Read(card).Values) vram = Math.Max(vram, v);
            double lag = 0; if (gpu) foreach (double v in Read(disk).Values) lag = v * 1000; if (round % 5 == 1) loud = Loud();
            Mem me = new Mem(); me.len = 64; GlobalMemoryStatusEx(ref me);
            Perf pf; GetPerformanceInfo(out pf, Marshal.SizeOf(typeof(Perf))); uint fp; GetWindowThreadProcessId(GetForegroundWindow(), out fp); var w = new StringBuilder();
            if (round % 5 <= 1) EnumWindows(delegate(IntPtr h, IntPtr l) { if (!IsWindowVisible(h)) return true; var tt = new StringBuilder(200); if (GetWindowTextW(h, tt, 200) == 0) return true; uint p; GetWindowThreadProcessId(h, out p); if (w.Length > 0) w.Append(','); w.Append('[').Append(p).Append(',').Append(Q(tt.ToString())).Append(']'); return true; }, IntPtr.Zero);
            if (round > 0) { Console.Out.WriteLine("{\"t\":" + (t - 621355968000000000) / 10000 + ",\"cpu\":" + N(busy) + ",\"used\":" + N((me.total - me.free) / 1048576.0) + ",\"total\":" + N(me.total / 1048576.0) + ",\"gpu\":" + N(Math.Min(100, top)) + ",\"vram\":" + N(vram / 1048576) + ",\"room\":" + N(room) + (gpu ? "" : ",\"wait\":1") + ",\"pool\":" + N(((long)pf.paged + (long)pf.nonpaged) * (double)(long)pf.page / 1048576) + ",\"left\":" + N(me.free / 1048576.0) + ",\"commit\":" + N((long)pf.commit * (double)(long)pf.page / 1048576) + ",\"limit\":" + N((long)pf.limit * (double)(long)pf.page / 1048576) + (gpu ? ",\"lag\":" + N(lag) : "") + ",\"spent\":[" + ((k1 + u1 - i1) / 10000) + "," + ((k1 + u1) / 10000) + "],\"loud\":[" + loud + "],\"front\":" + fp + ",\"exe\":[" + born1 + "],\"svc\":[" + (round % 60 == 1 ? Services() : "") + "],\"wins\":[" + w + "],\"list\":[" + s + "]}"); Console.Out.Flush(); }
            last = next; t0 = t; i0 = i1; k0 = k1; u0 = u1; Thread.Sleep(Math.Max(50, (round == 0 ? Math.Min(gap, 400) : gap) - (int)((DateTime.UtcNow.Ticks - t) / 10000)));
        }
        Console.Error.WriteLine("cost " + System.Diagnostics.Process.GetCurrentProcess().TotalProcessorTime.TotalMilliseconds + "ms, memory " + System.Diagnostics.Process.GetCurrentProcess().WorkingSet64 / 1048576 + "MB");
    }
}
