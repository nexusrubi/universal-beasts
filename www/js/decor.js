// Arena dressing: textured level geometry, loose props and per-arena scenery (all procedural).
import * as THREE from 'three';

export function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; if (repeat) t.repeat.set(...repeat); t.anisotropy = 4; return t;
}
const rand = (a, b) => a + Math.random() * (b - a);
const noise = (x, w, h, amt, n = 2500) => { for (let i = 0; i < n; i++) { x.fillStyle = `rgba(${Math.random() > .5 ? '255,255,255' : '0,0,0'},${Math.random() * amt})`; x.fillRect(Math.random() * w, Math.random() * h, 2, 2); } };

/* ------------------------------------------------------------ shared textures (lazy) */
let T = null;
function textures() {
  if (T) return T;
  T = {};
  T.planks = canvasTex(256, 256, (x, w, h) => {
    for (let i = 0; i < 8; i++) {
      x.fillStyle = ['#a66a3f', '#9a6038', '#b07446', '#a2683c'][i % 4]; x.fillRect(0, i * 32, w, 30);
      for (let k = 0; k < 18; k++) { x.strokeStyle = 'rgba(70,40,20,.25)'; x.beginPath(); const yy = i * 32 + rand(3, 27); x.moveTo(0, yy); x.bezierCurveTo(w * .3, yy + rand(-3, 3), w * .6, yy + rand(-3, 3), w, yy); x.stroke(); }
      x.fillStyle = '#5a3519'; x.fillRect(0, i * 32 + 30, w, 2);
      const j = (i * 97) % w; x.fillRect(j, i * 32, 2, 30);
      x.fillStyle = '#3a2a20'; for (const nx of [j + 8, (j + 120) % w]) { x.beginPath(); x.arc(nx, i * 32 + 8, 1.6, 0, 7); x.arc(nx, i * 32 + 22, 1.6, 0, 7); x.fill(); }
    }
    noise(x, w, h, .08);
  });
  T.crate = canvasTex(128, 128, (x, w, h) => {
    x.fillStyle = '#c98b4a'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) { x.fillStyle = i % 2 ? '#bf8143' : '#cf9352'; x.fillRect(0, i * 32, w, 31); }
    x.strokeStyle = '#7a4c22'; x.lineWidth = 12; x.strokeRect(6, 6, w - 12, h - 12);
    x.beginPath(); x.moveTo(10, 10); x.lineTo(w - 10, h - 10); x.stroke();
    x.fillStyle = 'rgba(40,20,0,.5)'; x.font = 'bold 18px sans-serif'; x.fillText('FRAGILE', 30, 60); noise(x, w, h, .08, 800);
  });
  T.hazard = canvasTex(128, 32, (x, w, h) => { x.fillStyle = '#f2c14e'; x.fillRect(0, 0, w, h); x.fillStyle = '#222'; for (let i = -2; i < 10; i++) { x.beginPath(); x.moveTo(i * 16, h); x.lineTo(i * 16 + 8, h); x.lineTo(i * 16 + 16, 0); x.lineTo(i * 16 + 8, 0); x.fill(); } });
  T.metal = canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = '#7a8799'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 64; i++) for (let j = 0; j < 64; j++) if ((i + j) % 2 === 0) { x.fillStyle = 'rgba(255,255,255,.10)'; x.save(); x.translate(i * 4 + 2, j * 4 + 2); x.rotate((i % 2 ? 1 : -1) * .8); x.fillRect(-1.6, -.5, 3.2, 1); x.restore(); }
    x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 2; x.strokeRect(1, 1, w - 2, h - 2);
    x.fillStyle = 'rgba(30,30,30,.5)'; for (const [a, b] of [[8, 8], [w - 8, 8], [8, h - 8], [w - 8, h - 8]]) { x.beginPath(); x.arc(a, b, 3, 0, 7); x.fill(); }
    for (let i = 0; i < 10; i++) { const gr = x.createRadialGradient(rand(0, w), rand(0, h), 0, rand(0, w), rand(0, h), rand(20, 60)); gr.addColorStop(0, 'rgba(120,70,30,.18)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, w, h); }
  });
  T.rug = canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = '#7a2e3a'; x.fillRect(0, 0, w, h);
    for (let r = 0; r < 6; r++) { x.strokeStyle = ['#e8c37a', '#2e4a7a', '#e8c37a', '#a8453f', '#f0e2c0', '#2e4a7a'][r]; x.lineWidth = 7; x.strokeRect(10 + r * 14, 10 + r * 14, w - 20 - r * 28, h - 20 - r * 28); }
    x.fillStyle = '#f0e2c0'; for (let i = 0; i < 4; i++) { x.save(); x.translate(w / 2, h / 2); x.rotate(i * Math.PI / 2); x.beginPath(); x.moveTo(0, -30); x.lineTo(14, 0); x.lineTo(0, 30); x.lineTo(-14, 0); x.fill(); x.restore(); }
    noise(x, w, h, .1, 4000);
  });
  T.wall = canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = '#6e5545'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 16; i++) { x.fillStyle = i % 2 ? 'rgba(255,255,255,.04)' : 'rgba(0,0,0,.06)'; x.fillRect(i * 16, 0, 16, h); x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(i * 16, 0, 1, h); }
    noise(x, w, h, .07);
  });
  T.windows = canvasTex(128, 256, (x, w, h) => {
    x.fillStyle = '#20232e'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 20; j++) { x.fillStyle = Math.random() < .55 ? ['#ffe9a8', '#ffd27a', '#bfe6ff'][j % 3] : '#2c3040'; x.fillRect(4 + i * 15, 4 + j * 12.5, 9, 8); }
  });
  T.stripe = canvasTex(64, 256, (x, w, h) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#f4f1ea' : '#d33a35'; x.fillRect(0, i * 32, w, 32); } });
  T.cone = canvasTex(64, 64, (x, w, h) => { x.fillStyle = '#ff6a1a'; x.fillRect(0, 0, w, h); x.fillStyle = '#f6f6f6'; x.fillRect(0, 24, w, 12); });
  T.ball = canvasTex(256, 128, (x, w, h) => { const cols = ['#ff4b4b', '#fff', '#3fa9f5', '#fff', '#ffd84d', '#fff']; for (let i = 0; i < 6; i++) { x.fillStyle = cols[i]; x.fillRect(i * w / 6, 0, w / 6 + 1, h); } });
  T.barrel = canvasTex(128, 128, (x, w, h) => { x.fillStyle = '#c0392b'; x.fillRect(0, 0, w, h); x.fillStyle = '#7d1f17'; x.fillRect(0, 14, w, 8); x.fillRect(0, h - 22, w, 8); x.fillStyle = '#f2c14e'; x.font = 'bold 30px sans-serif'; x.fillText('⚠', 46, 76); noise(x, w, h, .12, 600); });
  return T;
}
const blockTex = {};
function letterTex(ch, bg) {
  if (blockTex[ch]) return blockTex[ch];
  return (blockTex[ch] = canvasTex(128, 128, (x, w, h) => {
    x.fillStyle = bg; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(0,0,0,.25)'; x.lineWidth = 10; x.strokeRect(5, 5, w - 10, h - 10);
    x.fillStyle = '#fff'; x.font = 'bold 86px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(ch, w / 2, h / 2 + 4);
    noise(x, w, h, .08, 500);
  }));
}
const M = (o) => new THREE.MeshStandardMaterial({roughness: .7, ...o});
function mesh(geo, mat, p, parent, opts = {}) {
  const m = new THREE.Mesh(geo, mat); if (p) m.position.set(...p);
  m.castShadow = opts.cast !== false; m.receiveShadow = opts.receive !== false; if (opts.rot) m.rotation.set(...opts.rot);
  parent.add(m); return m;
}

