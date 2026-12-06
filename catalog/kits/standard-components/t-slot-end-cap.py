from build123d import *

meta(
    name='t-slot-end-cap',
    license='CC0-1.0',
    title='T-slot end cap',
    description='Polymer end cap with locating ribs seated in a short grooved aluminum extrusion profile. Knobs: model size, aluminum, engineering polymer.',
    tags=['t-slot end cap', 'profile cap', 'extrusion accessory', 'frame'],
    kit='standard-components',
    category='attachment',
    origin='base',
    compat=['mechanical', 'industrial', 'workshop', 'assembly'],
    triangle_budget=300,
)

size = param('size', 'standard', choices=['compact', 'standard', 'large'], label='Model size')
aluminum = param('aluminum', '#aebac0', label='Aluminum')
polymer = param('polymer', '#e46b3c', label='Engineering polymer')

presets({'dark': {'aluminum': '#586970', 'polymer': '#244956'}, 'brass': {'aluminum': '#aab8bc', 'polymer': '#1d5364'}, 'weathered': {'aluminum': '#788177', 'polymer': '#96734f'}})

s = {'compact': 0.75, 'standard': 1, 'large': 1.25}[size]

def block(x, y, z, width, depth, height):
    return Pos(x, y, z) * Box(width, depth, height, align=(Align.MIN, Align.MIN, Align.MIN))

def cyl(height, radius, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(radius, height, align=(Align.CENTER, Align.CENTER, Align.MIN))

emit_part('cap', block(-22*s, -22*s, 0, 44*s, 44*s, 5*s), color=polymer)
for x in (-14, 14):
    for y in (-14, 14):
        emit_part(f'rib-{x}-{y}', block((x-2)*s, (y-2)*s, 5*s, 4*s, 4*s, 9*s), color=polymer)
profile = block(-22*s, -22*s, 14*s, 44*s, 44*s, 40*s) - block(-16*s, -16*s, 13*s, 32*s, 32*s, 42*s)
for x, y, w, d in [(-3, 20, 6, 2), (-3, -22, 6, 2), (20, -3, 2, 6), (-22, -3, 2, 6)]:
    profile -= block(x*s, y*s, 13*s, w*s, d*s, 42*s)
emit_part('aluminum-profile', profile, color=aluminum)
