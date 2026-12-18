"""Procedural mesh generator for the Universal Beasts character "Mochi".

Builds one smooth gummy body from a signed-distance field (torso, head, ears,
arms with mitten hands and legs smooth-blended together), turns it into a mesh
with marching cubes, and adds separate parts (belly, eyes, pupils, cheeks,
mouth, feet) as generated ellipsoids. Writes Nexus scene_batch operations.
Usage: python3 tools/gen_beast_mesh.py [step_m] > out.json
"""
import json, sys
import numpy as np
from skimage import measure

STEP = float(sys.argv[1]) if len(sys.argv) > 1 else 0.06

def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)

def capsule(P, a, b, r):
    a, b = np.array(a), np.array(b)
    pa, ba = P - a, b - a
    h = np.clip((pa @ ba) / (ba @ ba), 0, 1)[..., None]
    return np.linalg.norm(pa - ba * h, axis=-1) - r

def sphere(P, c, r):
    return np.linalg.norm(P - np.array(c), axis=-1) - r

def body_sdf(P):
    Q = P * np.array([1, 1, 1 / 0.85])                       # squash torso front-to-back
    d = capsule(Q, (0, 0.78, 0), (0, 1.18, 0), 0.40)          # torso
    d = smin(d, sphere(P, (0, 1.62, 0), 0.36), 0.12)          # head fused onto body
    for s in (-1, 1):
        d = smin(d, capsule(P, (s*.10, 1.88, -.02), (s*.21, 2.30, -.04), .09), .05)  # ears
        d = smin(d, capsule(P, (s*.33, 1.25, 0), (s*.58, .84, .05), .11), .08)        # arms
        d = smin(d, sphere(P, (s*.63, .78, .06), .15), .06)                          # mitten hands
        d = smin(d, capsule(P, (s*.19, .66, 0), (s*.20, .2, 0), .15), .10)           # legs
    return d

def marching_body():
    lo, hi = np.array([0., .0, -.5]), np.array([.9, 2.45, .5])   # right half; Nexus mirrors it
    axes = [np.arange(lo[i], hi[i] + STEP, STEP) for i in range(3)]
    X, Y, Z = np.meshgrid(*axes, indexing='ij')
    vol = body_sdf(np.stack([X, Y, Z], -1))
    v, f, _, _ = measure.marching_cubes(vol, 0.0, spacing=(STEP,) * 3)
    v += lo
    return v, f[:, ::-1]      # flip winding so normals face outward

def ellipsoid(c, r, seg=10, rings=6):
    verts, faces = [], []
    for i in range(rings + 1):
        th = np.pi * i / rings
        for j in range(seg):
            ph = 2 * np.pi * j / seg
            verts.append([c[0] + r[0]*np.sin(th)*np.cos(ph), c[1] + r[1]*np.cos(th), c[2] + r[2]*np.sin(th)*np.sin(ph)])
    for i in range(rings):
        for j in range(seg):
            a, b = i*seg + j, i*seg + (j+1) % seg
            c2, d = a + seg, b + seg
            faces.append([a, b, d, c2])
    return np.array(verts), faces

def r3(v): return [[round(float(x), 2) for x in p] for p in v]

ops = [{"action": "clear_scene"},
       {"action": "world", "background": "#bfe3ff", "ambient": 1.3}]
def add(name, v, f, color, rough=.35, smooth=False, mirror=False):
    ops.append({"action": "mesh", "name": name, "vertices": r3(v), "faces": [list(map(int, x)) for x in f]})
    ops.append({"action": "material", "name": name, "color": color, "material_type": "SmoothPlastic", "roughness": rough})
    if mirror: ops.append({"action": "modifier", "name": name, "operation": "add", "type": "mirror", "axis": "x", "params": {"axis": "x"}})
    if smooth: ops.append({"action": "modifier", "name": name, "operation": "add", "type": "smooth"})

v, f = marching_body()
add("Mochi_Body", v, f, "#ff8fb1", smooth=True, mirror=True)
parts = [("Mochi_Belly", (0, .93, .27), (.27, .33, .11), "#ffd6e3"),
         ("Mochi_Eyes", (.13, 1.71, .30), (.085, .10, .05), "#ffffff"),
         ("Mochi_Pupils", (.13, 1.70, .345), (.045, .055, .02), "#1d1d28"),
         ("Mochi_Cheeks", (.22, 1.58, .27), (.07, .04, .035), "#ff5c8a"),
         ("Mochi_Mouth", (0, 1.55, .335), (.05, .022, .02), "#5a1f33"),
         ("Mochi_Feet", (.20, .10, .07), (.17, .10, .23), "#c9567a")]
for n, c, r, col in parts:
    pv, pf = ellipsoid(c, r)
    add(n, pv, pf, col, rough=.15 if 'Eye' in n or 'Pupil' in n else .35,
        mirror=n not in ("Mochi_Belly", "Mochi_Mouth"))
sv, sf = ellipsoid((0, -.04, 0), (1.3, .04, 1.3), seg=20, rings=3)
add("Stage", sv, sf, "#3b4a5e", rough=.7)
ops.append({"action": "view", "direction": "front", "frame_all": True})
sys.stderr.write(f"body verts={len(v)} faces={len(f)}\n")
json.dump(ops, sys.stdout, separators=(',', ':'))
