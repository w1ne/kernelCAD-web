from build123d import *

meta(
    name="demo-crate",
    license="CC0-1.0",
    title="Demo crate",
    description="Crate with a lid and a round knob; size and colours are knobs.",
    tags=["crate", "box"],
    kit="demo-kit",
    category="prop",
    compat=["outdoor"],
    triangle_budget=300,
)
body_color = param("body", "#8a5a33", label="Body")
lid_color = param("lid", "#c9a36b", label="Lid")
size = param("size", "medium", choices=["small", "medium", "large"], label="Size")
presets({"painted": {"body": "#2f6f8f", "size": "large"}})

side = {"small": 300.0, "medium": 500.0, "large": 800.0}[size]
emit_part("body", Box(side, side, side * 0.8, align=(Align.CENTER, Align.CENTER, Align.MIN)), color=body_color)
with BuildPart() as lid:
    with Locations((0, 0, side * 0.8)):
        Box(side * 1.05, side * 1.05, 30, align=(Align.CENTER, Align.CENTER, Align.MIN))
emit_part("lid", lid, color=lid_color)
emit_part("knob", Cylinder(40, 50, align=(Align.CENTER, Align.CENTER, Align.MIN)).moved(Location((0, 0, side * 0.8 + 30))), color=body_color)
