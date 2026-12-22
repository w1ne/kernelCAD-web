# Panel cable gland with a selectable cable opening, compression cap, rubber
from build123d import *
from math import sin, cos, pi

meta(
    name="cable-gland",
    license="CC0-1.0",
    title="Cable gland",
    description="Panel cable gland with a selectable nominal 4, 6, or 8 mm cable diameter that stays fixed across housing sizes, molded polymer body, six-flat stainless compression cap, rubber seal and jacketed cable stub. Material controls: engineering polymer, stainless steel, sealing rubber and cable PVC. Includes industrial, highVisibility and marine presets.",
    tags=["cable gland","cord grip","panel fitting","electrical"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=900,
)

size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
cableDiameter = param("cableDiameter", "6", choices=["4","6","8"], label="Cable diameter (mm)")
polymer = param("polymer", "#e06a31", label="Engineering polymer")
stainless = param("stainless", "#b7c1c5", label="Stainless steel")
rubber = param("rubber", "#292e30", label="Sealing rubber")
cablePvc = param("cablePvc", "#24516b", label="Cable PVC")
presets({
    "industrial": {
        "polymer": "#68777b",
        "stainless": "#b7c1c5",
        "rubber": "#292e30",
        "cablePvc": "#343a40"
    },
    "highVisibility": {
        "polymer": "#e06a31",
        "stainless": "#d0d6d8",
        "rubber": "#25292b",
        "cablePvc": "#e3a62f"
    },
    "marine": {
        "polymer": "#276b77",
        "stainless": "#aebbc0",
        "rubber": "#23292b",
        "cablePvc": "#343a40"
    }
})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def cyl(r,h,z=0):
    return Pos(0,0,z)*Cylinder(r,h,align=(Align.CENTER,Align.CENTER,Align.MIN))

cable_radius = int(cableDiameter)/2
bore_radius = cable_radius + 1.5*s
body = cyl(12*s,22*s)-cyl(bore_radius,24*s,-s)
for z in (6,10,14,18):
    rib = cyl(12.8*s,1.4*s,z*s)-cyl(11.5*s,1.8*s,(z-0.2)*s)
    body = body + rib
emit_part('molded-barrel',body,color=polymer)
emit_part('mounting-flange',cyl(20*s,4*s)-cyl(bore_radius,6*s,-s),color=polymer)
cap = extrude(RegularPolygon(15.5*s,6),amount=7*s)-cyl(bore_radius,9*s,-s)
emit_part('stainless-compression-cap',Pos(0,0,22*s)*cap,color=stainless)
emit_part('rubber-cable-seal',cyl(10.8*s,5*s,29*s)-cyl(cable_radius,7*s,28*s),color=rubber)
emit_part('jacketed-cable',cyl(cable_radius,16*s,31*s),color=cablePvc)
