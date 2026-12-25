// Taveuni.exe. 서버를 켜고, 제목 막대 없는 앱 창과 알림 영역 아이콘, 바탕화면 위젯, 굴러다니는 구슬을 맡는다.
// 무엇을 보일지는 서버(shell/index.js)에 묻는다.
//   --quiet  창을 열지 않고 켠다    --remove  설치한 앱을 지운다    --swap <새 폴더> <앱 폴더> <서버 번호>  새 버전으로 바꾼다
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Taveuni")]
[assembly: AssemblyProduct("Taveuni")]
[assembly: AssemblyCompany("Antimeridian")]

static class Win {
  [StructLayout(LayoutKind.Sequential)] public struct Pos { public IntPtr hwnd, after; public int x, y, cx, cy, flags; }
  [StructLayout(LayoutKind.Sequential)] public struct P2 { public int X, Y; public P2(int x, int y) { X = x; Y = y; } }
  [StructLayout(LayoutKind.Sequential)] public struct S2 { public int W, H; }
  [StructLayout(LayoutKind.Sequential, Pack = 1)] public struct Blend { public byte op, flags, alpha, format; }
  [StructLayout(LayoutKind.Sequential)] public struct MinMax { public P2 a, size, pos, min, max; }
  [StructLayout(LayoutKind.Sequential)] public struct Last { public int size; public uint at; }
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ReleaseCapture();
  [DllImport("user32.dll")] public static extern IntPtr SendMessageW(IntPtr h, int m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(int id);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int how);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] public static extern int GetSystemMetricsForDpi(int i, uint dpi);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, int flags);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowW(string c, string n);
  [DllImport("user32.dll")] public static extern IntPtr SetWindowLongPtrW(IntPtr h, int i, IntPtr v);
  [DllImport("user32.dll")] public static extern IntPtr GetWindowLongPtrW(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern bool SetLayeredWindowAttributes(IntPtr h, int key, byte alpha, int flags);
  [DllImport("user32.dll")] public static extern bool UpdateLayeredWindow(IntPtr h, IntPtr dst, ref P2 at, ref S2 size, IntPtr src, ref P2 from, int key, ref Blend b, int flags);
  [DllImport("user32.dll")] public static extern IntPtr GetDC(IntPtr h);
  [DllImport("user32.dll")] public static extern int ReleaseDC(IntPtr h, IntPtr dc);
  [DllImport("gdi32.dll")] public static extern IntPtr CreateCompatibleDC(IntPtr dc);
  [DllImport("gdi32.dll")] public static extern bool DeleteDC(IntPtr dc);
  [DllImport("gdi32.dll")] public static extern IntPtr SelectObject(IntPtr dc, IntPtr o);
  [DllImport("gdi32.dll")] public static extern bool DeleteObject(IntPtr o);
  [DllImport("user32.dll")] public static extern bool RegisterHotKey(IntPtr h, int id, int mods, int key);
  [DllImport("user32.dll")] public static extern bool UnregisterHotKey(IntPtr h, int id);
  [DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref Last i);
  [DllImport("shell32.dll")] public static extern int SHQueryUserNotificationState(out int s);
  [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr h, int what, ref int v, int size);
  public static void Round(IntPtr h) { int v = 2; try { DwmSetWindowAttribute(h, 33, ref v, 4); } catch { } }
  public static float Scale(Control c) { return GetDpiForWindow(c.Handle) / 96f; }
  // 다른 창들의 맨 뒤, 바탕화면 바로 위에 둔다. ‘바탕화면 보기’를 눌러도 남는다.
  public static void Floor(IntPtr h, bool floor) { SetWindowLongPtrW(h, -8, floor ? FindWindowW("Progman", null) : IntPtr.Zero); SetWindowPos(h, new IntPtr(floor ? 1 : -1), 0, 0, 0, 0, 0x13); }
  public static void Sink(ref Message m) { var p = (Pos)Marshal.PtrToStructure(m.LParam, typeof(Pos)); if ((p.flags & 4) == 0) { p.after = new IntPtr(1); Marshal.StructureToPtr(p, m.LParam, false); } }
  // 화면 밖으로 나간 창을 안으로 데려온다
  public static Point Inside(Rectangle r) { var a = Screen.FromRectangle(r).WorkingArea; return new Point(Math.Max(a.Left, Math.Min(r.X, a.Right - r.Width)), Math.Max(a.Top, Math.Min(r.Y, a.Bottom - r.Height))); }
}

