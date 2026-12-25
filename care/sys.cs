// 서비스, 예약 작업, 비정상 종료 기록, 드라이브 상태. 읽기는 권한 없이 하고, 바꿀 때만 윈도우가 관리자 확인 창을 띄운다.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Diagnostics.Eventing.Reader;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.ServiceProcess;
using System.Text.RegularExpressions;
using Microsoft.Win32;

static class Sys
{
    public delegate void Out(params object[] a);
    static string Exe(string cmd) { cmd = Environment.ExpandEnvironmentVariables(cmd ?? "").Trim(); if (cmd.StartsWith("\\??\\")) cmd = cmd.Substring(4); var m = Regex.Match(cmd, "^\"([^\"]+)\"|^(.+?\\.(exe|dll|sys))(\\s|$)", RegexOptions.IgnoreCase); return m.Success ? (m.Groups[1].Success ? m.Groups[1].Value : m.Groups[2].Value) : cmd; }
    static readonly Dictionary<string, string> made = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase); // 서비스 수백 개가 같은 파일 하나를 쓴다
    static string Maker(string exe) { string m; if (made.TryGetValue(exe, out m)) return m; try { m = FileVersionInfo.GetVersionInfo(exe).CompanyName ?? ""; } catch { m = ""; } return made[exe] = m; }
    static bool Ours(string exe) { string w = Environment.GetFolderPath(Environment.SpecialFolder.Windows); return exe.Length == 0 || exe.StartsWith(w + "\\", StringComparison.OrdinalIgnoreCase) && !exe.StartsWith(w + "\\Temp", StringComparison.OrdinalIgnoreCase) && Maker(exe).IndexOf("Microsoft", StringComparison.OrdinalIgnoreCase) >= 0 || exe.IndexOf("\\Windows Defender", StringComparison.OrdinalIgnoreCase) >= 0; }
    static bool Admin() { return new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator); }
    // 관리자 확인 창에서 허용했을 때만 같은 일을 다시 한다. 취소하면 바뀌지 않는다.
    static void Raise(Out say, params string[] a) { try { using (var p = Process.Start(new ProcessStartInfo(Process.GetCurrentProcess().MainModule.FileName, string.Join(" ", a.Select(x => "\"" + x.Replace("\"", "") + "\""))) { UseShellExecute = true, Verb = "runas", WindowStyle = ProcessWindowStyle.Hidden })) { p.WaitForExit(60000); say(p.HasExited && p.ExitCode == 0 ? "ok" : "no", ""); } } catch (System.ComponentModel.Win32Exception) { say("no", "stop"); } }

    // 윈도우에 들어 있는 서비스는 보여 주지 않는다. 끄면 컴퓨터가 제대로 켜지지 않을 수 있다.
    static RegistryKey Key(string name, bool write) { return name.IndexOfAny(new[] { '\\', '/', '"' }) >= 0 ? null : Registry.LocalMachine.OpenSubKey("SYSTEM\\CurrentControlSet\\Services\\" + name, write); }
    public static void Services(Out say)
    {
        foreach (var s in ServiceController.GetServices()) using (s) try { using (var k = Key(s.ServiceName, false)) { if (k == null) continue; string exe = Exe(k.GetValue("ImagePath") as string); if (Ours(exe)) continue; int start = Convert.ToInt32(k.GetValue("Start", 3)), late = Convert.ToInt32(k.GetValue("DelayedAutostart", 0)); say("S", s.ServiceName, s.DisplayName, s.Status == ServiceControllerStatus.Running ? 1 : 0, start, late, exe, Maker(exe), s.Status == ServiceControllerStatus.Running && s.CanStop ? 1 : 0); } } catch { }
    }
    // how: auto(켤 때 함께), hand(필요할 때), off(쓰지 않음), run, stop
    public static void Service(string name, string how, Out say)
    {
        using (var k = Key(name, false)) if (k == null || Ours(Exe(k.GetValue("ImagePath") as string))) { say("no", ""); Environment.ExitCode = 1; return; }
        if (!Admin()) { Raise(say, "service", name, how); return; }
        try
        {
            using (var s = new ServiceController(name))
            {
                var start = new Dictionary<string, string> { { "auto", "auto" }, { "hand", "demand" }, { "off", "disabled" } };
                if (start.ContainsKey(how)) using (var p = Process.Start(new ProcessStartInfo("sc.exe", "config \"" + name + "\" start= " + start[how]) { UseShellExecute = false, CreateNoWindow = true })) { p.WaitForExit(20000); if (p.ExitCode != 0) throw new Exception(p.ExitCode.ToString()); }
                if (how == "run") { s.Start(); s.WaitForStatus(ServiceControllerStatus.Running, TimeSpan.FromSeconds(20)); }
                if ((how == "stop" || how == "off") && s.Status == ServiceControllerStatus.Running && s.CanStop) { s.Stop(); s.WaitForStatus(ServiceControllerStatus.Stopped, TimeSpan.FromSeconds(20)); }
            }
            say("ok", "");
        }
        catch (Exception e) { say("no", (e.InnerException ?? e).Message); Environment.ExitCode = 1; }
    }

    static dynamic Plan() { dynamic s = Activator.CreateInstance(Type.GetTypeFromProgID("Schedule.Service")); s.Connect(); return s; }
    static long Time(DateTime t) { return t.Year < 2000 ? 0 : (long)(t.ToUniversalTime() - new DateTime(1970, 1, 1)).TotalMilliseconds; }
    public static void Tasks(Out say)
    {
        dynamic s = Plan(); var todo = new Stack<dynamic>(); todo.Push(s.GetFolder("\\"));
        while (todo.Count > 0)
        {
            dynamic f = todo.Pop(); try { foreach (dynamic d in f.GetFolders(0)) if (!((string)d.Path).StartsWith("\\Microsoft", StringComparison.OrdinalIgnoreCase)) todo.Push(d); } catch { }
            try { foreach (dynamic t in f.GetTasks(0)) try { string exe = ""; foreach (dynamic x in t.Definition.Actions) if ((int)x.Type == 0) { exe = Exe((string)x.Path); break; } if (exe.Length > 0 && !Path.IsPathRooted(exe)) exe = Find(exe); long next = 0, last = 0; try { next = Time((DateTime)t.NextRunTime); } catch { } try { last = Time((DateTime)t.LastRunTime); } catch { } say("T", (string)t.Path, (string)t.Name, (bool)t.Enabled ? 1 : 0, next, last, exe, Maker(exe)); } catch { } } catch { }
        }
    }
    static string Find(string exe) { foreach (string d in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';')) try { string p = Path.Combine(d.Trim(), exe); if (File.Exists(p)) return p; } catch { } return exe; }
    public static void Task(string path, bool on, Out say)
    {
        if (path.StartsWith("\\Microsoft", StringComparison.OrdinalIgnoreCase)) { say("no", ""); Environment.ExitCode = 1; return; }
        try { dynamic t = Plan().GetFolder("\\").GetTask(path); t.Enabled = on; say((bool)t.Enabled == on ? "ok" : "no", ""); }
        catch (UnauthorizedAccessException) { if (Admin()) { say("no", ""); Environment.ExitCode = 1; } else Raise(say, "task", path, on ? "on" : "off"); }
        catch (Exception e) { say("no", e.Message); Environment.ExitCode = 1; }
    }

    // 블루스크린(1001)과 갑자기 꺼진 기록(41)
    public static void Stops(Out say)
    {
        var q = new EventLogQuery("System", PathType.LogName, "*[System[(EventID=1001 and Provider[@Name='Microsoft-Windows-WER-SystemErrorReporting']) or (EventID=41 and Provider[@Name='Microsoft-Windows-Kernel-Power'])]]") { ReverseDirection = true };
        using (var r = new EventLogReader(q)) { EventRecord e; int n = 0; while (n++ < 60 && (e = r.ReadEvent()) != null) using (e) { var p = e.Properties.Select(x => Convert.ToString(x.Value)).ToArray(); long at = Time(e.TimeCreated ?? DateTime.MinValue); if (e.Id == 41) { ulong c = 0; try { c = Convert.ToUInt64(e.Properties[0].Value); } catch { } say("Z", at, "off", c == 0 ? "" : "0x" + c.ToString("x"), ""); } else say("Z", at, "blue", p.Length > 0 ? p[0].Split(' ')[0] : "", p.Length > 1 ? p[1] : ""); } }
    }

    // 드라이브의 온도, 켜져 있던 시간, 수명. NVMe가 알려 주는 값만 읽는다.
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateFileW(string p, uint access, uint share, IntPtr sec, uint how, uint flags, IntPtr t);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool DeviceIoControl(IntPtr h, uint code, byte[] i, int ni, byte[] o, int no, out int got, IntPtr ov);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    public static void Drives(Out say)
    {
        for (int n = 0; n < 16; n++)
        {
            IntPtr h = CreateFileW("\\\\.\\PhysicalDrive" + n, 0, 3, IntPtr.Zero, 3, 0, IntPtr.Zero); if (h == new IntPtr(-1)) continue; int got; string name = "";
            try
            {
                var d = new byte[1024]; if (DeviceIoControl(h, 0x2D1400, new byte[12], 12, d, d.Length, out got, IntPtr.Zero)) { int a = BitConverter.ToInt32(d, 16); if (a > 0) name = System.Text.Encoding.ASCII.GetString(d, a, Math.Max(0, Array.IndexOf(d, (byte)0, a) - a)).Trim(); }
                var b = new byte[8 + 40 + 512]; Action<int, int> put = (at, v) => BitConverter.GetBytes(v).CopyTo(b, at); put(0, 50); put(8, 3); put(12, 2); put(16, 2); put(24, 40); put(28, 512);
                if (DeviceIoControl(h, 0x2D1400, b, b.Length, b, b.Length, out got, IntPtr.Zero) && got >= 48 + 200) { int s = 48; int c = BitConverter.ToUInt16(b, s + 1) - 273; say("H", n, name, c > 0 && c < 130 ? c : 0, BitConverter.ToInt64(b, s + 128), b[s + 5], b[s + 3], BitConverter.ToInt64(b, s + 48) * 512000, b[s]); continue; }
                var t = new byte[64]; if (DeviceIoControl(h, 0x2D1400, new byte[] { 52, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0 }, 12, t, t.Length, out got, IntPtr.Zero) && got > 30) { int c = BitConverter.ToInt16(t, 26); say("H", n, name, c > 0 && c < 130 ? c : 0, 0, -1, -1, 0, 0); } else say("H", n, name, 0, 0, -1, -1, 0, 0);
            }
            finally { CloseHandle(h); }
        }
    }

    [DllImport("powrprof.dll")] static extern bool SetSuspendState(bool hibernate, bool force, bool noWake);
    public static void Sleep() { SetSuspendState(false, false, false); }
    public static void Pick(Out say) { var t = new System.Threading.Thread(() => { using (var top = new System.Windows.Forms.Form { TopMost = true, ShowInTaskbar = false }) using (var d = new System.Windows.Forms.OpenFileDialog { Multiselect = true, CheckFileExists = true }) if (d.ShowDialog(top) == System.Windows.Forms.DialogResult.OK) foreach (string f in d.FileNames) say("F", f); }); t.SetApartmentState(System.Threading.ApartmentState.STA); t.Start(); t.Join(); }
}
