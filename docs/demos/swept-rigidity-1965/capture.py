#!/usr/bin/env python3
"""Capture local real-geometry swept checks; render the measured outputs."""
import json
from pathlib import Path
import shlex
import subprocess
import tempfile
from PIL import Image, ImageDraw, ImageFont

bundle = Path(__file__).resolve().parent
root = bundle.parents[2]
unit = root / 'tests/unit/kinematic/checkSweptCollisionRefine.test.ts'
mcp = root / 'tests/integration/mcp/sweptCollisionCutoff.test.ts'
fixtures = []

def instrument(source, needle, replacement):
    text = source.read_text()
    if text.count(needle) != 1:
        raise SystemExit('Fixture changed; cannot instrument safely: ' + needle)
    with tempfile.NamedTemporaryFile(mode='w', suffix='.test.ts', prefix='swept-demo-', dir=source.parent, delete=False) as f:
        f.write(text.replace(needle, replacement))
        fixtures.append(Path(f.name))
    return fixtures[-1]

try:
    unit_needle = (
        "    const swept = await checkSweptCollision(arm, { joint: 'swing', range: [45, 405, 360] });\n"
        "    expect(swept.collidingPoses.map(({ pose, contacts }) => ({"
    )
    unit_fixture = instrument(unit, unit_needle, unit_needle.replace(
        "    expect(swept.collidingPoses.map",
        "    console.log('DEMO_UNIT', JSON.stringify({ ok: swept.ok, fixedPairs: swept.walks![0].fixedPairs, contacts: swept.collidingPoses }));\n"
        "    expect(swept.collidingPoses.map",
    ))
    mcp_needle = "    const sweep = await callMcpTool('verify', { ...input, range: [45, 405, 360] });"
    mcp_fixture = instrument(mcp, mcp_needle, mcp_needle + "\n    console.log('DEMO_MCP', JSON.stringify(sweep));")
    calls = [
        ['npx', 'vitest', 'run', str(unit_fixture.relative_to(root)), '-t', 'retains the aliased moving overlap while excluding the fixed overlap', '--reporter=verbose', '--no-color'],
        ['npx', 'vitest', 'run', str(mcp_fixture.relative_to(root)), '-t', 'retains full-turn contacts through verify', '--reporter=verbose', '--no-color'],
    ]
    outputs = []
    for cmd in calls:
        run = subprocess.run(cmd, cwd=root, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        if run.returncode or '1 passed' not in run.stdout:
            raise SystemExit('Local replay failed:\n' + run.stdout)
        outputs.append(run.stdout)
    evidence = {}
    for label, output in zip(['DEMO_UNIT', 'DEMO_MCP'], outputs):
        line = next(line for line in output.splitlines() if line.startswith(label + ' '))
        evidence[label] = json.loads(line[len(label) + 1:])
    a, b = evidence['DEMO_UNIT'], evidence['DEMO_MCP']
    if a['ok'] or a['fixedPairs'] != 1 or b['ok'] or [x['pose']['swing'] for x in b['collidingPoses']] != [45, 405]:
        raise SystemExit('Unexpected measured results')
    (bundle / 'verification.txt').write_text(''.join('$ ' + shlex.join(cmd) + '\n' + out.rstrip() + '\n' for cmd, out in zip(calls, outputs)))
finally:
    for fixture in fixtures:
        fixture.unlink(missing_ok=True)

heading = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 34)
body = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 27)
small = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 20)
def slide(path, title, lines):
    img = Image.new('RGB', (1280, 720), '#101a29')
    draw = ImageDraw.Draw(img)
    draw.text((64, 55), title, font=heading, fill='#b9e8ff')
    for i, line in enumerate(lines):
        draw.text((64, 150 + 55 * i), line, font=body, fill='#ffffff')
    draw.text((64, 650), 'Local B-rep validation; no deployment or hardware claim.', font=small, fill='#a8bacb')
    img.save(path)
with tempfile.TemporaryDirectory() as directory:
    tmp = Path(directory)
    slide(tmp / '1.png', 'Full-turn collision: local verify workflow', [
        "verify: check='swept-collision', joint='swing'",
        'range = [45, 405, 360] degrees',
        'The bar returns to its starting pose after one full turn.',
        'The local verifier measures both endpoint contacts.',
    ])
    hits = b['collidingPoses']
    slide(tmp / '2.png', 'Captured MCP result', [
        f"ok: {str(b['ok']).lower()}     poses sampled: {b['posesSampled']}",
        *[f"swing {row['pose']['swing']}°: {row['contacts'][0]['partA']} / {row['contacts'][0]['partB']} overlap" for row in hits],
        'Vitest: 1 passed',
    ])
    slide(tmp / '3.png', 'Captured fixed-clamp control', [
        f"ok: {str(a['ok']).lower()}     structurally fixed pairs: {a['fixedPairs']}",
        *[f"swing {row['pose']['swing']}°: " + ', '.join(c['partA'] + ' / ' + c['partB'] for c in row['contacts']) for row in a['contacts']],
        'The fixed base / clamp overlap belongs to the static check.',
        'Vitest: 1 passed',
    ])
    cmd = ['ffmpeg', '-y', '-loglevel', 'error']
    for i in range(1, 4):
        cmd += ['-loop', '1', '-t', '6', '-i', str(tmp / f'{i}.png')]
    cmd += ['-filter_complex', '[0:v][1:v][2:v]concat=n=3:v=1:a=0,format=yuv420p[v]', '-map', '[v]', '-r', '24', '-c:v', 'libx264', '-movflags', '+faststart', str(bundle / 'demo.mp4')]
    subprocess.run(cmd, check=True)
probe = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_name,width,height,pix_fmt,r_frame_rate,duration', '-of', 'json', str(bundle / 'demo.mp4')], check=True, text=True, capture_output=True)
(bundle / 'video.json').write_text(json.dumps(json.loads(probe.stdout), indent=2) + '\n')