/* ------------------------------------------------------------ level boxes */
export function buildBox(bx, G, out) {
  const t = textures(), [hx, hy, hz] = bx.h, geo = new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2), k = bx.kind;
  let mat, solid = true;
  const tiled = (tx, rx, ry) => { const c = tx.clone(); c.needsUpdate = true; c.repeat.set(rx, ry); return c; };
  if (k === 'wood' || k === 'floor') mat = M({map: tiled(t.planks, hx * .7, hz * .7), roughness: .85, color: k === 'floor' ? '#d9b89a' : '#fff'});
  else if (k === 'crate') mat = M({map: t.crate, roughness: .85, color: bx.col === '#8a5a3a' ? '#9a7a5a' : '#fff'});
  else if (k === 'lift') { const side = M({map: t.hazard}); mat = [side, side, M({map: tiled(t.metal, hx, hz), color: '#c9b56a', metalness: .4, roughness: .45}), side, side, side]; }
  else if (k === 'belt') {
    const bt = canvasTex(128, 64, (x, w, h) => { x.fillStyle = '#34383f'; x.fillRect(0, 0, w, h); for (let i = 0; i < 16; i++) { x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(i * 8, 0, 2, h); } x.fillStyle = '#e8c547'; for (let i = 0; i < 2; i++) { x.beginPath(); const o = i * 64; x.moveTo(o + 14, 12); x.lineTo(o + 44, 32); x.lineTo(o + 14, 52); x.lineTo(o + 24, 32); x.fill(); } });
    bt.repeat.set(hx * 1.5, hz * .8); if (bx.belt[0] < 0) bt.repeat.x *= -1;
    out.belts.push({t: bt, v: Math.abs(bx.belt[0]) / 2.6 * Math.sign(bx.belt[0])});
    const side = M({map: t.hazard, roughness: .6}); mat = [side, side, M({map: bt, roughness: .75}), side, side, side];
    for (const sx of [-1, 1]) { const r = mesh(new THREE.CylinderGeometry(hy * .9, hy * .9, hz * 2.05, 16), M({color: '#555b66', metalness: .6, roughness: .35}), [bx.c[0] + sx * hx, bx.c[1], bx.c[2]], G, {rot: [Math.PI / 2, 0, 0]}); out.spin.push(r); }
  }
  else if (k === 'mat') {                     // padded gym mat with white court lines
    const mt = canvasTex(256, 256, (x, w, h) => {
      x.fillStyle = bx.col; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 4; i++) { x.fillStyle = i % 2 ? 'rgba(0,0,0,.06)' : 'rgba(255,255,255,.05)'; x.fillRect(i * 64, 0, 64, h); }
      x.strokeStyle = 'rgba(0,0,0,.25)'; x.lineWidth = 2; for (let i = 1; i < 4; i++) { x.beginPath(); x.moveTo(i * 64, 0); x.lineTo(i * 64, h); x.stroke(); }
      noise(x, w, h, .06);
    }, [hx / 1.25, hz / 1.25]);
    const side = M({color: '#2c5a88', roughness: .9});
    mat = [side, side, M({map: mt, roughness: .85}), side, side, side];
    if (hx > 3) {                               // court lines + centre circle
      const lm = new THREE.MeshBasicMaterial({color: '#e8eef5', transparent: true, opacity: .8});
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.17, 48), lm); ring.rotation.x = -Math.PI / 2; ring.position.set(bx.c[0], bx.c[1] + hy + .004, bx.c[2]); G.add(ring);
      for (const [w2, d2, px, pz] of [[hx * 2 - .4, .07, 0, hz - .2], [hx * 2 - .4, .07, 0, -hz + .2], [.07, hz * 2 - .4, hx - .2, 0], [.07, hz * 2 - .4, -hx + .2, 0], [.07, hz * 2 - .4, 0, 0]]) {
        const l = new THREE.Mesh(new THREE.PlaneGeometry(w2, d2), lm); l.rotation.x = -Math.PI / 2; l.position.set(bx.c[0] + px, bx.c[1] + hy + .004, bx.c[2] + pz); G.add(l);
      }
    }
  }
  else if (k === 'pad') {                     // foam training block, with piping along the edges
    mat = M({color: bx.col, roughness: .9});
    const pm = M({color: '#f4f1ea', roughness: .9});
    for (const sy of [-1, 1]) for (const sz of [-1, 1]) mesh(new THREE.CylinderGeometry(.025, .025, hx * 2, 6), pm, [bx.c[0], bx.c[1] + sy * hy, bx.c[2] + sz * hz], G, {rot: [0, 0, Math.PI / 2], cast: false});
  }
  else if (k === 'raft') mat = M({map: t.planks, roughness: .85, color: '#e8c88a'});
  else if (k === 'lamp') {                      // dock lamp post with a glowing lantern
    mat = M({color: '#2c2c34', metalness: .5, roughness: .4});
    const top = bx.c[1] + hy;
    mesh(new THREE.BoxGeometry(.26, .05, .26), mat, [bx.c[0], top + .02, bx.c[2]], G);
    const glow = mesh(new THREE.SphereGeometry(.13, 16, 10), new THREE.MeshStandardMaterial({color: '#fff3c4', emissive: '#ffcf6a', emissiveIntensity: 2.2}), [bx.c[0], top + .18, bx.c[2]], G, {cast: false});
    mesh(new THREE.ConeGeometry(.19, .14, 4), mat, [bx.c[0], top + .36, bx.c[2]], G, {rot: [0, Math.PI / 4, 0]});
    out.glows.push(glow);
    if (out.lights < 2) { const l = new THREE.PointLight(0xffc870, 6, 6, 1.6); l.position.set(bx.c[0], top + .2, bx.c[2]); G.add(l); out.lights++; }
  }
  else if (k === 'rail') {                      // rope railing: posts plus a sagging rope
    solid = false;
    const pm = M({color: '#6b4a2b', roughness: .9}), rope = M({color: '#d8c49a', roughness: 1});
    const n = Math.max(2, Math.round(hx * 2 / 1.2) + 1);
    for (let i = 0; i < n; i++) mesh(new THREE.CylinderGeometry(.06, .07, .9, 8), pm, [bx.c[0] - hx + i * (hx * 2 / (n - 1)), bx.c[1] - .4, bx.c[2]], G);
    for (let i = 0; i < n - 1; i++) {
      const x0 = bx.c[0] - hx + i * (hx * 2 / (n - 1)), x1 = x0 + hx * 2 / (n - 1);
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x0, bx.c[1], bx.c[2]), new THREE.Vector3((x0 + x1) / 2, bx.c[1] - .14, bx.c[2]), new THREE.Vector3(x1, bx.c[1], bx.c[2]));
      mesh(new THREE.TubeGeometry(curve, 10, .025, 6), rope, null, G);
    }
  }
  else if (k === 'bollard') {
    solid = false;
    const bm = M({color: '#2a2f38', metalness: .6, roughness: .35});
    mesh(new THREE.CylinderGeometry(hx * .8, hx, hy * 2, 16), bm, bx.c, G);
    mesh(new THREE.CylinderGeometry(hx * 1.05, hx * .9, .1, 16), bm, [bx.c[0], bx.c[1] + hy, bx.c[2]], G);
    mesh(new THREE.TorusGeometry(hx * .85, .035, 6, 20), M({color: '#d8c49a', roughness: 1}), [bx.c[0], bx.c[1] + hy * .3, bx.c[2]], G, {rot: [Math.PI / 2, 0, 0]});
  }
  else if (k === 'girder') {
    mat = M({color: bx.col, metalness: .5, roughness: .45});
    const long = Math.max(hx, hy, hz) === hx ? 0 : Math.max(hx, hy, hz) === hy ? 1 : 2;
    const L = [hx, hy, hz][long] * 2, n = Math.floor(L / .35);                // rivets
    for (let i = 0; i < n; i++) { const p = [...bx.c]; p[long] += -L / 2 + (i + .5) * L / n; p[2] += hz + .01; if (long !== 2) mesh(new THREE.SphereGeometry(.018, 6, 4), mat, p, G, {cast: false}); }
  }
  else if (k === 'press') {
    mat = M({map: tiled(t.metal, 1, 2), color: '#5a606b', metalness: .5, roughness: .4});
    mesh(new THREE.CylinderGeometry(.1, .1, 1.4, 12), M({color: '#cfd5dd', metalness: .9, roughness: .15}), [bx.c[0], bx.c[1] + hy + .5, bx.c[2]], G);
    const warn = mesh(new THREE.BoxGeometry(hx * 2.02, .12, hz * 2.02), M({map: t.hazard}), [bx.c[0], bx.c[1] - hy + .3, bx.c[2]], G); void warn;
  }
  else if (k === 'catwalk') {
    const grate = canvasTex(64, 64, (x, w, h) => { x.fillStyle = '#e0a526'; x.fillRect(0, 0, w, h); x.fillStyle = '#5a4210'; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) x.fillRect(i * 8 + 2, j * 8 + 2, 4, 4); }, [hx * 4, hz * 4]);
    mat = M({map: grate, metalness: .5, roughness: .5});
    const rm = M({color: '#e0a526', metalness: .5, roughness: .45});
    for (const sz of [-1, 1]) {
      mesh(new THREE.BoxGeometry(hx * 2, .04, .04), rm, [bx.c[0], bx.c[1] + .55, bx.c[2] + sz * hz], G);
      for (let i = 0; i <= 4; i++) mesh(new THREE.BoxGeometry(.04, .55, .04), rm, [bx.c[0] - hx + i * hx / 2, bx.c[1] + .28, bx.c[2] + sz * hz], G);
    }
  }
  else if (k === 'shelf') {                    // bookcase with toys on its shelves
    solid = false;
    const wood = M({map: t.planks, color: '#8a5a3a'});
    const g = new THREE.Group(); g.position.set(...bx.c); G.add(g);
    mesh(new THREE.BoxGeometry(hx * 2, hy * 2, .05), wood, [0, 0, -hz + .025], g);
    for (const sx of [-1, 1]) mesh(new THREE.BoxGeometry(.06, hy * 2, hz * 2), wood, [sx * (hx - .03), 0, 0], g);
    for (let i = 0; i <= 3; i++) mesh(new THREE.BoxGeometry(hx * 2, .06, hz * 2), wood, [0, -hy + .03 + i * (hy * 2 - .06) / 3, 0], g);
    for (let i = 0; i < 3; i++) {
      const y = -hy + .06 + i * (hy * 2 - .06) / 3;
      let x = -hx + .1;
      while (x < hx - .15) { const bw = rand(.04, .08), bh = rand(.3, .48); mesh(new THREE.BoxGeometry(bw, bh, hz * 1.4), M({color: new THREE.Color().setHSL(Math.random(), .45, .4)}), [x + bw / 2, y + bh / 2, 0], g); x += bw + .005; if (Math.random() < .2) x += .12; }
    }
    // collision proxy stays as the full box
    mat = null;
  }
  else if (k === 'toychest') {
    mat = M({map: tiled(t.planks, 1, 1), color: '#d04a4a'});
    const lid = mesh(new THREE.BoxGeometry(hx * 2.04, .1, hz * 2.04), M({color: '#b83a3a'}), [bx.c[0], bx.c[1] + hy + .05, bx.c[2]], G);
    lid.rotation.x = -.05;
    mesh(new THREE.BoxGeometry(.16, .12, .03), M({color: '#ffcf3a', metalness: .8, roughness: .3}), [bx.c[0], bx.c[1] + hy - .06, bx.c[2] + hz + .02], G);
    const stars = canvasTex(64, 64, (x) => { x.fillStyle = '#ffe14d'; x.font = '40px serif'; x.fillText('★', 10, 46); });
    for (const sx of [-1, 1]) mesh(new THREE.PlaneGeometry(.22, .22), new THREE.MeshStandardMaterial({map: stars, transparent: true}), [bx.c[0] + sx * hx * .55, bx.c[1], bx.c[2] + hz + .005], G, {cast: false});
  }
  else if (k === 'books') {                    // a stack of big storybooks
    solid = false;
    let y = bx.c[1] - hy;
    for (let i = 0; i < 3; i++) { const h = hy * 2 / 3; mesh(new THREE.BoxGeometry(hx * 2 - i * .08, h, hz * 2 - i * .05), M({color: ['#3a7bd5', '#e0a526', '#4caf50'][i]}), [bx.c[0] + (i - 1) * .04, y + h / 2, bx.c[2]], G, {rot: [0, (i - 1) * .12, 0]}); y += h; }
  }
  else mat = M({map: tiled(t.metal, Math.max(1, hx), Math.max(1, hz)), color: bx.col, roughness: .45, metalness: .35});
  if (!mat) { return null; }
  const m = new THREE.Mesh(geo, mat); m.position.set(...bx.c); m.castShadow = true; m.receiveShadow = true;
  if (!solid) m.visible = false;
  G.add(m); out.collide.push(m);
  if (k === 'wood') {                         // pier posts into the water
    const post = new THREE.CylinderGeometry(.13, .15, 3, 10), pm = M({color: '#5a3519', roughness: .95});
    for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) mesh(post, pm, [bx.c[0] + sx * (hx - .3), bx.c[1] - 1.5, bx.c[2] + sz * (hz - .3)], G);
  }
  if (k === 'lift') {                         // cables + pulley
    const cm = M({color: '#333'});
    for (const sx of [-1, 1]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(.02, .02, 30, 4), cm); c.position.set(sx * (hx - .1), 15, 0); m.add(c); }
  }
  return m;
}

