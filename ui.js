/* Eagles & Hexes: drawing and play. Rules live in engine.js, scenarios in battles.js. */
{
'use strict';
const $ = id => document.getElementById(id), E = Eng, esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const HS = 44;                                             // hex side in map pixels
const NAT = {F:['#2a51b3','#fff','French'],I:['#2f8468','#fff','Italian'],P:['#a32f5e','#fff','Polish'],S:['#878b68','#fff','Saxon'],Y:['#79b0d8','#101c2e','Bavarian'],W:['#6e7f97','#fff','German'],A:['#f1ecdd','#1c1c1c','Austrian'],R:['#3a6b3c','#fff','Russian'],P2:['#363c4e','#fff','Prussian'],B:['#ba302a','#fff','British and Hanoverian'],N:['#df8527','#1c1206','Netherlands'],V:['#e6c23c','#1c1c1c','Swedish']};
const LS = {get(k){ try { return JSON.parse(localStorage.getItem('eagles-'+k)); } catch { return null; } }, set(k, v){ try { localStorage.setItem('eagles-'+k, JSON.stringify(v)); return true; } catch { return false; } }};
let G = null, human = [true, false], ui = {}, pick = {b:BATTLES[0], s:BATTLES[0].scenarios[0]}, busy = false, token = 0;
const view = {x:0, y:0, z:1};

/* ---------- map art ---------- */
const rng = s => () => { s = (s*16807+7) % 2147483647; return s/2147483647; };
function hexPath(c, m, h, k, r = 1) { const x = m.cx(h)*k, y = m.cy(h)*k, S = m.S*k*r; c.moveTo(x+S, y); for (let i = 1; i < 6; i++) c.lineTo(x+S*Math.cos(Math.PI/3*i), y+S*Math.sin(Math.PI/3*i)); c.closePath(); }
// shaded relief and contour lines from the measured height of every hex
function relief(c, m, k, W, H, step) {
  const q = 3, w = Math.ceil(W/q), h = Math.ceil(H/q), F = new Float32Array(w*h), S = m.S*k, s2 = 2*(S*.78)**2, lo = Math.min(...m.el), hi = Math.max(...m.el);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const px = x*q, py = y*q, c0 = Math.max(0, Math.min(m.cols-1, Math.round((px-S)/(1.5*S)))), r0 = Math.max(0, Math.min(m.rows-1, Math.round(py/(S*Math.sqrt(3))-.5-(c0&1)/2))); let a = 0, b = 0;
    for (let dc = -2; dc <= 2; dc++) for (let dr = -2; dr <= 2; dr++) { const cc = c0+dc, rr = r0+dr; if (cc < 0 || rr < 0 || cc >= m.cols || rr >= m.rows) continue; const i = rr*m.cols+cc, g = Math.exp(-((m.cx(i)*k-px)**2+(m.cy(i)*k-py)**2)/s2); a += g*m.el[i]; b += g; } F[y*w+x] = a/b; }
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x2 = cv.getContext('2d'), im = x2.createImageData(w, h), d = im.data, low = [226,226,190], mid = [219,205,154], top = [196,163,107], ex = 2.2/(step/10);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y*w+x, f = F[i], t = (f-lo)/Math.max(hi-lo, 25), A = t < .5 ? low : mid, B = t < .5 ? mid : top, u = t < .5 ? t*2 : t*2-1, gx = (F[y*w+Math.min(w-1, x+1)]-F[y*w+Math.max(0, x-1)])*ex, gy = (F[Math.min(h-1, y+1)*w+x]-F[Math.max(0, y-1)*w+x])*ex; let sh = Math.max(-46, Math.min(26, (gx+gy)*16*-1)); sh = -sh > 0 ? Math.min(26, -sh) : Math.max(-46, -sh);
    const n = Math.floor(f/step), line = x < w-1 && Math.floor(F[i+1]/step) !== n || y < h-1 && Math.floor(F[i+w]/step) !== n; for (let z = 0; z < 3; z++) { let v = A[z]+(B[z]-A[z])*u+sh; if (line) v = v*.62+[140,92,45][z]*.38; d[i*4+z] = v; } d[i*4+3] = 255; }
  x2.putImageData(im, 0, 0); c.save(); c.beginPath(); for (let i = 0; i < m.N; i++) hexPath(c, m, i, k, 1.01); c.clip(); c.imageSmoothingEnabled = true; c.drawImage(cv, 0, 0, w*q, h*q); c.restore();
}
const bases = new Map();
function baseMap(b, scen) {
  const key = scen.id; if (bases.has(key)) return bases.get(key);
  const m = E.mapFor(b, scen), k = HS/m.S, cv = document.createElement('canvas'), W = (m.cols*1.5+.5)*HS, H = (m.rows+.5)*HS*Math.sqrt(3);
  cv.width = Math.ceil(W); cv.height = Math.ceil(H); const c = cv.getContext('2d'), R = rng(11);
  const X = h => m.cx(h)*k, Y = h => m.cy(h)*k, all = [...Array(m.N).keys()];
  c.fillStyle = '#cfcba3'; c.fillRect(0, 0, W, H);
  c.fillStyle = '#e3e0bd'; c.beginPath(); all.forEach(h => hexPath(c, m, h, k, 1.01)); c.fill();
  // fields: faint strips so open ground does not look empty
  for (const h of all) if (m.t[h] === 'clear' && R() < .3) { c.save(); c.translate(X(h)+(R()-.5)*30, Y(h)+(R()-.5)*30); c.rotate(R()*3); c.fillStyle = R() < .5 ? '#d9dba9' : '#ebe5c6'; c.fillRect(-15, -9, 30, 18); c.restore(); }
  if (m.el) relief(c, m, k, W, H, b.contour);
  c.fillStyle = '#8fc0d9'; c.strokeStyle = '#8fc0d9'; c.lineWidth = 6; c.beginPath(); all.forEach(h => m.t[h] === 'lake' && hexPath(c, m, h, k, 1)); c.fill(); c.stroke();
  c.strokeStyle = '#6fa6c4'; c.lineWidth = 1.2; for (const h of all) if (m.t[h] === 'lake') { c.beginPath(); for (let i = -2; i <= 2; i++) { const w = 26-Math.abs(i)*6, y = Y(h)+i*13; c.moveTo(X(h)-w, y); c.quadraticCurveTo(X(h)-w/2, y-4, X(h), y); c.quadraticCurveTo(X(h)+w/2, y+4, X(h)+w, y); } c.stroke(); }
  for (const h of all) if (m.t[h] === 'marsh') { c.strokeStyle = '#4f8fa6'; c.lineWidth = 1.6; c.beginPath(); for (let i = 0; i < 11; i++) { const x = X(h)+(R()-.5)*58, y = Y(h)+(R()-.5)*54; c.moveTo(x-7, y); c.lineTo(x+7, y); c.moveTo(x-3, y-1); c.lineTo(x-4, y-7); c.moveTo(x+1, y-1); c.lineTo(x+1, y-8); c.moveTo(x+4, y-1); c.lineTo(x+6, y-6); } c.stroke(); }
  c.fillStyle = '#a9c184'; c.beginPath(); all.forEach(h => m.t[h] === 'woods' && hexPath(c, m, h, k, .98)); c.fill();
  for (const h of all) if (m.t[h] === 'woods') { const p = []; for (let i = 0; i < 26; i++) { const a = R()*6.28, r = Math.sqrt(R())*HS*.9; p.push([X(h)+Math.cos(a)*r, Y(h)+Math.sin(a)*r*.92]); } p.sort((a, b2) => a[1]-b2[1]).forEach(([x, y]) => { c.fillStyle = '#4d7a3c'; c.beginPath(); c.arc(x+1, y+2, 6.5, 0, 7); c.fill(); c.fillStyle = '#7ba559'; c.beginPath(); c.arc(x-1, y-1, 5.5, 0, 7); c.fill(); }); }
  // hex grid
  c.strokeStyle = '#6f6b4a66'; c.lineWidth = 1.1; c.beginPath(); all.forEach(h => m.t[h] !== 'lake' && hexPath(c, m, h, k)); c.stroke();
  c.fillStyle = '#6f6b4acc'; c.font = '500 9px "Archivo Narrow",Arial'; c.textAlign = 'center'; for (const h of all) if (m.t[h] !== 'lake') c.fillText(String(h%m.cols+1).padStart(2,'0')+String((h/m.cols|0)+1).padStart(2,'0'), X(h), Y(h)-HS*.74);
  // rivers along the hex sides
  c.lineCap = 'round'; for (const pass of [0, 1]) for (const e in m.edge) { const [a, b2] = m.side(e), big = m.edge[e] === 'river'; c.strokeStyle = pass ? '#79b2d3' : '#3d7ba3'; c.lineWidth = (big ? 11 : 4.5) - (pass ? (big ? 3.5 : 2) : 0); const q = rng((a[0]*999|0)+(b2[1]*777|0)), mx = (a[0]+b2[0])/2*k+(q()-.5)*9, my = (a[1]+b2[1])/2*k+(q()-.5)*9; c.beginPath(); c.moveTo(a[0]*k, a[1]*k); c.quadraticCurveTo(mx, my, b2[0]*k, b2[1]*k); c.stroke(); }
  // roads: curve through the hexes instead of jogging from center to center
  const links = {}; for (const e in m.road) { const [a, b2] = e.split('_').map(Number); (links[a] = links[a]||[]).push(b2); (links[b2] = links[b2]||[]).push(a); }
  for (const pass of [0, 1]) { c.strokeStyle = pass ? '#fbf3dc' : '#7a4a26'; c.lineWidth = pass ? 3.4 : 6.2; c.beginPath();
    for (const h in links) { const l = links[h], x = X(h), y = Y(h), mid = j => [(x+X(j))/2, (y+Y(j))/2]; if (l.length === 2) { const a = mid(l[0]), z = mid(l[1]); c.moveTo(...a); c.quadraticCurveTo(x, y, ...z); } else for (const j of l) { c.moveTo(x, y); c.lineTo(...mid(j)); } } c.stroke(); }
  c.lineCap = 'butt'; for (const e in m.bridges) { const [a, b2] = e.split('_').map(Number), x = (X(a)+X(b2))/2, y = (Y(a)+Y(b2))/2, an = Math.atan2(Y(b2)-Y(a), X(b2)-X(a)), l = m.edge[e] === 'river' ? 11 : 7; c.save(); c.translate(x, y); c.rotate(an); c.strokeStyle = '#2a211a'; c.lineWidth = 2.4; c.beginPath(); for (const s of [-1, 1]) { c.moveTo(-l-3, s*8); c.lineTo(-l, s*5); c.lineTo(l, s*5); c.lineTo(l+3, s*8); } c.stroke(); c.restore(); }
  // built-up places
  for (const h of all) { const t = m.t[h], x = X(h), y = Y(h);
    if (t === 'village' || t === 'town') { const n = t === 'town' ? 17 : 8, rr = t === 'town' ? 32 : 21; if (t === 'town') { c.fillStyle = '#d9b9a0'; c.beginPath(); hexPath(c, m, h, k, .93); c.fill(); c.strokeStyle = '#6d2a1e'; c.lineWidth = 2; c.stroke(); } for (let i = 0; i < n; i++) { const a = i/n*6.28+R()*.5, r = rr*(.35+R()*.65); c.save(); c.translate(x+Math.cos(a)*r, y+Math.sin(a)*r*.8+4); c.rotate(R()*.9-.45); c.fillStyle = '#a63d2a'; c.fillRect(-5, -3.5, 10, 7); c.fillStyle = '#7d2a1c'; c.fillRect(-5, 0, 10, 3.5); c.restore(); } }
    if (t === 'fort') { c.fillStyle = '#c9a06a'; c.strokeStyle = '#4a2f14'; c.lineWidth = 3; c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI/2+i*Math.PI/5, r = i%2 ? 20 : 31; c[i ? 'lineTo' : 'moveTo'](x+Math.cos(a)*r, y+Math.sin(a)*r); } c.closePath(); c.fill(); c.stroke(); } }
  bases.set(key, cv); return cv;
}
function names(c, m, k) {
  for (const p of m.places) { const h = p.h, x = m.cx(h)*k, y = m.cy(h)*k+HS*.8;
    c.font = (p.t === 'town' ? '800 17px' : '600 13.5px') + ' Archivo,Arial'; c.textAlign = 'center'; c.lineWidth = 4; c.strokeStyle = '#f4f0d6e6'; c.lineJoin = 'round'; c.strokeText(p.name, x, y); c.fillStyle = '#1d1a10'; c.fillText(p.name, x, y); }
}
function discs(c, m, k, ctrl) { // victory markers go on last so counters never hide them
  c.textAlign = 'center';
  m.objs.forEach((o, i) => { const x = m.cx(o.h)*k+HS*.62, y = m.cy(o.h)*k-HS*.6; c.fillStyle = ctrl[i] ? '#c62f2a' : '#2a51b3'; c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(x, y, 11, 0, 7); c.fill(); c.stroke(); c.fillStyle = '#fff'; c.font = '800 13px Archivo,Arial'; c.fillText(o.vp, x, y+4.7); });
}

