# Illustrative CC0 butt hinge: bored knuckles are integral with their leaves.
from build123d import *
from math import sin, cos, pi

meta(
    name="door-hinge",
    license="CC0-1.0",
    title="Door hinge",
    description="Illustrative CC0 butt hinge with two integral bored leaves, a separate brass pivot pin and visible leaf fasteners. Three size presets scale the whole prop; steel, brass and fasteners are colors. No screw threads, motion mates, manufacturing tolerances or load rating.",
    tags=["door hinge","butt hinge","cabinet hardware","pivot"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=1800,
)

size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
steel = param("steel", "#52778e", label="Steel")
brass = param("brass", "#c38b3d", label="Brass")
fasteners = param("fasteners", "#d1d7d9", label="Fasteners")
presets({
    "dark": {
        "steel": "#3e484e",
        "brass": "#725938",
        "fasteners": "#20272b"
    },
    "brass": {
        "steel": "#646f75",
        "brass": "#c0944d",
        "fasteners": "#b0804d"
    },
    "weathered": {
        "steel": "#665b4d",
        "brass": "#8c734d",
        "fasteners": "#51473b"
    }
})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def block(x,y,z,w,d,h):
    return Pos(x,y,z)*Box(w,d,h,align=(Align.MIN,Align.MIN,Align.MIN))

def cyl(r,h,x=0,y=0,z=0):
    return Pos(x,y,z)*Cylinder(r,h,align=(Align.CENTER,Align.CENTER,Align.MIN))

def mount_leaf(name,x0,hole_xs,knuckles):
    leaf = block(x0*s,-2*s,0,28*s,4*s,40*s)
    for x in hole_xs:
        for z in (8,20,32):
            leaf -= Pos(x*s,2.5*s,z*s)*Rot(X=90)*Cylinder(2.1*s,5*s,align=(Align.CENTER,Align.CENTER,Align.MIN))
    for z0,z1 in knuckles:
        barrel = cyl(5*s,(z1-z0)*s,0,0,z0*s)-cyl(2.1*s,(z1-z0+2)*s,0,0,(z0-1)*s)
        leaf = leaf + barrel
    emit_part(f'{name}-leaf',leaf,color=steel)
    for i,x in enumerate(hole_xs):
        for j,z in enumerate((8,20,32)):
            head = Pos(x*s,2.55*s,z*s)*Rot(X=90)*Cylinder(2.3*s,0.95*s,align=(Align.CENTER,Align.CENTER,Align.MIN))
            emit_part(f'{name}-fastener-{i+1}-{j+1}',head,color=fasteners)

mount_leaf('left',-32,[-25,-13],[(0,7.7),(16.15,23.85),(32.3,40)])
mount_leaf('right',4,[13,25],[(8.15,15.85),(24.15,31.85)])
emit_part('brass-pivot-pin',cyl(1.8*s,40*s),color=brass)
