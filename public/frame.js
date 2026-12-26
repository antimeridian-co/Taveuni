// 앱 창(win.cs, mac.swift) 안에서 열렸을 때 창과 주고받는 말. 브라우저에서 열면 아무 일도 하지 않는다.
const win = window.chrome?.webview, mac = window.webkit?.messageHandlers?.taveuni;
export const inApp = !!(win || mac), onMac = !!mac;
if (!/Mac|iP/.test(navigator.platform)) document.documentElement.classList.add('bars');
export const tell = s => { if (win) win.postMessage(s); else mac?.postMessage(s); };
export const hear = f => { if (win) win.addEventListener('message', e => f(e.data)); else if (mac) window.heard = f; };

// 맨 위 띠의 빈 곳을 누르고 끌면 창을 옮긴다. 끌기가 시작되면 click이 오지 않으므로, 열린 메뉴가 닫히게 먼저 알린다.
export function drag(where) {
  if (!inApp) return;
  addEventListener('pointerdown', e => {
    if (e.button || !e.target.closest?.(where) || e.target.closest('button,a,input,textarea,select,summary,label,[role=button],[draggable=true],ai-figure,dialog,[role=dialog]')) return;
    e.preventDefault(); document.activeElement?.blur(); e.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); tell('drag');
  });
}
if (inApp) addEventListener('contextmenu', e => { if (!e.target.closest?.('input,textarea') && !String(getSelection())) e.preventDefault(); });
