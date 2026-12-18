// Skins: procedural fabric materials (plush, patchwork, knitted, smooth) and the sewn-on face.
// Every texture is painted at runtime on a canvas, so nothing here is an imported asset.
import * as THREE from 'three';

const rnd = (() => { let s = 1234567; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();

function tex(c, repeat) {
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat); t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; return t;
}
function canvas(n) { const c = document.createElement('canvas'); c.width = c.height = n; return [c, c.getContext('2d')]; }
// draw something 9 times so it wraps seamlessly across the tile edges
function wrap(n, f) { for (const ox of [-n, 0, n]) for (const oy of [-n, 0, n]) f(ox, oy); }

/* fuzzy terry/minky fabric: fibres, pilling, worn patches and faint stains */
function paintPlush(g, n, base = 228) {
  g.fillStyle = `rgb(${base},${base},${base})`; g.fillRect(0, 0, n, n);
  const img = g.getImageData(0, 0, n, n), a = img.data;
  for (let i = 0; i < a.length; i += 4) { const v = (rnd() - .5) * 34; a[i] += v; a[i + 1] += v; a[i + 2] += v; }
  g.putImageData(img, 0, 0);
  g.lineCap = 'round';
  for (let i = 0; i < 9000; i++) {                  // short curly fibres
    const x = rnd() * n, y = rnd() * n, l = 2 + rnd() * 6, ang = rnd() * Math.PI * 2, light = rnd() > .45;
    g.strokeStyle = light ? `rgba(255,255,255,${.12 + rnd() * .25})` : `rgba(60,50,40,${.05 + rnd() * .14})`;
    g.lineWidth = .6 + rnd() * 1.1;
    wrap(n, (ox, oy) => { if (x + ox < -10 || x + ox > n + 10 || y + oy < -10 || y + oy > n + 10) return;
      g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + Math.cos(ang + 1) * l, y + oy + Math.sin(ang + 1) * l, x + ox + Math.cos(ang) * l * 1.4, y + oy + Math.sin(ang) * l * 1.4); g.stroke(); });
  }
  for (let i = 0; i < 260; i++) {                   // pills: little bobbles of matted fluff
    const x = rnd() * n, y = rnd() * n, r = 1.2 + rnd() * 2.6;
    wrap(n, (ox, oy) => {
      g.fillStyle = 'rgba(40,30,20,.18)'; g.beginPath(); g.arc(x + ox + .8, y + oy + .9, r, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(x + ox, y + oy, r, 0, 7); g.fill();
    });
  }
  for (let i = 0; i < 7; i++) {                     // worn, slightly greyed patches and old stains
    const x = rnd() * n, y = rnd() * n, r = 30 + rnd() * 70, stain = i < 3;
    wrap(n, (ox, oy) => {
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      gr.addColorStop(0, stain ? 'rgba(120,95,60,.16)' : 'rgba(90,90,90,.12)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    });
  }
}
function paintKnit(g, n) {
  g.fillStyle = '#e4e4e4'; g.fillRect(0, 0, n, n);
  const cw = n / 16, ch = n / 22;
  for (let row = 0; row < 22; row++) for (let col = 0; col < 16; col++) {
    const x = col * cw, y = row * ch;
    for (const s of [-1, 1]) {                       // each stitch is two leaning loops = a "V"
      const gr = g.createLinearGradient(x, y, x + cw, y + ch);
      gr.addColorStop(0, '#fafafa'); gr.addColorStop(1, '#b8b8b8'); g.fillStyle = gr;
      g.beginPath(); g.ellipse(x + cw / 2 + s * cw * .22, y + ch * .55, cw * .26, ch * .72, s * .55, 0, 7); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 1; g.stroke();
    }
  }
  const img = g.getImageData(0, 0, n, n), a = img.data;
  for (let i = 0; i < a.length; i += 4) { const v = (rnd() - .5) * 18; a[i] += v; a[i + 1] += v; a[i + 2] += v; }
  g.putImageData(img, 0, 0);
}
function paintPatch(g, n) {
  paintPlush(g, n, 220);
  const k = 4, s = n / k, tints = ['rgba(255,170,120,.35)', 'rgba(120,180,255,.32)', 'rgba(255,240,150,.35)', 'rgba(170,240,160,.32)', 'rgba(230,150,230,.3)', 'rgba(255,255,255,.0)'];
  for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
    g.fillStyle = tints[(i * 7 + j * 3) % tints.length]; g.fillRect(i * s, j * s, s, s);
    if ((i + j) % 3 === 0) {                          // gingham square
      g.fillStyle = 'rgba(255,255,255,.18)';
      for (let q = 0; q < 6; q++) { g.fillRect(i * s + q * s / 6, j * s, s / 12, s); g.fillRect(i * s, j * s + q * s / 6, s, s / 12); }
    }
  }
  g.strokeStyle = 'rgba(40,30,25,.65)'; g.lineWidth = 2.2; g.setLineDash([6, 5]);   // running stitches between patches
  for (let i = 0; i <= k; i++) { g.beginPath(); g.moveTo(i * s + 3, 0); g.lineTo(i * s + 3, n); g.stroke(); g.beginPath(); g.moveTo(0, i * s + 3); g.lineTo(n, i * s + 3); g.stroke(); }
  g.setLineDash([]);
}

const cache = {};
function fabric(kind) {
  if (cache[kind]) return cache[kind];
  const n = kind === 'knit' ? 256 : 512, [c, g] = canvas(n);
  if (kind === 'plush') paintPlush(g, n); else if (kind === 'knit') paintKnit(g, n); else paintPatch(g, n);
  const map = tex(c, kind === 'patch' ? 3 : kind === 'knit' ? 7 : 5);
  const bump = map.clone(); bump.colorSpace = THREE.NoColorSpace; bump.needsUpdate = true;
  return (cache[kind] = {map, bump});
}

export const SKIN_KIND = {s_plush: 'plush', s_patch: 'patch', s_knit: 'knit', s_smooth: 'smooth'};

// shading = the model's baked AO (greyscale), used as an ambient-occlusion map so folds stay dark
export function skinMaterial(skin, color, shading) {
  const kind = SKIN_KIND[skin] || 'plush', col = new THREE.Color(color);
  if (kind === 'smooth') return new THREE.MeshStandardMaterial({map: shading || null, color: col, roughness: .55});
  const f = fabric(kind);
  const sheen = col.clone().lerp(new THREE.Color('#ffffff'), .55);
  return new THREE.MeshPhysicalMaterial({
    map: f.map, bumpMap: f.bump, bumpScale: kind === 'knit' ? 3 : 1.6, color: col,
    aoMap: shading || null, aoMapIntensity: .9, roughness: 1, metalness: 0,
    sheen: 1, sheenColor: sheen, sheenRoughness: kind === 'knit' ? .7 : .45,
  });
}

/* ------------------------------------------------------------ sewn-on face
   Built in the head body's local frame (model faces +Z, head body centre at the origin). */
const threadMat = new THREE.MeshStandardMaterial({color: '#3a2c2a', roughness: .9});
const lightThread = new THREE.MeshStandardMaterial({color: '#e9dcc0', roughness: .9});
const buttonMat = new THREE.MeshPhysicalMaterial({color: '#0b0b0f', roughness: .18, clearcoat: 1, clearcoatRoughness: .1});
const noseMat = new THREE.MeshPhysicalMaterial({color: '#2f4f99', roughness: .85, sheen: .6, sheenColor: new THREE.Color('#7f9ee0')});

// rough head surface: z of the face at (x, y) relative to the head centre
const FACE_Z = .262, faceZ = (x, y) => FACE_Z - 1.35 * x * x - .9 * y * y;
function onFace(x, y, lift = 0) { return new THREE.Vector3(x, y, faceZ(x, y) + lift); }
function normalAt(x, y) { return new THREE.Vector3(2.7 * x, 1.8 * y, 1).normalize(); }
function stitchLine(pts, r = .0055, mat = threadMat) {
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(8, pts.length * 6), r, 5, false), mat);
}
function button(x, y, r) {
  const g = new THREE.Group(), n = normalAt(x, y);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(r, r * .92, r * .45, 24), buttonMat); disc.rotation.x = Math.PI / 2; g.add(disc);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r * .82, r * .12, 6, 24), buttonMat); rim.position.z = r * .22; g.add(rim);
  const holeMat = new THREE.MeshBasicMaterial({color: '#000'});
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + Math.PI / 4, h = new THREE.Mesh(new THREE.CircleGeometry(r * .13, 10), holeMat);
    h.position.set(Math.cos(a) * r * .32, Math.sin(a) * r * .32, r * .232); g.add(h);
  }
  for (const s of [-1, 1]) {                       // cross-stitched thread holding the button on
    const t = new THREE.Mesh(new THREE.BoxGeometry(r * .95, r * .1, r * .08), lightThread);
    t.position.z = r * .25; t.rotation.z = s * Math.PI / 4; g.add(t);
  }
  g.position.copy(onFace(x, y, r * .15)); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
  g.rotation.z += (rnd() - .5) * .6;                // sewn on a bit crooked
  return g;
}
// flat black eye: a thin glossy disc sewn flush onto the fabric, with a tiny catch-light
const eyeMat = new THREE.MeshPhysicalMaterial({color: '#050506', roughness: .25, clearcoat: .6});
function flatEye(x, y, r) {
  const g = new THREE.Group(), n = normalAt(x, y);
  const d = new THREE.Mesh(new THREE.CylinderGeometry(r, r, .006, 24), eyeMat); d.rotation.x = Math.PI / 2; d.scale.set(1, 1, 1.12); g.add(d);
  const hl = new THREE.Mesh(new THREE.CircleGeometry(r * .22, 10), new THREE.MeshBasicMaterial({color: '#fff', transparent: true, opacity: .75}));
  hl.position.set(r * .35, r * .38, .0035); g.add(hl);
  g.position.copy(onFace(x, y, .001)); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
  return g;
}
// round bear ear: a puffy fabric disc with a slightly darker, flatter inner patch
function ear(side, mat) {
  const g = new THREE.Group();
  const outer = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), mat); outer.scale.set(.088, .085, .036); g.add(outer);
  const innerMat = mat.clone(); innerMat.color = mat.color.clone().multiplyScalar(.82);
  const inner = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), innerMat); inner.scale.set(.055, .052, .014); inner.position.set(0, -.006, .026); g.add(inner);
  g.position.set(side * .175, .175, -.035); g.rotation.set(-.15, side * -.35, side * -.5);
  for (const m of [outer, inner]) m.castShadow = true;
  return g;
}
export function makeFace(skinMat) {
  const g = new THREE.Group(); g.name = 'face';
  g.add(flatEye(-.085, .055, .022), flatEye(.088, .052, .021));
  if (skinMat) { const em = skinMat.clone(); em.aoMap = null; g.add(ear(-1, em), ear(1, em)); }
  // stitched nose: a soft rounded blob covered in horizontal satin stitches
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), noseMat);
  nose.scale.set(.034, .022, .016); nose.position.copy(onFace(0, -.015, .004)); g.add(nose);
  for (let i = -3; i <= 3; i++) {
    const y = -.015 + i * .0055, w = .03 * Math.sqrt(1 - (i / 3.6) ** 2);
    g.add(stitchLine([onFace(-w, y, .014), onFace(0, y, .018), onFace(w, y, .014)], .0022, noseMat));
  }
  // centre seam from nose down, then a wobbly hand-sewn smile
  g.add(stitchLine([onFace(0, -.035, .003), onFace(0, -.06, .003), onFace(0, -.072, .003)]));
  const smile = []; for (let i = 0; i <= 10; i++) { const t = i / 10 - .5, x = t * .15; smile.push(onFace(x, -.075 - .032 * Math.cos(t * Math.PI) + .02 + (rnd() - .5) * .003, .003)); }
  g.add(stitchLine(smile));
  for (const s of [-1, 1]) g.add(stitchLine([onFace(s * .075, -.058, .003), onFace(s * .083, -.05, .003)], .0045));   // smile dimples
  // seam running from the forehead back over the top of the head (the head is two sewn halves)
  const seam = []; for (let i = 0; i <= 16; i++) { const a = .55 + i / 16 * 2.2; seam.push(new THREE.Vector3(0, .1 + Math.sin(a - .55) * .14, Math.cos(a - .55) * .25 - .02)); }
  const seamLine = stitchLine(seam, .004, new THREE.MeshStandardMaterial({color: '#000', transparent: true, opacity: .28, roughness: 1}));
  g.add(seamLine);
  for (let i = 1; i < seam.length - 1; i += 1) {      // little cross stitches across the seam
    const p = seam[i], st = new THREE.Mesh(new THREE.BoxGeometry(.024, .004, .004), threadMat);
    st.position.copy(p).multiplyScalar(1.01); st.lookAt(p.clone().multiplyScalar(2)); st.rotateZ(Math.PI / 2 + .3); g.add(st);
  }
  g.traverse(o => { if (o.isMesh && !o.castShadow) o.castShadow = false; });
  return g;
}
