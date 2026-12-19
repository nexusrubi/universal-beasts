// three.js renderer: arenas, skinned beasts driven by ragdoll bodies, hats, effects, camera.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone as skeletonClone} from 'three/addons/utils/SkeletonUtils.js';
import {ARENAS, PARTS, PART, BS} from '../shared/sim.js';
import {REST, MODEL_FLOOR} from '../shared/rig.js';
import {colorOf} from '../shared/items.js';
import {skinMaterial, makeFace, SKIN_KIND} from './skins.js';
import {canvasTex, buildBox, buildProp, buildScenery, animateScenery, newDecorState} from './decor.js';

const P = PART;
const DRIVE = {Hips: P.PELVIS, Spine: P.PELVIS, Spine1: P.CHEST, Spine2: P.CHEST, Neck: P.HEAD, Head: P.HEAD,
  LeftArm: P.UA_L, LeftForeArm: P.FA_L, RightArm: P.UA_R, RightForeArm: P.FA_R,
  LeftUpLeg: P.TH_L, LeftLeg: P.SH_L, RightUpLeg: P.TH_R, RightLeg: P.SH_R};
const NB = PARTS.length;
// first bone of each body segment: placed where its own body says, so pulled-apart joints stretch the mesh
const SEG_ROOT = ['Spine2', 'Neck', 'LeftArm', 'LeftForeArm', 'RightArm', 'RightForeArm', 'LeftUpLeg', 'LeftLeg', 'RightUpLeg', 'RightLeg'];
const tv2 = new THREE.Vector3(), tv3 = new THREE.Vector3();
const tq = new THREE.Quaternion(), tq2 = new THREE.Quaternion(), tv = new THREE.Vector3();

