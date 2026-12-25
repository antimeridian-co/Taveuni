// 모든 드라이브의 파일과 폴더를 이름으로 찾는다. 이름표만 읽고 파일은 열지 않는다. 목록은 메모리에 두고, 바뀐 것은 바로 따라간다.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

class Index
{
    struct Found { public bool dir, link; public long size; public int time; public string name; }
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateFileW(string p, uint access, uint share, IntPtr sec, uint how, uint flags, IntPtr t);
    [DllImport("kernel32.dll")] static extern bool GetFileInformationByHandleEx(IntPtr h, int c, IntPtr b, int n);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    static readonly char[] low = Enumerable.Range(0, 65536).Select(i => char.ToLowerInvariant((char)i)).ToArray();

    // 한 줄이 파일 하나. parent가 음수면 드라이브의 뿌리다.
    int n = 0, used = 0; int[] parent = new int[1 << 20], at = new int[1 << 20]; long[] size = new long[1 << 20]; int[] time = new int[1 << 20]; byte[] flag = new byte[1 << 20]; byte[] len = new byte[1 << 20]; char[] pool = new char[1 << 25];
    readonly object gate = new object(); Dictionary<long, int> dirs = new Dictionary<long, int>(1 << 18);
    static int Clock(long t) { return t == 0 ? 0 : (int)Math.Max(0, Math.Min(int.MaxValue, (t - 116444736000000000L) / 10000000L)); }
    static long Key(int p, string name) { unchecked { long h = p * 1099511628211L + 7; foreach (char c in name) h = (h ^ low[c]) * 1099511628211L; return h; } }
    int Add(int p, string name, long sz, int t, bool dir)
    {
        if (n == parent.Length) { int m = n * 2; Array.Resize(ref parent, m); Array.Resize(ref at, m); Array.Resize(ref size, m); Array.Resize(ref time, m); Array.Resize(ref flag, m); Array.Resize(ref len, m); }
        if (used + name.Length > pool.Length) Array.Resize(ref pool, pool.Length * 2);
        name.CopyTo(0, pool, used, name.Length); parent[n] = p; at[n] = used; len[n] = (byte)Math.Min(255, name.Length); size[n] = sz; time[n] = t; flag[n] = (byte)(dir ? 1 : 0); used += name.Length; if (dir) dirs[Key(p, name)] = n; return n++;
    }
    string Name(int i) { return new string(pool, at[i], len[i]); }
    string Full(int i) { if (parent[i] < 0) return Name(i); var s = new StringBuilder(Name(i)); for (i = parent[i]; i >= 0; i = parent[i]) s.Insert(0, "\\").Insert(0, parent[i] < 0 ? Name(i).TrimEnd('\\') : Name(i)); return s.ToString(); }
    static bool Skip(string name, int depth) { return depth == 0 && (name.Equals("$Recycle.Bin", StringComparison.OrdinalIgnoreCase) || name.Equals("System Volume Information", StringComparison.OrdinalIgnoreCase)); }