static class App {
  public static readonly string Exe = Assembly.GetExecutingAssembly().Location, Here = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
  public static readonly bool Packed = File.Exists(Path.Combine(Here, @"app\server.js"));
  public static readonly string Root = Packed ? Path.Combine(Here, "app") : Path.GetDirectoryName(Here);
  static string Env(string k, string or) { var v = Environment.GetEnvironmentVariable(k); return string.IsNullOrEmpty(v) ? or : v; }
  public static readonly string Data = Env("TAVEUNI_DATA", Packed ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Taveuni") : Path.Combine(Root, "data")), Port = Env("TAVEUNI_PORT", "4317"), Url = "http://127.0.0.1:" + Port + "/";
  public static bool Test; // 시험할 때는 다른 창의 초점을 뺏지 않는다
  public static bool Quiet { get { return Env("TAVEUNI_QUIET", "") != ""; } }
  static readonly bool Ko = System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "ko";
  public static string T(string ko, string en) { return Ko ? ko : en; }

  static readonly string file = Path.Combine(Data, "window.json"); static Dictionary<string, object> kept;
  public static int[] Kept(string k) { if (kept == null) try { kept = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(File.ReadAllText(file)); } catch { kept = new Dictionary<string, object>(); } object v; if (!kept.TryGetValue(k, out v)) return null; try { return ((System.Collections.IEnumerable)v).Cast<object>().Select(Convert.ToInt32).ToArray(); } catch { return null; } }
  public static void Keep(string k, params int[] v) { Kept(k); kept[k] = v; try { File.WriteAllText(file, new JavaScriptSerializer().Serialize(kept)); } catch { } }

  public static HttpWebRequest Ask(string path, int ms) { var q = (HttpWebRequest)WebRequest.Create(Url + path); q.Timeout = q.ReadWriteTimeout = ms; q.Proxy = null; q.Headers["X-Taveuni"] = "shell"; return q; }
  public static string Read(string path, int ms) { using (var a = Ask(path, ms).GetResponse()) using (var r = new StreamReader(a.GetResponseStream())) return r.ReadToEnd(); }
  public static bool Up() { try { return Read("", 1500).Contains("content=\"Taveuni\""); } catch { return false; } }
  // 서버가 꺼져 있으면 켜고 답할 때까지 기다린다. 못 켜면 까닭을 돌려준다.
  public static string Start() {
    if (Up()) return null;
    try {
      Directory.CreateDirectory(Data); var node = Path.Combine(Here, "node.exe");
      var s = new ProcessStartInfo(File.Exists(node) ? node : "node", "server.js") { WorkingDirectory = Root, UseShellExecute = false, CreateNoWindow = true };
      s.EnvironmentVariables["TAVEUNI_DATA"] = Data; s.EnvironmentVariables["TAVEUNI_OPEN"] = Exe; s.EnvironmentVariables["TAVEUNI_LANG"] = Env("TAVEUNI_LANG", System.Globalization.CultureInfo.CurrentUICulture.Name); if (!Quiet) s.EnvironmentVariables["TAVEUNI_SHELL"] = "1";
      using (var p = Process.Start(s)) for (int n = 0; !Up(); n++) { if (p.HasExited && p.ExitCode != 0) return T("서버가 켜지다 멈췄습니다.", "The server stopped while starting."); if (n > 200) return T("서버가 답하지 않습니다.", "The server is not responding."); Thread.Sleep(250); }
      return null;
    } catch (Exception e) { return e.Message; }
  }
  public static int Fail(string why) { MessageBox.Show(T("Taveuni를 켜지 못했습니다.\n", "Taveuni could not start.\n") + why, "Taveuni"); return 1; }
  // WebView2가 없는 컴퓨터에서는 주소 줄 없는 브라우저 창으로 연다
  public static void Browser(string url) {
    foreach (var f in new[] { @"%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe", @"%ProgramFiles%\Microsoft\Edge\Application\msedge.exe", @"%ProgramFiles%\Google\Chrome\Application\chrome.exe", @"%LocalAppData%\Google\Chrome\Application\chrome.exe" }) { var exe = Environment.ExpandEnvironmentVariables(f); if (File.Exists(exe)) { Process.Start(exe, "--app=" + url); return; } }
    Process.Start(url);
  }

  [STAThread]
  static int Main(string[] args) {
    if (args.Contains("--remove")) return Care.Remove();
    if (args.Length > 3 && args[0] == "--swap") return Care.Swap(args[1], args[2], args[3]);
    Test = args.Contains("--test"); if (Quiet && !Test) { var why = Start(); return why == null ? 0 : 1; }
    try { Win.SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { }
    bool mine; using (var one = new Mutex(true, @"Local\Taveuni." + Port, out mine)) using (var call = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\Taveuni.open." + Port)) {
      if (!mine) { if (!args.Contains("--quiet")) { Win.AllowSetForegroundWindow(-1); call.Set(); } return 0; }
      Application.EnableVisualStyles(); Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException); Application.ThreadException += (s, e) => { try { File.AppendAllText(Path.Combine(Data, "shell.log"), DateTime.Now + " " + e.Exception + "\n"); } catch { } };
      Web.Data = Path.Combine(Data, "web"); Directory.CreateDirectory(Data);
      Application.Run(new Hub(call, !args.Contains("--quiet"))); GC.KeepAlive(one);
    }
    return 0;
  }
}

static class Care {
  static void Stop(string root, int not) {
    foreach (var n in new[] { "Taveuni", "node", "care", "meter" }) foreach (var p in Process.GetProcessesByName(n)) try { if (p.Id != not && p.MainModule.FileName.StartsWith(root.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase)) { p.Kill(); p.WaitForExit(5000); } } catch { }
  }
  // 앱만 지운다. 대화와 설정은 남기고 어디에 있는지 알린다.
  public static int Remove() {
    const string Key = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Taveuni";
    string at; using (var k = Registry.CurrentUser.OpenSubKey(Key)) at = k == null ? null : k.GetValue("InstallLocation") as string;
    if (at == null || !string.Equals(Path.GetFullPath(at).TrimEnd('\\'), App.Here, StringComparison.OrdinalIgnoreCase)) { MessageBox.Show(App.T("설치한 앱이 아닙니다. 폴더째 지우면 됩니다.", "This copy was not installed. Delete its folder to remove it."), "Taveuni"); return 1; }
    if (MessageBox.Show(App.T("Taveuni를 지울까요?\n대화와 설정은 남습니다.\n", "Remove Taveuni?\nYour chats and settings stay in:\n") + App.Data, "Taveuni", MessageBoxButtons.OKCancel) != DialogResult.OK) return 0;
    Stop(App.Here, Process.GetCurrentProcess().Id);
    foreach (var d in new[] { Environment.SpecialFolder.Programs, Environment.SpecialFolder.DesktopDirectory }) File.Delete(Path.Combine(Environment.GetFolderPath(d), "Taveuni.lnk"));
    Registry.CurrentUser.DeleteSubKeyTree(Key, false); using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", true)) if (k != null) k.DeleteValue("Taveuni", false);
    Process.Start(new ProcessStartInfo("cmd.exe", "/c ping -n 3 127.0.0.1 >nul & rmdir /s /q \"" + App.Here + "\"") { UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = Path.GetTempPath() });
    return 0;
  }
  static void Copy(string a, string b) { if (File.Exists(a)) { File.Copy(a, b, true); return; } Directory.CreateDirectory(b); foreach (var f in Directory.GetFileSystemEntries(a)) Copy(f, Path.Combine(b, Path.GetFileName(f))); }
  static void Move(string a, string b) { if (Directory.Exists(a)) Directory.Move(a, b); else File.Move(a, b); }
  static void Drop(string p) { if (Directory.Exists(p)) Directory.Delete(p, true); else File.Delete(p); }
  // 전의 파일을 옆으로 치워 두고 새 파일을 넣는다. 넣다가 실패하면 되돌리고, 어느 쪽이든 앱을 다시 켠다.
  public static int Swap(string from, string to, string id) {
    try { using (var p = Process.GetProcessById(int.Parse(id))) p.WaitForExit(30000); } catch { }
    Stop(to, Process.GetCurrentProcess().Id);
    string old = Path.Combine(to, ".old"); var moved = new List<string>(); int code = 0;
    try {
      if (!File.Exists(Path.Combine(from, @"app\server.js"))) throw new IOException("empty"); if (Directory.Exists(old)) Directory.Delete(old, true); Directory.CreateDirectory(old);
      foreach (var f in Directory.GetFileSystemEntries(from)) { var n = Path.GetFileName(f); var at = Path.Combine(to, n); if (File.Exists(at) || Directory.Exists(at)) for (int i = 0; ; i++) try { Move(at, Path.Combine(old, n)); break; } catch (Exception) { if (i > 20) throw; Thread.Sleep(300); } moved.Add(n); Copy(f, at); }
    } catch (Exception e) {
      code = 1; try { File.WriteAllText(Path.Combine(Path.GetDirectoryName(App.Exe), "swap.log"), e.ToString()); } catch { }
      foreach (var n in moved) try { Drop(Path.Combine(to, n)); } catch { }
      if (Directory.Exists(old)) foreach (var f in Directory.GetFileSystemEntries(old)) try { Move(f, Path.Combine(to, Path.GetFileName(f))); } catch { }
    }
    try { Directory.Delete(old, true); } catch { }
    Process.Start(new ProcessStartInfo(Path.Combine(to, "Taveuni.exe")) { WorkingDirectory = to, UseShellExecute = false }); return code;
  }
}

// 창들을 맡고 서버와 말을 주고받는다
class Hub : ApplicationContext {
  readonly Control ui = new Control(); readonly NotifyIcon icon; readonly System.Windows.Forms.Timer beat = new System.Windows.Forms.Timer { Interval = 2000 };
  readonly Queue<string[]> says = new Queue<string[]>(); string told = ""; Face face; Pane pane; Drop drop; Ball ball; Keys hot; bool over; string hotNow = "";
  public Dictionary<string, object> View = new Dictionary<string, object>();
  readonly ToolStripMenuItem mWidget, mRoll, mOpen, mQuit;
  public readonly Icon Mark = Icon.ExtractAssociatedIcon(App.Exe);