export class Renderer {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: 'high-performance'});
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(48, 1, .1, 200);
    this.camera.position.set(0, 7, 11);
    this.camTarget = new THREE.Vector3(); this.cam = {yaw: 0, pitch: .32, dist: 4.4, idle: 0}; this.curDist = 4.4;
    this.ray = new THREE.Raycaster(); this.shake = 0; this.spectate = false; this.specIdx = 0;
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
    this.camera.fov = w < h ? 75 : 60; this.camera.updateProjectionMatrix();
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
    this.restHips = new THREE.Vector3(...REST.Hips).multiplyScalar(BS);
    // each segment root bone's rest position relative to its body's centre (physics size)
    this.segRoot = {}; this.boneRest = {};
    for (const n of SEG_ROOT) if (REST[n] && n in DRIVE) {
      const c = PARTS[DRIVE[n]].c;
      this.segRoot[n] = DRIVE[n]; this.boneRest[n] = new THREE.Vector3(REST[n][0] * BS - c[0], REST[n][1] * BS - c[1], REST[n][2] * BS - c[2]);
    }
  }

  makeBeast(id, color, hat, skin = 's_plush') {
    const obj = skeletonClone(this.template);
    obj.scale.setScalar(BS);                          // beasts are drawn at the physics size
    const rig = obj.getObjectByName(this.rigName);   // same name in every clone
    const bones = {};
    let mesh = null;
    obj.traverse(o => {
      if (o.isBone) bones[o.name.replace(/^mixamorig:?/, '')] = o;
      if (o.isSkinnedMesh) {
        mesh = o; o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true;
        o.material = skinMaterial(skin, colorOf(color), this.greyMap);
      }
    });
    const hips = bones.Hips;
    const order = []; const walk = b => { order.push(b); for (const c of b.children) if (c.isBone) walk(c); }; walk(hips);
    const hatObj = this.makeHat(hat, color); hatObj.scale.setScalar(BS); this.scene.add(hatObj);
    if (SKIN_KIND[skin] !== 'smooth') hatObj.add(this.faceFor(mesh.material));   // the face rides on the head transform with the hat
    this.scene.add(obj);
    const tag = document.createElement('div'); tag.className = 'tag'; document.getElementById('tags').appendChild(tag);
    const b = {id, obj, rig, bones, order, mesh, hat: hatObj, hatId: hat, color, skin, tag, seen: true,
      pos: Array.from({length: NB}, () => new THREE.Vector3()), quat: Array.from({length: NB}, () => new THREE.Quaternion()),
      worldQ: new Map(), propeller: hatObj.getObjectByName('prop')};
    this.beasts.set(id, b); return b;
  }
  removeBeast(id) {
    const b = this.beasts.get(id); if (!b) return;
    this.scene.remove(b.obj); this.scene.remove(b.hat); b.tag.remove();
    b.mesh.material.dispose(); this.beasts.delete(id);
    if (this.followId === id) this.followId = null;
  }
  faceFor(mat) {
    const f = makeFace(mat); f.position.set(0, -.2, 0);   // hat group sits .2 above the head centre
    return f;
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
    tv.divideScalar(BS);                      // into the clone's (scaled) space
    tv.y += MODEL_FLOOR;                      // into rig space (rig sits at y = -MODEL_FLOOR)
    b.bones.Hips.position.copy(tv).divideScalar(this.rigScale);
    b.worldQ.clear();
    const parentQ = new THREE.Quaternion();   // rig root has no rotation
    const S = BS * this.rigScale, wpos = b.worldP || (b.worldP = new Map());
    wpos.clear();
    for (const bone of b.order) {
      const n = bone.name.replace(/^mixamorig:?/, '');
      const pq = bone.parent.isBone ? b.worldQ.get(bone.parent) : parentQ;
      if (!bone.parent.isBone) wpos.set(bone, tv3.copy(b.bones.Hips.position).multiplyScalar(S).add(tv2.set(0, -MODEL_FLOOR * BS, 0)).clone());
      else {
        const pp = wpos.get(bone.parent);
        if (this.segRoot[n] !== undefined) {               // stretch: this bone sits on its own body
          const part = this.segRoot[n];
          const target = tv2.copy(this.boneRest[n]).applyQuaternion(b.quat[part]).add(b.pos[part]);
          bone.position.copy(tv3.copy(target).sub(pp).applyQuaternion(tq2.copy(pq).invert()).divideScalar(S));
          wpos.set(bone, target.clone());
        } else {
          if (bone.userData.rest) bone.position.copy(bone.userData.rest);
          wpos.set(bone, tv3.copy(bone.position).multiplyScalar(S).applyQuaternion(pq).add(pp).clone());
        }
      }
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
    b.hat.position.copy(new THREE.Vector3(0, .2 * BS, .0).applyQuaternion(hq).add(b.pos[P.HEAD]));
    b.hat.quaternion.copy(hq);
    if (b.propeller) b.propeller.rotation.y += .5;
  }

  /* ------------------------------------------------------------ arenas */
  buildArena(index) {
    if (index === this.arenaIndex) return; this.arenaIndex = index;
    const G = this.arenaGroup;
    G.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    while (G.children.length) G.remove(G.children[0]);
    const A = ARENAS[index]; this.kin = []; this.liquid = null;
    const D = this.decor = newDecorState();
    const sky = canvasTex(4, 256, (x, w, h) => { const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, A.sky[0]); gr.addColorStop(1, A.sky[1]); x.fillStyle = gr; x.fillRect(0, 0, w, h); });
    sky.wrapS = sky.wrapT = THREE.ClampToEdgeWrapping; this.scene.background = sky;
    const dark = A.name.includes('FOUNDRY'), attic = A.name.includes('ATTIC'), gym = A.name.includes('GYM');
    this.scene.fog = new THREE.Fog(A.sky[1], attic || gym ? 14 : 24, attic || gym ? 40 : 75);
    this.hemi.intensity = dark ? 1.0 : attic ? .7 : 1.6; this.sun.intensity = dark ? 1.4 : attic ? .5 : 2.4;
    this.hemi.color.set(attic ? '#c8b8ff' : '#ffffff'); this.sun.color.set(attic ? '#9fbfff' : '#fff2dd');
    for (const bx of A.boxes) { const m = buildBox(bx, G, D); if (m && bx.kin) this.kin.push(m); }
    this.props = (A.props || []).map(pd => { const m = buildProp(pd); G.add(m); return m; });
    if (A.liquid) {
      const geo = new THREE.PlaneGeometry(90, 90, 90, 90); geo.rotateX(-Math.PI / 2);
      const water = A.liquid.kind === 'water';
      const mat = water ? new THREE.MeshPhysicalMaterial({color: A.liquid.color, roughness: .08, metalness: 0, transmission: 0, transparent: true, opacity: .88, clearcoat: 1, clearcoatRoughness: .1})
        : new THREE.MeshStandardMaterial({color: A.liquid.color, roughness: .6, emissive: new THREE.Color('#ff3a00'), emissiveIntensity: .9});
      const m = new THREE.Mesh(geo, mat); m.position.y = A.liquid.y; m.receiveShadow = water; G.add(m);
      this.liquid = {m, base: geo.attributes.position.array.slice(), lava: !water};
      if (!water) { const l = new THREE.PointLight(0xff6a1e, 40, 18); l.position.set(0, A.liquid.y + 1.5, 0); G.add(l); }
    }
    buildScenery(A, G, D, this.scene);
    this.camInit = false;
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
        if (bst && (bst.hatId !== pl.h || bst.color !== pl.c || bst.skin !== (pl.s || 's_plush'))) { this.removeBeast(pl.id); bst = null; }
        if (!bst) bst = this.makeBeast(pl.id, pl.c, pl.h, pl.s || 's_plush');
        bst.seen = true;
        const nb = k && k.pl.find(q => q.id === pl.id && q.b);
        for (let i = 0; i < NB; i++) {
          const o = i * 7, s = pl.b;
          bst.pos[i].set(s[o], s[o + 1], s[o + 2]); bst.quat[i].set(s[o + 3], s[o + 4], s[o + 5], s[o + 6]).normalize();
          if (nb) { const t = nb.b; bst.pos[i].lerp(tv.set(t[o], t[o + 1], t[o + 2]), alpha); bst.quat[i].slerp(tq.set(t[o + 3], t[o + 4], t[o + 5], t[o + 6]).normalize(), alpha); }
        }
        this.poseBeast(bst);
        bst.ko = pl.ko; bst.name = pl.n; bst.owner = !!pl.o; bst.me = pl.id === meId; bst.stun = pl.st || 0; bst.charging = pl.ch;
      }
      for (const [id, bb] of this.beasts) if (!bb.seen) this.removeBeast(id);
      if (a.pr && this.props) this.props.forEach((m, i) => {
        const p = a.pr[i], q = k && k.pr && k.pr[i]; if (!p) return;
        m.position.set(p[0], p[1], p[2]); m.quaternion.set(p[3], p[4], p[5], p[6]).normalize();
        if (q) { m.position.lerp(tv.set(q[0], q[1], q[2]), alpha); m.quaternion.slerp(tq.set(q[3], q[4], q[5], q[6]).normalize(), alpha); }
      });
    }
    // liquids + belts
    if (this.liquid) {
      const arr = this.liquid.m.geometry.attributes.position.array, base = this.liquid.base, t = this.time;
      for (let i = 0; i < arr.length; i += 3) arr[i + 1] = base[i + 1] + Math.sin(base[i] * .6 + t * 1.6) * .12 + Math.cos(base[i + 2] * .5 + t * 1.1) * .1;
      this.liquid.m.geometry.attributes.position.needsUpdate = true;
      if (this.liquid.lava) this.liquid.m.material.emissiveIntensity = .8 + Math.sin(t * 2) * .15;
    }
    if (this.decor) { for (const bl of this.decor.belts) bl.t.offset.x -= bl.v * dt; animateScenery(this.decor, this.time, dt, this); }
    // particles
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const m = this.parts[i], u = m.userData; u.life -= dt; if (!u.nog) u.v.y -= 9 * dt; else m.scale.multiplyScalar(1 + dt * u.grow);
      m.position.addScaledVector(u.v, dt); m.material.opacity = Math.max(0, u.nog ? u.life * .2 : u.life * 1.5);
      if (u.life <= 0) { this.scene.remove(m); m.material.dispose(); this.parts.splice(i, 1); }
    }
    this.updateCamera(dt, meId);
    // name tags
    const w = innerWidth, h = innerHeight;
    for (const bb of this.beasts.values()) {
      tv.copy(bb.pos[P.HEAD]); tv.y += .45; tv.project(this.camera);
      const vis = tv.z < 1 && !(bb.me && !this.menuFollow) && bb.id !== this.menuFollow;
      bb.tag.style.display = vis ? '' : 'none';
      if (vis) { bb.tag.style.left = ((tv.x + 1) / 2 * w) + 'px'; bb.tag.style.top = ((1 - tv.y) / 2 * h) + 'px'; }
      const label = (bb.me ? '▼ ' : '') + (bb.owner ? '🔨 ' : '') + (bb.name || '') + (bb.ko ? ' 💫' : '');
      if (bb.tag.textContent !== label) bb.tag.textContent = label;
      bb.tag.style.color = bb.owner ? '#ffb02e' : bb.me ? '#ffe14d' : '#fff';
    }
    this.renderer.render(this.scene, this.camera);
  }
  /* ------------------------------------------------------------ third-person camera
     yaw/pitch orbit around the followed beast; main.js feeds look input via orbit(). */
  orbit(dx, dy) {
    this.cam.yaw -= dx; this.cam.pitch = Math.max(-.25, Math.min(1.25, this.cam.pitch + dy)); this.cam.idle = 0;
  }
  updateCamera(dt, meId) {
    const C = this.cam;
    C.idle += dt;
    let follow = null;
    const menu = !!this.menuFollow && meId === this.menuFollow;
    if (meId && this.beasts.get(meId)) follow = this.beasts.get(meId);
    else if (this.spectate) {                         // dead or waiting: follow someone else
      const alive = [...this.beasts.values()].filter(b => b.pos[P.PELVIS].y > -2);
      if (alive.length) { this.specIdx = ((this.specIdx || 0) % alive.length + alive.length) % alive.length; follow = alive[this.specIdx]; }
    }
    this.followId = follow ? follow.id : null;
    const A = ARENAS[Math.max(0, this.arenaIndex)];
    let target;
    if (follow) {
      target = tv.copy(follow.pos[P.PELVIS]); target.y += .62;
      if (!this.camInit) {                            // start behind the beast, looking toward the arena centre
        C.yaw = Math.atan2(target.x - 0, target.z - 0); C.pitch = .32; this.camInit = true; this.camTarget.copy(target);
      }
      if (menu) { C.yaw += dt * .25; C.pitch = .18; }
      else if (C.idle > 2.5 && follow.me) {               // gently swing behind while running, after the player stops steering
        const v = this._lastFollowPos ? target.clone().sub(this._lastFollowPos) : new THREE.Vector3();
        const sp = Math.hypot(v.x, v.z) / Math.max(dt, 1e-3);
        if (sp > 1.5) { const want = Math.atan2(-v.x, -v.z); let d = want - C.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); C.yaw += d * Math.min(1, dt * .8); }
      }
      this._lastFollowPos = target.clone();
    } else {                                          // menu: slow cinematic orbit around the arena
      target = tv.set(0, .8, 0); C.yaw += dt * .12; C.pitch = .38; void A;
    }
    const k = 1 - Math.exp(-dt * (follow ? 10 : 2));
    this.camTarget.lerp(target, k);
    const want = follow ? (menu ? 2.9 : C.dist) : 9.5;
    // menu: shift the picture so your beast stands to the right of the menu column
    const w = innerWidth, h = innerHeight;
    if (menu && w > h) this.camera.setViewOffset(w, h, -w * .2, 0, w, h); else if (this.camera.view) this.camera.clearViewOffset();
    const dir = new THREE.Vector3(Math.sin(C.yaw) * Math.cos(C.pitch), Math.sin(C.pitch), Math.cos(C.yaw) * Math.cos(C.pitch));
    // keep the camera out of walls and floors
    let dist = want;
    if (follow && this.decor) {
      this.ray.set(this.camTarget, dir); this.ray.far = want + .3;
      const hit = this.ray.intersectObjects(this.decor.collide, false)[0];
      if (hit) dist = Math.max(.9, hit.distance - .3);
    }
    this.curDist += (dist - this.curDist) * (dist < this.curDist ? 1 : 1 - Math.exp(-dt * 3));
    this.camera.position.copy(this.camTarget).addScaledVector(dir, this.curDist);
    this.camera.lookAt(this.camTarget.x, this.camTarget.y + .15, this.camTarget.z);
    // shake on big hits
    if (this.shake > 0) { this.shake = Math.max(0, this.shake - dt * 2.5); const s = this.shake * .12; this.camera.position.x += (Math.random() - .5) * s; this.camera.position.y += (Math.random() - .5) * s; }
    const c = this.camTarget;
    this.sun.position.set(c.x + 5, c.y + 12, c.z + 7); this.sun.target.position.copy(c);
  }
  // camera-relative movement: turn stick (mx, mz) into world-space (x, z)
  aimYaw() { return this.cam.yaw + Math.PI; }        // the direction the camera looks, as a beast yaw
  toWorld(mx, mz) {
    const y = this.cam.yaw, c = Math.cos(y), s = Math.sin(y);
    return [mx * c + mz * s, -mx * s + mz * c];
  }
  setQuality(q) {
    const pr = Math.min(window.devicePixelRatio || 1, q === 'low' ? 1 : q === 'med' ? 1.5 : 2);
    this.renderer.setPixelRatio(pr);
    this.renderer.shadowMap.enabled = q !== 'low'; this.sun.castShadow = q !== 'low';
    const sz = q === 'high' ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== sz) { this.sun.shadow.mapSize.set(sz, sz); if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; } }
    this.scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
    this.resize();
  }
  puff(p, color, size = .4) {
    if (this.parts.length > 160) return;
    const m = new THREE.Mesh(this.particleGeo, new THREE.MeshStandardMaterial({color, transparent: true, opacity: .5, roughness: 1, depthWrite: false}));
    m.scale.setScalar(size); m.position.set(p[0], p[1], p[2]);
    m.userData = {v: new THREE.Vector3((Math.random() - .5) * .4, 1.2, (Math.random() - .5) * .4), life: 2.5, grow: .5, nog: true};
    this.scene.add(m); this.parts.push(m);
  }
}