    static Index now, next; static int count; static bool busy; static string store;
    static string[] only = new string[0]; // 시험할 때 훑을 폴더
    static IEnumerable<string> Drives() { if (only.Length > 0) return only; return DriveInfo.GetDrives().Where(d => { try { return d.IsReady && (d.DriveType == DriveType.Fixed || d.DriveType == DriveType.Removable); } catch { return false; } }).Select(d => d.Name); }
    static string Root(string path) { return Drives().Where(d => path.StartsWith(d, StringComparison.OrdinalIgnoreCase)).OrderByDescending(d => d.Length).FirstOrDefault(); }
    // 폴더를 여러 갈래로 나누어 훑는다.
    unsafe void Scan()
    {
        var q = new Stack<KeyValuePair<int, string>>(); int open = 0; foreach (var d in Drives()) lock (gate) q.Push(new KeyValuePair<int, string>(Add(-1, d, 0, 0, true), d));
        var roots = q.Select(x => x.Key).ToArray(); var ts = new List<Thread>();
        for (int k = 0; k < Math.Max(2, Math.Min(6, Environment.ProcessorCount / 2)); k++) { var t = new Thread(() =>
        {
            var got = new List<Found>(); IntPtr buf = Marshal.AllocHGlobal(65536);
            while (true)
            {
                KeyValuePair<int, string> d; lock (q) { while (q.Count == 0) { if (open == 0) { Monitor.PulseAll(q); Marshal.FreeHGlobal(buf); return; } Monitor.Wait(q); } d = q.Pop(); open++; }
                got.Clear(); IntPtr h = CreateFileW("\\\\?\\" + d.Value.TrimEnd('\\') + "\\", 1, 7, IntPtr.Zero, 3, 0x02000000, IntPtr.Zero);
                if (h != new IntPtr(-1))
                {
                    // 다른 곳을 가리키기만 하는 폴더(접합점, 링크)는 이름만 적고 따라가지 않는다. OneDrive는 따라간다.
                    while (GetFileInformationByHandleEx(h, 10, buf, 65536)) for (byte* x = (byte*)buf; ; x += *(int*)x) { uint attr = *(uint*)(x + 56); int len = *(int*)(x + 60) / 2; char* nm = (char*)(x + 104); uint tag = (attr & 0x400) != 0 ? *(uint*)(x + 64) : 0; if (!(nm[0] == '.' && (len == 1 || len == 2 && nm[1] == '.'))) got.Add(new Found { dir = (attr & 16) != 0, link = tag == 0xA0000003 || tag == 0xA000000C, size = *(long*)(x + 40), time = Clock(*(long*)(x + 24)), name = new string(nm, 0, len) }); if (*(int*)x == 0) break; }
                    CloseHandle(h);
                }
                var more = new List<KeyValuePair<int, string>>(); bool root = Array.IndexOf(roots, d.Key) >= 0;
                lock (gate) foreach (var x in got) { if (x.dir && root && Skip(x.name, 0)) continue; int i = Add(d.Key, x.name, x.dir ? 0 : x.size, x.time, x.dir); if (x.dir && !x.link) more.Add(new KeyValuePair<int, string>(i, d.Value.TrimEnd('\\') + "\\" + x.name)); }
                count = n; lock (q) { foreach (var x in more) q.Push(x); open--; Monitor.PulseAll(q); }
            }
        }) { IsBackground = true, Priority = ThreadPriority.BelowNormal }; t.Start(); ts.Add(t); }
        foreach (var t in ts) t.Join();
    }
    int Find(string path)
    {
        string root = Root(path); int i; if (root == null || !dirs.TryGetValue(Key(-1, root), out i)) return -1;
        foreach (string s in path.Substring(root.Length).Split(new[] { '\\' }, StringSplitOptions.RemoveEmptyEntries)) { int j; if (!dirs.TryGetValue(Key(i, s), out j) || (flag[j] & 2) != 0) return -1; i = j; } return i;
    }
    void Born(string path) { lock (gate) { int p = Find(Path.GetDirectoryName(path)); if (p < 0) return; string name = Path.GetFileName(path); if (Child(p, name) >= 0) return; try { var a = File.GetAttributes(path); bool dir = (a & FileAttributes.Directory) != 0; var i = new FileInfo(path); int me = Add(p, name, dir ? 0 : i.Length, (int)Math.Max(0, (i.LastWriteTimeUtc - new DateTime(1970, 1, 1)).TotalSeconds), dir); if (dir && (a & FileAttributes.ReparsePoint) == 0) try { foreach (string s in Directory.EnumerateFileSystemEntries(path).Take(5000)) Born(s); } catch { } } catch { } } }
    int Child(int p, string name) { for (int i = 0; i < n; i++) if (parent[i] == p && (flag[i] & 2) == 0 && len[i] == Math.Min(255, name.Length) && string.Compare(new string(pool, at[i], len[i]), 0, name, 0, len[i], StringComparison.OrdinalIgnoreCase) == 0) return i; return -1; }
    void Gone(string path) { lock (gate) { int p = Find(Path.GetDirectoryName(path)); if (p < 0) return; int i = Child(p, Path.GetFileName(path)); if (i >= 0) { flag[i] |= 2; if ((flag[i] & 1) != 0) dirs.Remove(Key(p, Path.GetFileName(path))); } } }
    bool Dead(int i) { for (; i >= 0; i = parent[i]) if ((flag[i] & 2) != 0) return true; return false; }
    static readonly List<FileSystemWatcher> eyes = new List<FileSystemWatcher>(); static readonly Queue<Action<Index>> news = new Queue<Action<Index>>();
    static void Watch()
    {
        Action<Action<Index>> put = a => { lock (news) { if (news.Count < 20000) news.Enqueue(a); Monitor.Pulse(news); } };
        foreach (var d in Drives()) try { var w = new FileSystemWatcher(d) { IncludeSubdirectories = true, InternalBufferSize = 65536, NotifyFilter = NotifyFilters.FileName | NotifyFilters.DirectoryName }; w.Created += (s, e) => { string p = e.FullPath; put(x => x.Born(p)); }; w.Deleted += (s, e) => { string p = e.FullPath; put(x => x.Gone(p)); }; w.Renamed += (s, e) => { string p = e.FullPath, o = e.OldFullPath; put(x => { x.Gone(o); x.Born(p); }); }; w.EnableRaisingEvents = true; eyes.Add(w); } catch { }
        new Thread(() => { while (true) { Action<Index> a; lock (news) { while (news.Count == 0 || now == null || busy) Monitor.Wait(news, 1000); a = news.Dequeue(); } try { a(now); } catch { } } }) { IsBackground = true, Priority = ThreadPriority.BelowNormal }.Start();
    }

