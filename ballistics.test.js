// Run with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('./ballistics.js');

const FPS = 0.3048, YD = 0.9144;
const SV = { id: 'sv', mv: 1070 * FPS, bc: 0.12, model: 'G1', tempSens: 0, chronoTempC: 15 };
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} expected ${b} ±${tol}, got ${a}`);

test('standard air density and speed of sound', () => {
  near(B.airDensity(15, 1013.25, 0), 1.225, 0.001);
  near(B.speedOfSound(15), 340.3, 0.2);
  assert.ok(B.airDensity(30, 1013.25, 80) < B.airDensity(30, 1013.25, 0), 'humid air is lighter');
});

test('negligible drag reduces to vacuum drop', () => {
  const tr = B.trajectory({ mv: 300, bc: 1e6, model: 'G1' });
  near(tr.tof[150], 0.5, 1e-4);
  near(tr.drop[150], 0.5 * B.G * 0.25, 1e-4);
});

test('CCI Standard Velocity retained velocity matches the published figures', () => {
  const tr = B.trajectory({ mv: SV.mv, bc: SV.bc, model: 'G1' });
  near(B.sample(tr.vel, 50 * YD) / FPS, 970, 15, '50 yd');
  near(B.sample(tr.vel, 100 * YD) / FPS, 890, 15, '100 yd');
});

test('drop at 100 m is plausible for standard velocity .22', () => {
  const tr = B.trajectory({ mv: SV.mv, bc: SV.bc, model: 'G1' });
  assert.ok(tr.drop[100] > 0.50 && tr.drop[100] < 0.62, `drop ${tr.drop[100]}`);
});

test('a calibration group is reproduced exactly under the same conditions', () => {
  const rifle = { sightHeightMm: 20, marks: [50, 100, 150], model: 'factory', regMv: 330, regBc: 0.12, regModel: 'G1' };
  const cal = { mark: 100, dist: 100, heightCm: 6, ammoId: 'sv', tC: 12, pHpa: 1000, rh: 60 };
  const r = B.resolveMarks(rifle, [cal], { sv: SV });
  assert.equal(r.status[100], 'calibrated');
  assert.equal(r.status[50], 'estimated');
  const tr = B.trajectory({ mv: SV.mv, bc: SV.bc, model: 'G1', atmos: { tC: 12, pHpa: 1000, rh: 60 } });
  near(B.heightAt(tr, 0.02, r.tan[100], 100), 0.06, 1e-9);
});

test('uncalibrated factory marks zero at their own distance with the regulation load', () => {
  const rifle = { sightHeightMm: 20, marks: [50, 100], model: 'factory', regMv: SV.mv, regBc: 0.12, regModel: 'G1' };
  const r = B.resolveMarks(rifle, [], {});
  const tr = B.trajectory({ mv: SV.mv, bc: 0.12, model: 'G1' });
  assert.equal(r.status[50], 'uncalibrated');
  near(B.heightAt(tr, 0.02, r.tan[50], 50), 0, 1e-9);
  near(B.zeroRange(tr, 0.02, r.tan[100]), 100, 0.01);
});

test('offsets interpolate between calibrated marks', () => {
  const rifle = { sightHeightMm: 20, marks: [50, 100, 150], model: 'factory', regMv: SV.mv, regBc: 0.12, regModel: 'G1' };
  const base = B.resolveMarks(rifle, [], {});
  const cals = [
    { mark: 50, dist: 50, heightCm: 2, ammoId: 'sv', tC: 15, pHpa: 1013.25, rh: 0 },
    { mark: 150, dist: 150, heightCm: 12, ammoId: 'sv', tC: 15, pHpa: 1013.25, rh: 0 },
  ];
  const r = B.resolveMarks(rifle, cals, { sv: SV });
  const off = (m) => r.tan[m] - base.tan[m];
  near(off(100), (off(50) + off(150)) / 2, 1e-12);
});

test('measured notch heights need an anchor group, then set the mark spacing', () => {
  const rifle = { sightHeightMm: 20, marks: [50, 100], model: 'geometry', notchMm: [0, 2.5], sightRadiusMm: 500 };
  assert.equal(B.resolveMarks(rifle, [], {}).status[50], 'unknown');
  const cal = { mark: 50, dist: 50, heightCm: 0, ammoId: 'sv', tC: 15, pHpa: 1013.25, rh: 0 };
  const r = B.resolveMarks(rifle, [cal], { sv: SV });
  near(r.tan[100] - r.tan[50], 2.5 / 500, 1e-12);
});

test('wind drift and temperature-corrected velocity', () => {
  const tr = B.trajectory({ mv: SV.mv, bc: SV.bc, model: 'G1' });
  const d = B.windDrift(tr, 100, 10 / 3.6);
  assert.ok(d > 0.05 && d < 0.12, `drift ${d}`);
  near(B.mvAtTemp({ mv: 320, tempSens: 0.5, chronoTempC: 20 }, 0), 310, 1e-9);
});

test('the RA4 BCs used for the preloaded loads reproduce the published G1 trajectories', () => {
  for (const [fps, g1, ra4] of [[1070, 0.12, 0.095], [1235, 0.13, 0.11]]) {
    const a = B.trajectory({ mv: fps * FPS, bc: g1, model: 'G1' });
    const b = B.trajectory({ mv: fps * FPS, bc: ra4, model: 'RA4' });
    near(b.drop[100], a.drop[100], 0.005, `${fps} fps drop at 100 m`);
    near(b.drop[150], a.drop[150], 0.01, `${fps} fps drop at 150 m`);
  }
});
