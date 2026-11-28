/* Point-mass exterior ballistics + tangent (leaf) sight model.
 * Pure functions, no DOM. Loads as a browser global (Ballistics) or a Node module.
 * Units are SI throughout (m, s, m/s, kg/m^3) unless a name says otherwise.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Ballistics = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const G = 9.80665;
  const LB_PER_IN2_TO_KG_PER_M2 = 703.0696;
  const STD_ATMOS = { tC: 15, pHpa: 1013.25, rh: 0 };

  // Standard drag functions as [Mach, Cd] pairs (public reference tables).
  const DRAG_TABLES = {
    // G1: the curve manufacturers' published BCs refer to.
    G1: [[0.00,0.2629],[0.05,0.2558],[0.10,0.2487],[0.15,0.2413],[0.20,0.2344],[0.25,0.2278],[0.30,0.2214],[0.35,0.2155],[0.40,0.2104],[0.45,0.2061],[0.50,0.2032],[0.55,0.2020],[0.60,0.2034],[0.70,0.2165],[0.725,0.2230],[0.75,0.2313],[0.775,0.2417],[0.80,0.2546],[0.825,0.2706],[0.85,0.2901],[0.875,0.3136],[0.90,0.3415],[0.925,0.3734],[0.95,0.4084],[0.975,0.4448],[1.0,0.4805],[1.025,0.5136],[1.05,0.5427],[1.075,0.5677],[1.10,0.5883],[1.125,0.6053],[1.15,0.6191],[1.20,0.6393],[1.25,0.6518],[1.30,0.6589],[1.35,0.6621],[1.40,0.6625],[1.45,0.6607],[1.50,0.6573],[1.55,0.6528],[1.60,0.6474],[1.65,0.6413],[1.70,0.6347],[1.75,0.6280],[1.80,0.6210],[1.85,0.6141],[1.90,0.6072],[1.95,0.6003],[2.00,0.5934],[2.05,0.5867],[2.10,0.5804],[2.15,0.5743],[2.20,0.5685],[2.25,0.5630],[2.30,0.5577],[2.35,0.5527],[2.40,0.5481],[2.45,0.5438],[2.50,0.5397]],
    // RA4: the curve derived for .22 rimfire bullets.
    RA4: [[0.0,0.2283],[0.05,0.2283],[0.1,0.2282],[0.15,0.2281],[0.65,0.2281],[0.7,0.2288],[0.725,0.2296],[0.75,0.2307],[0.775,0.232],[0.8,0.2334],[0.825,0.2359],[0.85,0.2389],[0.875,0.248],[0.9,0.2604],[0.925,0.2819],[0.95,0.3111],[0.975,0.3496],[1.0,0.3975],[1.025,0.453],[1.05,0.501],[1.075,0.5476],[1.1,0.5719],[1.125,0.5895],[1.15,0.5943],[1.175,0.5933],[1.2,0.5881],[1.225,0.581],[1.25,0.5736],[1.275,0.569],[1.3,0.5651],[1.325,0.5629],[1.35,0.5609],[1.375,0.5591],[1.4,0.5575],[1.425,0.5558],[1.45,0.5543],[1.475,0.5527],[1.5,0.5513],[1.525,0.5499],[1.55,0.5485],[1.575,0.5472],[1.6,0.546],[1.625,0.5449],[1.65,0.5438],[1.675,0.5428],[1.7,0.5419],[1.725,0.541],[1.75,0.5401],[1.775,0.5393],[1.8,0.5385],[1.825,0.5377],[1.85,0.5369],[1.875,0.5361],[1.9,0.5354],[1.925,0.5346],[1.95,0.5338],[2.0,0.5323],[2.1,0.5294],[2.2,0.5267],[2.3,0.524],[2.4,0.5216],[2.5,0.5193]],
  };

  function dragCoefficient(model, mach) {
    const t = DRAG_TABLES[model] || DRAG_TABLES.G1;
    if (mach <= t[0][0]) return t[0][1];
    const last = t[t.length - 1];
    if (mach >= last[0]) return last[1];
    let lo = 0, hi = t.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (t[mid][0] <= mach) lo = mid; else hi = mid;
    }
    const [m0, c0] = t[lo], [m1, c1] = t[hi];
    return c0 + (c1 - c0) * (mach - m0) / (m1 - m0);
  }

  /** Moist-air density from temperature (deg C), station pressure (hPa) and relative humidity (%). */
  function airDensity(tC, pHpa, rh) {
    const T = tC + 273.15;
    const pSat = 6.1078 * Math.pow(10, (7.5 * tC) / (tC + 237.3)); // hPa (Tetens)
    const pv = Math.min(Math.max(rh || 0, 0), 100) / 100 * pSat;
    const pd = pHpa - pv;
    return (pd * 100) / (287.058 * T) + (pv * 100) / (461.495 * T);
  }

  function speedOfSound(tC) {
    return 331.3 * Math.sqrt(1 + tC / 273.15);
  }

  /**
   * Flat-fire trajectory for a horizontal launch, sampled every metre.
   * Returns { mv, maxRange, drop[], tof[], vel[] } where drop is metres below the bore line.
   */
  function trajectory(opts) {
    const mv = opts.mv, bc = opts.bc, model = opts.model || 'G1';
    const atmos = opts.atmos || STD_ATMOS;
    const maxRange = Math.round(opts.maxRange || 250);
    const rho = airDensity(atmos.tC, atmos.pHpa, atmos.rh);
    const c = speedOfSound(atmos.tC);
    const k = (rho * Math.PI) / (8 * bc * LB_PER_IN2_TO_KG_PER_M2);
    const dt = 0.00025;

    const drop = new Array(maxRange + 1).fill(NaN);
    const tof = new Array(maxRange + 1).fill(NaN);
    const vel = new Array(maxRange + 1).fill(NaN);
    drop[0] = 0; tof[0] = 0; vel[0] = mv;

    const acc = (vx, vy) => {
      const v = Math.hypot(vx, vy);
      const f = k * dragCoefficient(model, v / c) * v;
      return [-f * vx, -f * vy - G];
    };

    let x = 0, y = 0, vx = mv, vy = 0, t = 0, next = 1;
    while (next <= maxRange && vx > 20 && t < 10) {
      // midpoint (RK2) step
      const [ax1, ay1] = acc(vx, vy);
      const mvx = vx + ax1 * dt / 2, mvy = vy + ay1 * dt / 2;
      const [ax2, ay2] = acc(mvx, mvy);
      const nx = x + mvx * dt, ny = y + mvy * dt;
      const nvx = vx + ax2 * dt, nvy = vy + ay2 * dt;
      while (next <= maxRange && nx >= next) {
        const f = (next - x) / (nx - x);
        drop[next] = -(y + (ny - y) * f);
        tof[next] = t + dt * f;
        vel[next] = Math.hypot(vx + (nvx - vx) * f, vy + (nvy - vy) * f);
        next++;
      }
      x = nx; y = ny; vx = nvx; vy = nvy; t += dt;
    }
    return { mv, maxRange, drop, tof, vel };
  }

  function sample(arr, x) {
    if (x <= 0) return arr[0];
    const max = arr.length - 1;
    if (x >= max) return arr[max];
    const i = Math.floor(x), f = x - i;
    return arr[i] + (arr[i + 1] - arr[i]) * f;
  }

  /** Tangent of the bore-above-line-of-sight angle that puts the group `height` m above point of aim at `dist` m. */
  function solveTan(traj, sightHeight, dist, height) {
    return (height + sightHeight + sample(traj.drop, dist)) / dist;
  }

  /** Height of impact (m) relative to point of aim at distance x. Positive = above the top of the post. */
  function heightAt(traj, sightHeight, tan, x) {
    return -sightHeight + x * tan - sample(traj.drop, x);
  }

  /** Crosswind drift (m) by the lag-time rule. wind in m/s, full-value crosswind. */
  function windDrift(traj, x, wind) {
    if (x <= 0) return 0;
    return wind * (sample(traj.tof, x) - x / traj.mv);
  }

  /** Far zero: the last distance where the path crosses back down through the line of sight, or null. */
  function zeroRange(traj, sightHeight, tan) {
    for (let x = traj.maxRange; x > 1; x--) {
      const a = heightAt(traj, sightHeight, tan, x - 1), b = heightAt(traj, sightHeight, tan, x);
      if (!Number.isFinite(b)) continue;
      if (a >= 0 && b < 0) return x - 1 + a / (a - b);
    }
    return null;
  }

  /** Muzzle velocity corrected for ammunition temperature. */
  function mvAtTemp(ammo, tC) {
    return ammo.mv + (ammo.tempSens || 0) * (tC - (ammo.chronoTempC == null ? tC : ammo.chronoTempC));
  }

  /**
   * Resolve the bore angle (as a tangent) for every leaf mark.
   *
   * rifle: { sightHeightMm, marks[], model: 'factory'|'geometry',
   *          regMv, regBc, regModel,          // factory: load the marks are assumed regulated for
   *          notchMm[], sightRadiusMm }       // geometry: measured notch height per mark
   * cals:  [{ mark, dist, heightCm, ammoId, tC, pHpa, rh }]
   * ammoById: id -> { mv, bc, model, tempSens, chronoTempC }
   *
   * Each mark gets a modelled angle; calibration groups give the real angle on the marks that
   * were shot, and the difference (offset) is interpolated across the marks that were not.
   * Returns { tan: {mark: tan}, status: {mark: 'calibrated'|'estimated'|'uncalibrated'|'unknown'}, problems[] }.
   */
  function resolveMarks(rifle, cals, ammoById) {
    const h = rifle.sightHeightMm / 1000;
    const marks = rifle.marks.slice().sort((a, b) => a - b);
    const problems = [];
    const modelTan = {};
    let needsCal = false;

    const geomOk = rifle.model === 'geometry' && rifle.sightRadiusMm > 0 &&
      rifle.marks.every((m, i) => Number.isFinite(rifle.notchMm && rifle.notchMm[i]));
    if (rifle.model === 'geometry' && !geomOk) {
      problems.push('Measured-notch mode needs a sight radius and a notch height for every mark; using the factory estimate instead.');
    }
    if (geomOk) {
      rifle.marks.forEach((m, i) => { modelTan[m] = rifle.notchMm[i] / rifle.sightRadiusMm; });
      needsCal = true; // heights are relative, so one real group must anchor them
    } else {
      const reg = trajectory({ mv: rifle.regMv, bc: rifle.regBc, model: rifle.regModel, maxRange: Math.max(250, marks[marks.length - 1]) });
      marks.forEach((m) => { modelTan[m] = solveTan(reg, h, m, 0); });
    }

    // Real angle per calibrated mark (mean of that mark's groups), minus the modelled angle.
    const sums = {};
    for (const c of cals || []) {
      const ammo = ammoById[c.ammoId];
      if (!ammo || !(c.mark in modelTan) || !(c.dist > 0)) continue;
      const atmos = { tC: c.tC, pHpa: c.pHpa, rh: c.rh };
      const tr = trajectory({ mv: mvAtTemp(ammo, c.tC), bc: ammo.bc, model: ammo.model, atmos, maxRange: Math.max(250, c.dist) });
      const t = solveTan(tr, h, c.dist, c.heightCm / 100);
      (sums[c.mark] = sums[c.mark] || []).push(t - modelTan[c.mark]);
    }
    const calMarks = Object.keys(sums).map(Number).sort((a, b) => a - b);
    const offsetOf = {};
    calMarks.forEach((m) => { offsetOf[m] = sums[m].reduce((a, b) => a + b, 0) / sums[m].length; });

    const offsetAt = (m) => {
      if (!calMarks.length) return 0;
      if (m <= calMarks[0]) return offsetOf[calMarks[0]];
      const last = calMarks[calMarks.length - 1];
      if (m >= last) return offsetOf[last];
      for (let i = 1; i < calMarks.length; i++) {
        if (m <= calMarks[i]) {
          const a = calMarks[i - 1], b = calMarks[i];
          return offsetOf[a] + (offsetOf[b] - offsetOf[a]) * (m - a) / (b - a);
        }
      }
      return 0;
    };

    const tan = {}, status = {};
    marks.forEach((m) => {
      if (needsCal && !calMarks.length) { tan[m] = NaN; status[m] = 'unknown'; return; }
      tan[m] = modelTan[m] + offsetAt(m);
      status[m] = m in offsetOf ? 'calibrated' : calMarks.length ? 'estimated' : 'uncalibrated';
    });
    if (needsCal && !calMarks.length) problems.push('Measured notch heights are relative: add at least one calibration group to anchor them.');
    return { tan, status, problems };
  }

  return {
    G, STD_ATMOS, DRAG_TABLES,
    dragCoefficient, airDensity, speedOfSound, trajectory, sample,
    solveTan, heightAt, windDrift, zeroRange, mvAtTemp, resolveMarks,
  };
});