    // ---- 다음에 켤 때 바로 찾을 수 있게 목록을 적어 둔다.
    void Save() { try { using (var w = new BinaryWriter(new BufferedStream(File.Create(store + ".tmp"), 1 << 20))) lock (gate) { w.Write(0x54415645); w.Write(n); w.Write(used); var b = new byte[n * 8]; Action<Array, int> put = (a, k) => { Buffer.BlockCopy(a, 0, b, 0, n * k); w.Write(b, 0, n * k); }; put(parent, 4); put(at, 4); put(time, 4); put(size, 8); w.Write(flag, 0, n); w.Write(len, 0, n); var c = new byte[used * 2]; Buffer.BlockCopy(pool, 0, c, 0, c.Length); w.Write(c); } File.Delete(store); File.Move(store + ".tmp", store); } catch { } }
    static Index Load() { try { using (var r = new BinaryReader(new BufferedStream(File.OpenRead(store), 1 << 20))) { if (r.ReadInt32() != 0x54415645) return null; var x = new Index(); int n = r.ReadInt32(), used = r.ReadInt32(), m = Math.Max(1024, n + n / 8); x.parent = new int[m]; x.at = new int[m]; x.time = new int[m]; x.size = new long[m]; x.flag = new byte[m]; x.len = new byte[m]; x.pool = new char[used + used / 8 + 1024]; Action<Array, int> get = (a, k) => Buffer.BlockCopy(r.ReadBytes(n * k), 0, a, 0, n * k); get(x.parent, 4); get(x.at, 4); get(x.time, 4); get(x.size, 8); get(x.flag, 1); get(x.len, 1); Buffer.BlockCopy(r.ReadBytes(used * 2), 0, x.pool, 0, used * 2); x.n = n; x.used = used; for (int i = 0; i < n; i++) if ((x.flag[i] & 3) == 1) x.dirs[Key(x.parent[i], x.Name(i))] = i; return x; } } catch { return null; } }