/* ---------- counters ---------- */
function counter(c, u, x, y, s, o = {}) {
  const [bg, fg] = NAT[u.nat] || NAT.F, h = s/2; c.save(); c.translate(x, y);
  c.fillStyle = '#0004'; c.fillRect(-h+3, -h+3, s, s);
  c.fillStyle = u.s ? '#7c1a17' : '#0f265c'; c.fillRect(-h, -h, s, s);
  if (o.hidden) { c.fillStyle = u.s ? '#c9a5a0' : '#a5b4d6'; c.fillRect(-h+2.5, -h+2.5, s-5, s-5); c.fillStyle = '#1b1b1b'; c.font = `800 ${s*.55}px Archivo,Arial`; c.textAlign = 'center'; c.fillText('?', 0, s*.2); c.restore(); return; }
  c.fillStyle = bg; c.fillRect(-h+2.5, -h+2.5, s-5, s-5);
  if (u.sp < u.full) { c.fillStyle = fg === '#fff' ? '#ffffff55' : '#00000033'; c.fillRect(-h+2.5, h-s*.36, s-5, s*.36-2.5); }  // reduced side: banded foot
  c.fillStyle = fg; c.strokeStyle = fg; c.textAlign = 'center';
  // name
  const nm = u.n; let fs = s*.165; c.font = `700 ${fs}px "Archivo Narrow",Arial`; let w = c.measureText(nm).width; if (w > s*.88) { fs *= s*.88/w; fs = Math.max(fs, s*.105); c.font = `700 ${fs}px "Archivo Narrow",Arial`; } c.save(); c.beginPath(); c.rect(-h+3, -h, s-6, s); c.clip(); c.fillText(nm, 0, -h+s*.19); c.restore();
  // NATO box
  const bw = s*.46, bh = s*.29, by = -s*.125, T = E.TYPES[u.t]; c.lineWidth = Math.max(1.3, s*.032); c.fillStyle = T.guard ? '#ffcf3f' : fg === '#fff' ? '#ffffff2e' : '#ffffff99'; const ink = T.guard ? '#141414' : fg; c.fillRect(-bw/2, by-bh/2, bw, bh); c.strokeStyle = ink; c.strokeRect(-bw/2, by-bh/2, bw, bh); c.beginPath();
  if (T.arm === 'inf') { c.moveTo(-bw/2, by-bh/2); c.lineTo(bw/2, by+bh/2); c.moveTo(-bw/2, by+bh/2); c.lineTo(bw/2, by-bh/2); c.stroke(); }
  else if (T.arm === 'cav') { c.moveTo(-bw/2, by+bh/2); c.lineTo(bw/2, by-bh/2); c.stroke(); if (T.heavy) { c.fillStyle = ink; c.beginPath(); c.moveTo(-bw/2, by-bh/2); c.lineTo(-bw/2+bw*.42, by-bh/2); c.lineTo(-bw/2, by+bh*.34); c.fill(); } }
  else { c.fillStyle = ink; c.beginPath(); c.arc(0, by, s*.062, 0, 7); c.fill(); if (T.horse) { c.beginPath(); c.moveTo(-bw/2, by+bh/2); c.lineTo(bw/2, by-bh/2); c.stroke(); } }
  c.fillStyle = fg; c.font = `800 ${s*.29}px Archivo,Arial`; c.fillText(u.sp+'-'+u.mv, 0, h-s*.1);
  if (o.dim) { c.fillStyle = '#e3e0bd80'; c.fillRect(-h, -h, s, s); }
  if (o.ring) { c.strokeStyle = o.ring; c.lineWidth = 5; c.strokeRect(-h-3, -h-3, s+6, s+6); }
  c.restore();
}

