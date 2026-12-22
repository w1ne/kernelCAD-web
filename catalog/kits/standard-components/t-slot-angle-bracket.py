from build123d import *

meta(
    name='t-slot-angle-bracket',
    license='CC0-1.0',
    title='T-slot angle bracket',
    description='Illustrative CC0 low-poly scene prop; not a vendor manufacturing or load-rated model. Compact external corner bracket for joining two perpendicular framing profiles Knobs: model size, steel, aluminum.',
    tags=['t-slot', 'angle bracket', 'frame connector', 'extrusion'],
    kit='standard-components',
    category='attachment',
    origin='base',
    compat=['mechanical', 'industrial', 'workshop', 'assembly'],
    triangle_budget=600,
)

size = param('size', 'standard', choices=['compact', 'standard', 'large'], label='Model size')
steel = param('steel', '#85929a', label='Steel')
aluminum = param('aluminum', '#aebac0', label='Aluminum')

presets({'dark': {'steel': '#3e484e', 'aluminum': '#586970'}, 'brass': {'steel': '#646f75', 'aluminum': '#aab8bc'}, 'weathered': {'steel': '#665b4d', 'aluminum': '#788177'}})

s = {'compact': 0.75, 'standard': 1, 'large': 1.25}[size]

def block(x, y, z, width, depth, height):
    return Pos(x, y, z) * Box(width, depth, height, align=(Align.MIN, Align.MIN, Align.MIN))

def cyl(height, radius, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(radius, height, align=(Align.CENTER, Align.CENTER, Align.MIN))

base = block(-24*s, -20*s, 0, 48*s, 40*s, 5*s)
upright = block(-24*s, 15*s, 5*s, 48*s, 5*s, 34*s)
for x in (-13, 13):
    base -= cyl(7*s, 3*s, x*s, -6*s, -s)
    upright -= cyl(7*s, 3*s).rotate(Axis.X, 90).translate((x*s, 21*s, 24*s))
emit_part('horizontal-mount', base, color=aluminum)
emit_part('vertical-mount', upright, color=aluminum)
# Triangular webs run in the YZ plane, outside the hole columns.
for name, x in [('web-a', -24), ('web-b', 20)]:
    profile = Plane.YZ * Polygon((-18*s, 5*s), (15*s, 5*s), (15*s, 35*s), align=None)
    emit_part(name, extrude(profile, amount=4*s).translate((x*s, 0, 0)), color=steel)
