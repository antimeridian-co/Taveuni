// 내려받을 파일을 만든다. node build/pack.mjs win-x64 | mac-arm64 | mac-x64
// 결과는 out 폴더에 쌓인다. 윈도우 파일은 윈도우에서, 맥 파일은 맥에서 만든다.
// --node=<경로>를 주면 Node를 내려받지 않고 그 파일을 넣는다.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { csc, face, tools } from './win-tools.mjs';

const NODE = 'v22.20.0', NAME = 'Taveuni';
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))), here = path.join(root, 'build'), out = path.join(root, 'out');
const target = process.argv[2], [os, arch] = String(target).split('-'), { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
if (!['win-x64', 'mac-arm64', 'mac-x64'].includes(target)) { console.error('win-x64, mac-arm64, mac-x64 가운데 하나를 적으세요.'); process.exit(1); }
const given = process.argv.find(a => a.startsWith('--node='))?.slice(7), file = more => path.join(out, `Taveuni-${os === 'win' ? 'windows-x64' : `mac-${arch === 'x64' ? 'x86_64' : arch}`}${more}`); // 이름에 버전을 넣지 않아야 늘 같은 주소로 받는다
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'] });
const stage = path.join(out, target);
fs.rmSync(stage, { recursive: true, force: true });
fs.mkdirSync(stage, { recursive: true });

// 앱에 넣는 것만 고른다. 대화와 설정이 든 data, rooms는 넣지 않는다.
const FILES = ['server.js', 'core', 'cal', 'engines', 'watch', 'care', 'shell', 'public', 'package.json', 'package-lock.json', 'LICENSE', 'node_modules/ws', 'node_modules/zod'];
function put(to) {
  const skip = /[\\/]zod[\\/]src([\\/]|$)|\.d\.[cm]?ts$|\.map$|\.(cs|swift|exe)$/; // 실행에 쓰지 않는 파일
  for (const f of FILES) fs.cpSync(path.join(root, f), path.join(to, f), { recursive: true, filter: x => !skip.test(x) });
}

// Node는 nodejs.org에서 받고, 함께 올라온 지문과 맞는지 본다.
async function get(name) {
  const base = `https://nodejs.org/dist/${NODE}/`, [sums, body] = await Promise.all([fetch(`${base}SHASUMS256.txt`).then(r => r.text()), fetch(base + name).then(async r => { if (!r.ok) throw new Error(`${name}: ${r.status}`); return Buffer.from(await r.arrayBuffer()); })]);
  const want = sums.split('\n').map(l => l.trim().split(/\s+/)).find(([, n]) => n === name)?.[0];
  if (createHash('sha256').update(body).digest('hex') !== want) throw new Error(`${name}: 지문이 다르다`);
  return body;
}
async function node(to) {
  if (given) return fs.copyFileSync(given, to);
  const license = await fetch(`https://raw.githubusercontent.com/nodejs/node/${NODE}/LICENSE`).then(r => r.text());
  fs.writeFileSync(path.join(path.dirname(to), 'node-LICENSE.txt'), license);
  if (os === 'win') return fs.writeFileSync(to, await get('win-x64/node.exe'));
  const dir = `node-${NODE}-darwin-${arch}`, tar = path.join(out, `${dir}.tar.gz`);
  fs.writeFileSync(tar, await get(`${dir}.tar.gz`));
  run('tar', '-xzf', tar, '-C', out, `${dir}/bin/node`);
  fs.copyFileSync(path.join(out, dir, 'bin/node'), to);
  fs.chmodSync(to, 0o755);
}

if (os === 'win') {
  const app = path.join(stage, NAME);
  put(path.join(app, 'app'));
  await node(path.join(app, 'node.exe'));
  tools(path.join(app, 'app'));
  face(path.join(app, `${NAME}.exe`));
  fs.rmSync(file('.zip'), { force: true });
  run('C:/Windows/System32/tar.exe', '-a', '-cf', file('.zip'), '-C', stage, NAME);
  csc(file('-setup.exe'), path.join(here, 'win-setup.cs'), '/target:winexe', `/win32icon:${path.join(here, 'icon.ico')}`, '/r:System.Core.dll', '/r:Microsoft.CSharp.dll', '/r:System.Windows.Forms.dll', '/r:System.IO.Compression.dll', '/r:System.IO.Compression.FileSystem.dll', `/resource:${file('.zip')},app.zip`);
} else {
  const app = path.join(stage, `${NAME}.app`), inside = path.join(app, 'Contents');
  put(path.join(inside, 'Resources/app'));
  await node(path.join(inside, 'Resources/node'));
  fs.copyFileSync(path.join(here, 'icon.icns'), path.join(inside, 'Resources/icon.icns'));
  fs.mkdirSync(path.join(inside, 'MacOS'));
  run('swiftc', '-O', '-swift-version', '5', '-target', `${arch === 'x64' ? 'x86_64' : 'arm64'}-apple-macosx13.5`, path.join(root, 'shell/mac.swift'), '-o', path.join(inside, 'MacOS', NAME));
  const why = (read, send, hear) => ({ ...Object.fromEntries(['Desktop', 'Documents', 'Downloads'].map(k => [`NS${k}FolderUsageDescription`, read])), NSAppleEventsUsageDescription: send, NSMicrophoneUsageDescription: hear });
  fs.mkdirSync(path.join(inside, 'Resources/en.lproj')); // 권한을 물을 때 맥이 보이는 까닭
  const asks = {
    ko: ['폴더 크기를 재고, 연결한 프로젝트의 파일을 읽습니다.', '고른 프로그램을 끄고 파일을 휴지통으로 보냅니다.', '말소리를 녹음해 고른 AI로 보내고 글자로 바꿉니다.'],
    ja: ['フォルダのサイズを測り、接続したプロジェクトのファイルを読み込みます。', '選んだアプリを終了し、ファイルをゴミ箱に移動します。', '音声を録音し、選んだAIに送って文字にします。'],
    'zh-Hans': ['计算文件夹大小，并读取已连接项目中的文件。', '退出你选择的 App，并将文件移到废纸篓。', '录下语音，发送给所选 AI 并转换为文字。'],
    es: ['Mide el tamaño de las carpetas y lee los archivos de los proyectos que conectas.', 'Cierra las apps que eliges y mueve archivos a la papelera.', 'Graba tu voz y la envía a la IA elegida para convertirla en texto.'],
    fr: ['Mesure la taille des dossiers et lit les fichiers des projets connectés.', 'Quitte les apps choisies et place des fichiers dans la corbeille.', 'Enregistre votre voix et l’envoie à l’IA choisie pour la transcrire.'],
    de: ['Misst Ordnergrößen und liest Dateien in verbundenen Projekten.', 'Beendet ausgewählte Apps und legt Dateien in den Papierkorb.', 'Nimmt Ihre Stimme auf und sendet sie an die gewählte KI, um sie in Text umzuwandeln.'],
    'pt-BR': ['Mede o tamanho das pastas e lê arquivos dos projetos conectados.', 'Encerra os apps escolhidos e move arquivos para o Lixo.', 'Grava sua voz e envia à IA escolhida para transformar em texto.'],
  };
  for (const [l, a] of Object.entries(asks)) { fs.mkdirSync(path.join(inside, `Resources/${l}.lproj`)); fs.writeFileSync(path.join(inside, `Resources/${l}.lproj/InfoPlist.strings`), Object.entries(why(...a)).map(([k, v]) => `"${k}" = "${v}";\n`).join('')); }
  const list = { CFBundleName: 'Taveuni', CFBundleDisplayName: 'Taveuni', CFBundleIdentifier: 'io.github.kwanuph.taveuni', CFBundleVersion: version, CFBundleShortVersionString: version, CFBundlePackageType: 'APPL', CFBundleExecutable: NAME, CFBundleIconFile: 'icon', CFBundleDevelopmentRegion: 'en', LSMinimumSystemVersion: '13.5', ...why('Measures folder sizes and reads files in projects you connect.', 'Quits the apps you choose and moves files to the Trash.', 'Records your voice and sends it to the AI you choose to turn it into text.') };
  fs.writeFileSync(path.join(inside, 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict>\n${Object.entries(list).map(([k, v]) => `<key>${k}</key><string>${v}</string>`).join('\n')}\n<key>LSUIElement</key><true/>\n<key>NSHighResolutionCapable</key><true/>\n</dict></plist>\n`);
  if (process.platform === 'darwin') {
    for (const f of ['.zip', '.dmg']) fs.rmSync(file(f), { force: true });
    const zip = () => run('ditto', '-c', '-k', '--keepParent', app, file('.zip')), id = process.env.APPLE_SIGN; // 개발자 인증서가 있으면 그것으로 서명하고 애플의 확인을 받는다. 그래야 처음 열 때 막히지 않는다.
    if (id) {
      const jit = path.join(out, 'node.plist'), sign = (...a) => run('codesign', '--force', '--timestamp', '--options', 'runtime', '--sign', id, ...a);
      fs.writeFileSync(jit, '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict><key>com.apple.security.cs.allow-jit</key><true/><key>com.apple.security.cs.allow-unsigned-executable-memory</key><true/></dict></plist>\n');
      sign('--entitlements', jit, path.join(inside, 'Resources/node')); const ear = path.join(out, 'app.plist'); fs.writeFileSync(ear, fs.readFileSync(jit, 'utf8').replace(/<dict>.*<\/dict>/, '<dict><key>com.apple.security.device.audio-input</key><true/></dict>')); sign('--entitlements', ear, app); zip();
      run('xcrun', 'notarytool', 'submit', file('.zip'), '--wait', '--key', process.env.APPLE_KEY, '--key-id', process.env.APPLE_KEY_ID, '--issuer', process.env.APPLE_ISSUER);
      run('xcrun', 'stapler', 'staple', app); fs.rmSync(file('.zip'));
    } else run('codesign', '--force', '--deep', '--sign', '-', app);
    zip();
    fs.symlinkSync('/Applications', path.join(stage, 'Applications'));
    for (let n = 1; ; n++) try { run('hdiutil', 'create', '-volname', 'Taveuni', '-srcfolder', stage, '-ov', '-format', 'UDZO', file('.dmg')); break; } catch (e) { if (n === 5) throw e; await new Promise(r => setTimeout(r, 4000)); } // 맥이 폴더를 훑는 중이면 바쁘다며 실패한다
  }
}
for (const f of fs.readdirSync(out).filter(f => f.startsWith('Taveuni-'))) console.log(f, `${(fs.statSync(path.join(out, f)).size / 1e6).toFixed(1)}MB`);
