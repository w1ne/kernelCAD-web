import json, pathlib, sys, traceback
sys.path.insert(0, 'scripts')
from evalBuild123dCatalogAsset import Prelude, build_glb
root = pathlib.Path('catalog/kits/electronics')
failed = False
for source in sorted(root.glob('*.py')):
    code = compile(source.read_text(), str(source), 'exec')
    def evaluate(overrides):
        p = Prelude(overrides)
        ns = {'__name__': '__kernelcad_catalog__', '__file__': str(source), 'meta': p.meta,
              'param': p.param, 'presets': p.presets, 'emit_part': p.emit_part}
        exec(code, ns)
        p.check()
        for part in p.parts:
            if not part['shape'].is_valid or not part['shape'].solids():
                raise ValueError(f"invalid solid {part['name']}")
        _, stats, _ = build_glb(p.parts)
        if abs(stats['minUpM']) > 1e-6:
            raise ValueError(f"not grounded: {stats['minUpM']}")
        if stats['triangles'] > p.meta_value['triangleBudget']:
            raise ValueError(f"{stats['triangles']} > budget {p.meta_value['triangleBudget']}")
        return p, stats
    try:
        p, _ = evaluate({})
        for param in p.params.values():
            if param['type'] == 'choice':
                for choice in param['choices']:
                    _, stats = evaluate({param['name']: choice})
                    print(source.stem, param['name'], choice, stats['triangles'], flush=True)
        for name, overrides in p.preset_table.items():
            _, stats = evaluate(overrides)
            print(source.stem, 'preset', name, stats['triangles'], flush=True)
    except Exception as exc:
        failed = True
        print('FAIL', source.stem, type(exc).__name__, str(exc), flush=True)
        traceback.print_exc()
sys.exit(1 if failed else 0)