/* ---------- main drawing ---------- */
const cv = $('map'), ctx = cv.getContext('2d'); let dirty = false, anim = null;
const draw = () => { if (!dirty) { dirty = true; requestAnimationFrame(paint); } };
const viewer = () => human[0] && human[1] ? G.st.cur : human[0] ? 0 : human[1] ? 1 : 0;
const hiddenU = u => G.st.fog && !G.st.over && u.s !== viewer() && !G.seen(u, viewer());
function size() { const r = $('mapw').getBoundingClientRect(), d = Math.min(devicePixelRatio||1, 2); if (!r.width) return; cv.width = r.width*d; cv.height = r.height*d; cv._d = d; clamp(); draw(); }
function clamp() { if (!G) return; const b = baseMap(G.battle, G.scen), w = cv.width/cv._d, h = cv.height/cv._d, mw = b.width*view.z, mh = b.height*view.z; view.x = mw < w ? (w-mw)/2 : Math.min(40, Math.max(w-mw-40, view.x)); view.y = mh < h ? (h-mh)/2 : Math.min(40, Math.max(h-mh-40, view.y)); }
function fit() { const b = baseMap(G.battle, G.scen), w = cv.width/cv._d, h = cv.height/cv._d; view.z = Math.min(w/b.width, h/b.height); view.x = view.y = 0; clamp(); draw(); }
function paint() {
  dirty = false; if (!G || $('game').hidden) return; const {m, st} = G, k = HS/m.S, d = cv._d||1, c = ctx;
  c.setTransform(1,0,0,1,0,0); c.fillStyle = '#cfcba3'; c.fillRect(0, 0, cv.width, cv.height); c.setTransform(d*view.z,0,0,d*view.z,d*view.x,d*view.y);
  c.drawImage(baseMap(G.battle, G.scen), 0, 0);
  if (G.night()) { c.fillStyle = '#14204a55'; c.fillRect(0, 0, 1e4, 1e4); }
  const tint = (h, col, r = .94) => { c.fillStyle = col; c.beginPath(); hexPath(c, m, h, k, r); c.fill(); };
  if (ui.sel && ui.reach) { const S = ui.sel.s; for (const [h] of ui.reach) tint(h, G.zoc[1-S][h] ? '#e0483bb0' : '#ffd23fa0'); }
  if (ui.choice) for (const h of ui.choice.hexes) tint(h, '#3fae5cc0');
  if (ui.path) { c.strokeStyle = '#141a2a'; c.lineWidth = 5; c.setLineDash([10, 7]); c.beginPath(); ui.path.forEach((h, i) => c[i ? 'lineTo' : 'moveTo'](m.cx(h)*k, m.cy(h)*k)); c.stroke(); c.setLineDash([]); }
  const due = st.phase === 'combat' && !st.over ? G.due() : null, dA = due ? new Set(due.atk.map(u => u.id)) : null, dD = due ? new Set(due.foe.map(u => u.id)) : null, me = human[st.cur] && !busy;
  const atk = ui.atk||[], def = ui.def||[];
  names(c, m, k); const S = HS*1.24; let last = [];
  for (const u of G.live()) { if (anim && anim.id === u.id) continue; const o = {hidden:hiddenU(u)};
    if (ui.sel === u) o.ring = '#ffb81c'; else if (atk.includes(u)) o.ring = '#ffb81c'; else if (def.includes(u)) o.ring = '#e0281f'; else if (dA && dA.has(u.id)) o.ring = '#ffe9a8'; else if (dD && dD.has(u.id)) o.ring = '#f2a09b';
    if (u.s === st.cur && ((st.phase === 'move' && u.moved) || (st.phase === 'combat' && u.fought))) o.dim = 1;
    if (o.ring) last.push([u, o]); else counter(c, u, m.cx(u.h)*k, m.cy(u.h)*k, S, o); }
  discs(c, m, k, st.ctrl);
  for (const [u, o] of last) counter(c, u, m.cx(u.h)*k, m.cy(u.h)*k, S, o);
  if (atk.length && def.length) { c.strokeStyle = '#e0281f'; c.fillStyle = '#e0281f'; c.lineWidth = 6; for (const a of atk) { if (a.h < 0) continue; let t = null, bd = 99; for (const e of def) if (e.h >= 0) { const q = m.dist(a.h, e.h); if (q < bd) bd = q, t = e; } if (!t) continue; const x1 = m.cx(a.h)*k, y1 = m.cy(a.h)*k, x2 = m.cx(t.h)*k, y2 = m.cy(t.h)*k, A = Math.atan2(y2-y1, x2-x1), L = Math.hypot(x2-x1, y2-y1), sx = x1+Math.cos(A)*L*.38, sy = y1+Math.sin(A)*L*.38, ex = x1+Math.cos(A)*L*.66, ey = y1+Math.sin(A)*L*.66; c.beginPath(); c.moveTo(sx, sy); c.lineTo(ex, ey); c.stroke(); c.beginPath(); c.moveTo(ex+Math.cos(A)*12, ey+Math.sin(A)*12); c.lineTo(ex+Math.cos(A+2.2)*13, ey+Math.sin(A+2.2)*13); c.lineTo(ex+Math.cos(A-2.2)*13, ey+Math.sin(A-2.2)*13); c.fill(); } }
  if (anim) { const u = st.units[anim.id]; counter(c, u, anim.x*k, anim.y*k, S, {ring:'#ffb81c', hidden:hiddenU(u)}); }
}
const wait = ms => new Promise(r => ms > 0 ? setTimeout(r, ms) : r());
const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
function glide(u, path, ms) { // slide a counter along its path
  if (ms <= 0 || still) { draw(); return wait(ms); } const m = G.m, t0 = performance.now(), my = token;
  return new Promise(res => { const f = t => { const p = Math.min(1, Math.max(0, (t-t0)/ms)), q = p*(path.length-1), i = Math.min(path.length-2, q|0), w = q-i; if (my !== token) { anim = null; return res(); } anim = {id:u.id, x:m.cx(path[i])*(1-w)+m.cx(path[i+1])*w, y:m.cy(path[i])*(1-w)+m.cy(path[i+1])*w}; draw(); if (p < 1) requestAnimationFrame(f); else { anim = null; draw(); res(); } }; requestAnimationFrame(f); });
}
function show(h) { const m = G.m, k = HS/m.S, x = m.cx(h)*k*view.z+view.x, y = m.cy(h)*k*view.z+view.y, w = cv.width/cv._d, hh = cv.height/cv._d; if (x < 60 || y < 70 || x > w-60 || y > hh-60) { view.x += w/2-x; view.y += hh/2-y; clamp(); draw(); } }
let flashT; function flash(t, ms = 2200) { $('flash').textContent = t; $('flash').hidden = false; clearTimeout(flashT); if (ms) flashT = setTimeout(() => $('flash').hidden = true, ms); }

