from build123d import *

meta(
    name='tubular-spacer',
    license='CC0-1.0',
    title='Tubular spacer',
    description='Hollow steel spacer with a continuous polymer bore liner, chamfered ends and plated end rims. Choose short, standard or long length; steel, liner and rim colors are independent.',
    tags=['spacer', 'tube spacer', 'standoff', 'sleeve', 'hardware'],
    kit='standard-components',
    category='attachment',
    origin='base',
    compat=['mechanical', 'industrial', 'workshop', 'assembly'],
    triangle_budget=520,
)

size = param('size', 'standard', choices=['compact', 'standard', 'large'], label='Model size')
length = param('length', 'standard', choices=['short', 'standard', 'long'], label='Sleeve length')
steel = param('steel', '#426a83', label='Steel sleeve')
polymer = param('polymer', '#e46b3c', label='Engineering polymer liner')
endRims = param('endRims', '#cbd1d5', label='Zinc-plated end rims')

presets({'dark': {'steel': '#3e484e', 'polymer': '#244956', 'endRims': '#929da3'}, 'brass': {'steel': '#646f75', 'polymer': '#1d5364', 'endRims': '#b0804d'}, 'weathered': {'steel': '#665b4d', 'polymer': '#96734f', 'endRims': '#a19682'}, 'insulated': {'steel': '#7f8b91', 'polymer': '#3b9b77', 'endRims': '#d7dcde'}})

s = {'compact': 0.75, 'standard': 1, 'large': 1.25}[size]

def block(x, y, z, width, depth, height):
    return Pos(x, y, z) * Box(width, depth, height, align=(Align.MIN, Align.MIN, Align.MIN))

def cyl(height, radius, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(radius, height, align=(Align.CENTER, Align.CENTER, Align.MIN))

length_mm = {'short': 22, 'standard': 36, 'long': 50}[length] * s
outer, bore, liner, chamfer = 15*s, 7.8*s, .8*s, 1.2*s
def turn(points):
    return revolve(Plane.XZ * Polygon(*points, align=None), axis=Axis.Z)
sleeve = turn([(bore, chamfer*.65), (outer-chamfer, 0), (outer, chamfer), (outer, length_mm-chamfer), (outer-chamfer, length_mm), (bore, length_mm-chamfer*.65)])
inner = turn([(bore-liner, chamfer*.8), (bore, chamfer*.8), (bore, length_mm-chamfer*.8), (bore-liner, length_mm-chamfer*.8)])
emit_part('steel-sleeve', sleeve, color=steel)
emit_part('polymer-bore-liner', inner, color=polymer)
for name, z in [('lower-plated-rim', 0), ('upper-plated-rim', length_mm-1.5*s)]:
    rim = cyl(1.5*s, outer+.35*s) - cyl(3.5*s, outer-1.3*s, 0, 0, -s)
    emit_part(name, rim.translate((0, 0, z)), color=endRims)
