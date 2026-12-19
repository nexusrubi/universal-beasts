// Universal Beasts — shared game simulation (runs on the server for online play
// and in the browser for offline play). Active-ragdoll beasts built with cannon-es.
import * as CANNON from 'cannon-es';
import {REST} from './rig.js';
import {BOT_LOOKS, BOT_NAMES} from './items.js';

export const DT = 1 / 60;
export const SNAP_EVERY = 3;                 // 20 snapshots / second online
const G = 18;                                // a little heavier than earth: snappier, less floaty
export const BS = .8;                        // beast size: the rig is scaled down so beasts are small next to the arenas
const v3 = (x, y, z) => new CANNON.Vec3(x, y, z);
const A = n => v3(REST[n][0], REST[n][1], 0);

/* ----------------------------------------------------------------------------
   Body layout (rest pose = the model's T-pose, facing +Z, feet on y=0)
   -------------------------------------------------------------------------- */
export const PART = {PELVIS: 0, CHEST: 1, HEAD: 2, UA_L: 3, FA_L: 4, UA_R: 5, FA_R: 6, TH_L: 7, SH_L: 8, TH_R: 9, SH_R: 10};
const P = PART;
const armL0 = REST.LeftArm[0], elbL = REST.LeftForeArm[0], handL = REST.LeftHandIndex4[0];
const armY = REST.LeftArm[1];
const hipX = REST.LeftUpLeg[0], hipY = REST.LeftUpLeg[1], kneeY = REST.LeftLeg[1];
export const PARTS = [
  // name, shape, half extents / radius, centre, mass
  {n: 'pelvis', box: [.24, .14, .17], c: [0, .62, 0], m: 9},
  {n: 'chest',  box: [.27, .2, .18],  c: [0, .98, 0], m: 11},
  {n: 'head',   sph: .25,             c: [0, 1.46, .03], m: 4},
  {n: 'uaL', box: [(elbL - armL0) / 2, .085, .085], c: [(armL0 + elbL) / 2, armY, 0], m: 1.6},
  {n: 'faL', box: [(handL - elbL) / 2, .095, .095], c: [(elbL + handL) / 2, armY, 0], m: 1.8},
  {n: 'uaR', box: [(elbL - armL0) / 2, .085, .085], c: [-(armL0 + elbL) / 2, armY, 0], m: 1.6},
  {n: 'faR', box: [(handL - elbL) / 2, .095, .095], c: [-(elbL + handL) / 2, armY, 0], m: 1.8},
  {n: 'thL', box: [.11, (hipY - kneeY) / 2, .11], c: [hipX, (hipY + kneeY) / 2, 0], m: 3},
  {n: 'shL', box: [.11, kneeY / 2, .14], c: [hipX, kneeY / 2, .02], m: 3},
  {n: 'thR', box: [.11, (hipY - kneeY) / 2, .11], c: [-hipX, (hipY + kneeY) / 2, 0], m: 3},
  {n: 'shR', box: [.11, kneeY / 2, .14], c: [-hipX, kneeY / 2, .02], m: 3},
];
const JOINTS = [
  // a, b, joint position, axis (direction of child at rest), cone angle, twist angle
  [P.PELVIS, P.CHEST, [0, .78, 0], [0, 1, 0], .5, .4],
  [P.CHEST, P.HEAD, [0, 1.2, 0], [0, 1, 0], .6, .7],
  [P.CHEST, P.UA_L, [armL0, armY, 0], [1, 0, 0], 1.9, 1.2],
  [P.UA_L, P.FA_L, [elbL, armY, 0], [1, 0, 0], 1.5, .3],
  [P.CHEST, P.UA_R, [-armL0, armY, 0], [-1, 0, 0], 1.9, 1.2],
  [P.UA_R, P.FA_R, [-elbL, armY, 0], [-1, 0, 0], 1.5, .3],
  [P.PELVIS, P.TH_L, [hipX, hipY, 0], [0, -1, 0], 1.4, .4],
  [P.TH_L, P.SH_L, [hipX, kneeY, 0], [0, -1, 0], 1.3, .2],
  [P.PELVIS, P.TH_R, [-hipX, hipY, 0], [0, -1, 0], 1.4, .4],
  [P.TH_R, P.SH_R, [-hipX, kneeY, 0], [0, -1, 0], 1.3, .2],
];
// scale the whole skeleton (masses stay the same, so beasts are small but heavy)
for (const p of PARTS) { if (p.box) p.box = p.box.map(v => v * BS); if (p.sph) p.sph *= BS; p.c = p.c.map(v => v * BS); }
for (const j of JOINTS) j[2] = j[2].map(v => v * BS);
// how hard each joint resists being pulled apart before it starts to stretch (newtons). They get much
// stiffer the further they stretch, so a beast pulled from both sides goes long and rubbery, then snaps back.
const JOINT_GIVE = [9000, 5000, 3500, 3500, 3500, 3500, 9000, 7000, 9000, 7000];
const STRETCH_K = 60000, STRETCH_MAX = .55;
// while grabbed (or holding on to something) beasts turn rubbery: a tug of war pulls them long
const SOFT_GIVE = [600, 350, 200, 200, 200, 200, 600, 450, 600, 450], SOFT_K = 2200;
const HAND_TIP_L = v3(PARTS[P.FA_L].box[0] * .85, 0, 0), HAND_TIP_R = v3(-PARTS[P.FA_R].box[0] * .85, 0, 0);
const PELVIS_REST_Y = PARTS[P.PELVIS].c[1];

/* ----------------------------------------------------------------------------
   Arenas (all original). Box: centre + half extents. kin = moving platform.
   -------------------------------------------------------------------------- */
