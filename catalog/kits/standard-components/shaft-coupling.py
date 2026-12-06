from build123d import *

meta(
    name='shaft-coupling',
    license='CC0-1.0',
    title='Shaft coupling sleeve',
    description='Rigid shaft coupling with two through-bored steel hubs, a bronze center band and selectable set-screw or split-clamp retention. Knobs: size, retention style, steel, bronze and zinc-plated set screws.',
    tags=['shaft coupling', 'shaft sleeve', 'rotary coupling', 'machine'],
    kit='standard-components',
    category='attachment',
    origin='base',
    compat=['mechanical', 'industrial', 'workshop', 'assembly'],
    triangle_budget=620,
)

size = param('size', 'standard', choices=['compact', 'standard', 'large'], label='Model size')
retention = param('retention', 'setScrews', choices=['setScrews', 'splitClamp'], label='Shaft retention')
steel = param('steel', '#85929a', label='Steel')
bronze = param('bronze', '#98714c', label='Bronze')
setScrewSteel = param('setScrewSteel', '#cbd1d5', label='Zinc-plated set screws')

presets({'dark': {'steel': '#3e484e', 'bronze': '#684d37', 'setScrewSteel': '#929da3'}, 'brass': {'steel': '#646f75', 'bronze': '#b0804d', 'setScrewSteel': '#c29a5c'}, 'weathered': {'steel': '#665b4d', 'bronze': '#6e583f', 'setScrewSteel': '#a19682'}})

s = {'compact': 0.75, 'standard': 1, 'large': 1.25}[size]

def block(x, y, z, width, depth, height):
    return Pos(x, y, z) * Box(width, depth, height, align=(Align.MIN, Align.MIN, Align.MIN))

def cyl(height, radius, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(radius, height, align=(Align.CENTER, Align.CENTER, Align.MIN))

def hub(z):
    shape = cyl(15*s, 17*s) - cyl(17*s, 8*s, 0, 0, -s)
    if retention == 'splitClamp':
        shape -= block(-s, -19*s, -s, 2*s, 12*s, 17*s)
    else:
        shape -= cyl(12*s, 2.2*s).rotate(Axis.X, 90).translate((0, -7*s, 7.5*s))
    return shape.translate((0, 0, z*s))
emit_part('left-hub', hub(0), color=steel)
emit_part('center-band', (cyl(8*s, 19*s) - cyl(10*s, 8*s, 0, 0, -s)).translate((0, 0, 15*s)), color=bronze)
emit_part('right-hub', hub(23), color=steel)
for name, z in [('left', 7.5), ('right', 30.5)]:
    if retention == 'setScrews':
        emit_part(f'{name}-set-screw', cyl(5*s, 2.6*s).rotate(Axis.X, 90).translate((0, -13*s, z*s)), color=setScrewSteel)
    else:
        emit_part(f'{name}-clamp-bolt', cyl(16*s, 1.8*s).rotate(Axis.Y, 90).translate((-8*s, -15*s, z*s)), color=setScrewSteel)
        emit_part(f'{name}-clamp-head', cyl(3*s, 3*s).rotate(Axis.Y, 90).translate((-11*s, -15*s, z*s)), color=setScrewSteel)
