from build123d import *

meta(
    name='desktop-tower',
    license='CC0-1.0',
    title='Desktop PC tower',
    description='Desktop computer tower case on feet with a front panel, drive bays, vent slots and power button, or a gamer mesh front with light strips and a glass side window. Knobs: style, size, case, front, accent light and vent or window colours.',
    tags=['computer', 'pc', 'desktop', 'tower', 'pc case', 'gaming pc', 'workstation', 'office'],
    kit='electronics',
    category='prop',
    origin='base',
    compat=['indoor', 'office', 'desk', 'bedroom', 'study'],
    triangle_budget=340,
)

style = param('style', 'office', choices=['office', 'gamer'], label='Style')
size = param('size', 'mid', choices=['mini', 'mid', 'full'], label='Size')
case_color = param('case', '#2b2d31', label='Case')
front = param('front', '#3c3f45', label='Front panel')
accent = param('accent', '#39c0ff', label='Accent light')
dark = param('dark', '#17191c', label='Vents and window')

presets({
    'retro': { 'case': '#d9cfb4', 'front': '#e6dec8', 'accent': '#5ad15a', 'dark': '#8a8270' },
    'white': { 'case': '#e8e8e5', 'front': '#f4f4f2', 'accent': '#7a8cff', 'dark': '#2a2d33' },
    'gamer': { 'case': '#141416', 'front': '#1e1f23', 'accent': '#ff2e7a', 'dark': '#2a2236' },
})

# Tower on four feet; front faces -Y and the gamer window faces -X.
width, depth, height = {'mini': (180, 360, 340), 'mid': (210, 440, 450),
                        'full': (230, 500, 540)}[size]
bottom, fy = 14, -depth / 2


def block(x0, y0, z0, x1, y1, z1):
    return Pos(x0, y0, z0) * Box(x1 - x0, y1 - y0, z1 - z0,
                                  align=(Align.MIN, Align.MIN, Align.MIN))


def power(radius, z):
    # The octagonal button projects from the front panel.
    return Pos(0, fy + 1, z) * Rot(X=90) * extrude(RegularPolygon(radius, 8), amount=6)


emit_part('case', block(-width / 2, fy + 10, bottom, width / 2, depth / 2, bottom + height), color=case_color)
for sx in (-1, 1):
    for sy in (-1, 1):
        x, y = sx * (width / 2 - 30), sy * (depth / 2 - 40)
        emit_part(f'foot-{sx}-{sy}', block(x - 16, y - 22, 0, x + 16, y + 22, bottom + 1), color=dark)
front_panel = block(-width / 2 - 2, fy, bottom - 2, width / 2 + 2, fy + 12, bottom + height + 2)
# The office intake slots are recessed into the front panel.
if style == 'office':
    for v in range(5):
        z = bottom + 30 + v * height * 0.09
        front_panel -= block(-width / 2 + 30, fy - 1, z, width / 2 - 30, fy + 5, z + height * 0.035)
emit_part('front', front_panel, color=front)
fz = fy - 3
if style == 'office':
    for b in range(2):
        z = bottom + height - 50 - b * 50
        emit_part(f'bay-{b}', block(-width / 2 + 22, fz, z - 40, width / 2 - 22, fy + 1, z), color=case_color)
    emit_part('slot', block(-width / 2 + 40, fz - 1, bottom + height - 52,
                            width / 2 - 40, fz + 1, bottom + height - 47), color=dark)
    for v in range(5):
        z = bottom + 30 + v * height * 0.09
        emit_part(f'vent-{v}', block(-width / 2 + 30, fy + 4.7, z, width / 2 - 30, fy + 5, z + height * 0.035), color=dark)
    emit_part('power', power(13, bottom + height - 160), color=accent)
    emit_part('led', block(28, fz, bottom + height - 164, 40, fy + 1, bottom + height - 156), color=accent)
else:
    emit_part('mesh', block(-width / 2 + 26, fz, bottom + 40, width / 2 - 26, fy + 1, bottom + height - 60), color=dark)
    for sx in (-1, 1):
        x = sx * (width / 2 - 13)
        emit_part(f'strip-{sx}', block(x - 5, fz - 1, bottom + 30, x + 5, fy + 1, bottom + height - 30), color=accent)
    emit_part('power', power(11, bottom + height - 30), color=accent)
    emit_part('window', block(-width / 2 - 3, fy + 40, bottom + 30, -width / 2 + 1, depth / 2 - 30, bottom + height - 30), color=dark)
    emit_part('glow', block(-width / 2 - 5, fy + 40, bottom + 30, -width / 2 + 1, depth / 2 - 30, bottom + 40), color=accent)
    emit_part('top-vent', block(-width / 2 + 30, fy + 60, bottom + height - 1, width / 2 - 30, depth / 2 - 40, bottom + height + 3), color=dark)
