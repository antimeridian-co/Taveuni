// 설치 파일. 관리자 권한 없이 내 계정에만 설치한다.
//   --yes  묻지 않고 설치한다    --to=<폴더>  그 폴더에 풀기만 한다
using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Taveuni Setup")]
[assembly: AssemblyProduct("Taveuni")]
[assembly: AssemblyCompany("Antimeridian")]

static class Setup {
  const string Name = "Taveuni";
  static string T(string ko, string en) { return System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "ko" ? ko : en; }

  [STAThread]
  static int Main(string[] args) {
    string only = null; bool yes = args.Contains("--yes");
    foreach (var a in args) if (a.StartsWith("--to=")) only = a.Substring(5);
    var to = only ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", Name);
    if (only == null && !yes && MessageBox.Show(T("Taveuni를 설치할까요?\n", "Install Taveuni?\n") + to, Name, MessageBoxButtons.OKCancel) != DialogResult.OK) return 0;
    try {
      var root = Path.GetFullPath(to).TrimEnd('\\') + "\\";
      foreach (var n in new[] { Name, "node", "care", "meter" }) foreach (var p in Process.GetProcessesByName(n)) try { if (p.MainModule.FileName.StartsWith(root, StringComparison.OrdinalIgnoreCase)) { p.Kill(); p.WaitForExit(5000); } } catch { }
      Unpack(to);
      if (only != null) return 0;
      var exe = Path.Combine(to, Name + ".exe");
      dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
      foreach (var d in new[] { Environment.SpecialFolder.Programs, Environment.SpecialFolder.DesktopDirectory }) { var l = shell.CreateShortcut(Path.Combine(Environment.GetFolderPath(d), Name + ".lnk")); l.TargetPath = exe; l.WorkingDirectory = to; l.Save(); }
      using (var k = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\" + Name)) {
        k.SetValue("DisplayName", Name); k.SetValue("Publisher", "Antimeridian"); k.SetValue("DisplayIcon", exe); k.SetValue("InstallLocation", to); k.SetValue("UninstallString", "\"" + exe + "\" --remove");
        k.SetValue("NoModify", 1, RegistryValueKind.DWord); k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
      }
      Process.Start(exe);
      return 0;
    } catch (Exception e) { if (only == null && !yes) MessageBox.Show(T("설치하지 못했습니다.\n", "Could not install.\n") + e.Message, Name); else Console.Error.WriteLine(e); return 1; }
  }

  // 전에 설치한 앱의 파일만 바꾼다. 대화와 설정은 다른 폴더에 있다.
  static void Unpack(string to) {
    var root = Path.GetFullPath(to) + Path.DirectorySeparatorChar;
    if (File.Exists(Path.Combine(to, Name + ".exe")) && Directory.Exists(Path.Combine(to, "app"))) Directory.Delete(Path.Combine(to, "app"), true);
    using (var zip = new ZipArchive(Assembly.GetExecutingAssembly().GetManifestResourceStream("app.zip")))
      foreach (var e in zip.Entries) {
        var name = e.FullName.Replace('\\', '/'); var cut = name.IndexOf('/');
        if (cut < 0 || cut == name.Length - 1 || name.EndsWith("/")) continue;
        var f = Path.GetFullPath(Path.Combine(root, name.Substring(cut + 1)));
        if (!f.StartsWith(root, StringComparison.OrdinalIgnoreCase)) continue;
        Directory.CreateDirectory(Path.GetDirectoryName(f));
        e.ExtractToFile(f, true);
      }
  }
}