  public string Get(string k, string or) { object v; return View.TryGetValue(k, out v) && v != null ? Convert.ToString(v) : or; }
  bool On(string k) { return Get(k, "False") == "True"; }
  string Word(string k, string or) { object v; var w = View.TryGetValue("words", out v) ? v as Dictionary<string, object> : null; return w != null && w.TryGetValue(k, out v) ? Convert.ToString(v) : or; }

  public Hub(EventWaitHandle call, bool open) {
    GC.KeepAlive(ui.Handle); hot = new Keys(() => ShowFace("find"));
    icon = new NotifyIcon { Text = "Taveuni", Icon = new Icon(Mark, SystemInformation.SmallIconSize), Visible = true };
    var menu = new ContextMenuStrip(); mOpen = new ToolStripMenuItem("", null, (s, e) => ShowFace("")); mWidget = new ToolStripMenuItem("", null, (s, e) => Set("widget", !On("widget"))); mRoll = new ToolStripMenuItem("", null, (s, e) => Set("roll", !On("roll"))); mQuit = new ToolStripMenuItem("", null, (s, e) => Send("do=quit"));
    menu.Items.AddRange(new ToolStripItem[] { mOpen, new ToolStripSeparator(), mWidget, mRoll, new ToolStripSeparator(), mQuit }); icon.ContextMenuStrip = menu; Words();
    icon.MouseClick += (s, e) => { if (e.Button == MouseButtons.Left) ShowFace(""); }; icon.BalloonTipClicked += (s, e) => ShowFace(Where(told));
    beat.Tick += (s, e) => Beat(); beat.Start(); SystemEvents.DisplaySettingsChanged += (s, e) => ui.BeginInvoke((Action)Placed);
    new Thread(() => { while (call.WaitOne()) if (!over) ui.BeginInvoke((Action)(() => ShowFace(""))); }) { IsBackground = true }.Start();
    if (open) ShowFace("");
    new Thread(Listen) { IsBackground = true }.Start();
  }
  void Words() { mOpen.Text = Word("open", App.T("열기", "Open")); mWidget.Text = Word("widget", App.T("바탕화면 위젯", "Desktop widget")); mRoll.Text = Word("roll", App.T("바탕화면 구슬", "Desktop marble")); mQuit.Text = Word("quit", App.T("끄기", "Quit")); }
  static string Where(string id) { return id.StartsWith("room ") ? "room-" + id.Substring(5) : id == "cal" ? "cal" : id == "desk" ? "todo" : id == "update" ? "set" : id == "power" ? "keep" : id.Length > 0 ? "keep" : ""; }

