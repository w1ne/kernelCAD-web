# Compiled joint mechanics — 2026-11-25

This demo compiles the declared model and reads the actual MuJoCo 3.9.0 DOF parameters through `scalarJointMechanicalParameters()`. It checks exact armature, damping and friction loss on both wheel hinges after a free root. The query does not integrate the model: simulated time remains zero.

These are assumed generic shaft parameters. There is no firmware, calibration, balance, deployed behavior or hardware claim in this static metadata check.

- [Three-second workflow video](demo.mp4)
- [Final observed result](poster.png)
- [Actual compiled values and source hash](verification.json)
- [Video settings and verification](capture.json)
- [Exact input](fixture.xml)
- [Executable capture](capture-demo.ts)
- [Session API](../../guide/mechanical-session-ports.md)

For each hinge, the declared additional inertia is 0.00004 kg·m², viscous damping is 0.00001 N·m/(rad/s), and Coulomb friction loss is 0.006 N·m. The wheel body's own axial inertia remains 0.000018484375 kg·m². The native motor must hold zero mechanical parameters after these terms are transferred to the mechanical solver.

The independent real-WASM test uses different values on the two wheel hinges to detect a wrong DOF index. It also checks snapshot independence, unchanged body inertia, unchanged time/pose, and rejection after disposal.

```sh
npx tsx docs/demos/mechanical-joint-parameters-20261125/capture-demo.ts
npx vitest run src/modeling/runtime/mujocoMechanicalPorts.test.ts \
  src/modeling/runtime/mujocoSessionCore.test.ts \
  src/modeling/runtime/mujocoSession.smoke.test.ts
```
