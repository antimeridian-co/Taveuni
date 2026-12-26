// Taveuni.app. 서버를 켜고, 앱 창과 메뉴 막대 아이콘, 바탕화면 위젯, 굴러다니는 구슬을 맡는다. 윈도우의 win.cs와 하는 일이 같다.
// 무엇을 보일지는 서버(shell/index.js)에 묻는다.
//   --quiet  창을 열지 않고 켠다    --test=<폴더>  창들을 띄워 그림으로 남기고 끝낸다
import Cocoa
import WebKit
import Carbon.HIToolbox
import UserNotifications

let env = ProcessInfo.processInfo.environment, args = CommandLine.arguments
let port = env["TAVEUNI_PORT"] ?? "4317", home = "http://127.0.0.1:\(port)/"
let res = Bundle.main.resourcePath ?? ".", folder = env["TAVEUNI_DATA"] ?? NSHomeDirectory() + "/Library/Application Support/Taveuni"
let trial = args.first { $0.hasPrefix("--test=") }.map { String($0.dropFirst(7)) }
let quiet = env["TAVEUNI_QUIET"] != nil && trial == nil // 시험할 때 서버만 켠다
let ko = Locale.preferredLanguages.first?.hasPrefix("ko") ?? false
func T(_ k: String, _ e: String) -> String { ko ? k : e }

// ---- 서버
enum Server {
  // 다른 줄에서 부른다. 답이 없으면 nil
  static func read(_ path: String, _ wait: TimeInterval) -> Data? {
    guard let u = URL(string: home + path) else { return nil }
    var q = URLRequest(url: u, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: wait); q.setValue("shell", forHTTPHeaderField: "X-Taveuni")
    let done = DispatchSemaphore(value: 0); var got: Data?
    URLSession.shared.dataTask(with: q) { d, r, _ in if (r as? HTTPURLResponse)?.statusCode == 200 { got = d }; done.signal() }.resume(); done.wait(); return got
  }
  static func up() -> Bool { read("", 2).map { String(decoding: $0, as: UTF8.self).contains("content=\"Taveuni\"") } ?? false }
  static func start() -> String? {
    if up() { return nil }
    let p = Process(), log = folder + "/server.log"; try? FileManager.default.createDirectory(atPath: folder, withIntermediateDirectories: true); FileManager.default.createFile(atPath: log, contents: nil)
    p.executableURL = URL(fileURLWithPath: res + "/node"); p.arguments = [res + "/app/server.js"]; p.currentDirectoryURL = URL(fileURLWithPath: "/")
    var e = env; e["TAVEUNI_DATA"] = folder; e["TAVEUNI_OPEN"] = Bundle.main.executablePath ?? ""; e["TAVEUNI_LANG"] = env["TAVEUNI_LANG"] ?? Locale.preferredLanguages.first ?? "en"; if !quiet { e["TAVEUNI_SHELL"] = "1" }; p.environment = e
    if let h = FileHandle(forWritingAtPath: log) { p.standardOutput = h; p.standardError = h }; p.standardInput = FileHandle.nullDevice
    do { try p.run() } catch { return error.localizedDescription }
    for _ in 0..<180 { if up() { return nil }; if !p.isRunning && p.terminationStatus != 0 { break }; Thread.sleep(forTimeInterval: 0.25) }
    return up() ? nil : T("까닭은 server.log에 있습니다.", "See server.log for the reason.") + "\n" + log
  }
}

