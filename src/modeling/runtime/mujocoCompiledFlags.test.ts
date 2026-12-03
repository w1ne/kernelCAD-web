// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { readCompiledBooleanFlags } from './mujocoCompiledFlags';

const NAMES = ['off', 'on', 'automatic', 'inherited'];
function actuatorXml(disabled = false): string {
    return `<mujoco><compiler angle="radian"/>
      <option gravity="0 0 0">${disabled ? '<flag actuation="disable"/>' : ''}</option>
      <default><default class="no_force_limit"><motor forcelimited="false"/></default></default>
      <worldbody>${NAMES.map((name, i) => `<body name="${name}" pos="${i} 0 0">
        <joint name="${name}"/><geom type="sphere" size=".1" mass="1"/></body>`).join('')}</worldbody>
      <actuator>${NAMES.map((name, i) => `<motor name="${name}" joint="${name}" forcerange="-.1 .1"
        ${['forcelimited="false"', 'forcelimited="true"', '', 'class="no_force_limit"'][i]}/>`).join('')}</actuator>
    </mujoco>`;
}

describe('compiled MuJoCo boolean flags (real WASM)', () => {
    let mujoco: any;
    beforeAll(async () => {
        const directory = dirname(createRequire(import.meta.url).resolve('@mujoco/mujoco'));
        const specifier = '@mujoco/mujoco';
        mujoco = await (await import(specifier)).default({
            wasmBinary: await readFile(join(directory, 'mujoco.wasm')),
            print: () => undefined, printErr: () => undefined,
        });
    });

    it.each([false, true])('reads force-limit flags independently of global actuation disable=%s', (disabled) => {
        const model = mujoco.MjModel.from_xml_string(actuatorXml(disabled));
        const data = new mujoco.MjData(model);
        try {
            expect(readCompiledBooleanFlags(mujoco, model, 'actuator_forcelimited', Number(model.nu)))
                .toEqual([false, true, true, false]);
            expect(Array.from(model.actuator_forcerange)).toEqual([-.1, .1, -.1, .1, -.1, .1, -.1, .1]);
            data.ctrl.set([1, 1, 1, 1]);
            mujoco.mj_forward(model, data);
            expect(Array.from(data.actuator_force)).toEqual(disabled ? [0, 0, 0, 0] : [1, .1, .1, 1]);
        } finally {
            data.delete();
            model.delete();
        }
    });

    it.each(['NaN', 'Infinity', 'unknown', '2'])('rejects invalid compiled actuator flag %s and removes its file', (badFlag) => {
        const model = mujoco.MjModel.from_xml_string(actuatorXml());
        let filename = '';
        try {
            const api = {
                FS: mujoco.FS,
                mj_printModel: (_model: unknown, path: string) => {
                    filename = path;
                    mujoco.mj_printModel(model, path);
                    const text = mujoco.FS.readFile(path, { encoding: 'utf8' }) as string;
                    mujoco.FS.writeFile(path, text.replace(/(actuator_forcelimited\s+)[01]/, `$1${badFlag}`));
                },
            };
            const opaque = { get actuator_forcelimited(): never { throw new Error('bool view unavailable'); } };
            expect(() => readCompiledBooleanFlags(api, opaque, 'actuator_forcelimited', 4)).toThrow(/invalid/);
            expect(filename).not.toBe('');
            expect(mujoco.FS.analyzePath(filename).exists).toBe(false);
        } finally {
            model.delete();
        }
    });

    it.each(['missing', 'duplicate', 'invalid index'])('rejects %s actuator records in the official dump', (mode) => {
        const model = mujoco.MjModel.from_xml_string(actuatorXml());
        let filename = '';
        try {
            const api = {
                FS: mujoco.FS,
                mj_printModel: (_model: unknown, path: string) => {
                    filename = path;
                    mujoco.mj_printModel(model, path);
                    const text = mujoco.FS.readFile(path, { encoding: 'utf8' }) as string;
                    const altered = mode === 'missing' ? text.replace(/^\s+actuator_forcelimited\s+[01]\s*$/m, '')
                        : text.replace('ACTUATOR 1:', mode === 'duplicate' ? 'ACTUATOR 0:' : 'ACTUATOR 4:');
                    mujoco.FS.writeFile(path, altered);
                },
            };
            const opaque = { get actuator_forcelimited(): never { throw new Error('bool view unavailable'); } };
            expect(() => readCompiledBooleanFlags(api, opaque, 'actuator_forcelimited', 4)).toThrow(/incomplete|invalid|duplicate/);
            expect(mujoco.FS.analyzePath(filename).exists).toBe(false);
        } finally {
            model.delete();
        }
    });

    it('validates a supported direct compiled actuator view without printing', () => {
        expect(readCompiledBooleanFlags({}, { actuator_forcelimited: [0, true, 1, false] }, 'actuator_forcelimited', 4))
            .toEqual([false, true, true, false]);
        expect(() => readCompiledBooleanFlags({}, { actuator_forcelimited: [NaN] }, 'actuator_forcelimited', 1)).toThrow(/not boolean/);
        expect(() => readCompiledBooleanFlags({}, { actuator_forcelimited: [1] }, 'actuator_forcelimited', 2)).toThrow(/count mismatch/);
        expect(readCompiledBooleanFlags({}, {}, 'actuator_forcelimited', 0)).toEqual([]);
        expect(() => readCompiledBooleanFlags({}, {}, 'actuator_forcelimited', -1)).toThrow(/invalid/);
    });
});