export const ARENAS = [
  {name: 'JELLY DOCKS', killY: -3, liquid: {y: -2.2, color: '#2a7bd6', kind: 'water'}, sky: ['#7cc8ff', '#e3f4ff'],
   boxes: [
     {c: [-3.6, -.3, 0], h: [2.6, .3, 2.6], col: '#a66a3f', kind: 'wood'},
     {c: [3.6, -.3, 0], h: [2.6, .3, 2.6], col: '#a66a3f', kind: 'wood'},
     {c: [-4.6, .45, -1.6], h: [.45, .45, .45], col: '#c98b4a', kind: 'crate'},
     {c: [0, -.25, 0], h: [.9, .14, 1.3], col: '#d9b26b', kind: 'raft', kin: {axis: 1, amp: .18, per: 3.2, ph: 0}},
     {c: [-6.05, 1.1, -2.45], h: [.09, 1.1, .09], col: '#3a3a44', kind: 'lamp'},
     {c: [6.05, 1.1, 2.45], h: [.09, 1.1, .09], col: '#3a3a44', kind: 'lamp'},
     {c: [-3.6, .45, -2.5], h: [2.4, .05, .05], col: '#8a6a4a', kind: 'rail'},
     {c: [3.6, .45, -2.5], h: [2.4, .05, .05], col: '#8a6a4a', kind: 'rail'},
     {c: [5.9, .25, -1.9], h: [.35, .25, .35], col: '#7a5a3a', kind: 'bollard'},
   ],
   props: [
     {kind: 'crate', box: [.3, .3, .3], c: [4.6, .3, 1.6], m: 7},
     {kind: 'crate', box: [.3, .3, .3], c: [-2.4, .3, 2.0], m: 7},
     {kind: 'crate', box: [.22, .22, .22], c: [-4.6, 1.15, -1.6], m: 4},
     {kind: 'barrel', cyl: [.26, .38], c: [2.3, .38, -1.9], m: 8},
     {kind: 'barrel', cyl: [.26, .38], c: [-5.4, .38, 1.9], m: 8},
   ],
   spawns: [[-4, 0, .6], [4, 0, -.6], [-2.2, 0, -1.4], [2.2, 0, 1.4], [-5, 0, 1.5], [5, 0, -1.5], [-3, 0, 0], [3, 0, 0]]},
  {name: 'SKY LIFTS', killY: -9, sky: ['#ff9a6c', '#ffe4b8'],
   boxes: [
     {c: [0, -.3, 0], h: [2.4, .3, 2.4], col: '#6d7b8f', kind: 'metal'},
     {c: [-4.6, -.2, 0], h: [1.3, .2, 1.6], col: '#f2c14e', kind: 'lift', kin: {axis: 1, amp: 2.2, per: 7, ph: 0}},
     {c: [4.6, -.2, 0], h: [1.3, .2, 1.6], col: '#f2c14e', kind: 'lift', kin: {axis: 1, amp: 2.2, per: 7, ph: .5}},
     {c: [0, 1.9, -3.4], h: [1.2, .15, .7], col: '#6d7b8f', kind: 'metal'},
     {c: [0, .5, -2.6], h: [.6, .5, .25], col: '#55606f', kind: 'metal'},
     {c: [-2.3, .9, 2.3], h: [.08, .9, .08], col: '#c0392b', kind: 'girder'},
     {c: [2.3, .9, 2.3], h: [.08, .9, .08], col: '#c0392b', kind: 'girder'},
     {c: [0, 1.75, 2.3], h: [2.38, .08, .08], col: '#c0392b', kind: 'girder'},
   ],
   props: [
     {kind: 'crate', box: [.28, .28, .28], c: [1.4, .28, -1.4], m: 6},
     {kind: 'crate', box: [.28, .28, .28], c: [-1.5, .28, 1.5], m: 6},
     {kind: 'cone', cyl: [.17, .3], c: [1.6, .3, 1.2], m: 2},
     {kind: 'cone', cyl: [.17, .3], c: [-1.7, .3, -1.1], m: 2},
     {kind: 'cone', cyl: [.17, .3], c: [0, 2.35, -3.4], m: 2},
   ],
   spawns: [[-1.2, 0, 1], [1.2, 0, -1], [-1.2, 0, -1], [1.2, 0, 1], [-4.6, 0, 0], [4.6, 0, 0], [0, 0, 0], [0, 0, 1.8]]},
  {name: 'CONVEYOR FOUNDRY', killY: -2.5, liquid: {y: -1.8, color: '#ff6a1e', kind: 'lava'}, sky: ['#26192d', '#5a2f2a'],
   boxes: [
     {c: [-3.4, -.3, 0], h: [3, .3, 2.4], col: '#4a4f57', kind: 'belt', belt: [-1.6, 0, 0]},
     {c: [3.4, -.3, 0], h: [3, .3, 2.4], col: '#4a4f57', kind: 'belt', belt: [1.6, 0, 0]},
     {c: [0, -.22, 0], h: [.4, .3, 2.4], col: '#6a707a', kind: 'metal'},
     {c: [-3.6, .25, -2.0], h: [.9, .25, .4], col: '#8a5a3a', kind: 'crate'},
     {c: [3.6, .25, 2.0], h: [.9, .25, .4], col: '#8a5a3a', kind: 'crate'},
     {c: [0, 1.0, -2.5], h: [.35, 1.0, .1], col: '#3b3f46', kind: 'press'},
     {c: [0, 2.05, -2.5], h: [1.8, .1, .25], col: '#e0a526', kind: 'catwalk'},
   ],
   props: [
     {kind: 'barrel', cyl: [.26, .38], c: [-1.6, .38, 1.2], m: 8},
     {kind: 'barrel', cyl: [.26, .38], c: [1.6, .38, -1.2], m: 8},
     {kind: 'barrel', cyl: [.26, .38], c: [2.6, .38, 1.4], m: 8},
     {kind: 'metalcrate', box: [.3, .3, .3], c: [-2.8, .3, -1.0], m: 9},
     {kind: 'metalcrate', box: [.3, .3, .3], c: [0, .4, 1.6], m: 9},
   ],
   spawns: [[-2.5, 0, .8], [2.5, 0, -.8], [-1, 0, -1.4], [1, 0, 1.4], [-4.5, 0, 0], [4.5, 0, 0], [0, 0, 0], [-2.5, 0, -1]]},
  {name: 'TOY ATTIC', killY: -5, sky: ['#2c2238', '#8a5c4a'],
   boxes: [
     {c: [-3, -.3, 0], h: [2, .3, 3], col: '#9b6a45', kind: 'floor'},
     {c: [3, -.3, 0], h: [2, .3, 3], col: '#9b6a45', kind: 'floor'},
     {c: [0, -.3, -2.3], h: [1, .3, .7], col: '#9b6a45', kind: 'floor'},
     {c: [0, -.3, 2.3], h: [1, .3, .7], col: '#9b6a45', kind: 'floor'},
     {c: [-4.55, .9, -2.6], h: [.42, .9, .36], col: '#6b4a32', kind: 'shelf'},
     {c: [4.2, .35, -2.3], h: [.7, .35, .45], col: '#d04a4a', kind: 'toychest'},
     {c: [3.2, .12, 2.2], h: [.6, .12, .4], col: '#3a7bd5', kind: 'books'},
   ],
   props: [
     {kind: 'block', box: [.27, .27, .27], c: [-2.4, .27, 1.6], m: 5, label: 'U'},
     {kind: 'block', box: [.27, .27, .27], c: [-2.4, .81, 1.6], m: 5, label: 'B'},
     {kind: 'block', box: [.27, .27, .27], c: [2.6, .27, -1.0], m: 5, label: 'Z'},
     {kind: 'block', box: [.27, .27, .27], c: [-3.6, .27, -1.8], m: 5, label: 'A'},
     {kind: 'ball', sph: .42, c: [3.0, .42, .8], m: 4},
   ],
   spawns: [[-3, 0, 1.2], [3, 0, -1.2], [-3, 0, -1.2], [3, 0, 1.2], [-4.2, 0, 0], [4.2, 0, 0], [0, 0, 2.3], [0, 0, -2.3]]},
  {name: 'TRAINING GYM', training: true, killY: -6, sky: ['#1e2a3a', '#3b5068'],
   boxes: [
     {c: [0, -.3, 0], h: [5, .3, 3.5], col: '#3f7fbf', kind: 'mat'},
     {c: [-4.2, .55, -2.6], h: [.8, .55, .6], col: '#e8a33a', kind: 'pad'},        // climbing practice blocks
     {c: [-2.9, .3, -2.75], h: [.5, .3, .45], col: '#e05555', kind: 'pad'},
     {c: [4.3, 1.0, -2.7], h: [.7, 1.0, .5], col: '#55b86a', kind: 'pad'},
     {c: [0, -.3, 5.2], h: [1.6, .3, 1.7], col: '#3f7fbf', kind: 'mat'},          // a ledge over the drop to practise throws
   ],
   props: [
     {kind: 'crate', box: [.3, .3, .3], c: [2.4, .3, -1.8], m: 7},
     {kind: 'ball', sph: .42, c: [-1.8, .42, 1.6], m: 4},
     {kind: 'barrel', cyl: [.26, .38], c: [3.6, .38, 1.8], m: 8},
   ],
   spawns: [[-2, 0, 0], [1.5, 0, 0], [2.8, 0, 1.4], [2.8, 0, -1.2], [0.5, 0, -2], [0.5, 0, 2], [-3.5, 0, 1.5], [3.8, 0, 0]]},
];
export const TRAINING_ARENA = ARENAS.findIndex(a => a.training);
export const PLAY_ARENAS = ARENAS.map((a, i) => i).filter(i => !ARENAS[i].training);
// Training-mode "mods" (offline only). Multipliers apply to human players.
export const DEFAULT_MODS = {power: 1, knock: 1, gravity: 1, jump: 1, speed: 1, time: 1, oneHit: false, god: false, fight: false, grip: false, dummies: 3};

/* ----------------------------------------------------------------------------
   Helpers
   -------------------------------------------------------------------------- */
const tmpQ = new CANNON.Quaternion(), tmpQ2 = new CANNON.Quaternion(), tmpV = v3(0, 0, 0), tmpV2 = v3(0, 0, 0);
function quatFromTo(a, b, out) {               // shortest rotation taking unit vector a to b
  const d = a.dot(b);
  if (d < -0.9999) { out.setFromAxisAngle(Math.abs(a.x) < .9 ? v3(1, 0, 0) : v3(0, 1, 0), Math.PI); return out; }
  const c = a.cross(b);
  out.set(c.x, c.y, c.z, 1 + d); out.normalize(); return out;
}
// Spring a body's orientation toward target quaternion with a PD torque.
const K_SCALE = 1 / BS, D_SCALE = Math.sqrt(1 / BS);
function drive(body, qt, k, d) {
  const q = body.quaternion;
  q.conjugate(tmpQ); qt.mult(tmpQ, tmpQ2);       // error = qt * q^-1
  let {x, y, z, w} = tmpQ2;
  if (w < 0) { x = -x; y = -y; z = -z; w = -w; }
  const s = Math.sqrt(x * x + y * y + z * z);
  const ang = 2 * Math.atan2(s, w);
  const I = body.inertia, m = (I.x + I.y + I.z) / 3, f = s > 1e-6 ? ang / s : 2;   // scale by inertia: stable PD
  k *= K_SCALE; d *= D_SCALE;                    // smaller limbs have less inertia but the same weight to hold up
  body.torque.x += m * (k * x * f - d * body.angularVelocity.x);
  body.torque.y += m * (k * y * f - d * body.angularVelocity.y);
  body.torque.z += m * (k * z * f - d * body.angularVelocity.z);
}
const YAXIS = v3(0, 1, 0);
const R = (a, b) => a + Math.random() * (b - a);