/* ------------------------------------------------------------ loose props */
export function buildProp(pd) {
  const t = textures(); let m;
  if (pd.kind === 'crate') m = new THREE.Mesh(new THREE.BoxGeometry(...pd.box.map(v => v * 2)), M({map: t.crate, roughness: .85}));
  else if (pd.kind === 'metalcrate') m = new THREE.Mesh(new THREE.BoxGeometry(...pd.box.map(v => v * 2)), M({map: t.metal, color: '#8fa0b5', metalness: .5, roughness: .4}));
  else if (pd.kind === 'block') { const cols = {U: '#e74c3c', B: '#3498db', Z: '#27ae60', A: '#f39c12'}; m = new THREE.Mesh(new THREE.BoxGeometry(...pd.box.map(v => v * 2)), M({map: letterTex(pd.label || 'U', cols[pd.label] || '#9b59b6'), roughness: .6})); }
  else if (pd.kind === 'barrel') {
    m = new THREE.Mesh(new THREE.CylinderGeometry(pd.cyl[0], pd.cyl[0], pd.cyl[1] * 2, 18), [M({map: t.barrel, metalness: .3, roughness: .5}), M({color: '#7d1f17'}), M({color: '#7d1f17'})]);
  }
  else if (pd.kind === 'cone') {
    m = new THREE.Mesh(new THREE.CylinderGeometry(pd.cyl[0] * .35, pd.cyl[0], pd.cyl[1] * 2, 16), M({map: t.cone, roughness: .6}));
    const base = new THREE.Mesh(new THREE.BoxGeometry(pd.cyl[0] * 2.4, .04, pd.cyl[0] * 2.4), M({color: '#222'})); base.position.y = -pd.cyl[1] + .02; m.add(base);
  }
  else m = new THREE.Mesh(new THREE.SphereGeometry(pd.sph, 24, 16), M({map: t.ball, roughness: .35}));
  m.castShadow = m.receiveShadow = true; m.position.set(...pd.c);
  return m;
}

