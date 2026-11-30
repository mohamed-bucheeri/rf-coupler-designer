// Line calculator page: microstrip, coupled microstrip, stripline, coupled stripline.
// Analyze (size → impedance) runs live; Synthesize (impedance → size) on a button, like KiCad.
(() => {
  const $ = id => document.getElementById(id);
  const KEY = 'rfcd-lines', MODEKEY = 'rfcd-mode';
  const TYPES = {
    ms: ['Microstrip', 'One track over a ground plane'],
    cms: ['Coupled microstrip', 'Two tracks side by side, for couplers and diff pairs'],
    sl: ['Stripline', 'One track buried between two grounds'],
    csl: ['Coupled stripline', 'Two buried tracks side by side']
  };
  const PRE = { 'fr4-16': [4.4, 0.02, 1.6, 0.035, 'FR4, 1.6 mm'], 'fr4-08': [4.4, 0.02, 0.8, 0.035, 'FR4, 0.8 mm'], jlc4: [4.4, 0.02, 0.2104, 0.035, 'JLC 4-layer, 0.21 mm prepreg'], ro4350: [3.66, 0.0037, 0.508, 0.035, 'Rogers RO4350B, 0.508 mm'] };
  const DEF = { kind: 'cms', pre: 'fr4-16', er: 4.4, tand: 0.02, h: 1.6, t: 0.035, f: 0.71, rho: 1.72e-8, rough: 0, wmin: 0.15,
    W: 2.35, S: 0.16, L: 59, Z0: 50, Ze: 74.84, Zo: 33.4, deg: 90, cdb: 8.34, z0sys: 50 };
  let s = Object.assign({}, DEF);
  try { Object.assign(s, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} };
  const n = (v, d = 4) => (Math.abs(v) >= 1000 ? v.toFixed(0) : (+v.toPrecision(d)).toString());
  const fix = (v, d) => isFinite(v) ? v.toFixed(d) : '–';
  const cpl = () => TL.coupled(s.kind), strip = () => s.kind === 'sl' || s.kind === 'csl';
  const board = () => ({ er: s.er, tand: s.tand, h: s.h, t: s.t, f: s.f, rho: s.rho, rough: s.rough });

  /* ---------- page skeleton ---------- */
  const host = $('lines');
  host.innerHTML = `
<form class="panel" id="lf" autocomplete="off">
  <h2>Line calculator</h2>
  <fieldset class="fld"><legend>1 · Line type</legend>
    <div class="seg stack">${Object.entries(TYPES).map(([k, [a, b]]) => `<label><input type="radio" name="lkind" value="${k}"><span><b>${a}</b><small>${b}</small></span></label>`).join('')}</div>
  </fieldset>
  <div class="xsec" id="l-xsec"></div>
  <fieldset class="fld"><legend>2 · Board</legend>
    <select id="l-pre" aria-label="Board preset">${Object.entries(PRE).map(([k, v]) => `<option value="${k}">${v[4]}</option>`).join('')}<option value="custom">Custom</option></select>
    <div class="row two">
      <label class="mini">εr<input type="number" id="l-er" step="any" min="1"></label>
      <label class="mini">tan δ<input type="number" id="l-tand" step="any" min="0"></label>
    </div>
    <div class="row two">
      <label class="mini"><span id="l-hlab">H, mm</span><input type="number" id="l-h" step="any" min="0"></label>
      <label class="mini">T, copper, mm<input type="number" id="l-t" step="any" min="0"></label>
    </div>
    <label class="mini">Frequency, GHz<input type="number" id="l-f" step="any" min="0"></label>
  </fieldset>
  <details class="adv"><summary>More board settings</summary><div class="inner">
    <label class="mini">Resistivity ρ, Ω·m<input type="number" id="l-rho" step="any" min="0"></label>
    <label class="mini">Roughness, µm<input type="number" id="l-rough" step="any" min="0"></label>
    <label class="mini">Fab minimum, mm<input type="number" id="l-wmin" step="any" min="0"></label>
  </div></details>
</form>
<article class="sheet">
  <section class="card"><div class="lc-two">
    <div class="blk"><h3>Analyze: size → impedance</h3><p class="sub">Type the track sizes. Results update as you type.</p>
      <div class="row lc-in">
        <label class="mini">W, width, mm<input type="number" id="l-W" step="any" min="0"></label>
        <label class="mini" id="l-Sbox">S, gap, mm<input type="number" id="l-S" step="any" min="0"></label>
        <label class="mini">L, length, mm<input type="number" id="l-L" step="any" min="0"></label>
      </div>
      <div class="lc-big" id="l-big"></div>
    </div>
    <div class="blk"><h3>Synthesize: impedance → size</h3><p class="sub">Type the impedance you want and the electrical length, then find the sizes.</p>
      <div class="row lc-in" id="l-tgt"></div>
      <div class="row" style="margin-top:10px"><button type="button" class="btn pri" id="l-syn">Find the sizes</button><span class="hint" id="l-synmsg" aria-live="polite"></span></div>
      <div id="l-cplbox"></div>
    </div>
  </div></section>
  <section class="card"><div class="blk"><h3>Results</h3><div id="l-res"></div></div><div id="l-notes"></div></section>
</article>`;

  /* ---------- cross-section sketch (not to scale) ---------- */
  function xsec() {
    const two = cpl(), sl = strip(), W = 300, H = sl ? 132 : 112, y0 = sl ? 26 : 30, y1 = H - 24;
    const tw = two ? 58 : 80, gap = two ? 34 : 0, tx = two ? (W - 2 * tw - gap) / 2 : (W - tw) / 2, ty = sl ? (y0 + y1) / 2 - 4 : y0 - 8;
    let g = `<rect x="20" y="${y0}" width="${W - 40}" height="${y1 - y0}" fill="var(--board)" stroke="var(--rule-2)"/>`;
    g += `<rect x="20" y="${y1}" width="${W - 40}" height="6" fill="var(--cu)"/>`;
    if (sl) g += `<rect x="20" y="${y0 - 6}" width="${W - 40}" height="6" fill="var(--cu)"/>`;
    const tr = x => `<rect x="${x}" y="${ty}" width="${tw}" height="8" fill="var(--cu)"/>`;
    g += tr(tx) + (two ? tr(tx + tw + gap) : '');
    const dim = (x1, x2, y, t) => `<line x1="${x1}" x2="${x2}" y1="${y}" y2="${y}" stroke="var(--accent)" stroke-width="1.2" marker-start="url(#ar)" marker-end="url(#ar)"/><text x="${(x1 + x2) / 2}" y="${y - 4}" text-anchor="middle">${t}</text>`;
    const dy = sl ? ty - 6 : ty - 6;
    g += dim(tx, tx + tw, dy, 'W'); if (two) g += dim(tx + tw, tx + tw + gap, dy, 'S');
    g += `<line x1="${W - 30}" x2="${W - 30}" y1="${y0}" y2="${y1}" stroke="var(--accent)" stroke-width="1.2" marker-start="url(#ar)" marker-end="url(#ar)"/><text x="${W - 36}" y="${(y0 + y1) / 2 + 4}" text-anchor="end">H</text>`;
    g += `<text x="${tx - 6}" y="${ty + 8}" text-anchor="end">T</text>`;
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Cross-section of a ${TYPES[s.kind][0].toLowerCase()}"><defs><marker id="ar" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,1 L7,4 L0,7 z" fill="var(--accent)"/></marker></defs>${g}</svg>`;
  }


  /* ---------- small even/odd explainer with two cross-section pictures ---------- */
  function eoPic(odd) {
    const tr = (x, sgn) => `<rect x="${x}" y="30" width="34" height="7" rx="1" fill="var(--cu)"/><text x="${x + 17}" y="25" text-anchor="middle" class="sg">${sgn}</text>`;
    // field lines: even = each track to ground, pushed outward; odd = straight across the gap
    const fl = odd
      ? `<path d="M58 33 L82 33" /><path d="M56 36 Q70 46 84 36" /><path d="M56 30 Q70 20 84 30" />`
      : `<path d="M30 37 Q22 50 18 62" /><path d="M41 37 Q41 50 41 62" /><path d="M110 37 Q118 50 122 62" /><path d="M99 37 Q99 50 99 62" />`;
    return `<svg viewBox="0 0 140 70" aria-hidden="true"><rect x="6" y="37" width="128" height="25" fill="var(--board)"/><rect x="6" y="62" width="128" height="4" fill="var(--cu)"/>
      <g fill="none" stroke="var(--accent)" stroke-width="1.4" stroke-dasharray="3 2">${fl}</g>${tr(24, '+')}${tr(82, odd ? '−' : '+')}</svg>`;
  }
  const eoBox = () => `<div class="eo">
    <div class="eo-c"><div class="eo-h"><b>Z even</b><span>the bigger number</span></div>${eoPic(false)}
      <p>Both tracks carry the <b>same</b> signal (+ and +). Their fields push away from each other and go down to ground, so each track sees less capacitance → <b>higher impedance</b>.</p></div>
    <div class="eo-c"><div class="eo-h"><b>Z odd</b><span>the smaller number</span></div>${eoPic(true)}
      <p>The tracks carry <b>opposite</b> signals (+ and −). The field jumps across the gap, which adds capacitance → <b>lower impedance</b>.</p></div>
    <p class="eo-f">Smaller gap → Z even goes up, Z odd goes down → stronger coupling. Far-apart tracks: both equal the single-track Z₀ (no coupling). A real signal on one track is a mix of both modes.</p>
  </div>`;

  /* ---------- form <-> state ---------- */
  const NUMS = ['er', 'tand', 'h', 't', 'f', 'rho', 'rough', 'wmin', 'W', 'S', 'L'];
  function toForm() {
    document.querySelectorAll('input[name=lkind]').forEach(r => { r.checked = r.value === s.kind; });
    $('l-pre').value = s.pre;
    NUMS.forEach(k => { $('l-' + k).value = s[k]; });
    $('l-Sbox').hidden = !cpl();
    $('l-hlab').textContent = strip() ? 'H, ground to ground, mm' : 'H, substrate, mm';
    $('l-xsec').innerHTML = xsec();
    tgtForm();
  }
  function tgtForm() {
    const f = (id, lab, v) => `<label class="mini"><span>${lab}</span><input type="number" id="l-${id}" step="any" min="0" value="${v}"></label>`;
    $('l-tgt').innerHTML = (cpl() ? f('Ze', 'Z even, Ω <small>(bigger)</small>', s.Ze) + f('Zo', 'Z odd, Ω <small>(smaller)</small>', s.Zo) : f('Z0', 'Z₀, Ω', s.Z0)) + f('deg', 'Electrical length, °', s.deg);
    $('l-cplbox').innerHTML = cpl() ? `<div class="lc-cpl"><b>Start from the coupling you want</b>
      <div class="row lc-in">
        <label class="mini">Coupling, dB<input type="number" id="l-cdb" step="any" min="0.5" value="${s.cdb}"></label>
        <label class="mini">System Z₀, Ω<input type="number" id="l-z0sys" step="any" min="1" value="${s.z0sys}"></label>
      </div>
      <div class="row chips"><button type="button" class="btn" data-c="8.34">8.34 dB · each half of a 3 dB tandem</button><button type="button" class="btn" data-c="10">10 dB</button><button type="button" class="btn" data-c="20">20 dB</button></div>
      <p class="hint" id="l-cplhint"></p></div>` : '';
    cplHint();
  }
  function cplHint() {
    const h = $('l-cplhint'); if (!h) return;
    const z = TL.fromCoupling(s.cdb, s.z0sys);
    h.innerHTML = `A ${n(s.cdb, 3)} dB coupler in a ${n(s.z0sys)} Ω system needs Z even = ${fix(z.Ze, 2)} Ω and Z odd = ${fix(z.Zo, 2)} Ω (Z even × Z odd = Z₀²). These are filled in above.`;
  }

  /* ---------- analysis ---------- */
  const row = (k, v, u, tip) => `<tr><td>${k}${tip ? `<small class="lc-tip">${tip}</small>` : ''}</td><td class="n">${v}</td><td class="n">${u || ''}</td></tr>`;
  const row2 = (k, e, o, u, tip) => `<tr><td>${k}${tip ? `<small class="lc-tip">${tip}</small>` : ''}</td><td class="n">${e}</td><td class="n">${o}</td><td class="n">${u || ''}</td></tr>`;
  function analyze() {
    const p = Object.assign(board(), { W: s.W, S: s.S, L: s.L });
    const bad = !(s.er >= 1) ? 'εr must be 1 or more.' : !(s.h > 0) ? 'H must be above 0.' : !(s.W > 0) ? 'W must be above 0.' : cpl() && !(s.S > 0) ? 'S must be above 0.' : !(s.f > 0) ? 'Frequency must be above 0.' : strip() && !(s.t < s.h) ? 'The copper must be thinner than H.' : '';
    if (bad) { $('l-big').innerHTML = ''; $('l-res').innerHTML = `<div class="err">${bad}</div>`; $('l-notes').innerHTML = ''; return; }
    const r = TL.analyze(s.kind, p), ang = cpl() ? r.ang : r.ang, warn = [];
    if (s.W < s.wmin) warn.push(`W (${s.W} mm) is narrower than your fab minimum (${s.wmin} mm).`);
    if (cpl() && s.S < s.wmin) warn.push(`The gap S (${s.S} mm) is smaller than your fab minimum (${s.wmin} mm).`);
    if (cpl()) {
      $('l-big').innerHTML = `<div class="lc-z"><span>Z even</span><b>${fix(r.Ze, 2)}</b><small>Ω</small></div><div class="lc-z"><span>Z odd</span><b>${fix(r.Zo, 2)}</b><small>Ω</small></div><div class="lc-z"><span>Coupling</span><b>${fix(r.CdB, 2)}</b><small>dB</small></div>` + eoBox();
      $('l-res').innerHTML = `<div class="scroll"><table><thead><tr><th></th><th class="n">Even mode</th><th class="n">Odd mode</th><th></th></tr></thead><tbody>
        ${row2('Impedance', fix(r.Ze, 3), fix(r.Zo, 3), 'Ω', 'Both tracks driven the same way (even) or opposite (odd)')}
        ${row2('Effective εr', fix(r.eeE, 4), fix(r.eeO, 4), '')}
        ${row2('Unit propagation delay', fix(r.delayE, 2), fix(r.delayO, 2), 'ps/cm')}
        ${row2('Wavelength on the board', fix(r.lamE, 2), fix(r.lamO, 2), 'mm')}
        ${row2('Electrical length', fix(r.angE, 2), fix(r.angO, 2), '°')}
        ${row2('Conductor loss', fix(r.condE, 4), fix(r.condO, 4), 'dB')}
        ${row2('Dielectric loss', fix(r.dielE, 4), fix(r.dielO, 4), 'dB')}
      </tbody></table></div>
      <div class="scroll" style="margin-top:14px"><table><tbody>
        ${row('Coupling, C = (Ze − Zo)/(Ze + Zo)', `${fix(r.k, 4)} = ${fix(r.CdB, 2)} dB`, '', 'What a quarter-wave of this pair couples across')}
        ${row('Matched to √(Ze·Zo)', fix(r.Z0, 2), 'Ω', 'The system impedance this pair suits as a coupler')}
        ${row('Differential impedance, 2·Zo', fix(r.Zdiff, 2), 'Ω')}
        ${row('Common-mode impedance, Ze/2', fix(r.Zcomm, 2), 'Ω')}
        ${row('Electrical length, average', fix(r.ang, 2), '°')}
        ${row('Skin depth', fix(r.skin, 3), 'µm')}
      </tbody></table></div>`;
    } else {
      $('l-big').innerHTML = `<div class="lc-z"><span>Z₀</span><b>${fix(r.Z0, 2)}</b><small>Ω</small></div><div class="lc-z"><span>Electrical length</span><b>${fix(r.ang, 1)}</b><small>°</small></div><div class="lc-z"><span>λ/4 on the board</span><b>${fix(r.lamG / 4, 2)}</b><small>mm</small></div>`;
      $('l-res').innerHTML = `<div class="scroll"><table><tbody>
        ${row('Impedance Z₀', fix(r.Z0, 3), 'Ω', strip() ? '' : `${fix(r.Z0static, 3)} Ω at DC; microstrip impedance rises slowly with frequency`)}
        ${row('Effective εr', fix(r.eeff, 4), '', strip() ? 'A stripline is fully inside the dielectric, so it equals εr' : 'Part of the field is in air, so it is below εr')}
        ${row('Unit propagation delay', fix(r.delay, 2), 'ps/cm')}
        ${row('Wavelength on the board', fix(r.lamG, 2), 'mm')}
        ${row('Quarter-wave length', fix(r.lamG / 4, 3), 'mm')}
        ${row('Electrical length of L', fix(r.ang, 2), '°')}
        ${row('Conductor loss', fix(r.cond, 4), 'dB')}
        ${row('Dielectric loss', fix(r.diel, 4), 'dB')}
        ${row('Skin depth', fix(r.skin, 3), 'µm')}
      </tbody></table></div>`;
    }
    notes(r, warn);
  }
  function notes(r, warn) {
    const li = [];
    warn.forEach(w => li.push(`<li class="crit">${w}</li>`));
    if (cpl()) {
      if (s.kind === 'cms') li.push(`<li><b>Microstrip modes travel at different speeds</b> (εeff ${fix(r.eeE, 2)} even and ${fix(r.eeO, 2)} odd), because the odd mode has more of its field in the air. That spoils the isolation (directivity) of a microstrip coupler. Stripline does not have this problem: both modes travel at the same speed.</li>`);
      // tandem explanation with real numbers for this board
      const p = board(), z = s.z0sys, t3 = TL.fromCoupling(3.01, z), t8 = TL.fromCoupling(8.34, z);
      const a = TL.synthesize(s.kind, p, { Ze: t3.Ze, Zo: t3.Zo, deg: 90 }), b = TL.synthesize(s.kind, p, { Ze: t8.Ze, Zo: t8.Zo, deg: 90 });
      const g = x => x && x.ok ? (x.S < 0.01 ? `${(x.S * 1000).toFixed(1)} µm` : `${x.S.toFixed(3)} mm`) : 'not reachable';
      li.push(`<li><b>Why a tandem for 3 dB.</b> On this board one 3 dB section needs Z even ${fix(t3.Ze, 1)} Ω and Z odd ${fix(t3.Zo, 1)} Ω: a gap of <b>${g(a)}</b>, which no normal PCB can make. Two 8.34 dB sections joined in tandem add up to 3 dB, and each needs a gap of <b>${g(b)}</b>${b && b.ok ? ` with W ${b.W.toFixed(3)} mm and a quarter-wave of ${b.L.toFixed(2)} mm` : ''}.</li>`);
    } else {
      li.push(`<li><b>Wider track, lower impedance.</b> A wider track has more capacitance to ground, so Z₀ drops. A thicker substrate (bigger H) does the opposite.</li>`);
    }
    li.push(`<li class="dim">Same models as the KiCad PCB calculator: ${{ ms: 'Hammerstad–Jensen with Kirschning–Jansen dispersion', cms: 'Kirschning–Jansen coupled microstrip with Jansen’s thickness correction', sl: 'Wheeler and Cohn finite-thickness stripline', csl: 'Cohn’s coupled stripline with the fringe-capacitance thickness correction' }[s.kind]}. No solder mask and no top cover${strip() ? '; the strip sits in the middle' : ''}.</li>`);
    $('l-notes').innerHTML = `<ul class="lc-notes">${li.join('')}</ul>`;
  }

  /* ---------- synthesis ---------- */
  function synth() {
    const msg = $('l-synmsg'), p = board();
    const tgt = cpl() ? { Ze: s.Ze, Zo: s.Zo, deg: s.deg } : { Z0: s.Z0, deg: s.deg };
    if (cpl() && !(s.Ze > s.Zo)) { msg.innerHTML = '<span class="bad-t">Z even must be bigger than Z odd.</span>'; return; }
    const r = TL.synthesize(s.kind, p, tgt);
    if (!r.ok) { msg.innerHTML = `<span class="bad-t">Can't reach that on this board: the tracks would be far too thin or too close. Try a thicker board or weaker coupling.</span>`; return; }
    s.W = +r.W.toPrecision(4); if (cpl()) s.S = +r.S.toPrecision(4); s.L = +r.L.toPrecision(5); save();
    NUMS.forEach(k => { $('l-' + k).value = s[k]; });
    msg.innerHTML = `<span class="ok-t">✓</span> W ${s.W} mm${cpl() ? `, S ${s.S} mm` : ''}, L ${s.L} mm. Copied into Analyze.${r.exact === false ? ' <span class="bad-t">Closest possible: the stripline model has a small step when S = 5 × T.</span>' : ''}`;
    analyze();
  }

  /* ---------- events ---------- */
  $('lf').addEventListener('input', e => {
    const id = e.target.id;
    if (e.target.name === 'lkind') { s.kind = e.target.value; toForm(); }
    else if (id === 'l-pre') { s.pre = e.target.value; const v = PRE[s.pre]; if (v) { [s.er, s.tand, s.h, s.t] = v; toForm(); } }
    else if (id && id.startsWith('l-')) { const k = id.slice(2); if (NUMS.includes(k)) { s[k] = parseFloat(e.target.value); if (['er', 'tand', 'h', 't'].includes(k)) { s.pre = 'custom'; $('l-pre').value = 'custom'; } } }
    save(); analyze();
  });
  host.querySelector('.sheet').addEventListener('input', e => {
    const k = e.target.id && e.target.id.slice(2);
    if (k in s) s[k] = parseFloat(e.target.value);
    if (k === 'cdb' || k === 'z0sys') { const z = TL.fromCoupling(s.cdb, s.z0sys); if (isFinite(z.Ze)) { s.Ze = +z.Ze.toFixed(3); s.Zo = +z.Zo.toFixed(3); $('l-Ze').value = s.Ze; $('l-Zo').value = s.Zo; } cplHint(); }
    save(); if (['W', 'S', 'L'].includes(k)) analyze();
  });
  host.querySelector('.sheet').addEventListener('click', e => {
    if (e.target.id === 'l-syn') synth();
    const c = e.target.dataset && e.target.dataset.c;
    if (c) { s.cdb = +c; $('l-cdb').value = c; const z = TL.fromCoupling(s.cdb, s.z0sys); s.Ze = +z.Ze.toFixed(3); s.Zo = +z.Zo.toFixed(3); $('l-Ze').value = s.Ze; $('l-Zo').value = s.Zo; cplHint(); save(); }
  });
  host.querySelector('.sheet').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.closest('#l-tgt, .lc-cpl')) { e.preventDefault(); synth(); } });
  $('lf').addEventListener('submit', e => e.preventDefault());

  /* ---------- mode switch (coupler designer / line calculator) ---------- */
  function setMode(m) {
    const lines = m === 'lines';
    host.hidden = !lines; $('designer').hidden = lines;
    document.querySelectorAll('.modes button').forEach(b => b.setAttribute('aria-current', b.dataset.mode === m ? 'page' : 'false'));
    try { localStorage.setItem(MODEKEY, m); } catch (e) {}
    if (lines) analyze();
  }
  document.querySelectorAll('.modes button').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
  let start = 'design'; try { start = localStorage.getItem(MODEKEY) || 'design'; } catch (e) {}
  if (location.hash === '#lines') start = 'lines';
  toForm(); setMode(start);
  window.__lc = { get s() { return s; }, analyze, synth, setMode };
})();
