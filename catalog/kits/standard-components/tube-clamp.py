from build123d import *

meta(
    name='tube-clamp',
    license='CC0-1.0',
    title='Tube clamp',
    description='Two-hole clamp with a semicircular lined saddle, paired side cheeks, and a raised retainer bridge. Knobs: model size, steel, zinc-plated steel, rubber.',
    tags=['tube clamp', 'pipe clamp', 'retainer', 'mount'],
    kit='standard-components',
    category='attachment',
    origin='base',
    compat=['mechanical', 'industrial', 'workshop', 'assembly'],
    triangle_budget=340,
)

size = param('size', 'standard', choices=['compact', 'standard', 'large'], label='Model size')
steel = param('steel', '#85929a', label='Steel')
zinc = param('zinc', '#cbd1d5', label='Zinc-plated steel')
rubber = param('rubber', '#353a3d', label='Rubber')

presets({'dark': {'steel': '#3e484e', 'zinc': '#929da3', 'rubber': '#242729'}, 'brass': {'steel': '#646f75', 'zinc': '#c29a5c', 'rubber': '#2a2d2f'}, 'weathered': {'steel': '#665b4d', 'zinc': '#a19682', 'rubber': '#3b3935'}})

s = {'compact': 0.75, 'standard': 1, 'large': 1.25}[size]

def block(x, y, z, width, depth, height):
    return Pos(x, y, z) * Box(width, depth, height, align=(Align.MIN, Align.MIN, Align.MIN))

def cyl(height, radius, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(radius, height, align=(Align.CENTER, Align.CENTER, Align.MIN))

base = block(-26*s, -18*s, 0, 52*s, 36*s, 7*s) - cyl(36*s, 8*s).rotate(Axis.X, 90).translate((0, 18*s, 12*s))
emit_part('base', base, color=steel)
emit_part('left-cheek', block(-26*s, -18*s, 7*s, 10*s, 36*s, 17*s), color=steel)
emit_part('right-cheek', block(16*s, -18*s, 7*s, 10*s, 36*s, 17*s), color=steel)
emit_part('bridge', block(-16*s, -18*s, 19*s, 32*s, 36*s, 5*s), color=zinc)
saddle = (cyl(36*s, 7.8*s) - cyl(38*s, 6.2*s, 0, 0, -s)).rotate(Axis.X, 90).translate((0, 18*s, 12*s))
emit_part('rubber-saddle', saddle, color=rubber)
