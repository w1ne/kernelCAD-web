# CC0 illustrative beam coupling, not dimensioned or rated supplier CAD.
from build123d import *
from math import sin, cos, pi

meta(
    name="beam-coupling",
    license="CC0-1.0",
    title="Helical beam coupling (illustrative)",
    description="One-piece bored shaft coupling with a continuous helical flexure cut, integral end hubs, and two radial set-screw bores. Illustrative geometry only; no fit tolerance, torque rating, or fatigue verification.",
    tags=["beam coupling","helical coupling","flexible shaft coupling","low poly","scene prop","CC0"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=1000,
)

size = param("size", "standard", choices=["compact","standard","large"], label="Illustrative model scale")
metal = param("metal", "#aebac0", label="Alloy surface (color only)")
presets({
    "dark": {
        "metal": "#586970"
    },
    "brass": {
        "metal": "#c29a5c"
    },
    "weathered": {
        "metal": "#788177"
    }
})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def cyl(r,h,z=0):
    return Pos(0,0,z)*Cylinder(r,h,align=(Align.CENTER,Align.CENTER,Align.MIN))

coupling = cyl(7*s,30*s) + cyl(9*s,5*s) + cyl(9*s,5*s,25*s)
coupling = coupling - cyl(4*s,32*s,-s)
# A rectangular tool travels for three turns through the sleeve wall.
spiral = Helix(pitch=5*s,height=15*s,radius=5.5*s,center=(0,0,7.5*s))
profile = Plane.XZ * (Pos(5.5*s,7.5*s) * Rectangle(4*s,0.8*s))
helical_slot = sweep(profile,spiral,is_frenet=True)
coupling = coupling - helical_slot
for z in (2.5,27.5):
    coupling = coupling - Pos(0,0,z*s)*Rot(Y=-90)*Cylinder(1.3*s,12*s,align=(Align.CENTER,Align.CENTER,Align.MIN))
emit_part('coupling',coupling,color=metal)