/* ---------- side panel ---------- */
const sideName = s => G.battle.sides[s], plural = (n, w) => n+' '+w+(n === 1 ? '' : 's');
const undo = [];
function btn(t, fn, cls, off) { const b = document.createElement('button'); b.textContent = t; if (cls) b.className = cls; b.disabled = !!off; b.onclick = fn; return b; }
function panel() {
  const {st, scen} = G, o = $('orders'), me = human[st.cur], tt = scen.turns[st.turn-1]; let h = '', acts = [];
  if (st.over) { const w = st.over.win; h = `<h2>${w < 0 ? 'A drawn battle' : esc(sideName(w))+': '+G.level().toLowerCase()}</h2><p>${esc(st.over.why)} Victory points: ${sideName(0)} ${G.vp(0)}, ${sideName(1)} ${G.vp(1)}.</p>`; acts = [btn('Play again', () => begin(G.battle, scen, st), 'go'), btn('Choose another battle', menu)]; }
  else if (ui.choice) { h = `<h2>${esc(ui.choice.title)}</h2><p>${esc(ui.choice.text)}</p>`; acts = (ui.choice.buttons||[]).map(b => btn(b[0], () => settle(b[1]), b[2])); }
  else if (!me || busy) h = `<h2>${esc(sideName(st.cur))} ${st.phase === 'move' ? 'movement' : 'combat'}</h2><p>${me ? 'Resolving the attack.' : 'The computer is giving its orders.'}</p>`;
  else if (st.phase === 'move') { const n = G.live(st.cur).filter(u => !u.moved && !G.locked(u)).length, l = G.live(st.cur).filter(u => G.locked(u)).length;
    h = `<h2>${esc(sideName(st.cur))} movement</h2><p>${tt.night ? 'Night: units may slip away from the enemy but may not move next to him, and nobody fights. ' : tt.mist ? 'Mist: no artillery fire from two hexes away. ' : ''}${n ? plural(n, 'unit')+' can still move.' : 'All units have moved.'}${l ? ' '+plural(l, 'unit')+(l === 1 ? ' is' : ' are')+' locked next to the enemy and must fight.' : ''}</p>`;
    acts = [btn(tt.night ? 'End the night turn' : 'End movement, go to combat', endMove, 'go'), btn('Undo move', undoMove, '', !undo.length), btn('Next unit', nextUnit, '', !n)]; }
  else { const due = G.due(); h = `<h2>${esc(sideName(st.cur))} combat</h2>`;
    if (!(ui.def||[]).length) h += due.pairs.length ? `<p>${plural(due.atk.length, 'unit')} next to the enemy must still attack. Click an enemy to plan an attack.</p>` : '<p>Every required attack is done. Artillery that has not fired may still bombard an enemy two hexes away.</p>';
    const bad = (ui.def||[]).length ? G.checkAttack(ui.atk, ui.def) : 'x';
    if ((ui.def||[]).length) { h += fightHTML(ui.atk, ui.def); if (bad) h += `<p class="warn">${esc(bad)}</p>`; else h += '<p class="why">Click your units to add or remove them. Click other enemies to include them.</p>'; acts.push(btn('Attack', attack, 'go', !!bad), btn('Clear', () => { ui.atk = ui.def = null; refresh(); })); }
    acts.push(btn('Suggest attack', suggest, '', !due.pairs.length)); acts.push(btn('End turn', endTurn, due.pairs.length ? '' : 'go', due.pairs.length > 0)); }
  o.innerHTML = h; const a = document.createElement('div'); a.id = 'acts'; acts.forEach(b => a.append(b)); if (acts.length) o.append(a);
  $('gname').textContent = scen.name; $('when').textContent = `${tt.d}, ${tt.night ? 'night' : tt.l}. Turn ${st.turn} of ${scen.turns.length}`;
  $('vp').innerHTML = [0, 1].map(s => `<span>${esc(sideName(s))} <strong>${G.vp(s)}</strong> VP</span>`).join('');
  const inc = t => st.units.filter(u => u.arr === t && t > 1 && !u.dead && !(u.v && st.variantHidden && !st.over && st.turn < t));
  $('track').innerHTML = scen.turns.map((t, i) => { const a = inc(i+1); return `<div class="${t.night ? 'n ' : ''}${i+1 < st.turn ? 'past' : i+1 === st.turn ? 'now' : ''}" title="${esc(a.map(u => u.n).join(', ') || 'No reinforcements')}">${i+1}<br>${t.night ? 'night' : t.l}<i>${a.some(u => !u.s) ? '●F' : ''}${a.some(u => u.s) ? '●A' : ''}</i></div>`; }).join('');
  const now = $('track').querySelector('.now'); if (now) $('track').scrollLeft = now.offsetLeft-$('track').offsetLeft-100;
  $('mor').innerHTML = [0, 1].map(s => { const [a, b0] = G.limit(s), never = scen.broken[s] > 1, b = never ? st.total[s] : b0; return `<b>${esc(sideName(s))}</b><div title="Shaken at ${a}${never ? ', fights on to the end' : ', breaks at '+b}"><i style="width:${Math.min(100, st.lost[s]/b*100)}%"></i><u style="left:${a/b*100}%"></u></div><span>${st.lost[s]} of ${b}${st.shaken && st.shaken[s] ? ', shaken' : ''}</span>`; }).join('');
  const nd = scen.need, mg = G.margin(); $('vic').textContent = `An army is shaken at the red mark and breaks when its bar is full${scen.broken.some(x => x > 1) ? ', except the '+sideName(scen.broken[0] > 1 ? 0 : 1)+' army, which fights to the end here' : ''}. ${nd === 0 ? 'Otherwise the side with more victory points wins.' : nd > 0 ? `Otherwise the ${sideName(0)} side must lead by more than ${nd} VP to win.` : `Otherwise the ${sideName(1)} side must lead by more than ${-nd} VP to win.`} ${st.over ? '' : mg > 0 ? sideName(0)+' ahead at the moment.' : mg < 0 ? sideName(1)+' ahead at the moment.' : 'Level at the moment.'}`;
  $('log').innerHTML = st.log.slice(-60).reverse().map(l => `<li><b>${scen.turns[l.turn-1].night ? 'Night' : scen.turns[l.turn-1].l}</b> ${esc(l.txt)}</li>`).join('');
  $('bsave').disabled = busy || !me;
}
function fightHTML(atk, def) { if (!atk.length) return '<p>Add at least one attacker.</p>'; const o = G.odds(atk, def);
  return `<div class="fight"><div><strong>${o.A}</strong>${atk.map(u => esc(u.n)+' '+G.power(u, def)).join('<br>')}</div><div class="odd">${E.CRT_COLS[o.col]}</div><div><strong>${o.D}</strong>${def.map(u => esc(u.n)+' '+u.sp).join('<br>')}</div></div><p class="why">Strength gives ${E.CRT_COLS[o.base]}. ${o.why.length ? 'Shifts: '+o.why.map(([n, t]) => (n > 0 ? '+' : '−')+Math.abs(n)+' '+esc(t)).join(', ')+'.' : 'No shifts.'}</p>${crt(o.col)}`; }
function crt(col = -1, die = 0) { return `<table class="crt"><tr><th>Die</th>${E.CRT_COLS.map((c, i) => `<th class="${i === col ? 'on' : ''}">${c}${i === 8 ? '+' : ''}</th>`).join('')}</tr>${E.CRT.map((r, i) => `<tr><th>${i+1}</th>${r.map((x, j) => `<td class="${j === col ? (i+1 === die ? 'hit' : 'on') : ''}">${x}</td>`).join('')}</tr>`).join('')}</table>`; }
function infoU(u) { const i = $('info'); if (!u) { i.innerHTML = '<p style="color:#4b5570">Select a unit to see it here. Drag to move the map, scroll or pinch to zoom.</p>'; return; }
  if (hiddenU(u)) { i.innerHTML = '<p>An enemy formation, not yet identified. Bring a unit within two hexes to turn it over.</p>'; return; }
  const T = E.TYPES[u.t]; i.innerHTML = `<div class="u"><canvas width="128" height="128"></canvas><div><b>${esc(u.n)}</b><span>${esc(u.f)}, ${NAT[u.nat][2]}</span><span>${T.name}. Strength ${u.sp}${u.sp < u.full ? ' (full '+u.full+')' : ''}, movement ${u.mv}</span><span>${T.guard ? 'Guard: its losses count double. ' : ''}${T.arm === 'cav' ? 'Halved against villages, woods and works. ' : ''}${T.arm === 'art' ? 'Fires up to two hexes. ' : ''}${G.locked(u) ? 'Locked next to the enemy.' : ''}</span></div></div>`; counter(i.querySelector('canvas').getContext('2d'), u, 62, 62, 118); }
const refresh = () => { panel(); infoU(ui.sel || (ui.look && ui.look.h >= 0 ? ui.look : null)); draw(); };