/* ----------------------------------------------------------------------------
   Beast
   -------------------------------------------------------------------------- */
let bitCounter = 0;
class Beast {
  constructor(match, player, x, y, z, yaw) {
    this.match = match; this.player = player; this.world = match.world;
    this.bit = 1 << (1 + (bitCounter++ % 30));
    this.bodies = []; this.constraints = [];
    this.yaw = yaw; this.lean = 0; this.roll = 0; this.str = 1; this.stun = 0; this.ko = 0;
    this.punchT = 0; this.punchCd = 0; this.punchHand = 0; this.punchHit = false; this.lastPunch = false;
    this.punchHeld = 0; this.punchPow = 1; this.kickT = 0; this.kickCd = 0; this.kickHit = false; this.stagger = 0; this.climbing = false;
    this.jumpCd = 0; this.grounded = false; this.groundT = 0; this.phase = 0;
    this.grabs = [null, null]; this.grabCd = [0, 0]; this.thrownT = 0; this.prevVy = 0; this.stepSide = 0; this.lifting = false; this.alive = true; this.lastHitBy = null;
    const q0 = new CANNON.Quaternion(); q0.setFromAxisAngle(YAXIS, yaw);
    const base = v3(x, y, z);
    for (const p of PARTS) {
      const shape = p.box ? new CANNON.Box(v3(...p.box)) : new CANNON.Sphere(p.sph);
      const b = new CANNON.Body({mass: p.m, material: match.matBeast, linearDamping: .05, angularDamping: .3,
        collisionFilterGroup: this.bit, collisionFilterMask: ~this.bit});
      b.addShape(shape);
      b.position.copy(base.vadd(q0.vmult(v3(...p.c))));
      b.quaternion.copy(q0);
      b.beast = this; b.part = this.bodies.length;
      this.world.addBody(b); this.bodies.push(b);
    }
    for (const [ia, ib, jp, ax, cone, twist] of JOINTS) {
      const a = this.bodies[ia], b = this.bodies[ib], pa = PARTS[ia].c, pb = PARTS[ib].c;
      const c = new CANNON.ConeTwistConstraint(a, b, {
        pivotA: v3(jp[0] - pa[0], jp[1] - pa[1], jp[2] - pa[2]),
        pivotB: v3(jp[0] - pb[0], jp[1] - pb[1], jp[2] - pb[2]),
        axisA: v3(...ax), axisB: v3(...ax), angle: cone, twistAngle: twist, collideConnected: false, maxForce: 1e5});
      this.world.addConstraint(c); this.constraints.push(c);
    }
    for (const b of this.bodies) b.addEventListener('collide', e => this.onCollide(b, e));
    this.heldT = 0;
    this.joints = this.constraints.map((c, i) => ({c, base: JOINT_GIVE[i], soft: SOFT_GIVE[i], eqs: [c.equationX, c.equationY, c.equationZ]}));
  }
  get pelvis() { return this.bodies[P.PELVIS]; }
  get chest() { return this.bodies[P.CHEST]; }
  get head() { return this.bodies[P.HEAD]; }
  mass() { return this.bodies.reduce((s, b) => s + b.mass, 0); }

  destroy() {
    this.releaseAll(); this.alive = false;
    for (const c of this.constraints) this.world.removeConstraint(c);
    for (const b of this.bodies) this.world.removeBody(b);
    this.bodies = []; this.constraints = [];
  }
  // throwIt: 0 = just let go, 1 = toss (released while carrying / swinging), 2 = hurl (punch while carrying)
  releaseAll(throwIt = 0) {
    let thrown = null;
    for (let h = 0; h < 2; h++) {
      const g = this.grabs[h]; if (!g) continue;
      this.world.removeConstraint(g.c);
      this.grabs[h] = null; this.grabCd[h] = .3;
      if (!throwIt || thrown === g.body.beast || thrown === g.body || g.body.mass === 0) continue;
      const carried = this.lifting || this.wasLifting;
      const hand = this.bodies[h ? P.FA_R : P.FA_L].velocity;
      const aimY = this.aimYaw(), ap = this.player.input.ap || 0;
      const up = carried ? .42 + ap * .3 : .25 + ap * .3;
      const dir = v3(Math.sin(aimY) * Math.cos(up), Math.sin(up), Math.cos(aimY) * Math.cos(up));
      const power = (this.player.bot ? .8 : Math.sqrt(this.match.mods.power * this.match.mods.knock));
      const dazed = g.body.beast && (g.body.beast.ko > 0 || g.body.beast.stun > 40);
      let speed = throwIt === 2 ? 13 : carried ? 10.5 : Math.min(9, hand.length() * .9);   // a swing passes on the arm's speed
      if (dazed) speed *= 1.2;
      speed *= power * (this.player.strong ? 1.6 : 1);
      if (speed < 2.5) continue;
      const ob = g.body.beast, bodies = ob ? ob.bodies : [g.body];
      for (const b of bodies) {
        b.velocity.x = b.velocity.x * .3 + dir.x * speed; b.velocity.y = Math.max(b.velocity.y, 0) * .3 + dir.y * speed + 1; b.velocity.z = b.velocity.z * .3 + dir.z * speed;
      }
      if (ob) {
        ob.lastHitBy = this.player; ob.thrownT = 1.2; ob.str = Math.min(ob.str, .08); ob.stun += throwIt === 2 ? 18 : 10;
        ob.head.angularVelocity.x += dir.z * 8; ob.head.angularVelocity.z -= dir.x * 8;
      } else g.body.angularVelocity.set(R(-6, 6), R(-6, 6), R(-6, 6));
      for (const b of this.bodies) { b.velocity.x -= dir.x * speed * .06; b.velocity.z -= dir.z * speed * .06; }   // a little recoil
      thrown = ob || g.body;
      this.match.emit({e: 'throw', id: this.player.id, pow: Math.round(speed)});
    }
    this.lifting = false;
  }
  // where the arms aim: the camera direction for humans, straight ahead for bots
  aimYaw() { const a = this.player.input.aw; return a === undefined || a === null ? this.yaw : a; }
  tryGrab(h, body, other, wp) {
    if (this.grabs[h] || this.grabCd[h] > 0 || !other || other === body || other.beast === this) return false;
    const tip = h === 0 ? HAND_TIP_L : HAND_TIP_R;
    wp = wp || body.pointToWorldFrame(tip);
    if (other.mass === 0 && !other.beast) {          // the world: walls and ledges yes, the middle of the floor no
      if (other.aabbNeedsUpdate) other.updateAABB();
      const a = other.aabb;
      if (wp.y > a.upperBound.y - .06 && Math.min(wp.x - a.lowerBound.x, a.upperBound.x - wp.x, wp.z - a.lowerBound.z, a.upperBound.z - wp.z) > .3) return false;
    }
    const pivotB = other.pointToLocalFrame(wp);
    const c = new CANNON.PointToPointConstraint(body, tip, other, pivotB, other.mass === 0 ? 2600 : 4200);
    c.collideConnected = false;
    this.world.addConstraint(c);
    this.grabs[h] = {c, body: other};
    this.match.emit({e: 'grab', id: this.player.id});
    return true;
  }
  startPunch(pow) {
    const B = this.bodies;
    this.punchHand ^= 1; this.punchT = pow > 1.2 ? .34 : .26; this.punchCd = pow > 1.2 ? .55 : .32; this.punchHit = false; this.punchPow = pow;
    const fa = B[this.punchHand ? P.FA_R : P.FA_L], ua = B[this.punchHand ? P.UA_R : P.UA_L];
    const dir = v3(Math.sin(this.yaw), .05, Math.cos(this.yaw));
    fa.velocity.vadd(dir.scale(10 * Math.min(1.8, pow)), fa.velocity); ua.velocity.vadd(dir.scale(4 * pow), ua.velocity);
    this.chest.angularVelocity.y += (this.punchHand ? 1 : -1) * 5 * Math.min(1.6, pow);
    this.match.emit({e: pow > 1.2 ? 'haymaker' : 'swing', id: this.player.id});
    this.punchHeld = 0;
  }
  // each arm is held up separately (L / R); plain "grab" (bots, keyboard shift) means both
  armHeld(h) { const i = this.player.input; return i.split ? !!(h ? i.gr : i.gl) : !!i.grab; }
  knockOut(t) { if (this.player.god) { this.stun = 0; return; } this.ko = Math.max(this.ko, t); this.stun = 0; this.releaseAll(); this.match.emit({e: 'ko', id: this.player.id}); }