// ---- 웹 화면 한 장
final class Sheet: WKWebView { override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true } }
final class Web: NSObject, WKScriptMessageHandler, WKUIDelegate, WKNavigationDelegate, WKDownloadDelegate {
  let view: Sheet, path: String; var said: (String) -> Void = { _ in }, came: () -> Void = {}, ready = false
  init(_ path: String) {
    let c = WKWebViewConfiguration(), ear = Ear(); self.path = path; c.mediaTypesRequiringUserActionForPlayback = []; c.userContentController.add(ear, name: "taveuni"); view = Sheet(frame: .zero, configuration: c)
    super.init(); ear.web = self; view.uiDelegate = self; view.navigationDelegate = self; view.autoresizingMask = [.width, .height]; view.allowsMagnification = false
  }
  // 화면이 이쪽을 붙들어 놓아주지 않는 일을 막는다
  final class Ear: NSObject, WKScriptMessageHandler { weak var web: Web?; func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { web?.userContentController(c, didReceive: m) } }
  func go() { if let u = URL(string: home + path) { view.load(URLRequest(url: u, cachePolicy: .reloadIgnoringLocalCacheData)) } }
  func run(_ s: String) { view.evaluateJavaScript(s, completionHandler: nil) }
  func hash(_ h: String) { if let d = try? JSONSerialization.data(withJSONObject: [h]) { run("location.hash=\(String(decoding: d, as: UTF8.self))[0]") } }
  func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { if m.frameInfo.isMainFrame, let s = m.body as? String { said(s) } }
  func webView(_ w: WKWebView, didFinish n: WKNavigation!) { ready = true; came() }
  func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in self?.go() } }
  func webViewWebContentProcessDidTerminate(_ w: WKWebView) { go() }
  // 바깥 주소는 쓰는 브라우저로 연다
  func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler done: @escaping (WKNavigationActionPolicy) -> Void) {
    if a.shouldPerformDownload { return done(.download) }; guard let u = a.request.url else { return done(.cancel) }
    if u.absoluteString.hasPrefix(home) || u.scheme == "about" || u.scheme == "blob" || u.scheme == "data" { return done(.allow) }; if a.targetFrame?.isMainFrame ?? true { away(u) }; done(.cancel)
  }
  func away(_ u: URL) { if ["http", "https", "mailto"].contains(u.scheme ?? "") { NSWorkspace.shared.open(u) } }
  func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? { if let u = a.request.url { away(u) }; return nil }
  func webView(_ w: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping ([URL]?) -> Void) { let o = NSOpenPanel(); o.allowsMultipleSelection = p.allowsMultipleSelection; o.canChooseDirectories = p.allowsDirectories; o.begin { done($0 == .OK ? o.urls : nil) } }
  // 이 앱의 화면이 부탁한 마이크만 허락한다. 처음에는 macOS가 한 번 묻는다.
  func webView(_ w: WKWebView, requestMediaCapturePermissionFor o: WKSecurityOrigin, initiatedByFrame f: WKFrameInfo, type: WKMediaCaptureType, decisionHandler done: @escaping (WKPermissionDecision) -> Void) { done(type == .microphone && f.isMainFrame && o.host == "127.0.0.1" ? .grant : .deny) }
  func webView(_ w: WKWebView, navigationAction a: WKNavigationAction, didBecome d: WKDownload) { d.delegate = self }
  func download(_ d: WKDownload, decideDestinationUsing r: URLResponse, suggestedFilename n: String, completionHandler done: @escaping (URL?) -> Void) { let s = NSSavePanel(); s.nameFieldStringValue = n; s.begin { ok in if ok == .OK, let u = s.url { try? FileManager.default.removeItem(at: u); done(u) } else { done(nil) } } }
}

// ---- 창들
final class Panel: NSPanel { override var canBecomeKey: Bool { true } }
func keep(_ k: String, _ p: NSPoint) { UserDefaults.standard.set([Double(p.x), Double(p.y)], forKey: k) }
func kept(_ k: String) -> NSPoint? { guard let a = UserDefaults.standard.array(forKey: k) as? [Double], a.count == 2 else { return nil }; let p = NSPoint(x: a[0], y: a[1]); return NSScreen.screens.contains { $0.frame.insetBy(dx: -4, dy: -4).contains(p) } ? p : nil }
func inside(_ r: NSRect) -> NSPoint { let a = (NSScreen.screens.max { let x = $0.visibleFrame.intersection(r), y = $1.visibleFrame.intersection(r); return x.width * x.height < y.width * y.height } ?? NSScreen.main)?.visibleFrame ?? r; return NSPoint(x: max(a.minX, min(r.minX, a.maxX - r.width)), y: max(a.minY, min(r.minY, a.maxY - r.height))) }

final class Hub: NSObject, NSApplicationDelegate, NSWindowDelegate, UNUserNotificationCenterDelegate, NSPopoverDelegate {
  var view: [String: Any] = [:], over = false, press: NSEvent?, hotNow = "", worn = "glass", hotRef: EventHotKeyRef?, shut = Date.distantPast
  var item: NSStatusItem!, menu = NSMenu(), face: NSWindow?, faceWeb: Web?, pane: Panel?, paneWeb: Web?, span = "", pop: NSPopover?, popWeb: Web?, ball: Ball?
  func text(_ k: String, _ or: String) -> String { (view["words"] as? [String: Any])?[k] as? String ?? or }
  func on(_ k: String) -> Bool { view[k] as? Bool ?? false }
  func str(_ k: String, _ or: String) -> String { view[k] as? String ?? or }