/* ---------- human play ---------- */
function select(u) { ui.sel = u; ui.path = null; ui.reach = G.reach(u); if (!ui.reach.size && !u.moved) flash(G.locked(u) ? u.n+' is next to the enemy: it cannot move and must fight.' : u.n+' has nowhere to go.'); refresh(); }
function deselect() { ui.sel = ui.reach = ui.path = null; }
async function doMove(h) { const u = ui.sel, p = G.path(u, ui.reach, h); undo.push({id:u.id, h:u.h, ctrl:G.st.ctrl.slice()}); deselect(); busy = true; G.move(u, h); await glide(u, p, 60*p.length+60); busy = false; auto(); refresh(); }
function undoMove() { const q = undo.pop(); if (!q) return; const u = G.st.units[q.id]; G.put(u, q.h); u.moved = 0; G.st.ctrl = q.ctrl; select(u); show(u.h); }
function nextUnit() { const l = G.live(G.st.cur).filter(u => !u.moved && !G.locked(u) && G.reach(u).size); if (!l.length) return; const i = ui.sel ? l.indexOf(ui.sel) : (ui.ni||0)-1, u = l[(i+1)%l.length]; ui.ni = (i+2)%l.length; select(u); show(u.h); }
function endMove() { deselect(); undo.length = 0; G.openCombat(); ui.atk = ui.def = null; if (G.night()) return endTurn(); if (!G.due().pairs.length && !G.live(G.st.cur).some(a => G.arm(a) === 'art' && G.live(1-G.st.cur).some(d => G.canJoin(a, d)))) { flash('No contact this turn.'); return endTurn(); } auto(); refresh(); }
function toggleDef(d) { ui.def = ui.def||[]; ui.atk = ui.atk||[]; const i = ui.def.indexOf(d);
  if (i >= 0) { ui.def.splice(i, 1); ui.atk = ui.atk.filter(a => ui.def.some(x => G.canJoin(a, x))); }
  else { if (d.hit) return flash(d.n+' has already been attacked this turn.'); const can = G.live(G.st.cur).filter(a => G.canJoin(a, d) && !ui.atk.includes(a)); if (!can.length && !ui.atk.some(a => G.canJoin(a, d))) return flash('None of your free units can attack '+(hiddenU(d) ? 'that unit' : d.n)+'.');
    // start with the units that have nobody else to fight; if none, everyone adjacent
    const only = can.filter(a => !G.due().pairs.some(p => p[0] === a.id && p[1] !== d.id && !ui.def.some(x => x.id === p[1]))); ui.def.push(d); ui.atk.push(...(only.length || ui.atk.length ? only : can)); }
  if (!ui.def.length) ui.atk = ui.def = null; refresh(); }
function toggleAtk(a) { if (!ui.def || !ui.def.length) return flash('Click an enemy unit first.'); const i = ui.atk.indexOf(a); if (i >= 0) ui.atk.splice(i, 1); else if (ui.def.some(d => G.canJoin(a, d))) ui.atk.push(a); else return flash(a.fought ? a.n+' has already fought.' : a.n+' cannot reach the units under attack.'); refresh(); }
function suggest() { const b = G.aiNextBattle(); if (b) { ui.atk = b.atk.slice(); ui.def = b.defs.slice(); show(b.defs[0].h); refresh(); } }
const settle = v => { const c = ui.choice; if (!c) return; ui.choice = null; c.res(v); };
const ask = c => new Promise(res => { ui.choice = Object.assign(c, {res}); if (c.hexes.length) show(c.hexes[0]); refresh(); });
const ctl = {
  rolled: async o => { ui.last = o; result(o); draw(); await wait(human[G.st.cur] ? 650 : pace()*2); },
  retreat: async (u, r) => human[u.s] ? ask({title:u.n+' must retreat', text:'Choose one of the green hexes.', hexes:r, unit:u}) : G.bestRetreat(u, r),
  shift: async (u, a, b) => { await glide(u, [a, b], human[G.st.cur] ? 220 : Math.min(260, pace())); },
  advance: async (can, h) => human[can[0].s] ? ask({title:'Advance after combat?', text:'One unit may take the vacated ground. Artillery may not.', hexes:[h], units:can, buttons:can.map(u => [u.n+' ('+u.sp+')', u]).concat([['Stay put', null]])}) : G.aiAdvance(can, h)
};
function result(o) { const r = $('res'); r.hidden = false; r.innerHTML = `<h2>${human[G.st.cur] ? 'Your attack' : 'Enemy attack'}: rolled ${o.die}, ${E.RESULT[o.res].toLowerCase()}</h2><p class="why">${o.atk.map(i => esc(G.st.units[i].n)).join(', ')} against ${o.defs.map(i => esc(G.st.units[i].n)).join(', ')}</p>${crt(o.o.col, o.die)}`; flash(`${E.CRT_COLS[o.o.col]}, rolled ${o.die}: ${E.RESULT[o.res].toLowerCase()}`, 2600); }
async function attack() { const a = ui.atk, d = ui.def, my = token; if (G.checkAttack(a, d)) return; busy = true; refresh(); await G.fight(a, d, ctl); if (my !== token) return; ui.atk = ui.def = null; busy = false; if (!G.st.over) auto(); else over(); refresh(); }
function endTurn() { ui.atk = ui.def = null; deselect(); G.endPlayerTurn(); next(); }
function over() { LS.set('auto', null); const w = G.st.over.win; flash(w < 0 ? 'A drawn battle' : sideName(w)+': '+G.level().toLowerCase(), 6000); refresh(); }

/* ---------- turn flow ---------- */
const pace = () => +$('speed').value;
async function next() {
  const my = ++token; undo.length = 0; ui = {last:ui.last}; if (G.st.over) { busy = false; return over(); }
  const {st} = G, t = G.scen.turns[st.turn-1], came = G.came||[]; if (human[st.cur]) { busy = false; auto(); refresh(); flash(`${sideName(st.cur)} turn, ${t.night ? 'night' : t.l}${came.length ? '. Reinforcements: '+came.map(u => u.n).join(', ') : ''}`, came.length ? 4200 : 1800); if (came.length) show(came[0].h); return; }
  busy = true; refresh(); flash(`${sideName(st.cur)} turn, ${t.night ? 'night' : t.l}`, 1500); await wait(Math.min(500, pace()+60)); if (my !== token) return;
  const before = new Map(G.live().map(u => [u.id, u.h])), moves = G.aiMoves(), end = new Map(G.live().map(u => [u.id, u.h]));
  if (pace() > 0) { // replay the moves the computer has decided
    for (const [id, h] of before) G.put(st.units[id], -1); for (const [id, h] of before) G.put(st.units[id], h);
    for (const q of moves) { const u = st.units[q.u]; if (q.from === q.to) continue; G.put(u, q.to); await glide(u, q.path, Math.min(700, pace()*.35*Math.sqrt(q.path.length)+40)); if (my !== token) return; }
    for (const [id, h] of end) if (st.units[id].h !== h) { G.reindex(); st.units[id].h = h; } G.reindex(); G.claim();
  }
  G.openCombat(); refresh(); let b, n = 0;
  while (!st.over && n++ < 99 && (b = G.aiNextBattle())) { ui.atk = b.atk; ui.def = b.defs; show(b.defs[0].h); refresh(); await wait(pace()); if (my !== token) return; await G.fight(b.atk, b.defs, ctl); if (my !== token) return; ui.atk = ui.def = null; refresh(); await wait(pace()*.6); if (my !== token) return; }
  busy = false; if (st.over) return over(); G.endPlayerTurn(); next();
}
const pack = () => ({st:G.st, human, t:Date.now(), name:G.scen.name});
function auto() { if (G && !G.st.over) LS.set('auto', pack()); }
const fits = s => !!(s && s.st && s.st.v === 3);   // older saves belong to the old maps
const OLD = 'That game was saved before the maps and armies were corrected, so it no longer fits. Please start the battle again.';
function open(s) { if (!fits(s)) return false; const b = BATTLES.find(b => b.id === s.st.battle), sc = b && b.scenarios.find(x => x.id === s.st.scen); if (!sc) return false; G = E.wrap(s.st, b, sc); G.came = []; human = s.human; enter(); return true; }
function begin(b, s, old) { const sv = $('side').value; if (!old) human = sv === 'both' ? [true, true] : [sv === '0', sv === '1']; G = E.newGame(b, s, {fog:old ? old.fog : $('fog').checked, noEdge:old ? old.noEdge : !!s.edge && !$('edge').checked, extras:old ? old.extras : [...document.querySelectorAll('#extras input:checked')].map(x => x.value), variant:s.variants ? (old ? (old.variantHidden ? 'random' : old.variant) : $('vari').value) : undefined}); enter(true); }
function enter(fresh) { token++; busy = false; ui = {}; $('res').hidden = true; $('start').hidden = true; $('game').hidden = false; size(); fit(); if (cv.width/cv._d < 700) { view.z = Math.max(view.z, .62); clamp(); const l = G.live(), mid = f => l.reduce((a, u) => a+f(u.h), 0)/l.length; view.x = view.y = 1e5; show(G.m.near(mid(G.m.cx), mid(G.m.cy))); }
  const st = G.st; if (fresh || !human[st.cur]) return next(); auto(); refresh(); }