/* ------------------------------------------------------------ scenery per arena */
export function buildScenery(A, G, out, scene) {
  const name = A.name;
  if (name.includes('DOCKS')) docks(G, out);
  else if (name.includes('SKY')) sky(G, out);
  else if (name.includes('FOUNDRY')) foundry(G, out, scene);
  else if (name.includes('ATTIC')) attic(G, out);
  else if (name.includes('GYM')) gym(G, out);
}
function cloudBank(G, n, r, y0, y1) {
  const cm = new THREE.MeshStandardMaterial({color: '#fff', roughness: 1});
  for (let i = 0; i < n; i++) {
    const c = new THREE.Group();
    for (let k = 0; k < 5; k++) { const s = new THREE.Mesh(new THREE.SphereGeometry(rand(1, 2.2), 12, 8), cm); s.position.set(k * 1.4, rand(0, .8), rand(0, 1)); c.add(s); }
    const a = i / n * Math.PI * 2; c.position.set(Math.cos(a) * r, rand(y0, y1), Math.sin(a) * r); G.add(c);
  }
}
function docks(G, out) {
  const t = textures();
  // lighthouse on a rocky island
  const lh = new THREE.Group(); lh.position.set(-15, -2.2, -18); G.add(lh);
  mesh(new THREE.DodecahedronGeometry(3.2, 0), M({color: '#6b6b70', roughness: 1}), [0, -.8, 0], lh);
  const tower = mesh(new THREE.CylinderGeometry(.9, 1.4, 8, 20), M({map: t.stripe}), [0, 5, 0], lh); void tower;
  mesh(new THREE.CylinderGeometry(1.25, 1.25, .2, 20), M({color: '#222'}), [0, 9.1, 0], lh);
  mesh(new THREE.CylinderGeometry(.75, .75, 1, 16), new THREE.MeshStandardMaterial({color: '#fff8d0', emissive: '#ffe48a', emissiveIntensity: 2, transparent: true, opacity: .9}), [0, 9.7, 0], lh, {cast: false});
  mesh(new THREE.ConeGeometry(1, .9, 16), M({color: '#d33a35'}), [0, 10.65, 0], lh);
  const beam = new THREE.Mesh(new THREE.ConeGeometry(2.2, 18, 20, 1, true), new THREE.MeshBasicMaterial({color: '#fff6c8', transparent: true, opacity: .13, depthWrite: false, side: THREE.DoubleSide}));
  beam.geometry.translate(0, -9, 0); beam.rotation.z = Math.PI / 2; const pivot = new THREE.Group(); pivot.position.set(0, 9.7, 0); pivot.add(beam); lh.add(pivot); out.spinY.push({o: pivot, s: .6});
  // boats bobbing
  for (const [x, z, col, r] of [[12, -9, '#e74c3c', .4], [-11, 8, '#2e86de', -.9], [15, 10, '#f1c40f', 2.2]]) {
    const b = new THREE.Group(); b.position.set(x, -2.25, z); b.rotation.y = r; G.add(b);
    const hull = mesh(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M({color: col}), [0, .3, 0], b); hull.scale.set(2.2, .7, .9);
    mesh(new THREE.BoxGeometry(3.6, .08, 1.5), M({map: t.planks}), [0, .3, 0], b);
    mesh(new THREE.BoxGeometry(1, .7, .9), M({color: '#f4f1ea'}), [-.4, .7, 0], b);
    mesh(new THREE.CylinderGeometry(.04, .04, 2.6, 6), M({color: '#ddd'}), [.6, 1.5, 0], b);
    out.bob.push({o: b, y: -2.25, ph: Math.random() * 6, a: .12});
  }
  for (const [x, z, col] of [[7, 5, '#e74c3c'], [-8, -5, '#f4f1ea'], [9, -4, '#f1c40f'], [-6, 6.5, '#e74c3c']]) {
    const b = new THREE.Group(); b.position.set(x, -2.1, z); G.add(b);
    mesh(new THREE.SphereGeometry(.4, 14, 10), M({color: col}), [0, 0, 0], b);
    mesh(new THREE.CylinderGeometry(.08, .12, .8, 8), M({color: '#333'}), [0, .5, 0], b);
    const lamp = mesh(new THREE.SphereGeometry(.07, 8, 6), new THREE.MeshStandardMaterial({color: '#fff', emissive: '#ff5a3c', emissiveIntensity: 2}), [0, .95, 0], b, {cast: false});
    out.blink.push(lamp); out.bob.push({o: b, y: -2.1, ph: Math.random() * 6, a: .1});
  }
  // far shoreline with green hills and huts
  for (let i = 0; i < 14; i++) {
    const a = -.4 + i * .16, r = 42;
    mesh(new THREE.SphereGeometry(rand(5, 9), 14, 8), M({color: i % 2 ? '#6fae55' : '#5f9c4a', roughness: 1}), [Math.cos(a) * r, -4, -Math.sin(a) * r - 10], G, {cast: false, receive: false});
  }
  cloudBank(G, 10, 34, 8, 16);
}
function sky(G, out) {
  const t = textures();
  // city far below
  const city = new THREE.Group(); city.position.y = -38; G.add(city);
  mesh(new THREE.PlaneGeometry(200, 200), M({color: '#7b8290', roughness: 1}), [0, 0, 0], city, {rot: [-Math.PI / 2, 0, 0], cast: false});
  for (let i = 0; i < 70; i++) {
    const a = Math.random() * Math.PI * 2, r = rand(8, 55), h = rand(6, 30), w = rand(2.5, 6);
    const win = t.windows.clone(); win.needsUpdate = true; win.repeat.set(w / 6, h / 14);
    mesh(new THREE.BoxGeometry(w, h, w), new THREE.MeshStandardMaterial({map: win, emissiveMap: win, emissive: '#ffffff', emissiveIntensity: .35, roughness: .7}), [Math.cos(a) * r, h / 2, Math.sin(a) * r], city, {cast: false, receive: false});
  }
  // a tall tower crane the lifts hang from
  const cm = M({color: '#f2c14e', metalness: .4, roughness: .5});
  mesh(new THREE.BoxGeometry(.5, 50, .5), cm, [-7.5, -12, -6], G);
  mesh(new THREE.BoxGeometry(18, .45, .45), cm, [0, 13, -6], G);
  for (let i = 0; i < 40; i++) mesh(new THREE.BoxGeometry(.6, .05, .05), cm, [-7.5, -36 + i * 1.25, -5.75], G, {rot: [0, 0, i % 2 ? .6 : -.6], cast: false});
  // billboard on the girders
  const bb = canvasTex(512, 128, (x, w, h) => {
    const gr = x.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#ff5d8f'); gr.addColorStop(1, '#ffb347'); x.fillStyle = gr; x.fillRect(0, 0, w, h);
    x.fillStyle = '#fff'; x.font = 'bold 64px sans-serif'; x.textAlign = 'center'; x.fillText('WOBBLE COLA', w / 2, 80);
    x.font = 'bold 22px sans-serif'; x.fillText('now 40% more fizz', w / 2, 112);
  });
  mesh(new THREE.PlaneGeometry(3.6, .9), new THREE.MeshStandardMaterial({map: bb, emissiveMap: bb, emissive: '#fff', emissiveIntensity: .25, side: THREE.DoubleSide}), [0, 2.4, 2.3], G, {cast: false});
  mesh(new THREE.BoxGeometry(3.7, 1, .06), M({color: '#333'}), [0, 2.4, 2.26], G);
  // birds circling
  for (let i = 0; i < 6; i++) {
    const bird = new THREE.Group(); const wm = M({color: '#333'});
    for (const s of [-1, 1]) { const w = mesh(new THREE.BoxGeometry(.5, .02, .14), wm, [s * .25, 0, 0], bird, {cast: false}); w.name = 'w' + s; }
    G.add(bird); out.birds.push({o: bird, r: rand(9, 16), y: rand(3, 8), s: rand(.15, .3), ph: Math.random() * 6});
  }
  cloudBank(G, 16, 26, -12, 6);
  cloudBank(G, 10, 40, -20, -8);
}
function foundry(G, out, scene) {
  const t = textures();
  const pm = M({color: '#2a2230', roughness: .9}), pipe = M({color: '#8a6a4a', metalness: .6, roughness: .4});
  // back wall with pillars, pipes and smokestacks
  mesh(new THREE.BoxGeometry(40, 18, .5), M({map: textures().metal, color: '#3c3542'}), [0, 5, -9], G, {cast: false});
  for (let i = 0; i < 9; i++) mesh(new THREE.BoxGeometry(1, 18, 1), pm, [-16 + i * 4, 5, -8.4], G, {cast: false});
  for (const y of [2.5, 3.4, 5.2]) mesh(new THREE.CylinderGeometry(.22, .22, 36, 12), pipe, [0, y, -8.1], G, {rot: [0, 0, Math.PI / 2], cast: false});
  for (const x of [-10, -3, 6, 12]) { mesh(new THREE.TorusGeometry(.6, .22, 10, 16, Math.PI / 2), pipe, [x, 2.5 + .6, -8.1 + .0], G, {cast: false}); }
  for (const x of [-12, 9]) {
    mesh(new THREE.CylinderGeometry(1.1, 1.4, 20, 16), M({color: '#5a4a48', roughness: .95}), [x, 8, -12], G, {cast: false});
    out.smoke.push({p: new THREE.Vector3(x, 18.5, -12)});
  }
  // crucible hanging on chains, glowing
  const cr = new THREE.Group(); cr.position.set(-5.5, 4.2, -4.5); G.add(cr);
  mesh(new THREE.CylinderGeometry(.9, .6, 1.1, 18, 1, true), M({color: '#3b3f46', metalness: .5, roughness: .5, side: THREE.DoubleSide}), [0, 0, 0], cr);
  mesh(new THREE.CircleGeometry(.85, 18), new THREE.MeshStandardMaterial({color: '#ff7a1e', emissive: '#ff5a00', emissiveIntensity: 2.5}), [0, .45, 0], cr, {rot: [-Math.PI / 2, 0, 0], cast: false});
  for (const s of [-1, 1]) for (let i = 0; i < 12; i++) mesh(new THREE.TorusGeometry(.07, .02, 4, 8), M({color: '#666', metalness: .8}), [s * .8, .6 + i * .13, 0], cr, {rot: [0, i % 2 ? Math.PI / 2 : 0, 0], cast: false});
  out.swing.push({o: cr, a: .08, s: .7});
  const l = new THREE.PointLight(0xff7a2a, 12, 10, 1.5); l.position.set(-5.5, 4.8, -4.5); G.add(l);
  // sparks from the press
  out.sparks.push({p: new THREE.Vector3(0, .1, -2.3)});
  void t; void scene;
}
function attic(G, out) {
  const t = textures();
  const wood = M({map: t.planks, color: '#9a7558'});
  // floor far below the hole, walls, sloped roof with beams
  mesh(new THREE.BoxGeometry(40, .2, 40), M({map: (() => { const c = t.planks.clone(); c.needsUpdate = true; c.repeat.set(10, 10); return c; })(), color: '#6a4a35'}), [0, -9, 0], G, {cast: false});
  const wm = M({map: (() => { const c = t.wall.clone(); c.needsUpdate = true; c.repeat.set(6, 2); return c; })()});
  mesh(new THREE.BoxGeometry(16, 7, .3), wm, [0, 2.5, -5.2], G, {cast: false});
  mesh(new THREE.BoxGeometry(16, 7, .3), wm, [0, 2.5, 8], G, {cast: false});
  for (const s of [-1, 1]) {
    const roof = mesh(new THREE.BoxGeometry(16, .2, 9), wood, [0, 5.2, s * 3.2], G, {cast: false}); roof.rotation.x = s * .55;
    for (let i = 0; i < 7; i++) mesh(new THREE.BoxGeometry(.25, .3, 9), M({color: '#5a3a24'}), [-7.5 + i * 2.5, 5, s * 3.2], G, {rot: [s * .55, 0, 0], cast: false});
  }
  mesh(new THREE.BoxGeometry(16, .35, .35), M({color: '#5a3a24'}), [0, 7.4, 0], G, {cast: false});
  for (const x of [-7.8, 7.8]) mesh(new THREE.BoxGeometry(.3, 9, 14), wm, [x, 1.5, 1.4], G, {cast: false});
  // round window with moonlight
  const win = new THREE.Group(); win.position.set(0, 3.1, -5); G.add(win);
  mesh(new THREE.CircleGeometry(1.1, 32), new THREE.MeshBasicMaterial({color: '#9fc4ff'}), [0, 0, .01], win, {cast: false});
  mesh(new THREE.TorusGeometry(1.1, .1, 8, 32), M({color: '#4a3020'}), [0, 0, .05], win);
  for (const r of [0, Math.PI / 2]) mesh(new THREE.BoxGeometry(2.2, .07, .05), M({color: '#4a3020'}), [0, 0, .05], win, {rot: [0, 0, r]});
  const moon = new THREE.SpotLight(0x9fbfff, 30, 18, .5, .6, 1.2); moon.position.set(0, 3.1, -5.6); moon.target.position.set(.8, 0, 1); G.add(moon, moon.target);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1, 2.4, 7, 24, 1, true), new THREE.MeshBasicMaterial({color: '#bcd4ff', transparent: true, opacity: .06, depthWrite: false, side: THREE.DoubleSide}));
  shaft.position.set(.4, 1.6, -2.4); shaft.rotation.x = -.9; G.add(shaft);
  // hanging bulbs
  for (const [x, z] of [[-3, .5], [3, -.5]]) {
    mesh(new THREE.CylinderGeometry(.008, .008, 2.4, 4), M({color: '#222'}), [x, 5.4, z], G, {cast: false});
    const bulb = mesh(new THREE.SphereGeometry(.12, 14, 10), new THREE.MeshStandardMaterial({color: '#fff', emissive: '#ffc46a', emissiveIntensity: 3}), [x, 4.1, z], G, {cast: false});
    out.swing.push({o: bulb, a: .02, s: 1.3, base: bulb.position.clone()});
    const l = new THREE.PointLight(0xffb86a, 7, 9, 1.4); l.position.set(x, 3.9, z); G.add(l);
  }
  // rugs over the floor
  for (const x of [-3, 3]) mesh(new THREE.PlaneGeometry(3, 4.4), M({map: t.rug, roughness: 1}), [x, .005, 0], G, {rot: [-Math.PI / 2, 0, 0], cast: false});
  // toys: stacking rings, spinning top, toy train track around the hole edge
  const rings = new THREE.Group(); rings.position.set(-5, 0, 2.3); G.add(rings);
  mesh(new THREE.CylinderGeometry(.03, .03, .7, 8), M({color: '#f4d03f'}), [0, .35, 0], rings);
  ['#e74c3c', '#e67e22', '#f1c40f', '#2ecc71', '#3498db'].forEach((c, i) => mesh(new THREE.TorusGeometry(.22 - i * .03, .06, 10, 20), M({color: c, roughness: .3}), [0, .06 + i * .11, 0], rings, {rot: [Math.PI / 2, 0, 0]}));
  const top = new THREE.Group(); top.position.set(4.8, .2, 1.6); G.add(top);
  mesh(new THREE.ConeGeometry(.2, .3, 16), M({color: '#9b59b6', roughness: .3}), [0, 0, 0], top, {rot: [Math.PI, 0, 0]});
  mesh(new THREE.CylinderGeometry(.21, .21, .06, 16), M({color: '#f1c40f'}), [0, .15, 0], top);
  out.spinY.push({o: top, s: 9});
  const track = new THREE.Mesh(new THREE.TorusGeometry(1.25, .03, 4, 40), M({color: '#8a6a4a'}));
  track.rotation.x = -Math.PI / 2; track.position.set(-3, .02, -.2); track.scale.set(1.1, .8, 1); G.add(track);
  const train = new THREE.Group(); G.add(train);
  mesh(new THREE.BoxGeometry(.3, .2, .16), M({color: '#c0392b'}), [0, .12, 0], train);
  mesh(new THREE.CylinderGeometry(.05, .05, .12, 8), M({color: '#222'}), [.08, .27, 0], train);
  out.train = {o: train, c: [-3, -.2], r: [1.375, 1.0]};
  // dust motes in the moonlight
  const N = 120, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { pos[i * 3] = rand(-3, 3); pos[i * 3 + 1] = rand(0, 4); pos[i * 3 + 2] = rand(-3, 2); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const motes = new THREE.Points(geo, new THREE.PointsMaterial({color: '#fff6dc', size: .03, transparent: true, opacity: .7, depthWrite: false}));
  G.add(motes); out.motes = motes;
}

