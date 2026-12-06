from build123d import *

meta(
    name='crt-television',
    license='CC0-1.0',
    title='CRT television',
    description='Boxy retro cathode-ray tube television with a bulging 4:3 screen, tapered back, two channel dials, speaker slots and optional rabbit-ear antenna. Knobs: screen size, antenna, cabinet, bezel, screen, dial and antenna colours.',
    tags=['tv', 'television', 'crt', 'tube tv', 'retro', 'vintage', 'screen', 'antenna'],
    kit='electronics',
    category='prop',
    origin='base',
    compat=['indoor', 'living-room', 'bedroom', 'retro'],
    triangle_budget=460,
)

sizeIn = param('sizeIn', '21', choices=['14', '21', '28'], label='Screen (in)')
antenna = param('antenna', 'rabbit-ears', choices=['rabbit-ears', 'none'], label='Antenna')
cabinet = param('cabinet', '#6e4a2e', label='Cabinet')
bezel = param('bezel', '#2a2a2c', label='Bezel')
screen = param('screen', '#40534d', label='Screen')
dials = param('dials', '#c9c1b0', label='Dials')
rods = param('rods', '#a7aaae', label='Antenna')

presets({
    'beige': { 'cabinet': '#d6cdb6', 'bezel': '#bdb39c', 'dials': '#5a554c' },
    'black': { 'cabinet': '#1f1f21', 'bezel': '#2f3033', 'dials': '#8a8d92' },
    'on': { 'screen': '#7fb8d8' },
})

diag = float(sizeIn) * 25.4
sw, sh, cw = diag * 0.8, diag * 0.6, 70 + diag * 0.12
width, height = sw + 60 + cw, sh + 80
front_depth, tube_depth, bottom = diag * 0.32, diag * 0.48, 12
fy, zc = -(front_depth + tube_depth) / 2, bottom + height / 2


def block(x0, y0, z0, x1, y1, z1):
    return Pos(x0, y0, z0) * Box(x1 - x0, y1 - y0, z1 - z0,
                                  align=(Align.MIN, Align.MIN, Align.MIN))


def disc(r, n, length, x, y, z):
    return Pos(x, y, z) * Rot(X=90) * extrude(RegularPolygon(r, n), amount=length)


ccx = width / 2 - cw / 2 - 8
shell = block(-width / 2, fy, bottom, width / 2, fy + front_depth, bottom + height)
control_panel = block(ccx - cw / 2 + 6, fy - 4, bottom + 24, ccx + cw / 2 - 6, fy + 1, bottom + height - 24)
# Cut the speaker slots through the control panel and into the cabinet face.
for s in range(4):
    z = bottom + 44 + s * 16
    tool = block(ccx - cw * 0.3, fy - 5, z, ccx + cw * 0.3, fy + 8, z + 7)
    shell -= tool
    control_panel -= tool
emit_part('cabinet', shell, color=cabinet)
back = loft([Rectangle(width - 20, height - 20), Plane.XY.offset(tube_depth) * Rectangle(width * 0.6, height * 0.56)], ruled=True)
emit_part('tube', Pos(0, fy + front_depth - 1, zc) * Rot(X=-90) * back, color=cabinet)
for sx in (-1, 1):
    x = sx * (width / 2 - 50)
    emit_part(f'foot-{sx}', block(x - 30, fy + 20, 0, x + 30, fy + front_depth + tube_depth * 0.4, bottom + 1), color=bezel)
scx, scz = -width / 2 + 30 + sw / 2, bottom + 40 + sh / 2
emit_part('bezel', block(scx - sw / 2 - 18, fy - 6, scz - sh / 2 - 18,
                         scx + sw / 2 + 18, fy + 1, scz + sh / 2 + 18), color=bezel)
glass = loft([Rectangle(sw, sh), Plane.XY.offset(14) * Rectangle(sw - 36, sh - 28)], ruled=True)
emit_part('screen', Pos(scx, fy - 5, scz) * Rot(X=90) * glass, color=screen)
emit_part('panel', control_panel, color=bezel)
for d in range(2):
    r = cw * 0.26
    emit_part(f'dial-{d}', disc(r, 8, 18, ccx, fy - 3, bottom + height - 40 - r - d * (r * 2 + 22)), color=dials)
for s in range(4):
    z = bottom + 44 + s * 16
    emit_part(f'slot-{s}', block(ccx - cw * 0.3, fy + 7.7, z, ccx + cw * 0.3, fy + 8, z + 7), color=dials)
if antenna == 'rabbit-ears':
    tz, ay = bottom + height, fy + front_depth - 60
    base = loft([RegularPolygon(55, 8), Plane.XY.offset(32) * RegularPolygon(28, 8)], ruled=True)
    emit_part('antenna-base', Pos(0, ay, tz - 6) * base, color=bezel)
    for sx in (-1, 1):
        rod = Box(7, 7, 300 + diag * 0.3, align=(Align.MIN, Align.MIN, Align.MIN))
        emit_part(f'rod-{sx}', Pos(sx * 6, ay - 3, tz + 18) * Rot(Y=sx * 28) * rod, color=rods)
