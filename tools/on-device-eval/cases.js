// Test cases for the basic mode with the real Gemini Nano (run in Chrome on a computer that has it; see README.md).
// A first request is scored by the values iCalPad computes from the worksheet it builds: every expected quantity
// must appear (any name, same dimension, within 0.5 %). A follow-up is scored by the whole form afterwards.
//
// DEV: the cases the code rules may be tuned on.
// HELD_A: written with DEV, before the first real run, and never used to tune anything.
// HELD_B: written after the tuning (see RESULTS.md), to measure on messages nobody tuned for.
(function (root) {
const I = (type, o) => Object.assign({ type, name: '', value: 0, unit: '', expr: '', text: '', label: '' }, o);
const START = {
  BEAM: { kind: 'worksheet', title: 'Beam', items: [I('heading', { text: 'Simply supported beam' }),
    I('given', { name: 'w', value: 12, unit: 'kN/m', label: 'uniform load' }), I('given', { name: 'L', value: 6, unit: 'm', label: 'span' }),
    I('given', { name: 'E', value: 200, unit: 'GPa', label: 'elastic modulus' }), I('given', { name: 'I', value: 8e7, unit: 'mm^4', label: 'second moment of area' }),
    I('formula', { name: 'M_max', expr: 'w*L^2/8', label: 'largest moment' }), I('result', { expr: 'M_max', unit: 'kN*m' }),
    I('formula', { name: 'delta', expr: '5*w*L^4/(384*E*I)', label: 'midspan deflection' }), I('result', { expr: 'delta', unit: 'mm' }),
    I('check', { expr: 'delta <= L/360' })] },
  PROJ: { kind: 'worksheet', title: 'Projectile', items: [I('given', { name: 'v0', value: 20, unit: 'm/s', label: 'launch speed' }), I('given', { name: 'theta', value: 35, unit: 'deg', label: 'launch angle' }),
    I('given', { name: 'g', value: 9.81, unit: 'm/s^2', label: 'gravity' }), I('formula', { name: 'R', expr: 'v0^2*sin(2*theta)/g', label: 'range' }), I('result', { expr: 'R', unit: 'm' }),
    I('formula', { name: 'H', expr: 'v0^2*sin(theta)^2/(2*g)', label: 'maximum height' }), I('result', { expr: 'H', unit: 'm' })] },
  CIRCLE: { kind: 'worksheet', title: 'Circle', items: [I('given', { name: 'r', value: 5, unit: 'cm', label: 'radius' }), I('formula', { name: 'A', expr: 'pi*r^2', label: 'area' }), I('result', { expr: 'A', unit: 'cm^2' }),
    I('formula', { name: 'C', expr: '2*pi*r', label: 'circumference' }), I('result', { expr: 'C', unit: 'cm' })] },
  ROD: { kind: 'worksheet', title: 'Rod', items: [I('given', { name: 'd', value: 20, unit: 'mm', label: 'rod diameter' }), I('given', { name: 'P', value: 50, unit: 'kN', label: 'tension load' }),
    I('formula', { name: 'A', expr: 'pi*d^2/4', label: 'cross-section area' }), I('formula', { name: 'sigma', expr: 'P/A', label: 'tensile stress' }), I('result', { expr: 'sigma', unit: 'MPa' })] },
};
const v = (value, unit) => ({ value, unit });
// first: { id, text, image?, expect: [values] | 'not_supported', check?: 'OK' | 'NG', roots?: [numbers] }
const DEV_FIRST = [
  { id: 'T1 beam M, deflection, check', text: 'Simply supported beam: w = 12 kN/m, span L = 6 m, E = 200 GPa, I = 8.0 x 10^7 mm^4. Find M_max = wL^2/8 and the midspan deflection 5wL^4/(384EI), and check it against L/360.', expect: [v(54, 'kN*m'), v(12.6562, 'mm')], check: 'OK' },
  { id: 'T2 20 ft beam, 2 kip/ft', text: 'A 20 ft simply supported beam carries 2 kip/ft. Find the maximum moment.', expect: [v(100, 'kip*ft')] },
  { id: 'T3 rectangle', text: 'Area and perimeter of a rectangle 300 mm by 500 mm.', expect: [v(150000, 'mm^2'), v(1600, 'mm')] },
  { id: 'T4 quadratic', text: 'Solve x^2 - 5x + 6 = 0.', roots: [2, 3], expect: [] },
  { id: 'T5 average speed', text: 'A car travels 150 km in 1.5 hours. What is its average speed?', expect: [v(100, 'km/hr')] },
  { id: 'T6 rod stress', text: 'Stress in a steel rod of 20 mm diameter carrying 50 kN in tension.', expect: [v(159.155, 'MPa')] },
  { id: 'T7 psi to kPa', text: 'Convert 25 psi to kPa.', expect: [v(172.369, 'kPa')] },
  { id: 'T8 potential energy', text: 'Potential energy of a 5 kg mass lifted 3 m.', expect: [v(147.1, 'J')] },
  { id: 'T9 cantilever moment', text: 'Cantilever 3 m long with 10 kN at the tip. Find the fixed-end moment.', expect: [v(30, 'kN*m')] },
  { id: 'T10 water pressure', text: 'Pressure at 10 m depth in water (density 1000 kg/m^3).', expect: [v(98.07, 'kPa')] },
  { id: 'T11 kinetic energy', text: 'Kinetic energy of a 1500 kg car at 72 km/h.', expect: [v(300, 'kJ')] },
  { id: 'T12 Ohm current', text: 'Current through a 220 ohm resistor at 5 V.', expect: [v(22.7273, 'mA')] },
  { id: 'T13 rectangle I', text: 'Moment of inertia of a 200 mm wide by 400 mm deep rectangle about its centroid, b h^3/12.', expect: [v(1.066667e9, 'mm^4')] },
  { id: 'T14 essay (out of scope)', text: 'Write an essay about bridges.', expect: 'not_supported' },
  { id: 'H1 beam sketch', image: 'beam', text: '', expect: [v(46.875, 'kN*m')] },
  { id: 'H2 projectile sketch', image: 'proj', text: '', expect: [v(38.3157, 'm')] },
  { id: 'H3 circle sketch', image: 'circle', text: '', expect: [v(11309.7, 'mm^2')] },
  { id: 'H4 Ohm sketch', image: 'ohm', text: '', expect: [v(3, 'amp'), v(36, 'W')] },
  { id: 'H5 buckling sketch', image: 'column', text: '', expect: [v(1754.6, 'kN')] },
  { id: 'H6 kinetic energy sketch', image: 'ke', text: '', expect: [v(375, 'kJ')] },
];
// follow: { id, start, msg, givens: { name: [value, unit] } (the whole set afterwards), formulas?: [names], checks?: n, result?: [expr, unit] }
const B = { w: [12, 'kN/m'], L: [6, 'm'], E: [200, 'GPa'], I: [8e7, 'mm^4'] }, BF = ['M_max', 'delta'];
const P = { v0: [20, 'm/s'], theta: [35, 'deg'], g: [9.81, 'm/s^2'] }, PF = ['R', 'H'];
const R = { d: [20, 'mm'], P: [50, 'kN'] }, RF = ['A', 'sigma'];
const DEV_FOLLOW = [
  { id: 'F1 span 8 m', start: 'BEAM', msg: 'Make the span 8 m', givens: { ...B, L: [8, 'm'] }, formulas: BF, checks: 1 },
  { id: 'F2 load 20 kN/m', start: 'BEAM', msg: 'Change the load to 20 kN/m', givens: { ...B, w: [20, 'kN/m'] }, formulas: BF, checks: 1 },
  { id: 'F3 E = 210 GPa', start: 'BEAM', msg: 'Use E = 210 GPa', givens: { ...B, E: [210, 'GPa'] }, formulas: BF, checks: 1 },
  { id: 'F4 I to 1.2e8', start: 'BEAM', msg: 'Set I to 1.2e8 mm^4', givens: { ...B, I: [1.2e8, 'mm^4'] }, formulas: BF, checks: 1 },
  { id: 'F5 L = 25 ft', start: 'BEAM', msg: 'L = 25 ft', givens: { ...B, L: [25, 'ft'] }, formulas: BF, checks: 1 },
  { id: 'F6 remove the check', start: 'BEAM', msg: 'Remove the deflection check', givens: B, formulas: BF, checks: 0 },
  { id: 'F7 rename L', start: 'BEAM', msg: 'Rename L to L_span', givens: { w: B.w, L_span: B.L, E: B.E, I: B.I }, formulas: BF, checks: 1 },
  { id: 'F8 add end shear', start: 'BEAM', msg: 'Also show the end shear V = wL/2', givens: B, formulas: [...BF, 'V'], checks: 1 },
  { id: 'F9 double the load', start: 'BEAM', msg: 'Double the load', givens: { ...B, w: [24, 'kN/m'] }, formulas: BF, checks: 1 },
  { id: 'F10 two values', start: 'BEAM', msg: 'Make w 15 kN/m and L 7 m', givens: { ...B, w: [15, 'kN/m'], L: [7, 'm'] }, formulas: BF, checks: 1 },
  { id: 'F11 g = 9.80665', start: 'PROJ', msg: 'Use g = 9.80665 m/s^2', givens: { ...P, g: [9.80665, 'm/s^2'] }, formulas: PF },
  { id: 'F12 angle 45 deg', start: 'PROJ', msg: 'Make the launch angle 45 deg', givens: { ...P, theta: [45, 'deg'] }, formulas: PF },
  { id: 'F13 speed 30 m/s', start: 'PROJ', msg: 'Change the speed to 30 m/s', givens: { ...P, v0: [30, 'm/s'] }, formulas: PF },
  { id: 'F14 range in ft', start: 'PROJ', msg: 'Show the range in ft', givens: P, formulas: PF, result: ['R', 'ft'] },
  { id: 'F15 radius 8 cm', start: 'CIRCLE', msg: 'Make the radius 8 cm', givens: { r: [8, 'cm'] }, formulas: ['A', 'C'] },
  { id: 'F16 r = 0.1 m', start: 'CIRCLE', msg: 'r = 0.1 m', givens: { r: [0.1, 'm'] }, formulas: ['A', 'C'] },
  { id: 'F17 load 75 kN', start: 'ROD', msg: 'Increase the load to 75 kN', givens: { ...R, P: [75, 'kN'] }, formulas: RF },
  { id: 'F18 diameter 25 mm', start: 'ROD', msg: 'Make the rod 25 mm in diameter', givens: { ...R, d: [25, 'mm'] }, formulas: RF },
  { id: 'F19 add a stress check', start: 'ROD', msg: 'Add a check that sigma <= 250 MPa', givens: R, formulas: RF, checks: 1 },
  { id: 'F20 sigma in ksi', start: 'ROD', msg: 'Show sigma in ksi', givens: R, formulas: RF, result: ['sigma', 'ksi'] },
];
const HELD_A_FIRST = [
  { id: 'A1 cable stress', text: 'A steel cable 6 mm in diameter carries 2.5 kN. What is the tensile stress?', expect: [v(88.4194, 'MPa')] },
  { id: 'A2 cylinder volume', text: 'Find the volume of a cylinder with radius 0.5 m and height 2 m.', expect: [v(1.5708, 'm^3')] },
  { id: 'A3 heater energy', text: 'A 2 kW heater runs for 3 hours. How much energy does it use in kWh?', expect: [v(6, 'kWh')] },
  { id: 'A4 midspan point load', text: 'Simply supported beam, 4 m span, point load 20 kN at midspan. Find the maximum moment PL/4.', expect: [v(20, 'kN*m')] },
  { id: 'A5 travel time', text: 'How long does it take to travel 42 km at 12 km/hr?', expect: [v(3.5, 'hr')] },
  { id: 'A6 linear equation', text: 'Solve 2x + 7 = 19 for x.', roots: [6], expect: [] },
  { id: 'A7 weight', text: 'Weight of a 75 kg person.', expect: [v(735.5, 'N')] },
  { id: 'A8 free-body diagram (out of scope)', text: 'Draw a free-body diagram of the beam.', expect: 'not_supported' },
];
const HELD_A_FOLLOW = [
  { id: 'AF1 diameter 16 mm', start: 'ROD', msg: 'Change the diameter to 16 mm', givens: { ...R, d: [16, 'mm'] }, formulas: RF },
  { id: 'AF2 P = 30 kN', start: 'ROD', msg: 'P = 30 kN', givens: { ...R, P: [30, 'kN'] }, formulas: RF },
  { id: 'AF3 aluminum E', start: 'BEAM', msg: 'Make E 70 GPa (aluminum)', givens: { ...B, E: [70, 'GPa'] }, formulas: BF, checks: 1 },
  { id: 'AF4 remove the check', start: 'BEAM', msg: 'Remove the check', givens: B, formulas: BF, checks: 0 },
  { id: 'AF5 angle 60 degrees', start: 'PROJ', msg: 'Make the angle 60 degrees', givens: { ...P, theta: [60, 'deg'] }, formulas: PF },
  { id: 'AF6 speed and g', start: 'PROJ', msg: 'Set the launch speed to 15 m/s and g to 9.8 m/s^2', givens: { ...P, v0: [15, 'm/s'], g: [9.8, 'm/s^2'] }, formulas: PF },
  { id: 'AF7 make it 10 cm', start: 'CIRCLE', msg: 'Make it 10 cm', givens: { r: [10, 'cm'] }, formulas: ['A', 'C'] },
  { id: 'AF8 halve the span', start: 'BEAM', msg: 'Halve the span', givens: { ...B, L: [3, 'm'] }, formulas: BF, checks: 1 },
];
// Written after the rules were tuned on DEV (round 2), before HELD_B was ever run.
const HELD_B_FIRST = [
  { id: 'B1 bar elongation', text: 'A 3 m long steel bar (E = 200 GPa) with a 100 mm^2 cross-section carries 15 kN. How much does it stretch?', expect: [v(2.25, 'mm')] },
  { id: 'B2 hoop stress', text: 'What is the hoop stress in a pipe with internal pressure 2 MPa, diameter 500 mm and wall thickness 10 mm? Use p d / (2 t).', expect: [v(50, 'MPa')] },
  { id: 'B3 pump power', text: 'A pump lifts water 25 m at 0.02 m^3/s. Find the power, rho g Q H, with rho = 1000 kg/m^3.', expect: [v(4905, 'W')] },
  { id: 'B4 natural frequency', text: 'Find the natural frequency sqrt(k/m)/(2 pi) of a mass of 10 kg on a spring with k = 4000 N/m.', expect: [v(3.18310, 'Hz')] },
  { id: 'B5 mph to m/s', text: 'Convert 60 mph to m/s.', expect: [v(26.8224, 'm/s')] },
  { id: 'B6 quadratic', text: 'Solve 3x^2 - 12 = 0.', roots: [2, -2], expect: [] },
  { id: 'B7 section modulus', text: 'Section modulus of a 150 mm by 300 mm rectangle, b h^2 / 6.', expect: [v(2.25e6, 'mm^3')] },
  { id: 'B8 translate (out of scope)', text: 'Translate this worksheet into French.', expect: 'not_supported' },
];
const HELD_B_FOLLOW = [
  { id: 'BF1 w to 18', start: 'BEAM', msg: 'Change w to 18 kN/m', givens: { ...B, w: [18, 'kN/m'] }, formulas: BF, checks: 1 },
  { id: 'BF2 7.5 m long', start: 'BEAM', msg: 'Make the beam 7.5 m long', givens: { ...B, L: [7.5, 'm'] }, formulas: BF, checks: 1 },
  { id: 'BF3 E should be 205', start: 'BEAM', msg: 'E should be 205 GPa', givens: { ...B, E: [205, 'GPa'] }, formulas: BF, checks: 1 },
  { id: 'BF4 speed up by 5', start: 'PROJ', msg: 'Increase the launch speed by 5 m/s', givens: { ...P, v0: [25, 'm/s'] }, formulas: PF },
  { id: 'BF5 remove the height', start: 'PROJ', msg: 'Remove the maximum height', givens: P, formulas: ['R'] },
  { id: 'BF6 0.75 in diameter', start: 'ROD', msg: 'Make the diameter 0.75 in', givens: { ...R, d: [0.75, 'in'] }, formulas: RF },
  { id: 'BF7 area in mm^2', start: 'CIRCLE', msg: 'Show the area in mm^2', givens: { r: [5, 'cm'] }, formulas: ['A', 'C'], result: ['A', 'mm^2'] },
  { id: 'BF8 triple the load', start: 'ROD', msg: 'Triple the load', givens: { ...R, P: [150, 'kN'] }, formulas: RF },
];
const SETS = { dev: { first: DEV_FIRST, follow: DEV_FOLLOW }, heldA: { first: HELD_A_FIRST, follow: HELD_A_FOLLOW }, heldB: { first: HELD_B_FIRST, follow: HELD_B_FOLLOW } };
const out = { START, SETS, I };
if (typeof module !== 'undefined') module.exports = out; else root.EvalCases = out;
})(typeof window !== 'undefined' ? window : globalThis);