    // ---- 찾기. 물음은 care/find.js가 나누어 보낸다: 묶음(\x1e) 안의 조건(\x1f)은 하나만 맞아도 되고, 묶음은 모두 맞아야 한다.
    class Term { public bool not; public string k; public char[] s; public string t; public long a, b; public HashSet<string> set; public System.Text.RegularExpressions.Regex r; }
    static List<Term[]> Ask(string q) { return q.Split(new[] { '\x1e' }, StringSplitOptions.RemoveEmptyEntries).Select(g => g.Split('\x1f').Select(x => { var f = x.Split('\x1d'); var t = new Term { not = f[0] == "1", k = f[1], t = f[2] }; if (t.k == "name") t.s = f[2].ToCharArray(); if (t.k == "ext") t.set = new HashSet<string>(f[2].Split(';')); if (t.k == "size" || t.k == "time") { t.a = long.Parse(f[2]); t.b = long.Parse(f[3]); } if (t.k == "glob") t.r = new System.Text.RegularExpressions.Regex(f[2], System.Text.RegularExpressions.RegexOptions.IgnoreCase | System.Text.RegularExpressions.RegexOptions.CultureInvariant); return t; }).ToArray()).ToList(); }
    bool Has(int i, char[] s)
    {
        int a = at[i], z = a + len[i] - s.Length; char c = s[0]; bool jamo = false;
        for (int p = a; p < a + len[i]; p++) { char x = pool[p]; if (x >= 0x1100 && x < 0x1200) jamo = true; if (p <= z && low[x] == c) { int k = 1; while (k < s.Length && low[pool[p + k]] == s[k]) k++; if (k == s.Length) return true; } }
        return jamo && Name(i).Normalize().ToLowerInvariant().Contains(new string(s)); // 맥에서 온 파일은 한글이 풀려 있다
    }
    bool Fits(int i, Term t)
    {
        switch (t.k)
        {
            case "name": return Has(i, t.s);
            case "dir": return ((flag[i] & 1) != 0) == (t.t == "1");
            case "ext": { if ((flag[i] & 1) != 0) return false; int e = -1; for (int p = at[i] + len[i] - 1; p >= at[i]; p--) if (pool[p] == '.') { e = p; break; } return e >= 0 && t.set.Contains(new string(pool, e + 1, at[i] + len[i] - e - 1).ToLowerInvariant()); }
            case "size": return (flag[i] & 1) == 0 && size[i] >= t.a && size[i] <= t.b;
            case "time": return time[i] >= t.a && time[i] <= t.b;
            case "glob": return t.r.IsMatch(Name(i));
            case "path": return Full(i).ToLowerInvariant().Contains(t.t);
        }
        return false;
    }
    int Order(string how, int a, int b)
    {
        int r = how == "size" ? size[b].CompareTo(size[a]) : how == "time" ? time[b].CompareTo(time[a]) : 0; if (r != 0) return r;
        int m = Math.Min(len[a], len[b]); for (int k = 0; k < m; k++) { int d = low[pool[at[a] + k]] - low[pool[at[b] + k]]; if (d != 0) return d; } r = len[a] - len[b]; return r != 0 ? r : a - b;
    }
    static void Answer(string id, int limit, string how, string q)
    {
        var x = now ?? next; var clock = System.Diagnostics.Stopwatch.StartNew(); int total = 0; int[] best = new int[0];
        if (x != null && q.Length > 0)
        {
            var ask = Ask(q); int n = x.n, parts = Math.Max(1, Math.Min(8, Environment.ProcessorCount - 1)), step = n / parts + 1; var tops = new int[parts][]; var sums = new int[parts]; Comparison<int> cmp = (a, b) => x.Order(how, a, b);
            Parallel.For(0, parts, p =>
            {
                var top = new List<int>(limit * 4 + 1); int sum = 0;
                for (int i = p * step; i < Math.Min(n, (p + 1) * step); i++)
                {
                    if ((x.flag[i] & 2) != 0 || x.parent[i] < 0) continue; bool ok = true;
                    foreach (var g in ask) { bool any = false; foreach (var t in g) if (x.Fits(i, t) != t.not) { any = true; break; } if (!any) { ok = false; break; } }
                    if (!ok || x.Dead(i)) continue; sum++; top.Add(i); if (top.Count >= limit * 4) { top.Sort(cmp); top.RemoveRange(limit, top.Count - limit); }
                }
                top.Sort(cmp); tops[p] = top.Take(limit).ToArray(); sums[p] = sum;
            });
            var all = tops.SelectMany(t => t).ToList(); all.Sort(cmp); best = all.Take(limit).ToArray(); total = sums.Sum();
        }
        var o = new StringBuilder(); foreach (int i in best) { string f = x.Full(i); bool dir = (x.flag[i] & 1) != 0; long s = x.size[i]; int t = x.time[i]; try { if (!dir) { var v = new FileInfo(f); if (!v.Exists) { total--; continue; } s = v.Length; t = (int)(v.LastWriteTimeUtc - new DateTime(1970, 1, 1)).TotalSeconds; } } catch { } o.Append("F\t").Append(id).Append('\t').Append(dir ? 1 : 0).Append('\t').Append(s).Append('\t').Append(t).Append('\t').Append(f).Append('\n'); }
        lock (Console.Out) { Console.Out.Write(o.ToString()); Console.Out.Write("R\t" + id + "\t" + total + "\t" + clock.ElapsedMilliseconds + "\t" + (busy ? 1 : 0) + "\t" + count + "\n"); Console.Out.Flush(); }
    }
    public static void Run(string file, string[] roots)
    {
        store = file; only = roots; System.Diagnostics.Process.GetCurrentProcess().PriorityClass = System.Diagnostics.ProcessPriorityClass.BelowNormal; now = Load(); count = now == null ? 0 : now.n; busy = true; Watch();
        new Thread(() => { try { var x = new Index(); next = x; x.Scan(); now = x; next = null; count = x.n; } catch { } busy = false; lock (news) Monitor.PulseAll(news); if (now != null) now.Save(); lock (Console.Out) { Console.Out.Write("D\t" + count + "\n"); Console.Out.Flush(); } GC.Collect(); }) { IsBackground = true, Priority = ThreadPriority.BelowNormal }.Start();
        var input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false)); string l; while ((l = input.ReadLine()) != null) { var f = l.Split('\t'); if (f[0] == "Q") try { Answer(f[1], int.Parse(f[2]), f[3], f[4]); } catch (Exception e) { lock (Console.Out) { Console.Out.Write("E\t" + f[1] + "\t" + e.Message + "\n"); Console.Out.Flush(); } } }
        if (now != null && !busy) now.Save();
    }
}
