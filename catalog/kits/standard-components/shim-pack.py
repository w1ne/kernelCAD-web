from build123d import *

meta(
    name='shim-pack',
    license='CC0-1.0',
    title='Shim pack',
    description='Stack of thin rectangular alignment shims with small offset pull tabs Knobs: model size, steel, stainless steel, brass.',
    tags=['shim', 'shim pack', 'alignment', 'machine setup'],
    kit='standard-components',
    category='attachment',
    origin='base',
    compat=['mechanical', 'industrial', 'workshop', 'assembly'],
    triangle_budget=280,
)

size = param('size', 'standard', choices=['compact', 'standard', 'large'], label='Model size')
steel = param('steel', '#85929a', label='Steel')
stainless = param('stainless', '#b8c1c6', label='Stainless steel')
brass = param('brass', '#b28a4d', label='Brass')

presets({'dark': {'steel': '#3e484e', 'stainless': '#7d8a91', 'brass': '#725938'}, 'brass': {'steel': '#646f75', 'stainless': '#b38b52', 'brass': '#c0944d'}, 'weathered': {'steel': '#665b4d', 'stainless': '#8b8275', 'brass': '#8c734d'}})

s = {'compact': 0.75, 'standard': 1, 'large': 1.25}[size]

def block(x, y, z, width, depth, height):
    return Pos(x, y, z) * Box(width, depth, height, align=(Align.MIN, Align.MIN, Align.MIN))

def cyl(height, radius, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(radius, height, align=(Align.CENTER, Align.CENTER, Align.MIN))

for i in range(4):
    emit_part(f'shim-{i}', block((-22+i/2)*s, -16*s, i*1.5*s, 44*s, 32*s, 1.5*s), color=steel if i % 2 == 0 else stainless)
emit_part('tabs', block(15*s, -4*s, 0, 12*s, 8*s, 8*s), color=brass)
