// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

interface JointLimitModel {
    readonly jnt_limited?: ArrayLike<unknown>;
}

interface ModelInspectionApi {
    mj_printModel?: (model: JointLimitModel, filename: string) => void;
    FS?: {
        readFile: (filename: string, options: { encoding: 'utf8' }) => string;
        unlink: (filename: string) => void;
    };
}

let inspectionSequence = 0;

function parsePrintedJointLimits(text: string, jointCount: number): boolean[] {
    const flags: (boolean | undefined)[] = Array.from({ length: jointCount }, () => undefined);
    let jointId: number | undefined;
    for (const line of text.split(/\r?\n/)) {
        const joint = /^JOINT (\d+):\s*$/.exec(line);
        if (joint !== null) {
            jointId = Number(joint[1]);
            if (!Number.isSafeInteger(jointId) || jointId >= jointCount) {
                throw new Error('MuJoCo compiled joint limit inspection has an invalid joint index');
            }
        } else if (/^\S/.test(line)) {
            jointId = undefined;
        }
        if (!/^\s+jnt_limited\s/.test(line)) continue;
        const flag = /^\s+jnt_limited\s+([01])\s*$/.exec(line);
        if (jointId === undefined || flag === null || flags[jointId] !== undefined) {
            throw new Error('MuJoCo compiled joint limit inspection has an invalid or duplicate flag');
        }
        flags[jointId] = flag[1] === '1';
    }
    if (flags.some((flag) => flag === undefined)) {
        throw new Error('MuJoCo compiled joint limit inspection is incomplete');
    }
    return flags as boolean[];
}

/** Read the compiled per-joint flag, independently of ranges and global disableflags. */
export function readCompiledJointLimitFlags(
    mujoco: ModelInspectionApi,
    model: JointLimitModel,
    jointCount: number,
): boolean[] {
    if (jointCount === 0) return [];
    let direct: ArrayLike<unknown> | undefined;
    try {
        direct = model.jnt_limited;
    } catch {
        // MuJoCo 3.9's WASM binding cannot expose memory_view<bool>.
    }
    if (direct !== undefined) {
        if (direct.length !== jointCount) throw new Error('MuJoCo compiled joint limit count mismatch');
        return Array.from(direct, (flag) => {
            if (flag !== 0 && flag !== 1 && flag !== false && flag !== true) {
                throw new Error('MuJoCo compiled joint limit flag is not boolean');
            }
            return flag === 1 || flag === true;
        });
    }
    const fs = mujoco.FS;
    if (typeof mujoco.mj_printModel !== 'function' || fs === undefined) {
        throw new Error('MuJoCo compiled joint limit flags are unavailable');
    }
    const filename = `/kernelcad-joint-limits-${++inspectionSequence}.txt`;
    try {
        // This official inspection API reads mjModel, including compiler-resolved
        // auto/default flags. Do not infer the result from authored XML or range.
        mujoco.mj_printModel(model, filename);
        return parsePrintedJointLimits(fs.readFile(filename, { encoding: 'utf8' }), jointCount);
    } finally {
        try {
            fs.unlink(filename);
        } catch {
            // A failed native print may not have created a file.
        }
    }
}
