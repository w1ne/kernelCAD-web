from build123d import *

meta(
    name="drawer-slide-channel",
    license="CC0-1.0",
    title="Drawer slide channel",
    description="Nested low-poly slide rails with C-channel lips for a telescoping drawer track Knobs: model size, steel, stainless steel.",
    tags=["drawer slide","slide rail","channel rail","hardware"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=340,
)
size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
steel = param("steel", "#85929a", label="Steel")
stainless = param("stainless", "#b8c1c6", label="Stainless steel")
presets({"dark":{"steel":"#3e484e","stainless":"#7d8a91"},"brass":{"steel":"#646f75","stainless":"#b38b52"},"weathered":{"steel":"#665b4d","stainless":"#8b8275"}})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def block(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.MIN, Align.MIN, Align.MIN))

for name, dimensions, color in [
    ("outer-web", (-60, -15, 0, 120, 30, 4), steel),
    ("outer-left", (-60, -15, 4, 120, 4, 12), steel),
    ("outer-right", (-60, 11, 4, 120, 4, 12), steel),
    ("inner-web", (-45, -8, 8, 90, 16, 4), stainless),
    ("inner-lip", (-45, -8, 12, 90, 4, 8), stainless),
]:
    emit_part(name, block(*(value * s for value in dimensions)), color=color)