  // 서버에 묻고 기다린다. 서버가 스스로 꺼지면 함께 끝내고, 까닭 없이 사라지면 한 번 다시 켠다.
  void Listen() {
    var js = new JavaScriptSerializer { MaxJsonLength = 1 << 24 }; string b = ""; int n = 0, lost = 0; var why = App.Start();
    if (why != null) { ui.BeginInvoke((Action)(() => { App.Fail(why); Leave(); })); return; }
    ui.BeginInvoke((Action)(() => { if (face != null) face.Go(); }));
    while (!over) {
      try {
        var m = js.Deserialize<Dictionary<string, object>>(App.Read("shell?b=" + b + "&n=" + n, 40000)); lost = 0; b = (string)m["b"]; n = Convert.ToInt32(m["n"]);
        var jobs = ((System.Collections.ArrayList)m["jobs"]).Cast<Dictionary<string, object>>().ToList(); var v = (Dictionary<string, object>)m["view"];
        foreach (var j in jobs) if ((string)j["do"] == "again") { while (App.Up()) Thread.Sleep(300); App.Start(); ui.BeginInvoke((Action)Again); } else if ((string)j["do"] == "quit") { ui.BeginInvoke((Action)Leave); return; }
        ui.BeginInvoke((Action)(() => { View = v; Apply(); foreach (var j in jobs) Do(j); }));
      } catch (Exception) { if (over) return; Thread.Sleep(1000); if (++lost == 6) { if (App.Start() != null) { ui.BeginInvoke((Action)Leave); return; } ui.BeginInvoke((Action)Again); } }
    }
  }
  void Again() { if (face != null) face.Go(); if (pane != null) pane.Again(); if (drop != null) { drop.Close(); drop = null; } }
  void Send(string q) { ThreadPool.QueueUserWorkItem(_ => { try { App.Read("shell?" + q, 5000); } catch { } }); }
  void Set(string k, bool v) { Send("set=" + k + "&v=" + (v ? "1" : "")); }
  void Do(Dictionary<string, object> j) {
    Func<string, string> s = k => { object v; return j.TryGetValue(k, out v) ? Convert.ToString(v) : ""; };
    if (s("do") == "say") says.Enqueue(new[] { s("id"), s("title"), s("text") }); if (s("do") == "open") ShowFace(s("at"));
  }
  void Beat() {
    if (On("widget") && (pane == null || pane.IsDisposed || !pane.IsHandleCreated)) Apply();
    if (says.Count == 0) return; int state; var i = new Win.Last { size = 8 }; Win.GetLastInputInfo(ref i); // 자리에 없거나 전체 화면을 쓰는 동안에는 기다렸다가 알린다
    if (Win.SHQueryUserNotificationState(out state) != 0 || state != 5 || unchecked((uint)Environment.TickCount - i.at) > 120000) return;
    var x = says.Dequeue(); told = x[0]; icon.ShowBalloonTip(10000, x[1], x[2].Length > 0 ? x[2] : " ", ToolTipIcon.None);
  }
  void Apply() {
    Words(); mWidget.Checked = On("widget"); mRoll.Checked = On("roll"); var floor = Get("roof", "desk") != "top";
    if (On("widget")) { if (pane == null || pane.IsDisposed || !pane.IsHandleCreated) { pane = new Pane(this); pane.Show(); } pane.Set(Get("span", "m"), Convert.ToInt32(Get("glass", "100")), floor); } else if (pane != null) { pane.Close(); pane = null; }
    if (On("roll")) { if (ball == null || ball.IsDisposed) { ball = new Ball(this); ball.Show(); } ball.Set(Get("look", "g"), Get("size", "m"), floor); } else if (ball != null) { ball.Close(); ball = null; }
    var h = Get("hot", ""); if (h != hotNow) { hotNow = h; hot.Set(h); }
  }
  void Placed() { if (pane != null && !pane.IsDisposed) pane.Location = Win.Inside(pane.Bounds); if (ball != null && !ball.IsDisposed) ball.Wake(); }
  public void ShowFace(string at) {
    if (Web.Runtime() == null) { App.Browser(App.Url + (at.Length > 0 ? "#" + at : "")); return; }
    if (face == null || face.IsDisposed) { face = new Face(this); face.FormClosed += (s, e) => face = null; }
    face.Come(at);
  }
  public void HideDrop() { if (drop != null) drop.Hide(); }
  // 구슬을 누르면 뜨는 작은 창
  public void ShowDrop(Rectangle near) { if (Web.Runtime() == null) { ShowFace(""); return; } if (drop != null && drop.Visible) { drop.Hide(); return; } if (drop == null || drop.IsDisposed) drop = new Drop(this); drop.Come(near); }
  // 화면(위젯과 작은 창)이 시키는 일
  public bool Heard(string s) { if (s.StartsWith("open:")) { HideDrop(); ShowFace(s.Substring(5)); return true; } return false; }
  void Leave() { if (over) return; over = true; beat.Stop(); icon.Visible = false; icon.Dispose(); hot.Set(""); foreach (var f in new Form[] { face, pane, drop, ball }) if (f != null && !f.IsDisposed) f.Close(); ExitThread(); }
}

// 단축키. 다른 프로그램이 먼저 쓰고 있으면 걸리지 않는다.
class Keys : NativeWindow {
  readonly Action hit; public Keys(Action hit) { this.hit = hit; CreateHandle(new CreateParams { Parent = new IntPtr(-3) }); }
  public void Set(string k) { Win.UnregisterHotKey(Handle, 1); int m = (k.Contains("alt") ? 1 : 0) | (k.Contains("ctrl") ? 2 : 0) | (k.Contains("shift") ? 4 : 0); if (k.Length > 0) Win.RegisterHotKey(Handle, 1, m | 0x4000, 0x20); }
  protected override void WndProc(ref Message m) { if (m.Msg == 0x312) hit(); base.WndProc(ref m); }
}

// 앱 창. 윈도우의 제목 막대를 없애고 화면이 창을 가득 채운다. 옮기기, 크기 바꾸기, 가장자리에 붙이기, 그림자와 둥근 모서리는 윈도우의 것을 그대로 쓴다.
class Face : Form {
  protected override bool ShowWithoutActivation { get { return App.Test; } }
  readonly Hub hub; Web web; string at = ""; bool ready; int click; Point where; Rectangle normal;
  public Face(Hub hub) {
    this.hub = hub; Text = "Taveuni"; Icon = hub.Mark; AutoScaleMode = AutoScaleMode.None; BackColor = Color.FromArgb(0xef, 0xef, 0xf3); StartPosition = FormStartPosition.Manual;
    var k = App.Kept("face"); var s = Win.Scale(this); var a = Screen.PrimaryScreen.WorkingArea; int w = Math.Min((int)(1280 * s), a.Width * 9 / 10), h = Math.Min((int)(840 * s), a.Height * 9 / 10);
    Bounds = k != null && k.Length > 4 && Screen.AllScreens.Any(x => x.WorkingArea.IntersectsWith(new Rectangle(k[0] + 60, k[1], k[2] - 120, 40))) ? new Rectangle(k[0], k[1], k[2], k[3]) : new Rectangle(a.X + (a.Width - w) / 2, a.Y + (a.Height - h) / 2, w, h); normal = Bounds;
    if (k != null && k.Length > 4 && k[4] == 1) WindowState = FormWindowState.Maximized;
  }
  public void Come(string to) {
    at = to; if (!Visible) Show(); if (WindowState == FormWindowState.Minimized) Win.ShowWindow(Handle, 9); if (!App.Test) { Activate(); Win.SetForegroundWindow(Handle); }
    if (web != null && ready) { if (to.Length > 0) { web.Hash(to); at = ""; } web.Focus(); } else if (App.Up()) Go();
  }
  // 서버가 답하면 화면을 붙인다
  public void Go() {
    var u = App.Url + (at.Length > 0 ? "#" + at : ""); at = ""; if (web != null) { web.Go(App.Url + "?" + Environment.TickCount); return; }
    web = new Web(this, u, false); web.Edge = new Padding(0, Rim, 0, 0); web.Said += Heard; web.Lost += () => { App.Browser(u); Close(); }; web.Came += () => { ready = true; Told(); if (!App.Test) web.Focus(); };
  }
  // 맨 위의 띠. 웹 화면이 덮지 않아야 윈도우가 크기 조절 자리로 다룬다. 최대화하면 없앤다. 대화 상자가 열리면 화면과 함께 어두워진다.
  int Rim { get { return Win.IsZoomed(Handle) ? 0 : (int)Math.Round(6 * Win.Scale(this)); } }
  void Shade(bool on) { BackColor = on ? Color.FromArgb(0xc5, 0xc5, 0xc9) : Color.FromArgb(0xef, 0xef, 0xf3); }
  void Told() { if (web != null) web.Tell(Win.IsZoomed(Handle) ? "max" : "normal"); }
  void Heard(string s) {
    int z; if (s.StartsWith("zoom:")) { if (int.TryParse(s.Substring(5), out z) && z >= 50 && z <= 200) web.Zoom(z / 100.0); return; }
    if (hub.Heard(s)) return; if (s == "min") WindowState = FormWindowState.Minimized; else if (s == "max") Flip(); else if (s == "close") Close(); else if (s == "shade" || s == "light") Shade(s == "shade");
    else if (s == "drag") { var p = Cursor.Position; int t = Environment.TickCount; bool twice = t - click < SystemInformation.DoubleClickTime && Math.Abs(p.X - where.X) < 5 && Math.Abs(p.Y - where.Y) < 5; click = twice ? 0 : t; where = p; if (twice) Flip(); else Grab(2); }
  }
  void Grab(int what) { if ((MouseButtons & MouseButtons.Left) == 0) return; Win.ReleaseCapture(); var p = Cursor.Position; Win.SendMessageW(Handle, 0xA1, new IntPtr(what), new IntPtr(p.Y << 16 | p.X & 0xffff)); }
  void Flip() { WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized; }
  // 최대화를 풀 때 윈폼은 제목 막대가 있는 줄 알고 그만큼 높인다. 자리는 윈도우가 이미 되돌려 놓았으므로 듣지 않는다.
  bool placing; protected override void SetBoundsCore(int x, int y, int w, int h, BoundsSpecified s) { if (!placing) base.SetBoundsCore(x, y, w, h, s); }
  protected override void OnResize(EventArgs e) { if (web != null) web.Edge = new Padding(0, Rim, 0, 0); base.OnResize(e); if (WindowState == FormWindowState.Normal && Visible) normal = Bounds; Told(); }
  protected override void OnMove(EventArgs e) { base.OnMove(e); if (WindowState == FormWindowState.Normal && Visible) normal = Bounds; if (web != null) web.Moved(); }
  protected override void OnFormClosing(FormClosingEventArgs e) { App.Keep("face", normal.X, normal.Y, normal.Width, normal.Height, WindowState == FormWindowState.Maximized ? 1 : 0); if (web != null) web.Close(); web = null; base.OnFormClosing(e); }
  protected override void WndProc(ref Message m) {
    if (m.Msg == 0x83 && m.WParam != IntPtr.Zero) { // 위쪽만 없앤다. 양옆과 아래는 눈에 보이지 않는 크기 조절 자리로 남는다.
      var top = Marshal.ReadInt32(m.LParam, 4); DefWndProc(ref m); uint d = Win.GetDpiForWindow(Handle); Marshal.WriteInt32(m.LParam, 4, top + (Win.IsZoomed(Handle) ? Win.GetSystemMetricsForDpi(33, d) + Win.GetSystemMetricsForDpi(92, d) : 0)); m.Result = IntPtr.Zero; return;
    }
    if (m.Msg == 0x24) { base.WndProc(ref m); var i = (Win.MinMax)Marshal.PtrToStructure(m.LParam, typeof(Win.MinMax)); var s = Win.Scale(this); i.min = new Win.P2((int)(440 * s), (int)(480 * s)); Marshal.StructureToPtr(i, m.LParam, false); return; }
    if (m.Msg == 0x2E0) { var r = (Box)Marshal.PtrToStructure(m.LParam, typeof(Box)); Win.SetWindowPos(Handle, IntPtr.Zero, r.L, r.T, r.R - r.L, r.B - r.T, 0x14); return; }
    if (m.Msg == 0x47) { placing = true; try { base.WndProc(ref m); } finally { placing = false; } return; }
    if (m.Msg == 0x84) { // 위쪽 띠와 두 모서리
      base.WndProc(ref m); if (m.Result != new IntPtr(1)) return; var p = PointToClient(new Point((short)(long)m.LParam, (short)((long)m.LParam >> 16))); int c = (int)(12 * Win.Scale(this));
      if (p.Y < Rim) m.Result = new IntPtr(p.X < c ? 13 : p.X >= ClientSize.Width - c ? 14 : 12); return;
    }
    if (m.Msg == 0x7) { base.WndProc(ref m); if (web != null) web.Focus(); return; }
    base.WndProc(ref m);
  }
}

// 테두리 없는 작은 창
abstract class Bare : Form {
  protected readonly Hub hub; protected Web web;
  protected Bare(Hub hub) { this.hub = hub; Text = "Taveuni"; Icon = hub.Mark; FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; AutoScaleMode = AutoScaleMode.None; StartPosition = FormStartPosition.Manual; BackColor = Color.White; }
  protected override CreateParams CreateParams { get { var c = base.CreateParams; c.ExStyle |= 0x80; return c; } }
  protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); Win.Round(Handle); }
  protected void Fill(string u) { web = new Web(this, App.Url + u, false); web.Said += Heard; web.Lost += () => BeginInvoke((Action)Close); }
  protected virtual void Tall(int h) { }
  protected virtual void Heard(string s) { if (hub.Heard(s)) return; int n; if (s.StartsWith("h:") && int.TryParse(s.Substring(2), out n)) { Tall((int)(n * Win.Scale(this))); return; } if (s == "drag" && (MouseButtons & MouseButtons.Left) != 0) { Win.ReleaseCapture(); Win.SendMessageW(Handle, 0xA1, new IntPtr(2), IntPtr.Zero); } }
  protected override void OnFormClosed(FormClosedEventArgs e) { if (web != null) web.Close(); web = null; base.OnFormClosed(e); }
  protected override void OnMove(EventArgs e) { base.OnMove(e); if (web != null) web.Moved(); }
}

