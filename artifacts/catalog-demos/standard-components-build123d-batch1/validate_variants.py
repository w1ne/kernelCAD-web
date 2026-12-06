import sys
from pathlib import Path
sys.path.insert(0, str(Path.cwd() / 'scripts'))
from evalBuild123dCatalogAsset import Prelude

def load(name, overrides):
    path=Path('catalog/kits/standard-components')/(name+'.py')
    pre=Prelude(overrides)
    env={'__name__':'__kernelcad_catalog__','__file__':str(path),'meta':pre.meta,'param':pre.param,'presets':pre.presets,'emit_part':pre.emit_part}
    exec(compile(path.read_text(),str(path),'exec'),env)
    pre.check()
    assert all(part['shape'].is_valid for part in pre.parts)
    return {p['name']:p['shape'] for p in pre.parts}
for pattern, count in [('4-corner',4),('8-perimeter',8)]:
    p=load('base-mounting-plate',{'holePattern':pattern,'fasteners':'installed'})
    assert sum(name.startswith('mounting-bolt-') for name in p)==count
    print('base-mounting-plate',pattern,'installed',count,'bolts: valid',flush=True)
for pattern in ['4','8']:
    p=load('blind-flange',{'boltCount':pattern,'fasteners':'installed'})
    assert sum(name.startswith('flange-bolt-') for name in p)==int(pattern)
    print('blind-flange',pattern,'installed',pattern,'bolts: valid',flush=True)
for size in ['compact','standard','large']:
    for dia in ['4','6','8']:
        p=load('cable-gland',{'size':size,'cableDiameter':dia})
        cable=p['jacketed-cable']; bb=cable.bounding_box()
        assert abs(bb.size.X-int(dia)) < 0.00001
        print('cable-gland',size,dia,'mm cable: valid',flush=True)
