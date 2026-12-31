/* Eagles & Hexes: rules engine and computer opponent. No page code in here, so it also runs in Node for testing. */
(function (root) {
'use strict';
const SQ3 = Math.sqrt(3);
// hex sides, in order: NE, SE, S, SW, NW, N   (flat-top hexes, odd columns pushed down)
const NB_EVEN = [[1,-1],[1,0],[0,1],[-1,0],[-1,-1],[0,-1]];
const NB_ODD  = [[1,0],[1,1],[0,1],[-1,1],[-1,0],[0,-1]];

const TYPES = {
  i:{name:'Infantry',arm:'inf'}, g:{name:'Guard infantry',arm:'inf',guard:1},
  c:{name:'Light cavalry',arm:'cav'}, h:{name:'Heavy cavalry',arm:'cav',heavy:1}, G:{name:'Guard cavalry',arm:'cav',guard:1,heavy:1},
  a:{name:'Foot artillery',arm:'art'}, b:{name:'Horse artillery',arm:'art',horse:1}
};
const TERRAIN = {
  clear:{name:'Clear',cost:1,shift:0}, woods:{name:'Woods',cost:2,shift:1}, marsh:{name:'Marsh',cost:3,shift:0},
  village:{name:'Village',cost:1,shift:1}, town:{name:'Town',cost:1,shift:2}, fort:{name:'Strongpoint',cost:1,shift:2},
  lake:{name:'Water',cost:99,shift:0}
};
const CRT_COLS = ['1:3','1:2','1:1','3:2','2:1','3:1','4:1','5:1','6:1'];
const CRT_MIN  = [0, .5, 1, 1.5, 2, 3, 4, 5, 6];
const CRT = [ // rows = die 1..6
  ['DR','DR','DR','DR','DR','DE','DE','DE','DE'],
  ['AR','DR','DR','DR','DR','DR','DR','DE','DE'],
  ['AR','AR','DR','DR','DR','DR','DR','DR','DE'],
  ['AR','AR','AR','EX','DR','DR','DR','DR','DR'],
  ['AE','AR','AR','AR','EX','DR','DR','DR','DR'],
  ['AE','AE','AE','AE','AR','AR','DR','DR','DR']
];
const RESULT = {AE:'Attacker eliminated',AR:'Attacker retreats',EX:'Exchange of losses',DR:'Defender retreats',DE:'Defender eliminated'};

/* ---------- Map building: real geography in, hexes out ---------- */
function buildMap(b) {
  const hk = b.hex, cols = Math.max(6, Math.round(b.w / (hk * SQ3 / 2))), rows = Math.max(6, Math.round(b.h / hk));
  const N = cols * rows, S = hk / SQ3;                       // S = hex side in km
  const m = {cols, rows, N, S, hex:hk, t:new Array(N).fill('clear'), hill:new Uint8Array(N), edge:{}, road:{}, label:{}, places:[], bridges:{}};
  const P = p => b.geo ? [(p[1]-b.geo[1])*b.geo[2], (b.geo[0]-p[0])*111.2] : p;
  m.P = P;
  m.cx = i => S + (i % cols) * 1.5 * S;
  m.cy = i => ((i / cols | 0) + .5 + ((i % cols) & 1) / 2) * hk;
  m.nb = [];
  for (let i = 0; i < N; i++) {
    const c = i % cols, r = i / cols | 0, a = [];
    for (const [dc, dr] of (c & 1 ? NB_ODD : NB_EVEN)) { const x = c+dc, y = r+dr; a.push(x>=0&&y>=0&&x<cols&&y<rows ? y*cols+x : -1); }
    m.nb.push(a);
  }
  const near = (x, y) => { let k = 0, d = 1e9; for (let i = 0; i < N; i++) { const e = (m.cx(i)-x)**2 + (m.cy(i)-y)**2; if (e < d) d = e, k = i; } return k; };
  m.at = p => { const q = P(p); return near(q[0], q[1]); };
  m.near = near;
  const cube = i => { const c = i%cols, r = i/cols|0, z = r - ((c-(c&1))>>1); return [c, z, -c-z]; };
  const cubes = Array.from({length:N}, (_, i) => cube(i));
  m.dist = (a, b2) => { const p = cubes[a], q = cubes[b2]; return Math.max(Math.abs(p[0]-q[0]), Math.abs(p[1]-q[1]), Math.abs(p[2]-q[2])); };
  m.corner = (i, k) => [m.cx(i) + S*Math.cos(Math.PI/3*k), m.cy(i) + S*Math.sin(Math.PI/3*k)];
  m.ek = (a, c) => a < c ? a+'_'+c : c+'_'+a;
  // measured ground: heights in meters per hex; a step up of b.rise or more counts as uphill
  if (b.elev && b.elev.length !== N) throw new Error(b.name + ': height grid has ' + b.elev.length + ' values for ' + N + ' hexes');
  if (b.elev) { m.el = b.elev; m.rise = b.rise; m.nb.forEach((a, i) => { m.hill[i] = a.filter(j => j >= 0 && b.elev[i]-b.elev[j] >= b.rise).length >= 2 ? 1 : 0; }); }
  m.up = (a, c) => m.el ? m.el[c]-m.el[a] >= m.rise : !!(m.hill[c] && !m.hill[a]);
  const inside = (poly, x, y) => { let on = false; for (let i = 0, j = poly.length-1; i < poly.length; j = i++) { const [xi,yi] = poly[i], [xj,yj] = poly[j]; if ((yi>y)!==(yj>y) && x < (xj-xi)*(y-yi)/(yj-yi)+xi) on = !on; } return on; };
  const area = (list, fn) => (list||[]).forEach(poly => { const q = poly.map(P); let any = false; for (let i = 0; i < N; i++) if (inside(q, m.cx(i), m.cy(i))) { fn(i); any = true; } if (!any) { const c = q.reduce((s,p)=>[s[0]+p[0]/q.length,s[1]+p[1]/q.length],[0,0]); fn(near(c[0],c[1])); } });
  area(b.hills, i => m.hill[i] = 1);
  area(b.woods, i => m.t[i] = 'woods');
  area(b.marsh, i => m.t[i] = 'marsh');
  area(b.lakes, i => m.t[i] = 'lake');
  for (const p of b.places) { // [name, point, terrain, extra hexes]
    const h = m.at(p[1]); if (p[2]) m.t[h] = p[2]; if (p[2] !== 'clear') m.label[h] = p[0];
    m.places.push({name:p[0], h, t:p[2]});
    (p[3]||[]).forEach(q => { const k = m.at(q); m.t[k] = p[2]; });
  }
  // rivers follow hex sides: cheapest path along the vertex graph that hugs the real course
  const vid = {}, V = [], adj = [];
  const key = p => Math.round(p[0]*200)+','+Math.round(p[1]*200);
  const vert = p => { for (const dx of [0,-1,1]) for (const dy of [0,-1,1]) { const k = (Math.round(p[0]*200)+dx)+','+(Math.round(p[1]*200)+dy); if (k in vid) return vid[k]; } vid[key(p)] = V.length; V.push(p); adj.push([]); return V.length-1; };
  const sideOf = {};
  for (let i = 0; i < N; i++) for (let k = 0; k < 6; k++) {
    const j = m.nb[i][k]; if (j < 0) continue;
    const a = vert(m.corner(i, (k+5)%6)), c = vert(m.corner(i, k)), e = m.ek(i, j);
    if (!sideOf[e]) { sideOf[e] = [a, c]; adj[a].push([c, e]); adj[c].push([a, e]); }
  }
  m.side = e => sideOf[e].map(v => V[v]);
  const segd = (p, q) => { let d = 1e9; for (let i = 1; i < q.length; i++) { const [ax,ay] = q[i-1], [bx,by] = q[i], l = (bx-ax)**2+(by-ay)**2 || 1e-9, t = Math.max(0, Math.min(1, ((p[0]-ax)*(bx-ax)+(p[1]-ay)*(by-ay))/l)); d = Math.min(d, Math.hypot(p[0]-ax-t*(bx-ax), p[1]-ay-t*(by-ay))); } return d; };
  const nearV = p => { let k = 0, d = 1e9; V.forEach((v, i) => { if (!adj[i].length) return; const e = Math.hypot(v[0]-p[0], v[1]-p[1]); if (e < d) d = e, k = i; }); return k; };
  const water = (list, kind) => (list||[]).forEach(line => {
    const q = line.map(P), stops = q.map(nearV), used = new Set(); let cur = stops[0];
    for (let s = 1; s < stops.length; s++) {
      const D = {[cur]:0}, from = {}, open = new Set([cur]), done = new Set();
      while (open.size) {
        let u = null; for (const x of open) if (u === null || D[x] < D[u]) u = x;
        open.delete(u); done.add(u); if (u === stops[s]) break;
        for (const [v, e] of adj[u]) { if (done.has(v)) continue; const mid = [(V[u][0]+V[v][0])/2, (V[u][1]+V[v][1])/2], c = D[u] + .05*hk + segd(mid, q)**2/hk*4; if (!(v in D) || c < D[v]) { D[v] = c; from[v] = [u, e]; open.add(v); } }
      }
      let x = stops[s]; while (x !== cur && from[x]) { used.add(from[x][1]); x = from[x][0]; }
      cur = stops[s];
    }
    for (let again = true; again;) { // trim the little spurs left where a waypoint lay off the course
      again = false; const deg = {}; for (const e of used) for (const v of sideOf[e]) deg[v] = (deg[v]||0)+1;
      for (const e of [...used]) if (sideOf[e].some(v => deg[v] === 1 && v !== stops[0] && v !== stops[stops.length-1])) { used.delete(e); again = true; }
    }
    for (const e of used) if (m.edge[e] !== 'river') m.edge[e] = kind;
  });
  water(b.streams, 'stream'); water(b.rivers, 'river');
  // roads run hex center to hex center
  (b.roads||[]).forEach(line => {
    const q = line.map(P); let prev = -1;
    for (let s = 1; s < q.length; s++) { const L = Math.hypot(q[s][0]-q[s-1][0], q[s][1]-q[s-1][1]), n = Math.ceil(L/hk*3); for (let k = 0; k <= n; k++) { const h = near(q[s-1][0]+(q[s][0]-q[s-1][0])*k/n, q[s-1][1]+(q[s][1]-q[s-1][1])*k/n); if (h === prev) continue; if (prev >= 0 && m.nb[prev].includes(h)) { const e = m.ek(prev, h); m.road[e] = 1; if (m.t[h]==='lake') m.t[h] = 'marsh'; if (m.t[prev]==='lake') m.t[prev]='marsh'; } prev = h; } }
  });
  for (const e in m.road) if (m.edge[e]) m.bridges[e] = 1;
  m.open = (a, c) => { const e = m.ek(a, c); return !(m.edge[e] === 'river' && !m.road[e]); };   // may units, fire and ZOC cross this side?
  m.link = m.nb.map((a, i) => a.filter(j => j >= 0 && m.t[j] !== 'lake' && m.t[i] !== 'lake' && m.open(i, j)));
  m.objs = b.objectives.map(o => ({name:o[0], h:m.at((b.places.find(p => p[0] === o[0])||[0,o[3]])[1]), vp:o[1], start:o[2]}));
  return m;
}
const defTerrain = (m, h) => { const t = TERRAIN[m.t[h]].shift; return t; };

/* ---------- Setting up ---------- */
function mapFor(battle, scen) { // a scenario may change which places count or which works are finished
  const base = battle.map || (battle.map = buildMap(battle)); if (!scen.extraObj && !scen.noFort) return base; if (scen._m) return scen._m;
  const m = Object.assign({}, base, {t:base.t.slice()});
  if (scen.extraObj) m.objs = scen.extraObj.map(o => ({name:o[0], h:base.at(battle.places.find(p => p[0] === o[0])[1]), vp:o[1], start:o[2]}));
  for (const n of scen.noFort||[]) { const p = battle.places.find(p => p[0] === n); [p[1], ...(p[3]||[])].forEach(q => { m.t[base.at(q)] = 'clear'; }); }
  return scen._m = m;
}
function parseForce(txt) { return txt.split(';').map(s => s.trim()).filter(Boolean).map(s => { const [n, t, sp] = s.split(':'); return {n:n.trim(), t:t.trim(), sp:+sp}; }); }

function newGame(battle, scen, opt) {
  opt = opt || {};
  const m = mapFor(battle, scen);
  const st = {v:3, battle:battle.id, scen:scen.id, turn:1, cur:scen.first, phase:'move', units:[], ctrl:m.objs.map(o => (scen.ctrl && o.name in scen.ctrl) ? scen.ctrl[o.name] : o.start), lost:[0,0], total:[0,0], seed:opt.seed || (Math.random()*2**31|0), log:[], over:null, fog:!!opt.fog, variant:null, pairs:null, stats:[0,0]};
  const G = wrap(st, battle, scen);
  let force = scen.force.slice();
  st.extras = (scen.extras||[]).filter(x => (opt.extras||[]).includes(x.id)).map(x => x.id);   // optional forces the player has added
  for (const x of scen.extras||[]) if (st.extras.includes(x.id)) force = force.concat(x.force);
  if (opt.noEdge) st.noEdge = 1;
  if (scen.variants) {
    let v = opt.variant; if (!v || v === 'random') v = scen.variants[G.rnd()*scen.variants.length|0].id;
    st.variant = v; st.variantHidden = !opt.variant || opt.variant === 'random';
    force = force.concat(scen.variants.find(x => x.id === v).force.map(x => Object.assign({v:1}, x)));
  }
  for (const f of force) {
    const list = parseForce(f.u), line = f.at.length === 1 ? [f.at[0], f.at[0]] : f.at;
    // spread the formation evenly along its line
    const q = line.map(m.P), seg = [0]; for (let i = 1; i < q.length; i++) seg.push(seg[i-1] + Math.hypot(q[i][0]-q[i-1][0], q[i][1]-q[i-1][1]));
    list.forEach((u, k) => {
      const d = list.length < 2 ? seg[seg.length-1]/2 : seg[seg.length-1]*k/(list.length-1); let i = 1; while (i < seg.length-1 && seg[i] < d) i++;
      const w = (d-seg[i-1])/((seg[i]-seg[i-1])||1), x = q[i-1][0]+(q[i][0]-q[i-1][0])*w, y = q[i-1][1]+(q[i][1]-q[i-1][1])*w;
      const T = TYPES[u.t], mv = battle.mv[T.arm==='art' ? (T.horse?'b':'a') : T.arm==='cav' ? (T.heavy?'h':'c') : 'i'];
      const o = {id:st.units.length, s:f.s, nat:f.nat, f:f.f, n:u.n, t:u.t, sp:u.sp, full:u.sp, mv, h:-1, arr:f.t||1, at:m.near(x, y), moved:0, fought:0, hit:0, dead:0};
      if (f.leave) o.leave = f.leave; if (f.v) o.v = 1;
      st.units.push(o); if (!f.v) st.total[f.s] += u.sp;   // secret reinforcements count towards morale only once they arrive
      if (!f.t || f.t <= 1) { o.h = G.freeNear(o.at, o, true); o.at = o.h; G.reindex(); }
    });
  }
  G.reindex(); G.claim();
  st.log.push({turn:1, txt:scen.name + ' begins.'});
  G.beginPlayerTurn();
  return G;
}

/* ---------- Game object: state plus all rules ---------- */
function wrap(st, battle, scen) {
  const m = mapFor(battle, scen);
  const G = {st, battle, scen, m};
  const occ = new Int16Array(m.N).fill(-1), zoc = [new Uint8Array(m.N), new Uint8Array(m.N)];
  G.occ = occ; G.zoc = zoc;
  const U = st.units;
  const live = G.live = s => U.filter(u => u.h >= 0 && !u.dead && (s === undefined || u.s === s));
  G.rnd = () => { let t = st.seed = (st.seed + 0x6D2B79F5) | 0; t = Math.imul(t ^ t>>>15, 1|t); t = t + Math.imul(t ^ t>>>7, 61|t) ^ t; return ((t ^ t>>>14)>>>0)/4294967296; };
  G.reindex = () => { occ.fill(-1); zoc[0].fill(0); zoc[1].fill(0); for (const u of U) if (u.h >= 0 && !u.dead) { occ[u.h] = u.id; for (const j of m.link[u.h]) zoc[u.s][j]++; } };
  const put = (u, h) => { if (u.h >= 0) { if (occ[u.h] === u.id) occ[u.h] = -1; for (const j of m.link[u.h]) zoc[u.s][j]--; } u.h = h; if (h >= 0) { occ[h] = u.id; for (const j of m.link[h]) zoc[u.s][j]++; } };
  G.put = put;
  G.info = t => { const x = scen.turns[t-1]; return x; };
  G.night = () => !!scen.turns[st.turn-1].night;
  G.noGuns = () => !!scen.turns[st.turn-1].mist;
  G.arm = u => TYPES[u.t].arm;
  const isArt = u => TYPES[u.t].arm === 'art', isCav = u => TYPES[u.t].arm === 'cav';
  G.freeNear = (h, u, setup) => { let best = -1, bd = 1e9; for (let i = 0; i < m.N; i++) if (occ[i] < 0 && m.t[i] !== 'lake' && (setup || !zoc[1-u.s][i]) && !(m.t[i]==='marsh' && !(u.t==='i'||u.t==='g'))) { const d = Math.hypot(m.cx(i)-m.cx(h), m.cy(i)-m.cy(h)); if (d < bd) bd = d, best = i; } return best; };
  G.claim = () => m.objs.forEach((o, k) => { const u = occ[o.h]; if (u >= 0) st.ctrl[k] = U[u].s; });
  G.say = txt => st.log.push({turn:st.turn, s:st.cur, txt});

  /* movement */
  G.step = (u, a, b2) => {           // cost to go from hex a to adjacent hex b2, or 99
    const t = m.t[b2]; if (t === 'lake' || !m.open(a, b2)) return 99;
    const e = m.ek(a, b2); if (m.road[e]) return .5;
    if (t === 'marsh' && (isCav(u) || isArt(u))) return 99;
    let c = TERRAIN[t].cost; if (m.up(a, b2)) c++; if (m.edge[e] === 'stream') c++;
    return c;
  };
  G.locked = u => !G.night() && zoc[1-u.s][u.h] > 0;
  G.reach = u => {
    const out = new Map(); if (u.moved || u.h < 0 || G.locked(u)) return out;
    const E = zoc[1-u.s], night = G.night(), D = new Map([[u.h, 0]]), from = new Map(), q = [[0, u.h]];
    while (q.length) {
      let k = 0; for (let i = 1; i < q.length; i++) if (q[i][0] < q[k][0]) k = i;
      const [d, h] = q.splice(k, 1)[0]; if (d > D.get(h)) continue;
      if (h !== u.h && E[h]) continue;                       // rigid ZOC: entering ends the move
      let first = h === u.h;
      for (const j of m.link[h]) {
        if (occ[j] >= 0 && U[occ[j]].s !== u.s) continue; if (night && E[j]) continue;
        const c = G.step(u, h, j); if (c >= 99) continue;
        const nd = d + c; if (nd > u.mv && !first) continue; if (nd > u.mv && c > u.mv) { /* every unit may always move one hex */ }
        if (!D.has(j) || nd < D.get(j)) { D.set(j, nd); from.set(j, h); q.push([nd, j]); }
      }
    }
    for (const [h, d] of D) if (h !== u.h && occ[h] < 0) out.set(h, d);
    out.from = from; return out;
  };
  G.path = (u, reach, h) => { const p = [h]; let x = h, n = 0; while (x !== u.h && n++ < 99) { x = reach.from.get(x); p.unshift(x); } return p; };
  G.move = (u, h) => { put(u, h); u.moved = 1; G.claim(); };

  /* combat */
  G.foes = u => m.link[u.h].filter(j => occ[j] >= 0 && U[occ[j]].s !== u.s).map(j => U[occ[j]]);
  G.inRange = (a, d) => m.link[a.h].includes(d.h) ? 1 : (isArt(a) && m.dist(a.h, d.h) <= 2 && !G.noGuns() && !zoc[1-a.s][a.h]) ? 2 : 0;
  G.shift = (atk, defs) => {          // column shift and its reasons
    const adjs = atk.filter(a => defs.some(d => m.link[a.h].includes(d.h))), why = [];
    let worst = 0, wn = [];
    for (const d of defs) {
      let s = 0; const r = [], t = m.t[d.h], a = adjs.filter(x => m.link[x.h].includes(d.h));
      if (TERRAIN[t].shift) { s += TERRAIN[t].shift; r.push([-TERRAIN[t].shift, 'defender in '+TERRAIN[t].name.toLowerCase()]); }
      if (a.length ? a.every(x => m.up(x.h, d.h)) : m.hill[d.h]) { s++; r.push([-1, 'attacking uphill']); }
      if (a.length) {
        const w = a.map(x => m.edge[m.ek(x.h, d.h)]);
        if (w.every(x => x === 'river')) { s += 2; r.push([-2, 'all across a bridge']); }
        else if (w.every(x => x)) { s++; r.push([-1, 'all across water']); }
      }
      if (s > worst) worst = s, wn = r;
    }
    why.push(...wn); let sh = -worst; if (worst > 3) { sh = -3; why.push([worst-3, 'terrain never exceeds 3 columns']); }
    const arms = new Set(atk.map(G.arm)); if (arms.size === 3 && defs.every(d => !TERRAIN[m.t[d.h]].shift)) { sh++; why.push([1, 'combined arms']); }
    const ed = scen.edge && !st.noEdge && atk.length ? scen.edge[atk[0].s] : 0; if (ed) { sh += ed; why.push([ed, scen.edgeWhy]); }   // leadership and training, kept apart from numbers
    if (atk.length && st.shaken && st.shaken[atk[0].s]) { sh--; why.push([-1, 'attacker’s army is shaken']); }
    return {sh, why};
  };
  G.power = (a, defs) => isCav(a) && defs.some(d => TERRAIN[m.t[d.h]].shift) ? a.sp/2 : a.sp;
  G.seen = (u, viewer) => !st.fog || u.s === viewer || live(viewer).some(v => m.dist(v.h, u.h) <= 2);
  const est = (u, viewer) => u.s === viewer || !st.fog || u._seen ? u.sp : 5;
  G.odds = (atk, defs) => {
    let A = 0, D = 0; const v = atk.length ? atk[0].s : 0;
    for (const a of atk) A += G.power(a, defs); for (const d of defs) D += d.sp;
    let c = 0; const r = A/D; while (c < 8 && r >= CRT_MIN[c+1]) c++;
    const {sh, why} = G.shift(atk, defs); const col = Math.max(0, Math.min(8, c+sh));
    return {A, D, base:c, col, sh, why, bombard:atk.every(a => !defs.some(d => m.link[a.h].includes(d.h)))};
  };
  // Obligations are fixed when the combat phase opens
  G.openCombat = () => {
    st.phase = 'combat'; st.pairs = []; for (const u of live()) u.fought = u.hit = 0;
    if (!G.night()) for (const a of live(st.cur)) for (const d of G.foes(a)) st.pairs.push([a.id, d.id]);
  };
  const duePairs = () => (st.pairs||[]).filter(([a, d]) => { a = U[a]; d = U[d]; return !a.dead && !d.dead && a.h >= 0 && d.h >= 0 && !a.fought && !d.hit && m.link[a.h].includes(d.h); });
  G.due = () => { const p = duePairs(); return {pairs:p, atk:[...new Set(p.map(x => x[0]))].map(i => U[i]), foe:[...new Set(p.map(x => x[1]))].map(i => U[i])}; };
  G.canJoin = (a, d) => !a.fought && !d.hit && a.s === st.cur && d.s !== st.cur && !G.night() && G.inRange(a, d) > 0;
  G.checkAttack = (atk, defs) => {     // '' if legal, otherwise the reason in plain words
    if (!atk.length) return 'Choose at least one attacking unit.'; if (!defs.length) return 'Choose an enemy unit to attack.';
    for (const a of atk) if (!defs.some(d => G.canJoin(a, d))) return a.n + ' cannot reach any of the defenders chosen.';
    for (const d of defs) if (!atk.some(a => G.canJoin(a, d))) return 'Nobody chosen can reach ' + d.n + '.';
    const rest = duePairs().filter(([a]) => !atk.includes(U[a])), restA = duePairs().filter(([, d]) => !defs.includes(U[d]));
    for (const a of new Set(rest.map(p => p[0]))) if (!restA.some(p => p[0] === a)) return U[a].n + ' is next to these defenders only, so it must join this attack.';
    return '';
  };
  const kill = (u, why) => { put(u, -1); u.dead = st.turn; const w = TYPES[u.t].guard ? 2 : 1; st.lost[u.s] += u.sp*w; };
  const half = u => Math.ceil(u.full/2);
  G.canFlip = u => u.full >= 3 && u.sp === u.full;           // stronger units have a reduced side
  const step = u => { if (!G.canFlip(u)) { kill(u); return false; } const w = TYPES[u.t].guard ? 2 : 1; st.lost[u.s] += (u.sp-half(u))*w; u.sp = half(u); return true; };
  G.retreats = u => m.link[u.h].filter(j => occ[j] < 0 && !zoc[1-u.s][j] && G.step(u, u.h, j) < 99);
  const pushable = (u, seen) => { // friends that can be shoved aside
    const out = []; for (const j of m.link[u.h]) if (occ[j] >= 0 && U[occ[j]].s === u.s && !seen.has(occ[j]) && !zoc[1-u.s][j] && G.step(u, u.h, j) < 99) { const f = U[occ[j]], s2 = new Set(seen).add(f.id); if (s2.size > 5) continue; const free = G.retreats(f); if (free.length) out.push([f, null]); else { const deeper = pushable(f, s2); if (deeper.length) out.push([f, deeper[0]]); } } return out; };
  const shove = ([f, next]) => { const from = f.h; if (next) shove(next); const r = G.retreats(f); if (r.length) put(f, bestRetreat(f, r)); return from; };
  G.canRetreat = u => G.retreats(u).length > 0 || pushable(u, new Set([u.id])).length > 0;
  function bestRetreat(u, opts) {
    const foes = live(1-u.s); let best = opts[0], bs = -1e9;
    for (const h of opts) { let s = defTerrain(m, h)*.8 + m.hill[h]*.4, dmin = 99; for (const f of foes) dmin = Math.min(dmin, m.dist(h, f.h)); s += Math.min(dmin, 4)*1.2; for (const j of m.link[h]) { if (occ[j] >= 0 && U[occ[j]].s === u.s) s += .3; if (occ[j] < 0 && !zoc[1-u.s][j]) s += .25; } const o = m.objs.find(o => o.h === h); if (o) s += o.vp*.4; if (s > bs) bs = s, best = h; }
    return best;
  }
  G.bestRetreat = bestRetreat;
  async function retreat(u, ctl, out) {
    const r = G.retreats(u); if (r.length) { const h = ctl && ctl.retreat && r.length > 1 ? await ctl.retreat(u, r) : bestRetreat(u, r); const from = u.h; put(u, h); if (ctl && ctl.shift) await ctl.shift(u, from, h); return true; }
    const p = pushable(u, new Set([u.id])); if (p.length) { const h = p[0][0].h; shove(p[0]); if (occ[h] < 0) { const from = u.h; put(u, h); if (ctl && ctl.shift) await ctl.shift(u, from, h); return true; } }
    out.cut.push(u.id); if (step(u)) return 'stood'; return false;
  }
  G.fight = async (atk, defs, ctl) => {
    const o = G.odds(atk, defs), die = 1 + (G.rnd()*6|0), res = CRT[die-1][o.col], near = atk.filter(a => defs.some(d => m.link[a.h].includes(d.h)));
    const out = {o, die, res, atk:atk.map(a => a.id), defs:defs.map(d => d.id), lost:[], ran:[], cut:[], flip:[], from:defs.map(d => d.h), note:''};
    atk.forEach(a => a.fought = 1); defs.forEach(d => d.hit = 1);
    if (ctl && ctl.rolled) await ctl.rolled(out);
    const names = l => l.map(u => u.n).join(', '), lose = u => { out.lost.push(u.id); };
    const vac = [];
    if (o.bombard && (res === 'AE' || res === 'AR' || res === 'EX')) out.note = 'No effect: artillery firing from two hexes away is never hurt.';
    else if (res === 'AE') { near.forEach(a => { kill(a); lose(a); }); }
    else if (res === 'AR') { for (const a of near) { const q = await retreat(a, ctl, out); if (!q) lose(a); else if (q === 'stood') out.flip.push(a.id); else out.ran.push(a.id); } }
    else if (res === 'DE') { defs.forEach(d => { vac.push(d.h); kill(d); lose(d); }); }
    else if (res === 'EX') {           // both sides lose a step; the attacker gives up at least as many points as the defender lost
      const cost = u => G.canFlip(u) ? u.sp-half(u) : u.sp, hurt = u => step(u) ? out.flip.push(u.id) : lose(u);
      const D = defs.reduce((q, d) => q+cost(d), 0), pool = near.slice().sort((a, b2) => cost(a)-cost(b2)); defs.forEach(d => { const h = d.h; hurt(d); if (d.dead) vac.push(h); });
      let pick = null, bs = 1e9; for (let k = 1; k < 1<<Math.min(pool.length, 8); k++) { let q = 0; const l = []; pool.forEach((u, i) => { if (k>>i&1) { q += cost(u)*(TYPES[u.t].guard?1.01:1); l.push(u); } }); if (q >= D && q < bs) bs = q, pick = l; }
      (pick || pool).forEach(hurt);
    } else if (res === 'DR') { for (const d of defs) { const h = d.h; const q = await retreat(d, ctl, out); if (!q) lose(d); else if (q === 'stood') out.flip.push(d.id); else out.ran.push(d.id); if (occ[h] < 0) vac.push(h); } }
    G.claim();
    // advance after combat: one unit into each vacated hex, never artillery
    for (const h of vac) {
      if (occ[h] >= 0) continue; const can = near.filter(a => !a.dead && a.h >= 0 && G.arm(a) !== 'art' && m.link[a.h].includes(h) && !out.adv?.includes(a.id) && G.step(a, a.h, h) < 99);
      if (!can.length) continue;
      const who = ctl && ctl.advance ? await ctl.advance(can, h, out) : aiAdvance(can, h);
      if (who) { const from = who.h; put(who, h); (out.adv = out.adv||[]).push(who.id); if (ctl && ctl.shift) await ctl.shift(who, from, h); G.claim(); }
    }
    const lostTxt = out.lost.length ? ' Lost: ' + names(out.lost.map(i => U[i])) + '.' : '', cutTxt = out.flip.length ? ' Reduced: ' + names(out.flip.map(i => U[i])) + '.' : '';
    G.say(names(atk) + ' attack ' + names(defs) + ' at ' + CRT_COLS[o.col] + ', roll ' + die + ': ' + RESULT[res].toLowerCase() + '.' + (out.note ? ' ' + out.note : lostTxt + cutTxt));
    G.morale(); return out;
  };

  /* morale and victory */
  G.limit = s => [Math.round(st.total[s]*scen.shaken[s]), Math.round(st.total[s]*scen.broken[s])];
  G.morale = () => {
    st.shaken = st.shaken || [0,0];
    for (const s of [0,1]) { const [a, b2] = G.limit(s); if (!st.shaken[s] && st.lost[s] >= a) { st.shaken[s] = st.turn; G.say(battle.army[s] + ' is shaken: its attacks now shift one column left.'); } if (!st.over && st.lost[s] >= b2) finish(1-s, battle.army[s] + ' breaks and leaves the field.'); }
  };
  G.vp = s => { let v = 0; m.objs.forEach((o, k) => { if (st.ctrl[k] === s) v += o.vp; }); return v + Math.floor(st.lost[1-s]/st.total[1-s]*20); };
  G.margin = () => G.vp(0) - G.vp(1) - scen.need;      // above 0 favours the French
  function finish(win, why) { st.over = {win, why, vp:[G.vp(0), G.vp(1)], margin:G.margin()}; G.say(why); }
  const LV = d => d >= 12 ? 'Decisive victory' : d >= 5 ? 'Victory' : d >= 1 ? 'Marginal victory' : 'Draw';
  G.level = () => st.over ? (st.over.broke || /breaks/.test(st.over.why) ? 'Decisive victory' : LV(Math.abs(st.over.margin))) : '';

  G.beginPlayerTurn = () => {
    st.phase = 'move'; st.pairs = null; for (const u of U) u.moved = u.fought = u.hit = 0;
    const came = [];
    for (const u of U) if (u.h < 0 && !u.dead && u.arr <= st.turn && u.s === st.cur) { const h = G.freeNear(u.at, u); if (h >= 0) { put(u, h); came.push(u); if (u.v) st.total[u.s] += u.full; } }
    for (const u of U) if (u.leave && u.h >= 0 && !u.dead && st.turn >= u.leave && u.s === st.cur) { put(u, -1); u.dead = st.turn; u.gone = 1; G.say(u.n + ' goes over to the enemy and leaves the line.'); }
    if (G.night()) { const back = live(st.cur).filter(u => u.sp < u.full && !live(1-u.s).some(e => m.dist(e.h, u.h) <= 2)); back.forEach(u => { st.lost[u.s] -= (u.full-u.sp)*(TYPES[u.t].guard ? 2 : 1); u.sp = u.full; }); if (back.length) G.say('Rallied overnight: ' + back.map(u => u.n).join(', ') + '.'); }
    G.claim(); if (came.length) G.say('Reinforcements: ' + came.map(u => u.n).join(', ') + '.');
    G.came = came; return came;
  };
  G.endPlayerTurn = () => {
    if (st.over) return; st.cur = 1-st.cur;
    if (st.cur === scen.first) { st.turn++; if (st.turn > scen.turns.length) { st.turn = scen.turns.length; const d = G.margin(); finish(d > 0 ? 0 : d < 0 ? 1 : -1, 'Night falls. The battle is over.'); return; } }
    G.beginPlayerTurn();
  };

  /* ---------- Computer opponent ---------- */
  const fields = {};
  const field = (goal, u) => { // travel distance to a goal hex, ignoring units
    const k = goal + (isCav(u)||isArt(u) ? 'c' : 'i'); if (fields[k]) return fields[k];
    const D = new Float32Array(m.N).fill(999); D[goal] = 0; const q = [goal]; while (q.length) { const h = q.shift(); for (const j of m.link[h]) { const c = Math.min(G.step(u, j, h), 9); if (D[h]+c < D[j]-.01) { D[j] = D[h]+c; q.push(j); } } } return fields[k] = D; };
  const orderOf = u => { let o = null; for (const x of scen.orders||[]) if (x.s === u.s && (!x.f || u.f.startsWith(x.f)) && (x.from||1) <= st.turn && (x.to||99) >= st.turn) o = x; return o || {stance:scen.stance[u.s]}; };
  const objVal = h => { const o = m.objs.find(o => o.h === h); return o ? o.vp : 0; };
  let W = 1; // weight on own losses
  const value = (atk, defs) => {
    const v = atk[0].s; let A = 0, D = 0; for (const a of atk) A += G.power(a, defs); for (const d of defs) D += est(d, v);
    let c = 0; const r = A/D; while (c < 8 && r >= CRT_MIN[c+1]) c++;
    const col = Math.max(0, Math.min(8, c+G.shift(atk, defs).sh)), near = atk.filter(a => defs.some(d => m.link[a.h].includes(d.h)));
    let Dv = 0, DRv = 0, Av = 0, ARv = 0;
    for (const d of defs) { const g = TYPES[d.t].guard ? 1.6 : 1, e = est(d, v)*g, ov = objVal(d.h)*.8; Dv += e+ov; DRv += (G.canRetreat(d) ? e*.12 + .3 + ov : G.canFlip(d) ? e*.5 : e + ov); }
    for (const a of near) { const g = TYPES[a.t].guard ? 1.8 : 1; Av += a.sp*g; ARv += G.retreats(a).length ? a.sp*g*.12 : a.sp*g*(G.canFlip(a) ? .5 : .9); }
    let s = 0; for (let i = 0; i < 6; i++) { const x = CRT[i][col]; if (x === 'DE') s += Dv; else if (x === 'DR') s += DRv; else if (!near.length) continue; else if (x === 'EX') s += (Dv - Math.min(Av, D*1.15)*W)*.5; else if (x === 'AR') s -= ARv*W; else s -= Av*W; }
    return s/6;
  };
  function planCombat(s, iters, phase) { // split every obligatory fight into battles with the best expected result
    const mine = live(s).filter(a => !a.fought), A = [], opt = [], cover = new Map();
    for (const a of mine) {
      let f = G.foes(a).filter(d => !d.hit); if (phase) f = f.filter(d => st.pairs.some(p => p[0] === a.id && p[1] === d.id));
      if (f.length) { A.push([a, f]); f.forEach(d => { if (!cover.has(d.id)) cover.set(d.id, []); cover.get(d.id).push(A.length-1); }); }
    }
    if (!G.noGuns()) for (const a of mine) if (isArt(a) && !zoc[1-s][a.h]) { const f = live(1-s).filter(d => !d.hit && m.dist(a.h, d.h) === 2); if (f.length) opt.push([a, f]); }
    const nA = A.length, all = A.concat(opt), D = [...cover.keys()]; if (!all.length) return {score:0, battles:[]};
    const pick = new Int16Array(all.length); // index into that unit's target list, -1 = holds fire
    all.forEach((x, i) => pick[i] = i < nA ? (x[1].map((d, k) => [est(d, s)+defTerrain(m, d.h)*2, k]).sort((p, q) => p[0]-q[0])[0][1]) : -1);
    const cache = new Map();
    const build = () => {
      const g = new Map(), of = {}; for (let i = 0; i < all.length; i++) if (pick[i] >= 0) { const d = all[i][1][pick[i]].id; if (!g.has(d)) g.set(d, {a:[], d:[d]}); g.get(d).a.push(i); of[i] = g.get(d); }
      const bs = [...new Set(g.values())]; let t = 0; for (const b2 of bs) { const k = b2.a.slice().sort((p,q)=>p-q).join()+'|'+b2.d.slice().sort((p,q)=>p-q).join(); let v = cache.get(k); if (v === undefined) { v = value(b2.a.map(i => all[i][0]), b2.d.map(i => U[i])); cache.set(k, v); } b2.v = v; t += v; }
      return [t, bs];
    };
    let [best, bb] = build(); let seed = 7; const R = n => (seed = (Math.imul(seed, 1103515245)+12345)&0x7fffffff, (seed>>>12) % n);
    for (let k = 0; k < iters; k++) { const i = R(all.length), n = all[i][1].length, o = pick[i], lo = i < nA ? 0 : -1; const p = lo + R(n-lo); if (p === o) continue; pick[i] = p; const [t, bs] = build(); if (t > best+1e-9) best = t, bb = bs; else pick[i] = o; }
    if (phase) for (let again = 2; again--;) for (let i = 0; i < all.length; i++) for (let p = i < nA ? 0 : -1; p < all[i][1].length; p++) { const o = pick[i]; if (p === o) continue; pick[i] = p; const [t, bs] = build(); if (t > best+1e-9) best = t, bb = bs; else pick[i] = o; }
    return {score:best, battles:bb.map(b2 => ({atk:b2.a.map(i => all[i][0]), defs:b2.d.map(i => U[i]), v:b2.v}))};
  }
  G.planCombat = planCombat;
  G.aiMoves = () => {                 // decides and applies all moves; returns them in order for the page to animate
    const s = st.cur, me = live(s), foe = live(1-s), done = []; if (!me.length) return done;
    if (st.fog) for (const f of foe) f._seen = me.some(v => m.dist(v.h, f.h) <= 2);
    const night = G.night(), ord = new Map(me.map(u => [u.id, orderOf(u)]));
    const free = u => { const o = ord.get(u.id); return !u.moved && !(o.stance === 'wait' && !foe.some(f => m.dist(f.h, u.h) <= (o.wake||4))); };
    const go = (u, h, from) => { const r = from || G.reach(u), p = G.path(u, r, h); done.push({u:u.id, from:u.h, to:h, path:p}); };
    const lossesLeft = (G.limit(s)[1]-st.lost[s])/G.limit(s)[1], atkMode = scen.stance[s] !== 'defend';
    const bold = scen.bold ? scen.bold[s] : 1; W = ((atkMode ? .95 : 1.25) + (lossesLeft < .3 ? .4 : 0))*bold;
    if (!night) {
      let base = planCombat(s, 60).score;
      for (let pass = 0; pass < 2; pass++) {
        const reach = new Map(); for (const u of me) if (free(u) && !G.locked(u)) reach.set(u.id, G.reach(u));
        const targets = foe.filter(f => f.h >= 0 && !f.dead).map(f => { let p = objVal(f.h)*3 - f.sp*.2 - defTerrain(m, f.h)*2; if (m.link[f.h].some(j => occ[j] >= 0 && U[occ[j]].s === s)) p += 8; for (const o of m.objs) if (st.ctrl[m.objs.indexOf(o)] !== s) p += o.vp/(1+m.dist(o.h, f.h)); p += G.retreats(f).length < 3 ? 3 : 0; return [p, f]; }).sort((a, b2) => b2[0]-a[0]);
        for (const [, f] of targets) {
          const ring = m.link[f.h].filter(h => occ[h] < 0); const cand = [];
          for (const u of me) { const r = reach.get(u.id); if (!r || u.moved) continue; const o = ord.get(u.id); if (o.stance === 'hold') o.leash = o.leash || 1; if ((o.stance === 'defend' || o.stance === 'hold') && o.leash && !ring.some(h => r.has(h) && m.dist(h, u.h) <= o.leash)) continue;
            if (isArt(u)) { if (G.noGuns()) continue; for (const [h] of r) if (m.dist(h, f.h) === 2 && !zoc[1-s][h] && occ[h] < 0) cand.push([u, h, u.sp + defTerrain(m, h)*.3 - .5]); }
            else for (const h of ring) if (r.has(h)) { let q = u.sp*(isCav(u) && defTerrain(m, f.h) ? .5 : 1) + defTerrain(m, h)*.7 + m.hill[h]*.8; for (const j of m.link[h]) if (occ[j] >= 0 && occ[j] !== f.id && U[occ[j]].s !== s) q -= est(U[occ[j]], s)*.35; const w = m.edge[m.ek(h, f.h)]; if (w) q -= 1; if (TYPES[u.t].guard && lossesLeft > .5 && st.turn < scen.turns.length*.5) q -= 4; cand.push([u, h, q]); } }
          if (!cand.length) continue; cand.sort((a, b2) => b2[2]-a[2]);
          const used = [], home = new Map(); let bestK = 0, bestS = base, cur = base;
          for (let k = 0; k < 6; k++) { const c = cand.find(([u, h]) => !home.has(u.id) && occ[h] < 0); if (!c) break; home.set(c[0].id, c[0].h); put(c[0], c[1]); used.push(c); const t = planCombat(s, 50).score; cur = t; if (t > bestS + .15 + k*.12) bestS = t, bestK = k+1; }
          for (let k = used.length-1; k >= bestK; k--) put(used[k][0], home.get(used[k][0].id));
          if (bestK && bestS > base + (atkMode ? .35*bold : .9)) { for (let k = 0; k < bestK; k++) { const [u, h] = used[k]; const to = u.h; u.moved = 1; const r = reach.get(u.id), p = [h]; let x = h, n = 0; while (x !== home.get(u.id) && n++ < 99) { x = r.from.get(x); p.unshift(x); } done.push({u:u.id, from:home.get(u.id), to:h, path:p}); } base = planCombat(s, 60).score; }
          else for (let k = bestK-1; k >= 0; k--) put(used[k][0], home.get(used[k][0].id));
        }
      }
    }
    // everyone else maneuvers: towards the goal, on good ground, out of enemy reach unless holding something
    const threat = new Float32Array(m.N); for (const f of foe) for (let h = 0; h < m.N; h++) { const d = m.dist(f.h, h); if (d <= 5) threat[h] += est(f, s)*(d <= 2 ? 1 : d === 3 ? .7 : d === 4 ? .35 : .15); }
    const rest = me.filter(u => free(u) && !G.locked(u)).sort((a, b2) => { const k = u => { const o = ord.get(u.id); return o.goal ? field(m.at(o.goal), u)[u.h] : Math.min(...foe.map(f => m.dist(f.h, u.h)), 99); }; return k(a)-k(b2); });
    const guardCount = {}; for (const u of me) for (const o of m.objs) if (u.h === o.h) guardCount[o.h] = 1;
    for (const u of rest) {
      const o = ord.get(u.id); if (o.stance === 'hold' && u.h === u.at) { u.moved = 1; continue; } const r = G.reach(u); if (!r.size) continue;
      let goal = o.stance === 'hold' ? u.at : o.goal ? m.at(o.goal) : -1; const def = o.stance !== 'attack';
      if (goal < 0) { let b2 = -1e9; m.objs.forEach((x, k) => { const mineNow = st.ctrl[k] === s, d = field(x.h, u)[u.h]; let v = x.vp*1.2 - d*(def ? 1.1 : .7); if (def ? !mineNow : mineNow) v -= def ? 7 : 6; if (mineNow) v += Math.min(4, threat[x.h]*.15) - (guardCount[x.h] && u.h !== x.h ? 2 : 0); if (v > b2) b2 = v, goal = x.h; }); }
      if (goal < 0) continue; const F = field(goal, u), art = isArt(u); let best = u.h, bs = -1e9;
      const score = h => {
        const own = objVal(h); let v = -F[h]*(def ? .45 : .9);
        v += (defTerrain(m, h)*.7 + m.hill[h]*.5)*(def ? 1.5 : .8)*(threat[h] > 3 ? 1 : .3); if (own) v += own*(st.ctrl[m.objs.findIndex(q => q.h === h)] === s ? (threat[h] > 2 ? 1.1 : .3) : 2.2);
        let fr = 0; for (const j of m.link[h]) if (occ[j] >= 0 && occ[j] !== u.id && U[occ[j]].s === s) fr++; v += Math.min(fr, 2)*.45 - (fr > 3 ? .5 : 0);
        const ratio = threat[h]/(u.sp + fr*4 + 1); v -= Math.max(0, ratio-(def ? 1.6 : 2.4))*(own ? .5 : 1.2); if (art) { v -= threat[h] > 0 && fr < 2 ? 2.5 : 0; for (const f of foe) if (m.dist(f.h, h) === 2) { v += .8; break; } }
        if (h === u.h) v += def ? .8 : .1; return v; };
      if (!zoc[1-s][u.h]) bs = score(u.h); for (const [h] of r) { if (zoc[1-s][h] && !night) continue; if (occ[h] >= 0) continue; const v = score(h); if (v > bs) bs = v, best = h; }
      if (best !== u.h) { done.push({u:u.id, from:u.h, to:best, path:G.path(u, r, best)}); put(u, best); } u.moved = 1; if (objVal(best)) guardCount[best] = 1;
    }
    G.claim(); return done;
  };
  function aiAdvance(can, h) {
    const s = can[0].s, ob = objVal(h); let T = 0, F = 0; for (const u of live(1-s)) if (m.dist(u.h, h) <= 2) T += u.sp; for (const u of live(s)) if (m.dist(u.h, h) <= 1) F += u.sp;
    const pool = can.slice().sort((a, b2) => (b2.sp - (isCav(b2)?1:0) - (TYPES[b2.t].guard?3:0)) - (a.sp - (isCav(a)?1:0) - (TYPES[a.t].guard?3:0))); const better = defTerrain(m, h) + m.hill[h] > defTerrain(m, pool[0].h) + m.hill[pool[0].h];
    if (objVal(pool[0].h) > ob && T > 0) return pool[1] && (ob || better) ? pool[1] : null;
    return ob || better || T < F*1.3 ? pool[0] : null;
  }
  G.aiAdvance = aiAdvance;
  G.aiNextBattle = () => { if (G.night()) return null; W = (scen.stance[st.cur] === 'defend' ? 1.25 : .95)*(scen.bold ? scen.bold[st.cur] : 1); const p = planCombat(st.cur, 300, true), due = new Set(G.due().atk.map(a => a.id));
    let l = p.battles.filter(b2 => b2.v > .05 || b2.atk.some(a => due.has(a.id))); l.sort((a, b2) => b2.v-a.v);
    for (const b2 of l) if (!G.checkAttack(b2.atk, b2.defs)) return b2;
    const d = G.due(); if (d.pairs.length) { const defs = d.foe, atk = d.atk; return {atk, defs, v:-1}; } return null; };
  G.reindex(); return G;
}
root.Eng = {TYPES, TERRAIN, CRT, CRT_COLS, CRT_MIN, RESULT, buildMap, mapFor, newGame, wrap, parseForce};
})(typeof window !== 'undefined' ? window : globalThis);