// 바탕화면 위젯. 바탕화면에 붙어 있거나 늘 위에 있다.
class Pane : Bare {
  static readonly Dictionary<string, Size> Sizes = new Dictionary<string, Size> { { "s", new Size(290, 360) }, { "m", new Size(330, 640) }, { "l", new Size(960, 660) } };
  bool floor, set; string span = "";
  public Pane(Hub hub) : base(hub) { }
  protected override bool ShowWithoutActivation { get { return true; } }
  protected override CreateParams CreateParams { get { var c = base.CreateParams; c.ExStyle |= 0x80000; return c; } }
  public void Set(string span, int glass, bool floor) {
    if (span != this.span) { this.span = span; Size z; if (!Sizes.TryGetValue(span, out z)) z = Sizes["m"]; var s = Win.Scale(this); var k = App.Kept("pane"); var size = new Size((int)(z.Width * s), (int)(z.Height * s)); var a = Screen.PrimaryScreen.WorkingArea; Bounds = new Rectangle(Win.Inside(new Rectangle(set ? Location : k != null ? new Point(k[0], k[1]) : new Point(a.Right - size.Width - (int)(24 * s), a.Top + (int)(24 * s)), size)), size); }
    Win.SetLayeredWindowAttributes(Handle, 0, (byte)(255 * Math.Max(40, Math.Min(100, glass)) / 100), 2);
    if (!set || floor != this.floor) { this.floor = floor; Win.Floor(Handle, floor); } if (!set) { set = true; Fill("widget"); }
  }
  // 내용이 짧으면 창도 짧게 한다
  protected override void Tall(int h) { if (span == "l") return; var top = (int)(Sizes[span].Height * Win.Scale(this)); Height = Math.Max(90, Math.Min(top, h)); }
  public void Again() { if (web != null) web.Go(App.Url + "widget?" + Environment.TickCount); }
  protected override void WndProc(ref Message m) {
    if (m.Msg == 0x46 && floor) Win.Sink(ref m); if (m.Msg == 0x232) { Location = Win.Inside(Bounds); App.Keep("pane", Left, Top); }
    if (m.Msg == 0x2E0) { var was = span; span = ""; Set(was, Convert.ToInt32(hub.Get("glass", "100")), floor); return; } base.WndProc(ref m);
  }
}

