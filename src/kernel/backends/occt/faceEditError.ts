// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
/** OCCT refused a direct face edit instead of returning a body that is not the one asked for. */
export class FaceEditError extends Error {
  readonly code:
    | 'MOVE_FACES_NOT_ALONG_NORMAL'
    | 'FACE_EDIT_NOT_PLANAR'
    | 'FACE_EDIT_FAILED'
    | 'FACE_EDIT_INCONSISTENT'
    | 'FACE_EDIT_EMPTY';
  constructor(code: FaceEditError['code'], message: string) {
    super(message);
    this.name = 'FaceEditError';
    this.code = code;
  }
}
