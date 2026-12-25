// 윈도우에서 저장 공간을 재고, 정리와 끄기를 실제로 한다. 할 일은 첫 인자로 받고, 대상은 표준 입력으로 한 줄에 하나씩 받는다.
// 답은 한 줄에 하나씩, 칸은 탭으로 나눈다. 무엇을 지워도 되는지는 앱(care/index.js)이 먼저 가려서 넘긴다.
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Threading;
using Microsoft.Win32;

[assembly: System.Reflection.AssemblyTitle("Taveuni")]
[assembly: System.Reflection.AssemblyProduct("Taveuni")]

static class Care
{
    static readonly object gate = new object();
    static void Say(params object[] a) { lock (gate) Console.Out.WriteLine(string.Join("\t", a.Select(x => Convert.ToString(x, System.Globalization.CultureInfo.InvariantCulture).Replace('\t', ' ').Replace('\n', ' ').Replace('\r', ' ')))); }
    static readonly TextReader In = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
    static IEnumerable<string> Lines() { string l; while ((l = In.ReadLine()) != null) if (l.Length > 0) yield return l; }
    static long Ms(long filetime) { return filetime <= 0 ? 0 : (filetime - 116444736000000000) / 10000; }

    // ---- 폴더 재기. 이름과 크기만 읽고 파일은 열지 않는다.
    [StructLayout(LayoutKind.Sequential, Pack = 4, CharSet = CharSet.Unicode)]
    struct Entry { public uint attr; public long made, read, wrote; public uint high, low, tag, x; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string name; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 14)] public string alt; }
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr FindFirstFileExW(string p, int level, out Entry e, int op, IntPtr f, int flags);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool FindNextFileW(IntPtr h, out Entry e);
    [DllImport("kernel32.dll")] static extern bool FindClose(IntPtr h);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateFileW(string p, uint access, uint share, IntPtr sec, uint how, uint flags, IntPtr t);
    [DllImport("kernel32.dll")] static extern bool GetFileInformationByHandleEx(IntPtr h, int c, IntPtr b, int n);

    class Dir { public Dir up; public string name; public long size, wrote; public long files; public int left = 1; public bool shut; public List<Dir> kids; }
    static string PathOf(Dir d) { var s = new Stack<string>(); for (; d != null; d = d.up) s.Push(d.name); return string.Join("\\", s); }
    static long count, bytes, shutDirs; static string near = "";

    const int BUF = 1 << 16;
    static unsafe void Scan(string root, long min)
    {
        root = root.TrimEnd('\\'); var top = new Dir { name = root }; var seen = new HashSet<long>(); var repos = new ConcurrentBag<string>(); var big = new ConcurrentBag<Tuple<Dir, string, long, long>>();
        var todo = new ConcurrentStack<Dir>(); todo.Push(top); int open = 1; var idle = new SemaphoreSlim(1);
        var timer = new Timer(delegate { Say("P", Interlocked.Read(ref count), Interlocked.Read(ref bytes), near); }, null, 300, 300);
        var hands = Enumerable.Range(0, Math.Max(4, Math.Min(12, Environment.ProcessorCount - 2))).Select(n => new Thread(delegate ()
        {
            IntPtr buf = Marshal.AllocHGlobal(BUF);
            while (Volatile.Read(ref open) > 0)
            {
                Dir d; if (!todo.TryPop(out d)) { Thread.Sleep(1); continue; }
                string at = PathOf(d); if (n == 0) near = at; IntPtr h = CreateFileW(@"\\?\" + at + "\\", 1, 7, IntPtr.Zero, 3, 0x02000000, IntPtr.Zero);
                if (h == new IntPtr(-1)) { d.shut = true; Interlocked.Increment(ref shutDirs); }
                else
                {
                    long size = 0, files = 0, wrote = 0;
                    while (GetFileInformationByHandleEx(h, 10, buf, BUF)) for (byte* x = (byte*)buf; ; x += *(int*)x)
                    {
                        uint attr = *(uint*)(x + 56); int len = *(int*)(x + 60) / 2; char* nm = (char*)(x + 104); bool dir = (attr & 0x10) != 0;
                        // 다른 곳을 가리키기만 하는 것(접합점, 링크)은 따라가지 않는다. OneDrive처럼 내용이 있는 것은 따라간다.
                        uint tag = (attr & 0x400) != 0 ? *(uint*)(x + 64) : 0; bool skip = tag == 0xA0000003 || tag == 0xA000000C || dir && nm[0] == '.' && (len == 1 || len == 2 && nm[1] == '.');
                        if (!skip && nm[0] == '.' && len == 4 && nm[1] == 'g' && nm[2] == 'i' && nm[3] == 't') repos.Add(at);
                        if (!skip && dir) { var k = new Dir { up = d, name = new string(nm, 0, len) }; (d.kids ?? (d.kids = new List<Dir>())).Add(k); Interlocked.Increment(ref open); todo.Push(k); }
                        else if (!skip)
                        {
                            long s = *(long*)(x + 48), w = *(long*)(x + 24); files++; if (w > wrote) wrote = w; // 디스크에서 실제로 차지하는 크기. 인터넷에만 있는 파일은 0이다.
                            if (s >= 262144) { lock (seen) if (!seen.Add(*(long*)(x + 96))) s = 0; } // 이름이 여럿인 같은 파일은 한 번만 센다
                            size += s; if (s >= min) big.Add(Tuple.Create(d, new string(nm, 0, len), s, w));
                        }
                        if (*(int*)x == 0) break;
                    }
                    CloseHandle(h); d.size += size; d.files += files; d.wrote = Math.Max(d.wrote, wrote); Interlocked.Add(ref count, files); Interlocked.Add(ref bytes, size);
                }
                Interlocked.Decrement(ref open);
            }
        }) { IsBackground = true, Priority = ThreadPriority.BelowNormal }).ToList();
        foreach (var t in hands) t.Start(); foreach (var t in hands) t.Join(); timer.Dispose();
        Total(top); Out(top, min); foreach (var b in big) Say("F", PathOf(b.Item1) + "\\" + b.Item2, b.Item3, Ms(b.Item4));
        foreach (string r in repos) Say("G", r); Say("E", count, bytes, shutDirs);
    }
    static void Total(Dir top) { var order = new List<Dir>(); var s = new Stack<Dir>(); s.Push(top); while (s.Count > 0) { var d = s.Pop(); order.Add(d); if (d.kids != null) foreach (var k in d.kids) s.Push(k); } for (int i = order.Count - 1; i > 0; i--) { var d = order[i]; d.up.size += d.size; d.up.files += d.files; if (d.wrote > d.up.wrote) d.up.wrote = d.wrote; } }
    static void Out(Dir top, long min) { var s = new Stack<Dir>(); s.Push(top); while (s.Count > 0) { var d = s.Pop(); if (d != top && d.size < min && !(d.shut && d.up == top)) continue; Say("D", PathOf(d), d.size, d.files, Ms(d.wrote), d.shut ? 1 : 0); if (d.kids != null) foreach (var k in d.kids) s.Push(k); } }

    // ---- 지우기. days보다 오래 손대지 않은 파일만 지우고, 쓰는 중인 파일은 건너뛴다. 링크는 따라가지 않는다.
    // dry이면 지우지 않고 세기만 한다. 화면에 보이는 크기와 실제로 지우는 것이 같은 규칙을 쓴다.
    class Sweep
    {
        public bool dry; public long before, freed, gone, kept;
        public bool One(string p, long size, long newest, uint attr) { if (before > 0 && newest > before) { kept++; return false; } if (!dry) { if ((attr & 1) != 0) SetFileAttributesW(p, 0x80); if (!DeleteFileW(p)) { kept++; return false; } } freed += size; gone++; if (!dry && gone % 200 == 0) Say("P", gone, freed); return true; }
        public bool All(string at, bool self)
        {
            Entry e; IntPtr h = FindFirstFileExW(@"\\?\" + at + "\\*", 1, out e, 0, IntPtr.Zero, 2); if (h == new IntPtr(-1)) return false; bool empty = true;
            do
            {
                if (e.name == "." || e.name == "..") continue; string p = at + "\\" + e.name; if ((e.attr & 0x400) != 0) { empty = false; continue; }
                if ((e.attr & 0x10) != 0) empty &= All(p, true); else empty &= One(@"\\?\" + p, ((long)e.high << 32) | e.low, Math.Max(e.wrote, e.made), e.attr);
            } while (FindNextFileW(h, out e)); FindClose(h);
            return self && empty && (dry || RemoveDirectoryW(@"\\?\" + at));
        }
        // 폴더를 받으면 속을 비운다. self이면 그 폴더까지 지운다.
        public void Go(string p, bool self) { p = p.TrimEnd('\\'); var f = new FileInfo(p); if (f.Exists) One(@"\\?\" + p, f.Length, Math.Max(f.LastWriteTimeUtc.ToFileTimeUtc(), f.CreationTimeUtc.ToFileTimeUtc()), (uint)f.Attributes); else if (Directory.Exists(p) && (new DirectoryInfo(p).Attributes & FileAttributes.ReparsePoint) == 0) All(p, self); }
    }
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool DeleteFileW(string p);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool RemoveDirectoryW(string p);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool SetFileAttributesW(string p, uint a);

    // ---- 휴지통
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Op { public IntPtr hwnd; public uint func; public string from, to; public ushort flags; public bool aborted; public IntPtr map; public string title; }
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHFileOperationW(ref Op o);
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHEmptyRecycleBinW(IntPtr h, string root, uint flags);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool GetVolumeNameForVolumeMountPointW(string at, StringBuilder s, int n);
    // 휴지통이 받을 수 있는 크기. 이보다 크면 윈도우가 휴지통을 거치지 않고 지우므로 앱이 미리 막는다.
    static long Room(string drive)
    {
        var s = new StringBuilder(80); if (!GetVolumeNameForVolumeMountPointW(drive, s, 80)) return -1; string v = s.ToString(); int a = v.IndexOf('{'), b = v.IndexOf('}'); if (a < 0) return -1;
        using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Explorer\BitBucket\Volume\" + v.Substring(a, b - a + 1))) { if (k == null) return -1; if (Convert.ToInt32(k.GetValue("NukeOnDelete", 0)) != 0) return 0; return Convert.ToInt64(k.GetValue("MaxCapacity", -1)) * 1048576; }
    }
    static string BinDir(string path) { return Path.GetPathRoot(path) + @"$Recycle.Bin\" + WindowsIdentity.GetCurrent().User.Value; }
    static IEnumerable<Tuple<string, string, long, long>> InBin(string drive)
    {
        string d = Path.GetPathRoot(drive) + @"$Recycle.Bin\" + WindowsIdentity.GetCurrent().User.Value; if (!Directory.Exists(d)) yield break;
        foreach (string f in Directory.GetFiles(d, "$I*"))
        {
            string from; long size, when; try { using (var r = new BinaryReader(File.OpenRead(f), Encoding.Unicode)) { long ver = r.ReadInt64(); size = r.ReadInt64(); when = r.ReadInt64(); int n = ver >= 2 ? r.ReadInt32() : 260; from = Encoding.Unicode.GetString(r.ReadBytes(n * 2)).Split('\0')[0]; } } catch { continue; }
            yield return Tuple.Create(f, from, size, when);
        }
    }
    static void Trash(string p)
    {
        if (!File.Exists(p) && !Directory.Exists(p)) { Say("no", p, "없는 파일"); return; }
        var o = new Op { func = 3, from = p + "\0\0", flags = 0x40 | 0x10 | 0x4 | 0x400 | 0x4000 }; int r = SHFileOperationW(ref o); // 휴지통으로, 묻지 않고, 조용히. 휴지통에 못 넣을 때는 윈도우가 경고한다.
        if (r != 0 || o.aborted || File.Exists(p) || Directory.Exists(p)) { Say("no", p, r == 0x78 || r == 5 ? "권한 없음" : "쓰는 중이거나 권한 없음"); return; }
        var last = InBin(p).Where(t => string.Equals(t.Item2, p, StringComparison.OrdinalIgnoreCase)).OrderByDescending(t => t.Item4).FirstOrDefault(); Say("ok", p, last == null ? "" : last.Item1);
    }
    static void Restore(string mark)
    {
        var t = InBin(mark).FirstOrDefault(x => string.Equals(x.Item1, mark, StringComparison.OrdinalIgnoreCase)); if (t == null) { Say("no", mark, "휴지통에 없음"); return; }
        string body = Path.Combine(Path.GetDirectoryName(mark), "$R" + Path.GetFileName(mark).Substring(2)); if (File.Exists(t.Item2) || Directory.Exists(t.Item2)) { Say("no", t.Item2, "같은 이름의 파일이 있음"); return; }
        try { Directory.CreateDirectory(Path.GetDirectoryName(t.Item2)); if (Directory.Exists(body)) Directory.Move(body, t.Item2); else File.Move(body, t.Item2); File.Delete(mark); Say("ok", t.Item2); } catch (Exception e) { Say("no", t.Item2, e.Message); }
    }

    // ---- 프로그램 끄기, 늦추기
    delegate bool Each(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumWindows(Each e, IntPtr l);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
    [DllImport("user32.dll")] static extern bool PostMessageW(IntPtr h, uint m, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint c);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint a, bool i, int p);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll")] static extern bool SetPriorityClass(IntPtr h, uint c);
    [DllImport("kernel32.dll")] static extern uint GetPriorityClass(IntPtr h);
    [DllImport("kernel32.dll")] static extern bool TerminateProcess(IntPtr h, uint c);
    [DllImport("kernel32.dll")] static extern bool GetProcessTimes(IntPtr h, out long a, out long b, out long c, out long d);
    [StructLayout(LayoutKind.Sequential)] struct Throttle { public uint version, control, state; }
    [DllImport("kernel32.dll")] static extern bool SetProcessInformation(IntPtr h, int c, ref Throttle t, int n);
    // 번호가 다른 프로그램에 다시 쓰였을 수 있으니 켜진 시각까지 같은지 본다.
    static IntPtr Same(string l, uint access, out int pid) { var a = l.Split(' '); pid = int.Parse(a[0]); IntPtr h = OpenProcess(access | 0x1000, false, pid); if (h == IntPtr.Zero) return h; long b, x, y, z; if (!GetProcessTimes(h, out b, out x, out y, out z) || Math.Abs(b / 10000 - long.Parse(a[1])) > 2) { CloseHandle(h); return IntPtr.Zero; } return h; }
    static List<IntPtr> Windows(HashSet<uint> who) { var w = new List<IntPtr>(); EnumWindows(delegate (IntPtr h, IntPtr l) { uint p; GetWindowThreadProcessId(h, out p); if (who.Contains(p) && IsWindowVisible(h) && GetWindow(h, 4) == IntPtr.Zero) w.Add(h); return true; }, IntPtr.Zero); return w; }
    static HashSet<uint> Real(IEnumerable<string> l) { var s = new HashSet<uint>(); foreach (string x in l) { int p; IntPtr h = Same(x, 0, out p); if (h != IntPtr.Zero) { s.Add((uint)p); CloseHandle(h); } } return s; }

    // ---- 프로그램의 이름과 그림
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern uint PrivateExtractIconsW(string f, int i, int cx, int cy, IntPtr[] h, uint[] id, uint n, uint flags);
    [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr h);
    // 흰 그림은 흰 화면에서 보이지 않으므로 어두운 바탕에 얹는다
    static bool White(Bitmap b) { long n = 0, w = 0; for (int y = 0; y < b.Height; y += 2) for (int x = 0; x < b.Width; x += 2) { var c = b.GetPixel(x, y); if (c.A < 100) continue; n++; if (c.R > 225 && c.G > 225 && c.B > 225) w++; } return n > 0 && w > n * 0.96; }
    // ---- 이 컴퓨터의 사양. 일련번호는 읽지 않는다.
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct DEVMODE { [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string a; public short b, c, size, extra; public int d; public int x, y, turn, fixedOut; public short e, f, g, h, i; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string j; public short k; public int bits, w, hh, l, hz; public int m, n, o, p, q, r1, s, t; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct DISPLAY { public int cb; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string name; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string text; public int state; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string id; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string key; }
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplaySettingsW(string d, int mode, ref DEVMODE m);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplayDevicesW(string d, uint i, ref DISPLAY o, uint flags);
    static void Ask(string space, string what, string from, Action<System.Management.ManagementBaseObject> go) { try { using (var q = new System.Management.ManagementObjectSearcher(space, "SELECT " + what + " FROM " + from)) foreach (var o in q.Get()) go(o); } catch { } }
    static void Spec()
    {
        const string C = @"root\cimv2"; var size = new Dictionary<string, long>();
        try { using (var k = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}")) foreach (string n in k.GetSubKeyNames()) try { using (var g = k.OpenSubKey(n)) { var v = g.GetValue("HardwareInformation.qwMemorySize"); if (v != null) size[g.GetValue("DriverDesc") as string ?? ""] = Convert.ToInt64(v); } } catch { } } catch { }
        string show = ""; try { using (var k = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64).OpenSubKey(@"SOFTWARE\Microsoft\Windows NT\CurrentVersion")) show = k.GetValue("DisplayVersion") + "\t" + k.GetValue("CurrentBuild") + "." + k.GetValue("UBR"); } catch { }
        var jobs = new Action[] {
            () => Ask(C, "Caption, InstallDate", "Win32_OperatingSystem", o => { var x = show.Split('\t'); Say("os", o["Caption"], x[0], x.Length > 1 ? x[1] : "", Convert.ToString(o["InstallDate"]).PadRight(8).Substring(0, 8).Trim()); }),
            () => Ask(C, "Manufacturer, Model", "Win32_ComputerSystem", o => Say("model", o["Manufacturer"], o["Model"])),
            () => Ask(C, "Manufacturer, Product", "Win32_BaseBoard", o => Say("board", o["Manufacturer"], o["Product"])),
            () => Ask(C, "SMBIOSBIOSVersion, ReleaseDate", "Win32_BIOS", o => Say("bios", o["SMBIOSBIOSVersion"], Convert.ToString(o["ReleaseDate"]).PadRight(8).Substring(0, 8).Trim())),
            () => Ask(C, "Name, NumberOfCores, NumberOfLogicalProcessors, MaxClockSpeed", "Win32_Processor", o => Say("cpu", o["Name"], o["NumberOfCores"], o["NumberOfLogicalProcessors"], o["MaxClockSpeed"])),
            () => { Ask(C, "Capacity, ConfiguredClockSpeed, SMBIOSMemoryType, Manufacturer, PartNumber", "Win32_PhysicalMemory", o => Say("ram", o["Capacity"], o["ConfiguredClockSpeed"], o["SMBIOSMemoryType"], o["Manufacturer"], o["PartNumber"])); Ask(C, "MemoryDevices", "Win32_PhysicalMemoryArray", o => Say("slots", o["MemoryDevices"])); },
            () => Ask(C, "Name, DriverVersion", "Win32_VideoController", o => { string n = Convert.ToString(o["Name"]); long s; size.TryGetValue(n, out s); Say("gpu", n, s, o["DriverVersion"]); }),
            () => Ask(@"root\Microsoft\Windows\Storage", "FriendlyName, MediaType, BusType, Size", "MSFT_PhysicalDisk", o => Say("disk", o["FriendlyName"], o["MediaType"], o["BusType"], o["Size"])),
            () => {
                var name = new Dictionary<string, string>(); Ask(@"root\wmi", "InstanceName, UserFriendlyName", "WmiMonitorID", o => { var c = Convert.ToString(o["InstanceName"]).Split('\\'); var u = o["UserFriendlyName"] as ushort[]; if (c.Length > 1 && u != null) name[c[1]] = new string(u.TakeWhile(x => x != 0).Select(x => (char)x).ToArray()); });
                for (uint i = 0; i < 16; i++) { var d = new DISPLAY { cb = Marshal.SizeOf(typeof(DISPLAY)) }; if (!EnumDisplayDevicesW(null, i, ref d, 0)) break; if ((d.state & 1) == 0) continue; var m = new DEVMODE { size = (short)Marshal.SizeOf(typeof(DEVMODE)) }; if (!EnumDisplaySettingsW(d.name, -1, ref m)) continue; var s = new DISPLAY { cb = Marshal.SizeOf(typeof(DISPLAY)) }; string n = ""; if (EnumDisplayDevicesW(d.name, 0, ref s, 0)) { var c = s.id.Split('\\'); if (c.Length > 1) name.TryGetValue(c[1], out n); } Say("screen", n ?? "", m.w, m.hh, m.hz, (d.state & 4) != 0 ? 1 : 0); }
            },
        };
        System.Threading.Tasks.Parallel.Invoke(jobs);
    }
    // 시작 메뉴의 바로 가기. 설치 목록에 그림이 없는 프로그램의 그림을 여기서 찾는다.
    static void Menu()
    {
        dynamic sh = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        foreach (var root in new[] { Environment.SpecialFolder.CommonPrograms, Environment.SpecialFolder.Programs })
            try { foreach (string f in Directory.GetFiles(Environment.GetFolderPath(root), "*.lnk", SearchOption.AllDirectories)) try { var l = sh.CreateShortcut(f); Say("M", Path.GetFileNameWithoutExtension(f), (string)l.TargetPath, (string)l.IconLocation); } catch { } } catch { }
    }
    static bool Picture(string from, string to)
    {
        int at = 0; int c = from.LastIndexOf(','); if (c > 2 && int.TryParse(from.Substring(c + 1), out at)) from = from.Substring(0, c); from = Environment.ExpandEnvironmentVariables(from.Trim('"', ' '));
        try
        {
            if (from.EndsWith(".png", StringComparison.OrdinalIgnoreCase)) { using (var i = Image.FromFile(from)) using (var b = new Bitmap(48, 48)) { using (var g = Graphics.FromImage(b)) { g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic; g.DrawImage(i, 0, 0, 48, 48); } if (White(b)) using (var c1 = new Bitmap(48, 48)) { using (var g = Graphics.FromImage(c1)) { g.Clear(Color.FromArgb(27, 28, 32)); g.DrawImage(b, 7, 7, 34, 34); } c1.Save(to, ImageFormat.Png); } else b.Save(to, ImageFormat.Png); } return true; }
            var h = new IntPtr[1]; if (PrivateExtractIconsW(from, at, 48, 48, h, new uint[1], 1, 0) == 0 || h[0] == IntPtr.Zero) return false;
            using (var i = Icon.FromHandle(h[0])) using (var b = i.ToBitmap()) b.Save(to, ImageFormat.Png); DestroyIcon(h[0]); return true;
        }
        catch { return false; }
    }

    // ---- 설치한 프로그램
    [DllImport("shlwapi.dll", CharSet = CharSet.Unicode)] static extern int SHLoadIndirectString(string s, StringBuilder b, int n, IntPtr z);
    const string PACK = @"Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\";
    static string Loud(string s, string full) { if (s == null || !s.StartsWith("@{")) { if (s != null && s.StartsWith("ms-resource:")) s = "@{" + full + "?" + s + "}"; else return s; } var b = new StringBuilder(400); return SHLoadIndirectString(s, b, 400, IntPtr.Zero) == 0 ? b.ToString() : null; }
    static void Apps()
    {
        foreach (var v in new[] { Tuple.Create(RegistryHive.LocalMachine, RegistryView.Registry64), Tuple.Create(RegistryHive.LocalMachine, RegistryView.Registry32), Tuple.Create(RegistryHive.CurrentUser, RegistryView.Registry64) })
            using (var k = RegistryKey.OpenBaseKey(v.Item1, v.Item2).OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall")) if (k != null) foreach (string n in k.GetSubKeyNames()) using (var a = k.OpenSubKey(n))
                    {
                        string name = a.GetValue("DisplayName") as string, cut = a.GetValue("UninstallString") as string; if (string.IsNullOrEmpty(name) || string.IsNullOrEmpty(cut) || Convert.ToInt32(a.GetValue("SystemComponent", 0)) == 1 || a.GetValue("ParentKeyName") != null || a.GetValue("ReleaseType") != null) continue;
                        string icon = a.GetValue("DisplayIcon") as string ?? "", at = (a.GetValue("InstallLocation") as string ?? "").Trim('"', ' ').TrimEnd('\\'); if (at == "" && icon.IndexOf('\\') > 0) at = Path.GetDirectoryName(icon.Split(',')[0].Trim('"'));
                        Say("A", (v.Item1 == RegistryHive.CurrentUser ? "u" : v.Item2 == RegistryView.Registry32 ? "x" : "m") + "|" + n, name, a.GetValue("Publisher") as string ?? "", Convert.ToInt64(a.GetValue("EstimatedSize", 0)) * 1024, at, icon, a.GetValue("InstallDate") as string ?? "", a.GetValue("DisplayVersion") as string ?? "");
                    }
        using (var k = Registry.CurrentUser.OpenSubKey(PACK + @"Repository\Packages")) if (k != null) foreach (string full in k.GetSubKeyNames()) using (var a = k.OpenSubKey(full))
                {
                    string at = a.GetValue("PackageRootFolder") as string; if (at == null || at.StartsWith(@"C:\Windows", StringComparison.OrdinalIgnoreCase) || full.Contains("_neutral_split") || full.Contains("_neutral_~_")) continue;
                    string man; try { man = File.ReadAllText(Path.Combine(at, "AppxManifest.xml")); } catch { continue; } if (man.IndexOf("<Application ") < 0 || man.IndexOf("<Framework>true") > 0) continue;
                    string name = Loud(a.GetValue("DisplayName") as string, full); if (string.IsNullOrEmpty(name)) continue;
                    var pm = System.Text.RegularExpressions.Regex.Match(man, "<PublisherDisplayName>([^<]*)"); var lm = System.Text.RegularExpressions.Regex.Match(man, "Square44x44Logo=\"([^\"]*)"); string logo = "";
                    if (lm.Success) try { string dir = Path.GetDirectoryName(Path.Combine(at, lm.Groups[1].Value)), b = Path.GetFileNameWithoutExtension(lm.Groups[1].Value); logo = Directory.GetFiles(dir, b + "*.png").Where(f => f.IndexOf("contrast", StringComparison.OrdinalIgnoreCase) < 0).OrderBy(f => f.Contains("targetsize-48_altform-unplated") ? 0 : f.Contains("targetsize-48") ? 1 : f.Contains("scale-200") ? 2 : 3).FirstOrDefault() ?? ""; } catch { }
                    string maker = pm.Success ? System.Net.WebUtility.HtmlDecode(pm.Groups[1].Value) : ""; if (maker.StartsWith("ms-resource")) maker = Loud(maker, full) ?? "";
                    Say("A", "s|" + full, name, maker, 0, at, logo, "", full.Split('_')[1]);
                }
    }
    static RegistryKey AppKey(string id) { string n = id.Substring(2); return RegistryKey.OpenBaseKey(id[0] == 'u' ? RegistryHive.CurrentUser : RegistryHive.LocalMachine, id[0] == 'x' ? RegistryView.Registry32 : RegistryView.Registry64).OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\" + n); }
    static void Cut(string id)
    {
        using (var a = AppKey(id))
        {
            string c = a == null ? null : a.GetValue("UninstallString") as string; if (c == null) { Say("no", "지우는 방법이 없음"); return; } if (c.IndexOf("msiexec", StringComparison.OrdinalIgnoreCase) >= 0) c = System.Text.RegularExpressions.Regex.Replace(c, @"/I(?=\s*\{)", "/X", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
            string exe, rest; if (c.StartsWith("\"")) { int q = c.IndexOf('"', 1); exe = c.Substring(1, q - 1); rest = c.Substring(q + 1); } else { int q = c.IndexOf(".exe", StringComparison.OrdinalIgnoreCase); if (q < 0) { exe = c; rest = ""; } else { exe = c.Substring(0, q + 4); rest = c.Substring(q + 4); } }
            try { Process.Start(new ProcessStartInfo(Environment.ExpandEnvironmentVariables(exe), rest.Trim()) { UseShellExecute = true }); Say("ok"); } catch (Exception e) { Say("no", e.Message); }
        }
    }

    // ---- 켤 때 함께 켜지는 것. 작업 관리자가 쓰는 표시를 그대로 쓴다. 목록에서 지우지 않고 켜짐만 바꾼다.
    const string RUN = @"Software\Microsoft\Windows\CurrentVersion\Run", OKAY = @"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\";
    static bool On(RegistryKey hive, string kind, string name) { using (var k = hive.OpenSubKey(OKAY + kind)) { var b = k == null ? null : k.GetValue(name) as byte[]; return b == null || b.Length == 0 || (b[0] & 1) == 0; } }
    static void Starts()
    {
        var user = RegistryKey.OpenBaseKey(RegistryHive.CurrentUser, RegistryView.Registry64); var pc = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64);
        foreach (var v in new[] { Tuple.Create("u", user, RUN, "Run", 1), Tuple.Create("m", pc, RUN, "Run", 0), Tuple.Create("x", pc, RUN.Replace("Software\\", "Software\\WOW6432Node\\"), "Run32", 0) }) using (var k = v.Item2.OpenSubKey(v.Item3)) if (k != null) foreach (string n in k.GetValueNames()) if (n != "") Say("S", v.Item1 + "|" + n, n, Convert.ToString(k.GetValue(n)), On(v.Item2, v.Item4, n) ? 1 : 0, v.Item5);
        foreach (var v in new[] { Tuple.Create("f", user, Environment.SpecialFolder.Startup, 1), Tuple.Create("g", pc, Environment.SpecialFolder.CommonStartup, 0) }) { string d = Environment.GetFolderPath(v.Item3); if (Directory.Exists(d)) foreach (string f in Directory.GetFiles(d)) { string n = Path.GetFileName(f); if (n.ToLower() == "desktop.ini") continue; Say("S", v.Item1 + "|" + n, Path.GetFileNameWithoutExtension(f), Target(f), On(v.Item2, "StartupFolder", n) ? 1 : 0, v.Item4); } }
        using (var k = user.OpenSubKey(PACK + "SystemAppData")) if (k != null) foreach (string fam in k.GetSubKeyNames()) using (var a = k.OpenSubKey(fam)) if (a != null) foreach (string t in a.GetSubKeyNames()) using (var s = a.OpenSubKey(t)) { if (s == null) continue; object st = s.GetValue("State"); if (!(st is int) || s.GetValue("LastDisabledTime") == null && s.GetValue("UserEnabledStartupOnce") == null) continue; int x = (int)st; Say("S", "p|" + fam + "\\" + t, Family(fam), fam, x == 2 || x == 4 ? 1 : 0, x == 3 || x == 4 ? 0 : 1); }
    }
    static Dictionary<string, string> fams;
    static string Family(string fam) { if (fams == null) { fams = new Dictionary<string, string>(); using (var k = Registry.CurrentUser.OpenSubKey(PACK + @"Repository\Packages")) if (k != null) foreach (string full in k.GetSubKeyNames()) { var p = full.Split('_'); if (p.Length < 5 || full.Contains("_split") || full.Contains("_~_")) continue; using (var a = k.OpenSubKey(full)) { string n = Loud(a.GetValue("DisplayName") as string, full); if (!string.IsNullOrEmpty(n)) fams[p[0] + "_" + p[4]] = n; } } } string r; return fams.TryGetValue(fam, out r) ? r : fam.Split('_')[0]; }
    static string Target(string f) { if (!f.EndsWith(".lnk", StringComparison.OrdinalIgnoreCase)) return f; try { dynamic s = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell")); return (string)s.CreateShortcut(f).TargetPath; } catch { return f; } }
    static void Start(string id, bool on)
    {
        string n = id.Substring(2); var user = RegistryKey.OpenBaseKey(RegistryHive.CurrentUser, RegistryView.Registry64);
        try
        {
            if (id[0] == 'p') using (var k = user.OpenSubKey(PACK + "SystemAppData\\" + n, true)) k.SetValue("State", on ? 2 : 1, RegistryValueKind.DWord);
            else if (id[0] == 'u' || id[0] == 'f') using (var k = user.CreateSubKey(OKAY + (id[0] == 'u' ? "Run" : "StartupFolder"))) { var b = new byte[12]; b[0] = (byte)(on ? 2 : 3); if (!on) BitConverter.GetBytes(DateTime.UtcNow.ToFileTimeUtc()).CopyTo(b, 4); k.SetValue(n, b, RegistryValueKind.Binary); }
            else { Say("no", "관리자 권한이 필요함"); return; }
            Say("ok");
        }
        catch (Exception e) { Say("no", e.Message); }
    }

    // ---- 디스크의 종류와 상태
    static void Disks()
    {
        var disk = new Dictionary<string, string[]>();
        try { using (var q = new System.Management.ManagementObjectSearcher(@"root\Microsoft\Windows\Storage", "SELECT DeviceId, FriendlyName, MediaType, HealthStatus, BusType FROM MSFT_PhysicalDisk")) foreach (var o in q.Get()) disk[Convert.ToString(o["DeviceId"])] = new[] { Convert.ToString(o["FriendlyName"]).Trim(), Convert.ToInt32(o["MediaType"]) == 4 ? "SSD" : Convert.ToInt32(o["MediaType"]) == 3 ? "HDD" : "", Convert.ToString(o["HealthStatus"]) }; } catch { }
        var part = new Dictionary<char, string>(); try { using (var q = new System.Management.ManagementObjectSearcher(@"root\Microsoft\Windows\Storage", "SELECT DriveLetter, DiskNumber FROM MSFT_Partition")) foreach (var o in q.Get()) { char c = Convert.ToChar(o["DriveLetter"]); if (c > ' ') part[c] = Convert.ToString(o["DiskNumber"]); } } catch { }
        foreach (var d in DriveInfo.GetDrives())
        {
            if (!d.IsReady || d.DriveType == DriveType.CDRom || d.DriveType == DriveType.Network) continue; string n; string[] p = null; if (part.TryGetValue(d.Name[0], out n)) disk.TryGetValue(n, out p);
            long size = 0, num = 0; bool bin = d.DriveFormat == "NTFS"; if (bin) try { foreach (var t in InBin(d.Name)) { size += t.Item3; num++; } } catch { } Say("V", d.Name, d.VolumeLabel, d.TotalSize, d.TotalFreeSpace, p == null ? "" : p[0], p == null ? "" : p[1], p == null ? "" : p[2], size, num, bin ? Room(d.Name) : 0, d.DriveType == DriveType.Removable ? 1 : 0);
        }
    }

    // ---- 알림 영역의 아이콘과 알림. 할 일은 한 줄씩 받고, 누른 것을 한 줄씩 알린다. 앱이 꺼지면 함께 사라진다.
    [StructLayout(LayoutKind.Sequential)] struct Idle { public int size; public uint at; }
    [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref Idle i);
    [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int state);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
    // 열려 있는 앱 창을 앞으로 꺼낸다. 없으면 0.
    static int Front()
    {
        int found = 0;
        EnumWindows((h, l) =>
        {
            if (!IsWindowVisible(h)) return true; var s = new StringBuilder(300); GetWindowTextW(h, s, 300); if (!System.Text.RegularExpressions.Regex.IsMatch(s.ToString(), @"^(\(\d+\) )?Taveuni( - .+)?$")) return true;
            var c = new StringBuilder(80); GetClassNameW(h, c, 80); if (!System.Text.RegularExpressions.Regex.IsMatch(c.ToString(), "^(Chrome_WidgetWin|MozillaWindow)")) return true;
            if (IsIconic(h)) ShowWindow(h, 9); SetForegroundWindow(h); found = 1; return false;
        }, IntPtr.Zero);
        return found;
    }
    static void Tray(string ico)
    {
        var icon = new System.Windows.Forms.NotifyIcon { Text = "Taveuni", Icon = new Icon(ico, System.Windows.Forms.SystemInformation.SmallIconSize), Visible = true }; string id = ""; var wait = new Queue<string[]>();
        var menu = new System.Windows.Forms.ContextMenuStrip(); menu.Items.Add("열기", null, (s, e) => Say("O", Front())); menu.Items.Add("끄기", null, (s, e) => Say("Q")); icon.ContextMenuStrip = menu;
        icon.MouseClick += (s, e) => { if (e.Button == System.Windows.Forms.MouseButtons.Left) Say("O", Front()); }; icon.BalloonTipClicked += (s, e) => Say("C", id, Front()); icon.BalloonTipShown += (s, e) => Say("S", id);
        // 자리에 없거나 전체 화면을 쓰는 동안에는 기다렸다가 알린다
        var beat = new System.Windows.Forms.Timer { Interval = 2000, Enabled = true };
        beat.Tick += (s, e) =>
        {
            lock (wait) if (wait.Count == 0) return; int state; var i = new Idle { size = 8 }; GetLastInputInfo(ref i); if (SHQueryUserNotificationState(out state) != 0 || state != 5 || unchecked((uint)Environment.TickCount - i.at) > 120000) return;
            string[] x; lock (wait) x = wait.Dequeue(); id = x[1]; icon.ShowBalloonTip(10000, x[2], x[3], System.Windows.Forms.ToolTipIcon.None);
        };
        var hold = new System.Windows.Forms.Control(); GC.KeepAlive(hold.Handle);
        new Thread(() => { foreach (string l in Lines()) { var x = l.Split('\t'); if (x[0] == "N" && x.Length > 3) lock (wait) wait.Enqueue(x); } hold.BeginInvoke((Action)(() => System.Windows.Forms.Application.Exit())); }) { IsBackground = true }.Start();
        System.Windows.Forms.Application.Run(); icon.Visible = false; icon.Dispose();
    }

    [STAThread]
    static int Main(string[] a)
    {
        var o = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false), 1 << 16) { AutoFlush = a.Length > 0 && a[0] != "scan" ? true : false }; Console.SetOut(o);
        try
        {
            switch (a.Length > 0 ? a[0] : "")
            {
                case "scan": var beat = new Timer(delegate { lock (gate) o.Flush(); }, null, 200, 200); Scan(a[1], long.Parse(a[2])); GC.KeepAlive(beat); break;
                case "wipe": case "sum":
                    {
                        long days = long.Parse(a[1]), before = days == 0 ? 0 : DateTime.UtcNow.AddDays(-days).ToFileTimeUtc(); bool dry = a[0] == "sum", self = a[2] == "1"; var all = Lines().ToList();
                        if (dry) System.Threading.Tasks.Parallel.ForEach(all, new System.Threading.Tasks.ParallelOptions { MaxDegreeOfParallelism = 6 }, p => { var w = new Sweep { dry = true, before = before }; w.Go(p, self); Say("Z", p, w.freed, w.gone); });
                        else foreach (string p in all) { var w = new Sweep { before = before }; w.Go(p, self); Say("Z", p, w.freed, w.gone, w.kept); }
                        break;
                    }
                case "trash": foreach (string p in Lines()) Trash(p.TrimEnd('\\')); break;
                case "restore": foreach (string p in Lines()) Restore(p); break;
                case "bin": foreach (string p in Lines()) foreach (var t in InBin(p)) Say("B", t.Item2, t.Item3, Ms(t.Item4)); break;
                case "empty": foreach (string p in Lines()) { int r = SHEmptyRecycleBinW(IntPtr.Zero, p, 7); Say(r == 0 ? "ok" : "no", p); } break;
                case "quit": { var w = Windows(Real(Lines())); foreach (var h in w) PostMessageW(h, 0x10, IntPtr.Zero, IntPtr.Zero); Say("ok", w.Count); break; }
                case "show": { var w = Windows(Real(Lines())); foreach (var h in w) { if (IsIconic(h)) ShowWindow(h, 9); SetForegroundWindow(h); } Say("ok", w.Count); break; }
                case "kill": foreach (string l in Lines()) { int p; IntPtr h = Same(l, 1, out p); if (h == IntPtr.Zero) { Say("no", p); continue; } Say(TerminateProcess(h, 1) ? "ok" : "no", p); CloseHandle(h); } break;
                case "slow": foreach (string l in Lines()) { int p; IntPtr h = Same(l, 0x200, out p); if (h == IntPtr.Zero) { Say("no", p); continue; } bool on = a[1] == "on"; bool r = SetPriorityClass(h, on ? 0x4000u : 0x20u); var t = new Throttle { version = 1, control = on ? 1u : 0u, state = on ? 1u : 0u }; SetProcessInformation(h, 4, ref t, 12); Say(r ? "ok" : "no", p); CloseHandle(h); } break;
                case "who": foreach (string l in Lines()) { var x = l.Split('\t'); string d = "", n = "", m = ""; try { var v = FileVersionInfo.GetVersionInfo(x[0]); d = v.FileDescription ?? ""; n = v.ProductName ?? ""; m = v.CompanyName ?? ""; } catch { } Say("W", x[0], d.Trim(), n.Trim(), m.Trim(), Picture(x[0], x[1]) ? 1 : 0); } break;
                case "menu": Menu(); break;
                case "spec": Spec(); break;
                case "icon": foreach (string l in Lines()) { var x = l.Split('\t'); Say(Picture(x[0], x[1]) ? "ok" : "no", x[1]); } break;
                case "apps": Apps(); break;
                case "cut": Cut(a[1]); break;
                case "starts": Starts(); break;
                case "start": Start(a[1], a[2] == "on"); break;
                case "disks": Disks(); break;
                case "tray": Tray(a[1]); break;
                case "wake": Process.Start(new ProcessStartInfo(a[1], "\"" + a[2] + "\"") { WorkingDirectory = Path.GetDirectoryName(a[2]), UseShellExecute = false, CreateNoWindow = true }); break;
                default: return 2;
            }
        }
        catch (Exception e) { Say("X", e.Message); o.Flush(); return 1; }
        o.Flush(); return 0;
    }
}
