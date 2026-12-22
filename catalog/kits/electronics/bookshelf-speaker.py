from build123d import *

meta(
    name='bookshelf-speaker',
    license='CC0-1.0',
    title='Bookshelf speaker',
    description='Bookshelf hi-fi loudspeaker box with a woofer cone, dome tweeter and bass port on a front baffle, or a cloth grille cover. Knobs: size, grille, cabinet, baffle, cone, trim and grille colours.',
    tags=['speaker', 'loudspeaker', 'bookshelf speaker', 'hi-fi', 'stereo', 'audio', 'woofer', 'music'],
    kit='electronics',
    category='prop',
    origin='base',
    compat=['indoor', 'living-room', 'bedroom', 'office', 'desk', 'study'],
    triangle_budget=400,
)

size = param('size', 'medium', choices=['small', 'medium', 'large'], label='Size')
grille = param('grille', 'off', choices=['off', 'on'], label='Grille')
cabinet = param('cabinet', '#6a4126', label='Cabinet')
baffle = param('baffle', '#202124', label='Baffle')
cone = param('cone', '#34363a', label='Cone')
trim = param('trim', '#b1b5bb', label='Trim')
cloth = param('cloth', '#3a3c40', label='Grille cloth')

presets({
    'black': { 'cabinet': '#1d1e20', 'trim': '#7a7d82' },
    'white': { 'cabinet': '#ecebe7', 'baffle': '#ecebe7', 'cone': '#c9a24a', 'trim': '#2b2c2e', 'cloth': '#d6d4cf' },
})

# Drivers face -Y; the grille choice replaces the exposed driver assembly.
s = {'small': 0.75, 'medium': 1, 'large': 1.3}[size]
width, depth, height = 180 * s, 240 * s, 300 * s
fy, bottom = -depth / 2, 10


def block(x0, y0, z0, x1, y1, z1):
    return Pos(x0, y0, z0) * Box(x1 - x0, y1 - y0, z1 - z0,
                                  align=(Align.MIN, Align.MIN, Align.MIN))


def disc(radius, sides, thick, x, y, z):
    return Pos(x, y, z) * Rot(X=90) * extrude(RegularPolygon(radius, sides), amount=thick)


def tapered(radius1, radius2, sides, depth, y, z):
    section = RegularPolygon(radius1, sides)
    outer = Plane.XY.offset(depth) * RegularPolygon(radius2, sides)
    return Pos(0, y, z) * Rot(X=90) * loft([section, outer], ruled=True)


# The bass port is bored through the baffle and into the cabinet.
port_x, port_z = width * 0.27, bottom + height * 0.1
port_tool = Pos(port_x, fy - 10, port_z) * Rot(X=-90) * extrude(RegularPolygon(14 * s, 8), amount=45)
shell = block(-width / 2, fy + 8, bottom, width / 2, depth / 2, bottom + height)
if grille == 'off':
    shell -= port_tool
emit_part('cabinet', shell, color=cabinet)
for sx in (-1, 1):
    for sy in (-1, 1):
        x, y = sx * (width / 2 - 22), sy * (depth / 2 - 26)
        emit_part(f'foot-{sx}-{sy}', block(x - 10, y - 10, 0, x + 10, y + 10, bottom + 1), color=baffle)
if grille == 'on':
    emit_part('grille-frame', block(-width / 2 + 4, fy - 2, bottom + 4, width / 2 - 4, fy + 9, bottom + height - 4), color=baffle)
    emit_part('grille', block(-width / 2 + 12, fy - 5, bottom + 12, width / 2 - 12, fy, bottom + height - 12), color=cloth)
    emit_part('badge', block(-width * 0.12, fy - 7, bottom + 22, width * 0.12, fy - 4, bottom + 30), color=trim)
else:
    front_panel = block(-width / 2 + 6, fy, bottom + 6, width / 2 - 6, fy + 9, bottom + height - 6)
    emit_part('baffle', front_panel - port_tool, color=baffle)
    radius, wz = width * 0.37, bottom + height * 0.38
    emit_part('woofer-ring', disc(radius, 10, 5, 0, fy + 1, wz), color=trim)
    emit_part('woofer-cone', tapered(radius - 7 * s, radius * 0.32, 10, 16 * s, fy - 3, wz), color=cone)
    emit_part('woofer-cap', disc(radius * 0.24, 8, 6, 0, fy - 17 * s, wz), color=trim)
    tz = bottom + height * 0.8
    emit_part('tweeter-ring', disc(26 * s, 8, 5, 0, fy + 1, tz), color=trim)
    emit_part('tweeter-dome', tapered(16 * s, 6 * s, 8, 9 * s, fy - 3, tz), color=cone)
    emit_part('port', disc(14 * s, 8, 2, port_x, fy + 34, port_z), color=cone)
