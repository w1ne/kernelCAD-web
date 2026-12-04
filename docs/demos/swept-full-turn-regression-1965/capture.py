#!/usr/bin/env python3
"""Capture the real positive control and known failing local regression."""
import json
from pathlib import Path
import shlex
import subprocess
import tempfile
import textwrap
from PIL import Image, ImageDraw, ImageFont

bundle = Path(__file__).resolve().parent
root = bundle.parents[2]
original = root / 'tests/unit/kinematic/checkSweptCollisionRefine.test.ts'
# Remove only the expected-failure marker to show the actual assertion failure.
with tempfile.NamedTemporaryFile(mode='w', suffix='.test.ts', prefix='swept-repro-', dir=original.parent, delete=False) as fixture:
    fixture.write(original.read_text()
                  .replace("it.fails('reports an overlapping moving pair", "it('reports an overlapping moving pair")
                  .replace("it.fails('reports the measured overlap when the full turn", "it('reports the measured overlap when the full turn")
                  .replace("it.fails('reports both full-turn endpoint overlaps in a joint tree range", "it('reports both full-turn endpoint overlaps in a joint tree range")
                  .replace("it.fails('reports a coupled moving pair", "it('reports a coupled moving pair")
                  .replace("it.fails('retains the aliased collision of a fastened follower", "it('retains the aliased collision of a fastened follower")
                  .replace("it.fails('retains the aliased moving overlap", "it('retains the aliased moving overlap"))
    replay = Path(fixture.name)
# Instrument the existing real-geometry control to capture the actual note.
replay.write_text(replay.read_text().replace(
    "expect(walk.clearNote).toContain('Pairs neither listed in overlaps nor assigned to the static interference check');",
    "console.log('CAPTURED CLEAR NOTE:', walk.clearNote);\n    expect(walk.clearNote).toContain('Pairs neither listed in overlaps nor assigned to the static interference check');",
))
try:
    command = ['npx', 'vitest', 'run', str(replay.relative_to(root)), '-t',
               'does not fail a sweep only because a fixed pair overlaps|measures overlapping bar poses at both ends|measures a fastened follower against the base|retains the aliased collision of a fastened follower|reports an overlapping moving pair|reports the measured overlap when the full turn|full-turn endpoint overlaps in a joint tree|measures a coupled bar overlap|reports a coupled moving pair|measures both the moving and fixed overlaps|retains the aliased moving overlap',
               '--reporter=verbose', '--no-color']
    result = subprocess.run(command, cwd=root, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    if (result.returncode != 1 or result.stdout.count('AssertionError: expected true to be false') != 5
            or 'AssertionError: expected [] to deeply equal' not in result.stdout or '6 passed' not in result.stdout
            or 'CAPTURED CLEAR NOTE:' not in result.stdout):
        raise SystemExit('Reproduction did not show six controls, the note and six false-clear failures.\n' + result.stdout)
    mcp_command = ['npx', 'vitest', 'run', 'tests/integration/mcp/sweptCollisionCutoff.test.ts', '-t',
                   'exposes the alias warning through verify', '--reporter=verbose', '--no-color']
    mcp = subprocess.run(mcp_command, cwd=root, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    if mcp.returncode != 0 or '1 passed' not in mcp.stdout:
        raise SystemExit('MCP control failed.\n' + mcp.stdout)
    (bundle / 'verification.txt').write_text(
        '$ python3 docs/demos/swept-full-turn-regression-1965/capture.py\n'
        '# The following Vitest command uses a temporary fixture removed after the run.\n'
        '$ ' + shlex.join(command) + '\n' + result.stdout.rstrip() + '\n'
        + '$ ' + shlex.join(mcp_command) + '\n' + mcp.stdout.rstrip() + '\n'
    )
finally:
    replay.unlink(missing_ok=True)

regular = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 25)
heading = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 32)
small = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 20)
def frame(path, title, lines):
    img = Image.new('RGB', (1280, 720), '#101a29')
    d = ImageDraw.Draw(img)
    d.text((64, 55), title, font=heading, fill='#b9e8ff')
    for i, line in enumerate(lines):
        d.text((64, 150 + 55 * i), line, font=regular, fill='#ffffff')
    d.text((64, 650), 'Local B-rep validation; no deployment or hardware claim.', font=small, fill='#a8bacb')
    img.save(path)
