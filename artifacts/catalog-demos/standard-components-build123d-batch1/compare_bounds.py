"""Compare catalog-reported default envelopes to the migration base commit."""
import json
from pathlib import Path
import subprocess

base = 'bbd7f6212'
root = Path(__file__).resolve().parent
index = json.loads(subprocess.check_output(['git', 'show', f'{base}:catalog/index.json']))
rows = {asset['id']: asset for asset in index['assets']}
for path in sorted(root.glob('*.txt')):
    try:
        result = json.loads(path.read_text().splitlines()[0])
    except (ValueError, IndexError):
        continue
    old = rows[result['id']]['stats']['sizeM']
    new = result['sizeM']
    delta = [round((b-a)*1000, 3) for a,b in zip(old,new)]
    print(result['id'], 'old', old, 'new', new, 'delta-mm', delta)
    assert delta == [0,0,0]
