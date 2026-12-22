from build123d import *
from math import cos, radians, sin

meta(
    name='smartphone',
    license='CC0-1.0',
    title='Smartphone',
    description='Modern touchscreen smartphone with a large screen, side buttons and rear camera bump, lying flat or leaning on a desk stand. Knobs: pose, size, body, screen, camera and stand colours.',
    tags=['smartphone', 'phone', 'mobile phone', 'cell phone', 'touchscreen', 'device', 'gadget'],
    kit='electronics',
    category='item',
    origin='base',
    compat=['indoor', 'office', 'desk', 'bedroom', 'living-room', 'cafe'],
    triangle_budget=140,
)

pose = param('pose', 'stand', choices=['flat', 'stand'], label='Pose')
size = param('size', 'standard', choices=['compact', 'standard', 'max'], label='Size')
body = param('body', '#2a2c30', label='Body')
screen = param('screen', '#3a78c2', label='Screen')
camera = param('camera', '#121315', label='Camera')
stand = param('stand', '#c9ccd1', label='Stand')

presets({
    'white': { 'body': '#e9e8e4', 'camera': '#2a2b2e', 'stand': '#9aa0a8' },
    'gold': { 'body': '#d2b48a', 'screen': '#e06a4a', 'stand': '#3a3c40' },
    'off': { 'screen': '#101114' },
})

# The phone is drawn lying screen-up and transformed as a unit for the stand.
pw, ph = {'compact': (66, 138), 'standard': (72, 150), 'max': (78, 163)}[size]
thickness, corner = 8, 9


def block(x0, y0, z0, x1, y1, z1):
    return Pos(x0, y0, z0) * Box(x1 - x0, y1 - y0, z1 - z0,
                                  align=(Align.MIN, Align.MIN, Align.MIN))


def outline(inset):
    return Polygon((-pw / 2 + corner, inset), (pw / 2 - corner, inset),
                   (pw / 2 - inset, corner), (pw / 2 - inset, ph - corner),
                   (pw / 2 - corner, ph - inset), (-pw / 2 + corner, ph - inset),
                   (-pw / 2 + inset, ph - corner), (-pw / 2 + inset, corner), align=None)


phone = [
    ('body', extrude(outline(0), amount=thickness), body),
    ('screen', Pos(0, 0, thickness - 0.5) * extrude(outline(2.5), amount=1.1), screen),
    ('front-camera', block(-2.5, ph - 10, thickness, 2.5, ph - 6, thickness + 1), camera),
    ('buttons', block(pw / 2 - 1, ph * 0.6, 2.5, pw / 2 + 1.2, ph * 0.82, thickness - 2.5), camera),
]
if pose == 'flat':
    for name, shape, colour in phone:
        emit_part(name, Pos(0, -ph / 2, 0) * shape, color=colour)
else:
    angle, y0, zb = 72, -30, 8
    place = Pos(0, y0, zb) * Rot(X=angle)
    for name, shape, colour in phone:
        emit_part(name, place * shape, color=colour)
    emit_part('rear-camera', place * block(-pw / 2 + 6, ph - 34, -2.5, -pw / 2 + 28, ph - 8, 0.5), color=camera)
    stand_width, length = pw * 0.8, ph * 0.5
    emit_part('stand-base', block(-stand_width / 2, y0 - 22, 0, stand_width / 2, y0 + length * cos(radians(angle)) + 25, zb), color=stand)
    emit_part('stand-lip', block(-stand_width / 2, y0 - 22, zb - 1, stand_width / 2, y0 - 10, zb + 12), color=stand)
    wedge = Plane.YZ * Polygon((y0 + 4, zb - 1), (y0 + length * cos(radians(angle)) + 6, zb - 1),
                               (y0 + length * cos(radians(angle)) + 6, zb + length * sin(radians(angle))), align=None)
    emit_part('stand-back', Pos(-stand_width * 0.3, 0, 0) * extrude(wedge, amount=stand_width * 0.6), color=stand)