  func applicationDidFinishLaunching(_ n: Notification) {
    item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    if let b = item.button { let i = NSImage(contentsOfFile: res + "/app/public/menu.png"); i?.size = NSSize(width: 18, height: 18); i?.isTemplate = true; b.image = i; b.target = self; b.action = #selector(tapped); b.sendAction(on: [.leftMouseUp, .rightMouseUp]); b.setAccessibilityLabel("Taveuni") }
    bar(); hotkeys(); NSEvent.addLocalMonitorForEvents(matching: .leftMouseDown) { self.press = $0; return $0 }
    if Bundle.main.bundleIdentifier != nil { UNUserNotificationCenter.current().delegate = self }
    NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { _ in if let p = self.pane { p.setFrameOrigin(inside(p.frame)) }; self.ball?.wake() }
    if !args.contains("--quiet") { show("") }
    Thread { self.listen() }.start(); if let t = trial { DispatchQueue.main.asyncAfter(deadline: .now() + 20) { self.shoot(t) } }
  }
  func applicationShouldHandleReopen(_ a: NSApplication, hasVisibleWindows v: Bool) -> Bool { show(""); return false }
  func applicationShouldTerminateAfterLastWindowClosed(_ a: NSApplication) -> Bool { false }
  func applicationShouldTerminate(_ a: NSApplication) -> NSApplication.TerminateReply { if over { return .terminateNow }; send("do=quit"); DispatchQueue.main.asyncAfter(deadline: .now() + 6) { if !self.over { self.send("do=quit") } }; return .terminateCancel }

  // 맨 위 메뉴. 복사와 붙여 넣기 단축키도 여기에 있어야 듣는다.
  func bar() {
    let m = NSMenu(); func sub(_ t: String, _ l: [(String, Selector?, String, NSEvent.ModifierFlags)]) { let i = NSMenuItem(), s = NSMenu(title: t); for (n, a, k, f) in l { if n.isEmpty { s.addItem(.separator()); continue }; let x = NSMenuItem(title: n, action: a, keyEquivalent: k); x.keyEquivalentModifierMask = f; s.addItem(x) }; i.submenu = s; m.addItem(i) }
    let c: NSEvent.ModifierFlags = .command
    sub("Taveuni", [(T("Taveuni 가리기", "Hide Taveuni"), #selector(NSApplication.hide(_:)), "h", c), ("", nil, "", c), (T("Taveuni 끄기", "Quit Taveuni"), #selector(NSApplication.terminate(_:)), "q", c)])
    sub(T("편집", "Edit"), [(T("실행 취소", "Undo"), Selector(("undo:")), "z", c), (T("다시 실행", "Redo"), Selector(("redo:")), "z", [.command, .shift]), ("", nil, "", c), (T("오려두기", "Cut"), #selector(NSText.cut(_:)), "x", c), (T("복사", "Copy"), #selector(NSText.copy(_:)), "c", c), (T("붙여넣기", "Paste"), #selector(NSText.paste(_:)), "v", c), (T("모두 선택", "Select All"), #selector(NSText.selectAll(_:)), "a", c)])
    sub(T("윈도우", "Window"), [(T("최소화", "Minimize"), #selector(NSWindow.performMiniaturize(_:)), "m", c), (T("닫기", "Close"), #selector(NSWindow.performClose(_:)), "w", c), (T("전체 화면", "Full Screen"), #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])]); NSApp.mainMenu = m
  }
  // 메뉴 막대의 아이콘. 누르면 작은 창, 오른쪽 단추로 누르면 메뉴
  @objc func tapped() {
    guard let b = item.button else { return }; let e = NSApp.currentEvent
    if e?.type == .rightMouseUp || e?.modifierFlags.contains(.control) == true { menu.removeAllItems(); add(text("open", T("열기", "Open")), #selector(mOpen)); menu.addItem(.separator()); add(text("widget", T("바탕화면 위젯", "Desktop widget")), #selector(mWidget), on("widget")); add(text("roll", T("바탕화면 캐릭터", "Desktop character")), #selector(mRoll), on("roll")); menu.addItem(.separator()); add(text("quit", T("끄기", "Quit")), #selector(mQuit)); item.menu = menu; b.performClick(nil); item.menu = nil }
    else { drop(b, b.bounds, .minY) }
  }
  func add(_ t: String, _ a: Selector, _ on: Bool = false) { let i = NSMenuItem(title: t, action: a, keyEquivalent: ""); i.target = self; i.state = on ? .on : .off; menu.addItem(i) }
  @objc func mOpen() { show("") }
  @objc func mWidget() { send("set=widget&v=\(on("widget") ? "" : "1")") }
  @objc func mRoll() { send("set=roll&v=\(on("roll") ? "" : "1")") }
  @objc func mQuit() { send("do=quit") }
  func send(_ q: String) { DispatchQueue.global().async { _ = Server.read("shell?" + q, 5) } }

  // 서버에 묻고 기다린다. 서버가 스스로 꺼지면 함께 끝내고, 까닭 없이 사라지면 다시 켠다.
  func listen() {
    if let why = Server.start() { DispatchQueue.main.async { let a = NSAlert(); a.messageText = T("Taveuni를 켜지 못했습니다.", "Taveuni could not start."); a.informativeText = why; a.runModal(); self.leave() }; return }
    DispatchQueue.main.async { self.faceWeb?.go() }; var b = "", n = 0, lost = 0
    while !over {
      guard let d = Server.read("shell?b=\(b)&n=\(n)", 40), let m = try? JSONSerialization.jsonObject(with: d) as? [String: Any], let v = m["view"] as? [String: Any] else { if over { return }; Thread.sleep(forTimeInterval: 1); lost += 1; if lost == 6 { if Server.start() != nil { DispatchQueue.main.async { self.leave() }; return }; DispatchQueue.main.async { self.again() } }; continue }
      lost = 0; b = m["b"] as? String ?? ""; n = m["n"] as? Int ?? 0; let jobs = m["jobs"] as? [[String: Any]] ?? []
      if jobs.contains(where: { $0["do"] as? String == "quit" }) { DispatchQueue.main.async { self.leave() }; return }
      if jobs.contains(where: { $0["do"] as? String == "again" }) { while Server.up() { Thread.sleep(forTimeInterval: 0.3) }; _ = Server.start(); DispatchQueue.main.async { self.again() } }
      DispatchQueue.main.async { self.view = v; self.apply(); for j in jobs { let s = { (k: String) in j[k] as? String ?? "" }; if s("do") == "say" { self.say(s("id"), s("title"), s("text")) }; if s("do") == "open" { self.show(s("at")) } } }
    }
  }
  func again() { faceWeb?.go(); paneWeb?.go(); pop?.close(); pop = nil; popWeb = nil }
  func leave() { over = true; NSApp.terminate(nil) }

  func apply() {
    let floor = str("roof", "desk") != "top"
    if on("widget") { widget(floor) } else { pane?.close(); pane = nil; paneWeb = nil; span = "" }
    if on("roll") { if ball == nil { ball = Ball(self) }; ball?.set(str("look", "g"), str("size", "m"), floor) } else { ball?.end(); ball = nil }
    let k = str("icon", "glass"); if k != worn { worn = k; UserDefaults.standard.set(k, forKey: "icon"); NSApp.applicationIconImage = k == "glass" ? nil : NSImage(contentsOfFile: res + "/app/public/face/\(k)-mac.png") } // 켜져 있는 동안 Dock에 보이는 그림
    hot(str("hot", ""))
  }

  // ---- 앱 창. 제목 막대는 비우고 닫기 단추만 화면 위에 얹는다.
  func show(_ at: String) {
    pop?.close(); NSApp.setActivationPolicy(.regular)
    if face == nil {
      let a = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1280, height: 800), s = NSSize(width: min(1280, a.width * 0.92), height: min(840, a.height * 0.92))
      let w = NSWindow(contentRect: NSRect(x: a.midX - s.width / 2, y: a.midY - s.height / 2, width: s.width, height: s.height), styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
      w.title = "Taveuni"; w.titleVisibility = .hidden; w.titlebarAppearsTransparent = true; w.isReleasedWhenClosed = false; w.minSize = NSSize(width: 440, height: 480); w.backgroundColor = NSColor(red: 0.937, green: 0.937, blue: 0.953, alpha: 1); w.appearance = NSAppearance(named: .aqua); w.delegate = self; w.setFrameAutosaveName("face")
      let web = Web(at.isEmpty ? "" : "#" + at); web.view.frame = w.contentView!.bounds; w.contentView!.addSubview(web.view); web.said = { [weak self] in self?.heard($0, w) }; face = w;
      // 화면이 뜨기 전에는 가운데에 앱의 그림을, 아래에 회사 이름을 둔다
      let b = w.contentView!.bounds, mark = NSImageView(frame: NSRect(x: b.midX - 38, y: b.midY - 38, width: 76, height: 76)); mark.image = NSImage(contentsOfFile: res + "/app/public/face/\(UserDefaults.standard.string(forKey: "icon") ?? "glass").png"); mark.imageScaling = .scaleProportionallyUpOrDown; mark.autoresizingMask = [.minXMargin, .maxXMargin, .minYMargin, .maxYMargin]
      let firm = NSTextField(labelWithString: "Antimeridian"); firm.font = NSFont(name: "PretendardVariable-Medium", size: 13) ?? NSFont(name: "Pretendard-Medium", size: 13) ?? NSFont.systemFont(ofSize: 13, weight: .medium); firm.textColor = NSColor(red: 0.376, green: 0.384, blue: 0.42, alpha: 1); firm.alignment = .center; firm.frame = NSRect(x: 0, y: 26, width: b.width, height: 20); firm.autoresizingMask = [.width, .maxYMargin]
      w.contentView!.addSubview(mark); w.contentView!.addSubview(firm); web.view.alphaValue = 0; web.came = { [weak web, weak mark, weak firm] in web?.view.alphaValue = 1; mark?.removeFromSuperview(); firm?.removeFromSuperview() }
       faceWeb = web; DispatchQueue.global().async { if Server.up() { DispatchQueue.main.async { web.go() } } }
    } else if !at.isEmpty { faceWeb?.hash(at) }
    if face!.isMiniaturized { face!.deminiaturize(nil) }; face!.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true); if let v = faceWeb?.view { face!.makeFirstResponder(v) }
  }
  func windowWillClose(_ n: Notification) { if n.object as? NSWindow === face { face = nil; faceWeb = nil; NSApp.setActivationPolicy(.accessory) } }
  func windowDidMove(_ n: Notification) { if let p = pane, n.object as? NSWindow === p { keep("pane", NSPoint(x: p.frame.minX, y: p.frame.maxY)) } }
  func heard(_ s: String, _ w: NSWindow?) {
    if s.hasPrefix("open:") { show(String(s.dropFirst(5))); return }
    guard let w = w else { return }
    if s.hasPrefix("zoom:"), let z = Double(s.dropFirst(5)), z >= 50, z <= 200 { if w === face { faceWeb?.view.pageZoom = CGFloat(z / 100) }; return }
    if s == "voice" { if w === face, let v = faceWeb?.view { w.makeFirstResponder(v) }; NSApp.sendAction(Selector(("startDictation:")), to: nil, from: nil); return } // 맥의 받아쓰기
    if s == "drag", let e = press { if e.clickCount == 2 && w === face { w.performZoom(nil) } else if NSEvent.pressedMouseButtons & 1 == 1 { w.performDrag(with: e) } }
    if s == "close" { if w === face { w.performClose(nil) } else { pop?.close() } }
    if s.hasPrefix("h:"), let h = Double(s.dropFirst(2)) { if w === pane, span != "l" { let t = w.frame.maxY, k = max(90, min(size().height, h)); w.setFrame(NSRect(x: w.frame.minX, y: t - k, width: w.frame.width, height: k), display: true) } else if let p = pop, w === popWeb?.view.window { p.contentSize = NSSize(width: 340, height: max(160, min(620, h))) } }
  }

  // ---- 바탕화면 위젯
  func size() -> NSSize { span == "s" ? NSSize(width: 290, height: 360) : span == "l" ? NSSize(width: 960, height: 660) : NSSize(width: 330, height: 640) }
  func widget(_ floor: Bool) {
    let next = str("span", "m"), fresh = pane == nil
    if fresh {
      let p = Panel(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false); p.isOpaque = false; p.backgroundColor = .clear; p.hasShadow = true; p.hidesOnDeactivate = false; p.isReleasedWhenClosed = false; p.appearance = NSAppearance(named: .aqua); p.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle]; p.delegate = self
      let v = p.contentView!, web = Web("widget"); v.wantsLayer = true; v.layer?.cornerRadius = 18; v.layer?.masksToBounds = true; v.layer?.backgroundColor = .white; web.view.frame = v.bounds; v.addSubview(web.view); web.said = { [weak self] in self?.heard($0, p) }; web.go(); pane = p; paneWeb = web
    }
    guard let p = pane else { return }
    if span != next { span = next; let s = size(), a = NSScreen.main?.visibleFrame ?? .zero, top = fresh ? kept("pane") ?? NSPoint(x: a.maxX - s.width - 24, y: a.maxY - 24) : NSPoint(x: p.frame.minX, y: p.frame.maxY), r = NSRect(x: top.x, y: top.y - s.height, width: s.width, height: s.height); p.setFrame(NSRect(origin: inside(r), size: s), display: true) }
    p.level = floor ? NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopIconWindow)) + 1) : .floating; p.alphaValue = CGFloat(view["glass"] as? Int ?? 100) / 100; if fresh { p.orderFrontRegardless() }
  }

  // ---- 메뉴 막대나 구슬을 누르면 뜨는 작은 창
  func drop(_ v: NSView, _ r: NSRect, _ edge: NSRectEdge) {
    if let p = pop, p.isShown { p.performClose(nil); return }; if Date().timeIntervalSince(shut) < 0.25 { return }
    if pop == nil { let web = Web("widget?pop"), c = NSViewController(); web.view.frame = NSRect(x: 0, y: 0, width: 340, height: 520); c.view = web.view; let p = NSPopover(); p.contentViewController = c; p.contentSize = web.view.frame.size; p.behavior = .transient; p.appearance = NSAppearance(named: .aqua); p.delegate = self; web.said = { [weak self] in if $0 != "drag" { self?.heard($0, self?.popWeb?.view.window) } }; web.go(); pop = p; popWeb = web } else { popWeb?.hash("now") }
    pop!.show(relativeTo: r, of: v, preferredEdge: edge); NSApp.activate(ignoringOtherApps: true); popWeb?.view.window?.makeKey()
  }
  func popoverDidClose(_ n: Notification) { shut = Date() }

  // ---- 알림
  static func place(_ id: String) -> String { id.hasPrefix("room ") ? "room-" + id.dropFirst(5) : ["cal": "cal", "desk": "todo", "update": "set", "": ""][id] ?? "keep" }
  func say(_ id: String, _ title: String, _ body: String) {
    let c = UNUserNotificationCenter.current()
    c.requestAuthorization(options: [.alert, .sound]) { ok, _ in
      if ok { let n = UNMutableNotificationContent(); n.title = title; n.body = body; n.userInfo = ["id": id]; c.add(UNNotificationRequest(identifier: UUID().uuidString, content: n, trigger: nil)); return }
      let p = Process(); p.executableURL = URL(fileURLWithPath: "/usr/bin/osascript"); p.arguments = ["-l", "JavaScript", "-e", "function run(a) { const x = Application.currentApplication(); x.includeStandardAdditions = true; x.displayNotification(a[1], { withTitle: a[0] }); }", title, body]; try? p.run()
    }
  }
  func userNotificationCenter(_ c: UNUserNotificationCenter, willPresent n: UNNotification, withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) { done([.banner, .list]) }
  func userNotificationCenter(_ c: UNUserNotificationCenter, didReceive r: UNNotificationResponse, withCompletionHandler done: @escaping () -> Void) { let id = r.notification.request.content.userInfo["id"] as? String ?? ""; DispatchQueue.main.async { self.show(Hub.place(id)) }; done() }

  // ---- 단축키
  func hotkeys() { var k = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed)); InstallEventHandler(GetApplicationEventTarget(), { _, _, _ in DispatchQueue.main.async { hub.show("find") }; return noErr }, 1, &k, nil, nil) }
  func hot(_ k: String) {
    if k == hotNow { return }; hotNow = k; if let r = hotRef { UnregisterEventHotKey(r); hotRef = nil }; if k.isEmpty { return }
    let m = (k.contains("alt") ? optionKey : 0) | (k.contains("ctrl") ? controlKey : 0) | (k.contains("shift") ? shiftKey : 0); RegisterEventHotKey(UInt32(kVK_Space), UInt32(m), EventHotKeyID(signature: 0x54415645, id: 1), GetApplicationEventTarget(), 0, &hotRef)
  }

  // ---- 시험. 창들을 그림으로 남긴다.
  func shoot(_ to: String) {
    var left = 0; func done() { left -= 1; if left == 0 { print("shot"); send("do=quit"); DispatchQueue.main.asyncAfter(deadline: .now() + 4) { exit(0) } } }
    func save(_ i: NSImage?, _ n: String) { if let t = i?.tiffRepresentation, let b = NSBitmapImageRep(data: t)?.representation(using: .png, properties: [:]) { try? b.write(to: URL(fileURLWithPath: to + "/" + n + ".png")) } else { print("no picture: " + n) } }
    if let b = item.button { drop(b, b.bounds, .minY) }
    DispatchQueue.main.asyncAfter(deadline: .now() + 5) {
      print("face \(self.face?.frame ?? .zero) pane \(self.pane?.frame ?? .zero) level \(self.pane?.level.rawValue ?? 0) ball \(self.ball?.panel.frame ?? .zero) pop \(self.pop?.isShown ?? false)")
      if let b = self.ball { save(b.picture(), "ball") }
      for (w, n) in [(self.faceWeb, "face"), (self.paneWeb, "pane"), (self.popWeb, "pop")] { if let w = w { left += 1; w.view.takeSnapshot(with: nil) { i, _ in save(i, n); done() } } else { print("no window: " + n) } }
    }
  }
}

// ---- 바탕화면을 굴러다니는 구슬. 쉬고 있을 때는 그리지 않는다. 움직임은 win.cs와 같고 위아래만 뒤집혀 있다.
final class Ball {
  final class Skin: NSView {
    weak var ball: Ball?; override func draw(_ r: NSRect) { ball?.paint() }; override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
    override func mouseDown(with e: NSEvent) { ball?.grab() }; override func mouseDragged(with e: NSEvent) { ball?.pull() }; override func mouseUp(with e: NSEvent) { ball?.drop() }; override func rightMouseUp(with e: NSEvent) { hub.show("") }
  }
  unowned let hub1: Hub; let panel: Panel, skin = Skin(); var run: Timer?, rest: Timer?, pics: [CGImage] = [], look = "", size = "", seated = false
  var R = 37.0, x = 0.0, y = 0.0, vx = 0.0, vy = 0.0, turn = 0.0, squash = 1.0, vs = 0.0, last = 0.0, next = 0.0, blink = -9.0, gx = 0.0, gy = 0.0, grabbed = false, dragged = false, down = NSPoint.zero, path: [(Double, Double, Double)] = []
  var glass: Bool { look != "t" }
  var now: Double { ProcessInfo.processInfo.systemUptime }
  var W: Double { (R * 2.9).rounded(.up) }
  var area: NSRect { (NSScreen.screens.first { $0.frame.minX <= x && x < $0.frame.maxX && $0.frame.minY <= y && y <= $0.frame.maxY } ?? NSScreen.main)?.visibleFrame ?? .zero }
  init(_ h: Hub) { hub1 = h; panel = Panel(contentRect: NSRect(x: 0, y: 0, width: 10, height: 10), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false); panel.isOpaque = false; panel.backgroundColor = .clear; panel.hasShadow = false; panel.hidesOnDeactivate = false; panel.isReleasedWhenClosed = false; panel.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle]; skin.ball = self; panel.contentView = skin }
  func end() { run?.invalidate(); rest?.invalidate(); panel.close() }
  func set(_ look: String, _ size: String, _ floor: Bool) {
    if look != self.look || size != self.size {
      self.look = look; self.size = size; R = size == "s" ? 26 : size == "l" ? 52 : 37; pics = []
      if let i = NSImage(contentsOfFile: res + "/app/shell/" + (glass ? "marble.png" : "mochi.png"))?.cgImage(forProposedRect: nil, context: nil, hints: nil) { let c = glass ? 6 : 1, w = i.width / c, h = i.height / c; for n in 0..<(c * c) { if let p = i.cropping(to: CGRect(x: n % c * w, y: n / c * h, width: w, height: h)) { pics.append(p) } } }
      if !seated { let a = NSScreen.main?.visibleFrame ?? .zero; x = kept("ball").map { Double($0.x) } ?? a.maxX - 220; y = Double(a.minY) + R * 7; seated = true }
    }
    panel.level = floor ? NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopIconWindow)) + 2) : .floating; panel.orderFrontRegardless()
    if rest == nil { rest = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in self?.idle() } }; wake()
  }
  func wake() { if run != nil || pics.isEmpty { return }; last = now; let t = Timer(timeInterval: 1 / 60, repeats: true) { [weak self] _ in self?.step() }; RunLoop.main.add(t, forMode: .common); run = t }
  func idle() { if run != nil { return }; if next == 0 { next = now + 20 + Double.random(in: 0..<50) }; if now > next { next = 0; push() } else if Int.random(in: 0..<5) == 0 { blink = now; wake() } }
  func push() { let a = area, to = x < a.minX + a.width * 0.2 ? 1.0 : x > a.maxX - a.width * 0.2 ? -1.0 : Bool.random() ? 1.0 : -1.0; vx = to * Double.random(in: 220..<740); if !glass { vy = Double.random(in: 380..<540); vx *= 0.5 }; wake() }