  hurt(ob, other, dmg, dir, push, kind) {
    const md = this.match.mods, mine = !this.player.bot;
    if (mine) { dmg *= md.power; push *= md.knock; }
    if (this.player.strong) { dmg *= 3; push *= 2.5; }           // owner's super strength
    if (!ob.player.bot && md.god) dmg = 0;
    if (ob.player.god) dmg = 0;
    const kx = (mine ? md.knock : 1) * (this.player.strong ? 4 : 1);
    if (kx > 1) {                                      // extra knockback launches the whole beast
      const k = Math.min(30, (kx - 1) * push * .35 / (this.player.strong ? 2.5 : 1));
      for (const b of ob.bodies) { b.velocity.x += dir.x * k; b.velocity.y += Math.max(.25, dir.y) * k * .6; b.velocity.z += dir.z * k; }
    }
    if (mine && md.oneHit && dmg > 0) dmg = 999;
    ob.stun += dmg; ob.lastHitBy = this.player; ob.stagger = Math.max(ob.stagger, Math.min(.8, dmg / 40));
    ob.str = Math.max(.12, ob.str - dmg / 70);        // big hits make the body go floppy for a moment
    other.velocity.vadd(dir.scale(push), other.velocity);
    ob.chest.velocity.vadd(dir.scale(push * .35), ob.chest.velocity);
    this.match.emit({e: 'hit', id: ob.player.id, by: this.player.id, head: other.part === P.HEAD, kind, dmg: Math.round(dmg),
      p: [other.position.x, other.position.y, other.position.z]});
    if (ob.stun >= 100 && ob.ko <= 0) ob.knockOut(3 + Math.min(2, dmg / 25));
  }
  onCollide(body, e) {
    if (!this.alive) return;
    const other = e.body, ob = other.beast;
    if (this.ko > 0) return;
    // dropkick: shins hit while kicking
    if (ob && ob !== this && this.kickT > 0 && !this.kickHit && (body.part === P.SH_L || body.part === P.SH_R)) {
      const rel = body.velocity.vsub(other.velocity).length();
      if (rel > 2) {
        this.kickHit = true;
        const dmg = (other.part === P.HEAD ? 34 : 22) * Math.min(1.5, rel / 5);
        this.hurt(ob, other, dmg, v3(Math.sin(this.yaw), .45, Math.cos(this.yaw)), Math.min(10, rel * 1.1), 'kick');
      }
    }
    // slamming into things hurts (thrown beasts most of all)
    if (!ob && (body.part === P.HEAD || body.part === P.CHEST || body.part === P.PELVIS) && e.contact) {
      const imp = Math.abs(e.contact.getImpactVelocityAlongNormal());
      const lim = this.thrownT > 0 ? 4.5 : 9;
      if (imp > lim && (this.impactCd || 0) <= 0) {
        this.impactCd = .25;
        const dmg = (imp - lim) * (body.part === P.HEAD ? 7 : 4);
        if (!this.player.god) { this.stun += dmg; this.str = Math.max(.1, this.str - dmg / 60); }
        this.match.emit({e: 'slam', id: this.player.id, pow: Math.round(imp), p: [body.position.x, body.position.y, body.position.z]});
        if (this.stun >= 100 && this.ko <= 0) this.knockOut(3);
      }
    }
    const hand = body.part === P.FA_L ? 0 : body.part === P.FA_R ? 1 : -1;
    if (hand < 0) return;
    // punches (jabs and charged haymakers)
    if (ob && ob !== this && this.punchT > .08 && this.punchHand === hand && !this.punchHit) {
      const rel = body.velocity.vsub(other.velocity).length();
      if (rel > 2.5) {
        this.punchHit = true;
        const pw = this.punchPow;
        const dmg = (other.part === P.HEAD ? 24 : 10) * Math.min(1.6, rel / 6) * pw;
        this.hurt(ob, other, dmg, v3(Math.sin(this.yaw), .2 + .1 * pw, Math.cos(this.yaw)), Math.min(5 + 4 * pw, rel * .7 * pw), pw > 1.2 ? 'haymaker' : 'jab');
      }
    }
    // grabbing (beasts or the world: grab ledges to hang on!)
    if (this.armHeld(hand) && !(ob === this)) this.tryGrab(hand, body, other);
  }

