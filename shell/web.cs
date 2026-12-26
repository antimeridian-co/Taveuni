// 윈도우에 들어 있는 WebView2로 화면을 그린다. 함께 나눠 주는 DLL 없이 쓰려고 필요한 만큼만 적었다.
// 순서와 번호는 마이크로소프트가 공개한 WebView2.h와 같아야 한다. 이미 나온 것은 바뀌지 않는다.
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Win32;

[StructLayout(LayoutKind.Sequential)] public struct Box { public int L, T, R, B; }
[StructLayout(LayoutKind.Sequential)] public struct Paint { public byte A, R, G, B; }

[ComVisible(true), Guid("4e8a3389-c9d8-4bd2-b6b5-124fee6cc14d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IMadeEnv { [PreserveSig] int Invoke(int hr, IEnv env); }
[ComVisible(true), Guid("6c4819f3-c9b7-4260-8127-c9f5bde7f68c"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IMadeHost { [PreserveSig] int Invoke(int hr, IHost host); }
[ComVisible(true), Guid("57213f19-00e6-49fa-8e07-898ea01ecbd2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IHeard { [PreserveSig] int Invoke(IWeb web, IHeardArgs a); }
[ComVisible(true), Guid("d4c185fe-c81c-4989-97af-2d3fa7ab5651"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface INewWin { [PreserveSig] int Invoke(IWeb web, INewWinArgs a); }
[ComVisible(true), Guid("d33a35bf-1c49-4f98-93ab-006e0533fe1c"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IArrived { [PreserveSig] int Invoke(IWeb web, [MarshalAs(UnmanagedType.IUnknown)] object a); }
[ComVisible(true), Guid("79e0aea4-990b-42d9-aa1d-0fcc2e5bc7f1"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IFailed { [PreserveSig] int Invoke(IWeb web, [MarshalAs(UnmanagedType.IUnknown)] object a); }

[ComImport, Guid("b96d755e-0319-4e92-a296-23436f46a1fc"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IEnv { void CreateHost(IntPtr hwnd, IMadeHost done); }

[ComImport, Guid("4d00c0d1-9434-4eb6-8078-8697a560334f"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IHost {
  void get_IsVisible(out int v); void put_IsVisible(int v); void get_Bounds(out Box b); void put_Bounds(Box b); void get_Zoom(out double z); void put_Zoom(double z);
  void add_Zoom(IntPtr h, out long t); void remove_Zoom(long t); void SetBoundsAndZoom(Box b, double z); void MoveFocus(int why);
  void add_MoveFocus(IntPtr h, out long t); void remove_MoveFocus(long t); void add_GotFocus(IntPtr h, out long t); void remove_GotFocus(long t); void add_LostFocus(IntPtr h, out long t); void remove_LostFocus(long t); void add_Key(IntPtr h, out long t); void remove_Key(long t);
  void get_Parent(out IntPtr h); void put_Parent(IntPtr h); void Moved(); void Close(); void get_Web(out IWeb w);
}
[ComImport, Guid("c979903e-d4ca-4228-92eb-47ee3fa96eab"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IHost2 {
  void a1(); void a2(); void a3(); void a4(); void a5(); void a6(); void a7(); void a8(); void a9(); void a10(); void a11(); void a12(); void a13(); void a14(); void a15(); void a16(); void a17(); void a18(); void a19(); void a20(); void a21(); void a22(); void a23();
  void get_Back(out Paint c); void put_Back(Paint c);
}
[ComImport, Guid("76eceacb-0462-4d94-ac83-423a6793775e"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IWeb {
  void get_Settings(out ISet s); void get_Source([MarshalAs(UnmanagedType.LPWStr)] out string u); void Navigate([MarshalAs(UnmanagedType.LPWStr)] string u); void NavigateToString([MarshalAs(UnmanagedType.LPWStr)] string h);
  void add_Starting(IntPtr h, out long t); void remove_Starting(long t); void add_Loading(IntPtr h, out long t); void remove_Loading(long t); void add_Source(IntPtr h, out long t); void remove_Source(long t); void add_History(IntPtr h, out long t); void remove_History(long t);
  void add_Arrived(IArrived h, out long t); void remove_Arrived(long t); void add_FrameStarting(IntPtr h, out long t); void remove_FrameStarting(long t); void add_FrameDone(IntPtr h, out long t); void remove_FrameDone(long t); void add_Dialog(IntPtr h, out long t); void remove_Dialog(long t);
  void add_Permission(IPermit h, out long t); void remove_Permission(long t); void add_Failed(IFailed h, out long t); void remove_Failed(long t);
  void AddScript([MarshalAs(UnmanagedType.LPWStr)] string s, IntPtr done); void RemoveScript([MarshalAs(UnmanagedType.LPWStr)] string id); void ExecuteScript([MarshalAs(UnmanagedType.LPWStr)] string s, IntPtr done); void Capture(int format, [MarshalAs(UnmanagedType.Interface)] System.Runtime.InteropServices.ComTypes.IStream to, IntPtr done); void Reload();
  void PostJson([MarshalAs(UnmanagedType.LPWStr)] string s); void PostText([MarshalAs(UnmanagedType.LPWStr)] string s); void add_Heard(IHeard h, out long t); void remove_Heard(long t); void DevTools(IntPtr a, IntPtr b, IntPtr c); void get_Pid(out uint id);
  void get_CanGoBack(out int v); void get_CanGoForward(out int v); void GoBack(); void GoForward(); void DevEvents(IntPtr a, out IntPtr b); void Stop(); void add_NewWindow(INewWin h, out long t); void remove_NewWindow(long t);
}
[ComImport, Guid("e562e4f0-d7fa-43ac-8d71-c05150499f00"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface ISet {
  void g1(out int v); void Script(int v); void g2(out int v); void Message(int v); void g3(out int v); void Dialogs(int v); void g4(out int v); void StatusBar(int v); void g5(out int v); void DevTools(int v); void g6(out int v); void Menus(int v); void g7(out int v); void HostObjects(int v); void g8(out int v); void ZoomKeys(int v); void g9(out int v); void ErrorPage(int v);
}
[ComImport, Guid("0f99a40c-e962-4207-9e92-e3d542eff849"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IHeardArgs { void get_Source([MarshalAs(UnmanagedType.LPWStr)] out string s); void get_Json([MarshalAs(UnmanagedType.LPWStr)] out string s); [PreserveSig] int Text([MarshalAs(UnmanagedType.LPWStr)] out string s); }
[ComImport, Guid("973ae2ef-ff18-4894-8fb2-3c758f046810"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IPermitArgs { void get_Uri([MarshalAs(UnmanagedType.LPWStr)] out string u); void get_Kind(out int k); void get_ByUser(out int v); void get_State(out int s); void put_State(int s); }
[ComImport, Guid("15e1c6a3-c72a-4df3-91d7-d097fbec6bfd"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IPermit { [PreserveSig] int Invoke(IWeb w, IPermitArgs a); }
[ComImport, Guid("34acb11c-fc37-4418-9132-f9c21d1eafb9"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface INewWinArgs { void get_Uri([MarshalAs(UnmanagedType.LPWStr)] out string u); void put_New(IntPtr w); void get_New(out IntPtr w); void put_Handled(int v); void get_Handled(out int v); void get_ByUser(out int v); }

// 웹 화면 한 장. 붙인 창의 크기를 따라간다.
[ComVisible(true)]
public class Web : IMadeHost, IHeard, INewWin, IArrived, IFailed, IPermit {
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int Make([MarshalAs(UnmanagedType.Bool)] bool installed, int kind, [MarshalAs(UnmanagedType.LPWStr)] string data, IntPtr options, IMadeEnv done);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr LoadLibraryExW(string p, IntPtr z, uint f);
  [DllImport("kernel32.dll", CharSet = CharSet.Ansi)] static extern IntPtr GetProcAddress(IntPtr h, string n);
  [ComVisible(true)] public class Env : IMadeEnv { public Action<IEnv> Then; public int Invoke(int hr, IEnv e) { Then(hr >= 0 ? e : null); return 0; } }

  static IEnv env; static bool asked; static event Action<IEnv> ready; static Env hold;
  public static string Data; // 화면이 쓰는 자료(글자 크기, 접어 둔 것 따위)를 두는 곳

  // 깔린 WebView2의 자리. 없으면 null이고, 그때는 브라우저로 연다.
  public static string Runtime() {
    const string Id = @"Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
    foreach (var k in new[] { @"HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node\" + Id, @"HKEY_LOCAL_MACHINE\SOFTWARE\" + Id, @"HKEY_CURRENT_USER\Software\" + Id }) {
      var v = Registry.GetValue(k, "pv", null) as string; if (string.IsNullOrEmpty(v) || v == "0.0.0.0") continue;
      var at = Registry.GetValue(k, "location", null) as string;
      foreach (var root in new[] { at, Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Microsoft\EdgeWebView\Application"), Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Microsoft\EdgeWebView\Application") }) {
        if (string.IsNullOrEmpty(root)) continue; var f = Path.Combine(root, v, @"EBWebView\x64\EmbeddedBrowserWebView.dll"); if (File.Exists(f)) return f;
      }
    }
    return null;
  }
  static void Need(Action<IEnv> then) {
    if (env != null) { then(env); return; }
    ready += then; if (asked) return; asked = true;
    Action<IEnv> all = e => { env = e; asked = e != null; var r = ready; ready = null; if (r != null) r(e); };
    try {
      var f = Runtime(); if (f == null) { all(null); return; }
      var h = LoadLibraryExW(f, IntPtr.Zero, 8); var p = GetProcAddress(h, "CreateWebViewEnvironmentWithOptionsInternal"); if (p == IntPtr.Zero) { all(null); return; }
      Directory.CreateDirectory(Data); hold = new Env { Then = all };
      if (((Make)Marshal.GetDelegateForFunctionPointer(p, typeof(Make)))(true, 0, Data, IntPtr.Zero, hold) < 0) all(null);
    } catch { all(null); }
  }

  readonly Control on; IHost host; public IWeb Page; string url; bool shown = true, closed; readonly bool clear;
  public event Action<string> Said; public event Action Lost, Came; public Padding Edge;
  // clear: 바탕을 비워 창 뒤가 비치게 한다
  public Web(Control on, string url, bool clear) { this.on = on; this.url = url; this.clear = clear; GC.KeepAlive(on.Handle); on.SizeChanged += (s, e) => Fit(); Need(e => { if (closed) return; if (e == null) Fail(); else try { e.CreateHost(on.Handle, this); } catch { Fail(); } }); }
  void Fail() { if (Lost != null) Lost(); }
  public int Invoke(int hr, IHost h) {
    if (closed) { if (h != null) h.Close(); return 0; } if (hr < 0 || h == null) { Fail(); return 0; }
    host = h; long t; host.get_Web(out Page); ISet s; Page.get_Settings(out s); s.StatusBar(0); s.DevTools(0); s.ZoomKeys(0); s.ErrorPage(0); s.HostObjects(0);
    try { ((IHost2)host).put_Back(clear ? new Paint() : new Paint { A = 255, R = 0xef, G = 0xef, B = 0xf3 }); } catch { }
    Page.add_Heard(this, out t); Page.add_NewWindow(this, out t); Page.add_Arrived(this, out t); Page.add_Failed(this, out t); try { Page.add_Permission(this, out t); } catch { }
    host.put_IsVisible(shown ? 1 : 0); Fit(); Page.Navigate(url); return 0;
  }
  public int Invoke(IWeb w, IHeardArgs a) { string s, u; a.get_Source(out u); if (u != null && u.StartsWith(Root(url)) && a.Text(out s) >= 0 && s != null && Said != null) Said(s); return 0; }
  static string Root(string u) { return new Uri(u).GetLeftPart(UriPartial.Authority) + "/"; }
  // 바깥 주소는 쓰는 브라우저로 연다
  public int Invoke(IWeb w, INewWinArgs a) { string u; a.get_Uri(out u); a.put_Handled(1); if (u != null && (u.StartsWith("http://") || u.StartsWith("https://") || u.StartsWith("mailto:"))) try { System.Diagnostics.Process.Start(u); } catch { } return 0; }
  // 이 앱의 화면이 단추를 눌러 부탁한 마이크만 허락하고, 나머지는 모두 거절한다
  int IPermit.Invoke(IWeb w, IPermitArgs a) { string u; int kind; a.get_Uri(out u); a.get_Kind(out kind); a.put_State(kind == 1 && u != null && u.StartsWith(Root(url)) ? 1 : 2); return 0; }
  int IArrived.Invoke(IWeb w, object a) { if (Came != null) Came(); return 0; }
  int IFailed.Invoke(IWeb w, object a) { on.BeginInvoke((Action)(() => { if (!closed) try { Page.Reload(); } catch { Fail(); } })); return 0; }
  public void Fit() { if (host == null || closed) return; var r = on.ClientRectangle; if (r.Width > 0 && r.Height > 0) host.put_Bounds(new Box { L = Edge.Left, T = Edge.Top, R = r.Width - Edge.Right, B = r.Height - Edge.Bottom }); }
  public void Go(string u) { url = u; if (Page != null) Page.Navigate(u); }
  public void Hash(string h) { if (Page != null) Page.ExecuteScript("location.hash=" + Quote(h), IntPtr.Zero); }
  public static string Quote(string s) { return new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(s); }
  public void Tell(string s) { if (Page != null) try { Page.PostText(s); } catch { } }
  public void Zoom(double z) { if (host != null) try { host.put_Zoom(z); } catch { } }
  public void Show(bool v) { shown = v; if (host != null) host.put_IsVisible(v ? 1 : 0); }
  public void Focus() { if (host != null) try { host.MoveFocus(0); } catch { } }
  public void Moved() { if (host != null) host.Moved(); }
  public void Close() { closed = true; if (host != null) try { host.Close(); } catch { } host = null; Page = null; }
}
