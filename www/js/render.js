// three.js renderer: arenas, skinned beasts driven by ragdoll bodies, hats, effects, camera.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone as skeletonClone} from 'three/addons/utils/SkeletonUtils.js';
import {ARENAS, PARTS, PART} from '../shared/sim.js';
import {REST, MODEL_FLOOR} from '../shared/rig.js';
import {colorOf} from '../shared/items.js';

const P = PART;
const DRIVE = {Hips: P.PELVIS, Spine: P.PELVIS, Spine1: P.CHEST, Spine2: P.CHEST, Neck: P.HEAD, Head: P.HEAD,
  LeftArm: P.UA_L, LeftForeArm: P.FA_L, RightArm: P.UA_R, RightForeArm: P.FA_R,
  LeftUpLeg: P.TH_L, LeftLeg: P.SH_L, RightUpLeg: P.TH_R, RightLeg: P.SH_R};
const NB = PARTS.length;
const tq = new THREE.Quaternion(), tq2 = new THREE.Quaternion(), tv = new THREE.Vector3();

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; if (repeat) t.repeat.set(...repeat); t.anisotropy = 4; return t;
}

export class Renderer {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: 'high-performance'});
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(48, 1, .1, 200);
    this.camera.position.set(0, 7, 11);
    this.camTarget = new THREE.Vector3(); this.camDist = 11;
    const hemi = new THREE.HemisphereLight(0xffffff, 0x445566, 1.6); this.scene.add(hemi); this.hemi = hemi;
    const sun = this.sun = new THREE.DirectionalLight(0xfff2dd, 2.4);
    sun.position.set(5, 12, 7); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, {left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 40});
    sun.shadow.bias = -.0008; this.scene.add(sun); this.scene.add(sun.target);
    this.arenaGroup = new THREE.Group(); this.scene.add(this.arenaGroup);
    this.beasts = new Map(); this.parts = []; this.arenaIndex = -1; this.time = 0;
    this.particleGeo = new THREE.SphereGeometry(1, 6, 4);
    addEventListener('resize', () => this.resize()); this.resize();
  }
  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h;
    this.camera.fov = w < h ? 70 : 48; this.camera.updateProjectionMatrix();
  }

  /* ------------------------------------------------------------ model */
  async load() {
    const gltf = await new GLTFLoader().loadAsync('assets/beast.glb');
    const root = gltf.scene;
    let hipsBone = null; root.traverse(o => { if (o.isBone && /Hips$/.test(o.name)) hipsBone = o; });
    const rig = hipsBone.parent;                       // the scaled armature node
    rig.position.set(0, -MODEL_FLOOR, 0);
    root.updateMatrixWorld(true);
    this.template = root; this.rigName = rig.name;
    this.restWorldQ = {}; this.restLocalQ = {};
    root.traverse(o => {
      if (o.isBone) { const n = o.name.replace(/^mixamorig:?/, ''); this.restWorldQ[n] = o.getWorldQuaternion(new THREE.Quaternion()); this.restLocalQ[n] = o.quaternion.clone(); }
      if (o.isSkinnedMesh) { this.baseMat = o.material; }
    });
    this.rigScale = rig.scale.x;
    // Turn the baked shading texture into a neutral grey one so it can be tinted any colour.
    const img = this.baseMat.map && this.baseMat.map.image;
    if (img) {
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height), a = d.data;
      let max = 0; for (let i = 0; i < a.length; i += 4) max = Math.max(max, a[i] * .25 + a[i + 1] * .35 + a[i + 2] * .4);
      for (let i = 0; i < a.length; i += 4) { const l = Math.min(255, (a[i] * .25 + a[i + 1] * .35 + a[i + 2] * .4) / max * 255 * 1.05); a[i] = a[i + 1] = a[i + 2] = l; }
      g.putImageData(d, 0, 0);
      const t = new THREE.CanvasTexture(c); t.flipY = this.baseMat.map.flipY; t.colorSpace = THREE.SRGBColorSpace;
      this.greyMap = t;
    }
    this.restHips = new THREE.Vector3(...REST.Hips);
  }

  makeBeast(id, color, hat) {
    const obj = skeletonClone(this.template);
    const rig = obj.getObjectByName(this.rigName);   // same name in every clone
    const bones = {};
    let mesh = null;
    obj.traverse(o => {
      if (o.isBone) bones[o.name.replace(/^mixamorig:?/, '')] = o;
      if (o.isSkinnedMesh) {
        mesh = o; o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true;
        o.material = new THREE.MeshStandardMaterial({map: this.greyMap || null, color: new THREE.Color(colorOf(color)), roughness: .55, metalness: 0});
      }
    });
    const hips = bones.Hips;
    const order = []; const walk = b => { order.push(b); for (const c of b.children) if (c.isBone) walk(c); }; walk(hips);
    const hatObj = this.makeHat(hat, color); this.scene.add(hatObj);
    this.scene.add(obj);
    const tag = document.createElement('div'); tag.className = 'tag'; document.getElementById('tags').appendChild(tag);
    const b = {id, obj, rig, bones, order, mesh, hat: hatObj, hatId: hat, color, tag, seen: true,
      pos: Array.from({length: NB}, () => new THREE.Vector3()), quat: Array.from({length: NB}, () => new THREE.Quaternion()),
      worldQ: new Map(), propeller: hatObj.getObjectByName('prop')};
    this.beasts.set(id, b); return b;
  }
  removeBeast(id) {
    const b = this.beasts.get(id); if (!b) return;
    this.scene.remove(b.obj); this.scene.remove(b.hat); b.tag.remove();
    b.mesh.material.dispose(); this.beasts.delete(id);
  }
  clearBeasts() { for (const id of [...this.beasts.keys()]) this.removeBeast(id); }

  makeHat(id, colorId) {
    const g = new THREE.Group(), M = (c, o = {}) => new THREE.MeshStandardMaterial({color: c, roughness: .5, ...o});
    const add = (geo, mat, p = [0, 0, 0], r = [0, 0, 0]) => { const m = new THREE.Mesh(geo, mat); m.position.set(...p); m.rotation.set(...r); m.castShadow = true; g.add(m); return m; };
    if (id === 'h_party') {
      const t = canvasTex(64, 64, (x, w, h) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#ffe14d' : '#ff4fa0'; x.fillRect(0, i * 8, w, 8); } });
      add(new THREE.ConeGeometry(.14, .38, 20), M('#fff', {map: t}), [0, .19, 0]);
      add(new THREE.SphereGeometry(.05, 10, 8), M('#5fd3ff'), [0, .4, 0]);
    } else if (id === 'h_bunny') {
      for (const s of [-1, 1]) {
        add(new THREE.CapsuleGeometry(.055, .3, 6, 12), M('#fff6f8'), [s * .09, .2, -.02], [0, 0, -s * .2]);
        add(new THREE.CapsuleGeometry(.028, .22, 6, 8), M('#ffb4c8'), [s * .095, .2, .025], [0, 0, -s * .2]);
      }
    } else if (id === 'h_horns') {
      for (const s of [-1, 1]) add(new THREE.ConeGeometry(.055, .24, 14), M('#fff1cf'), [s * .15, .1, 0], [0, 0, -s * .55]);
    } else if (id === 'h_beanie') {
      add(new THREE.SphereGeometry(.2, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), M('#e0414f'), [0, 0, 0]);
      add(new THREE.TorusGeometry(.19, .035, 8, 24), M('#f4f4f4'), [0, .01, 0], [Math.PI / 2, 0, 0]);
      add(new THREE.SphereGeometry(.06, 12, 8), M('#f4f4f4'), [0, .21, 0]);
    } else if (id === 'h_tophat') {
      add(new THREE.CylinderGeometry(.14, .14, .3, 24), M('#1d1d24', {roughness: .3}), [0, .17, 0]);
      add(new THREE.CylinderGeometry(.25, .25, .03, 28), M('#1d1d24', {roughness: .3}), [0, .02, 0]);
      add(new THREE.CylinderGeometry(.143, .143, .06, 24), M('#c0392b'), [0, .06, 0]);
    } else if (id === 'h_propeller') {
      const s = add(new THREE.SphereGeometry(.18, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), M('#2e86de'), [0, 0, 0]);
      add(new THREE.CylinderGeometry(.015, .015, .1, 8), M('#999'), [0, .22, 0]);
      const prop = new THREE.Group(); prop.name = 'prop'; prop.position.set(0, .27, 0); g.add(prop);
      for (const [c, r] of [['#ff4b4b', 0], ['#ffd84d', Math.PI]]) { const bl = new THREE.Mesh(new THREE.BoxGeometry(.24, .012, .05), M(c)); bl.position.x = Math.cos(r) * .12; prop.add(bl); }
      void s;
    } else if (id === 'h_crown') {
      const gold = M('#ffcf3a', {metalness: .8, roughness: .25});
      add(new THREE.CylinderGeometry(.15, .15, .1, 24, 1, true), gold, [0, .05, 0]);
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; add(new THREE.ConeGeometry(.035, .1, 8), gold, [Math.cos(a) * .14, .14, Math.sin(a) * .14]); }
      add(new THREE.SphereGeometry(.03, 8, 6), M('#e0414f'), [0, .07, .15]);
    }
    return g;
  }

  // drive the skeleton from ragdoll body transforms
  poseBeast(b) {
    const pel = b.pos[P.PELVIS], pelQ = b.quat[P.PELVIS];
    // hips position: pelvis centre + rotated rest offset
    tv.copy(this.restHips).sub(new THREE.Vector3(...PARTS[P.PELVIS].c)).applyQuaternion(pelQ).add(pel);
    tv.y += MODEL_FLOOR;                      // into rig space (rig sits at y = -MODEL_FLOOR)
    b.bones.Hips.position.copy(tv).divideScalar(this.rigScale);
    b.worldQ.clear();
    const parentQ = new THREE.Quaternion();   // rig root has no rotation
    for (const bone of b.order) {
      const n = bone.name.replace(/^mixamorig:?/, '');
      const pq = bone.parent.isBone ? b.worldQ.get(bone.parent) : parentQ;
      let wq;
      if (n in DRIVE) {
        wq = tq.copy(b.quat[DRIVE[n]]).multiply(this.restWorldQ[n]).clone();
        bone.quaternion.copy(tq2.copy(pq).invert().multiply(wq));
      } else {
        bone.quaternion.copy(this.restLocalQ[n]);
        wq = pq.clone().multiply(bone.quaternion);
      }
      b.worldQ.set(bone, wq);
    }
    // hat follows the head body
    const hq = b.quat[P.HEAD];
    b.hat.position.copy(new THREE.Vector3(0, .2, .0).applyQuaternion(hq).add(b.pos[P.HEAD]));
    b.hat.quaternion.copy(hq);
    if (b.propeller) b.propeller.rotation.y += .5;
  }

  /* ------------------------------------------------------------ arenas */
  buildArena(index) {
    if (index === this.arenaIndex) return; this.arenaIndex = index;
    const G = this.arenaGroup; while (G.children.length) G.remove(G.children[0]);
    const A = ARENAS[index]; this.kin = []; this.belts = []; this.liquid = null;
    const sky = canvasTex(4, 256, (x, w, h) => { const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, A.sky[0]); gr.addColorStop(1, A.sky[1]); x.fillStyle = gr; x.fillRect(0, 0, w, h); });
    sky.wrapS = sky.wrapT = THREE.ClampToEdgeWrapping; this.scene.background = sky;
    this.scene.fog = new THREE.Fog(A.sky[1], 22, 60);
    const dark = A.name.includes('FOUNDRY');
    this.hemi.intensity = dark ? 1.1 : 1.6; this.sun.intensity = dark ? 1.6 : 2.4;
    const planks = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#a66a3f'; x.fillRect(0, 0, w, h); for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#9a6038' : '#b07446'; x.fillRect(0, i * 32, w, 30); x.fillStyle = '#6b3f22'; x.fillRect(0, i * 32 + 30, w, 2); } });
    const crate = canvasTex(128, 128, (x, w, h) => { x.fillStyle = '#c98b4a'; x.fillRect(0, 0, w, h); x.strokeStyle = '#7a4c22'; x.lineWidth = 12; x.strokeRect(6, 6, w - 12, h - 12); x.beginPath(); x.moveTo(10, 10); x.lineTo(w - 10, h - 10); x.moveTo(w - 10, 10); x.lineTo(10, h - 10); x.stroke(); });
    const hazard = canvasTex(128, 32, (x, w, h) => { x.fillStyle = '#f2c14e'; x.fillRect(0, 0, w, h); x.fillStyle = '#222'; for (let i = -2; i < 10; i++) { x.beginPath(); x.moveTo(i * 16, h); x.lineTo(i * 16 + 8, h); x.lineTo(i * 16 + 16, 0); x.lineTo(i * 16 + 8, 0); x.fill(); } });
    const metal = canvasTex(128, 128, (x, w, h) => { x.fillStyle = '#6d7b8f'; x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(255,255,255,.08)'; for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) if ((i + j) % 2) x.fillRect(i * 8, j * 8, 8, 8); });
    for (const bx of A.boxes) {
      const [hx, hy, hz] = bx.h; const geo = new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2);
      let mat;
      if (bx.kind === 'wood') { const t = planks.clone(); t.needsUpdate = true; t.repeat.set(hz, hx); t.rotation = Math.PI / 2; mat = new THREE.MeshStandardMaterial({map: t, roughness: .8}); }
      else if (bx.kind === 'crate') mat = new THREE.MeshStandardMaterial({map: crate, roughness: .8});
      else if (bx.kind === 'lift') mat = [hazard, hazard, new THREE.MeshStandardMaterial({color: bx.col, roughness: .5}), hazard, hazard, hazard].map(m => m.isTexture ? new THREE.MeshStandardMaterial({map: m}) : m);
      else if (bx.kind === 'belt') {
        const t = canvasTex(128, 64, (x, w, h) => { x.fillStyle = '#3c4048'; x.fillRect(0, 0, w, h); x.fillStyle = '#e8c547'; for (let i = 0; i < 2; i++) { x.beginPath(); const o = i * 64; x.moveTo(o + 14, 12); x.lineTo(o + 44, 32); x.lineTo(o + 14, 52); x.lineTo(o + 24, 32); x.fill(); } });
        t.repeat.set(hx * 1.5, hz * .8); if (bx.belt[0] < 0) t.repeat.x *= -1;
        const top = new THREE.MeshStandardMaterial({map: t, roughness: .7}); this.belts.push({t, v: Math.abs(bx.belt[0]) / 2.6 * Math.sign(bx.belt[0])});
        const side = new THREE.MeshStandardMaterial({color: '#2c2f35', roughness: .6});
        mat = [side, side, top, side, side, side];
      } else if (bx.kind === 'raft') mat = new THREE.MeshStandardMaterial({map: planks, roughness: .8, color: '#e8c88a'});
      else mat = new THREE.MeshStandardMaterial({map: metal, color: bx.col, roughness: .45, metalness: .3});
      const m = new THREE.Mesh(geo, mat); m.position.set(...bx.c); m.castShadow = true; m.receiveShadow = true; G.add(m);
      if (bx.kin) this.kin.push(m);
      if (bx.kind === 'wood') {               // pier posts into the water
        const post = new THREE.CylinderGeometry(.13, .13, 3, 10), pm = new THREE.MeshStandardMaterial({color: '#6b3f22', roughness: .9});
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const p = new THREE.Mesh(post, pm); p.position.set(bx.c[0] + sx * (hx - .3), bx.c[1] - 1.5, bx.c[2] + sz * (hz - .3)); G.add(p); }
      }
      if (bx.kind === 'lift') {               // cables
        const cm = new THREE.MeshStandardMaterial({color: '#333'});
        for (const sx of [-1, 1]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(.02, .02, 30, 4), cm); c.position.set(sx * (hx - .1), 15, 0); m.add(c); }
      }
    }
    if (A.liquid) {
      const geo = new THREE.PlaneGeometry(80, 80, 80, 80); geo.rotateX(-Math.PI / 2);
      const water = A.liquid.kind === 'water';
      const mat = new THREE.MeshStandardMaterial({color: A.liquid.color, roughness: water ? .15 : .6, metalness: water ? .1 : 0,
        transparent: water, opacity: water ? .85 : 1, emissive: water ? 0x000000 : new THREE.Color('#ff3a00'), emissiveIntensity: water ? 0 : .9});
      const m = new THREE.Mesh(geo, mat); m.position.y = A.liquid.y; m.receiveShadow = water; G.add(m);
      this.liquid = {m, base: geo.attributes.position.array.slice(), lava: !water};
      if (!water) { const l = new THREE.PointLight(0xff6a1e, 40, 18); l.position.set(0, A.liquid.y + 1.5, 0); G.add(l); }
    } else {
      // sky arena: distant clouds
      const cm = new THREE.MeshStandardMaterial({color: '#fff', roughness: 1});
      for (let i = 0; i < 14; i++) {
        const c = new THREE.Group();
        for (let k = 0; k < 4; k++) { const s = new THREE.Mesh(new THREE.SphereGeometry(1 + Math.random(), 12, 8), cm); s.position.set(k * 1.3, Math.random() * .6, Math.random()); c.add(s); }
        const a = i / 14 * Math.PI * 2; c.position.set(Math.cos(a) * 26, -6 + Math.random() * 10, Math.sin(a) * 26 - 6); G.add(c);
      }
    }
    if (dark) {
      const pm = new THREE.MeshStandardMaterial({color: '#2a2230', roughness: .9});
      for (let i = 0; i < 8; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(1.2, 20, 1.2), pm); p.position.set(-14 + i * 4, 4, -12 - (i % 2) * 4); G.add(p); }
    }
  }

  /* ------------------------------------------------------------ effects */
  burst(p, color, n = 10, speed = 3, size = .06) {
    for (let i = 0; i < n; i++) {
      if (this.parts.length > 120) break;
      const m = new THREE.Mesh(this.particleGeo, new THREE.MeshBasicMaterial({color, transparent: true}));
      m.scale.setScalar(size * (.6 + Math.random())); m.position.set(p[0], p[1], p[2]);
      m.userData = {v: new THREE.Vector3((Math.random() - .5) * speed, Math.random() * speed, (Math.random() - .5) * speed), life: .6 + Math.random() * .4};
      this.scene.add(m); this.parts.push(m);
    }
  }

  /* ------------------------------------------------------------ frame */
  // state: {a, b, alpha} snapshots (b may be null); meId: whose beast the camera favours
  render(dt, sample, meId) {
    this.time += dt;
    if (sample) {
      const {a, b, alpha} = sample;
      this.buildArena(a.ar);
      const k = alpha && b ? b : null;
      if (a.k) this.kin.forEach((m, i) => { if (!a.k[i]) return; m.position.set(...a.k[i]); if (k && k.k && k.k[i]) m.position.lerp(tv.set(...k.k[i]), alpha); });
      for (const bb of this.beasts.values()) bb.seen = false;
      for (const pl of a.pl) {
        if (!pl.b) continue;
        let bst = this.beasts.get(pl.id);
        if (bst && (bst.hatId !== pl.h || bst.color !== pl.c)) { this.removeBeast(pl.id); bst = null; }
        if (!bst) bst = this.makeBeast(pl.id, pl.c, pl.h);
        bst.seen = true;
        const nb = k && k.pl.find(q => q.id === pl.id && q.b);
        for (let i = 0; i < NB; i++) {
          const o = i * 7, s = pl.b;
          bst.pos[i].set(s[o], s[o + 1], s[o + 2]); bst.quat[i].set(s[o + 3], s[o + 4], s[o + 5], s[o + 6]).normalize();
          if (nb) { const t = nb.b; bst.pos[i].lerp(tv.set(t[o], t[o + 1], t[o + 2]), alpha); bst.quat[i].slerp(tq.set(t[o + 3], t[o + 4], t[o + 5], t[o + 6]).normalize(), alpha); }
        }
        this.poseBeast(bst);
        bst.ko = pl.ko; bst.name = pl.n; bst.me = pl.id === meId;
      }
      for (const [id, bb] of this.beasts) if (!bb.seen) this.removeBeast(id);
    }
    // liquids + belts
    if (this.liquid) {
      const arr = this.liquid.m.geometry.attributes.position.array, base = this.liquid.base, t = this.time;
      for (let i = 0; i < arr.length; i += 3) arr[i + 1] = base[i + 1] + Math.sin(base[i] * .6 + t * 1.6) * .12 + Math.cos(base[i + 2] * .5 + t * 1.1) * .1;
      this.liquid.m.geometry.attributes.position.needsUpdate = true;
      if (this.liquid.lava) this.liquid.m.material.emissiveIntensity = .8 + Math.sin(t * 2) * .15;
    }
    for (const bl of this.belts) bl.t.offset.x -= bl.v * dt;
    // particles
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const m = this.parts[i], u = m.userData; u.life -= dt; u.v.y -= 9 * dt;
      m.position.addScaledVector(u.v, dt); m.material.opacity = Math.max(0, u.life * 1.5);
      if (u.life <= 0) { this.scene.remove(m); m.material.dispose(); this.parts.splice(i, 1); }
    }
    this.updateCamera(dt, meId);
    // name tags
    const w = innerWidth, h = innerHeight;
    for (const bb of this.beasts.values()) {
      tv.copy(bb.pos[P.HEAD]); tv.y += .55; tv.project(this.camera);
      const vis = tv.z < 1;
      bb.tag.style.display = vis ? '' : 'none';
      if (vis) { bb.tag.style.left = ((tv.x + 1) / 2 * w) + 'px'; bb.tag.style.top = ((1 - tv.y) / 2 * h) + 'px'; }
      const label = (bb.me ? '▼ ' : '') + (bb.name || '') + (bb.ko ? ' 💫' : '');
      if (bb.tag.textContent !== label) bb.tag.textContent = label;
      bb.tag.style.color = bb.me ? '#ffe14d' : '#fff';
    }
    this.renderer.render(this.scene, this.camera);
  }
  updateCamera(dt, meId) {
    const pts = [...this.beasts.values()].map(b => b.pos[P.PELVIS]).filter(p => p.y > -2);
    const t = new THREE.Vector3(); let spread = 4;
    if (pts.length) {
      const box = new THREE.Box3().setFromPoints(pts); box.getCenter(t);
      spread = Math.max(box.max.x - box.min.x, (box.max.z - box.min.z) * 1.3, 3);
      const me = meId && this.beasts.get(meId);
      if (me) t.lerp(me.pos[P.PELVIS], .35);
    }
    const portrait = innerWidth < innerHeight;
    const dist = Math.min(22, Math.max(8, 5.5 + spread * (portrait ? 1.5 : .95)));
    const k = 1 - Math.exp(-dt * 3);
    this.camTarget.lerp(t, k); this.camDist += (dist - this.camDist) * k;
    const dir = new THREE.Vector3(0, .62, 1).normalize();
    this.camera.position.copy(this.camTarget).addScaledVector(dir, this.camDist);
    this.camera.lookAt(this.camTarget.x, this.camTarget.y + .6, this.camTarget.z);
    this.sun.position.copy(this.camTarget).add(new THREE.Vector3(5, 12, 7)); this.sun.target.position.copy(this.camTarget);
  }
}