function gym(G, out) {
  const t = textures();
  // floor far below the mats, walls with padding, banners, ceiling lights, punching bags, a scoreboard
  mesh(new THREE.BoxGeometry(40, .2, 40), M({color: '#22303f', roughness: 1}), [0, -7, 0], G, {cast: false});
  const wall = M({map: (() => { const c = t.wall.clone(); c.needsUpdate = true; c.repeat.set(8, 2); return c; })(), color: '#8fa6bf'});
  mesh(new THREE.BoxGeometry(24, 12, .3), wall, [0, 3, -6], G, {cast: false});
  for (const x of [-12, 12]) mesh(new THREE.BoxGeometry(.3, 12, 20), wall, [x, 3, 3], G, {cast: false});
  for (let i = 0; i < 9; i++) mesh(new THREE.BoxGeometry(2.3, 1.6, .25), M({color: i % 2 ? '#e05555' : '#3f7fbf', roughness: .9}), [-10 + i * 2.5, .6, -5.75], G, {cast: false});
  const ban = canvasTex(512, 128, (x, w, h) => {
    x.fillStyle = '#f2e6cf'; x.fillRect(0, 0, w, h); x.setLineDash([10, 8]); x.strokeStyle = '#8b6f5a'; x.lineWidth = 4; x.strokeRect(10, 10, w - 20, h - 20);
    x.fillStyle = '#2a1d24'; x.font = 'bold 64px "Arial Black", sans-serif'; x.textAlign = 'center'; x.fillText('TRAINING', w / 2, 86);
  });
  mesh(new THREE.PlaneGeometry(5, 1.25), M({map: ban, roughness: 1}), [0, 4.6, -5.84], G, {cast: false});
  for (const x of [-7, 7]) {
    const lamp = mesh(new THREE.BoxGeometry(2.4, .12, .5), new THREE.MeshStandardMaterial({color: '#fff', emissive: '#eaf4ff', emissiveIntensity: 2}), [x * .6, 7, 0], G, {cast: false}); void lamp;
  }
  const l = new THREE.PointLight(0xeaf4ff, 18, 16, 1.4); l.position.set(0, 6.5, 0); G.add(l);
  for (const [x, z] of [[-8, -3], [8, -3.5]]) {               // hanging punching bags (scenery)
    mesh(new THREE.CylinderGeometry(.008, .008, 3, 4), M({color: '#333'}), [x, 5.5, z], G, {cast: false});
    const bag = new THREE.Group(); bag.position.set(x, 4, z); G.add(bag);
    mesh(new THREE.CapsuleGeometry(.35, 1.1, 6, 14), M({color: '#b3342f', roughness: .7}), [0, -1.1, 0], bag);
    mesh(new THREE.CylinderGeometry(.36, .36, .1, 14), M({color: '#222'}), [0, -.5, 0], bag);
    out.swing.push({o: bag, a: .06, s: .9});
  }
}

