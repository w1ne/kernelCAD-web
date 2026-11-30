// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
declare module 'occt-import-js' {
  interface IgesArray { readonly length: number; readonly [index: number]: number }
  interface IgesResult {
    success?: boolean;
    meshes?: readonly {
      attributes?: { position?: { array?: IgesArray } };
      index?: { array?: IgesArray };
      brep_faces?: readonly unknown[];
    }[];
  }
  interface OcctImportJs {
    ReadIgesFile(bytes: Uint8Array, params: Record<string, unknown> | null): IgesResult;
  }
  const createOcctImportJs: () => Promise<OcctImportJs>;
  export default createOcctImportJs;
}