// 구슬을 눌렀을 때 뜨는 작은 창. 다른 곳을 누르면 닫힌다.
class Drop : Bare {
  protected override bool ShowWithoutActivation { get { return App.Test; } }
  int hidden; bool under; public Drop(Hub hub) : base(hub) { TopMost = true; }
  protected override CreateParams CreateParams { get { var c = base.CreateParams; c.ClassStyle |= 0x20000; return c; } }
  public void Come(Rectangle near) {
    if (Environment.TickCount - hidden < 250) return; var s = Win.Scale(this); var size = new Size((int)(340 * s), (int)(520 * s)); var a = Screen.FromRectangle(near).WorkingArea; int gap = (int)(10 * s);
    if (web != null) size.Height = Height; var y = near.Top - size.Height - gap; under = y < a.Top; if (under) y = near.Bottom + gap; Bounds = new Rectangle(Win.Inside(new Rectangle(new Point(near.X + near.Width / 2 - size.Width / 2, y), size)), size);
    if (web == null) Fill("widget?pop"); else web.Hash("now"); Show(); if (App.Test) return; Activate(); Win.SetForegroundWindow(Handle); web.Focus();
  }
  protected override void Tall(int h) { var s = Win.Scale(this); h = Math.Max((int)(160 * s), Math.Min((int)(620 * s), h)); if (h == Height) return; if (under) Height = h; else SetBounds(Left, Bottom - h, Width, h); }
  protected override void Heard(string s) { if (s == "close") Hide(); else if (s != "drag") base.Heard(s); }
  protected override void OnDeactivate(EventArgs e) { base.OnDeactivate(e); hidden = Environment.TickCount; Hide(); }
}

