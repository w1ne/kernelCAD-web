// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { equivalentRemoteLoad, type RemoteLoadNode } from './remoteLoad';

const patch: RemoteLoadNode[] = [
  { id: 1, at: [-1, -1, 0] }, { id: 2, at: [1, -1, 0] },
  { id: 3, at: [1, 1, 0] }, { id: 4, at: [-1, 1, 0] },
];
type V = readonly [number, number, number];
function resultant(nodes: readonly RemoteLoadNode[], point: V, force: V, moment: V) {
  const values = equivalentRemoteLoad(nodes, point, force, moment);
  expect(values).toBeDefined();
  const actual = [0, 0, 0, 0, 0, 0];
  for (const load of values!) {
    const at = nodes.find(n => n.id === load.node)!.at;
    const r = at.map((v, i) => v - point[i]!);
    const f = load.force;
    for (let i = 0; i < 3; i++) actual[i]! += f[i]!;
    actual[3]! += r[1]! * f[2] - r[2]! * f[1];
    actual[4]! += r[2]! * f[0] - r[0]! * f[2];
    actual[5]! += r[0]! * f[1] - r[1]! * f[0];
  }
  [...force, ...moment].forEach((value, i) => expect(actual[i]).toBeCloseTo(value, 9));
  return values!;
}
describe('equivalentRemoteLoad resultant', () => {
  it('keeps zero moment about an off-patch remote force point', () => {
    resultant(patch, [0, 0, 10], [10, 0, 0], [0, 0, 0]);
  });
  it('keeps all six components of a combined remote wrench', () => {
    resultant(patch, [2, -3, 10], [4, -2, 7], [11, -13, 17]);
  });
  it('preserves the uniform force split at the patch centroid', () => {
    expect(resultant(patch, [0, 0, 0], [0, 0, 8], [0, 0, 0]))
      .toEqual(patch.map(n => ({ node: n.id, force: [0, 0, 2] })));
  });
  it('keeps a uniform split when the remote offset is parallel to force', () => {
    expect(resultant(patch, [0, 0, 10], [0, 0, 8], [0, 0, 0]))
      .toEqual(patch.map(n => ({ node: n.id, force: [0, 0, 2] })));
  });
  it('refuses a moment that a collinear patch cannot represent', () => {
    expect(equivalentRemoteLoad([
      { id: 1, at: [-1, 0, 0] }, { id: 2, at: [1, 0, 0] },
    ], [0, 0, 0], [0, 0, 0], [1, 0, 0])).toBeUndefined();
  });
});
