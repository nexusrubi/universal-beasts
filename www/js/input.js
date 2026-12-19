// Keyboard, gamepad and touch (virtual joystick + buttons) -> {mx, mz, jump, punch, grab}
export const keys = {};
addEventListener('keydown', e => { keys[e.code] = true; if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); });
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
const mouse = {l: false, r: false};
addEventListener('mousedown', e => { if (e.target.tagName === 'CANVAS' || e.target.id === 'look') { if (e.button === 0) mouse.l = true; if (e.button === 2) mouse.r = true; } });
addEventListener('mouseup', e => { if (e.button === 0) mouse.l = false; if (e.button === 2) mouse.r = false; });
addEventListener('contextmenu', e => e.preventDefault());

export const touchState = {mx: 0, mz: 0, jump: false, punch: false, gl: false, gr: false, both: false, aimX: 0, aimY: 0};
// camera look: accumulated pixel deltas from touch drags / mouse, consumed once per frame
const look = {dx: 0, dy: 0, taps: 0};
export function consumeLook() { const r = {dx: look.dx, dy: look.dy, taps: look.taps}; look.dx = look.dy = 0; look.taps = 0; return r; }
export function lookKeys() { return (keys.KeyE ? 1 : 0) - (keys.KeyQ ? 1 : 0); }
// mouse: click the game to lock the pointer, then move the mouse to look around (Esc unlocks)
export function setupMouseLook(canvas, active) {
  canvas.addEventListener('click', () => { if (active() && !isTouch() && document.pointerLockElement !== canvas) try { canvas.requestPointerLock(); } catch {} });
  addEventListener('mousemove', e => { if (document.pointerLockElement === canvas) { look.dx += e.movementX; look.dy += e.movementY; } });
  canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && !document.pointerLockElement) look.taps++; });
}
export function setupTouchLook(el) {
  const ptrs = new Map();
  el.addEventListener('pointerdown', e => { ptrs.set(e.pointerId, {x: e.clientX, y: e.clientY, t: performance.now(), moved: 0}); el.setPointerCapture(e.pointerId); e.preventDefault(); });
  el.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; look.dx += dx; look.dy += dy; p.moved += Math.abs(dx) + Math.abs(dy);
    p.x = e.clientX; p.y = e.clientY;
  });
  const end = e => { const p = ptrs.get(e.pointerId); if (!p) return; if (p.moved < 10 && performance.now() - p.t < 300) look.taps++; ptrs.delete(e.pointerId); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}
export function isTouch() { return matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0; }

export function setupTouch() {
  const joy = document.getElementById('joy'), knob = document.getElementById('knob');
  let jid = null;
  const moveJoy = e => {
    const r = joy.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, max = r.width / 2;
    let dx = e.clientX - cx, dy = e.clientY - cy; const l = Math.hypot(dx, dy);
    if (l > max) { dx *= max / l; dy *= max / l; }
    knob.style.transform = `translate(${dx}px,${dy}px)`;
    touchState.mx = dx / max; touchState.mz = dy / max;
  };
  joy.addEventListener('pointerdown', e => { jid = e.pointerId; joy.setPointerCapture(jid); moveJoy(e); e.preventDefault(); });
  joy.addEventListener('pointermove', e => { if (e.pointerId === jid) moveJoy(e); });
  const endJoy = e => { if (e.pointerId !== jid) return; jid = null; knob.style.transform = ''; touchState.mx = touchState.mz = 0; };
  joy.addEventListener('pointerup', endJoy); joy.addEventListener('pointercancel', endJoy);
  // arm buttons: keep holding and slide your finger to swing the arm (left / right / up / down)
  const SLIDE = 70, clamp = v => Math.max(-1, Math.min(1, v));
  const arms = new Map();                            // pointerId -> start point
  for (const [id, key] of [['bPunch', 'punch'], ['bJump', 'jump'], ['bL', 'gl'], ['bR', 'gr'], ['bLR', 'both']]) {
    const el = document.getElementById(id), arm = key === 'gl' || key === 'gr' || key === 'both';
    const on = v => e => {
      touchState[key] = v; el.classList.toggle('on', v);
      if (v) { el.setPointerCapture(e.pointerId); if (navigator.vibrate) navigator.vibrate(8); if (arm) arms.set(e.pointerId, {x: e.clientX, y: e.clientY}); }
      else if (arm) { arms.delete(e.pointerId); el.style.transform = ''; if (!arms.size) touchState.aimX = touchState.aimY = 0; }
      e.preventDefault();
    };
    el.addEventListener('pointerdown', on(true)); el.addEventListener('pointerup', on(false)); el.addEventListener('pointercancel', on(false));
    if (arm) el.addEventListener('pointermove', e => {
      const st = arms.get(e.pointerId); if (!st) return;
      touchState.aimX = clamp((e.clientX - st.x) / SLIDE); touchState.aimY = clamp(-(e.clientY - st.y) / SLIDE);
      el.style.transform = `translate(${touchState.aimX * 14}px,${-touchState.aimY * 14}px)`;
    });
  }
}

// Arms: hold L / R (left / right mouse button, triggers, or the L and R touch buttons) to raise
// that arm. It aims where the camera looks and grabs whatever it touches. Both arms + jump = lift / climb.
export function readInput() {
  let mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  let mz = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
  const both = !!(keys.KeyK || keys.KeyG || keys.ShiftLeft);
  let jump = !!keys.Space, punch = !!(keys.KeyJ || keys.KeyF);
  let gl = both || mouse.l || !!keys.KeyZ, gr = both || mouse.r || !!keys.KeyX;
  if (Math.abs(touchState.mx) + Math.abs(touchState.mz) > .15) { mx = touchState.mx; mz = touchState.mz; }
  jump ||= touchState.jump; punch ||= touchState.punch; gl ||= touchState.gl || touchState.both; gr ||= touchState.gr || touchState.both;
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const g of pads) {
    if (!g) continue;
    const ax = g.axes[0] || 0, ay = g.axes[1] || 0;
    if (Math.hypot(ax, ay) > .2) { mx = ax; mz = ay; }
    const rx = g.axes[2] || 0, ry = g.axes[3] || 0;
    if (Math.abs(rx) > .15) look.dx += rx * 14; if (Math.abs(ry) > .15) look.dy += ry * 10;
    const b = n => g.buttons[n] && (g.buttons[n].pressed || g.buttons[n].value > .3);
    jump ||= b(0); punch ||= b(2) || b(1); gl ||= b(4) || b(6); gr ||= b(5) || b(7);
  }
  return {mx, mz, jump, punch, gl, gr, grab: gl || gr, aimX: touchState.aimX, aimY: touchState.aimY};
}