function menu() { token++; busy = false; if (ui.choice) ui.choice = null; anim = null; $('game').hidden = true; $('start').hidden = false; setup(); }

/* ---------- start screen ---------- */
function setup() {
  $('battles').innerHTML = ''; for (const b of BATTLES) { const e = btn('', () => { pick = {b, s:b.scenarios[0]}; setup(); }); e.innerHTML = `<b>${esc(b.name)}</b><span>${esc(b.date)}</span>`; e.setAttribute('aria-pressed', b === pick.b); $('battles').append(e); }
  const {b, s} = pick; $('bn').textContent = b.name; $('bw').textContent = `${b.where}. One hex is ${b.hex*1000} meters, one strength point ${b.sp}.`;
  $('scs').innerHTML = ''; if (b.scenarios.length > 1) for (const x of b.scenarios) { const e = btn('', () => { pick.s = x; setup(); }, 'sc'); e.innerHTML = `${esc(x.name)}<span>${esc(x.sub)}, ${x.turns.length} turns</span>`; e.setAttribute('aria-pressed', x === s); $('scs').append(e); }
  $('brief').textContent = s.brief; const sv = $('side').value; $('side').innerHTML = `<option value="0">${esc(b.sides[0])}</option><option value="1">${esc(b.sides[1])}</option><option value="both">Both sides (two players)</option>`; if (sv) $('side').value = sv;
  const v = !!s.variants; $('vari').hidden = $('varl').hidden = !v; if (v) { $('varl').textContent = s.variantTitle; $('vari').innerHTML = '<option value="random">Draw one in secret</option>'+s.variants.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join(''); }
  $('extras').innerHTML = (s.extras||[]).map(x => `<label class="chk"><input type="checkbox" value="${x.id}">${esc(x.name)}</label>`).join(''); $('exl').hidden = !(s.extras||[]).length;
  $('edgew').hidden = !s.edge; $('edge').checked = true; if (s.edge) $('edget').textContent = `Command modifier: ${s.edgeWhy} (${s.edge.map((e, i) => e ? b.sides[i]+' attacks '+(e > 0 ? '+' : '−')+Math.abs(e)+' column' : '').filter(Boolean).join(', ')})`;
  aims(); $('resume').hidden = !fits(LS.get('auto')); preview();
}
const aims = () => { const v = $('side').value; $('aims').textContent = v === 'both' ? '' : 'Your aim: '+pick.s.aims[+v]; };
function preview() { const {b, s} = pick, g = E.newGame(b, s, {seed:1}), base = baseMap(b, s), c = $('pre'), r = c.getBoundingClientRect(), d = Math.min(devicePixelRatio||1, 2); if (!r.width) return; c.width = r.width*d; c.height = r.height*d; const x = c.getContext('2d'), k = HS/g.m.S;
  // frame the armies rather than the whole sheet
  let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0; for (const u of g.live()) { x0 = Math.min(x0, g.m.cx(u.h)*k); x1 = Math.max(x1, g.m.cx(u.h)*k); y0 = Math.min(y0, g.m.cy(u.h)*k); y1 = Math.max(y1, g.m.cy(u.h)*k); } x0 -= 70; y0 -= 70; x1 += 70; y1 += 70;
  let z = Math.min(c.width/(x1-x0), c.height/(y1-y0)); z = Math.max(z, c.width/base.width, c.height/base.height); const cl = (v, lo) => Math.min(0, Math.max(lo, v)), ox = cl(c.width/2-(x0+x1)/2*z, c.width-base.width*z), oy = cl(c.height/2-(y0+y1)/2*z, c.height-base.height*z);
  x.setTransform(z, 0, 0, z, ox, oy); x.drawImage(base, 0, 0); names(x, g.m, k); for (const u of g.live()) counter(x, u, g.m.cx(u.h)*k, g.m.cy(u.h)*k, HS*1.24); discs(x, g.m, k, g.st.ctrl); }

