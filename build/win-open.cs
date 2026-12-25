// 서버가 꺼져 있으면 켜고, 화면을 연다. --quiet은 화면을 열지 않는다. --remove는 설치한 앱을 지운다.
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Taveuni")]
[assembly: AssemblyProduct("Taveuni")]

static class Open {
  static readonly string Here = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
  static string Env(string k, string or) { var v = Environment.GetEnvironmentVariable(k); return string.IsNullOrEmpty(v) ? or : v; }
  static readonly string Data = Env("TAVEUNI_DATA", Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Taveuni"));
  static readonly string Url = "http://127.0.0.1:" + Env("TAVEUNI_PORT", "4317") + "/";

  static bool Up() {
    try { var q = (HttpWebRequest)WebRequest.Create(Url); q.Timeout = 1500; q.Proxy = null; using (var r = new StreamReader(q.GetResponse().GetResponseStream())) return r.ReadToEnd().Contains("content=\"Taveuni\""); }
    catch { return false; }
  }

  [STAThread]
  static int Main(string[] args) {
    if (Array.IndexOf(args, "--remove") >= 0) return Remove();
    if (!Up()) {
      Directory.CreateDirectory(Data);
      var s = new ProcessStartInfo(Path.Combine(Here, "node.exe"), "server.js") { WorkingDirectory = Path.Combine(Here, "app"), UseShellExecute = false, CreateNoWindow = true };
      s.EnvironmentVariables["TAVEUNI_DATA"] = Data; s.EnvironmentVariables["TAVEUNI_OPEN"] = Assembly.GetExecutingAssembly().Location;
      try { Process.Start(s); } catch (Exception e) { return Fail(e.Message); }
      for (int n = 0; !Up(); n++) { if (n > 150) return Fail("서버가 답하지 않습니다."); Thread.Sleep(300); }
    }
    if (Env("TAVEUNI_QUIET", "") != "" || Array.IndexOf(args, "--quiet") >= 0) return 0;
    foreach (var f in new[] { @"%ProgramFiles%\Google\Chrome\Application\chrome.exe", @"%LocalAppData%\Google\Chrome\Application\chrome.exe", @"%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe", @"%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" }) {
      var exe = Environment.ExpandEnvironmentVariables(f);
      if (File.Exists(exe)) { Process.Start(exe, "--app=" + Url); return 0; }
    }
    Process.Start(Url);
    return 0;
  }
  static int Fail(string why) { MessageBox.Show("Taveuni를 켜지 못했습니다.\n" + why, "Taveuni"); return 1; }

  // 앱만 지운다. 대화와 설정은 남기고 어디에 있는지 알린다.
  static int Remove() {
    const string Key = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Taveuni";
    string at; using (var k = Registry.CurrentUser.OpenSubKey(Key)) at = k == null ? null : k.GetValue("InstallLocation") as string;
    if (at == null || !string.Equals(Path.GetFullPath(at).TrimEnd('\\'), Here, StringComparison.OrdinalIgnoreCase)) { MessageBox.Show("설치한 앱이 아닙니다. 폴더째 지우면 됩니다.", "Taveuni"); return 1; }
    if (MessageBox.Show("Taveuni를 지울까요?\n대화와 설정은 남습니다.\n" + Data, "Taveuni", MessageBoxButtons.OKCancel) != DialogResult.OK) return 0;
    foreach (var p in Process.GetProcessesByName("node")) try { if (string.Equals(p.MainModule.FileName, Path.Combine(Here, "node.exe"), StringComparison.OrdinalIgnoreCase)) { p.Kill(); p.WaitForExit(3000); } } catch { }
    foreach (var d in new[] { Environment.SpecialFolder.Programs, Environment.SpecialFolder.DesktopDirectory }) File.Delete(Path.Combine(Environment.GetFolderPath(d), "Taveuni.lnk"));
    Registry.CurrentUser.DeleteSubKeyTree(Key, false); using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", true)) if (k != null) k.DeleteValue("Taveuni", false);
    Process.Start(new ProcessStartInfo("cmd.exe", "/c ping -n 3 127.0.0.1 >nul & rmdir /s /q \"" + Here + "\"") { UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = Path.GetTempPath() });
    return 0;
  }
}
