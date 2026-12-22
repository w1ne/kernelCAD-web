from build123d import *

meta(
    name='split-shaft-collar',
    license='CC0-1.0',
    title='Split shaft collar',
    description='Illustrative CC0 low-poly split shaft collar with 18 mm through bore, radial slot, two opposed clamp lugs, a crosswise clamp-screw clearance hole and a distinct simplified clamp screw. Three uniform size choices; not vendor manufacturing CAD or a load-rated shaft connection. Color controls: steel and zinc-plated steel.',
    tags=['shaft collar', 'split collar', 'clamp', 'rotating shaft', 'low poly', 'scene prop', 'CC0'],
    kit='standard-components',
    category='attachment',
    origin='base',
    compat=['mechanical', 'industrial', 'workshop', 'assembly'],
    triangle_budget=400,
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

def across_x(start, length, radius):
    return cyl(length*s, radius*s).rotate(Axis.Y, 90).translate((start*s, -17*s, 5*s))
collar = cyl(10*s, 18*s) - cyl(12*s, 9*s, 0, 0, -s) - block(-1.75*s, -21*s, -s, 3.5*s, 13*s, 12*s)
collar = collar + block(-12*s, -22*s, s, 10*s, 9*s, 8*s) + block(2*s, -22*s, s, 10*s, 9*s, 8*s)
collar -= across_x(-14, 28, 2.25)
fastener = across_x(-12, 25, 1.9) + across_x(13, 4, 3.4)
emit_part('split-collar-body', collar, color=steel)
emit_part('clamp-screw', fastener, color=zinc)