  // rubbery joints: the further a joint is pulled open, the harder it pulls back
  stretchJoints(dt) {                            // cannon clamps impulses per step, so newtons x dt
    let most = 0;
    const soft = this.heldT > 0 || !!(this.grabs[0] || this.grabs[1]);
    for (const j of this.joints) {
      const c = j.c, a = c.bodyA.pointToWorldFrame(c.pivotA, tmpV), b = c.bodyB.pointToWorldFrame(c.pivotB, tmpV2);
      const gap = a.distanceTo(b); if (gap > most) most = gap;
      const f = gap > STRETCH_MAX ? 1e5 : soft ? j.soft + SOFT_K * gap * (1 + gap * 4) : j.base + STRETCH_K * gap * (1 + gap * 6);
      const imp = f * dt; for (const e of j.eqs) { e.maxForce = imp; e.minForce = -imp; }
    }
    this.stretch = most;
  }
  think(dt) {
    const inp = this.player.input, B = this.bodies, pel = this.pelvis, ch = this.chest;
    this.stretchJoints(dt);
    if (this.punchCd > 0) this.punchCd -= dt;
    if (this.punchT > 0) this.punchT -= dt;
    if (this.jumpCd > 0) this.jumpCd -= dt;
    if (this.kickT > 0) this.kickT -= dt;
    if (this.kickCd > 0) this.kickCd -= dt;
    if (this.stagger > 0) this.stagger -= dt;
    if (this.thrownT > 0) this.thrownT -= dt;
    if (this.heldT > 0) this.heldT -= dt;
    if (this.impactCd > 0) this.impactCd -= dt;
    for (let h = 0; h < 2; h++) if (this.grabCd[h] > 0) this.grabCd[h] -= dt;
    this.stun = Math.max(0, this.stun - 9 * dt);
    if (this.ko > 0) { this.ko -= dt; if (this.ko <= 0) this.str = .2; else { this.str = 0; return; } }
    // muscles come back after being hit or thrown (slower while flying through the air)
    this.str = Math.min(1, this.str + dt * (this.thrownT > 0 ? .25 : 1.1));
    const s = this.str * (1 - Math.min(.6, this.stun / 160)) * (this.stagger > 0 ? .45 : 1);

    // ground probe
    const from = pel.position, to = v3(from.x, from.y - 1.15 * BS, from.z);
    const ray = new CANNON.RaycastResult();
    this.world.raycastClosest(from, to, {collisionFilterMask: ~this.bit, skipBackfaces: true}, ray);
    const hit = ray.hasHit && (!ray.body.beast || ray.body.beast !== this);
    const dist = hit ? from.y - ray.hitPointWorld.y : 9;
    const wasGround = this.grounded;
    this.grounded = hit && dist < PELVIS_REST_Y + .3 * BS;
    this.groundT = this.grounded ? .12 : this.groundT - dt;
    const onGround = this.groundT > 0;
    if (this.grounded && !wasGround && this.prevVy < -5.5) {          // heavy landing: knees buckle
      const k = Math.min(1, (-this.prevVy - 5.5) / 8);
      this.str = Math.max(.35, this.str - k * .5);
      this.match.emit({e: 'land', id: this.player.id, pow: +(k.toFixed(2))});
    }
    this.prevVy = pel.velocity.y;
    // balance: how upright the chest is (1 = standing, 0 = lying flat)
    const up = ch.quaternion.vmult(YAXIS, tmpV2).y;
    const upright = Math.max(0, Math.min(1, (up - .15) / .6));

    // movement: beasts are heavy, so they build up speed, lean into it and skid to a stop
    let mx = inp.mx || 0, mz = inp.mz || 0;
    const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
    const moving = ml > .15;
    const grabbing = !!inp.grab, holding = !!(this.grabs[0] || this.grabs[1]);
    const armsUp = this.armHeld(0) || this.armHeld(1);
    if (moving && !(grabbing && holding && !this.lifting)) {
      const want = Math.atan2(mx, mz);
      let d = want - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * Math.min(1, dt * (onGround ? 4.5 : 1.5));
    } else if (armsUp && !moving) {                 // standing still with arms up: turn toward where you aim
      let d = this.aimYaw() - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      if (Math.abs(d) > .5) this.yaw += (d - Math.sign(d) * .5) * Math.min(1, dt * 3);
    }
    const M = this.mass(), speed = (grabbing ? 2.1 : 3.5) * (this.player.bot ? 1 : this.match.mods.speed) * (holding && this.lifting ? .75 : 1);
    const tug = holding && moving && !this.lifting ? 2 : 1;          // dig in and pull: a tug of war stretches whoever is in the middle
    const acc = (onGround ? 4.2 : 1.4) * s * (.35 + .65 * upright) * tug;
    const vx = pel.velocity.x, vz = pel.velocity.z;
    const dvx = mx * speed - vx, dvz = mz * speed - vz;
    if (moving || onGround) {
      const brake = moving ? 1 : .55;                // letting go of the stick: skid
      const fx = dvx * acc * M * brake, fz = dvz * acc * M * brake;
      pel.force.x += fx * .6; pel.force.z += fz * .6; ch.force.x += fx * .4; ch.force.z += fz * .4;
    }
    // lean into acceleration (body frame: forward / sideways), smoothed so it sways
    const fwdX = Math.sin(this.yaw), fwdZ = Math.cos(this.yaw);
    const sp = Math.hypot(vx, vz), spF = Math.min(1, sp / 3.5);
    const accF = (dvx * fwdX + dvz * fwdZ) * (moving || onGround ? 1 : 0), accS = (dvx * fwdZ - dvz * fwdX);
    const leanT = Math.max(-.3, Math.min(.42, .1 * spF + accF * .07)), rollT = Math.max(-.25, Math.min(.25, -accS * .05));
    this.lean += (leanT - this.lean) * Math.min(1, dt * 5); this.roll += (rollT - this.roll) * Math.min(1, dt * 5);
    // hover spring: legs "hold up" the body; the pelvis dips each footfall
    if (hit && dist < PELVIS_REST_Y + .45 * BS) {
      const dip = onGround && sp > .4 ? Math.abs(Math.cos(this.phase)) * .06 * BS * spF : 0;
      const tgt = PELVIS_REST_Y - .02 * BS - dip;
      const support = s * (.25 + .75 * upright);
      const f = Math.max(0, this.match.g * .9 + (tgt - dist) * 260 - pel.velocity.y * 18) * M * support;
      pel.force.y += f * .6; ch.force.y += f * .4;
      if (ray.body.type === CANNON.Body.KINEMATIC) {          // ride moving platforms
        pel.force.x += (ray.body.velocity.x - vx) * 4 * M * s; pel.force.z += (ray.body.velocity.z - vz) * 4 * M * s;
      }
    }
    // jump / lift
    const staticGrab = g => g && !g.body.beast && g.body.mass === 0;
    this.wasLifting = this.lifting || (this.liftHold > 0);
    this.liftHold = this.lifting ? .4 : (this.liftHold || 0) - dt;    // brief grace so "let go of both" still throws
    // hold BOTH arms on a beast or prop to lift it over your head (no jump needed); let go to throw
    const both = this.armHeld(0) && this.armHeld(1);
    this.lifting = grabbing && both && holding && !staticGrab(this.grabs[0]) && !staticGrab(this.grabs[1]);
    // climbing: holding a ledge (static world) + jump pulls you up and over
    const ledge = grabbing && [this.grabs[0], this.grabs[1]].find(staticGrab);
    this.climbing = !!(ledge && inp.jump);
    if (this.climbing) {
      const gp = ledge.body.pointToWorldFrame(ledge.c.pivotB);
      if (ledge.body.aabbNeedsUpdate) ledge.body.updateAABB();
      const top = ledge.body.aabb.upperBound.y;
      for (const g of this.grabs) if (g && g.body === ledge.body) {  // hands slide up to the top edge to mantle over
        const w = g.body.pointToWorldFrame(g.c.pivotB);
        if (w.y < top - .02) { w.y = Math.min(top, w.y + dt * 2.5); g.c.pivotB.copy(g.body.pointToLocalFrame(w)); }
      }
      gp.y = top;
      const ty = gp.y + .75 * BS, f = M * Math.max(0, this.match.g * 1.05 + (ty - ch.position.y) * 25 - ch.velocity.y * 6) * s;
      ch.force.y += f * .65; pel.force.y += f * .35;
      ch.force.x += (gp.x - ch.position.x) * M * 8 * s; ch.force.z += (gp.z - ch.position.z) * M * 8 * s;
      if (ch.position.y > gp.y + .42 * BS) {                    // made it: let go and step onto the ledge
        this.releaseAll();
        for (const b of B) { b.velocity.x += fwdX * 2.2; b.velocity.z += fwdZ * 2.2; b.velocity.y = Math.max(b.velocity.y, 2.4); }
        this.match.emit({e: 'climb', id: this.player.id});
      }
    }
    if (inp.jump && !grabbing && onGround && this.jumpCd <= 0 && upright > .5) {
      for (const b of B) b.velocity.y = Math.max(b.velocity.y, 0) + 4.3 * (this.player.bot ? 1 : Math.sqrt(this.match.mods.jump)) * Math.sqrt(this.match.mods.gravity);
      this.jumpCd = .5; this.groundT = 0;
      this.match.emit({e: 'jump', id: this.player.id});
    }

    // posture: pelvis sways and counter-twists against the chest as the legs swing
    const qYaw = new CANNON.Quaternion(); qYaw.setFromAxisAngle(YAXIS, this.yaw);
    const swing = onGround ? Math.sin(this.phase) * spF : 0;
    const qPel = qYaw.mult(new CANNON.Quaternion().setFromEuler(this.lean * .4, swing * .14, this.roll * .5 + Math.cos(this.phase) * .05 * spF, 'YXZ'));
    const qChest = qYaw.mult(new CANNON.Quaternion().setFromEuler(this.lean, -swing * .12, this.roll, 'YXZ'));
    const kU = 240 * s, dU = 24 * s;
    drive(pel, qPel, kU, dU); drive(ch, qChest, kU, dU);
    drive(this.head, qYaw, 100 * s, 9 * s);                   // a loose neck: the head bobbles

    // attacks: tap = jab, hold = wind up a haymaker, in the air = dropkick; punch while carrying = hurl
    const pressed = inp.punch && !this.lastPunch;
    if (pressed && holding && (this.lifting || this.wasLifting)) { this.releaseAll(2); this.punchCd = .4; }
    else if (pressed && !onGround && this.kickCd <= 0 && !grabbing) {
      this.kickT = .45; this.kickCd = 1.1; this.kickHit = false;
      const fwd = v3(fwdX, -.1, fwdZ);
      for (const i of [P.TH_L, P.SH_L, P.TH_R, P.SH_R]) B[i].velocity.vadd(fwd.scale(9), B[i].velocity);
      this.match.emit({e: 'kick', id: this.player.id});
    } else if (pressed && this.punchCd <= 0 && !grabbing) this.startPunch(1);
    if (inp.punch && !grabbing && this.kickT <= 0) this.punchHeld += dt;
    if (!inp.punch && this.lastPunch && this.punchHeld > .3 && !grabbing) {
      this.startPunch(1.3 + Math.min(1, (this.punchHeld - .3) / .5) * 1.1);
    }
    if (!inp.punch) this.punchHeld = 0;
    const charging = this.punchHeld > .3;
    this.lastPunch = !!inp.punch;

    // arms: a held arm follows the aim (camera / slide on the button) freely, left-right and up-down
    let rel = this.aimYaw() - this.yaw; rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    rel = Math.max(-1.6, Math.min(1.6, rel));
    const pitch = Math.max(-.9, Math.min(1.35, .1 + (inp.ap || 0) * 1.3));
    for (let h = 0; h < 2; h++) {
      const side = h ? -1 : 1, rest = v3(side, 0, 0);
      let dir, k = 42, d = 5;
      if (this.armHeld(h)) {
        const cp = Math.cos(pitch);
        dir = this.lifting ? v3(side * .15, .95, .3) : v3(Math.sin(rel) * cp + side * .14, Math.sin(pitch), Math.cos(rel) * cp);
        k = 380; d = 18;
      }
      else if (this.punchT > .08 && this.punchHand === h) { dir = v3(side * .05, .05, 1); k = 220 * Math.min(1.5, this.punchPow); d = 10; }
      else if (charging && this.punchHand !== h) { dir = v3(side * .7, .25, -.55); k = 160; d = 10; }   // wind-up: cocked back
      else dir = v3(side * .35, -.4 + Math.abs(swing) * .1, .8 - swing * side * .35);   // floppy arms swing with the walk
      dir.normalize();
      const qArm = qYaw.mult(quatFromTo(rest, dir, new CANNON.Quaternion()));
      const ua = B[h ? P.UA_R : P.UA_L], fa = B[h ? P.FA_R : P.FA_L];
      drive(ua, qArm, k * s, d * s);
      drive(fa, qArm, k * .8 * s, d * s);
      if (this.armHeld(h) && !this.grabs[h]) {         // raised arms hold their own weight, so they go exactly where you aim
        const g = this.match.g * s;
        ua.force.y += ua.mass * g; fa.force.y += fa.mass * g; ch.force.y -= (ua.mass + fa.mass) * g;
      }
      // grab assist: a raised hand latches onto whatever is right in front of it, not only on an exact touch
      if (this.armHeld(h) && !this.grabs[h] && this.grabCd[h] <= 0 && s > .3) this.reachGrab(h);
    }
    // lifting / carrying (forces are equal and opposite, so the grabber stays planted)
    if (grabbing) {
      const seen = new Set();
      for (const g of this.grabs) {
        if (!g || !this.lifting) continue;
        const vb = g.body.beast, key = vb || g.body;
        if (seen.has(key) || vb === this || g.body.mass === 0) continue; seen.add(key);
        const bodies = vb ? vb.bodies : [g.body], vm = vb ? vb.mass() : g.body.mass, gb = g.body;
        const tgt = v3(pel.position.x + fwdX * .35 * BS, pel.position.y + 1.55 * BS, pel.position.z + fwdZ * .35 * BS);
        tgt.vsub(gb.position, tmpV);
        const dazed = vb && (vb.ko > 0 || vb.stun > 40);
        const strength = (vb ? (dazed ? 1.3 : .75) : 1.2) * Math.max(.75, s);   // easy to pick up, easiest when they are dizzy
        if (vb && !vb.ko) vb.str = Math.min(vb.str, dazed ? .15 : .45);          // whoever is carried can only flail
        const fy = vm * (this.match.g * .9 + tmpV.y * 30 - gb.velocity.y * 6) * strength;
        const fx = vm * (tmpV.x * 20 - gb.velocity.x * 5) * strength, fz = vm * (tmpV.z * 20 - gb.velocity.z * 5) * strength;
        for (const b of bodies) { const k = b.mass / vm; b.force.x += fx * k; b.force.y += fy * k; b.force.z += fz * k; }
        pel.force.x -= fx; pel.force.y -= Math.max(0, fy); pel.force.z -= fz;
      }
    } else if (holding) this.releaseAll(1);
    if (grabbing) for (let h = 0; h < 2; h++) {           // let go with just one hand (a quick swing still flings it)
      const g = this.grabs[h];
      if (g && !this.armHeld(h)) {
        const other = this.grabs[h ^ 1];
        if (other && other.body === g.body) { this.world.removeConstraint(g.c); this.grabs[h] = null; this.grabCd[h] = .3; }
        else { const keep = this.grabs[h ^ 1]; this.grabs[h ^ 1] = null; this.releaseAll(1); this.grabs[h ^ 1] = keep; }
      }
    }
    for (let h = 0; h < 2; h++) {                         // grabs snap if stretched too far
      const g = this.grabs[h]; if (!g) continue;
      const hb = B[h ? P.FA_R : P.FA_L];
      const a = hb.pointToWorldFrame(h ? HAND_TIP_R : HAND_TIP_L), b = g.body.pointToWorldFrame(g.c.pivotB);
      if (a.distanceTo(b) > (this.match.mods.grip && !this.player.bot ? 3 : .6) || (g.body.beast && !g.body.beast.alive)) { this.world.removeConstraint(g.c); this.grabs[h] = null; this.grabCd[h] = .4; }
    }

    if (this.kickT > 0) {                                   // dropkick pose: both legs out front, lean back
      const kq = qYaw.mult(quatFromTo(v3(0, -1, 0), v3(0, -.15, 1).unit(), new CANNON.Quaternion()));
      for (const i of [P.TH_L, P.SH_L, P.TH_R, P.SH_R]) drive(B[i], kq, 220 * s, 10 * s);
      const back = new CANNON.Quaternion(); back.setFromAxisAngle(v3(1, 0, 0), -.7);
      drive(ch, qYaw.mult(back), 120 * s, 10 * s);
      return;
    }
    // legs: procedural walk cycle with weighty strides (a footstep sound on each plant)
    if (onGround && sp > .35) {
      this.phase += dt * (4.2 + sp * 1.8);
      const side = Math.sin(this.phase) > 0 ? 1 : 0;
      if (side !== this.stepSide) { this.stepSide = side; if (sp > 1.2) this.match.emit({e: 'step', id: this.player.id, pow: +(Math.min(1, sp / 4).toFixed(2))}); }
    }
    for (let h = 0; h < 2; h++) {
      const ph = this.phase + h * Math.PI;
      const sw = onGround ? Math.sin(ph) * Math.min(.8, sp * .24) : .5;
      const th = v3(0, -Math.cos(sw), Math.sin(sw));
      const knee = onGround ? Math.max(0, -Math.cos(ph)) * .75 * Math.min(1, sp / 2) : .9;
      const shv = v3(0, -Math.cos(sw - knee), Math.sin(sw - knee));
      const kl = 150 * s * (.3 + .7 * upright);
      drive(B[h ? P.TH_R : P.TH_L], qYaw.mult(quatFromTo(v3(0, -1, 0), th, new CANNON.Quaternion())), kl, 12 * s);
      drive(B[h ? P.SH_R : P.SH_L], qYaw.mult(quatFromTo(v3(0, -1, 0), shv, new CANNON.Quaternion())), kl * .85, 10 * s);
    }
  }
  // look for something within reach of a raised hand: a short ray out of the fist, then nearby beasts and props
  reachGrab(h) {
    const fa = this.bodies[h ? P.FA_R : P.FA_L], tip = h ? HAND_TIP_R : HAND_TIP_L;
    const wp = fa.pointToWorldFrame(tip), base = fa.position;
    const dx = wp.x - base.x, dy = wp.y - base.y, dz = wp.z - base.z, l = Math.hypot(dx, dy, dz) || 1;
    const end = v3(wp.x + dx / l * .2, wp.y + dy / l * .2, wp.z + dz / l * .2);
    const r = new CANNON.RaycastResult();
    this.world.raycastClosest(base, end, {collisionFilterMask: ~this.bit, skipBackfaces: true}, r);
    if (r.hasHit && r.body.beast !== this) return this.tryGrab(h, fa, r.body, r.hitPointWorld.clone());
    let best = null, bd = .3;
    const consider = b => {
      const rad = b.shapes[0].boundingSphereRadius * .8, dd = b.position.distanceTo(wp) - rad;
      if (dd < bd) { bd = dd; best = b; }
    };
    for (const p of this.match.players) if (p.beast && p.beast !== this && p.beast.alive) for (const b of p.beast.bodies) consider(b);
    for (const b of this.match.props) consider(b);
    if (!best) return false;
    // pin to the surface point nearest the fist
    const toTip = wp.vsub(best.position); const rad = best.shapes[0].boundingSphereRadius * .8;
    const n = toTip.length() || 1, surf = best.position.vadd(toTip.scale(Math.min(1, rad / n)));
    return this.tryGrab(h, fa, best, surf);
  }
}