  func step() {
    let t = now, dt = min(0.04, t - last), a = area, ground = Double(a.minY) + R; last = t; var off = 0.0, low = false
    if grabbed { let p = NSEvent.mouseLocation; vx = (Double(p.x) + gx - x) / max(dt, 0.004); x = Double(p.x) + gx; y = max(Double(p.y) + gy, ground); if glass { turn += vx * dt / R * 0.5 }; path.append((t, x, y)); while path.count > 1 && t - path[0].0 > 0.09 { path.removeFirst() } }
    else {
      vy -= 2600 * dt; x += vx * dt; y += vy * dt
      if y <= ground { y = ground; low = true; if vy < -160 { vs -= min(7, -vy / 170); vy *= glass ? -0.42 : -0.22; if !glass { vx *= 0.55 } } else { vy = 0 }; vx *= exp(-(glass ? 0.85 : 7) * dt) }
      if x < a.minX + R && !beside(-1) { x = a.minX + R; vx = abs(vx) * 0.55 }; if x > a.maxX - R && !beside(1) { x = a.maxX - R; vx = -abs(vx) * 0.55 }
      if glass { if low && abs(vx) < 70 { let o = turn - (turn / (2 * .pi)).rounded() * 2 * .pi; vx += (-o * R * 9 - vx * 2.2) * dt; off = abs(o) }; turn += vx * dt / R }
    }
    vs += ((1 - squash) * (glass ? 900 : 210) - vs * (glass ? 26 : 9)) * dt; squash = max(0.6, min(1.3, squash + vs * dt)); place()
    if !grabbed && low && vy == 0 && off < 0.02 && abs(vx) < 5 && abs(1 - squash) < 0.006 && abs(vs) < 0.05 && t - blink > 0.22 { if glass { turn = 0 }; vx = 0; squash = 1; place(); run?.invalidate(); run = nil; keep("ball", NSPoint(x: x, y: Double(a.minY))) }
  }
  func beside(_ side: Double) -> Bool { let a = area, p = NSPoint(x: side < 0 ? a.minX - R - 2 : a.maxX + R + 2, y: a.minY + 10); return NSScreen.screens.contains { $0.visibleFrame.contains(p) && abs($0.visibleFrame.minY - a.minY) < 4 } }
  func place() { let w = W; panel.setFrame(NSRect(x: x - w / 2, y: y - R * 1.22, width: w, height: w), display: false); skin.needsDisplay = true }
  func picture() -> NSImage? { guard let b = skin.bitmapImageRepForCachingDisplay(in: skin.bounds) else { return nil }; skin.cacheDisplay(in: skin.bounds, to: b); let i = NSImage(size: skin.bounds.size); i.addRepresentation(b); return i }

