// 지금 쓰는 중인지 본다. 어떤 프로그램이 그 폴더에서 실행 중이거나, 거기서 일하고 있거나, 그 안의 파일을 열고 있는지.
// 읽기만 한다. 읽은 폴더와 명령은 견주는 데만 쓰고, 밖으로는 프로그램 이름만 낸다.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;

static class Use
{
    [StructLayout(LayoutKind.Sequential)] struct Basic { public IntPtr a, peb, b, c, pid, up; }
    [StructLayout(LayoutKind.Sequential)] struct Io { public IntPtr status, info; }
    [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr h, int c, ref Basic b, int n, out int got);
    [DllImport("ntdll.dll")] static extern int NtQueryInformationFile(IntPtr h, out Io io, IntPtr b, int n, int c);
    [DllImport("kernel32.dll")] static extern bool ReadProcessMemory(IntPtr h, IntPtr at, byte[] b, IntPtr n, out IntPtr got);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint a, bool i, int p);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageNameW(IntPtr h, int f, StringBuilder s, ref int n);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateFileW(string p, uint access, uint share, IntPtr sec, uint how, uint flags, IntPtr t);

    class One { public string name = "", exe = "", dir = "", line = ""; }
    static readonly Dictionary<int, One> all = new Dictionary<int, One>(); static readonly object gate = new object(); static readonly int me = Process.GetCurrentProcess().Id;
    static byte[] Read(IntPtr h, IntPtr at, int n) { var b = new byte[n]; IntPtr got; return ReadProcessMemory(h, at, b, (IntPtr)n, out got) && (int)got == n ? b : null; }
    static string Word(IntPtr h, IntPtr at) { var b = Read(h, at, 16); if (b == null) return ""; int n = BitConverter.ToUInt16(b, 0); long p = BitConverter.ToInt64(b, 8); if (n == 0 || p == 0) return ""; b = Read(h, (IntPtr)p, n); return b == null ? "" : Encoding.Unicode.GetString(b); }
    static Dictionary<int, One> All()
    {
        lock (gate)
        {
            if (all.Count > 0) return all;
            foreach (var p in Process.GetProcesses())
            {
                int id = p.Id; var o = new One { name = p.ProcessName }; p.Dispose(); if (id <= 4 || id == me) continue; all[id] = o;
                IntPtr h = OpenProcess(0x1010, false, id); bool deep = h != IntPtr.Zero; if (!deep) h = OpenProcess(0x1000, false, id); if (h == IntPtr.Zero) continue;
                try
                {
                    var s = new StringBuilder(2048); int n = 2048; if (QueryFullProcessImageNameW(h, 0, s, ref n)) o.exe = s.ToString();
                    var b = new Basic(); int got; if (deep && NtQueryInformationProcess(h, 0, ref b, Marshal.SizeOf(b), out got) == 0 && b.peb != IntPtr.Zero) { var q = Read(h, b.peb + 0x20, 8); if (q != null) { var r = (IntPtr)BitConverter.ToInt64(q, 0); o.dir = Word(h, r + 0x38).TrimEnd('\\'); o.line = Word(h, r + 0x70).Replace('/', '\\'); } }
                }
                catch { }
                CloseHandle(h);
            }
            return all;
        }
    }
    static bool In(string p, string d) { return p.StartsWith(d, StringComparison.OrdinalIgnoreCase) && (p.Length == d.Length || p[d.Length] == '\\'); }
    static bool Has(string l, string d) { for (int i = l.IndexOf(d, StringComparison.OrdinalIgnoreCase); i >= 0; i = l.IndexOf(d, i + 1, StringComparison.OrdinalIgnoreCase)) if (i + d.Length == l.Length || "\\\" ',;".IndexOf(l[i + d.Length]) >= 0) return true; return false; }
    // 그 폴더에서 실행 중이거나 일하고 있는 프로그램
    public static List<string> Inside(string d) { d = d.TrimEnd('\\'); return All().Values.Where(o => In(o.exe, d) || In(o.dir, d) || Has(o.line, d)).Select(o => o.name).Distinct().ToList(); }

    // 그 파일을 열고 있는 프로그램. 파일을 잠그지 않고 윈도우에 묻는다.
    public static void Open(string p, HashSet<string> to, IntPtr room)
    {
        IntPtr h = CreateFileW(p, 0x80, 7, IntPtr.Zero, 3, 0x02200000, IntPtr.Zero); if (h == new IntPtr(-1)) return; Io io;
        if (NtQueryInformationFile(h, out io, room, 4096, 47) == 0) for (int i = 0, n = Math.Min(Marshal.ReadInt32(room), 500); i < n; i++) { int id = (int)Marshal.ReadInt64(room, 8 + 8 * i); if (id <= 4 || id == me) continue; One o; to.Add(All().TryGetValue(id, out o) ? o.name : ""); }
        CloseHandle(h);
    }
    // 윈도우에 묻는 데 시간이 걸리므로 최근에 쓰인 것, 최근에 읽힌 것, 큰 것부터 2초 동안 본다. 여기서 놓쳐도 지우는 순간 파일마다 다시 확인한다.
    public static List<string> Open(List<Seen> l)
    {
        var a = l.OrderByDescending(f => f.wrote).Take(80).ToList(); var r = l.OrderByDescending(f => f.read).Take(80).ToList(); var z = l.OrderByDescending(f => f.size).Take(80).ToList(); var done = new HashSet<string>(); var t = Stopwatch.StartNew();
        var s = new HashSet<string>(); IntPtr b = Marshal.AllocHGlobal(4096); try { for (int i = 0; i < 80 && s.Count < 4 && t.ElapsedMilliseconds < 2000; i++) foreach (var x in new[] { a, r, z }) if (i < x.Count && done.Add(x[i].p)) Open(x[i].p, s, b); } finally { Marshal.FreeHGlobal(b); }
        return s.ToList();
    }
    public class Seen { public string p; public long size, wrote, read; }
}
