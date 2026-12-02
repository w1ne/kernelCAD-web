# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
"""Render exact exported GLBs with recorded local tool results. No synthetic results."""
from pathlib import Path
import json
import subprocess
import numpy as np
import vtk
from vtk.util.numpy_support import vtk_to_numpy
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from mpl_toolkits.mplot3d.art3d import Poly3DCollection

ROOT = Path(__file__).resolve().parent
DATA = json.loads((ROOT / 'verification.json').read_text())
BG = '#101827'
FG = '#e8eef6'


def model(ax, filename):
    window = vtk.vtkRenderWindow()
    reader = vtk.vtkGLTFImporter()
    reader.SetFileName(str(ROOT / filename))
    reader.SetRenderWindow(window)
    reader.Update()  # Read geometry only; no GPU render.
    actors = reader.GetRenderer().GetActors()
    actors.InitTraversal()
    batches = []
    for _ in range(actors.GetNumberOfItems()):
        actor = actors.GetNextActor()
        poly = actor.GetMapper().GetInput()
        p = vtk_to_numpy(poly.GetPoints().GetData())
        m = np.array([[actor.GetMatrix().GetElement(i, j) for j in range(4)] for i in range(4)])
        # glTF uses Y-up metres; display CAD in Z-up millimetres.
        p = (np.column_stack([p, np.ones(len(p))]) @ m.T)[:, [0, 2, 1]] * [1000, -1000, 1000]
        cells = vtk_to_numpy(poly.GetPolys().GetData()).reshape(-1, 4)
        assert np.all(cells[:, 0] == 3)
        batches.append(p[cells[:, 1:]])
    faces = np.concatenate(batches)
    points = faces.reshape(-1, 3)
    collection = Poly3DCollection(faces, facecolors='#c9be9f', edgecolors='#5c5b53', linewidths=0.3)
    ax.add_collection3d(collection)
    center = (points.min(0) + points.max(0)) / 2
    radius = max(np.ptp(points, axis=0)) * 0.6
    ax.set_xlim(center[0]-radius, center[0]+radius)
    ax.set_ylim(center[1]-radius, center[1]+radius)
    ax.set_zlim(center[2]-radius*0.55, center[2]+radius*0.55)
    ax.set_box_aspect((1, 1, 0.7))
    ax.view_init(elev=27, azim=-45)
    ax.set_axis_off()
    ax.set_facecolor(BG)


def frame(index, title, filename, subtitle, lines, status, color):
    fig = plt.figure(figsize=(12.8, 7.2), dpi=100, facecolor=BG)
    ax = fig.add_axes([0.02, 0.2, 0.44, 0.61], projection='3d')
    model(ax, filename)
    fig.text(0.055, 0.91, title, size=27, color=FG, weight='bold')
    fig.text(0.055, 0.847, subtitle, size=15, color='#a9bbcf')
    fig.text(0.50, 0.70, status, size=31, color=color, weight='bold')
    for i, line in enumerate(lines):
        fig.text(0.50, 0.61-i*0.065, line, size=17 if i < 3 else 13, color=FG,
                 family='monospace' if i >= 3 else 'sans-serif')
    fig.text(0.055, 0.105, 'Actual CAD export and recorded tool output · 2 December 2026', size=13, color='#a9bbcf')
    fig.text(0.055, 0.062, 'Local source execution; results replay. No deployed, print or strength acceptance.', size=12, color='#a9bbcf')
    fig.savefig(ROOT / f'frame-{index}.png', facecolor=BG)
    plt.close(fig)


frame(0, 'FDM wall requirement — process default', 'plate.glb', DATA['source'],
      [f"Measured wall: {DATA['defaultWall']['value']:.4f} mm", 'Nozzle: 0.4 mm',
       f"Effective minimum: {DATA['defaultWall']['limit']:.1f} mm", 'dfm_review({ processes: ["fdm"],', '             nozzle_mm: 0.4 })'],
      'PASS', '#67d6a2')
frame(1, 'FDM wall requirement — explicit minimum', 'plate.glb', 'The same geometry, with a stricter declared requirement.',
      [f"Measured wall: {DATA['strictWall']['value']:.4f} mm", 'Requested minimum: 2.0 mm',
       f"Effective minimum: {DATA['strictWall']['limit']:.1f} mm", 'dfm_review({ processes: ["fdm"],', '  nozzle_mm: 0.4, min_wall_mm: 2 })'],
      'FAIL', '#ff8795')
rig = DATA['rig']['lid']
frame(2, 'GLB joints — preserve finite limits', 'hinge.glb', 'Exported hinge example. Local pivot Z is transformed by its node frame.',
      [f"Pivot: {rig['node']}", f"Relative range: {rig['range'][0]} to {rig['range'][1]} degrees",
       'Unresolved limits: rejected', 'An invalid numeric range raises an error.', 'It cannot become [null, null] in JSON.'],
      'FINITE RANGE', '#79b6ff')

(ROOT / 'frames.txt').write_text(''.join(f"file 'frame-{i}.png'\nduration 5\n" for i in range(3)) + "file 'frame-2.png'\n")
subprocess.run(['ffmpeg', '-y', '-f', 'concat', '-safe', '0', '-i', str(ROOT/'frames.txt'),
                '-vf', 'fps=30', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p',
                '-movflags', '+faststart', str(ROOT/'demo.mp4')], check=True, capture_output=True)
print(ROOT/'demo.mp4')
