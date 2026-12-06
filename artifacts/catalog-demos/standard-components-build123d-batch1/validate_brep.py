import sys
from pathlib import Path
sys.path.insert(0, str(Path.cwd() / 'scripts'))
from evalBuild123dCatalogAsset import Prelude
ids='angle-bracket base-mounting-plate beam-coupling blind-flange bulkhead-adapter cable-clamp cable-gland caster-wheel clevis-pin din-rail-end-stop din-rail-terminal-block din-rail door-hinge'.split()
for asset in ids:
    path=Path('catalog/kits/standard-components')/(asset+'.py')
    p=Prelude({})
    ns={'__name__':'__kernelcad_catalog__','__file__':str(path),'meta':p.meta,'param':p.param,'presets':p.presets,'emit_part':p.emit_part}
    exec(compile(path.read_text(),str(path),'exec'),ns)
    invalid=[part['name'] for part in p.parts if not part['shape'].is_valid]
    print(asset, 'valid' if not invalid else 'INVALID '+str(invalid),flush=True)
    if invalid: sys.exit(1)