// 바탕화면을 굴러다니는 구슬. 쉬고 있을 때는 그리지 않는다.
class Ball : Form {
  readonly Hub hub; readonly System.Windows.Forms.Timer run = new System.Windows.Forms.Timer { Interval = 15 }, rest = new System.Windows.Forms.Timer { Interval = 1000 }; readonly Stopwatch watch = Stopwatch.StartNew(); readonly Random dice = new Random();
  Bitmap[] skin; string look = "", size = ""; bool floor, grabbed, dragged, hidden, seated; float R, W, scale = 1; double x, y, vx, vy, turn, squash = 1, vs, last, next, blink = -9, gx, gy; readonly Queue<double[]> path = new Queue<double[]>(); Point down;
  public Ball(Hub hub) { this.hub = hub; Text = "Taveuni"; FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; AutoScaleMode = AutoScaleMode.None; Size = new Size(1, 1); Cursor = Cursors.Hand; run.Tick += (s, e) => Step(); rest.Tick += (s, e) => Rest(); }
  protected override bool ShowWithoutActivation { get { return true; } }
  protected override CreateParams CreateParams { get { var c = base.CreateParams; c.ExStyle |= 0x80 | 0x80000 | 0x08000000; return c; } }
  bool Glass { get { return look != "t"; } }
  double Now { get { return watch.Elapsed.TotalSeconds; } }
  Rectangle Area { get { return Screen.FromPoint(new Point((int)x, (int)Math.Max(y - R, -30000))).WorkingArea; } }

  public void Set(string look, string size, bool floor) {
    if (look != this.look || size != this.size) {
      this.look = look; this.size = size; scale = Win.Scale(this); R = (size == "s" ? 26 : size == "l" ? 52 : 37) * scale; W = (float)Math.Ceiling(R * 2.9); Skin();
      if (!seated) { var k = App.Kept("ball"); var a = Screen.PrimaryScreen.WorkingArea; x = k != null && Screen.AllScreens.Any(s => k[0] > s.WorkingArea.Left && k[0] < s.WorkingArea.Right) ? k[0] : a.Right - 220 * scale; y = Area.Bottom - R * 7; seated = true; }
    }
    if (floor != this.floor || !rest.Enabled) { this.floor = floor; Win.Floor(Handle, floor); } rest.Start(); Wake();
  }
  // 그림을 쓸 크기로 미리 줄여 둔다. 구슬은 10도마다 한 장, 떡은 한 장이다. 눈은 따로 그린다.
  void Skin() {
    if (skin != null) foreach (var b in skin) b.Dispose(); int n = Glass ? 36 : 1, d = (int)Math.Ceiling(R * 2) + 2; skin = new Bitmap[n];
    using (var all = new Bitmap(Path.Combine(App.Root, Glass ? @"shell\marble.png" : @"shell\mochi.png"))) for (int i = 0; i < n; i++) {
      int c = Glass ? 6 : 1, w = all.Width / c, h = all.Height / c; var b = new Bitmap(d, Glass ? d : (int)Math.Ceiling((double)d * h / w), System.Drawing.Imaging.PixelFormat.Format32bppPArgb);
      using (var g = Graphics.FromImage(b)) { g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic; g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.HighQuality; g.DrawImage(all, new Rectangle(0, 0, b.Width, b.Height), new Rectangle(i % c * w, i / c * h, w, h), GraphicsUnit.Pixel); } skin[i] = b;
    }
  }
  public void Wake() { if (hidden || run.Enabled || skin == null) return; last = Now; run.Start(); }
  void Rest() {
    int s; bool away = !floor && Win.SHQueryUserNotificationState(out s) == 0 && (s == 2 || s == 3 || s == 4); if (away != hidden) { hidden = away; if (hidden) { run.Stop(); Hide(); } else { Show(); Win.Floor(Handle, floor); Wake(); } } if (hidden || run.Enabled) return;
    if (next == 0) next = Now + (App.Test ? 4 : 20 + dice.NextDouble() * 50); if (Now > next) { next = 0; Push(); } else if (dice.Next(5) == 0) { blink = Now; Wake(); }
  }
  // 가만히 있다가 가끔 굴러간다. 벽이 가까우면 반대쪽으로 간다.
  void Push() { var a = Area; var to = x < a.Left + a.Width * .2 ? 1 : x > a.Right - a.Width * .2 ? -1 : dice.Next(2) * 2 - 1; vx = to * (220 + dice.NextDouble() * 520) * scale; vy = Glass ? 0 : -(380 + dice.NextDouble() * 160) * scale; if (!Glass) vx *= .5; Wake(); }

  void Step() {
    double t = Now, dt = Math.Min(.04, t - last); last = t; var a = Area; double ground = a.Bottom - R, calm = 0; bool low = false;
    if (grabbed) { var p = Cursor.Position; vx = (p.X + gx - x) / Math.Max(dt, .004); x = p.X + gx; y = Math.Min(p.Y + gy, ground); if (Glass) turn += vx * dt / R * .5; path.Enqueue(new[] { t, x, y }); while (path.Count > 1 && t - path.Peek()[0] > .09) path.Dequeue(); }
    else {
      vy += 2600 * scale * dt; x += vx * dt; y += vy * dt;
      if (y >= ground) { y = ground; low = true; if (vy > 160 * scale) { vs -= Math.Min(7, vy / (170 * scale)); vy *= Glass ? -.42 : -.22; if (!Glass) vx *= .55; } else vy = 0; vx *= Math.Exp(-(Glass ? .85 : 7) * dt); }
      if (x < a.Left + R) { if (!Beside(-1)) { x = a.Left + R; vx = Math.Abs(vx) * .55; } } if (x > a.Right - R) { if (!Beside(1)) { x = a.Right - R; vx = -Math.Abs(vx) * .55; } }
      if (Glass) { if (low && Math.Abs(vx) < 70 * scale) { double off = turn - Math.Round(turn / (2 * Math.PI)) * 2 * Math.PI; vx += (-off * R * 9 - vx * 2.2) * dt; calm = Math.Abs(off); } turn += vx * dt / R; } // 멈출 때는 얼굴이 바로 서게 살살 흔들린다
    }
    vs += ((1 - squash) * (Glass ? 900 : 210) - vs * (Glass ? 26 : 9)) * dt; squash = Math.Max(.6, Math.Min(1.3, squash + vs * dt));
    Paint1(); if (!grabbed && low && vy == 0 && calm < .02 && Math.Abs(vx) < 5 * scale && Math.Abs(1 - squash) < .006 && Math.Abs(vs) < .05 && t - blink > .22) { if (Glass) turn = 0; vx = 0; squash = 1; Paint1(); run.Stop(); App.Keep("ball", (int)x); }
  }
  bool Beside(int side) { var a = Area; var p = new Point(side < 0 ? a.Left - (int)R - 2 : a.Right + (int)R + 2, a.Bottom - 10); return Screen.AllScreens.Any(s => s.WorkingArea.Contains(p) && Math.Abs(s.WorkingArea.Bottom - a.Bottom) < 4 * scale); }