/* ---------- dialogs ---------- */
function dlg(t, html) { $('dt').textContent = t; $('db').innerHTML = html; if (!$('dlg').open) $('dlg').showModal(); $('dlg').scrollTop = 0; }
const TT = (() => { const M = {clear:'1',woods:'2',marsh:'3, infantry only',village:'1',town:'1',fort:'1',lake:'Not allowed'}; return Object.entries(E.TERRAIN).map(([k, t]) => `<tr><td>${t.name}</td><td>${M[k]}</td><td>${t.shift ? t.shift+' left' : 'none'}</td></tr>`).join('')+'<tr><td>Slope</td><td>+1 to climb</td><td>1 left if every attacker is climbing</td></tr><tr><td>Stream</td><td>+1 to cross</td><td>1 left if every attacker is across water</td></tr><tr><td>River</td><td>Bridges only</td><td>2 left if every attacker is across a bridge</td></tr><tr><td>Road</td><td>½ along the road</td><td>none</td></tr>'; })();
function rules() { dlg('Rules of play', `<h3>The turn</h3><p>One side moves, then attacks. Then the other side does the same. When both are done, the clock moves on by one to two hours, depending on the battle.</p>
<h3>Reading a counter</h3><p>The first number is combat strength, the second is movement. A crossed box is infantry, a single slash cavalry (a filled corner means heavy), and a dot artillery. A yellow box is Guard. A blue frame is the French side, a red frame its enemies. A pale band along the foot means the counter is on its reduced side.</p>
<h3>Movement</h3><ul><li>Each unit moves once a turn, up to its movement allowance, and can always go at least one hex.</li><li>One unit per hex. You may pass through your own units but not stop on them.</li><li>Reinforcements appear at their road at the start of your turn and can move at once.</li></ul>
<h3>Zones of control</h3><p>Every unit controls the six hexes around it, except across a river without a bridge. A unit that enters an enemy zone must stop. A unit that starts its turn in one is locked: only the result of combat, or nightfall, gets it out.</p>
<h3>Combat</h3><ul><li>Fighting next to the enemy is compulsory. Every one of your units next to an enemy must attack one of them. You choose which, and units may gang up on one enemy and leave another alone. Each enemy can be attacked once a turn.</li><li>Add up both sides and compare. The ratio is rounded in the defender’s favour and gives a column on the results table. Terrain shifts it left, by three at most.</li><li>Cavalry counts half against villages, towns, woods and strongpoints.</li><li>Infantry, cavalry and artillery together shift one column right, unless a defender is in cover.</li><li>Artillery not next to an enemy may bombard from two hexes. It is optional and the guns cannot be hurt.</li></ul>
<h3>Combat results</h3>${crt()}<ul><li><b>DR, AR</b> The losing side falls back one hex. If every way back is blocked, a unit loses a step where it stands, or is destroyed if it is already reduced.</li><li><b>EX</b> Each defender loses a step, and the attacker gives up at least as many points.</li><li><b>DE, AE</b> Everything on that side in the fight is destroyed.</li><li>4:1 is the first column where the defender is certain to give way.</li><li>One attacking unit, not artillery, may advance into each hex the defenders left.</li><li>Units with full strength of 3 or more have a reduced side at half strength.</li></ul>
<h3>Terrain</h3><table><tr><th>Terrain</th><th>Movement cost</th><th>Shift when defending</th></tr>${TT}</table>
<p>Every hex has its measured height, shown when you point at it. Climbing means going up at least the step for that map: 8 to 12 meters on the hilly fields, 4 to 5 on the plains. Brown lines are contours.</p>
<h3>Night and mist</h3><p>In night turns nobody fights. Units may leave enemy zones but not enter them, and reduced units with no enemy within two hexes return to full strength. In mist, artillery cannot fire from two hexes.</p>
<h3>Morale and victory</h3><p>Destroyed strength is counted against each army, and Guard losses count double. A shaken army attacks one column to the left. A broken army loses at once. If nobody breaks, places on the map score the number in their disc, and every 5% of the enemy army lost scores 1 point. Some battles ask one side for a set lead; the side panel says how much.</p>
<h3>Fog of war</h3><p>If you turn it on, enemy counters more than two hexes from your units show only a question mark. The computer plays under the same limit.</p>
<h3>Keys</h3><p>Arrows pan, + and − zoom, F fits the map, N picks the next unit, Z undoes a move, Esc clears a selection.</p>
<h3>Optional forces and the command modifier</h3><p>Every battle starts from the strengths in published orders of battle. If you want a different contest, the start screen offers formations that were nearby but missed the fight. In some battles one army also attacks a column better or worse, to reflect leadership and training. The odds panel always shows it, and you can switch it off.</p>
<h3>About the history</h3><p>Strength is men present, rounded to a point; it is not adjusted for balance. Artillery is grouped into batteries of very roughly ten to twelve guns a point. Balance comes from the victory conditions instead. Sources disagree for several of these battles, and some units rest on corps totals or estimates: the file SOURCES.md in the game’s GitHub repository lists which. Heights are measured, towns and rivers come from OpenStreetMap (© OpenStreetMap contributors), and woods and marshes are traced from period plans such as Craan’s 1816 survey of Waterloo.</p>`); }
function forces() { const {st} = G; const v = viewer(); dlg('Forces', [0, 1].map(s => { const by = {}; for (const u of st.units) if (u.s === s && !(u.v && st.variantHidden && !st.over && u.h < 0 && !u.dead)) (by[u.f] = by[u.f]||[]).push(u); return `<h3>${esc(G.battle.army[s])}</h3><table>${Object.entries(by).map(([f, l]) => `<tr><td><b>${esc(f)}</b></td><td>${l.map(u => `${esc(u.n)} ${st.fog && s !== v && !st.over ? '' : u.dead ? '<s>'+u.full+'</s>'+(u.gone ? ' left' : ' lost') : u.sp+'-'+u.mv+(u.h < 0 ? ' arrives '+(t => t ? t.d+' '+t.l : 'later')(G.scen.turns[u.arr-1]) : u.sp < u.full ? ' reduced' : '')}`).join('; ')}</td></tr>`).join('')}</table>`; }).join('')); }
let dl = null; // Claude's page viewer hands files over itself; anywhere else an ordinary download link does it
const inClaude = !!(window.claude && window.claude.use); if (inClaude) window.claude.use('downloads').then(d => dl = d).catch(() => {});
const note = (t, bad) => { const n = $('dm'); if (n) { n.textContent = t; n.className = bad ? 'warn' : 'ok'; n.scrollIntoView({block:'nearest'}); } };
async function download(s) {
  const name = `eagles-and-hexes-${s.st.scen}-turn-${s.st.turn}.json`, data = JSON.stringify(Object.assign({game:'eagles-and-hexes'}, s));
  if (inClaude) { if (!dl) return note('This view cannot hand over files. Open the game in a browser on a computer and try again.', 1);
    try { await dl.save({filename:name, data}); note('Save downloaded: '+name); } catch (e) { note(e && e.code === 'declined' ? 'Nothing was downloaded.' : e && e.code === 'rate_limited' ? 'A download is already waiting for your answer.' : 'The file could not be downloaded here.', 1); } return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], {type:'application/json'})); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); note('Save downloaded: '+name);
}
// A save file may come from anyone, so rebuild it from known fields and refuse what does not fit
function readSave(txt) {
  const bad = t => { throw new Error(t); }; let d; try { d = JSON.parse(txt); } catch { bad('That file is not an Eagles & Hexes save.'); }
  const s = d && d.st, b = s && BATTLES.find(b => b.id === s.battle), sc = b && b.scenarios.find(x => x.id === s.scen); if (!sc || !Array.isArray(s.units) || !s.units.length || s.units.length > 300) bad('That file is not an Eagles & Hexes save.');
  if (s.v !== 3) bad(OLD);
  const m = E.mapFor(b, sc), dmg = 'That save file is damaged and cannot be loaded.', int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi ? v : bad(dmg), str = v => String(v == null ? '' : v).slice(0, 400), two = (a, hi) => Array.isArray(a) && a.length === 2 ? a.map(v => int(v, 0, hi)) : bad(dmg), at = new Set(), T = sc.turns.length;
  const units = s.units.map((u, i) => { if (!u || !(u.t in E.TYPES) || !NAT[u.nat]) bad(dmg); const o = {id:int(u.id, i, i), s:int(u.s, 0, 1), nat:u.nat, f:str(u.f), n:str(u.n), t:u.t, sp:int(u.sp, 1, 99), full:int(u.full, 1, 99), mv:int(u.mv, 1, 30), h:int(u.h, -1, m.N-1), arr:int(u.arr, 1, 99), at:int(u.at, 0, m.N-1), dead:int(+u.dead||0, 0, T)}; for (const k of ['moved', 'fought', 'hit']) o[k] = u[k] ? 1 : 0; for (const k of ['v', 'gone']) if (u[k]) o[k] = 1; if (u.leave) o.leave = int(u.leave, 1, 99); if (o.h >= 0 && !o.dead) { if (at.has(o.h) || m.t[o.h] === 'lake') bad(dmg); at.add(o.h); } return o; });
  const n = units.length-1, turn = int(s.turn, 1, T); if (!Array.isArray(s.ctrl) || s.ctrl.length !== m.objs.length) bad('That save comes from a version of the scenario with a different map.');
  const st = {v:3, noEdge:s.noEdge ? 1 : 0, extras:Array.isArray(s.extras) ? s.extras.map(str).slice(0, 9) : [], battle:b.id, scen:sc.id, turn, cur:int(s.cur, 0, 1), phase:s.phase === 'combat' ? 'combat' : 'move', units, ctrl:s.ctrl.map(v => int(v, 0, 1)), lost:two(s.lost, 9999), total:two(s.total, 9999), seed:Number.isInteger(s.seed) ? s.seed|0 : 1, log:(Array.isArray(s.log) ? s.log : []).slice(-400).filter(l => l && l.turn >= 1 && l.turn <= T).map(l => ({turn:int(l.turn, 1, T), s:l.s ? 1 : 0, txt:str(l.txt)})), over:null, fog:!!s.fog, variant:sc.variants && sc.variants.some(v => v.id === s.variant) ? s.variant : null, variantHidden:!!s.variantHidden, pairs:Array.isArray(s.pairs) ? s.pairs.slice(0, 2000).map(p => two(p, n)) : null};
  if (st.total.some(v => !v)) bad(dmg); if (st.phase === 'combat' && !st.pairs) bad(dmg); if (s.shaken) st.shaken = two(s.shaken, T); if (s.over) bad('That game is already finished.');
  const hu = Array.isArray(d.human) ? [!!d.human[0], !!d.human[1]] : [true, false]; if (!hu[0] && !hu[1]) hu[0] = true;
  return {st, human:hu, t:Number.isFinite(d.t) ? d.t : Date.now(), name:sc.name};
}
const file = document.createElement('input'); file.type = 'file'; file.accept = '.json,application/json'; file.id = 'savefile'; file.hidden = true; document.body.append(file);
file.onchange = async () => { const f = file.files[0]; file.value = ''; if (!f) return; try { if (f.size > 2e6) throw new Error('That file is too big to be a save.'); const s = readSave(await f.text()); if ($('dlg').open) $('dlg').close(); open(s); auto(); flash(`${s.name}, turn ${s.st.turn}, loaded.`); } catch (e) { if (!$('dlg').open || !$('dm')) saves(false); note(e.message, 1); } };
function saves(canSave, msg) {
  dlg(canSave ? 'Save or load' : 'Saved games', `<p id="dm" class="ok" role="status"></p><h3>In this browser</h3><p>${canSave ? 'Pick a slot to save this game. You can load it later from here or from Saved games on the start screen.' : 'To fill a slot, start a battle and click Save game at the top of the screen during your turn.'}</p>`); const d = $('db');
  for (let i = 1; i <= 4; i++) { const s = LS.get('slot'+i), r = document.createElement('div'); r.className = 'slot'; const t = document.createElement('span'); t.textContent = s ? `${i}. ${s.name}, turn ${s.st.turn}, saved ${new Date(s.t).toLocaleString([], {dateStyle:'medium', timeStyle:'short'})}` : `${i}. Empty`; r.append(t);
    if (canSave) r.append(btn(s ? 'Replace' : 'Save here', () => { const ok = LS.set('slot'+i, pack()); saves(true, ok ? `Saved in slot ${i}.` : ''); if (!ok) note('This browser would not store the game. Download it instead.', 1); })); r.append(btn('Load', () => { const x = LS.get('slot'+i); if (!fits(x)) return note(OLD, 1); $('dlg').close(); open(x); }, '', !s)); if (s && !canSave) r.append(btn('Download', () => download(s))); d.append(r); }
  const h = document.createElement('div'); h.innerHTML = '<h3 style="margin-top:22px">As a file</h3><p>A save file is a backup you keep. Use it to move a game to another computer, or to the GitHub copy of the game.</p>'; d.append(h);
  const a = document.createElement('div'); a.className = 'acts'; if (canSave) a.append(btn('Download save', () => download(pack()))); a.append(btn('Load save file', () => file.click())); d.append(a); if (msg) note(msg); }

