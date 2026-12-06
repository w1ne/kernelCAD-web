from build123d import *
from math import atan2, cos, degrees, radians, sin, tan

meta(
    name='desk-phone',
    license='CC0-1.0',
    title='Desk phone',
    description='Landline desk telephone, an office phone with a sloped keypad, display and side handset or a classic rotary dial phone with the handset across the top. Knobs: style, body, handset, keys and display colours.',
    tags=['telephone', 'phone', 'desk phone', 'landline', 'office phone', 'rotary phone', 'handset', 'keypad'],
    kit='electronics',
    category='prop',
    origin='base',
    compat=['indoor', 'office', 'desk', 'retro', 'hotel', 'reception'],
    triangle_budget=900,
)

style = param('style', 'office', choices=['office', 'rotary'], label='Style')
body = param('body', '#2c2d31', label='Body')
handset = param('handset', '#45484f', label='Handset')
keys = param('keys', '#c8cbd0', label='Keys and dial')
display = param('display', '#9cc4a8', label='Display')

presets({
    'white': { 'body': '#e8e6e0', 'handset': '#dedcd5', 'keys': '#8a8e94', 'display': '#a8c8e8' },
    'retro': { 'body': '#a8322b', 'handset': '#a8322b', 'keys': '#efe8d8', 'display': '#efe8d8' },
})


def block(x0, y0, z0, x1, y1, z1):
    return Pos(x0, y0, z0) * Box(x1 - x0, y1 - y0, z1 - z0,
                                  align=(Align.MIN, Align.MIN, Align.MIN))


def side(points, x0, x1):
    return Pos(x0, 0, 0) * extrude(Plane.YZ * Polygon(*points, align=None), amount=x1 - x0)


if style == 'office':
    width, depth = 240, 200
    yb, zf, zb = depth / 2 - 45, 30, 72
    slope = atan2(zb - zf, yb + depth / 2)
    shell = side([(-depth / 2, 0), (depth / 2, 0), (depth / 2, zb),
                  (yb, zb), (-depth / 2, zf)], -width / 2 + 70, width / 2)
    shell += block(-width / 2, -depth / 2, 0, -width / 2 + 72, depth / 2, 52)
    emit_part('body', shell, color=body)

    def on_deck(shape, x, y):
        z = zf + (y + depth / 2) * tan(slope)
        return Pos(x, y, z - 1) * Rot(X=degrees(slope)) * shape

    for row in range(4):
        for col in range(3):
            emit_part(f'key-{row}-{col}', on_deck(Box(22, 14, 7), 10 + col * 30, -depth / 2 + 22 + row * 24), color=keys)
    for row in range(3):
        emit_part(f'fkey-{row}', on_deck(Box(20, 12, 6), width / 2 - 22, -depth / 2 + 34 + row * 26), color=display)
    emit_part('display', on_deck(Box(110, 34, 4), 40, yb - 26), color=display)
    hx = -width / 2 + 36
    receiver = block(hx - 16, -depth / 2 + 30, 60, hx + 16, depth / 2 - 30, 78)
    receiver += block(hx - 26, -depth / 2 + 4, 50, hx + 26, -depth / 2 + 50, 84)
    receiver += block(hx - 26, depth / 2 - 50, 50, hx + 26, depth / 2 - 4, 84)
    emit_part('handset', receiver, color=handset)
else:
    width, depth = 220, 230
    base = Rectangle(width, depth)
    mid = Plane.XY.offset(20) * Rectangle(width - 20, depth - 10)
    top = Plane.XY.offset(105) * (Pos(0, 20) * Rectangle(width - 80, depth - 100))
    emit_part('body', loft([base, mid, top], ruled=True), color=body)
    face_angle = degrees(atan2(85, 65))
    dy, dz = -depth / 2 + 5 + 65 * 0.5, 20 + 85 * 0.5
    place = Pos(0, dy, dz) * Rot(X=face_angle)
    # Finger holes pass through the dial, with a dark backing below.
    dial = Pos(0, 0, -3) * extrude(RegularPolygon(62, 12), amount=10)
    for k in range(10):
        a = radians(-60 - k * 28)
        cutter = Pos(42 * cos(a), 42 * sin(a), -4) * extrude(RegularPolygon(5, 8), amount=12)
        dial -= cutter
    emit_part('dial', place * dial, color=keys)
    emit_part('dial-centre', place * Pos(0, 0, -3) * extrude(RegularPolygon(22, 8), amount=14), color=display)
    for k in range(10):
        a = radians(-60 - k * 28)
        emit_part(f'hole-{k}', place * Pos(42 * cos(a), 42 * sin(a), -4) *
                  extrude(RegularPolygon(5, 8), amount=1), color=body)
    for sx in (-1, 1):
        emit_part(f'prong-{sx}', block(sx * 55 - 12, 0, 100, sx * 55 + 12, 40, 128), color=body)
    receiver = block(-95, 4, 126, 95, 36, 146)
    receiver += block(-120, -2, 116, -70, 42, 150)
    receiver += block(70, -2, 116, 120, 42, 150)
    emit_part('handset', receiver, color=handset)
