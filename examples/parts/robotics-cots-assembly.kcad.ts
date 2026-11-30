// Robotics COTS parametric standard elements assembly.
// Combines motor bracket, flanged hub, drive wheel, support ball caster,
// hex standoff, and battery holder into a verified mobile-robot base module.

const bracket = await lib.standard.motorBracket({ size: 'NEMA17' });
const hub = await lib.standard.flangedHub({ size: '4mm' });
const wheel = await lib.standard.robotWheel({ size: 'TT-65x24' });
const caster = await lib.standard.ballCaster({ size: 'pololu-3-8' });
const standoff = await lib.standard.hexStandoff({ size: 'M3-FF', lengthMm: 25 });
const battery = await lib.standard.batteryHolder({ size: '18650-2S' });

const robot = assembly('robotics-cots-module');
robot.part('bracket', bracket.rotate([0, 1, 0], 90));
robot.part('hub', hub.translate(0, 0, 40));
robot.part('wheel', wheel.translate(0, 0, 70));
robot.part('caster', caster.translate(60, 0, -10));
robot.part('standoff', standoff.translate(-40, 20, 10));
robot.part('battery', battery.translate(-20, -50, 0));

robot.virtualJoint('world-base', { type: 'fixed', parentFrame: 'world', childLink: 'bracket' });

return robot.solvedModel({});
