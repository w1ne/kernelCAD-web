from build123d import *

meta(
    name='square-mounting-flange',
    license='CC0-1.0',
    title='Square mounting flange',
    description='Four-hole square equipment flange with a selectable 10, 14, or 18 mm through-bore that stays fixed across housing sizes, raised stainless neck, rubber neck seal and installed socket-head fasteners. Material controls: cast iron, stainless steel, sealing rubber and zinc-plated steel. Includes dark, brass and weathered presets.',
    tags=['square flange', 'mounting flange', 'bore mount', 'industrial'],
    kit='standard-components',
    category='attachment',
    origin='base',
    compat=['mechanical', 'industrial', 'workshop', 'assembly'],
    triangle_budget=860,
)

size = param('size', 'standard', choices=['compact', 'standard', 'large'], label='Model size')
boreDiameter = param('boreDiameter', '14', choices=['10', '14', '18'], label='Through-bore diameter (mm)')
stainless = param('stainless', '#d0d5d3', label='Stainless steel')
castIron = param('castIron', '#526774', label='Cast iron')
rubber = param('rubber', '#363a3b', label='Sealing rubber')
zincSteel = param('zincSteel', '#cbd1d5', label='Zinc-plated steel')

presets({'dark': {'stainless': '#7d8a91', 'castIron': '#3b4246', 'rubber': '#24282a', 'zincSteel': '#a0aaae'}, 'brass': {'stainless': '#b38b52', 'castIron': '#69645b', 'rubber': '#302b26', 'zincSteel': '#c29a5c'}, 'weathered': {'stainless': '#8b8275', 'castIron': '#4d4b46', 'rubber': '#302e2a', 'zincSteel': '#a19682'}})

s = {'compact': 0.75, 'standard': 1, 'large': 1.25}[size]

def block(x, y, z, width, depth, height):
    return Pos(x, y, z) * Box(width, depth, height, align=(Align.MIN, Align.MIN, Align.MIN))

def cyl(height, radius, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(radius, height, align=(Align.CENTER, Align.CENTER, Align.MIN))

plate = block(-36*s, -36*s, 0, 72*s, 72*s, 6*s)
for x in (-29, 29):
    for y in (-29, 29):
        plate -= cyl(8*s, 3*s, x*s, y*s, -s)
emit_part('cast-iron-flange', plate, color=castIron)
emit_part('stainless-bore-neck', (cyl(10*s, 18*s) - cyl(17*s, float(boreDiameter)/2, 0, 0, -s)).translate((0, 0, 6*s)), color=stainless)
emit_part('rubber-neck-seal', (cyl(1.8*s, 20*s) - cyl(3*s, 16.5*s, 0, 0, -s)).translate((0, 0, 6*s)), color=rubber)
for x in (-29, 29):
    for y in (-29, 29):
        emit_part(f'zinc-fastener-shank-{x}-{y}', cyl(5*s, 2.2*s, x*s, y*s, s), color=zincSteel)
        emit_part(f'socket-head-{x}-{y}', cyl(1.8*s, 4*s, x*s, y*s, 6*s), color=zincSteel)
