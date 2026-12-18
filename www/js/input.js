// Keyboard, gamepad and touch (virtual joystick + buttons) -> {mx, mz, jump, punch, grab}
const keys = {};
addEventListener('keydown', e => { keys[e.code] = true; if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); });
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
const mouse = {l: false, r: false};
addEventListener('mousedown', e => { if (e.target.tagName === 'CANVAS') { if (e.button === 0) mouse.l = true; if (e.button === 2) mouse.r = true; } });
addEventListener('mouseup', e => { if (e.button === 0) mouse.l = false; if (e.button === 2) mouse.r = false; });
addEventListener('contextmenu', e => e.preventDefault());

export const touchState = {mx: 0, mz: 0, jump: false, punch: false, grab: false};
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
  for (const [id, key] of [['bPunch', 'punch'], ['bJump', 'jump'], ['bGrab', 'grab']]) {
    const el = document.getElementById(id);
    const on = v => e => { touchState[key] = v; el.classList.toggle('on', v); if (v) { el.setPointerCapture(e.pointerId); if (navigator.vibrate) navigator.vibrate(8); } e.preventDefault(); };
    el.addEventListener('pointerdown', on(true)); el.addEventListener('pointerup', on(false)); el.addEventListener('pointercancel', on(false));
  }
}

export function readInput() {
  let mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  let mz = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
  let jump = !!keys.Space, punch = !!(keys.KeyJ || keys.KeyF || mouse.l), grab = !!(keys.KeyK || keys.KeyG || keys.ShiftLeft || mouse.r);
  if (Math.abs(touchState.mx) + Math.abs(touchState.mz) > .15) { mx = touchState.mx; mz = touchState.mz; }
  jump ||= touchState.jump; punch ||= touchState.punch; grab ||= touchState.grab;
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const g of pads) {
    if (!g) continue;
    const ax = g.axes[0] || 0, ay = g.axes[1] || 0;
    if (Math.hypot(ax, ay) > .2) { mx = ax; mz = ay; }
    const b = n => g.buttons[n] && g.buttons[n].pressed;
    jump ||= b(0); punch ||= b(2) || b(5); grab ||= b(1) || b(7) || b(6);
  }
  return {mx, mz, jump, punch, grab};
}
