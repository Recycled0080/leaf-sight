/* UI for the leaf sight drop table. All state lives in localStorage on this device. */
(function () {
  'use strict';
  const B = window.Ballistics;
  const KEY = 'leafSightDrop.v1';
  const FPS = 0.3048;
  const KNOT = 0.514444; // m/s
  const $ = (id) => document.getElementById(id);
  const uid = () => Math.random().toString(36).slice(2, 9);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // CZ 455 Lux II leaf: marked every 25 m from 25 to 200 m, with a detent halfway between marks.
  const OLD_MARKS = [25, 50, 75, 100, 125, 150, 175, 200];
  const DEFAULT_MARKS = [25, 37.5, 50, 62.5, 75, 87.5, 100, 112.5, 125, 137.5, 150, 162.5, 175, 187.5, 200];

  // Range session 2026-11-29: chronograph average and the first calibration group (leaf 100).
  // Humidity was not recorded; 50 % is assumed and makes no practical difference.
  const SV_MV_2026_11_29 = 1064 * FPS;
  const CAL_2026_11_29 = { id: 'cal-2026-11-29', date: '2026-11-29', mark: 100, dist: 100, heightCm: 10, ammoId: 'cci-sv', tC: 22, pHpa: 966, rh: 50 };
  const SEED = 2; // bump when the defaults gain more measured data that saved copies should pick up once

  function defaults() {
    return {
      seed: SEED,
      velUnit: 'fps',
      rifle: {
        // Front post top above bore centre on the CZ 455 Lux II: 22.25 mm, measured December 2026.
        sightHeightMm: 22.25, marks: DEFAULT_MARKS.slice(), model: 'factory',
        regMv: 1070 * FPS, regBc: 0.095, regModel: 'RA4', notchMm: [], sightRadiusMm: null,
      },
      ammo: [
        { id: 'cci-sv', name: 'CCI Standard Velocity 40 gr', mv: SV_MV_2026_11_29, chronoTempC: 22, tempSens: 0, bc: 0.095, model: 'RA4' },
        { id: 'cci-mm', name: 'CCI Mini-Mag 40 gr', mv: 1235 * FPS, chronoTempC: 15, tempSens: 0, bc: 0.11, model: 'RA4' },
      ],
      cals: [Object.assign({}, CAL_2026_11_29)],
      today: { mark: 100, ammoId: 'cci-sv', tC: 15, pHpa: 1013, rh: 50, windKt: 5, windClock: 9, showSil: true, step: 10, maxRange: 150 },
    };
  }

  function load() {
    const d = defaults();
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (saved && typeof saved === 'object') {
        // Saved before half-steps became the default and never customised: move to the new marks.
        if (saved.rifle && String(saved.rifle.marks) === String(OLD_MARKS) && !(saved.rifle.notchMm || []).length) {
          saved.rifle.marks = DEFAULT_MARKS.slice();
        }
        // The preloaded loads moved from the published G1 BC to an equivalent RA4 BC; carry over
        // any that still hold the old untouched figures (velocity and everything else is kept).
        const toRa4 = { 'cci-sv': [0.12, 0.095], 'cci-mm': [0.13, 0.11] };
        (Array.isArray(saved.ammo) ? saved.ammo : []).forEach((a) => {
          const m = toRa4[a.id];
          if (m && a.model === 'G1' && a.bc === m[0]) { a.model = 'RA4'; a.bc = m[1]; }
        });
        if (saved.rifle && saved.rifle.regModel === 'G1' && saved.rifle.regBc === 0.12) {
          saved.rifle.regModel = 'RA4'; saved.rifle.regBc = 0.095;
        }
        // Sight height was first a 20 mm guess; replace it with the measured figure unless it was changed.
        if (saved.rifle && saved.rifle.sightHeightMm === 20) saved.rifle.sightHeightMm = 22.25;
        // Wind was first stored in km/h; carry any saved value over to knots.
        if (saved.today && saved.today.windKmh != null && saved.today.windKt == null) {
          saved.today.windKt = Math.round(saved.today.windKmh / 3.6 / KNOT);
          delete saved.today.windKmh;
        }
        // Once only: bring in the 2026-11-29 session, keeping anything already entered by hand.
        if (!(saved.seed >= 2)) {
          const sv = (saved.ammo || []).find((a) => a.id === 'cci-sv');
          if (sv && Math.abs(sv.mv - 1070 * FPS) < 0.01) { sv.mv = SV_MV_2026_11_29; sv.chronoTempC = 22; }
          if (!Array.isArray(saved.cals)) saved.cals = [];
          if (!saved.cals.some((c) => c.id === CAL_2026_11_29.id)) saved.cals.push(Object.assign({}, CAL_2026_11_29));
        }
        return {
          seed: SEED,
          velUnit: saved.velUnit || d.velUnit,
          rifle: Object.assign(d.rifle, saved.rifle),
          ammo: Array.isArray(saved.ammo) && saved.ammo.length ? saved.ammo : d.ammo,
          cals: Array.isArray(saved.cals) ? saved.cals : [],
          today: Object.assign(d.today, saved.today),
        };
      }
    } catch (e) { /* storage unavailable or corrupt: fall back to defaults */ }
    return d;
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* page still works unsaved */ }
  }

  let S = load();

  // ---------- formatting ----------
  const velLabel = () => (S.velUnit === 'fps' ? 'ft/s' : 'm/s');
  const toVel = (mps) => (S.velUnit === 'fps' ? mps / FPS : mps);
  const fromVel = (v) => (S.velUnit === 'fps' ? v * FPS : v);
  const round = (n, dp) => { const f = Math.pow(10, dp); return Math.round(n * f) / f; };
  function signed(n, dp) {
    if (!Number.isFinite(n)) return '–';
    const r = round(n, dp);
    if (r === 0) return (0).toFixed(dp);
    return (r > 0 ? '+' : '−') + Math.abs(r).toFixed(dp);
  }
  const cls = (n) => (!Number.isFinite(n) || round(n, 1) === 0 ? '' : n > 0 ? 'up' : 'down');

  // ---------- generic field binding ----------
  const getPath = (p) => p.split('.').reduce((o, k) => (o == null ? o : o[k]), S);
  function setPath(p, v) {
    const ks = p.split('.'); const last = ks.pop();
    ks.reduce((o, k) => o[k], S)[last] = v;
  }
  function readField(el) {
    const type = el.dataset.type || 'num';
    if (type === 'str') return el.value;
    if (type === 'bool') return el.checked;
    if (type === 'list') {
      const a = el.value.split(/[,;\s]+/).filter(Boolean).map((s) => parseFloat(s));
      return a.every(Number.isFinite) ? a : undefined;
    }
    if (el.value.trim() === '') return 'optional' in el.dataset ? null : undefined;
    const n = parseFloat(el.value);
    if (!Number.isFinite(n)) return undefined;
    return type === 'vel' ? fromVel(n) : n;
  }
  function writeField(el, v) {
    const type = el.dataset.type || 'num';
    if (type === 'bool') el.checked = !!v;
    else if (type === 'list') el.value = (v || []).join(', ');
    else if (v == null) el.value = '';
    else if (type === 'vel') el.value = round(toVel(v), 1);
    else el.value = v;
  }
  function fillBound() {
    document.querySelectorAll('[data-bind]').forEach((el) => writeField(el, getPath(el.dataset.bind)));
  }

  // ---------- calculation ----------
  function compute() {
    const ammoById = Object.fromEntries(S.ammo.map((a) => [a.id, a]));
    const res = B.resolveMarks(S.rifle, S.cals, ammoById);
    const ammo = ammoById[S.today.ammoId] || S.ammo[0];
    const atmos = { tC: S.today.tC, pHpa: S.today.pHpa, rh: S.today.rh };
    const mv = B.mvAtTemp(ammo, S.today.tC);
    const traj = B.trajectory({ mv, bc: ammo.bc, model: ammo.model, atmos, maxRange: 250 });
    return { res, ammo, atmos, mv, traj, h: S.rifle.sightHeightMm / 1000 };
  }
  // Smallbore metallic silhouette target lines.
  const SILHOUETTE = { 40: 'Chicken', 60: 'Pig', 77: 'Turkey', 100: 'Ram' };

  /** Table rows: the regular steps plus the silhouette lines, each as { d, sil }. */
  function distances() {
    const set = new Set();
    for (let d = S.today.step; d <= S.today.maxRange; d += S.today.step) set.add(d);
    if (S.today.showSil) Object.keys(SILHOUETTE).forEach((d) => { if (Number(d) <= S.today.maxRange) set.add(Number(d)); });
    return Array.from(set).sort((a, b) => a - b).map((d) => ({ d, sil: S.today.showSil ? SILHOUETTE[d] || null : null }));
  }
  const distCell = (r) => `<td>${r.d} m${r.sil ? ` <span class="tag">${r.sil}</span>` : ''}</td>`;
  const STATUS_TEXT = {
    calibrated: 'confirmed by your group on this setting',
    estimated: 'estimated from your groups on other settings',
    uncalibrated: 'factory estimate only, no calibration groups yet',
    unknown: 'needs a calibration group',
  };

  // ---------- rendering ----------
  function renderMarks() {
    const marks = S.rifle.marks;
    if (!marks.includes(S.today.mark)) S.today.mark = marks.includes(100) ? 100 : marks[0];
    $('markButtons').innerHTML = marks.map((m) =>
      `<button type="button" data-mark="${m}" aria-pressed="${m === S.today.mark}">${m}</button>`).join('');
    const calMark = $('calMark'); const prev = Number(calMark.value);
    calMark.innerHTML = marks.map((m) => `<option value="${m}">${m}</option>`).join('');
    calMark.value = marks.includes(prev) ? prev : S.today.mark;
  }

  function renderAmmoSelects() {
    const opts = S.ammo.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('');
    if (!S.ammo.some((a) => a.id === S.today.ammoId)) S.today.ammoId = S.ammo[0].id;
    const calAmmo = $('calAmmo'); const prev = calAmmo.value;
    $('todayAmmo').innerHTML = opts; $('todayAmmo').value = S.today.ammoId;
    calAmmo.innerHTML = opts; calAmmo.value = S.ammo.some((a) => a.id === prev) ? prev : S.today.ammoId;
  }

  function renderAmmoList() {
    const used = new Set(S.cals.map((c) => c.ammoId));
    $('ammoList').innerHTML = S.ammo.map((a) => {
      const locked = used.has(a.id) || S.ammo.length === 1;
      const why = used.has(a.id) ? 'Used by a calibration group' : 'At least one ammunition is needed';
      return `<div class="ammo" data-ammo="${esc(a.id)}"><div class="grid">
        <label class="wide">Name <input type="text" data-field="name" data-type="str" value="${esc(a.name)}"></label>
        <label>Muzzle velocity (${velLabel()}) <input type="number" step="any" data-field="mv" data-type="vel" value="${round(toVel(a.mv), 1)}"></label>
        <label>BC <input type="number" step="any" data-field="bc" value="${a.bc}"></label>
        <label>Drag curve <select data-field="model" data-type="str"><option${a.model === 'G1' ? ' selected' : ''}>G1</option><option${a.model === 'RA4' ? ' selected' : ''}>RA4</option></select></label>
        <label>Chronographed at (°C) <input type="number" step="any" data-field="chronoTempC" value="${a.chronoTempC}"></label>
        <label>Change per °C (${velLabel()}) <input type="number" step="any" data-field="tempSens" data-type="vel" value="${round(toVel(a.tempSens || 0), 2)}"></label>
      </div><p style="margin:8px 0 0"><button class="link" type="button" data-remove ${locked ? `disabled title="${why}"` : ''}>Remove</button></p></div>`;
    }).join('');
    $('regMvUnit').textContent = `(${velLabel()})`;
  }

  function renderCalList() {
    const ammoName = (id) => { const a = S.ammo.find((x) => x.id === id); return a ? a.name : 'unknown ammunition'; };
    $('calList').innerHTML = S.cals.length ? S.cals.map((c) =>
      `<li><span><strong>Leaf ${c.mark}</strong> at ${c.dist} m: ${signed(c.heightCm, 1)} cm · ${esc(ammoName(c.ammoId))} · ${c.tC} °C, ${c.pHpa} hPa, ${c.rh} %${c.date ? ' · ' + esc(c.date) : ''}</span>
       <button class="link" type="button" data-cal="${esc(c.id)}">Remove</button></li>`).join('')
      : '<li><span class="hint">None yet. Until you add one, every setting uses the factory estimate.</span></li>';
  }

  function renderResults() {
    $('factoryFields').classList.toggle('hidden', S.rifle.model !== 'factory');
    $('geometryFields').classList.toggle('hidden', S.rifle.model !== 'geometry');

    const c = compute();
    const problems = c.res.problems.slice();
    if (!(c.ammo.bc > 0) || !(c.mv > 0)) problems.push('This ammunition needs a positive velocity and BC.');
    $('problems').innerHTML = problems.map((p) => `<div class="warn">${esc(p)}</div>`).join('');

    const mark = S.today.mark, tan = c.res.tan[mark], status = c.res.status[mark];
    const zero = Number.isFinite(tan) ? B.zeroRange(c.traj, c.h, tan) : null;
    const rho = B.airDensity(c.atmos.tC, c.atmos.pHpa, c.atmos.rh);
    $('resultTitle').textContent = `Drop table: leaf ${mark}`;
    $('summary').innerHTML =
      `<strong>${zero ? 'Zero at ' + Math.round(zero) + ' m' : 'No zero within 250 m'}</strong> · ${STATUS_TEXT[status] || ''}<br>` +
      `${esc(c.ammo.name)} at ${Math.round(toVel(c.mv))} ${velLabel()} (${c.ammo.model} ${c.ammo.bc}) · air ${rho.toFixed(3)} kg/m³`;

    // Clock direction the wind comes FROM: 12 is a headwind, 3 from the right, 9 from the left.
    // Only the crosswind part moves the group sideways; positive pushes it left.
    const clock = S.today.windClock || 9;
    const cross = (S.today.windKt || 0) * KNOT * Math.sin(clock * Math.PI / 6);
    const driftText = (cm) => {
      if (!Number.isFinite(cm)) return '–';
      const mag = Math.abs(cm).toFixed(1);
      return mag === '0.0' ? mag : `${mag} ${cm > 0 ? 'L' : 'R'}`;
    };
    const dists = distances();
    $('dropTable').innerHTML =
      `<thead><tr><th>Distance</th><th>Height (cm)</th><th>mrad</th><th>Drift (cm), ${S.today.windKt || 0} kt from ${clock}</th><th>Velocity (${velLabel()})</th></tr></thead><tbody>` +
      dists.map((r) => {
        const d = r.d;
        const y = B.heightAt(c.traj, c.h, tan, d);
        const drift = B.windDrift(c.traj, d, cross) * 100;
        const v = B.sample(c.traj.vel, d);
        const isZero = zero && Math.abs(d - zero) <= S.today.step / 2;
        const rowCls = [isZero ? 'zero' : '', r.sil ? 'sil' : ''].join(' ').trim();
        return `<tr class="${rowCls}">${distCell(r)}<td class="h ${cls(y * 100)}">${signed(y * 100, 1)}</td>` +
          `<td class="${cls(y * 100)}">${signed(y / d * 1000, 1)}</td><td>${driftText(drift)}</td>` +
          `<td>${Number.isFinite(v) ? Math.round(toVel(v)) : '–'}</td></tr>`;
      }).join('') + '</tbody>';

    const marks = S.rifle.marks;
    $('cardCaption').textContent =
      `${c.ammo.name}, ${Math.round(toVel(c.mv))} ${velLabel()} · ${c.atmos.tC} °C, ${c.atmos.pHpa} hPa, ${c.atmos.rh} % humidity`;
    $('cardTable').innerHTML =
      '<thead><tr><th>Distance</th>' + marks.map((m) =>
        `<th class="${m === mark ? 'sel' : ''}">${c.res.status[m] === 'calibrated' ? '' : '~'}${m}</th>`).join('') + '</tr></thead><tbody>' +
      dists.map((r) => `<tr class="${r.sil ? 'sil' : ''}">${distCell(r)}` + marks.map((m) => {
        const y = B.heightAt(c.traj, c.h, c.res.tan[m], r.d) * 100;
        return `<td class="${cls(y)}${m === mark ? ' sel' : ''}">${signed(y, Math.abs(y) < 10 ? 1 : 0)}</td>`;
      }).join('') + '</tr>').join('') + '</tbody>';
  }

  function renderAll() {
    fillBound(); renderMarks(); renderAmmoSelects(); renderAmmoList(); renderCalList(); renderResults();
  }

  // ---------- events ----------
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (!el.dataset || !el.dataset.bind) return;
    const path = el.dataset.bind;
    let v = readField(el);
    if (path === 'rifle.marks' && v) {
      v = Array.from(new Set(v.filter((n) => n > 0))).sort((a, b) => a - b);
      if (!v.length) v = undefined;
    }
    if (v === undefined) { writeField(el, getPath(path)); return; } // reject bad input
    setPath(path, v);
    save();
    if (path === 'velUnit') { fillBound(); renderAmmoList(); }
    if (path === 'rifle.marks') { writeField(el, v); renderMarks(); }
    renderResults();
  });

  $('markButtons').addEventListener('click', (e) => {
    const b = e.target.closest('[data-mark]'); if (!b) return;
    S.today.mark = Number(b.dataset.mark); save(); renderMarks(); renderResults();
  });
  $('todayAmmo').addEventListener('change', (e) => { S.today.ammoId = e.target.value; save(); renderResults(); });

  $('ammoList').addEventListener('change', (e) => {
    const box = e.target.closest('[data-ammo]'); const field = e.target.dataset.field;
    if (!box || !field) return;
    const a = S.ammo.find((x) => x.id === box.dataset.ammo); if (!a) return;
    const v = readField(e.target);
    if (v === undefined || (field === 'name' && !v.trim())) { e.target.value = field === 'name' ? a.name : e.target.defaultValue; return; }
    a[field] = v; save(); renderAmmoSelects(); renderCalList(); renderResults();
  });
  $('ammoList').addEventListener('click', (e) => {
    if (!e.target.matches('[data-remove]')) return;
    const id = e.target.closest('[data-ammo]').dataset.ammo;
    S.ammo = S.ammo.filter((a) => a.id !== id); save(); renderAll();
  });
  $('ammoAdd').addEventListener('click', () => {
    S.ammo.push({ id: uid(), name: 'New ammunition', mv: 1070 * FPS, chronoTempC: 15, tempSens: 0, bc: 0.095, model: 'RA4' });
    save(); renderAmmoSelects(); renderAmmoList();
  });

  $('calMark').addEventListener('change', () => { $('calDist').value = $('calMark').value; });
  $('calAdd').addEventListener('click', () => {
    const num = (id) => parseFloat($(id).value);
    const cal = {
      id: uid(), date: $('calDate').value, mark: Number($('calMark').value), dist: num('calDist'),
      heightCm: num('calHeight') || 0, ammoId: $('calAmmo').value,
      tC: num('calT'), pHpa: num('calP'), rh: num('calRh'),
    };
    const ok = cal.dist > 0 && [cal.heightCm, cal.tC, cal.pHpa, cal.rh].every(Number.isFinite) && cal.pHpa > 0;
    $('calMsg').textContent = ok ? '' : 'Fill in the distance and the conditions first.';
    if (!ok) return;
    S.cals.push(cal); save();
    $('calHeight').value = '';
    renderCalList(); renderAmmoList(); renderResults();
  });
  $('calList').addEventListener('click', (e) => {
    const id = e.target.dataset && e.target.dataset.cal; if (!id) return;
    S.cals = S.cals.filter((c) => c.id !== id); save(); renderCalList(); renderAmmoList(); renderResults();
  });

  $('printBtn').addEventListener('click', () => window.print());
  // Two-tap confirm in the page itself (confirm() dialogs are unreliable in home-screen apps).
  function armed(btn, label, action) {
    let timer = null; const orig = btn.textContent;
    btn.addEventListener('click', () => {
      if (!timer) {
        btn.textContent = label;
        timer = setTimeout(() => { btn.textContent = orig; timer = null; }, 4000);
        return;
      }
      clearTimeout(timer); timer = null; btn.textContent = orig; action();
    });
  }
  armed($('resetBtn'), 'Tap again to reset everything', () => { S = defaults(); save(); renderAll(); initCalForm(); });

  // ---------- backup / restore ----------
  $('backupCopy').addEventListener('click', () => {
    const text = JSON.stringify({ app: 'leaf-sight-drop', v: 1, saved: new Date().toISOString(), data: S });
    const box = $('restoreText');
    const done = (msg) => { $('backupMsg').textContent = msg; };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => done('Copied. Paste it into Restore on the other device.'),
        () => { box.value = text; box.select(); done('Copy the text selected in the box below.'); });
    } else { box.value = text; box.select(); done('Copy the text selected in the box below.'); }
  });
  armed($('restoreBtn'), 'Tap again to replace your data', () => {
    let parsed;
    try { parsed = JSON.parse($('restoreText').value); } catch (e) { parsed = null; }
    const d = parsed && parsed.app === 'leaf-sight-drop' && parsed.data;
    if (!d || !d.rifle || !Array.isArray(d.ammo) || !d.ammo.length || !Array.isArray(d.cals)) {
      $('restoreMsg').textContent = 'That is not a backup from this app. Copy the whole text from Copy backup.';
      return;
    }
    try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* use in memory anyway */ }
    S = load(); if (!S.cals.length && d.cals.length) S = d; // storage blocked: keep the restored data for this visit
    renderAll(); initCalForm();
    $('restoreText').value = '';
    $('restoreMsg').textContent = `Restored ${S.cals.length} calibration group${S.cals.length === 1 ? '' : 's'} and ${S.ammo.length} ammunition.`;
  });

  // Offline support when served over HTTPS (or localhost): cache the app so it opens at the range with no signal.
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
  }

  function initCalForm() {
    const d = new Date();
    $('calDate').value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    $('calDist').value = $('calMark').value;
    $('calT').value = S.today.tC; $('calP').value = S.today.pHpa; $('calRh').value = S.today.rh;
  }

  renderAll();
  initCalForm();
})();
