(() => {
  const app = window.parent;
  if (app === window) return;
  const say = m => app.postMessage({ room: m }, '*');
  let on = false, last, held;
  const box = document.createElement('div');
  const base = 'all:initial;position:fixed;pointer-events:none;z-index:2147483647;border-radius:4px;outline:2px solid #bf3617;outline-offset:3px;background:rgb(191 54 23 / .06);transition:left .12s,top .12s,width .12s,height .12s';
  box.style.cssText = base + ';display:none';
  document.documentElement.append(box);
  const put = el => { const r = el.getBoundingClientRect(); box.style.cssText = `${base};left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`; };
  const hide = () => { last = held = null; box.style.display = 'none'; };
  const KIND = { h1: '제목', h2: '제목', h3: '제목', p: '문장', img: '그림', svg: '그림', a: '링크', button: '버튼', nav: '메뉴', header: '위쪽', footer: '아래쪽', main: '본문', strong: '글자', span: '글자', li: '항목', figure: '그림', figcaption: '설명' };
  const pathOf = el => { const out = []; for (let e = el; e && e !== document.body && out.length < 4; e = e.parentElement) out.unshift(e.localName + (e.id ? '#' + e.id : '') + [...e.classList].slice(0, 2).map(c => '.' + c).join('')); return out.join(' > ') || 'body'; };
  addEventListener('message', e => {
    if (e.source !== app || !e.data?.room) return;
    if ('point' in e.data.room) { on = e.data.room.point; document.documentElement.style.cursor = on ? 'crosshair' : ''; if (!on) hide(); }
    if (e.data.room.free) hide();
    if ('scroll' in e.data.room) scrollTo(0, e.data.room.scroll);
  });
  addEventListener('mousemove', e => { if (on && !held && e.target !== last && e.target.nodeType === 1) put(last = e.target); }, true);
  document.addEventListener('mouseleave', () => { if (!held) hide(); });
  addEventListener('click', e => {
    if (!on) { if (e.target.closest?.('a[href]')?.getAttribute('href')?.match(/^(https?:|\/\/)/)) e.preventDefault(); return; }
    e.preventDefault(); e.stopImmediatePropagation();
    const el = held = e.target, text = (el.alt || el.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 80);
    put(el);
    say({ picked: { path: pathOf(el), text, label: (text ? `“${text.slice(0, 18)}${text.length > 18 ? '…' : ''}” ` : '') + (KIND[el.localName] ?? '부분'), x: e.clientX, y: e.clientY } });
  }, true);
  addEventListener('scroll', () => { if (held) put(held); say({ scroll: scrollY }); }, { passive: true });
  addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); say({ find: true }); } });
  say({ ready: true });
})();