/* ----------------------------------------------------------------------------
   Bot brain
   -------------------------------------------------------------------------- */
function botThink(m, bot, dt) {
  const me = bot.beast, inp = bot.input;
  inp.mx = 0; inp.mz = 0; inp.jump = false; inp.punch = false;
  if (m.training && !m.mods.fight) { inp.grab = false; return; }    // practice dummy
  if (!me || !me.alive || me.ko > 0) { inp.grab = false; return; }
  const ai = bot.ai || (bot.ai = {t: 0, target: null, grabT: 0, wobble: R(0, 6)});
  ai.t -= dt;
  const alive = m.players.filter(p => p !== bot && p.beast && p.beast.alive);
  if (!ai.target || !ai.target.beast || !ai.target.beast.alive || !m.players.includes(ai.target) || ai.t <= 0) {
    ai.target = alive.sort((a, b) => a.beast.pelvis.position.distanceTo(me.pelvis.position) - b.beast.pelvis.position.distanceTo(me.pelvis.position) + R(-2, 2))[0];
    ai.t = R(2, 4);
  }
  const t = ai.target; if (!t || !t.beast || !t.beast.alive) { inp.grab = false; ai.target = null; return; }
  const p = me.pelvis.position, tp = t.beast.pelvis.position;
  const dx = tp.x - p.x, dz = tp.z - p.z, d = Math.hypot(dx, dz);
  const edgeAhead = (x, z) => {
    const r = new CANNON.RaycastResult();
    m.world.raycastClosest(v3(x, p.y + .5, z), v3(x, p.y - 4, z), {collisionFilterMask: 1}, r);
    return !r.hasHit;
  };
  if (ai.grabT > 0) {                                        // carry the victim to the edge and toss
    ai.grabT -= dt; inp.grab = true;
    const holding = me.grabs[0] || me.grabs[1];
    if (holding) {
      const cx = p.x - m.center[0], cz = p.z - m.center[1], cl = Math.hypot(cx, cz) || 1;
      inp.mx = cx / cl; inp.mz = cz / cl; inp.jump = true;
      if (edgeAhead(p.x + inp.mx * 1.3, p.z + inp.mz * 1.3) || ai.grabT <= 0) { inp.grab = false; ai.grabT = 0; }
    } else { inp.mx = dx / (d || 1); inp.mz = dz / (d || 1); if (ai.grabT <= 0) inp.grab = false; }
    return;
  }
  inp.grab = false;
  if (d > 1.0) { inp.mx = dx / d; inp.mz = dz / d; }
  else {
    inp.mx = dx / (d || 1) * .3; inp.mz = dz / (d || 1) * .3;
    inp.punch = Math.random() < .25;
    if (t.beast.ko > 0 || Math.random() < .0015) ai.grabT = 6;
  }
  if ((inp.mx || inp.mz) && edgeAhead(p.x + inp.mx * .9, p.z + inp.mz * .9)) {
    const far = !edgeAhead(p.x + inp.mx * 2.6, p.z + inp.mz * 2.6);
    if (far && d > 1.8) inp.jump = me.grounded; else { inp.mx = -inp.mx * .3; inp.mz = -inp.mz * .3; }
  }
  if (tp.y - p.y > 1 && d < 3 && Math.random() < .05) inp.jump = true;
  ai.wobble += dt;
  if (Math.sin(ai.wobble * 1.7) > .97) { inp.mx = 0; inp.mz = 0; }   // occasional dopey pause
}

