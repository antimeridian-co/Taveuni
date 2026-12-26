// 윈도우에서 창을 맡는 프로그램(Taveuni.exe)과 컴퓨터를 재고 돌보는 두 프로그램을 만든다. npm start 전에 저절로 돌고, 이미 있으면 넘어간다.
// 윈도우에 들어 있는 컴파일러를 쓰므로 따로 설치할 것이 없다.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.dirname(here);
export const csc = (to, from, ...more) => execFileSync('C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe', ['/nologo', '/optimize', '/codepage:65001', `/out:${path.normalize(to)}`, ...more, ...[from].flat().map(f => path.normalize(f))], { stdio: ['ignore', 'inherit', 'inherit'] });
export const face = to => csc(to, ['win', 'web'].map(f => path.join(root, `shell/${f}.cs`)), '/platform:x64', '/target:winexe', `/win32icon:${path.join(here, 'icon.ico')}`, ...['System.Windows.Forms', 'System.Drawing', 'System.Core', 'System.Web.Extensions', 'Microsoft.CSharp'].map(r => `/r:${r}.dll`));
export function tools(to = root) {
  csc(path.join(to, 'watch/meter.exe'), path.join(root, 'watch/meter.cs'));
  csc(path.join(to, 'care/care.exe'), ['care', 'find', 'sys', 'use'].map(f => path.join(root, `care/${f}.cs`)), '/platform:x64', '/unsafe', '/target:winexe', `/win32icon:${path.join(here, 'icon.ico')}`, ...['System.Windows.Forms', 'System.Drawing', 'System.Management', 'Microsoft.CSharp', 'System.Core', 'System.ServiceProcess'].map(r => `/r:${r}.dll`));
}
const old = (exe, ...cs) => { try { return cs.some(f => fs.statSync(path.join(root, exe)).mtimeMs < fs.statSync(path.join(root, f)).mtimeMs); } catch { return true; } };
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href && process.platform === 'win32' && (old('watch/meter.exe', 'watch/meter.cs') || old('care/care.exe', 'care/care.cs', 'care/find.cs', 'care/sys.cs', 'care/use.cs') || old('shell/Taveuni.exe', 'shell/win.cs', 'shell/web.cs', 'build/icon.ico'))) try { tools(); face(path.join(root, 'shell/Taveuni.exe')); } catch (e) { console.error(`자원과 관리 화면을 준비하지 못했습니다. 나머지는 쓸 수 있습니다.\n${e.message}`); }