/* ---------- input ---------- */
const toHex = e => { const r = cv.getBoundingClientRect(), k = HS/G.m.S, x = (e.clientX-r.left-view.x)/view.z/k, y = (e.clientY-r.top-view.y)/view.z/k, h = G.m.near(x, y); return Math.hypot(G.m.cx(h)-x, G.m.cy(h)-y) < G.m.S*1.05 ? h : -1; };
function click(h) { if (h < 0) return; const {st, occ} = G, u = occ[h] >= 0 ? st.units[occ[h]] : null; ui.look = u;
  if (ui.choice) { if (ui.choice.units) { if (u && ui.choice.units.includes(u)) return settle(u); if (ui.choice.hexes.includes(h)) { if (ui.choice.units.length === 1) settle(ui.choice.units[0]); else flash('Choose which unit advances.'); } return; } if (ui.choice.hexes.includes(h)) settle(h); return; }
  if (busy || !human[st.cur] || st.over) return refresh();
  if (st.phase === 'move') { if (ui.sel && ui.reach && ui.reach.has(h)) return doMove(h); if (u && u.s === st.cur && ui.sel !== u) return select(u); deselect(); return refresh(); }
  if (u && u.s !== st.cur) return toggleDef(u); if (u) return toggleAtk(u); refresh(); }
const pts = new Map(); let drag = 0, pinch = 0;
const zoomAt = (f, x, y) => { const z = Math.max(.25, Math.min(1.8, view.z*f)); f = z/view.z; view.x = x-(x-view.x)*f; view.y = y-(y-view.y)*f; view.z = z; clamp(); draw(); };
cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 1) drag = 0; pinch = 0; };
cv.onpointermove = e => { if (!G) return; const p = pts.get(e.pointerId); if (p) { const dx = e.clientX-p[0], dy = e.clientY-p[1]; if (pts.size === 1) { drag += Math.abs(dx)+Math.abs(dy); if (drag > 6) { view.x += dx; view.y += dy; clamp(); draw(); cv.style.cursor = 'grabbing'; } } pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0]-b[0], a[1]-b[1]), r = cv.getBoundingClientRect(); if (pinch) zoomAt(d/pinch, (a[0]+b[0])/2-r.left, (a[1]+b[1])/2-r.top); pinch = d; drag = 99; } return; } hover(toHex(e)); };
const endP = e => { const had = pts.delete(e.pointerId); cv.style.cursor = ''; pinch = 0; if (had && e.type === 'pointerup' && drag <= 6 && !pts.size) click(toHex(e)); };
cv.onpointerup = endP; cv.onpointercancel = endP; cv.onpointerleave = () => { $('tip').hidden = true; if (ui.path) { ui.path = null; draw(); } };
cv.addEventListener('wheel', e => { e.preventDefault(); if (!G) return; const r = cv.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY*(e.deltaMode ? .05 : .0014)), e.clientX-r.left, e.clientY-r.top); }, {passive:false});
let lastH = -2; function hover(h) { if (h === lastH && !ui.sel) return; lastH = h; const t = $('tip'); if (h < 0) { t.hidden = true; return; } const {m, occ, st} = G, u = occ[h] >= 0 ? st.units[occ[h]] : null, T = E.TERRAIN[m.t[h]], ob = m.objs.findIndex(o => o.h === h); t.hidden = false;
  t.innerHTML = `${u ? '<b>'+(hiddenU(u) ? 'Unidentified enemy' : esc(u.n)+' '+u.sp+'-'+u.mv)+'</b><br>' : ''}${esc((m.places.find(p => p.h === h)||{}).name ? m.places.find(p => p.h === h).name+', ' : '')}${T.name.toLowerCase()}${m.el ? ', '+m.el[h]+' m' : ''}${m.hill[h] ? ', high ground' : ''}${T.shift ? '. Defense shift '+T.shift : ''}${ob >= 0 ? '. Worth '+m.objs[ob].vp+' VP, held by '+esc(sideName(st.ctrl[ob])) : ''}`;
  const p = ui.sel && ui.reach && ui.reach.has(h) ? G.path(ui.sel, ui.reach, h) : null; if (p || ui.path) { ui.path = p; draw(); } }
addEventListener('keydown', e => { if ($('game').hidden || $('dlg').open || /SELECT|INPUT/.test(e.target.tagName)) return; const k = e.key.toLowerCase(), mv = {arrowleft:[80,0],arrowright:[-80,0],arrowup:[0,80],arrowdown:[0,-80]}[k], mid = [cv.width/cv._d/2, cv.height/cv._d/2], mine = human[G.st.cur] && !busy && !G.st.over;
  if (mv) { view.x += mv[0]; view.y += mv[1]; clamp(); draw(); e.preventDefault(); } else if (k === '+' || k === '=') zoomAt(1.2, ...mid); else if (k === '-') zoomAt(1/1.2, ...mid); else if (k === 'f') fit(); else if (mine && k === 'n' && G.st.phase === 'move') nextUnit(); else if (mine && k === 'z' && !e.ctrlKey && G.st.phase === 'move') undoMove(); else if (k === 'escape' && mine) { deselect(); ui.atk = ui.def = null; refresh(); } });
$('zi').onclick = () => zoomAt(1.25, cv.width/cv._d/2, cv.height/cv._d/2); $('zo').onclick = () => zoomAt(.8, cv.width/cv._d/2, cv.height/cv._d/2); $('zf').onclick = fit;
$('begin').onclick = () => begin(pick.b, pick.s); $('resume').onclick = () => { const s = LS.get('auto'); if (s) open(s); }; $('loadb').onclick = () => saves(false); $('loadf').onclick = () => file.click(); $('rules0').onclick = $('brules').onclick = rules; $('bforce').onclick = forces; $('bsave').onclick = () => saves(true); $('bmenu').onclick = menu; $('dx').onclick = () => $('dlg').close(); $('side').onchange = aims;
$('speed').value = LS.get('pace') || '420'; $('speed').onchange = () => LS.set('pace', $('speed').value);
new ResizeObserver(() => { if (G && !$('game').hidden) size(); else preview(); }).observe(document.body); const mapRO = new ResizeObserver(() => { if (G && !$('game').hidden) size(); }); mapRO.observe($('mapw'));
const hot = window.claude && window.claude.hot; if (hot && hot.snapshot) hot.snapshot(() => G && !$('game').hidden && !busy ? {g:pack()} : {});
const boot = d => { setup(); if (d && d.g) open(d.g); }; hot && hot.ready ? hot.ready(boot) : boot(hot && hot.data);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { bases.clear(); if ($('game').hidden) preview(); else draw(); });
window.__eh = {get G(){ return G; }, get ui(){ return ui; }, get busy(){ return busy; }, view, click};
}
