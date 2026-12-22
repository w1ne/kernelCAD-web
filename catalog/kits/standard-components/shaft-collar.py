from build123d import *

meta(
    name='shaft-collar',
    license='CC0-1.0',
    title='Shaft collar',
    description='Illustrative CC0 low-poly set-screw shaft collar with an open axial shaft bore, radial access passage and separate simplified slotted grub screw contacting the shaft opening. Three uniform scene scales and display colors only. No screw threads, tolerances, holding torque or vendor fit data; not manufacturing CAD.',
    tags=['shaft collar', 'set collar', 'shaft hardware', 'rotating shaft'],
    kit='standard-components',
    category='attachment',
    origin='base',
    compat=['mechanical', 'industrial', 'workshop', 'assembly'],
    triangle_budget=300,
)

size = param('size', 'standard', choices=['compact', 'standard', 'large'], label='Model size')
steel = param('steel', '#85929a', label='Steel')
zinc = param('zinc', '#cbd1d5', label='Zinc-plated steel')

presets({'dark': {'steel': '#3e484e', 'zinc': '#929da3'}, 'brass': {'steel': '#646f75', 'zinc': '#c29a5c'}, 'weathered': {'steel': '#665b4d', 'zinc': '#a19682'}})

s = {'compact': 0.75, 'standard': 1, 'large': 1.25}[size]

def block(x, y, z, width, depth, height):
    return Pos(x, y, z) * Box(width, depth, height, align=(Align.MIN, Align.MIN, Align.MIN))

def cyl(height, radius, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(radius, height, align=(Align.CENTER, Align.CENTER, Align.MIN))

axial_bore = cyl(14*s, 10*s, 0, 0, -s)
radial_bore = cyl(13*s, 2.1*s).rotate(Axis.X, -90).translate((0, -21*s, 6*s))
ring = cyl(12*s, 19*s) - axial_bore - radial_bore
emit_part('collar-ring', ring, color=steel)
slot = block(-1.5*s, -22*s, 5.625*s, 3*s, 2.7*s, .75*s)
screw = cyl(11*s, 1.9*s).rotate(Axis.X, -90).translate((0, -21*s, 6*s)) - slot
emit_part('radial-set-screw', screw, color=zinc)
