// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { readCompiledBooleanFlags } from './mujocoCompiledFlags';

/** Read the compiled per-joint flag, independently of ranges and global disableflags. */
export function readCompiledJointLimitFlags(
    mujoco: Parameters<typeof readCompiledBooleanFlags>[0],
    model: Parameters<typeof readCompiledBooleanFlags>[1],
    jointCount: number,
): boolean[] {
    return readCompiledBooleanFlags(mujoco, model, 'jnt_limited', jointCount);
}
