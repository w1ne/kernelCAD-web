// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import * as replicad from 'replicad';
import type { SceneBackend } from '../sceneBackend';
import { deleteReplicadShape } from './occtDispose';
import { OcctBackend } from './occtBackend';
import { releaseWorldFrameParts, sceneToWorldFrameParts } from './sceneToWorldFrame';

/** Serialize a Scene as one native OCCT compound in world coordinates. */
export function exportSceneToBREP(scene: SceneBackend): Uint8Array {
  const worldParts = sceneToWorldFrameParts(scene);
  const clones: replicad.AnyShape[] = [];
  let compound: OcctBackend | undefined;
  try {
    if (worldParts.length === 1) return worldParts[0]!.shape.exportBREP();
    for (const part of worldParts) clones.push(part.shape.getReplicadShape().clone());
    const wrapped = replicad.makeCompound(clones) as replicad.Shape3D;
    clones.length = 0; // makeCompound consumes each supplied wrapper
    compound = new OcctBackend(wrapped);
    return compound.exportBREP();
  } finally {
    for (const clone of clones) deleteReplicadShape(clone);
    compound?.dispose();
    releaseWorldFrameParts(worldParts);
  }
}