/* ----------------------------------------------------------------------------
   Match: one arena, a set of players, rounds of last-beast-standing
   -------------------------------------------------------------------------- */
export class Match {
  constructor({arena = 0, minPlayers = 4, maxPlayers = 8, onEvent = null, training = false, mods = null} = {}) {
    this.training = training; this.mods = {...DEFAULT_MODS, ...(mods || {})};
    if (training) arena = TRAINING_ARENA; else if (ARENAS[arena] && ARENAS[arena].training) arena = 0;
    this.arenaIndex = arena; this.minPlayers = minPlayers; this.maxPlayers = maxPlayers;
    this.onEvent = onEvent; this.players = []; this.time = 0; this.tick = 0;
    this.state = 'waiting'; this.timer = 1.5; this.round = 0; this.winner = null;
    this.buildWorld();
  }
  emit(ev) { if (this.onEvent) this.onEvent(ev); }
  get g() { return G * this.mods.gravity; }
  setMods(m) {
    this.mods = {...this.mods, ...m};
    this.world.gravity.set(0, -this.g, 0);
    if (this.training) this.fillBots();
  }
  buildWorld() {
    const w = this.world = new CANNON.World({gravity: v3(0, -this.g, 0)});
    w.broadphase = new CANNON.SAPBroadphase(w);
    w.solver.iterations = 12; w.allowSleep = false;
    this.matBeast = new CANNON.Material('beast'); this.matGround = new CANNON.Material('ground');
    w.addContactMaterial(new CANNON.ContactMaterial(this.matBeast, this.matGround, {friction: .5, restitution: 0}));
    w.addContactMaterial(new CANNON.ContactMaterial(this.matBeast, this.matBeast, {friction: .4, restitution: .1}));
    const ar = this.arena = ARENAS[this.arenaIndex % ARENAS.length];
    this.statics = [];
    let sx = 0, sz = 0;
    for (const bx of ar.boxes) {
      const b = new CANNON.Body({mass: 0, material: this.matGround, type: bx.kin ? CANNON.Body.KINEMATIC : CANNON.Body.STATIC,
        collisionFilterGroup: 1, collisionFilterMask: -1});
      b.addShape(new CANNON.Box(v3(...bx.h))); b.position.set(...bx.c); b.def = bx; b.home = v3(...bx.c);
      w.addBody(b); this.statics.push(b); sx += bx.c[0]; sz += bx.c[2];
    }
    this.center = [sx / ar.boxes.length, sz / ar.boxes.length];
    // loose props: crates, barrels, toys — push them, grab them, throw them
    this.props = [];
    for (const pd of ar.props || []) {
      const b = new CANNON.Body({mass: pd.m, material: this.matGround, linearDamping: .05, angularDamping: .1,
        collisionFilterGroup: 1 << 30, collisionFilterMask: -1});
      if (pd.box) b.addShape(new CANNON.Box(v3(...pd.box)));
      else if (pd.cyl) b.addShape(new CANNON.Cylinder(pd.cyl[0], pd.cyl[0] * (pd.kind === 'cone' ? .35 : 1), pd.cyl[1] * 2, 12));
      else b.addShape(new CANNON.Sphere(pd.sph));
      b.position.set(...pd.c); b.def = pd; b.home = v3(...pd.c); b.isProp = true;
      w.addBody(b); this.props.push(b);
    }
  }
  addPlayer({id, name, color, hat, skin = 's_plush', bot = false, owner = false}) {
    const p = {id, name, color, hat, skin, bot, owner: !!owner, god: false, strong: false, input: {mx: 0, mz: 0, jump: false, punch: false, grab: false}, beast: null, wins: 0, score: 0};
    this.players.push(p); return p;
  }
  removePlayer(id) {
    const i = this.players.findIndex(p => p.id === id); if (i < 0) return;
    const p = this.players[i]; if (p.beast) p.beast.destroy(); this.players.splice(i, 1);
  }
  setInput(id, inp) {
    const p = this.players.find(q => q.id === id); if (!p) return;
    const c = v => Math.max(-1, Math.min(1, +v || 0));
    const gl = !!(inp.gl || (inp.grab && inp.gl === undefined)), gr = !!(inp.gr || (inp.grab && inp.gr === undefined));
    const aw = Number.isFinite(+inp.aw) && inp.aw !== null && inp.aw !== undefined ? +inp.aw : undefined;
    p.input = {mx: c(inp.mx), mz: c(inp.mz), jump: !!inp.jump, punch: !!inp.punch, grab: gl || gr, gl, gr, ap: c(inp.ap), aw, split: true};
  }
  fillBots() {
    const humans = this.players.filter(p => !p.bot).length;
    let bots = this.players.filter(p => p.bot);
    const want = this.training ? Math.max(0, Math.min(7, this.mods.dummies | 0)) : Math.max(0, Math.min(this.maxPlayers, this.minPlayers) - humans);
    while (bots.length > want) { this.removePlayer(bots.pop().id); }
    let n = 0;
    while (bots.length < want) {
      const k = (this.round + n++) % BOT_LOOKS.length;
      const id = 'bot' + Math.random().toString(36).slice(2, 7);
      const pl = this.addPlayer({id, name: this.training ? `Dummy ${bots.length + 1}` : BOT_NAMES[(k + this.round) % BOT_NAMES.length], ...BOT_LOOKS[k], bot: true});
      if (this.training && this.state === 'playing') this.spawn(pl);
      bots.push(pl);
    }
  }
  startRound() {
    for (const p of this.players) if (p.beast) { p.beast.destroy(); p.beast = null; }
    this.world.constraints.slice().forEach(c => this.world.removeConstraint(c));
    for (const b of this.world.bodies.slice()) if (b.beast) this.world.removeBody(b);
    this.round++;
    if (!this.training && this.round > 1) {           // next arena in the rotation (the gym is training-only)
      const k = PLAY_ARENAS.indexOf(this.arenaIndex); this.arenaIndex = PLAY_ARENAS[(k + 1) % PLAY_ARENAS.length];
    }
    for (const b of this.statics) this.world.removeBody(b);
    this.buildWorld();
    this.fillBots();
    const sp = this.arena.spawns.slice().sort(() => Math.random() - .5);
    this.players.forEach((p, i) => {
      const s = sp[i % sp.length];
      const yaw = Math.atan2(this.center[0] - s[0], this.center[1] - s[2]);
      p.beast = new Beast(this, p, s[0] + (i >= sp.length ? .3 : 0), s[1] + .05 + (i >= sp.length ? 2 : 0), s[2], yaw);
    });
    this.state = 'countdown'; this.timer = 3; this.time = 0; this.winner = null;
    if (this.training) { this.state = 'playing'; this.timer = 0; }
    this.emit({e: 'round', round: this.round, arena: this.arenaIndex});
  }
  // training: put a beast back on the mat
  spawn(p) {
    if (p.beast && p.beast.alive) return;
    const sp = this.arena.spawns, s = p.bot ? sp[1 + (this.players.indexOf(p) % (sp.length - 1))] : sp[0];
    p.beast = new Beast(this, p, s[0] + Math.random() * .2, s[1] + .6, s[2], Math.atan2(sp[0][0] - s[0], sp[0][2] - s[2]) + (p.bot ? 0 : Math.PI / 2));
    p.respawnT = 0;
  }
  // the owner's admin panel (online, the host only runs these after the database has checked the signature)
  admin(byId, cmd, arg) {
    const me = this.players.find(p => p.id === byId); if (!me) return false;
    const others = this.players.filter(p => p !== me && p.beast && p.beast.alive), mb = me.beast;
    switch (cmd) {
      case 'badge': me.owner = true; return true;
      case 'god': me.god = !!arg; if (mb) { mb.stun = 0; mb.ko = 0; } break;
      case 'strong': me.strong = !!arg; break;
      case 'slowmo': this.slowmo = !!arg; break;
      case 'heal': if (mb && mb.alive) { mb.stun = 0; mb.ko = 0; mb.str = 1; } else if (this.training) this.spawn(me); break;
      case 'launch': for (const p of others) {
        const a = Math.random() * Math.PI * 2;
        for (const b of p.beast.bodies) { b.velocity.x += Math.cos(a) * 6; b.velocity.y += 13; b.velocity.z += Math.sin(a) * 6; }
        p.beast.lastHitBy = me; p.beast.thrownT = 1.5; p.beast.str = .05;
      } break;
      case 'ko': for (const p of others) { p.beast.stun = 100; p.beast.knockOut(5); } break;
      case 'bring': if (mb && mb.alive) others.forEach((p, i) => {
        const a = i / Math.max(1, others.length) * Math.PI * 2, c = mb.pelvis.position, q = p.beast.pelvis.position;
        const dx = c.x + Math.cos(a) * 1.4 - q.x, dy = c.y + .4 - q.y, dz = c.z + Math.sin(a) * 1.4 - q.z;
        for (const b of p.beast.bodies) { b.position.x += dx; b.position.y += dy; b.position.z += dz; b.velocity.set(0, 0, 0); }
      }); break;
      case 'kick': { const p = this.players.find(q => q.id === arg && q !== me); if (!p) return false; this.removePlayer(p.id); this.emit({e: 'kicked', id: p.id}); break; }
      case 'arena': if (this.training || this.state !== 'playing') return false; this.state = 'roundover'; this.timer = 0; this.winner = null; break;
      default: return false;
    }
    this.emit({e: 'admin', id: byId, cmd, arg});
    return true;
  }
  resetDummies() { for (const p of this.players) if (p.bot) { if (p.beast) p.beast.destroy(); p.beast = null; this.spawn(p); } }
  step() {
    const dt = DT * (this.slowmo ? .35 : 1); this.tick++;
    if (this.state === 'waiting') {
      this.timer -= dt;
      if (this.timer <= 0 && this.players.some(p => !p.bot)) this.startRound();
      return;
    }
    const active = this.state === 'playing';
    for (const p of this.players) {
      if (!p.beast || !p.beast.alive) continue;
      if (p.bot) botThink(this, p, dt);
      if (!active) { p.input = {...p.input, mx: 0, mz: 0, jump: false, punch: false, grab: false, gl: false, gr: false}; }
    }
    const SUB = 2, h = dt / SUB;                       // 120 Hz physics for stable, punchy ragdolls
    for (let sub = 0; sub < SUB; sub++) {
      for (const b of this.statics) {                 // moving platforms
        const k = b.def.kin; if (!k) continue;
        const t = this.time + h, ph = (t / k.per + k.ph) * Math.PI * 2;
        const ax = ['x', 'y', 'z'][k.axis], target = b.home[ax] + Math.sin(ph) * k.amp;
        b.velocity.set(0, 0, 0); b.velocity[ax] = (target - b.position[ax]) / h;
      }
      for (const p of this.players) if (p.beast && p.beast.alive) for (const g of p.beast.grabs) if (g && g.body.beast) g.body.beast.heldT = .15;
      for (const p of this.players) if (p.beast && p.beast.alive) p.beast.think(h);
      for (const c of this.world.contacts) {          // conveyor belts push whatever touches them
        const st = c.bi.def && c.bi.def.belt ? c.bi : c.bj.def && c.bj.def.belt ? c.bj : null;
        if (!st) continue;
        const o = st === c.bi ? c.bj : c.bi, bv = st.def.belt;
        o.force.x += (bv[0] - o.velocity.x) * o.mass * 6; o.force.z += (bv[2] - o.velocity.z) * o.mass * 6;
      }
      this.world.step(h);
      this.time += h;
    }
    for (const b of this.props) if (b.position.y < this.arena.killY - 2) {   // fallen props respawn
      b.position.copy(b.home); b.position.y += 2; b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0); b.quaternion.set(0, 0, 0, 1);
    }
    // eliminations
    for (const p of this.players) {
      const b = p.beast; if (!b || !b.alive) continue;
      if (b.pelvis.position.y < this.arena.killY) {
        b.alive = false;
        const pos = b.pelvis.position;
        this.emit({e: 'out', id: p.id, by: b.lastHitBy ? b.lastHitBy.id : null, p: [pos.x, this.arena.liquid ? this.arena.liquid.y : pos.y, pos.z]});
        for (const q of this.players) if (q.beast && q.beast !== b) for (let h = 0; h < 2; h++) {
          const g = q.beast.grabs[h]; if (g && g.body.beast === b) { this.world.removeConstraint(g.c); q.beast.grabs[h] = null; }
        }
        b.destroy();
        if (this.training) p.respawnT = 1.5;
      }
    }
    if (this.training) {                                   // endless: respawn whoever fell
      for (const p of this.players) if ((!p.beast || !p.beast.alive) && p.respawnT > 0 && (p.respawnT -= dt) <= 0) this.spawn(p);
      return;
    }
    if (this.state === 'countdown') {
      this.timer -= dt; if (this.timer <= 0) { this.state = 'playing'; this.timer = 150; this.emit({e: 'go'}); }
    } else if (this.state === 'playing') {
      this.timer -= dt;
      const alive = this.players.filter(p => p.beast && p.beast.alive);
      if (alive.length <= 1 || this.timer <= 0) {
        this.state = 'roundover'; this.timer = 4.5;
        this.winner = alive.length === 1 ? alive[0] : null;
        if (this.winner) this.winner.wins++;
        this.emit({e: 'roundEnd', winner: this.winner ? this.winner.id : null,
          players: this.players.map(p => ({id: p.id, bot: p.bot, won: p === this.winner}))});
      }
    } else if (this.state === 'roundover') {
      this.timer -= dt; if (this.timer <= 0) this.startRound();
    }
  }
  snapshot() {
    const r = v => Math.round(v * 1000) / 1000;
    return {
      t: Math.round(this.time * 1000), st: this.state, tm: Math.ceil(this.timer), ar: this.arenaIndex, rd: this.round,
      w: this.winner ? this.winner.id : null,
      k: this.statics.filter(b => b.def.kin).map(b => [r(b.position.x), r(b.position.y), r(b.position.z)]),
      pr: this.props.map(b => [r(b.position.x), r(b.position.y), r(b.position.z), r(b.quaternion.x), r(b.quaternion.y), r(b.quaternion.z), r(b.quaternion.w)]),
      pl: this.players.map(p => {
        const b = p.beast, out = {id: p.id, n: p.name, c: p.color, h: p.hat, s: p.skin, bot: p.bot ? 1 : 0, wn: p.wins};
        if (p.owner) out.o = 1;
        if (b && b.alive) {
          out.ko = b.ko > 0 ? 1 : 0; out.g = (b.grabs[0] || b.grabs[1]) ? 1 : 0;
          out.st = Math.round(Math.min(100, b.stun)); out.ch = b.punchHeld > .3 ? 1 : 0;
          out.b = b.bodies.flatMap(x => [r(x.position.x), r(x.position.y), r(x.position.z),
            r(x.quaternion.x), r(x.quaternion.y), r(x.quaternion.z), r(x.quaternion.w)]);
        }
        return out;
      }),
    };
  }
}
