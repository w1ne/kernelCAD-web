// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

export type CompiledBooleanField = 'jnt_limited' | 'actuator_forcelimited';

interface CompiledFlagModel {
    readonly jnt_limited?: ArrayLike<unknown>;
    readonly actuator_forcelimited?: ArrayLike<unknown>;
}

interface ModelInspectionApi {
    mj_printModel?: (model: CompiledFlagModel, filename: string) => void;
    FS?: {
        readFile: (filename: string, options: { encoding: 'utf8' }) => string;
        unlink: (filename: string) => void;
    };
}

const SECTIONS: Record<CompiledBooleanField, string> = {
    jnt_limited: 'JOINT',
    actuator_forcelimited: 'ACTUATOR',
};
let inspectionSequence = 0;

function parsePrintedFlags(text: string, field: CompiledBooleanField, count: number): boolean[] {
    const flags: (boolean | undefined)[] = Array.from({ length: count }, () => undefined);
    const header = new RegExp(`^${SECTIONS[field]} (\\d+):\\s*$`);
    const valueLine = new RegExp(`^\\s+${field}\\s`);
    const booleanLine = new RegExp(`^\\s+${field}\\s+([01])\\s*$`);
    let itemId: number | undefined;
    for (const line of text.split(/\r?\n/)) {
        const item = header.exec(line);
        if (item !== null) {
            itemId = Number(item[1]);
            if (!Number.isSafeInteger(itemId) || itemId >= count) {
                throw new Error(`MuJoCo compiled ${field} inspection has an invalid item index`);
            }
        } else if (/^\S/.test(line)) {
            itemId = undefined;
        }
        if (!valueLine.test(line)) continue;
        const flag = booleanLine.exec(line);
        if (itemId === undefined || flag === null || flags[itemId] !== undefined) {
            throw new Error(`MuJoCo compiled ${field} inspection has an invalid or duplicate flag`);
        }
        flags[itemId] = flag[1] === '1';
    }
    if (flags.some((flag) => flag === undefined)) {
        throw new Error(`MuJoCo compiled ${field} inspection is incomplete`);
    }
    return flags as boolean[];
}

/**
 * Read actual compiler-resolved per-item flags, independently of ranges and
 * global disableflags. The caller may cache the result while its compiled model
 * remains unchanged. This function never infers flags from authored XML.
 */
export function readCompiledBooleanFlags(
    mujoco: ModelInspectionApi,
    model: CompiledFlagModel,
    field: CompiledBooleanField,
    count: number,
): boolean[] {
    if (!Object.prototype.hasOwnProperty.call(SECTIONS, field) || !Number.isSafeInteger(count) || count < 0) {
        throw new Error('MuJoCo compiled boolean inspection field or count is invalid');
    }
    if (count === 0) return [];
    let direct: ArrayLike<unknown> | undefined;
    try {
        direct = model[field];
    } catch {
        // MuJoCo 3.9's WASM binding cannot expose memory_view<bool>.
    }
    if (direct !== undefined) {
        if (direct === null || direct.length !== count) throw new Error(`MuJoCo compiled ${field} count mismatch`);
        return Array.from(direct, (flag) => {
            if (flag !== 0 && flag !== 1 && flag !== false && flag !== true) {
                throw new Error(`MuJoCo compiled ${field} flag is not boolean`);
            }
            return flag === 1 || flag === true;
        });
    }
    const fs = mujoco.FS;
    if (typeof mujoco.mj_printModel !== 'function' || fs === undefined) {
        throw new Error(`MuJoCo compiled ${field} flags are unavailable`);
    }
    const filename = `/kernelcad-compiled-flags-${++inspectionSequence}.txt`;
    try {
        // The official model dump includes compiled auto/default flags even
        // when the binding cannot expose the underlying boolean array.
        mujoco.mj_printModel(model, filename);
        return parsePrintedFlags(fs.readFile(filename, { encoding: 'utf8' }), field, count);
    } finally {
        try {
            fs.unlink(filename);
        } catch {
            // A failed native print may not have created a file.
        }
    }
}