with tempfile.TemporaryDirectory() as tmp:
    tmp = Path(tmp)
    frame(tmp / '1.png', 'Local reproduction: sampled full rotation', [
        'A hinged bar overlaps its base at 45° and 405°.',
        'Explicit pose controls pass for direct and coupled motion.',
        'Checks cover reverse motion and a coupled two-turn drive.',
        'The same failure occurs in a revolute joint tree.',
        'A fastened follower carries a collision through the joint.',
        'A fixed clamp also overlaps: keep it in the static check.',
    ])
    # Show the actual result lines, shortened only by removing Vitest's file
    # and suite prefix. This is a rendering of captured output, not a screen
    # recording; the full unedited output is retained in verification.txt.
    results = [line.strip().split(' > ')[-1] for line in result.stdout.splitlines()
               if line.lstrip().startswith(('✓ ', '× '))]
    markers = [line.lstrip()[0] for line in result.stdout.splitlines()
               if line.lstrip().startswith(('✓ ', '× '))]
    if len(results) != 12 or markers.count('✓') != 6 or markers.count('×') != 6:
        raise SystemExit('Unexpected Vitest result lines; cannot render the reproduction.')
    for index in range(3):
        lines = [f'{marker} {name}' for marker, name in zip(markers[index * 4:(index + 1) * 4],
                                                            results[index * 4:(index + 1) * 4])]
        frame(tmp / f'{index + 2}.png', 'Captured Vitest results (local run)', lines)
    assertion = next(line for line in result.stdout.splitlines() if line.startswith('AssertionError:'))
    summary = next(line.strip() for line in result.stdout.splitlines() if '6 failed | 6 passed' in line)
    frame(tmp / '5.png', 'Captured Vitest failure', [assertion, summary,
          'The range result says clear despite measured endpoint overlaps.',
          'Issue #1965 tracks this unresolved regression.'])
    note = next(line.split('CAPTURED CLEAR NOTE: ', 1)[1] for line in result.stdout.splitlines()
                if 'CAPTURED CLEAR NOTE: ' in line)
    cutoff = note[note.index('Pairs neither'):note.index(' An overlap')]
    unknown = note[note.index('unknown positions or pairs'):note.index(' 1 pair(s)')]
    warning = note[note.index('Equal sampled poses'):]
    frame(tmp / '6.png', 'Fixed-clamp control: captured walk note',
          textwrap.wrap(cutoff, width=75) + textwrap.wrap(unknown, width=75) + [''] + textwrap.wrap(warning, width=75))
    frame(tmp / '7.png', 'Local MCP verify control', [
        'The integration test dispatches verify for the same full turn.',
        'A single-position range reports the measured bar/base contact.',
        'The full-turn range returns success but exposes the alias warning.',
        'Captured Vitest result: 1 passed.',
    ])
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-loop', '1', '-t', '5', '-i', str(tmp / '1.png'),
                    '-loop', '1', '-t', '5', '-i', str(tmp / '2.png'),
                    '-loop', '1', '-t', '5', '-i', str(tmp / '3.png'),
                    '-loop', '1', '-t', '5', '-i', str(tmp / '4.png'),
                    '-loop', '1', '-t', '5', '-i', str(tmp / '5.png'),
                    '-loop', '1', '-t', '5', '-i', str(tmp / '6.png'),
                    '-loop', '1', '-t', '5', '-i', str(tmp / '7.png'), '-filter_complex',
                    '[0:v][1:v][2:v][3:v][4:v][5:v][6:v]concat=n=7:v=1:a=0,format=yuv420p[v]', '-map', '[v]',
                    '-r', '24', '-c:v', 'libx264', '-movflags', '+faststart', str(bundle / 'demo.mp4')], check=True)
probe = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_name,width,height,pix_fmt,r_frame_rate,duration',
                        '-of', 'json', str(bundle / 'demo.mp4')], check=True, text=True, capture_output=True)
(bundle / 'video.json').write_text(json.dumps(json.loads(probe.stdout), indent=2) + '\n')