/* ------------------------------------------------------------ animate scenery */
export function animateScenery(out, t, dt, R) {
  for (const s of out.spin) s.rotation.y -= dt * 3;
  for (const s of out.spinY) s.o.rotation.y += dt * s.s;
  for (const b of out.bob) { b.o.position.y = b.y + Math.sin(t * 1.3 + b.ph) * b.a; b.o.rotation.z = Math.sin(t * .9 + b.ph) * .05; }
  for (const l of out.blink) l.material.emissiveIntensity = (Math.sin(t * 4) > .3) ? 2.5 : .2;
  for (const g of out.glows) g.material.emissiveIntensity = 2 + Math.sin(t * 9 + g.id) * .15;
  for (const s of out.swing) {
    if (s.base) s.o.position.x = s.base.x + Math.sin(t * s.s) * s.a * 3;
    else s.o.rotation.z = Math.sin(t * s.s) * s.a;
  }
  for (const b of out.birds) {
    const a = t * b.s + b.ph; b.o.position.set(Math.cos(a) * b.r, b.y + Math.sin(t + b.ph) * .5, Math.sin(a) * b.r);
    b.o.rotation.y = -a; const f = Math.sin(t * 8 + b.ph) * .5;
    b.o.children[0].rotation.z = f; b.o.children[1].rotation.z = -f;
  }
  if (out.train) { const a = t * .7, tr = out.train; tr.o.position.set(tr.c[0] + Math.cos(a) * tr.r[0], 0, tr.c[1] + Math.sin(a) * tr.r[1]); tr.o.rotation.y = -a - Math.PI / 2; }
  if (out.motes) { const p = out.motes.geometry.attributes.position; for (let i = 0; i < p.count; i++) { let y = p.getY(i) + dt * .05; if (y > 4) y = 0; p.setY(i, y); p.setX(i, p.getX(i) + Math.sin(t + i) * dt * .02); } p.needsUpdate = true; }
  out.fxT = (out.fxT || 0) - dt;
  if (out.fxT <= 0) {
    out.fxT = .12;
    for (const s of out.smoke) R.puff([s.p.x + rand(-.5, .5), s.p.y, s.p.z], '#3d3540', .6);
    for (const s of out.sparks) if (Math.random() < .5) R.burst([s.p.x + rand(-.3, .3), s.p.y, s.p.z], Math.random() < .5 ? '#ffd24a' : '#ff8a2a', 3, 3, .025);
  }
}
export function newDecorState() { return {collide: [], belts: [], spin: [], spinY: [], bob: [], blink: [], glows: [], swing: [], birds: [], smoke: [], sparks: [], lights: 0, train: null, motes: null}; }