  func paint() {
    guard let g = NSGraphicsContext.current?.cgContext, !pics.isEmpty else { return }; let w = W, cx = w / 2, foot = R * 0.22, up = max(0, y - R - Double(area.minY)), near = max(0, 1 - up / (R * 3)); g.interpolationQuality = .high
    if near > 0 { for i in 0..<7 { let rx = R * (0.94 - Double(i) * 0.11), ry = R * (0.17 - Double(i) * 0.02); g.setFillColor(CGColor(red: 0.08, green: 0.09, blue: 0.13, alpha: 0.043 * near)); g.fillEllipse(in: CGRect(x: cx - rx, y: foot - ry, width: rx * 2, height: ry * 2)) } }
    g.translateBy(x: cx, y: foot); g.scaleBy(x: 2 - squash, y: squash)
    if glass { g.translateBy(x: 0, y: R); var deg = (turn * 180 / .pi).truncatingRemainder(dividingBy: 360); if deg < 0 { deg += 360 }; let k = (deg / 10).rounded(); g.saveGState(); g.rotate(by: -(deg - k * 10) * .pi / 180); g.draw(pics[Int(k) % pics.count], in: CGRect(x: -R - 1, y: -R - 1, width: R * 2 + 2, height: R * 2 + 2)); g.restoreGState(); g.rotate(by: -deg * .pi / 180); eyes(g, R * 0.25, R * -0.146, R * 0.115, R * 0.16) }
    else { let d = R * 2 + 2, h = d * Double(pics[0].height) / Double(pics[0].width); g.draw(pics[0], in: CGRect(x: -d / 2, y: 0, width: d, height: h)); eyes(g, d * 0.1197, h * 0.445, d * 0.0551, d * 0.0767) }
  }
  func eyes(_ g: CGContext, _ gap: Double, _ y0: Double, _ rx: Double, _ ry: Double) {
    let k = now - blink, shut = k >= 0 && k < 0.2 ? abs(k - 0.1) / 0.1 : 1, p = NSEvent.mouseLocation, dx = Double(p.x) - x, dy = Double(p.y) - y, far = max(1, (dx * dx + dy * dy).squareRoot()); var lx = 0.0, ly = 0.0; if far < 600 && abs(vx) < 30 { lx = dx / far * rx * 0.5; ly = dy / far * rx * 0.4 }
    for s in [-1.0, 1.0] { let h = max(rx * 0.16, ry * shut), ex = s * gap + lx, ey = y0 + ly; g.setFillColor(CGColor(red: 0.043, green: 0.039, blue: 0.051, alpha: 1)); g.fillEllipse(in: CGRect(x: ex - rx, y: ey - h, width: rx * 2, height: h * 2)); if shut > 0.6 { g.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 0.8)); g.fillEllipse(in: CGRect(x: ex + rx * 0.1, y: ey + h * 0.62 - rx * 0.52, width: rx * 0.52, height: rx * 0.52)) } }
  }
  func grab() { let p = NSEvent.mouseLocation; grabbed = true; dragged = false; down = p; gx = x - Double(p.x); gy = y - Double(p.y); path = []; wake() }
  func pull() { let p = NSEvent.mouseLocation; if abs(p.x - down.x) + abs(p.y - down.y) > 6 { dragged = true } }
  func drop() {
    if !grabbed { return }; grabbed = false; vx = 0; vy = 0; next = 0
    if !dragged { vs = -3.2; hub1.drop(skin, NSRect(x: W / 2 - R, y: R * 0.22, width: R * 2, height: R * 2), .maxY) } else if path.count > 1 { let p = path[0], k = max(0.02, now - p.0), most = 3200.0; vx = max(-most, min(most, (x - p.1) / k)); vy = max(-most, min(most, (y - p.2) / k)) }; wake()
  }
}

if quiet { exit(Server.start() == nil ? 0 : 1) }
let hub = Hub(), app = NSApplication.shared
app.setActivationPolicy(.accessory); app.delegate = hub; app.run()