  void Paint1() {
    int w = (int)W; double up = Math.Max(0, Area.Bottom - R - y); using (var b = new Bitmap(w, w, System.Drawing.Imaging.PixelFormat.Format32bppPArgb)) {
      using (var g = Graphics.FromImage(b)) {
        g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias; g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBilinear; g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.HighQuality;
        float cx = w / 2f, foot = w - R * .22f; double near = Math.Max(0, 1 - up / (R * 3));
        if (near > 0) for (int i = 0; i < 7; i++) using (var s = new SolidBrush(Color.FromArgb((int)(11 * near), 20, 22, 34))) { float rx = R * (.94f - i * .11f), ry = R * (.17f - i * .02f); g.FillEllipse(s, cx - rx, foot - ry, rx * 2, ry * 2); }
        float sx = (float)(2 - squash), sy = (float)squash; g.TranslateTransform(cx, foot - (float)Math.Min(up, 0)); g.ScaleTransform(sx, sy);
        if (Glass) { g.TranslateTransform(0, -R); double deg = turn * 180 / Math.PI % 360; if (deg < 0) deg += 360; int n = (int)Math.Round(deg / 10) % 36; g.RotateTransform((float)(deg - Math.Round(deg / 10) * 10)); var f = skin[n]; g.DrawImage(f, -f.Width / 2f, -f.Height / 2f, f.Width, f.Height); g.ResetTransform(); g.TranslateTransform(cx, foot); g.ScaleTransform(sx, sy); g.TranslateTransform(0, -R); g.RotateTransform((float)deg); Eyes(g, R * .25f, -R * -.146f, R * .115f, R * .16f); }
        else { var f = skin[0]; g.DrawImage(f, -f.Width / 2f, -f.Height, f.Width, f.Height); Eyes(g, f.Width * .1197f, -f.Height * .445f, f.Width * .0551f, f.Width * .0767f); }
      }
      Put(b, (int)Math.Round(x - w / 2.0), (int)Math.Round(y + R * 1.22 - w));
    }
  }
  void Eyes(Graphics g, float gap, float y0, float rx, float ry) {
    double k = Now - blink, shut = k >= 0 && k < .2 ? Math.Abs(k - .1) / .1 : 1; var p = Cursor.Position; double dx = p.X - x, dy = p.Y - y, far = Math.Max(1, Math.Sqrt(dx * dx + dy * dy)); float lx = 0, ly = 0; if (far < 600 * scale && Math.Abs(vx) < 30 * scale) { lx = (float)(dx / far * rx * .5); ly = (float)(dy / far * rx * .4); }
    foreach (int s in new[] { -1, 1 }) { float h = Math.Max(rx * .16f, (float)(ry * shut)), ex = s * gap + lx, ey = y0 + ly; using (var ink = new SolidBrush(Color.FromArgb(11, 10, 13))) g.FillEllipse(ink, ex - rx, ey - h, rx * 2, h * 2); if (shut > .6) using (var lit = new SolidBrush(Color.FromArgb(205, 255, 255, 255))) g.FillEllipse(lit, ex + rx * .1f, ey - h * .62f, rx * .52f, rx * .52f); }
  }
  void Put(Bitmap b, int left, int top) {
    IntPtr screen = Win.GetDC(IntPtr.Zero), dc = Win.CreateCompatibleDC(screen), h = b.GetHbitmap(Color.FromArgb(0)), was = Win.SelectObject(dc, h);
    var at = new Win.P2(left, top); var z = new Win.S2 { W = b.Width, H = b.Height }; var from = new Win.P2(0, 0); var how = new Win.Blend { alpha = 255, format = 1 };
    Win.UpdateLayeredWindow(Handle, screen, ref at, ref z, dc, ref from, 0, ref how, 2); Win.SelectObject(dc, was); Win.DeleteObject(h); Win.DeleteDC(dc); Win.ReleaseDC(IntPtr.Zero, screen);
  }
  protected override void OnPaintBackground(PaintEventArgs e) { }
  protected override void OnMouseDown(MouseEventArgs e) { if (e.Button != MouseButtons.Left) return; grabbed = true; dragged = false; down = Cursor.Position; gx = x - down.X; gy = y - down.Y; path.Clear(); Capture = true; Wake(); }
  protected override void OnMouseMove(MouseEventArgs e) { if (!grabbed) return; var p = Cursor.Position; if (Math.Abs(p.X - down.X) + Math.Abs(p.Y - down.Y) > 6 * scale) dragged = true; }
  protected override void OnMouseUp(MouseEventArgs e) {
    if (e.Button == MouseButtons.Right) { hub.ShowFace(""); return; } if (!grabbed) return; grabbed = false; Capture = false; vx = vy = 0;
    if (!dragged) { vs = -3.2; hub.ShowDrop(new Rectangle((int)(x - R), (int)(y - R), (int)(R * 2), (int)(R * 2))); } else if (path.Count > 1) { var p = path.Peek(); double k = Math.Max(.02, Now - p[0]), most = 3200 * scale; vx = Math.Max(-most, Math.Min(most, (x - p[1]) / k)); vy = Math.Max(-most, Math.Min(most, (y - p[2]) / k)); } next = 0; Wake();
  }
  protected override void WndProc(ref Message m) { if (m.Msg == 0x46 && floor) Win.Sink(ref m); if (m.Msg == 0x21) { m.Result = new IntPtr(3); return; } base.WndProc(ref m); }
  protected override void OnFormClosed(FormClosedEventArgs e) { run.Dispose(); rest.Dispose(); if (skin != null) foreach (var b in skin) b.Dispose(); base.OnFormClosed(e); }
}
