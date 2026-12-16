'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const sheet = $('sheet');
  const num = (x, n = 3) => isFinite(x) ? String(parseFloat(x.toPrecision(n))) : '–';
  const fmtL = v => v < 1e-6 ? num(v * 1e9) + ' nH' : num(v * 1e6) + ' µH';
  const fmtC = v => v < 1e-9 ? num(v * 1e12) + ' pF' : num(v * 1e9) + ' nF';
  const fmtR = v => v >= 1000 ? num(v / 1000) + ' kΩ' : num(v) + ' Ω';
  const fmtF = (v, n = 3) => v >= 1e9 ? num(v / 1e9, n) + ' GHz' : v >= 1e6 ? num(v / 1e6, n) + ' MHz' : num(v / 1e3, n) + ' kHz';
  const fmtLen = mm => mm >= 1000 ? num(mm / 1000) + ' m' : mm >= 10 ? num(mm) + ' mm' : mm.toFixed(2) + ' mm';
  const fmtV = (kind, v) => kind === 'L' ? fmtL(v) : kind === 'C' ? fmtC(v) : kind === 'R' ? fmtR(v) : num(v) + ' Ω';
  const sci = x => { const e = Math.floor(Math.log10(Math.abs(x))); return (x / 10 ** e).toFixed(3) + '×10' + String(e).replace(/[0-9]/g, c => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]); };
  const dBs = (x, d = 1) => x < -60 ? 'below −60' : x.toFixed(d).replace('-', '−');
  const band = c => `${num(c.f1 / funitOf(c.f2), 4)}–${fmtF(c.f2, 4)}`;
  const funitOf = f => f >= 1e9 ? 1e9 : f >= 1e6 ? 1e6 : 1e3;
  const ICON = {
    good: '<svg width="20" height="20" viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="12" fill="var(--good)"/><path d="M7.5 13.5l3.6 3.6 7.4-8" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    ok: '<svg width="22" height="22" viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="12" fill="var(--good)"/><path d="M7.5 13.5l3.6 3.6 7.4-8" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    bad: '<svg width="22" height="22" viewBox="0 0 26 26" aria-hidden="true"><rect x="1" y="1" width="24" height="24" rx="5" fill="var(--bad)"/><path d="M8 8l10 10M18 8L8 18" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/></svg>',
    busy: '<svg width="22" height="22" viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="11" fill="none" stroke="var(--ink-3)" stroke-width="2"/><path d="M13 7v6.5l4 2.5" fill="none" stroke="var(--ink-3)" stroke-width="2" stroke-linecap="round"/></svg>',
    crit: '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2l8.5 15h-17z" fill="var(--bad)"/><path d="M10 7.5v4.5M10 14.4v.2" stroke="#fff" stroke-width="1.9" stroke-linecap="round"/></svg>',
    warn: '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2l8.5 15h-17z" fill="var(--warn)"/><path d="M10 7.5v4.5M10 14.4v.2" stroke="#1a1a1a" stroke-width="1.9" stroke-linecap="round"/></svg>',
    tip: '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8.5" fill="none" stroke="var(--accent)" stroke-width="1.8"/><path d="M10 9v5M10 6v.2" stroke="var(--accent)" stroke-width="1.9" stroke-linecap="round"/></svg>'
  };

  /* ---------- form ---------- */
  const radio = name => document.querySelector(`input[name=${name}]:checked`).value;
  const val = id => parseFloat($(id).value);
  const PRESETS = { 'fr4-16': [4.4, 0.02, 1.6, 0.035], 'fr4-08': [4.4, 0.02, 0.8, 0.035], jlc4: [4.4, 0.02, 0.2104, 0.035], ro4350: [3.66, 0.0037, 0.508, 0.035] };
  const nways = () => radio('circuit') === 'wilkinson' ? +$('ways').value || 2 : 2;
  // coupled-line coupler: the coupling (dB) sets the expected through-minus-coupled level, used like a power split
  const coupSplit = C => { const K = Math.pow(10, -C / 20); return 20 * Math.log10(Math.sqrt(1 - K * K) / K); };
  // circuits with one input and two outputs (no fourth port to look at)
  const isTri = c => c === 'wilkinson' || c === 'wideq';
  // "270, 470 680" -> [270, 470, 680] (nH)
  const numList = s => [...new Set(String(s || '').split(/[^0-9.]+/).map(parseFloat).filter(v => v > 0))].sort((a, b) => a - b).slice(0, 12);
  const partsCfg = () => ({ lcSeries: $('lcSeries').value, rSeries: $('rSeries').value, qL: val('qL'), qC: val('qC'),
    stock: numList($('lstock').value).map(v => v * 1e-9), lmax: val('lmax') > 0 ? val('lmax') * 1e-9 : 0, lres: val('lmax') > 0 && val('lres') > 0 ? val('lres') : 0 });
  // how one inductor of the design is made from the parts the user has: "470 + 470 nH", "3 × 270 nH"
  const chainTxt = (v, parts) => { const m = RF.lMake(v, parts); return m.n < 2 ? '' : m.p.every(x => Math.abs(x / m.p[0] - 1) < 1e-6) ? `${m.n} × ${fmtL(m.p[0])}` : m.p.map(fmtL).join(' + '); };
  function readCfg() {
    const mult = { kHz: 1e3, MHz: 1e6, GHz: 1e9 }[$('funit').value];
    if (radio('circuit') === 'coupled') {
      const C = val('coup'), sp = isFinite(C) && C > 0 ? coupSplit(C) : 0;
      return {
        circuit: 'coupled', tech: radio('tech'), f1: val('f1') * mult, f2: val('f2') * mult, z0: val('z0'), coup: C,
        sections: +radio('sections'), cells: 1, optimise: false, split: 0, ways: 2, topo: 'star', jx: $('jx').value || 'c',
        spec: { rl: val('spec'), imb: val('imbT') > 0 ? val('imbT') : 1, ph: 5, split: sp },
        sub: { er: val('er'), tand: val('tand'), h: val('h'), b: val('b'), t: val('t'), wmin: val('wmin') },
        parts: partsCfg(),
        tol: { L: val('tolL') / 100, C: val('tolC') / 100, R: val('tolR') / 100, er: val('tolEr'), w: val('tolW') / 100 }
      };
    }
    if (radio('circuit') === 'wideq') return {
      circuit: 'wideq', tech: 'lumped', f1: val('f1') * mult, f2: val('f2') * mult, z0: val('z0'),
      sections: +radio('sections'), cells: +radio('cells'), optimise: $('opt').checked, split: 0, ways: 2, topo: 'star', jx: 'o',
      spec: { rl: val('spec'), imb: val('imbW') > 0 ? val('imbW') : 1, ph: val('phT') > 0 ? val('phT') : 10, split: 0 },
      sub: { er: val('er'), tand: val('tand'), h: val('h'), b: val('b'), t: val('t'), wmin: val('wmin') }, parts: partsCfg(),
      tol: { L: val('tolL') / 100, C: val('tolC') / 100, R: val('tolR') / 100, er: val('tolEr'), w: val('tolW') / 100 }
    };
    return {
      circuit: radio('circuit'), tech: radio('tech'), f1: val('f1') * mult, f2: val('f2') * mult, z0: val('z0'),
      sections: ((nways() > 2 ? 0 : val('split') || 0) !== 0 && radio('circuit') !== 'ratrace') || (nways() > 2 && radio('topo') === 'star') ? 1 : +radio('sections'), cells: +radio('cells'), optimise: $('opt').checked,
      split: nways() > 2 ? 0 : val('split') || 0, ways: nways(), topo: radio('topo'), jx: $('jx').value || 'c',
      spec: { rl: val('spec'), imb: 0.5, ph: 5, split: nways() > 2 ? 0 : val('split') || 0 },
      sub: { er: val('er'), tand: val('tand'), h: val('h'), b: val('b'), t: val('t'), wmin: val('wmin') },
      parts: partsCfg(),
      tol: { L: val('tolL') / 100, C: val('tolC') / 100, R: val('tolR') / 100, er: val('tolEr'), w: val('tolW') / 100 }
    };
  }
  function problem(c) {
    const pos = v => isFinite(v) && v > 0;
    if (c.circuit === 'coupled') {
      if (c.tech === 'lumped') return 'A coupled-line coupler is made of two tracks running side by side, so it needs a board. Choose Microstrip or Stripline under “Build it with”.';
      if (!(c.coup >= 1 && c.coup <= 30)) return 'Enter a coupling between 1 and 30 dB. 3 dB is an equal split (a 90° hybrid); 10 or 20 dB are common for sampling a signal.';
    }
    if (!isFinite(c.split) || Math.abs(c.split) > 10) return 'Enter a power split between −10 and 10 dB. Beyond that the line impedances cannot be built.';
    if (!pos(c.f1) || !pos(c.f2)) return 'Enter both ends of the frequency band as positive numbers.';
    if (c.f2 <= c.f1) return 'The band must end at a higher frequency than it starts. Swap the two values.';
    if (c.f2 / c.f1 > 8) return 'This band is wider than 8:1. None of these circuits can cover it. Try a narrower band.';
    if (!pos(c.z0)) return 'Enter the system impedance in ohms, for example 50.';
    if (!(c.spec.rl >= 3 && c.spec.rl <= 40)) return 'Enter a target between 3 and 40 dB.';
    if (c.tech !== 'lumped') {
      if (!(c.sub.er > 1)) return 'The dielectric constant must be greater than 1.';
      if (!(c.sub.tand >= 0) || !(c.sub.t >= 0)) return 'Loss tangent and copper thickness cannot be negative.';
      if (c.tech === 'ms' && !pos(c.sub.h)) return 'Enter the board thickness in mm.';
      if (c.tech === 'sl' && !(c.sub.b > 2.5 * c.sub.t)) return 'The ground-to-ground spacing must be several times the copper thickness.';
    } else {
      if (!pos(c.parts.qL) || !pos(c.parts.qC)) return 'Enter the inductor and capacitor Q as positive numbers.';
      if ($('lstock').value.trim() && !c.parts.stock.length) return 'Type your inductor values as numbers in nH, for example 270, 470, 680.';
      // a chain of more than about eight parts is not something anyone should build
      const need = 0.7 * c.z0 / (Math.PI * (c.f1 + c.f2)), big = Math.max(c.parts.lmax || 0, ...c.parts.stock);
      if (c.parts.stock.length && Math.max(...c.parts.stock) < need / 60) return `${fmtL(Math.max(...c.parts.stock))} is far too small for this band. Type your values in nH: 0.47 µH is 470.`;
      if (big > 0 && need / big > 8) return `Your biggest inductor, ${fmtL(big)}, is far too small for this band. The circuit needs inductors of roughly ${fmtL(need)}, which would take more than 8 in series. Get bigger inductors, or clear “My inductors” to see the values you need.`;
    }
    return null;
  }
  function syncForm() {
    const circuit = radio('circuit');
    // a coupled-line coupler cannot be made from L and C parts: move to microstrip once, and keep the L-C choice off
    const cl = circuit === 'coupled', wq = circuit === 'wideq', lt = $('t-l');
    if (cl && lt.checked) $('t-ms').checked = true;
    lt.disabled = cl; lt.parentElement.style.opacity = cl ? .45 : ''; lt.parentElement.title = cl ? 'A coupled-line coupler needs a board' : '';
    // the wideband splitter is the other way round: only L and C parts
    if (wq) lt.checked = true;
    ['t-ms', 't-sl'].forEach(id => { const e = $(id); e.disabled = wq; e.parentElement.style.opacity = wq ? .45 : ''; e.parentElement.title = wq ? 'This circuit is made of L and C parts' : ''; });
    $('row-wideq').hidden = !wq;
    const tech = radio('tech'), lumped = tech === 'lumped';
    $('row-coup').hidden = !cl;
    $('row-sections').hidden = circuit === 'ratrace';
    const W = nways(), star = radio('topo') === 'star';
    $('row-ways').hidden = circuit !== 'wilkinson'; $('topo-seg').hidden = W < 3; $('row-split').hidden = W > 2 || cl || wq;
    if (cl) {
      const C = parseFloat($('coup').value), N = +radio('sections'), ok = C >= 1 && C <= 30;
      const K = Math.pow(10, -(ok ? C : 3) / 20), k = Math.sin(Math.asin(K) / N), kd = -20 * Math.log10(k);
      const pc = K * K, pt = 1 - pc, row = (n, p) => `<span class="sp-row"><span>${n}</span><b>${(10 * Math.log10(p)).toFixed(2).replace('-', '−')} dB</b><span class="sp-bar"><i style="width:${(100 * p).toFixed(1)}%"></i></span><span>${Math.round(100 * p)}%</span></span>`;
      $('coup-hint').innerHTML = `How much of the input goes to the <b>coupled</b> port. <b>3 dB = equal split</b> (a 90° hybrid); 10 or 20 dB takes a small sample.`
        + (ok ? `<span class="sp-box">${row('Through', pt)}${row('Coupled', pc)}</span>` : '')
        + (ok && N > 1 ? `With ${N} sections in tandem each one only needs <b>${kd.toFixed(2).replace('-', '−')} dB</b> (looser, so a wider gap you can actually etch).` : '');
      $('sec-hint').innerHTML = '<b>Sections in tandem.</b> 1 = a single quarter-wave pair (fine for 6 dB and weaker). 2 = the classic tandem: two 8.34 dB sections make 3 dB. 3 = looser sections and a wider band, joined with crossovers (0 Ω jumpers).';
    }
    $('ways-hint').innerHTML = W < 3 ? 'For 3 to 8 outputs, pick a number here.'
      : star ? `<b>Star:</b> Wilkinson’s original. ${W} quarter-wave arms of Z₀·√${W}, and every output tied to one shared centre point by a resistor of Z₀. Simple, but for 3+ outputs the resistors cannot be laid flat on a PCB without a jumper.`
      : `<b>Tree:</b> 2-way Wilkinsons feeding 2-way Wilkinsons. ${W & (W - 1) ? 'An odd split uses an unequal stage, and short paths get a phase-matching line so all outputs stay in phase. ' : ''}Lies flat on a PCB, which is why real boards use it.`;
    const sp = W > 2 || wq ? 0 : parseFloat($('split').value) || 0, uneq = sp !== 0;
    {
      const nm = circuit === 'wilkinson' ? ['Output 1', 'Output 2'] : circuit === 'branchline' ? ['Through', 'Coupled'] : ['Output A', 'Output B'];
      const v = isFinite(sp) ? sp : 0, r = Math.pow(10, v / 10), p1 = r / (1 + r), p2 = 1 / (1 + r);
      const row = (n, p) => `<span class="sp-row"><span>${n}</span><b>${(10 * Math.log10(p)).toFixed(2).replace('-', '−')} dB</b><span class="sp-bar"><i style="width:${(100 * p).toFixed(1)}%"></i></span><span>${Math.round(100 * p)}%</span></span>`;
      $('split-hint').innerHTML = `The <b>difference</b> between the two outputs, not the level of each. <b>0 dB = equal split</b> (each output gets half the power, −3.01 dB).`
        + `<span class="sp-box">${row(nm[0], p1)}${row(nm[1], p2)}</span>`
        + (v === 0 ? 'Type a positive number to give ' + nm[0] + ' more power, or a negative number to give ' + nm[1] + ' more.' : `${v > 0 ? nm[0] : nm[1]} gets ${num(Math.abs(v))} dB more. ${v > 0 ? 'A negative value would favour ' + nm[1] : 'A positive value would favour ' + nm[0]} instead.`);
    }
    const lock = !cl && (uneq || (W > 2 && star));
    document.querySelectorAll('input[name=sections]').forEach(e => { e.disabled = lock; });
    $('row-sections').style.opacity = lock ? .55 : '';
    $('grp-lumped').hidden = !lumped; $('grp-board').hidden = lumped; $('lab-jx').hidden = radio('tech') !== 'ms';
    if (cl) { $('lab-h').hidden = tech !== 'ms'; $('lab-b').hidden = tech !== 'sl'; $('row-preset').hidden = tech !== 'ms'; document.querySelectorAll('[data-l]').forEach(e => e.hidden = true); document.querySelectorAll('[data-d]').forEach(e => e.hidden = false); return; }
    if (W > 2 && star) { $('sec-hint').textContent = 'The star uses one section in this version. For a wider band, use the tree with 2 or 3 sections.'; return; }
    if (W > 2) { $('sec-hint').textContent = 'Sections of each equal 2-way stage. Uneven stages (for odd numbers of outputs) use one section.'; return; }
    if (uneq && circuit !== 'ratrace') { $('sec-hint').textContent = 'An unequal split uses one section in this version.'; return; }
    $('sec-hint').textContent = wq ? 'Sections of the splitter at the front. 3 is the right choice for a 3:1 band such as 10–30 MHz: most real builds pass. 2 saves two inductors but leaves almost no margin.' : circuit === 'branchline'
      ? 'Sections along each through line. 1 is the classic 4-arm square (2 branches), 2 adds a third branch, 3 a fourth. More sections cover a wider band but need very thin, high-impedance branches.'
      : 'More sections cover a wider band, with more parts and a little more loss.';
    $('grp-lumped').hidden = !lumped; $('grp-board').hidden = lumped; $('lab-jx').hidden = radio('tech') !== 'ms';
    $('lab-h').hidden = tech !== 'ms'; $('lab-b').hidden = tech !== 'sl'; $('row-preset').hidden = tech !== 'ms';
    document.querySelectorAll('[data-l]').forEach(e => e.hidden = !lumped);
    document.querySelectorAll('[data-d]').forEach(e => e.hidden = lumped);
  }
  const SAVE = 'rf-coupler-designer-v1';
  function saveForm() {
    try {
      const o = {}; document.querySelectorAll('#form input, #form select').forEach(e => { if (e.type === 'radio') { if (e.checked) o['r:' + e.name] = e.value; } else o[e.id] = e.type === 'checkbox' ? e.checked : e.value; });
      localStorage.setItem(SAVE, JSON.stringify(o));
    } catch (e) { /* storage unavailable: nothing to do */ }
  }
  function loadForm() {
    try {
      const o = JSON.parse(localStorage.getItem(SAVE) || 'null'); if (!o) return;
      Object.keys(o).forEach(k => {
        if (k.startsWith('r:')) { const e = document.querySelector(`input[name=${k.slice(2)}][value="${o[k]}"]`); if (e) e.checked = true; }
        else { const e = $(k); if (e) { if (e.type === 'checkbox') e.checked = o[k]; else e.value = o[k]; } }
      });
    } catch (e) { /* ignore */ }
  }


  /* ---------- shareable links: the whole form in the address (#d-...) ---------- */
  // Fixed order. Radios by name, the rest by id. Only letters, digits and hyphens, so the link
  // survives everywhere (dots become "p": 2.5 -> 2p5).
  const LINK = ['r:circuit', 'r:tech', 'r:sections', 'r:cells', 'opt', 'f1', 'f2', 'funit', 'z0', 'spec', 'preset', 'er', 'tand', 'h', 'b', 't', 'wmin', 'lcSeries', 'rSeries', 'qL', 'qC', 'tolL', 'tolC', 'tolR', 'tolEr', 'tolW', 'split', 'ways', 'r:topo', 'jx', 'coup', 'imbT', 'phT', 'imbW', 'lmax', 'lres', 'lstock'];
  const BLANK = new Set(['lmax', 'lres', 'lstock']);   // these may be empty; the link says so with an x
  const SITE = 'https://mohamed-bucheeri.github.io/rf-coupler-designer/';
  const PRE = { 'fr4-16': 'a', 'fr4-08': 'b', jlc4: 'c', ro4350: 'd', custom: 'e' };
  const enc = v => String(v).trim().replace(/^-/, 'm').replace(/\./g, 'p').replace(/[^A-Za-z0-9]/g, '');
  const dec = v => v.replace(/p/g, '.').replace(/^m/, '-');
  function linkCode() {
    return 'd-' + LINK.map(k => {
      if (k.startsWith('r:')) { const e = document.querySelector(`input[name=${k.slice(2)}]:checked`); return enc(e ? e.value : ''); }
      const e = $(k); if (!e) return '';
      if (e.type === 'checkbox') return e.checked ? '1' : '0';
      if (k === 'preset') return PRE[e.value] || 'e';
      if (k === 'funit') return { kHz: 'k', MHz: 'M', GHz: 'G' }[e.value];
      if (k === 'lstock') return numList(e.value).map(enc).join('q') || 'x';      // 270, 470, 680 -> 270q470q680
      if (BLANK.has(k) && !(parseFloat(e.value) > 0)) return 'x';
      return enc(e.value);
    }).join('-');
  }
  function applyLink(code) {
    if (!/^d-/.test(code || '')) return false;
    const parts = code.slice(2).split('-');
    if (parts.length < 10) return false;
    LINK.forEach((k, i) => {
      const v = parts[i]; if (BLANK.has(k) && (v == null || v === '' || v === 'x')) { $(k).value = ''; return; }   // an older link has no inductor limit
      if (k === 'lstock') { $(k).value = v.split('q').map(dec).join(', '); return; }
      if (v == null || v === '') return;
      if (k.startsWith('r:')) { const e = document.querySelector(`input[name=${k.slice(2)}][value="${v}"]`); if (e) e.checked = true; return; }
      const e = $(k); if (!e) return;
      if (e.type === 'checkbox') e.checked = v === '1';
      else if (k === 'preset') { const p = Object.keys(PRE).find(x => PRE[x] === v); if (p) e.value = p; }
      else if (k === 'funit') { const u = { k: 'kHz', M: 'MHz', G: 'GHz' }[v]; if (u) e.value = u; }
      else if (e.tagName === 'SELECT') { if ([...e.options].some(o => o.value === v)) e.value = v; }
      else e.value = dec(v);
    });
    return true;
  }
  function writeHash() {
    const h = '#' + linkCode();
    try { if (location.hash !== h) history.replaceState(null, '', h); } catch (e) { /* not allowed here: the Copy link button still works */ }
  }
  const shareUrl = () => (/github\.io$/.test(location.hostname) ? location.href.split('#')[0] : SITE) + '#' + linkCode();

  /* ---------- measured data (Touchstone) ---------- */
  // Port order assumed in the file: 1 input, 2 output 1 / through, 3 output 2 / coupled, 4 isolated.
  const MODES = {
    wilkinson: [['io1', 'Input → Output 1 (other output terminated)'], ['io2', 'Input → Output 2 (other output terminated)'], ['iso', 'Output 1 → Output 2 (isolation)']],
    hybrid: [['io1', 'Input → Through'], ['io2', 'Input → Coupled'], ['iso', 'Input → Isolated']],
    nway: [['io1', 'Input → one output (the others terminated)'], ['iso', 'One output → another output (isolation)']]
  };
  function measMap() {
    if (!meas || !st) return null;
    const w = isTri(st.d.circuit), n = meas.n, m = {}, W = st.d.ways || 2;
    if (W > 2) {
      // N-way: port 1 input, ports 2..N+1 outputs
      if (n === 2) { if (measMode === 'iso') m.iso = [1, 0]; else { m.s11 = [0, 0]; m.thru = [1, 0]; m.s22 = [1, 1]; } return m; }
      if (n !== W + 1) return { unusable: `A ${n}-port file does not match this ${W}-way divider. It needs ${W + 1} ports (an .s${W + 1}p file), or a 2-port file for one path.` };
      const outs = Array.from({ length: W }, (_, j) => j + 1), pairs = [];
      outs.forEach(j => outs.forEach(k => { if (k > j) pairs.push([k, j]); }));
      m.s11 = [0, 0]; m.s22 = outs.map(j => [j, j]); m.iso = pairs; m.thru = outs.map(j => [j, 0]); m.coup = { min: outs.map(j => [j, 0]) };
      return m;
    }
    if (n === 2) {
      if (measMode === 'iso') m.iso = [1, 0];
      else { m.s11 = [0, 0]; if (w) { m[measMode === 'io2' ? 'coup' : 'thru'] = [1, 0]; m.s22 = [1, 1]; } else m[measMode === 'io1' ? 'thru' : 'coup'] = [1, 0]; }
    } else if (w && n === 3) { m.s11 = [0, 0]; m.s22 = [[1, 1], [2, 2]]; m.iso = [2, 1]; m.thru = [1, 0]; m.coup = [2, 0]; }
    else if (!w && n === 4) { m.s11 = [0, 0]; m.iso = [3, 0]; m.thru = [1, 0]; m.coup = [2, 0]; }
    else if (!w && n === 3) { m.s11 = [0, 0]; m.thru = [1, 0]; m.coup = [2, 0]; }
    else return { unusable: `A ${n}-port file does not match a ${w ? '3-port splitter' : '4-port hybrid'}.` };
    return m;
  }
  function measCurves(freqs) {
    const map = measMap(); if (!map || map.unusable) return null;
    const out = {}, f = meas.f, n = f.length;
    const dbAt = (r, i, j) => { const c = meas.S[r][i][j]; return 10 * Math.log10(c.re * c.re + c.im * c.im + 1e-30); };
    const val = (r, p) => p.min ? Math.min(...p.min.map(q => dbAt(r, q[0], q[1]))) : Array.isArray(p[0]) ? Math.max(...p.map(q => dbAt(r, q[0], q[1]))) : dbAt(r, p[0], p[1]);
    for (const k in map) {
      out[k] = freqs.map(x => {
        if (x < f[0] || x > f[n - 1]) return NaN;
        let a = 0, b = n - 1; while (b - a > 1) { const c = (a + b) >> 1; if (f[c] <= x) a = c; else b = c; }
        const t = f[b] === f[a] ? 0 : (x - f[a]) / (f[b] - f[a]);
        return val(a, map[k]) * (1 - t) + val(b, map[k]) * t;
      });
    }
    return out;
  }
  function measSummary() {
    if (!meas || !st) return '';
    const map = measMap();
    if (map && map.unusable) return `<p class="note">${map.unusable}${NW() ? '' : ' Use a 3-port file for a Wilkinson, a 4-port file for a hybrid, or a 2-port file and say which pair it measured.'}</p>`;
    const fb = RF.linspace(st.cfg.f1, st.cfg.f2, 81), c = measCurves(fb), w = isTri(st.d.circuit);
    const inband = fb.some((x, i) => Object.values(c).some(a => isFinite(a[i])));
    if (!inband) return `<p class="note">The file covers ${fmtF(meas.f[0])}–${fmtF(meas.f[meas.f.length - 1])}, which does not overlap your band.</p>`;
    const worst = k => Math.max(...c[k].filter(isFinite)), rows = [];
    // simulated loss to one output, at the same in-band points the measured file covers
    const simRange = k => { const sim = RF.linspace(st.cfg.f1, st.cfg.f2, 81), net = st.d.build(st.use, { real: true, phys: st.phys }), a = [];
      sim.forEach((x, i) => { if (!isFinite(c[k][i])) return; a.push(-RF.figures(st.d.circuit, RF.simulate(net, x), st.cfg.spec.split || 0)[k]); });
      return a.length ? Math.min(...a).toFixed(2) + '–' + Math.max(...a).toFixed(2) + ' dB' : '–'; };
    if (c.s11) rows.push(['Input match, worst', dBs(worst('s11')) + ' dB', dBs(st.sum.use.s11) + ' dB']);
    if (c.s22) rows.push(['Output match, worst', dBs(worst('s22')) + ' dB', dBs(st.sum.use.s22) + ' dB']);
    if (c.iso) rows.push(['Isolation, worst', dBs(worst('iso')) + ' dB', dBs(st.sum.use.iso) + ' dB']);
    const lossTxt = k => { const a = c[k].filter(isFinite).map(v => -v); return Math.min(...a).toFixed(2) + '–' + Math.max(...a).toFixed(2) + ' dB'; };
    if (NW() && c.coup) {
      const a = c.thru.map((v, i) => -v).concat(c.coup.map(v => -v)).filter(isFinite);
      rows.push(['Loss to each output', Math.min(...a).toFixed(2) + '–' + Math.max(...a).toFixed(2) + ' dB', `${st.sum.use.ilMin.toFixed(2)}–${st.sum.use.ilMax.toFixed(2)} dB`]);
      rows.push(['Spread between outputs, worst', Math.max(...c.thru.map((v, i) => v - c.coup[i]).filter(isFinite)).toFixed(2) + ' dB', st.sum.use.imb.toFixed(2) + ' dB']);
      // phase spread straight from the file, at the measured points inside the band
      let ps = 0; meas.f.forEach((x, r) => { if (x < st.cfg.f1 || x > st.cfg.f2) return; const p0 = Math.atan2(meas.S[r][1][0].im, meas.S[r][1][0].re) * 180 / Math.PI; let lo = 0, hi = 0;
        for (let j = 2; j <= st.d.ways; j++) { const q = RF.wrap(Math.atan2(meas.S[r][j][0].im, meas.S[r][j][0].re) * 180 / Math.PI - p0); lo = Math.min(lo, q); hi = Math.max(hi, q); } ps = Math.max(ps, hi - lo); });
      rows.push(['Phase spread between outputs, worst', ps.toFixed(1) + '°', st.sum.use.phErr.toFixed(1) + '°']);
    } else if (c.thru) rows.push([w ? (NW() ? 'Loss to this output' : 'Loss to output 1') : 'Loss to through', lossTxt('thru'), NW() ? `${st.sum.use.ilMin.toFixed(2)}–${st.sum.use.ilMax.toFixed(2)} dB` : simRange('thru')]);
    if (c.coup && !NW()) rows.push([w ? 'Loss to output 2' : 'Loss to coupled', lossTxt('coup'), simRange('coup')]);
    const covered = meas.f[0] <= st.cfg.f1 && meas.f[meas.f.length - 1] >= st.cfg.f2;
    return `<div class="scroll" style="margin-top:12px"><table><thead><tr><th>Across ${band(st.cfg)}</th><th class="n use">Measured</th><th class="n">Simulated</th></tr></thead><tbody>${rows.map(r => `<tr><td>${r[0]}</td><td class="n use">${r[1]}</td><td class="n dim">${r[2]}</td></tr>`).join('')}</tbody></table></div>${covered ? '' : `<p class="note">The file only covers part of your band (${fmtF(meas.f[0])}–${fmtF(meas.f[meas.f.length - 1])}); worst values are for that part.</p>`}`;
  }
  function readMeas(file) {
    const m = /\.s(\d)p$/i.exec(file.name);
    if (!m || +m[1] < 2 || +m[1] > 9) { measErr = 'Choose a Touchstone file ending in .s2p to .s9p.'; meas = null; render(); return; }
    const r = new FileReader();
    r.onload = () => {
      try { meas = Object.assign(RF.parseTouchstone(String(r.result), +m[1]), { name: file.name }); measErr = ''; }
      catch (e) { meas = null; measErr = `Couldn't read ${file.name}: ${e.message}`; }
      render();
    };
    r.onerror = () => { measErr = `Couldn't open ${file.name}.`; render(); };
    r.readAsText(file);
  }


  /* ---------- Qucs-S export (format of Qucs-S 26.x .sch files) ---------- */
  // Every part is placed on a grid. Each pin gets a short wire carrying the name of its net;
  // wires with the same label are connected in Qucs-S, so no long wiring is needed.
  // Ideal lines use TLIN, whose length is in air: a quarter-wave is c / (4·f0).

  /* T-junctions (MTEE) in the Qucs-S board schematic. MTEE pins: 1 at (−30, 0), 2 at (30, 0), 3 at (0, 30), mirrored
     to (0, −30). The terminal that stayed on the junction node sits on that node; the body goes on the free side and
     the other two pins take the arms by where their far ends are. Returns extra node positions, the parts and the
     direction used at each kept node. */
  function placeTees(net, pos, loopEl) {
    const tees = net.els.filter(e => e.t === 'NP' && e.kind === 'tee'), owner = {}, extra = {}, parts = [], usedAt = [];
    tees.forEach(e => e.nodes.forEach((t, k) => { if (k !== e.keep) owner[t] = e.nodes[e.keep]; }));
    const at = n => pos[n] || pos[owner[n]];
    const far = (el, n) => at(el.a === n ? el.b : el.a);
    tees.forEach(e => {
      const n0 = e.nodes[e.keep], P = pos[n0], W = e.W;
      let C, mirror, W1, W2;
      if (e.keep === 2) {
        const s2 = e.armEls[2], o = s2 && far(s2, n0), up = !(o && o[1] < P[1]);
        C = [P[0], P[1] + (up ? -30 : 30)]; mirror = up ? 0 : 1; usedAt.push([n0, up ? 'U' : 'D']);
        const [e0, e1] = [e.armEls[0], e.armEls[1]], o0 = far(e0, e.nodes[0]), o1 = far(e1, e.nodes[1]);
        let left0;
        if (e0 === loopEl || e1 === loopEl) { const nl = e0 === loopEl ? o1 : o0, loopLeft = nl[0] > P[0]; left0 = (e0 === loopEl) === loopLeft; }
        else if ((o0[0] - P[0]) * (o1[0] - P[0]) < 0) left0 = o0[0] < o1[0];
        else left0 = o0[1] <= o1[1];
        const [kl, kr] = left0 ? [0, 1] : [1, 0];
        extra[e.nodes[kl]] = [C[0] - 30, C[1]]; extra[e.nodes[kr]] = [C[0] + 30, C[1]]; W1 = W[kl]; W2 = W[kr];
      } else {
        const ko = 1 - e.keep, oo = far(e.armEls[ko], e.nodes[ko]), right = oo[0] > P[0];
        C = [P[0] + (right ? 30 : -30), P[1]]; usedAt.push([n0, right ? 'R' : 'L']);
        extra[e.nodes[ko]] = [P[0] + (right ? 60 : -60), P[1]];
        W1 = right ? W[e.keep] : W[ko]; W2 = right ? W[ko] : W[e.keep];
        const o2 = far(e.armEls[2], e.nodes[2]), down = o2[1] > P[1]; mirror = down ? 0 : 1;
        extra[e.nodes[2]] = [C[0], C[1] + (down ? 30 : -30)];
      }
      const qn = v => parseFloat(v.toPrecision(6));
      parts.push(`<MTEE MS{N} 1 ${C[0]} ${C[1]} -26 ${mirror ? 20 : -100} ${mirror} 0 "Subst1" 1 "${qn(W1)} mm" 1 "${qn(W2)} mm" 1 "${qn(W[2])} mm" 1 "Hammerstad" 0 "Kirschning" 0 "26.85" 0 "showNumbers" 0>`);
    });
    return { extra, parts, usedAt };
  }

  // coupled-line coupler: sections in a row, MCOUPLED (board) or CTLIN (ideal). Pins: 1 top-left, 2 top-right,
  // 3 bottom-right, 4 bottom-left, so line A is 1→2 and line B runs 4→3 (our a1, a2, b2, b1).
  function qucsCoupled(kind) {
    const { d, cfg } = st, f0 = d.f0, C0 = RF.C0, board = kind === 'board' && cfg.tech === 'ms';
    const net = kind === 'board' ? d.build(st.use, { real: true, phys: st.phys }) : d.build(st.use);
    const q = v => parseFloat(v.toPrecision(6)), N = d.N, ph = st.phys[d.params.findIndex(p => p.kind === 'K')];
    const slb = kind === 'board' && cfg.tech === 'sl' && ph.ok;   // stripline board: CTLIN with the real mode impedances, εr and loss
    const dy = board ? 30 : 10, cy = 320, X = k => 320 + k * 320, yP = cy + dy + 200, comps = [], wl = [], pts = [];
    const W = (pa, label) => { for (let i = 1; i < pa.length; i++) wl.push(`  <${pa[i - 1][0]} ${pa[i - 1][1]} ${pa[i][0]} ${pa[i][1]} "${i === pa.length - 1 && label ? label : ''}" ${i === pa.length - 1 && label ? `${Math.min(pa[i - 1][0], pa[i][0]) + 4} ${Math.min(pa[i - 1][1], pa[i][1]) - 24} 0` : '0 0 0'} "">`); pa.forEach(p => pts.push(p)); };
    const pins = k => ({ a1: [X(k) - 30, cy - dy], a2: [X(k) + 30, cy - dy], b2: [X(k) + 30, cy + dy], b1: [X(k) - 30, cy + dy] });
    const len = board ? ph.len * 1e3 : C0 / f0 / 4 * 1e3, k0 = st.use[d.params.findIndex(p => p.kind === 'K')];
    const Ze = cfg.z0 * Math.sqrt((1 + k0) / (1 - k0)), Zo = cfg.z0 * Math.sqrt((1 - k0) / (1 + k0));
    for (let k = 0; k < N; k++) {
      comps.push(board ? `  <MCOUPLED MS${k + 1} 1 ${X(k)} ${cy} -40 40 0 0 "Subst1" 1 "${q(ph.W)} mm" 1 "${q(len)} mm" 1 "${q(ph.S)} mm" 1 "Kirschning" 0 "Kirschning" 0 "26.85" 0 "DC" 0>`
        : slb ? `  <CTLIN Line${k + 1} 1 ${X(k)} ${cy} -40 24 0 0 "${q(ph.Zeb)} Ohm" 1 "${q(ph.Zob)} Ohm" 1 "${q(ph.len * 1e3)} mm" 1 "${cfg.sub.er}" 1 "${cfg.sub.er}" 1 "${q(8.686 * ph.aE)} dB" 1 "${q(8.686 * ph.aO)} dB" 1 "26.85" 0>`
        : `  <CTLIN Line${k + 1} 1 ${X(k)} ${cy} -40 24 0 0 "${q(Ze)} Ohm" 1 "${q(Zo)} Ohm" 1 "${q(len)} mm" 1 "1" 0 "1" 0 "0 dB" 0 "0 dB" 0 "26.85" 0>`);
      const P = pins(k);
      if (k < N - 1) {
        const Q = pins(k + 1), yl = cy + dy + (k % 2 ? 110 : 60);
        W([P.a2, Q.a1]);
        W([P.b1, [P.b1[0] - 30, P.b1[1]], [P.b1[0] - 30, yl], [Q.b2[0] + 30, yl], [Q.b2[0] + 30, Q.b2[1]], Q.b2]);
      }
    }
    // ports: a wire out, the Pac hanging below its end, ground under it
    const port = (i, path) => { const Q = path[path.length - 1]; W(path, ['IN', 'THROUGH', 'COUPLED', 'ISOLATED'][i]);
      comps.push(`  <Pac P${i + 1} 1 ${Q[0]} ${Q[1] + 30} 18 -26 0 1 "${i + 1}" 1 "${q(cfg.z0)} Ohm" 1 "0 dBm" 0 "1 MHz" 0 "26.85" 0 "true" 0 "false" 0>`, `  <GND * 1 ${Q[0]} ${Q[1] + 60} 0 0 0 0>`); pts.push([Q[0], Q[1] + 60]); };
    const F = pins(0), L = pins(N - 1), yT = cy - dy - 110;
    port(0, [F.a1, [F.a1[0], yT], [F.a1[0] - 90, yT]]);
    port(1, [L.a2, [L.a2[0], yT], [L.a2[0] + 90, yT]]);
    if (N === 1) { port(2, [F.b1, [F.b1[0], yP], [F.b1[0] - 90, yP]]); port(3, [F.b2, [F.b2[0], yP], [F.b2[0] + 90, yP]]); }
    else { port(2, [L.b1, [L.b1[0], yP], [L.b1[0] - 90, yP]]); port(3, [F.b2, [F.b2[0], yP], [F.b2[0] + 90, yP]]); }
    return qucsTail(kind, net, comps, wl, pts, yP + 60);
  }
  function qucsSch(kind) {
    if (st.d.circuit === 'coupled') return qucsCoupled(kind);
    const { d, cfg } = st, f0 = d.f0, C0 = RF.C0, board = kind === 'board', lossL = board && d.lumped;   // lossL: every inductor with its wire resistance
    const net = board ? d.build(st.use, { real: true, phys: st.phys }) : d.build(st.use);
    const q = v => parseFloat(v.toPrecision(6)), r10 = v => Math.round(v / 10) * 10;
    const unit = (v, k) => k === 'L' ? (v < 1e-6 ? q(v * 1e9) + ' nH' : q(v * 1e6) + ' uH') : k === 'C' ? (v < 1e-9 ? q(v * 1e12) + ' pF' : q(v * 1e9) + ' nF') : q(v) + ' Ohm';
    const portNames = d.ways > 2 ? ['IN'].concat(Array.from({ length: d.ways }, (_, j) => 'OUT' + (j + 1))) : d.circuit === 'wideq' ? ['IN', 'OUT_0', 'OUT_90'] : d.circuit === 'wilkinson' ? ['IN', 'OUT1', 'OUT2'] : (d.circuit === 'branchline' || d.circuit === 'coupled') ? ['IN', 'THROUGH', 'COUPLED', 'ISOLATED'] : ['SUM', 'OUT_A', 'OUT_B', 'DIFF'];
    const series = net.els.filter(e => e.a && e.b), shunts = net.els.filter(e => e.t !== 'NP' && (!e.a || !e.b));
    const pos = {}, portDir = {}, shuntPref = {}, m = d.m || 1;
    let loopEl = null, loopY = 0;
    // 1. where the main nodes go
    if (d.sch) {
      Object.assign(pos, d.sch.pos);
    } else if (d.circuit === 'wilkinson') {
      const N = d.N, S = d.lumped ? 160 : 220, x0 = 200, yt = 280, ym = 400, yb = 520;
      pos[1] = [x0, ym]; portDir[1] = 'L'; shuntPref[1] = ['R', 'D'];
      for (let br = 0; br < 2; br++) for (let k = 0; k < N; k++) for (let c = 0; c < m; c++) {
        const n = 2 + br * N * m + k * m + c; pos[n] = [x0 + 80 + (k * m + c + 1) * S, br ? yb : yt]; shuntPref[n] = br ? ['D', 'U'] : ['U', 'D'];
      }
      d.ports.slice(1).forEach(n => { portDir[n] = 'R'; });
    } else if (d.circuit === 'branchline') {
      const N = d.N, S = d.lumped ? 150 * m : 220, V = d.lumped ? 150 * m : 220, x1 = 240, y1 = 280;
      for (let j = 0; j <= N; j++) { pos[j + 1] = [x1 + j * S, y1]; pos[N + 2 + j] = [x1 + j * S, y1 + V]; shuntPref[j + 1] = ['U']; shuntPref[N + 2 + j] = ['D']; }
      const [p1, p2, p3, p4] = d.ports; portDir[p1] = 'L'; portDir[p2] = 'R'; portDir[p3] = 'R'; portDir[p4] = 'L';
    } else {
      const A = d.lumped ? 150 * m : 220, y = 300, order = [2, 1, 3, 4];
      order.forEach((n, i) => { pos[n] = [240 + i * A, y]; shuntPref[n] = ['U', 'D']; });
      portDir[2] = 'L'; portDir[4] = 'R'; portDir[1] = 'D'; portDir[3] = 'D';
      // the 3λ/4 arm runs round underneath; with T-junctions its ends sit on junction pins, so look through them
      const own = {}; net.els.filter(e => e.t === 'NP').forEach(e => e.nodes.forEach((t, k) => { if (k !== e.keep) own[t] = e.nodes[e.keep]; }));
      const og = x => own[x] || x;
      loopEl = series.find(e => (og(e.a) === 4 && og(e.b) === 2) || (og(e.a) === 2 && og(e.b) === 4)); loopY = y + 300;
    }
    // T-junctions (microstrip board only): extra node positions and MTEE parts
    const TJ = placeTees(net, pos, loopEl); Object.assign(pos, TJ.extra);
    // 2. nodes inside an arm (lumped cells): spread evenly along the chain between two placed nodes
    const adj = {}; series.forEach(e => { if (e === loopEl) return; (adj[e.a] = adj[e.a] || []).push(e.b); (adj[e.b] = adj[e.b] || []).push(e.a); });
    Object.keys(pos).map(Number).forEach(start => (adj[start] || []).forEach(nb => {
      if (pos[nb]) return; const chain = [start, nb];
      while (!pos[chain[chain.length - 1]]) { const cur = chain[chain.length - 1], nx = (adj[cur] || []).find(x => x !== chain[chain.length - 2]); if (nx == null) return; chain.push(nx); }
      const A = pos[start], B = pos[chain[chain.length - 1]], L = chain.length - 1;
      for (let i = 1; i < L; i++) { const n = chain[i]; pos[n] = [r10(A[0] + (B[0] - A[0]) * i / L), r10(A[1] + (B[1] - A[1]) * i / L)]; shuntPref[n] = A[0] === B[0] ? ['L', 'R'] : (A[1] > 400 ? ['D', 'U'] : ['U', 'D']); }
    }));
    // 3. drawing helpers
    const wide = d.circuit === 'wideq', seen = {}, LET = 'abcdefgh';
    const refOf = e => { const p = wide && d.params[e.p]; if (!p) return null; const k = seen[p.des] = (seen[p.des] || 0) + 1; return p.count > 1 ? p.des + LET[k - 1] : p.des; };
    const rsOf = e => (e.r || 0) + (e.q ? 2 * Math.PI * f0 * e.v * (e.qf == null ? 1 : e.qf) / e.q : 0);   // series resistance at the centre frequency
    const comps = [], wires = [], cnt = { R: 0, L: 0, C: 0, TL: 0, MS: 0, Rw: 0 }, used = {};
    const DIR = { L: [-1, 0], R: [1, 0], U: [0, -1], D: [0, 1] };
    const mark = (n, dir) => { (used[n] = used[n] || new Set()).add(dir); };
    const dirTo = (A, B) => A[0] === B[0] ? (B[1] < A[1] ? 'U' : 'D') : (B[0] < A[0] ? 'L' : 'R');
    TJ.usedAt.forEach(([n, dir]) => mark(n, dir)); TJ.parts.forEach(p => comps.push('  ' + p.replace('{N}', ++cnt.MS)));
    const wl = [];
    const wire = (A, B, label, net) => { if (A[0] === B[0] && A[1] === B[1]) return; wl.push({ a: A, b: B, label, net }); };
    const gnd = (P, rot) => comps.push(`  <GND * 1 ${P[0]} ${P[1]} 0 0 0 ${rot}>`);
    const part = (e, C, vertical) => {
      const rot = vertical ? 1 : 0, x = C[0], y = C[1], tx = vertical ? 20 : -26, ty = vertical ? -26 : 15, nm = refOf(e);
      let l;
      if (e.t === 'R') l = `<R ${nm || 'R' + ++cnt.R} 1 ${x} ${y} ${tx} ${ty} 0 ${rot} "${unit(e.v, 'R')}" 1 "26.85" 0 "0.0" 0 "0.0" 0 "26.85" 0 "european" 0>`;
      else if (e.t === 'L') l = `<L ${nm || 'L' + ++cnt.L} 1 ${x} ${y} ${tx} ${ty} 0 ${rot} "${unit(e.v, 'L')}" 1 "" 0>`;
      else if (e.t === 'C') l = `<C ${nm || 'C' + ++cnt.C} 1 ${x} ${y} ${tx} ${ty} 0 ${rot} "${unit(e.v, 'C')}" 1 "" 0 "neutral" 0>`;
      else if (board && e.m && cfg.tech === 'ms') l = `<MLIN MS${++cnt.MS} 1 ${x} ${y} ${tx} ${ty} 0 ${rot} "Subst1" 1 "${q(e.m.W)} mm" 1 "${q(e.len * 1e3)} mm" 1 "Hammerstad" 0 "Kirschning" 0 "26.85" 0 "DC" 0>`;
      else l = `<TLIN Line${++cnt.TL} 1 ${x} ${y} ${tx} ${ty} 0 ${rot} "${q(e.z)} Ohm" 1 "${q(e.th0 / (2 * Math.PI) * C0 / f0 * 1e3)} mm" 1 "0 dB" 0 "26.85" 0>`;
      comps.push('  ' + l);
      if (lossL && e.t === 'L' && rsOf(e) > 0) { const X = vertical ? [x, y + 80] : [x + 80, y]; comps.push(`  <R ${nm ? 'Rs_' + nm : 'Rw' + ++cnt.Rw} 1 ${X[0]} ${X[1]} ${tx} ${ty} 0 ${rot} "${wide ? 'R_' + d.params[e.p].des : num(rsOf(e), 3) + ' Ohm'}" 1 "26.85" 0 "0.0" 0 "0.0" 0 "26.85" 0 "european" 0>`);
        wires.push(vertical ? `  <${x} ${y + 30} ${x} ${y + 50} "" 0 0 0 "">` : `  <${x + 30} ${y} ${x + 50} ${y} "" 0 0 0 "">`);
        return vertical ? [[x, y - 30], [x, y + 110]] : [[x - 30, y], [x + 110, y]]; }
      return vertical ? [[x, y - 30], [x, y + 30]] : [[x - 30, y], [x + 30, y]];
    };
    // a two-terminal part between two aligned points: part in the middle, wires to each end
    const between = (e, A, B, na, nb) => {
      const vert = A[0] === B[0], off = lossL && e.t === 'L' && rsOf(e) > 0 ? 40 : 0, mid = [r10((A[0] + B[0]) / 2) - (vert ? 0 : off), r10((A[1] + B[1]) / 2) - (vert ? off : 0)], [p, r] = part(e, mid, vert);
      const forward = vert ? B[1] > A[1] : B[0] > A[0];
      const [pa, pb] = forward ? [p, r] : [r, p];
      wire(A, pa, '', na); wire(pb, B, '', nb);
    };
    if (d.sch) {
      // N-way: everything comes from the shared drawing plan
      const pl = planSch(net, TJ.extra, TJ.usedAt);
      pl.wires.forEach(w => wire(w.a, w.b, '', w.net));
      pl.parts.forEach(o => between(o.e, o.A, o.B, o.na, o.nb));
      pl.ports.forEach(o => { const P = o.P, v = DIR[o.dir], len = wide && o.i === 0 ? 180 : 80, Q = [P[0] + v[0] * len, P[1] + v[1] * len];   // wide: room for C0 beside the input
        wire(P, Q, portNames[o.i], o.node);
        comps.push(`  <Pac P${o.i + 1} 1 ${Q[0]} ${Q[1] + 30} 18 -26 0 1 "${o.i + 1}" 1 "${q(cfg.z0)} Ohm" 1 "0 dBm" 0 "1 MHz" 0 "26.85" 0 "true" 0 "false" 0>`); gnd([Q[0], Q[1] + 60], 0); });
      pl.shunts.forEach(o => { const P = o.P, v = DIR[o.dir], up = lossL && o.e.t === 'L' && rsOf(o.e) > 0 && (v[0] + v[1]) < 0 ? 140 : 60, C = [P[0] + v[0] * up, P[1] + v[1] * up], [p, r] = part(o.e, C, v[0] === 0);
        const near = (v[0] + v[1]) > 0 ? p : r, far = near === p ? r : p; wire(P, near, '', o.node); gnd(far, o.dir === 'U' ? 2 : 0); });
    }
    // 4. series parts
    if (!d.sch) series.forEach(e => {
      const A = pos[e.a], B = pos[e.b];
      if (e === loopEl) {
        const a1 = [A[0], loopY], b1 = [B[0], loopY];
        wire(A, a1); between(e, a1, b1); wire(b1, B); mark(e.a, 'D'); mark(e.b, 'D'); return;
      }
      if (A[0] === B[0] || A[1] === B[1]) { between(e, A, B); mark(e.a, dirTo(A, B)); mark(e.b, dirTo(B, A)); return; }
      const corner = [A[0], B[1]];             // go along the column first, then the row
      wire(A, corner); between(e, corner, B); mark(e.a, dirTo(A, corner)); mark(e.b, dirTo(B, corner));
    });
    // 5. ports: Pac below the end of a stub, ground under it
    if (!d.sch) net.ports.forEach((n, i) => {
      const P = pos[n], dir = portDir[n], v = DIR[dir], Q = [P[0] + v[0] * 80, P[1] + v[1] * 80];
      wire(P, Q, portNames[i]); mark(n, dir);
      comps.push(`  <Pac P${i + 1} 1 ${Q[0]} ${Q[1] + 30} 18 -26 0 1 "${i + 1}" 1 "${q(cfg.z0)} Ohm" 1 "0 dBm" 0 "1 MHz" 0 "26.85" 0 "true" 0 "false" 0>`);
      gnd([Q[0], Q[1] + 60], 0);
    });
    // 6. parts to ground: in a free direction from their node
    if (!d.sch) shunts.forEach(e => {
      const n = e.a || e.b, P = pos[n], tried = (shuntPref[n] || []).concat(['U', 'D', 'L', 'R']);
      const dir = tried.find(t => !(used[n] && used[n].has(t))) || 'D'; mark(n, dir);
      const v = DIR[dir], up = lossL && e.t === 'L' && rsOf(e) > 0 && (v[0] + v[1]) < 0 ? 140 : 60, C = [P[0] + v[0] * up, P[1] + v[1] * up], [p, r] = part(e, C, v[0] === 0);
      const near = (v[0] + v[1]) > 0 ? p : r, far = near === p ? r : p;
      wire(P, near); gnd(far, dir === 'U' ? 2 : 0);
    });
    splitWires(wl).forEach(w => wires.push(`  <${w.a[0]} ${w.a[1]} ${w.b[0]} ${w.b[1]} "${w.label || ''}" ${w.label ? `${Math.min(w.a[0], w.b[0]) + 4} ${Math.min(w.a[1], w.b[1]) - 24} 0` : '0 0 0'} "">`));
    return wide ? qucsWide(kind, comps, wires, Object.values(pos)) : qucsTail(kind, net, comps, wires, Object.values(pos), loopY);
  }

  // The wideband quad gets its own page: graphs, a table for every result, and the worst value of each across the band.
  function qucsWide(kind, comps, wires, pts) {
    const { d, cfg } = st, lossy = kind === 'board', q = v => parseFloat(v.toPrecision(6)), r10 = v => Math.round(v / 10) * 10, P = cfg.parts;
    const fq = v => v >= 1e9 ? q(v / 1e9) + ' GHz' : v >= 1e6 ? q(v / 1e6) + ' MHz' : q(v / 1e3) + ' kHz';
    // 40 steps across the band, so both band edges are rows of the tables
    const step = (cfg.f2 - cfg.f1) / 40, fa = cfg.f1 - 4 * step, fb = cfg.f2 + 8 * step, yb = r10(Math.max(...pts.map(p => p[1])) + (lossy ? 320 : 240)), B = `${q(cfg.f1)}:${q(cfg.f2)}`;
    const eqn = (n, x, list) => comps.push(`  <Eqn Eqn${n} 1 ${x} ${yb} -29 17 0 0 ${list.map(e => `"${e}" 1`).join(' ')} "yes" 0>`);
    comps.push(`  <.SP SP1 1 200 ${yb} 0 54 0 0 "lin" 1 "${fq(fa)}" 1 "${fq(fb)}" 1 "53" 1 "no" 0 "1" 0 "2" 0 "no" 0 "no" 0>`);
    eqn(1, 480, ['S11_dB=dB(S[1,1])', 'S22_dB=dB(S[2,2])', 'S33_dB=dB(S[3,3])', 'S32_dB=dB(S[3,2])', 'S21_dB=dB(S[2,1])', 'S31_dB=dB(S[3,1])', 'Imbalance_dB=dB(S[2,1])-dB(S[3,1])', 'SWR1=rtoswr(S[1,1])', 'SWR2=rtoswr(S[2,2])', 'SWR3=rtoswr(S[3,3])', 'PhaseDiff=phase(S[3,1]/S[2,1])']);
    if (lossy) {
      const L = d.params.map((p, i) => [p, i]).filter(([p]) => p.kind === 'L').map(([p, i]) => { const v = st.use[i], k = P.lres > 0 && P.lmax > 0 ? RF.lMake(v, P).kit : 0, a = [];
        if (k < 1) a.push(`2*pi*${q(d.f0)}*${q(v * (1 - k))}/QL`); if (k > 0) a.push(k * v === P.lmax ? 'Rkit' : `Rkit*${q(k * v / P.lmax)}`); return `R_${p.des}=${a.join('+')}`; });
      eqn(2, 1000, [`QL=${P.qL}`].concat(L.some(x => /Rkit/.test(x)) ? [`Rkit=${P.lres}`] : [], L));
    }
    eqn(3, 1500, ['S11', 'S22', 'S33', 'S32'].map(n => `${n}_max=max(${n}_dB,${B})`).concat(['SWR1', 'SWR2', 'SWR3'].map(n => `${n}_max=max(${n},${B})`), ['S21', 'S31'].map(n => `${n}_min=min(${n}_dB,${B})`), [`Imb_min=min(Imbalance_dB,${B})`, `Imb_max=max(Imbalance_dB,${B})`, `Phase_min=min(PhaseDiff,${B})`, `Phase_max=max(PhaseDiff,${B})`]));
    const col = ['#0000ff', '#ff0000', '#008000', '#ff8000'], gs = niceStep(fb - fa, 6), g0 = Math.floor(fa / gs) * gs, g1 = Math.ceil(fb / gs) * gs, yd = yb + 310 + 320, D = [], T = [];
    const rect = (x, vs, lo, st2, hi) => D.push(`  <Rect ${x} ${yd} 520 320 3 #c0c0c0 1 00 0 ${q(g0)} ${q(gs)} ${q(g1)} 0 ${lo} ${st2} ${hi} 1 -1 0.5 1 315 0 225 1 0 0 "" "" "">\n${vs.map((v, i) => `\t<"${v}" ${col[i]} 0 3 0 0 0 0>`).join('\n')}\n  <legend vis="1" x="0" y="30"/>\n  </Rect>`);
    rect(200, ['S21_dB', 'S31_dB', 'S11_dB', 'S32_dB'], -40, 5, 0); rect(820, ['PhaseDiff'], 60, 10, 120); rect(1440, ['SWR1', 'SWR2', 'SWR3'], 1, 0.25, 3);
    const tab2 = (t, x, y, w, h, vs) => { D.push(`  <Tab ${x} ${y + h} ${w} ${h} 3 #c0c0c0 1 00 1 1 1 1 1 0 1 1 1 0 1 301 315 0 225 1 0 0 "" "" "">\n${vs.map(v => `\t<"${v}" #0000ff 0 4 1 0 0 0>`).join('\n')}\n  <legend vis="0" x="0" y="0"/>\n  </Tab>`); T.push(`  <Text ${x} ${y - 35} 12 #000000 0 "${t}">`); };
    const y1 = yd + 190, y2 = y1 + 130, bt = `${fq(cfg.f1)} to ${fq(cfg.f2)}`;
    tab2(`Worst values, ${bt}: match and isolation (dB)`, 200, y1, 460, 50, ['S11_max', 'S22_max', 'S33_max', 'S32_max']);
    tab2('Worst SWR', 700, y1, 420, 50, ['SWR1_max', 'SWR2_max', 'SWR3_max']);
    tab2('Lowest output level and imbalance (dB)', 1160, y1, 480, 50, ['S21_min', 'S31_min', 'Imb_min', 'Imb_max']);
    tab2('Phase range (deg)', 1680, y1, 340, 50, ['Phase_min', 'Phase_max']);
    [['1. Match (dB): lower is better', 200, 360, ['S11_dB', 'S22_dB', 'S33_dB']], ['2. SWR: below 1.5', 600, 330, ['SWR1', 'SWR2', 'SWR3']], ['3. Isolation (dB)', 970, 190, ['S32_dB']], ['4. Output levels and imbalance (dB)', 1200, 420, ['S21_dB', 'S31_dB', 'Imbalance_dB']], ['5. Phase (deg): near 90', 1660, 220, ['PhaseDiff']]].forEach(([t, x, w, vs]) => tab2(t, x, y2, w, 960, vs));
    const ch = d.params.map((p, i) => p.kind === 'L' && chainTxt(st.use[i], P) ? `${p.des} = ${chainTxt(st.use[i], P).replace(/×/g, 'x')} in series` : '').filter(Boolean).join(', ');
    T.push(`  <Text 200 40 14 #000000 0 "${title().replace('°', ' deg')}, ${band(cfg).replace('–', ' to ')}">`, `  <Text 200 75 10 #000000 0 "Port 1 = input, port 2 = 0 deg output, port 3 = +90 deg output. Press F2. ${ch ? ch + '. ' : ''}${lossy ? 'Inductor losses: change QL' + (P.lres ? ' and Rkit' : '') + ' in Eqn2 to your measured values.' : 'Parts without losses.'} Made with RF Coupler Designer.">`);
    const name = title().replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') + (lossy ? '_with_losses' : '_ideal');
    return { name: name + '.sch', text: `<Qucs Schematic 26.1.99>
<Properties>
  <View=0,0,2400,${y2 + 1100},1,0,0>
  <Grid=10,10,1>
  <DataSet=${name}.dat>
  <DataDisplay=${name}.dpl>
  <OpenDisplay=0>
  <Script=${name}.m>
  <RunScript=0>
  <showFrame=0>
  <FrameText0=${title()} - RF Coupler Designer>
  <FrameText1=Drawn By:>
  <FrameText2=Date:>
  <FrameText3=Revision:>
</Properties>
<Symbol>
</Symbol>
<Components>
${comps.join('\n')}
</Components>
<Wires>
${wires.join('\n')}
</Wires>
<Diagrams>
${D.join('\n')}
</Diagrams>
<Paintings>
${T.join('\n')}
</Paintings>
` };
  }

  // shared end of every Qucs-S file: sweep, substrate, equations, plots and the file text
  function qucsTail(kind, net, comps, wires, pts, loopY) {
    const { d, cfg } = st, f0 = d.f0, C0 = RF.C0, board = kind === 'board';
    const q = v => parseFloat(v.toPrecision(6)), r10 = v => Math.round(v / 10) * 10;
    // 7. simulation, equations and plots below the circuit
    const ys = pts.map(p => p[1]), xs = pts.map(p => p[0]);
    const yb = r10(Math.max(...ys, loopY) + 220), xr = Math.max(...xs) + 200;
    const fa = st.freqs[0], fb = st.freqs[st.freqs.length - 1], fq = v => v >= 1e9 ? q(v / 1e9) + ' GHz' : v >= 1e6 ? q(v / 1e6) + ' MHz' : q(v / 1e3) + ' kHz';
    comps.push(`  <.SP SP1 1 200 ${yb} 0 54 0 0 "lin" 1 "${fq(fa)}" 1 "${fq(fb)}" 1 "301" 1 "no" 0 "1" 0 "2" 0 "no" 0 "no" 0>`);
    if (board && cfg.tech === 'ms') comps.push(`  <SUBST Subst1 1 420 ${yb + 40} -30 24 0 0 "${cfg.sub.er}" 1 "${cfg.sub.h} mm" 1 "${q(cfg.sub.t * 1000)} um" 1 "${cfg.sub.tand}" 1 "0.0172e-6" 1 "0.15e-6" 1>`);
    const np = net.ports.length, eqs = [];
    for (let i = 1; i <= np; i++) eqs.push(`S${i}1_dB=dB(S[${i},1])`);
    if (np === 3 || d.ways > 2) eqs.push('S22_dB=dB(S[2,2])', 'S32_dB=dB(S[3,2])');
    else eqs.push('Imbalance_dB=dB(S[2,1])-dB(S[3,1])');
    eqs.push('PhaseDiff=phase(S[2,1] / S[3,1])');
    comps.push(`  <Eqn Eqn1 1 640 ${yb} -29 17 0 0 ${eqs.map(x => `"${x}" 1`).join(' ')} "yes" 0>`);
    const plot = d.ways > 2 ? Array.from({ length: np }, (_, i) => `S${i + 1}1_dB`).concat(['S32_dB', 'S22_dB']) : np === 3 ? ['S11_dB', 'S21_dB', 'S31_dB', 'S32_dB', 'S22_dB'] : ['S11_dB', 'S21_dB', 'S31_dB', 'S41_dB'];
    const colours = ['#0000ff', '#ff0000', '#008000', '#ff8000', '#800080', '#008080', '#808000', '#c00060', '#404040', '#00a0ff', '#a05000'];
    const yd = yb + 260 + 320;   // diagrams are placed by their bottom-left corner
    const diag = `  <Rect 200 ${yd} 560 320 3 #c0c0c0 1 00 1 0 1 1 1 -40 10 0 1 -1 0.5 1 315 0 225 1 0 0 "" "" "">\n${plot.map((v, i) => `\t<"${v}" ${colours[i]} 0 3 0 0 0 0>`).join('\n')}\n  <legend vis="1" x="0" y="0"/>\n  </Rect>\n  <Tab 860 ${yd} 520 320 3 #c0c0c0 1 00 1 1 1 1 1 0 1 1 1 0 1 301 315 0 225 1 0 0 "" "" "">\n${plot.concat(['PhaseDiff']).map(v => `\t<"${v}" #0000ff 0 3 1 0 0 0>`).join('\n')}\n  <legend vis="0" x="0" y="0"/>\n  </Tab>`;
    const name = (title().replace(/[^A-Za-z0-9]+/g, '_') + '_' + (board ? (d.lumped ? 'with_losses' : 'board') : 'ideal')).replace(/^_|_$/g, '');
    return { name: name + '.sch', text: `<Qucs Schematic 26.1.99>
<Properties>
  <View=0,0,${Math.max(1500, xr + 200)},${yd + 200},1,0,0>
  <Grid=10,10,1>
  <DataSet=${name}.dat>
  <DataDisplay=${name}.dpl>
  <OpenDisplay=0>
  <Script=${name}.m>
  <RunScript=0>
  <showFrame=0>
  <FrameText0=${title()} - RF Coupler Designer>
  <FrameText1=Drawn By:>
  <FrameText2=Date:>
  <FrameText3=Revision:>
</Properties>
<Symbol>
</Symbol>
<Components>
${comps.join('\n')}
</Components>
<Wires>
${wires.join('\n')}
</Wires>
<Diagrams>
${diag}
</Diagrams>
<Paintings>
  <Text 200 60 12 #000000 0 "${title()}, ${band(cfg)}. Made with RF Coupler Designer. ${d.circuit === 'coupled' ? (kind === 'board' && cfg.tech === 'sl' ? `Coupled stripline as CTLIN with its even/odd impedances, εr and loss at f0${d.N > 1 ? '; crossover jumpers and bends are not included' : ''}.` : board ? `Coupled microstrip (MCOUPLED) on your substrate${d.N > 1 ? '; crossover jumpers and bends are not included' : ''}.` : 'Ideal coupled lines: CTLIN length is in air, so a quarter-wave at f0 is ' + q(C0 / f0 / 4 * 1e3) + ' mm.') : d.lumped ? (board ? 'Real values, with the wire resistance of each inductor (Rw).' : 'Real values, parts without losses.') : board ? `Microstrip lines on your substrate${cfg.jx !== 'o' && d.jspec ? ', with the T-junctions as MTEE parts' : '; T-junctions are not included'}.` : 'Ideal lines: TLIN length is in air, so a quarter-wave at f0 is ' + q(C0 / f0 / 4 * 1e3) + ' mm.'} Press F2 to simulate.">
</Paintings>
` };
  }

  // ---- saving files ----
  // On GitHub Pages (a normal browser tab) a plain download link works.
  // Inside the Claude viewer pages may not download directly: files go through the viewer's
  // "downloads" capability, which only accepts some extensions. Anything else (.sch, .s3p, .dxf,
  // .kicad_mod …) is wrapped in a .zip, so unzipping gives the exact file with its real name.
  const DL_OK = /\.(txt|json|md|csv|html|svg|pdf|zip)$/i;
  const dlP = (window.claude && typeof window.claude.use === 'function') ? window.claude.use('downloads').catch(() => null) : null;
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  // one file, stored (no compression): local header + data + central directory + end record
  function zipOne(name, text) {
    const enc = new TextEncoder(), nm = enc.encode(name), data = enc.encode(text), crc = crc32(data), d = new Date();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const out = new Uint8Array(30 + nm.length + data.length + 46 + nm.length + 22), v = new DataView(out.buffer);
    let p = 0;
    const w32 = x => { v.setUint32(p, x, true); p += 4; }, w16 = x => { v.setUint16(p, x, true); p += 2; };
    w32(0x04034b50); w16(20); w16(0x0800); w16(0); w16(time); w16(date); w32(crc); w32(data.length); w32(data.length); w16(nm.length); w16(0);
    out.set(nm, p); p += nm.length; out.set(data, p); p += data.length;
    const cd = p;
    w32(0x02014b50); w16(20); w16(20); w16(0x0800); w16(0); w16(time); w16(date); w32(crc); w32(data.length); w32(data.length); w16(nm.length); w16(0); w16(0); w16(0); w16(0); w32(0); w32(0);
    out.set(nm, p); p += nm.length;
    const cdLen = p - cd;
    w32(0x06054b50); w16(0); w16(0); w16(1); w16(1); w32(cdLen); w32(cd); w16(0);
    return out;
  }
  async function saveText(name, text, msgEl) {
    const dl = dlP ? await dlP : null;
    if (dlP) {
      // inside the Claude viewer
      if (!dl) { msgEl.textContent = `Downloads are not available in this view. Use Copy and paste it into a new file named ${name}, or open the GitHub Pages version.`; return; }
      const direct = DL_OK.test(name);
      const file = direct ? { filename: name, data: text } : { filename: name + '.zip', data: zipOne(name, text) };
      msgEl.textContent = 'Saving…';
      try {
        await dl.save(file);
        msgEl.textContent = direct ? `Saved ${name}.` : `Saved ${file.filename}. Unzip it to get ${name} (this viewer only saves some file types, so it comes inside a zip).`;
      } catch (e) {
        const c = e && e.code;
        msgEl.textContent = c === 'declined' ? 'Save cancelled.'
          : c === 'rate_limited' ? 'Another save is still open. Finish it, then try again.'
          : c === 'host_unavailable' ? `This app can't save files. Open the page in a browser, or use Copy and paste it into a new file named ${name}.`
          : `Couldn't save here (${c || 'error'}). Use Copy and paste it into a new file named ${name}.`;
      }
      return;
    }
    // normal browser tab (GitHub Pages, or the file opened locally)
    let ok = false;
    try {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' })); a.download = name;
      document.body.appendChild(a); a.click(); a.remove(); ok = true;
    } catch (e) { ok = false; }
    msgEl.textContent = ok ? `Saved ${name}. If nothing downloaded, use Copy and paste it into a new file named ${name}.` : 'Download blocked here. Use Copy.';
  }

  /* ---------- Touchstone export of the simulated S-parameters ---------- */
  // Touchstone 1.1: '# Hz S RI R z0', frequencies rising, at most 4 pairs per data line.
  // 2-port files list S11 S21 S12 S22; bigger files go row by row (S11 S12 S13 …, then S21 …).
  function portNamesOf(d) {
    if (d.portNames) return d.portNames;
    if (d.circuit === 'wilkinson') return ['Input', 'Output 1', 'Output 2'];
    return d.circuit === 'branchline' ? ['Input', 'Through', 'Coupled', 'Isolated'] : ['Input (Σ)', 'Output A', 'Output B', 'Isolated (Δ)'];
  }
  function touchstone(kind) {
    const { d, cfg } = st, board = kind === 'board';
    const net = board ? d.build(st.use, { real: true, phys: st.phys }) : d.build(st.use);
    const n = net.ports.length, fs = RF.linspace(st.freqs[0], st.freqs[st.freqs.length - 1], 401), names = portNamesOf(d);
    const g = v => (Math.abs(v) < 1e-15 ? 0 : v).toExponential(9);
    const lines = [`! ${title()}`, `! Made with RF Coupler Designer, ${new Date().toISOString().slice(0, 10)}`,
      `! ${board ? (d.lumped ? 'Your design with standard values and part losses (Q)' : 'Your design on the real board: line losses and dispersion') : (d.lumped ? 'Your design with standard values, lossless parts' : 'Your design with ideal lossless lines')}`,
      `! Band ${band(cfg)}, reference impedance ${num(cfg.z0)} ohm`, '! Ports: ' + names.map((x, i) => `${i + 1} = ${x}`).join(', '),
      `! Open this exact design: ${shareUrl()}`, `# Hz S RI R ${num(cfg.z0)}`];
    const order = n === 2 ? [[0, 0], [1, 0], [0, 1], [1, 1]] : Array.from({ length: n * n }, (_, k) => [Math.floor(k / n), k % n]);
    fs.forEach(f => {
      const S = RF.simulate(net, f), pairs = order.map(([i, j]) => { const k = i * n + j; return g(S.re[k]) + ' ' + g(S.im[k]); });
      for (let k = 0; k < pairs.length; k += 4) lines.push((k === 0 ? f.toFixed(0).padStart(12) : ' '.repeat(12)) + '  ' + pairs.slice(k, k + 4).join('  '));
    });
    const slug = title().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    return { name: `${slug}${board ? '' : '_ideal'}.s${n}p`, text: lines.join('\n') + '\n', n };
  }


  /* ---------- 2-port VNA planner: measure an N-port in pairs, then merge ---------- */
  // Pair (a, b): VNA port 1 on device port a, VNA port 2 on port b, every other port on a 50 Ω load.
  // That .s2p gives S_aa, S_ba, S_ab and S_bb. All N(N−1)/2 pairs fill the whole matrix; each port's
  // reflection is measured N−1 times and averaged.
  const pairList = n => { const L = []; for (let a = 1; a <= n; a++) for (let b = a + 1; b <= n; b++) L.push([a, b]); return L; };
  const escH = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function planHtml() {
    const d = st.d, n = d.ports.length, names = portNamesOf(d);
    if (pairs.n !== n) pairs = { n, files: {} };
    const L = pairList(n), have = L.filter(([a, b]) => pairs.files[a + '-' + b]).length;
    const rows = L.map(([a, b], k) => {
      const key = a + '-' + b, F = pairs.files[key], term = names.map((_, i) => i + 1).filter(p => p !== a && p !== b);
      return `<tr><td class="n">${k + 1}</td><td>${a} · ${names[a - 1]}</td><td>${b} · ${names[b - 1]}</td><td>${term.length ? term.map(p => `${p} · ${names[p - 1]}`).join('<br>') : 'none'}</td>
        <td class="pl-f">${F ? `<span class="ok-t">✓</span> <span class="pl-name">${escH(F.name)}</span> <label class="check pl-sw"><input type="checkbox" data-swap="${key}" ${F.swap ? 'checked' : ''}><span>cables were the other way round</span></label>` : ''}
          <label class="btn" for="pf-${key}">${F ? 'Replace' : 'Choose .s2p'}</label><input type="file" id="pf-${key}" data-pair="${key}" accept=".s2p,.S2P" hidden></td></tr>`;
    }).join('');
    return `<details class="plan" id="plan" ${planOpen ? 'open' : ''}><summary>Only have a 2-port VNA? Measure in pairs and merge</summary>
      <p class="sub">Make these ${L.length} measurements. For each one, connect VNA port 1 and port 2 as listed and put a 50 Ω load on every other port. Then choose the .s2p file you saved. When all ${L.length} are in, merge them into one ${n}-port and it is compared with the design like any measured file.</p>
      <div class="scroll"><table class="pl-t"><thead><tr><th class="n">#</th><th>VNA port 1 to</th><th>VNA port 2 to</th><th>50 Ω load on</th><th>File</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="row" style="margin-top:10px"><button type="button" class="btn" id="pl-merge" ${have < L.length ? 'disabled' : ''}>Merge the ${L.length} files and compare</button><button type="button" class="btn" id="pl-save" ${have < L.length ? 'disabled' : ''}>Download merged .s${n}p</button>${have ? '<button type="button" class="btn" id="pl-clear">Clear</button>' : ''}<span class="hint" aria-live="polite">${have} of ${L.length} files loaded.${planMsg ? ' ' + planMsg : ''}</span></div>
      <p class="note">Calibrate at the cable ends first (SOLT). The loads matter: a load that reflects −25 dB limits how deep the isolation you can measure goes, so use good SMA terminations, or a 49.9 Ω or 51 Ω 0603 resistor soldered at the port pad.</p></details>`;
  }
  function mergePairs() {
    const n = pairs.n, files = pairList(n).map(([a, b]) => { const F = pairs.files[a + '-' + b]; return F.swap ? { p: b, q: a, t: F.data } : { p: a, q: b, t: F.data }; });
    const lo = Math.max(...files.map(F => F.t.f[0])), hi = Math.min(...files.map(F => F.t.f[F.t.f.length - 1]));
    if (!(hi > lo)) throw new Error('The files do not share any frequency range.');
    const grid = files[0].t.f.filter(x => x >= lo - 1e-6 && x <= hi + 1e-6);
    const at = (t, x, i, j) => {                     // linear interpolation of the complex value
      const f = t.f; let a = 0, b = f.length - 1; while (b - a > 1) { const c = (a + b) >> 1; if (f[c] <= x) a = c; else b = c; }
      const u = f[b] === f[a] ? 0 : Math.min(1, Math.max(0, (x - f[a]) / (f[b] - f[a]))), A = t.S[a][i][j], B = t.S[b][i][j];
      return { re: A.re + (B.re - A.re) * u, im: A.im + (B.im - A.im) * u };
    };
    const S = grid.map(x => {
      const M = Array.from({ length: n }, () => Array.from({ length: n }, () => ({ re: 0, im: 0 }))), cnt = Array.from({ length: n }, () => 0);
      files.forEach(({ p, q, t }) => {
        const P = p - 1, Q = q - 1, s11 = at(t, x, 0, 0), s22 = at(t, x, 1, 1);
        M[Q][P] = at(t, x, 1, 0); M[P][Q] = at(t, x, 0, 1);
        M[P][P].re += s11.re; M[P][P].im += s11.im; cnt[P]++; M[Q][Q].re += s22.re; M[Q][Q].im += s22.im; cnt[Q]++;
      });
      for (let i = 0; i < n; i++) { M[i][i].re /= cnt[i]; M[i][i].im /= cnt[i]; }
      return M;
    });
    return { n, f: grid, S, name: `merged from ${files.length} .s2p files` };
  }
  function mergedText(m) {
    const n = m.n, g = v => (Math.abs(v) < 1e-15 ? 0 : v).toExponential(9), lines = [`! Merged by RF Coupler Designer from ${pairList(n).length} two-port measurements`, '! Ports: ' + portNamesOf(st.d).map((x, i) => `${i + 1} = ${x}`).join(', '), `# Hz S RI R ${num(st.cfg.z0)}`];
    const order = n === 2 ? [[0, 0], [1, 0], [0, 1], [1, 1]] : Array.from({ length: n * n }, (_, k) => [Math.floor(k / n), k % n]);
    m.f.forEach((f, r) => { const pr = order.map(([i, j]) => g(m.S[r][i][j].re) + ' ' + g(m.S[r][i][j].im)); for (let k = 0; k < pr.length; k += 4) lines.push((k === 0 ? f.toFixed(0).padStart(12) : ' '.repeat(12)) + '  ' + pr.slice(k, k + 4).join('  ')); });
    return lines.join('\n') + '\n';
  }

  /* ---------- compute ---------- */
  let run = 0, st = null, overlay = false, tab = 'design', showAll = false, meas = null, measMode = 'io1', measErr = '';
  let pairs = { n: 0, files: {} }, planOpen = false, planMsg = '';
  let resPkg = '0603'; try { resPkg = localStorage.getItem('rfcd-respkg') || '0603'; } catch (e) {}
  function compute() {
    run++; const my = run, cfg = readCfg(), bad = problem(cfg);
    if (bad) { st = null; sheet.innerHTML = `<div class="err"><b>Can't calculate yet.</b> ${bad}</div>`; return; }
    const d = RF.makeDesign(cfg);
    st = { cfg, d, spec: cfg.spec, formula: d.seed.slice(), opt: null, busy: null, final: null, checked: cfg.optimise ? RF.checkedDesign(d) : null, wi: { pct: {}, all: 0, last: null } };
    if (st.checked) st.final = { values: st.checked.values.slice(), changed: 0 };
    finish();
    if (st.checked && !st.sum.use.pass) { st.checked = st.final = null; finish(); }   // for example with a much lower inductor Q than it was checked with
    if (!st.checked && d.lumped && cfg.optimise && !st.sum.formula.pass) optimise(my);
  }
  function sweepOf(net, freqs) {
    const { d, spec } = st, o = { s11: [], s22: [], iso: [], thru: [], coup: [], viol: [], imb: [], phErr: [], dph: [] };
    freqs.forEach(f => { const F = RF.figures(d.circuit, RF.simulate(net, f)); for (const k in F) if (o[k]) o[k].push(F[k]); o.viol.push(RF.violation(d.circuit, F, spec)); });
    return o;
  }
  function finish() {
    const { d, cfg, spec } = st, base = st.opt || st.formula, fsB = RF.linspace(cfg.f1, cfg.f2, 41);
    const ref = st.final || RF.refineRounded(d, base, spec);
    st.use = ref.values; st.refChanged = ref.changed;
    st.phys = d.lumped ? null : d.physical(st.use);
    // T-junction correction: each line lengthened or shortened by the junction shifts at its ends
    st.jcorr = null;
    if (st.phys && cfg.tech === 'ms' && cfg.jx === 'c' && d.jcorr) {
      const c = d.jcorr(st.phys);
      if (c) {
        c.forEach((v, i) => { if (st.phys[i]) st.phys[i].dL = v; }); st.jcorr = c;
        // fine-tune: scale every line together (within ±3 %) so the response sits best in the band. This takes up what
        // the length shift alone leaves, mostly the junctions' small shunt capacitance.
        const fsB = RF.linspace(cfg.f1, cfg.f2, 31), base = st.phys;
        const scaled = s => { const o = {}; Object.keys(base).forEach(k => { o[k] = Object.assign({}, base[k], { lamG: base[k].lamG * s, dL: (base[k].dL || 0) * s }); }); return o; };
        const cost = s => RF.bandSummary(d.circuit, d.build(st.use, { real: true, phys: scaled(s) }), fsB, cfg.spec).viol;
        let a0 = 0.97, b0 = 1.03; const gr = (Math.sqrt(5) - 1) / 2;
        let x1 = b0 - gr * (b0 - a0), x2 = a0 + gr * (b0 - a0), f1 = cost(x1), f2 = cost(x2);
        for (let it = 0; it < 22; it++) { if (f1 < f2) { b0 = x2; x2 = x1; f2 = f1; x1 = b0 - gr * (b0 - a0); f1 = cost(x1); } else { a0 = x1; x1 = x2; f1 = f2; x2 = a0 + gr * (b0 - a0); f2 = cost(x2); } }
        const s = (a0 + b0) / 2, c1 = cost(1), cs = cost(s);
        st.jscale = 1;
        if (cs < c1 - 0.05) { st.phys = scaled(s); st.jscale = s; }
      }
    }
    const netUse = d.build(st.use, { real: true, phys: st.phys }), netF = d.build(st.formula);
    st.sum = { formula: RF.bandSummary(d.circuit, netF, fsB, spec), opt: st.opt ? RF.bandSummary(d.circuit, d.build(st.opt, { real: d.optReal }), fsB, spec) : null, use: RF.bandSummary(d.circuit, netUse, fsB, spec) };
    // worst point of the buildable design
    const sb = sweepOf(netUse, fsB); let wi = 0; sb.viol.forEach((v, i) => { if (v > sb.viol[wi]) wi = i; });
    // each entry: name, score (only for ranking), value, then the miss in its own unit and the target in words
    const D2 = v => v.toFixed(2) + ' dB', D1 = v => v.toFixed(1) + ' dB', mt = (n, a) => [n, a + spec.rl, dBs(a) + ' dB', D1(a + spec.rl), `${num(spec.rl)} dB ${n}`];
    const cand = [mt('input match', sb.s11[wi])].concat(isTri(d.circuit) ? [mt('output match', sb.s22[wi])] : [], [mt('isolation', sb.iso[wi])]);
    if (d.circuit !== 'wilkinson' || d.unequal || d.ways > 2) cand.push([d.unequal ? 'split error' : d.ways > 2 ? 'spread between outputs' : 'amplitude imbalance', (sb.imb[wi] - spec.imb) * 6, D2(sb.imb[wi]), D2(sb.imb[wi] - spec.imb), `${spec.imb} dB ${d.unequal ? 'split' : 'balance'}`]);
    if (d.circuit !== 'wilkinson' || d.ways > 2) cand.push(['phase error', sb.phErr[wi] - spec.ph, sb.phErr[wi].toFixed(1) + '°', (sb.phErr[wi] - spec.ph).toFixed(1) + '°', `${spec.ph}° phase`]);
    cand.sort((a, b) => b[1] - a[1]); st.worst = { f: fsB[wi], what: cand[0][0], value: cand[0][2], miss: cand[0][3], target: cand[0][4] };
    // plot sweep
    const span = cfg.f2 - cfg.f1, f0 = d.f0;
    const fa = Math.max(0.2 * cfg.f1, Math.min(cfg.f1 - 0.25 * span, 0.6 * f0)), fb = Math.max(cfg.f2 + 0.5 * span, 1.4 * f0);
    st.freqs = RF.linspace(fa, fb, 221);
    st.sw = { use: sweepOf(netUse, st.freqs), formula: sweepOf(netF, st.freqs) };
    // range around the centre where the buildable design passes
    let ic = 0; st.freqs.forEach((f, i) => { if (Math.abs(f - f0) < Math.abs(st.freqs[ic] - f0)) ic = i; });
    st.pass = null;
    const segs = [];
    for (let i = 0, a = -1; i <= st.freqs.length; i++) {
      const ok = i < st.freqs.length && st.sw.use.viol[i] <= 0.05;
      if (ok && a < 0) a = i;
      if (!ok && a >= 0) { segs.push([a, i - 1]); a = -1; }
    }
    const best = segs.find(g => g[0] <= ic && g[1] >= ic) || segs.sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]))[0];
    if (best && best[1] > best[0]) st.pass = [st.freqs[best[0]], st.freqs[best[1]]];
    st.mc = RF.monteCarlo(d, st.use, st.phys, spec, cfg.tol, 200);
    render();
  }
  function optimise(my) {
    let o = RF.makeOptimiser(st.d, st.spec), stage = 1; const two = RF.limited(st.cfg.parts), wq = st.d.circuit === 'wideq', full = wq ? 60 : 100;
    st.busy = { frac: 0 }; render();
    let last = 1e9, still = 0, g = 0, evals = 0;
    const chunk = () => {
      if (my !== run) return;
      const t = performance.now();
      while (performance.now() - t < 45 && g < o.gens) {
        o.de.step(); g++;
        if (last - o.de.bestVal < 0.005) { if (++still > o.patience) { evals = g; g = o.gens; } } else { still = 0; last = o.de.bestVal; }
      }
      const b = sheet.querySelector('.bar i'); if (b) b.style.width = Math.round(full / 100 * (two ? (stage === 1 ? 70 * g / o.gens : 70 + 30 * g / o.gens) : 100 * g / o.gens)) + '%';
      if (g < o.gens) setTimeout(chunk, 0);
      else if (two && stage === 1) {
        // the inductors now go to values that can be made from the user's parts; tune the rest around them
        const v = o.values(), parts = st.cfg.parts; st.d.params.forEach((p, i) => { if (p.kind === 'L') v[i] = RF.stepL(v[i], parts, 0); });
        stage = 2; o = RF.makeOptimiser(st.d, st.spec, v, { lockL: true }); g = 0; last = 1e9; still = 0; evals = 0; setTimeout(chunk, 0);
      }
      else {
        st.opt = o.values(); st.optInfo = { dims: st.d.params.length, gens: evals || o.gens };
        if (!wq) { st.busy = null; finish(); return; }
        // last stage: round, then move the standard values so that as many random builds as possible pass
        const ref = RF.refineRounded(st.d, st.opt, st.spec), tol = st.cfg.tol, before = RF.monteCarlo(st.d, ref.values, null, st.spec, tol, 200).yield, it = RF.centring(st.d, ref.values, st.spec, tol);
        const sm = sheet.querySelector('.status small'); if (sm) sm.textContent = 'Testing random builds, so real parts pass too';
        const turn = () => {
          if (my !== run) return;
          const t0 = performance.now(); let q; do q = it.next(); while (!q.done && performance.now() - t0 < 45);
          const b2 = sheet.querySelector('.bar i'); if (b2 && !q.done) b2.style.width = Math.round(full + (100 - full) * Math.min(1, 2.5 * q.value)) + '%';
          if (!q.done) { setTimeout(turn, 0); return; }
          st.final = { values: q.value.values, changed: ref.changed }; st.centred = { before, tried: q.value.tried }; st.busy = null; finish();
        };
        setTimeout(turn, 0);
      }
    };
    setTimeout(chunk, 30);
  }


  /* ---------- board layout preview (to scale, millimetres) ---------- */
  // Centrelines are drawn as thick strokes whose width is the real track width.
  // Each quarter-wave keeps its real centreline length; folds are only there to make it fit.
  function boardLayout() {
    const { d, cfg } = st, ph = st.phys, sub = cfg.sub, z0 = cfg.z0;
    const w50 = (cfg.tech === 'ms' ? RF.msSynth(z0, sub.h, sub.t, sub.er) : RF.slSynth(z0, sub.b, sub.t, sub.er)).W;
    const byDes = des => d.params.findIndex(p => p.des === des);
    const line = i => ({ i, W: ph[i].W, L: ph[i].lamG / 4 * 1000 * (d.params[i].theta === 540 ? 1 : d.params[i].theta / 90) + (ph[i].dL || 0) * 1000, dL: (ph[i].dL || 0) * 1000, Z: ph[i].Z, des: d.params[i].des });
    const tr = [], arcs = [], res = [], ports = [], refs = [];
    const add = (pts, ln, kind, cap) => tr.push({ pts, W: ln.W, des: ln.des, Z: ln.Z, L: ln.L, kind: kind || 'line', cap: cap || 'square' });
    const feed = (pts, name, cap) => { tr.push({ pts, W: w50, des: 'feed', Z: z0, kind: 'feed', cap: cap || 'square' }); const e = pts[pts.length - 1]; ports.push({ x: e[0], y: e[1], name }); };
    const FEED = 6;
    // arc from P to Q with centreline length L, bulging towards normal n (points sampled for a polyline)
    const arc = (P, Q, L, n) => {
      const c = Math.hypot(Q[0] - P[0], Q[1] - P[1]); if (L <= c * 1.0005) return [P, Q];
      let lo = 1e-6, hi = 2 * Math.PI - 1e-6;                 // L/c = θ / (2·sin(θ/2)) grows with θ
      for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (m / (2 * Math.sin(m / 2)) < L / c) lo = m; else hi = m; }
      const th = (lo + hi) / 2, R = c / (2 * Math.sin(th / 2)), M = [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2];
      const C = [M[0] - n[0] * R * Math.cos(th / 2), M[1] - n[1] * R * Math.cos(th / 2)];
      const a0 = Math.atan2(P[1] - C[1], P[0] - C[0]);
      const pt = t => [C[0] + R * Math.cos(t), C[1] + R * Math.sin(t)];
      const mid = pt(a0 + th / 2), dir = ((mid[0] - M[0]) * n[0] + (mid[1] - M[1]) * n[1]) > 0 ? 1 : -1;
      return Array.from({ length: 49 }, (_, k) => pt(a0 + dir * th * k / 48));
    };

    // ---- one 2-way Wilkinson stage, used by the 2-way divider and by every stage of an N-way tree ----
    // The input line (width win) ends at x = xs. The arms start on its top and bottom edges, so no extra copper
    // is needed there. Arm ends are cut square across the track ("butt"), so the copper gap at a resistor is
    // exactly the land gap of the chosen package. After the last section the two 50 Ω output lines start beside
    // the arms, run straight past the output resistor with that same gap, then move apart.
    const PKG = { '0402': [1.0, 0.5, 0.5], '0603': [1.6, 0.8, 0.8], '0805': [2.0, 1.25, 1.0], '1206': [3.2, 1.6, 1.6] }[resPkg] || [1.6, 0.8, 0.8];
    const [pkL, pkW, pkG] = PKG;                      // chip length, chip width, copper gap under the chip (mm)
    const padL = (pkL - pkG) / 2 + 0.15;              // a solder pad under each end of the chip, along its length
    // pads for a chip centred at (cx, cy) whose length runs along unit vector ax
    const pads = (cx, cy, ax, des) => [-1, 1].forEach(s => { const a0 = pkG / 2, a1 = pkG / 2 + padL;
      tr.push({ pts: [[cx + s * ax[0] * a0, cy + s * ax[1] * a0], [cx + s * ax[0] * a1, cy + s * ax[1] * a1]], W: pkW + 0.1, des: 'pad', Z: null, kind: 'pad', cap: 'butt', of: des }); });
    const stageGeo = sec => {
      const maxW = Math.max(...sec.flat().map(l => l.W)), Ds = sec.map(([a, b]) => 2 * Math.min(a.L, b.L) / Math.PI);
      const yo = pkG / 2 + w50 / 2, N = sec.length;
      let bulge = 0;
      sec.forEach(([a, b], k) => [a, b].forEach(ln => { const y0 = k ? pkG / 2 : w50 / 2, y1 = k === N - 1 ? yo : pkG / 2, p = arc([0, y0], [Ds[k], y1], ln.L, [0, 1]); bulge = Math.max(bulge, Math.max(...p.map(q => q[1])) + ln.W / 2); }));
      const fan = Math.max(yo + 1.5 * w50, 2 * w50);   // output lines end at least one track width apart, edge to edge
      return { maxW, Ds, yo, bulge, fan, w: Ds.reduce((s2, v) => s2 + v, 0) };
    };
    const wstage = (xs, yc, sec, rAfter, rName, win) => {
      const G = stageGeo(sec), N = sec.length, hasR = k => (rAfter ? rAfter[k] : true);
      let x = xs;
      sec.forEach(([a, b], k) => {
        const last = k === N - 1;
        [[a, -1], [b, 1]].forEach(([ln, s]) => {
          const y0 = k ? pkG / 2 : win / 2, y1 = last ? G.yo : pkG / 2;
          const pts = arc([x, yc + s * y0], [x + G.Ds[k], yc + s * y1], ln.L, [0, s]); add(pts, ln, 'line', 'butt');
          const top = pts.reduce((m, p) => Math.abs(p[1] - yc) > Math.abs(m[1] - yc) ? p : m, pts[0]);
          refs.push({ x: top[0], y: top[1] + s * (ln.W / 2 + 1.2), t: ln.des });
        });
        x += G.Ds[k];
        if (!last && hasR(k)) { const rd = rName(k), ri = byDes(rd); res.push({ x, y: yc, len: pkL, w: pkW, des: rd, v: ri >= 0 ? st.use[ri] : null }); pads(x, yc, [0, 1], rd); }
      });
      const xr = x + G.maxW / 2 + 0.4 + pkW / 2, xe = xr + pkW / 2 + 0.6;
      if (hasR(N - 1)) { const rd = rName(N - 1), ri = byDes(rd); res.push({ x: xr, y: yc, len: pkL, w: pkW, des: rd, v: ri >= 0 ? st.use[ri] : null }); pads(xr, yc, [0, 1], rd); }
      // each output line: from just inside the arm end, past the resistor, then out to its own row
      const outs = [-1, 1].map(s => ({ s, start: [[x - G.maxW / 2, yc + s * G.yo], [xe, yc + s * G.yo]], x: xe, y: yc + s * G.yo }));
      return { outs, xe, G };
    };
    if (d.ways > 2 && d.topo === 'star') {
      // straight arms fanning out from one junction; outputs on a circle of radius L. Each output has its resistor
      // across to a short stub, and the stubs all meet on a ring: that ring has to cross every output track,
      // so it is drawn dashed as a jumper wire.
      const N = d.ways, arm = line(byDes('TL1')), L = arm.L, ri = byDes('R1');
      const want = Math.max(5, 3 * w50 + 2) / L, amax = Math.min(80 * Math.PI / 180, (N - 1) / 2 * want), da = N > 1 ? 2 * amax / (N - 1) : 0;
      feed([[0, 0], [-FEED, 0]], 'Input');
      const Rr = L + 3.2, outs = [];
      for (let j = 0; j < N; j++) {
        const a = -amax + j * da, c = Math.cos(a), s = Math.sin(a), O = [L * c, L * s];
        add([[0, 0], O], arm); refs.push({ x: 0.55 * L * c + 1.2 * -s, y: 0.55 * L * s + 1.2 * c, t: 'TL1' });
        feed([O, [(L + 9) * c, (L + 9) * s]], 'Output ' + (j + 1));
        // the copper gap under the chip starts at the edge of the 50 Ω output track; the far pad joins the ring by a stub
        const e0 = w50 / 2, tg = [-s, c], cc = e0 + pkG / 2, T = [O[0] + tg[0] * (e0 + pkG + padL / 2), O[1] + tg[1] * (e0 + pkG + padL / 2)], Tr = [T[0] + c * (Rr - L), T[1] + s * (Rr - L)];
        res.push({ x: O[0] + tg[0] * cc, y: O[1] + tg[1] * cc, len: pkL, w: pkW, ang: a * 180 / Math.PI, des: 'R1', v: ri >= 0 ? st.use[ri] : null });
        pads(O[0] + tg[0] * cc, O[1] + tg[1] * cc, tg, 'R1');
        tr.push({ pts: [T, Tr], W: Math.min(0.5, w50), des: 'stub', Z: null, kind: 'stub' });
        outs.push(Math.atan2(Tr[1], Tr[0]));
      }
      arcs.push({ R: Math.hypot(Rr, w50 / 2 + pkG + padL / 2), a0: outs[0], a1: outs[N - 1], W: 0.35, des: 'jumper', jumper: true });
      st.layoutNote = `<b>The dashed ring is the problem with a star:</b> it joins every resistor at one centre point, so it has to cross all ${N} output tracks. On a real board that is a jumper wire, a via to the back layer or an air bridge, and its extra length spoils the isolation at high frequency. Compare the tree arrangement.`;
    } else if (d.ways > 2) {
      // tree: each stage drawn like the 2-way divider, then 50 Ω tracks to the next stage
      const S = {}; d.stages.forEach(x => { S[x.name] = x; });
      const secOf = x => Array.from({ length: x.N }, (_, k) => [0, 1].map(br => line(byDes(`${x.name}.${x.wlab ? x.wlab.L[br][k] : 'TL' + (k + 1)}`))));
      const geo = {}; let maxH = 0;
      d.stages.forEach(x => { const sec = secOf(x), G = stageGeo(sec); geo[x.name] = { sec, G }; maxH = Math.max(maxH, G.bulge, G.fan + w50 / 2); });
      const pitch = Math.max(maxH + 2, 3 * w50 + 2, 5);
      // leaves on rows (output order), each stage centred between its two branches
      const leafY = d.leafOf.map((_, i) => i * pitch), key = (n, b) => d.leafOf.findIndex(l => l.stage === n && l.b === b);
      const yin = {}, ty = (x, b) => x.kids[b] ? yin[x.kids[b]] : leafY[key(x.name, b)];
      const setY = x => { x.kids.forEach(k => k && setY(S[k])); yin[x.name] = (ty(x, 0) + ty(x, 1)) / 2; };
      setY(d.stages[0]);
      const pmLen = {}; d.params.forEach((p, i) => { if (/^PM\.TL/.test(p.des)) pmLen[p.theta] = { L: ph[i].lamG / 4 * 1000 * p.theta / 90, i }; });
      const conn = [], tails = [];
      const plen = pts => pts.slice(1).reduce((s2, p, i) => s2 + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
      const draw = (x, xs, run) => {
        const { sec } = geo[x.name], yc = yin[x.name];
        const R = wstage(xs, yc, sec, x.rAfter, k => `${x.name}.R${k + 1}`, w50);
        R.outs.forEach((o, b) => {
          const Y = ty(x, b), xv = R.xe + w50 / 2 + 0.6, pts = o.start.concat([[xv, o.y], [xv, Y]]);
          if (x.kids[b]) {
            const kid = geo[x.kids[b]], xn = xv + w50 / 2 + 1.0;
            pts.push([xn + kid.G.maxW / 2, Y]); tr.push({ pts, W: w50, des: 'link', Z: z0, kind: 'feed', cap: 'butt' });
            draw(S[x.kids[b]], xn, run + plen(pts));
          } else { tr.push({ pts, W: w50, des: 'link', Z: z0, kind: 'feed', cap: 'butt' }); const i = key(x.name, b); conn[i] = run + plen(pts); tails[i] = { x: xv, y: Y }; }
        });
      };
      draw(d.stages[0], 0, 0);
      feed([[geo[d.stages[0].name].G.maxW / 2, yin[d.stages[0].name]], [-FEED, yin[d.stages[0].name]]], 'Input', 'butt');
      // every output gets the same extra 50 Ω length besides its own phase-matching line
      const C = Math.max(...conn);
      tails.forEach((t, i) => {
        const ex = d.leafOf[i].extra, pm = ex ? pmLen[ex] : null, pL = pm ? pm.L : 0, pad = C - conn[i];
        let x = t.x;
        if (pm) { add([[x - w50 / 2, t.y], [x + pL, t.y]], line(pm.i), 'line', 'butt'); refs.push({ x: x + pL / 2, y: t.y - ph[pm.i].W / 2 - 1.2, t: d.params[pm.i].des }); x += pL; }
        feed([[x - (pm ? 0 : w50 / 2), t.y], [x + pad + FEED, t.y]], 'Output ' + (i + 1), 'butt');
      });
      const pm = d.leafOf.some(l => l.extra);
      st.layoutNote = `The 50 Ω tracks between stages do not change the match, but they add delay. Here every output gets the same ${C.toFixed(1)} mm of extra 50 Ω track (shorter paths have longer tails)${pm ? ', on top of its own phase-matching line' : ''}, so the outputs stay in phase. On the real board you can meander the long tails.`;
    } else if (d.circuit === 'wilkinson') {
      const N = d.N, sec = [];
      for (let k = 0; k < N; k++) {
        const pick = br => d.wlab ? line(byDes(d.wlab.L[br][k])) : line(d.params.findIndex(p => p.des === 'TL' + (k + 1)));
        sec.push([pick(0), pick(1)]);
      }
      const R = wstage(0, 0, sec, d.rAfter, k => 'R' + (k + 1), w50);
      feed([[R.G.maxW / 2, 0], [-FEED, 0]], 'Input', 'butt');
      const fan = Math.max(R.G.fan, R.G.bulge * 0.6);
      R.outs.forEach((o, i) => { const xv = R.xe + w50 / 2 + 0.6; feed(o.start.concat([[xv, o.y], [xv, o.s * fan], [xv + FEED, o.s * fan]]), 'Output ' + (i + 1), 'butt'); });
    } else if (d.circuit === 'branchline') {
      const N = d.N, Gs = Math.ceil(N / 2), gs = k => Math.min(k, N - 1 - k), gb = j => Math.min(j, N - j);
      const ser = k => line(byDes('TL' + (gs(k) + 1))), br = j => line(byDes('TL' + (Gs + gb(j) + 1)));
      const xs = [0]; for (let k = 0; k < N; k++) xs.push(xs[k] + ser(k).L);
      const span = Math.max(...Array.from({ length: N + 1 }, (_, j) => br(j).L));
      for (let k = 0; k < N; k++) { const l = ser(k); add([[xs[k], 0], [xs[k + 1], 0]], l); add([[xs[k], span], [xs[k + 1], span]], l); refs.push({ x: (xs[k] + xs[k + 1]) / 2, y: -l.W / 2 - 1.4, t: l.des }); }
      for (let j = 0; j <= N; j++) { const l = br(j); add([[xs[j], 0], [xs[j], span]], l); refs.push({ x: xs[j] + l.W / 2 + 1.2, y: span / 2, t: l.des, a: 'start' }); }
      feed([[0, 0], [-FEED, 0]], '1 Input'); feed([[xs[N], 0], [xs[N] + FEED, 0]], '2 Through'); feed([[xs[N], span], [xs[N] + FEED, span]], '3 Coupled'); feed([[0, span], [-FEED, span]], '4 Isolated');
      st.layoutNote = Math.max(...Array.from({ length: N + 1 }, (_, j) => span - br(j).L)) > 0.05 ? `The branches have slightly different quarter-wave lengths (up to ${(Math.max(...Array.from({ length: N + 1 }, (_, j) => span - br(j).L))).toFixed(2)} mm shorter than the gap drawn here). On the real board, trim them with the junction reference planes or a small bend.` : '';
    } else {
      const P = d.params.map((p, i) => [p, i]).filter(([p]) => p.kind === 'Z');
      let arms;   // ring order 2 → 1 → 3 → 4 → (3λ/4) → 2
      if (P.length === 1) { const l = line(P[0][1]), q = l.L - l.dL; arms = [[q + l.dL, l], [q + l.dL, l], [q + l.dL, l], [3 * q + l.dL, l]]; }
      else { const A = line(byDes('TL1')), B = line(byDes('TL2')), C3 = line(byDes('TL3')); arms = [[A.L, A], [B.L, B], [A.L, A], [C3.L, C3]]; }
      const Ctot = arms.reduce((a, [L]) => a + L, 0), R = Ctot / (2 * Math.PI);
      let ang = -Math.PI / 2 - arms[0][0] / R;                 // port 2 sits so that port 1 (sum) is at the top
      const names = ['2 Output A', '1 Sum Σ', '3 Output B', '4 Diff Δ'];
      arms.forEach(([L, l], k) => {
        const a0 = ang, a1 = ang + L / R; arcs.push({ R, a0, a1, W: l.W, des: l.des, Z: l.Z, L });
        const am = (a0 + a1) / 2; refs.push({ x: (R - l.W / 2 - 2) * Math.cos(am), y: (R - l.W / 2 - 2) * Math.sin(am), t: l.des });
        const pa = a0, px = R * Math.cos(pa), py = R * Math.sin(pa);
        feed([[px, py], [(R + FEED) * Math.cos(pa), (R + FEED) * Math.sin(pa)]], names[k]);
        ang = a1;
      });
    }
    // bounds
    const pts = []; tr.forEach(t => t.pts.forEach(p => pts.push([p[0], p[1], t.W / 2])));
    arcs.forEach(a => { for (let k = 0; k <= 24; k++) { const t = a.a0 + (a.a1 - a.a0) * k / 24; pts.push([a.R * Math.cos(t), a.R * Math.sin(t), a.W / 2]); } });
    const x0 = Math.min(...pts.map(p => p[0] - p[2])), x1 = Math.max(...pts.map(p => p[0] + p[2])), y0 = Math.min(...pts.map(p => p[1] - p[2])), y1 = Math.max(...pts.map(p => p[1] + p[2]));
    return { tr, arcs, res, ports, refs, w50, box: [x0, y0, x1, y1] };
  }
  function layoutSvg() {
    const Lo = boardLayout(), [x0, y0, x1, y1] = Lo.box, wmin = st.cfg.sub.wmin;
    const span = Math.max(x1 - x0, y1 - y0), fs = Math.max(1.1, span / 48), pad = fs * 6;
    const vb = [x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad + fs * 4];
    const col = t => t.kind === 'feed' || t.kind === 'stub' ? 'var(--cu-2)' : t.kind === 'pad' ? 'var(--cu)' : t.W < wmin ? 'var(--bad)' : 'var(--cu)';
    const tip = t => t.kind === 'pad' ? `Solder pad for ${t.of} (${resPkg})` : t.kind === 'stub' ? 'Short track from the resistor to the centre-point jumper' : t.kind === 'feed' ? `${t.des === 'junction' ? 'Junction' : 'Feed line'}: ${num(t.Z)} Ω, ${t.W.toFixed(3)} mm wide` : `${t.des}: ${num(t.Z, 4)} Ω, ${t.W.toFixed(3)} mm wide, ${t.L.toFixed(2)} mm long${t.W < wmin ? ' (narrower than your fab limit)' : ''}`;
    let g = '';
    Lo.tr.filter(t => t.kind === 'feed' || t.kind === 'stub').concat(Lo.tr.filter(t => t.kind !== 'feed' && t.kind !== 'stub')).forEach(t => { g += `<polyline points="${t.pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="${col(t)}" stroke-width="${t.W}" stroke-linejoin="miter" stroke-linecap="${t.cap || 'square'}"><title>${tip(t)}</title></polyline>`; });
    Lo.arcs.forEach(a => { const p0 = [a.R * Math.cos(a.a0), a.R * Math.sin(a.a0)], p1 = [a.R * Math.cos(a.a1), a.R * Math.sin(a.a1)], big = (a.a1 - a.a0) > Math.PI ? 1 : 0;
      if (a.jumper) { g += `<path d="M${p0.join(',')} A${a.R},${a.R} 0 ${big} 1 ${p1.join(',')}" fill="none" stroke="var(--ink)" stroke-width="${fs * 0.12}" stroke-dasharray="${fs * 0.5} ${fs * 0.35}"><title>Centre point: a jumper wire joining every resistor. It crosses the output tracks.</title></path><text x="${(a.R + fs * 0.8) * Math.cos((a.a0 + a.a1) / 2)}" y="${(a.R + fs * 0.8) * Math.sin((a.a0 + a.a1) / 2)}" font-size="${fs * 0.9}" class="lt">jumper</text>`; return; }
      g += `<path d="M${p0.join(',')} A${a.R},${a.R} 0 ${big} 1 ${p1.join(',')}" fill="none" stroke="${a.W < wmin ? 'var(--bad)' : 'var(--cu)'}" stroke-width="${a.W}"><title>${a.des}: ${num(a.Z, 4)} Ω, ${a.W.toFixed(3)} mm wide, ${a.L.toFixed(2)} mm along the ring</title></path>`; });
    Lo.res.forEach(r => { const y = r.y || 0; const rw = r.w || 0.8; g += `<rect x="${r.x - rw / 2}" y="${y - r.len / 2}" width="${rw}" height="${r.len}" fill="var(--res)" stroke="var(--ink)" stroke-width="${fs * 0.06}"${r.ang != null ? ` transform="rotate(${r.ang} ${r.x} ${y})"` : ''}><title>${r.des}${r.v ? ': ' + fmtR(r.v) : ''} (${resPkg} chip)</title></rect>${r.ang != null ? '' : `<text x="${r.x + 1}" y="${y + fs * 0.35}" font-size="${fs}" class="lt">${r.des}</text>`}`; });
    Lo.ports.forEach(p => { g += `<circle cx="${p.x}" cy="${p.y}" r="${fs * 0.45}" fill="var(--surface)" stroke="var(--ink)" stroke-width="${fs * 0.1}"/><text x="${p.x}" y="${p.y + (p.y > (y0 + y1) / 2 ? 1.9 * fs : -1.1 * fs)}" font-size="${fs}" text-anchor="middle" class="lp">${p.name}</text>`; });
    Lo.refs.forEach(r => { g += `<text x="${r.x}" y="${r.y + fs * 0.35}" font-size="${fs * 0.9}" text-anchor="${r.a || 'middle'}" class="lt">${r.t}</text>`; });
    // scale bar
    const sb = [1, 2, 5, 10, 20, 50].find(v => v >= span / 6) || 50, sx = x0, sy = y1 + pad * 0.75 + fs;
    g += `<line x1="${sx}" y1="${sy}" x2="${sx + sb}" y2="${sy}" stroke="var(--ink)" stroke-width="${fs * 0.15}"/><line x1="${sx}" y1="${sy - fs * 0.4}" x2="${sx}" y2="${sy + fs * 0.4}" stroke="var(--ink)" stroke-width="${fs * 0.12}"/><line x1="${sx + sb}" y1="${sy - fs * 0.4}" x2="${sx + sb}" y2="${sy + fs * 0.4}" stroke="var(--ink)" stroke-width="${fs * 0.12}"/><text x="${sx + sb + fs * 0.6}" y="${sy + fs * 0.35}" font-size="${fs}" class="lt">${sb} mm</text>`;
    const narrow = Lo.tr.some(t => t.kind === 'line' && t.W < wmin) || Lo.arcs.some(a => !a.jumper && a.W < wmin);
    return { svg: `<svg viewBox="${vb.join(' ')}" role="img" aria-label="Board layout, to scale">${g}</svg>`, size: [x1 - x0, y1 - y0], w50: Lo.w50, narrow };
  }


  /* ---------- layout export: DXF and KiCad footprint, from the same shapes as the preview ---------- */
  // Each track becomes one closed outline: the centreline offset by half the width on each side,
  // mitred at bends and squared off at the ends (like the preview's square line caps).
  function outline(pts, W, cap) {
    const P = pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 1e-9);
    if (P.length < 2) return null;
    const n = P.length, h = W / 2;
    const dir = i => { const a = P[i], b = P[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; };
    const d0 = dir(0), dn = dir(n - 2), Q = P.map(p => p.slice()), e = cap === 'butt' ? 0 : h;
    Q[0] = [P[0][0] - d0[0] * e, P[0][1] - d0[1] * e]; Q[n - 1] = [P[n - 1][0] + dn[0] * e, P[n - 1][1] + dn[1] * e];
    const L = [], R = [];
    for (let i = 0; i < n; i++) {
      let nx, ny, s = 1;
      if (i === 0 || i === n - 1) { const d = i ? dn : d0; nx = -d[1]; ny = d[0]; }
      else {
        const a = dir(i - 1), b = dir(i), na = [-a[1], a[0]], nb = [-b[1], b[0]];
        let mx = na[0] + nb[0], my = na[1] + nb[1]; const ml = Math.hypot(mx, my);
        if (ml < 1e-9) { mx = na[0]; my = na[1]; } else { mx /= ml; my /= ml; }
        s = 1 / Math.max(mx * na[0] + my * na[1], 0.25); nx = mx; ny = my;
      }
      L.push([Q[i][0] + nx * h * s, Q[i][1] + ny * h * s]); R.push([Q[i][0] - nx * h * s, Q[i][1] - ny * h * s]);
    }
    return L.concat(R.reverse());
  }
  function layoutShapes() {
    st.layoutNote = '';
    const Lo = boardLayout(), copper = [], jumpers = [], sites = [];
    Lo.tr.forEach(t => { const o = outline(t.pts, t.W, t.cap); if (o) copper.push({ pts: o, des: t.des }); });
    Lo.arcs.forEach(a => {
      const k = Math.max(8, Math.ceil(Math.abs(a.a1 - a.a0) / (Math.PI / 90))), c = Array.from({ length: k + 1 }, (_, i) => { const t = a.a0 + (a.a1 - a.a0) * i / k; return [a.R * Math.cos(t), a.R * Math.sin(t)]; });
      if (a.jumper) jumpers.push(c); else { const o = outline(c, a.W); if (o) copper.push({ pts: o, des: a.des }); }
    });
    Lo.res.forEach(r => {
      const y = r.y || 0, an = (r.ang || 0) * Math.PI / 180, ca = Math.cos(an), sa = Math.sin(an), hw = (r.w || 0.8) / 2, hl = r.len / 2;
      const rot = ([u2, v]) => [r.x + u2 * ca - v * sa, y + u2 * sa + v * ca];
      sites.push({ des: r.des, v: r.v, pts: [[-hw, -hl], [hw, -hl], [hw, hl], [-hw, hl]].map(rot), at: [r.x, y], ang: r.ang || 0, len: r.len });
    });
    // port pads: a square of the feed width at the very end of each feed
    const ports = Lo.ports.map(p => {
      const t = Lo.tr.find(tt => tt.kind === 'feed' && tt.pts[tt.pts.length - 1][0] === p.x && tt.pts[tt.pts.length - 1][1] === p.y);
      const a = t.pts[t.pts.length - 2], dx = p.x - a[0], dy = p.y - a[1], Ln = Math.hypot(dx, dy) || 1;
      return { name: p.name, x: p.x - dx / Ln * Lo.w50 / 2, y: p.y - dy / Ln * Lo.w50 / 2, s: Lo.w50, ang: Math.atan2(dy, dx) * 180 / Math.PI };
    });
    const all = copper.flatMap(c => c.pts), x0 = Math.min(...all.map(p => p[0])), x1 = Math.max(...all.map(p => p[0])), y0 = Math.min(...all.map(p => p[1])), y1 = Math.max(...all.map(p => p[1]));
    return { copper, jumpers, sites, ports, box: [x0, y0, x1, y1], w50: Lo.w50 };
  }
  const fmtN = v => (Math.abs(v) < 5e-7 ? 0 : v).toFixed(6).replace(/\.?0+$/, '');
  function slugOf() { return title().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''); }
  // DXF R12 (AC1009): the oldest, most widely read flavour. Millimetres, y up, origin at the copper's lower-left corner.
  function layoutDxf() {
    const S = layoutShapes(), [x0, y0, , y1] = S.box, X = p => fmtN(p[0] - x0), Y = p => fmtN(y1 - p[1]), o = [];
    const g = (c, v) => o.push(String(c), String(v));
    const poly = (pts, layer, closed) => { g(0, 'POLYLINE'); g(8, layer); g(66, 1); g(70, closed ? 1 : 0); g(10, 0); g(20, 0); g(30, 0); pts.forEach(p => { g(0, 'VERTEX'); g(8, layer); g(10, X(p)); g(20, Y(p)); g(30, 0); }); g(0, 'SEQEND'); g(8, layer); };
    const text = (p, s, h, layer) => { g(0, 'TEXT'); g(8, layer); g(10, X(p)); g(20, Y(p)); g(30, 0); g(40, fmtN(h)); g(1, s.replace(/[^\x20-\x7e]/g, '?')); };
    g(999, `RF Coupler Designer: ${title()}`.replace(/[^\x20-\x7e]/g, '?'));
    g(0, 'SECTION'); g(2, 'HEADER'); g(9, '$ACADVER'); g(1, 'AC1009'); g(9, '$INSUNITS'); g(70, 4); g(9, '$MEASUREMENT'); g(70, 1); g(0, 'ENDSEC');
    g(0, 'SECTION'); g(2, 'TABLES');
    g(0, 'TABLE'); g(2, 'LTYPE'); g(70, 1); g(0, 'LTYPE'); g(2, 'CONTINUOUS'); g(70, 0); g(3, 'Solid line'); g(72, 65); g(73, 0); g(40, 0); g(0, 'ENDTAB');
    const layers = [['COPPER', 1], ['RESISTORS', 5], ['JUMPER', 6], ['NOTES', 7]];
    g(0, 'TABLE'); g(2, 'LAYER'); g(70, layers.length); layers.forEach(([n, c]) => { g(0, 'LAYER'); g(2, n); g(70, 0); g(62, c); g(6, 'CONTINUOUS'); }); g(0, 'ENDTAB');
    g(0, 'ENDSEC');
    g(0, 'SECTION'); g(2, 'ENTITIES');
    S.copper.forEach(c => poly(c.pts, 'COPPER', true));
    S.sites.forEach(r => { poly(r.pts, 'RESISTORS', true); text([r.at[0] + 0.6, r.at[1]], r.des + (r.v ? ' ' + fmtR(r.v).replace('Ω', 'ohm') : ''), 0.8, 'RESISTORS'); });
    S.jumpers.forEach(j => poly(j, 'JUMPER', false));
    S.ports.forEach(p => text([p.x, p.y - S.w50], p.name, 1.0, 'NOTES'));
    g(0, 'ENDSEC'); g(0, 'EOF');
    return { name: slugOf() + '_layout.dxf', text: o.join('\n') + '\n' };
  }

  // EasyEDA (Standard format, also imported by EasyEDA Pro). DXF only comes into EasyEDA as outline lines,
  // so the copper goes in as SOLIDREGION shapes: filled copper on TopLayer (id 1). Units are 10 mil (0.254 mm), y down.
  function layoutEasyeda() {
    const S = layoutShapes(), [x0, y0, x1, y1] = S.box, U = 0.254, OX = 4000, OY = 3000;
    const p2 = p => `${((p[0] - x0) / U + OX).toFixed(3)} ${((p[1] - y0) / U + OY).toFixed(3)}`;
    let id = 0; const gid = () => 'gge' + (++id), shape = [];
    // same path form EasyEDA Standard 6.5 writes itself: 'M x y L x y … Z '
    S.copper.forEach(c => shape.push(`SOLIDREGION~1~~M ${c.pts.map(p2).join(' L ')} Z ~solid~${gid()}~~~~0`));
    // resistor sites and the star's jumper as thin lines on the Document layer (12): a guide, not copper
    const doc = pts => shape.push(`TRACK~0.6~12~~${pts.map(p2).join(' ')}~${gid()}~0`);
    S.sites.forEach(r => doc(r.pts.concat([r.pts[0]])));
    S.jumpers.forEach(j => doc(j));
    // a small cross on the Document layer at each port
    S.ports.forEach(p => { const a = 0.6; doc([[p.x - a, p.y], [p.x + a, p.y]]); doc([[p.x, p.y - a], [p.x, p.y + a]]); });
    // header, layer list, object list and DRC rules copied from a file saved by EasyEDA Standard 6.5.61
    const layers = ["1~TopLayer~#FF0000~true~true~true~", "2~BottomLayer~#0000FF~true~false~true~", "3~TopSilkLayer~#FFCC00~true~false~true~", "4~BottomSilkLayer~#66CC33~true~false~true~", "5~TopPasteMaskLayer~#808080~true~false~true~", "6~BottomPasteMaskLayer~#800000~true~false~true~", "7~TopSolderMaskLayer~#800080~true~false~true~0.3", "8~BottomSolderMaskLayer~#AA00FF~true~false~true~0.3", "9~Ratlines~#6464FF~true~false~true~", "10~BoardOutLine~#FF00FF~true~false~true~", "11~Multi-Layer~#C0C0C0~true~false~true~", "12~Document~#FFFFFF~true~false~true~", "13~TopAssembly~#33CC99~false~false~false~", "14~BottomAssembly~#5555FF~false~false~false~", "15~Mechanical~#F022F0~false~false~false~", "19~3DModel~#66CCFF~false~false~false~", "21~Inner1~#999966~false~false~false~~", "22~Inner2~#008000~false~false~false~~", "23~Inner3~#00FF00~false~false~false~~", "24~Inner4~#BC8E00~false~false~false~~", "25~Inner5~#70DBFA~false~false~false~~", "26~Inner6~#00CC66~false~false~false~~", "27~Inner7~#9966FF~false~false~false~~", "28~Inner8~#800080~false~false~false~~", "29~Inner9~#008080~false~false~false~~", "30~Inner10~#15935F~false~false~false~~", "31~Inner11~#000080~false~false~false~~", "32~Inner12~#00B400~false~false~false~~", "33~Inner13~#2E4756~false~false~false~~", "34~Inner14~#99842F~false~false~false~~", "35~Inner15~#FFFFAA~false~false~false~~", "36~Inner16~#99842F~false~false~false~~", "37~Inner17~#2E4756~false~false~false~~", "38~Inner18~#3535FF~false~false~false~~", "39~Inner19~#8000BC~false~false~false~~", "40~Inner20~#43AE5F~false~false~false~~", "41~Inner21~#C3ECCE~false~false~false~~", "42~Inner22~#728978~false~false~false~~", "43~Inner23~#39503F~false~false~false~~", "44~Inner24~#0C715D~false~false~false~~", "45~Inner25~#5A8A80~false~false~false~~", "46~Inner26~#2B937E~false~false~false~~", "47~Inner27~#23999D~false~false~false~~", "48~Inner28~#45B4E3~false~false~false~~", "49~Inner29~#215DA1~false~false~false~~", "50~Inner30~#4564D7~false~false~false~~", "51~Inner31~#6969E9~false~false~false~~", "52~Inner32~#9069E9~false~false~false~~", "99~ComponentShapeLayer~#00CCCC~false~false~false~0.4", "100~LeadShapeLayer~#CC9999~false~false~false~", "101~ComponentMarkingLayer~#66FFCC~false~false~false~", "Hole~Hole~#222222~false~false~true~", "DRCError~DRCError~#FAD609~false~false~true~"];
    const objects = ["All~true~false", "Component~true~true", "Prefix~true~true", "Name~true~false", "Track~true~true", "Pad~true~true", "Via~true~true", "Hole~true~true", "Copper_Area~true~true", "Circle~true~true", "Arc~true~true", "Solid_Region~true~true", "Text~true~true", "Image~true~true", "Rect~true~true", "Dimension~true~true", "Protractor~true~true"];
    const W = (x1 - x0) / U, H = (y1 - y0) / U;
    const docObj = {
      head: { docType: '3', editorVersion: '6.5.61', newgId: true, c_para: {}, x: String(OX), y: String(OY), hasIdFlag: true, importFlag: 0, transformList: '' },
      canvas: `CA~1000~1000~#000000~yes~#FFFFFF~10~1000~1000~line~0.5~mm~1~45~visible~0.5~${OX}~${OY}~1~yes`,
      shape, layers, objects, BBox: { x: OX, y: OY, width: +W.toFixed(3), height: +H.toFixed(3) },
      preference: { hideFootprints: '', hideNets: '' },
      DRCRULE: {"Default": {"trackWidth": 1, "clearance": 0.6, "viaHoleDiameter": 2.4, "viaHoleD": 1.2}, "isRealtime": true, "isDrcOnRoutingOrPlaceVia": false, "checkObjectToCopperarea": true, "showDRCRangeLine": true}, netColors: {}
    };
    return { name: slugOf() + '_easyeda.json', text: JSON.stringify(docObj) };
  }
  // KiCad footprint (format 20221018, opens in KiCad 7, 8 and 9). Copper as filled polygons on F.Cu,
  // one pad per port, and a net tie over those pads so the copper may join them.
  function layoutKicad() {
    const S = layoutShapes(), [x0, y0, x1, y1] = S.box, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, P = p => `(xy ${fmtN(p[0] - cx)} ${fmtN(p[1] - cy)})`;
    const name = 'RFCD_' + slugOf(), q = s => '"' + String(s).replace(/["\\]/g, '') + '"', o = [];
    const txt = (kind, val, at, layer, sz) => `  (fp_text ${kind} ${q(val)} (at ${fmtN(at[0] - cx)} ${fmtN(at[1] - cy)}) (layer ${q(layer)})\n    (effects (font (size ${sz} ${sz}) (thickness ${fmtN(sz * 0.15)})))\n  )`;
    o.push(`(footprint ${q(name)} (version 20221018) (generator "rf_coupler_designer") (layer "F.Cu")`);
    o.push(`  (descr ${q(`${title()}, ${band(st.cfg)}, made by RF Coupler Designer. Copper is drawn as filled polygons; place the 0603 resistors on the marked sites. ${shareUrl()}`.replace(/[^\x20-\x7e]/g, '-'))})`);
    o.push('  (tags "RF coupler divider microstrip")', '  (attr smd)');
    o.push(`  (net_tie_pad_groups ${q(S.ports.map((_, i) => i + 1).join(','))})`);
    o.push(txt('reference', 'REF**', [cx, y0 - 2], 'F.SilkS', 1), txt('value', name, [cx, y1 + 2], 'F.Fab', 1));
    S.copper.forEach(c => o.push(`  (fp_poly (pts ${c.pts.map(P).join(' ')}) (stroke (width 0) (type solid)) (fill solid) (layer "F.Cu"))`));
    S.sites.forEach(r => { o.push(`  (fp_poly (pts ${r.pts.map(P).join(' ')}) (stroke (width 0.1) (type solid)) (fill none) (layer "F.Fab"))`); o.push(`  (fp_poly (pts ${r.pts.map(P).join(' ')}) (stroke (width 0.12) (type solid)) (fill none) (layer "F.SilkS"))`); o.push(txt('user', r.des, [r.at[0] + 1.2, r.at[1]], 'F.Fab', 0.6)); });
    S.jumpers.forEach(j => { for (let i = 0; i + 1 < j.length; i += 2) o.push(`  (fp_line (start ${fmtN(j[i][0] - cx)} ${fmtN(j[i][1] - cy)}) (end ${fmtN(j[i + 1][0] - cx)} ${fmtN(j[i + 1][1] - cy)}) (stroke (width 0.15) (type solid)) (layer "Dwgs.User"))`); });
    if (S.jumpers.length) o.push(txt('user', 'Jumper: centre point of the star', [cx, y1 + 3.5], 'Dwgs.User', 0.8));
    S.ports.forEach((p, i) => { o.push(`  (pad "${i + 1}" smd rect (at ${fmtN(p.x - cx)} ${fmtN(p.y - cy)} ${fmtN(-p.ang)}) (size ${fmtN(p.s)} ${fmtN(p.s)}) (layers "F.Cu" "F.Mask"))`); o.push(txt('user', p.name, [p.x, p.y - p.s - 0.6], 'F.Fab', 0.8)); });
    o.push(`  (fp_rect (start ${fmtN(x0 - cx - 0.5)} ${fmtN(y0 - cy - 0.5)}) (end ${fmtN(x1 - cx + 0.5)} ${fmtN(y1 - cy + 0.5)}) (stroke (width 0.05) (type solid)) (fill none) (layer "F.CrtYd"))`);
    o.push(')');
    return { name: name + '.kicad_mod', text: o.join('\n') + '\n' };
  }

  /* ---------- schematic ---------- */
  function Sch() {
    const p = []; let W = 0, H = 0;
    const ext = (x, y) => { W = Math.max(W, x); H = Math.max(H, y); };
    const s = {
      wire(...pts) { p.push(`<polyline class="w" points="${pts.map(q => q.join(',')).join(' ')}"/>`); pts.forEach(q => ext(q[0], q[1])); },
      dot(x, y) { p.push(`<circle class="dot" cx="${x}" cy="${y}" r="2.8"/>`); },
      text(x, y, t, anchor = 'middle', cls = '') { p.push(`<text x="${x}" y="${y}" text-anchor="${anchor}" class="${cls}">${t}</text>`); ext(x + 40, y + 4); },
      // component drawn along a straight segment
      comp(x1, y1, x2, y2, type, label, side = 1) {
        const len = Math.hypot(x2 - x1, y2 - y1), ang = Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI, mid = len / 2;
        let g = '';
        if (type === 'ind') { const a = mid - 22; g = `<path class="w" d="M0 0H${a}a5.5 5.5 0 0 1 11 0a5.5 5.5 0 0 1 11 0a5.5 5.5 0 0 1 11 0a5.5 5.5 0 0 1 11 0H${len}"/>`; }
        else if (type === 'res') g = `<path class="w" d="M0 0H${mid - 17}M${mid + 17} 0H${len}"/><rect class="w body" x="${mid - 17}" y="-6.5" width="34" height="13"/>`;
        else if (type === 'cap') g = `<path class="w" d="M0 0H${mid - 3.5}M${mid + 3.5} 0H${len}M${mid - 3.5} -10V10M${mid + 3.5} -10V10"/>`;
        else g = `<path class="w" d="M0 0H7M${len - 7} 0H${len}"/><rect class="w tl" x="7" y="-7.5" width="${len - 14}" height="15" rx="2"/>`;
        p.push(`<g transform="translate(${x1},${y1}) rotate(${ang})">${g}</g>`);
        if (label) {
          const horiz = Math.abs(y2 - y1) < 1, mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
          if (horiz) s.text(mx, my + (side > 0 ? -15 : 24), label);
          else s.text(mx + (side > 0 ? 14 : -14), my + 4, label, side > 0 ? 'start' : 'end');
        }
        ext(x1, y1); ext(x2, y2);
      },
      // element from a node to ground. dir: [dx,dy]
      shunt(x, y, dir, type, label, left) {
        const L = type === 'ind' ? 56 : 42, x2 = x + dir[0] * L, y2 = y + dir[1] * L;
        s.comp(x, y, x2, y2, type, null);
        const ang = Math.atan2(dir[1], dir[0]) * 180 / Math.PI;
        p.push(`<g transform="translate(${x2},${y2}) rotate(${ang})"><path class="w" d="M0 -9V9M4.5 -5.5V5.5M9 -2V2"/></g>`);
        if (left === 'low') s.text(x + 13, y + dir[1] * 62 + 4, label, 'start');
        else if (dir[0] === 0) s.text(x + (left ? -13 : 13), y + dir[1] * 21 + 4, label, left ? 'end' : 'start'); else s.text(x + dir[0] * 21, y - 15, label);
        ext(x2 + 14, y2 + 14);
      },
      port(x, y, dir, label) {
        const x2 = x + dir[0] * 30, y2 = y + dir[1] * 30;
        s.wire([x, y], [x2, y2]); p.push(`<circle class="w body" cx="${x2 + dir[0] * 4}" cy="${y2 + dir[1] * 4}" r="4"/>`);
        if (dir[0] !== 0) s.text(x2 + dir[0] * 14, y2 + 4, label, dir[0] > 0 ? 'start' : 'end', 'p');
        else s.text(x2, y2 + (dir[1] < 0 ? -12 : 22), label, 'middle', 'p');
        ext(x2 + (dir[0] > 0 ? 14 + label.length * 7.2 : 10), y2 + 10);
      },
      raw(h) { p.push(h); }, ext,
      svg() { return `<svg width="${Math.ceil(W + 14)}" height="${Math.ceil(H + 14)}" viewBox="0 0 ${Math.ceil(W + 14)} ${Math.ceil(H + 14)}" style="--w:${Math.ceil(W + 14)}px" role="img" aria-label="Schematic">${p.join('')}</svg>`; }
    };
    return s;
  }

  /* ---------- drawing plan for designs that bring their own node positions (N-way) ----------
     Used by both the page schematic and the Qucs-S export, so the two always match.
     Rules: aligned nodes get the part straight between them; otherwise the part runs along the row of the
     far node, reached by a wire up or down. A "jog" node first steps right, so its own parts to ground
     keep the up and down directions. A "rowFirst" node is reached along the near node's row. */
  function planSch(net, extraPos, usedAt) {
    const H = st.d.sch, pos = Object.assign({}, H.pos, extraPos || {}), used = {}, stack = {}, J = H.jogLen;
    (usedAt || []).forEach(([n, dir]) => { (used[n] = used[n] || new Set()).add(dir); });
    const out = { wires: [], parts: [], shunts: [], ports: [] };
    const mark = (n, dir) => { (used[n] = used[n] || new Set()).add(dir); };
    const dirTo = (A, B) => A[0] === B[0] ? (B[1] < A[1] ? 'U' : 'D') : (B[0] < A[0] ? 'L' : 'R');
    const W = (A, B, n) => { if (A[0] !== B[0] || A[1] !== B[1]) out.wires.push({ a: A, b: B, net: n }); };
    net.els.filter(e => e.a && e.b).forEach(e => {
      let a = e.a, b = e.b, A = pos[a], B = pos[b];
      if (A[0] === B[0] || A[1] === B[1]) { out.parts.push({ e, A, B, na: a, nb: b }); mark(a, dirTo(A, B)); mark(b, dirTo(B, A)); return; }
      if (H.rowFirst[a]) { [a, b] = [b, a]; [A, B] = [B, A]; }
      if (H.rowFirst[b]) { const C = [B[0], A[1]]; out.parts.push({ e, A, B: C, na: a, nb: b }); W(C, B, b); mark(a, dirTo(A, C)); mark(b, dirTo(B, C)); return; }
      if ((H.jog[b] && !H.jog[a]) || (H.jog[a] && H.jog[b] && B[0] < A[0])) { [a, b] = [b, a]; [A, B] = [B, A]; }
      if (H.jog[a]) { const j1 = [A[0] + J, A[1]], C = [j1[0], B[1]]; W(A, j1, a); W(j1, C, a); out.parts.push({ e, A: C, B, na: a, nb: b }); mark(a, 'R'); mark(b, dirTo(B, C)); return; }
      const C = [A[0], B[1]]; W(A, C, a); out.parts.push({ e, A: C, B, na: a, nb: b }); mark(a, dirTo(A, C)); mark(b, dirTo(B, C));
    });
    net.ports.forEach((n, i) => { const dir = H.portDir[n] || 'R'; mark(n, dir); out.ports.push({ i, node: n, P: pos[n], dir }); });
    net.els.filter(e => e.t !== 'NP' && (!e.a || !e.b)).forEach(e => {
      const n = e.a || e.b, prefs = (H.shunt[n] || []).concat(['U', 'D', 'L', 'R']);
      let dir = prefs.find(t => !(used[n] && used[n].has(t))), off = 0;
      if (!dir) { dir = (H.shunt[n] || ['U'])[0]; const k = n + dir; stack[k] = (stack[k] || 0) + 1; off = stack[k]; }
      mark(n, dir);
      // a second part on the same side goes 40 to the right, onto the wire that leaves the node there
      const P = pos[n], side = dir === 'U' || dir === 'D' ? [40 * off, 0] : [0, 40 * off], Q = [P[0] + side[0], P[1] + side[1]];
      if (off) W(P, Q, n);
      out.shunts.push({ e, node: n, P: Q, dir, off });
    });
    return out;
  }
  // split wires of one net wherever another wire of that net ends on them, then drop duplicates
  function splitWires(ws) {
    const ends = {}; ws.forEach(w => { if (w.net == null) return; (ends[w.net] = ends[w.net] || []).push(w.a, w.b); });
    const outw = [], seen = new Set();
    ws.forEach(w => {
      if (w.net == null) { outw.push(w); return; }
      const h = w.a[1] === w.b[1], lo = h ? Math.min(w.a[0], w.b[0]) : Math.min(w.a[1], w.b[1]), hi = h ? Math.max(w.a[0], w.b[0]) : Math.max(w.a[1], w.b[1]), fix = h ? w.a[1] : w.a[0];
      const cuts = [lo, hi].concat((ends[w.net] || []).filter(p => h ? (p[1] === fix && p[0] > lo && p[0] < hi) : (p[0] === fix && p[1] > lo && p[1] < hi)).map(p => h ? p[0] : p[1]));
      [...new Set(cuts)].sort((x, y) => x - y).forEach((c, i, arr) => {
        if (i === 0) return; const p = h ? [arr[i - 1], fix] : [fix, arr[i - 1]], q = h ? [c, fix] : [fix, c], k = p.join(',') + ':' + q.join(',');
        if (!seen.has(k)) { seen.add(k); outw.push(Object.assign({}, w, { a: p, b: q })); }
      });
    });
    return outw;
  }
  function nwaySvg() {
    const { d } = st, net = d.build(st.use), pl = planSch(net), s = Sch(), k = 0.5;
    const all = Object.values(d.sch.pos), x0 = Math.min(...all.map(p => p[0])), y0 = Math.min(...all.map(p => p[1]));
    const T = p => [Math.round((p[0] - x0) * k + 110), Math.round((p[1] - y0) * k + 70)];
    const typ = { R: 'res', L: 'ind', C: 'cap', TL: 'tl' }, lab = e => d.params[e.p] ? d.params[e.p].des : '';
    const deg = {}; const hit = n => { deg[n] = (deg[n] || 0) + 1; };
    pl.wires.forEach(w => s.wire(T(w.a), T(w.b)));
    // labels go on the side away from the parts to ground
    // a label to the right of a part to ground at the left end of a series part would run into the series part's label
    const stacked = {}, rU = {}, rD = {}, P0 = d.sch.pos;
    pl.shunts.forEach(q => { if (q.off) stacked[q.node] = 1; });
    pl.shunts.forEach(q => { const lft = !q.off && stacked[q.node]; if (q.dir === 'U' && !lft) rU[q.node] = 1; });
    pl.shunts.forEach(q => { if (q.dir === 'D') { q.low = !!rU[q.node]; if (!q.low) rD[q.node] = 1; } });
    pl.parts.forEach(q => {
      const A = T(q.A), B = T(q.B);
      let side = -1;
      if (A[1] === B[1]) { const lx = Math.min(q.A[0], q.B[0]), ln = [q.na, q.nb].find(n => P0[n] && P0[n][0] === lx && (P0[n][1] === q.A[1])); side = ln && rU[ln] ? (rD[ln] ? 1 : -1) : 1; }
      s.comp(A[0], A[1], B[0], B[1], typ[q.e.t], lab(q.e), side); hit(q.na); hit(q.nb);
    });
    const DV = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };
    pl.shunts.forEach(q => { const P = T(q.P); s.shunt(P[0], P[1], DV[q.dir], typ[q.e.t], lab(q.e), q.low ? 'low' : (!q.off && stacked[q.node]) ? 'left' : ''); hit(q.node); });
    pl.ports.forEach(q => { const P = T(q.P); s.port(P[0], P[1], DV[q.dir], d.portNames[q.i]); hit(q.node); });
    Object.keys(d.sch.pos).forEach(n => { if ((deg[n] || 0) >= 3) { const P = T(d.sch.pos[n]); s.dot(P[0], P[1]); } });
    return s.svg();
  }
  function schematic() {
    if (st.d.sch) return nwaySvg();
    const { d, cfg } = st, s = Sch(), m = d.m, lum = d.lumped, UP = [0, -1], DN = [0, 1], LT = [-1, 0], RT = [1, 0];
    if (d.circuit === 'wilkinson') {
      const N = d.N, cw = lum ? (m === 1 ? 118 : 96) : 150, xs = 172, yt = 72, yb = 222, ym = 147;
      s.port(106, ym, LT, 'Input'); s.wire([106, ym], [xs, ym]); s.wire([xs, yt], [xs, yb]); s.dot(xs, ym);
      if (lum) { s.shunt(134, ym, DN, 'cap', 'C0'); s.dot(134, ym); }
      [yt, yb].forEach((y, br) => {
        let x = xs;
        for (let k = 0; k < N; k++) for (let c = 0; c < m; c++) {
          s.comp(x, y, x + cw, y, lum ? 'ind' : 'tl', d.wlab ? d.wlab.L[br][k] : (lum ? 'L' : 'TL') + (k + 1), br ? -1 : 1); x += cw;
          if (lum) { s.shunt(x, y, br ? DN : UP, 'cap', d.wlab ? (c === m - 1 ? d.wlab.C[br][k] : d.wlab.Cm[br][k]) : c === m - 1 ? 'C' + (k + 1) : 'C' + (k + 1) + 'm'); }
          s.dot(x, y);
        }
        s.port(x, y, RT, 'Output ' + (br + 1));
      });
      for (let k = 0; k < N; k++) { if (d.rAfter && !d.rAfter[k]) continue; const x = xs + (k + 1) * m * cw; s.comp(x, yt, x, yb, 'res', 'R' + (k + 1), -1); }
      s.ext(0, yb + (lum ? 62 : 20));
    } else if (d.circuit === 'branchline') {
      const N = d.N, Gs = Math.ceil(N / 2), Gb = Math.floor(N / 2) + 1, gs = k => Math.min(k, N - 1 - k), gb = j => Math.min(j, N - j);
      const S = lum ? (N === 1 ? 150 : 132) * m : (N === 1 ? 190 : 150), V = lum ? 120 * m : 150, x1 = 170, y1 = lum ? 82 : 46, y2 = y1 + V, X = j => x1 + j * S;
      const arm = (ax, ay, bx, by, ref, cref, out, lab) => {
        for (let c = 0; c < m; c++) {
          const px = ax + (bx - ax) * c / m, py = ay + (by - ay) * c / m, qx = ax + (bx - ax) * (c + 1) / m, qy = ay + (by - ay) * (c + 1) / m;
          s.comp(px, py, qx, qy, lum ? 'ind' : 'tl', (lum ? 'L' : 'TL') + ref, lab);
          if (lum && c < m - 1) { s.shunt(qx, qy, out, 'cap', 'C' + cref); s.dot(qx, qy); }
        }
      };
      for (let k = 0; k < N; k++) {
        arm(X(k), y1, X(k + 1), y1, gs(k) + 1, Gb + gs(k) + 1, UP, 1);
        arm(X(k), y2, X(k + 1), y2, gs(k) + 1, Gb + gs(k) + 1, DN, -1);
      }
      for (let j = 0; j <= N; j++) arm(X(j), y1, X(j), y2, Gs + gb(j) + 1, Gb + Gs + gb(j) + 1, j === N ? RT : LT, j === N ? -1 : 1);
      for (let j = 0; j <= N; j++) {
        [[y1, UP], [y2, DN]].forEach(([y, cd]) => { s.dot(X(j), y); if (lum) s.shunt(X(j), y, cd, 'cap', 'C' + (gb(j) + 1)); });
      }
      s.port(X(0), y1, LT, '1 Input'); s.port(X(N), y1, RT, '2 Through'); s.port(X(N), y2, RT, '3 Coupled'); s.port(X(0), y2, LT, `4 Isolated, ${num(cfg.z0)} Ω`);
      s.ext(0, y2 + (lum ? 62 : 24));
    } else if (d.circuit === 'coupled') {
      // each section: line A on top, line B just under it. Tandem joins: A runs straight on to the next section;
      // B's left end (coupled) loops underneath to the next section's right end (its isolated side).
      const N = d.N, SW = 150, G = N > 1 ? 120 : 0, x0 = 150, yA = 70, yB = 96, X = k => x0 + k * (SW + G), yP = yB + 92;
      for (let k = 0; k < N; k++) {
        s.comp(X(k), yA, X(k) + SW, yA, 'tl', ''); s.comp(X(k), yB, X(k) + SW, yB, 'tl', '');
        s.text(X(k) + SW / 2, yA - 16, N > 1 ? `CL1 (${k + 1})` : 'CL1');
        if (k < N - 1) {
          s.wire([X(k) + SW, yA], [X(k + 1), yA]);
          const yl = yB + (k % 2 ? 66 : 40);
          s.wire([X(k), yB], [X(k) - 18, yB], [X(k) - 18, yl], [X(k + 1) + SW + 18, yl], [X(k + 1) + SW + 18, yB], [X(k + 1) + SW, yB]);
        }
      }
      s.port(X(0), yA, LT, '1 Input'); s.port(X(N - 1) + SW, yA, RT, '2 Through');
      if (N === 1) { s.port(X(0), yB, LT, '3 Coupled'); s.port(X(0) + SW, yB, RT, '4 Isolated'); s.ext(0, yB + 30); }
      else {
        s.wire([X(0) + SW, yB], [X(0) + SW + 30, yB], [X(0) + SW + 30, yP]); s.port(X(0) + SW + 30, yP, DN, '4 Isolated');
        s.wire([X(N - 1), yB], [X(N - 1) - 30, yB], [X(N - 1) - 30, yP]); s.port(X(N - 1) - 30, yP, DN, '3 Coupled');
        s.text(x0 - 30, yP + 84, 'Wires that cross without a dot are not joined: on the board each crossing is a 0 Ω jumper (crossover).', 'start', 'q');
        s.ext(X(N - 1) + SW + 120, yP + 92);
      }
    } else if (lum) {
      const A = 150 * m, y = 104, xn = [96, 96 + A, 96 + 2 * A, 96 + 3 * A], order = ['2 Output A', '1 Sum Σ', '3 Output B', '4 Diff Δ'];
      for (let a = 0; a < 3; a++) for (let c = 0; c < m; c++) {
        const px = xn[a] + A * c / m, qx = xn[a] + A * (c + 1) / m;
        s.comp(px, y, qx, y, 'ind', a === 1 ? 'L2' : 'L1');
        if (c < m - 1) { s.shunt(qx, y, DN, 'cap', d.unequal && a === 1 ? 'C4' : 'C3'); s.dot(qx, y); }
      }
      xn.forEach((x, i) => { s.dot(x, y); s.port(x, y, UP, order[i]); });
      s.shunt(xn[1], y, DN, 'cap', 'C1'); s.shunt(xn[2], y, DN, 'cap', 'C1');
      const px = d.params.find(p => /at ports 2 and 4/.test(p.role));
      if (px) { s.shunt(xn[0], y, DN, px.kind === 'L' ? 'ind' : 'cap', px.des); s.shunt(xn[3], y, DN, px.kind === 'L' ? 'ind' : 'cap', px.des); }
      const yl = y + 96, xl = xn[0] - 44, xr = xn[3] + 44, xm = (xl + xr) / 2;
      s.wire([xn[0], y], [xl, y], [xl, yl], [xm - 40, yl]); s.comp(xm - 40, yl, xm + 40, yl, 'cap', 'C2', -1); s.wire([xm + 40, yl], [xr, yl], [xr, y], [xn[3], y]);
      s.ext(xr + 10, yl + 26);
    } else {
      const cx = 250, cy = 150, r = 86, ports = [[180, '2 Output A'], [120, '1 Sum Σ'], [60, '3 Output B'], [0, '4 Diff Δ']];
      s.raw(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--ink)" stroke-width="11"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--accent-soft)" stroke-width="7.8"/>`);
      ports.forEach(([a, name]) => {
        const ca = Math.cos(a * Math.PI / 180), sa = -Math.sin(a * Math.PI / 180), x = cx + (r + 5) * ca, y = cy + (r + 5) * sa;
        s.wire([x, y], [x + 26 * ca, y + 26 * sa]); s.raw(`<circle class="w body" cx="${x + 30 * ca}" cy="${y + 30 * sa}" r="4"/>`);
        s.text(x + 42 * ca + (ca < -0.3 ? -4 : ca > 0.3 ? 4 : 0), y + 42 * sa + 4, name, ca < -0.3 ? 'end' : ca > 0.3 ? 'start' : 'middle', 'p');
      });
      [150, 90, 30].forEach(a => s.text(cx + (r - 24) * Math.cos(a * Math.PI / 180), cy - (r - 24) * Math.sin(a * Math.PI / 180) + 4, 'λ/4', 'middle', 'q'));
      s.text(cx, cy + r - 20, '3λ/4', 'middle', 'q'); s.text(cx, cy + 6, d.unequal ? 'TL1 · TL2 · TL3' : 'TL1', 'middle');
      s.ext(cx + r + 150, cy + r + 20);
    }
    return s.svg();
  }

  /* ---------- charts ---------- */
  const charts = [];
  function niceStep(span, n) { const raw = span / n, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p; }
  function drawChart(c) {
    const host = $(c.id); if (!host) return;
    const W = Math.max(280, host.clientWidth), H = c.h, m = { l: 46, r: 12, t: 20, b: 36 }, fs = c.freqs, fa = fs[0], fb = fs[fs.length - 1];
    const X = f => m.l + (f - fa) / (fb - fa) * (W - m.l - m.r), Y = v => m.t + (c.y1 - v) / (c.y1 - c.y0) * (H - m.t - m.b);
    const u = funitOf(fb), uName = u === 1e9 ? 'GHz' : u === 1e6 ? 'MHz' : 'kHz', stp = niceStep((fb - fa) / u, W < 480 ? 4 : 7);
    let g = `<defs><clipPath id="${c.id}-clip"><rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}"/></clipPath></defs>`;
    g += `<rect class="band" x="${X(c.band[0])}" y="${m.t}" width="${X(c.band[1]) - X(c.band[0])}" height="${H - m.t - m.b}"/>`;
    for (let v = c.y0; v <= c.y1 + 1e-9; v += c.step) g += `<line class="grid-l" x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${m.l - 7}" y="${Y(v) + 4}" text-anchor="end">${num(v, 3).replace('-', '−')}</text>`;
    for (let v = Math.ceil(fa / u / stp) * stp; v <= fb / u + 1e-9; v += stp) g += `<line class="axis" x1="${X(v * u)}" x2="${X(v * u)}" y1="${H - m.b}" y2="${H - m.b + 5}"/><text x="${X(v * u)}" y="${H - m.b + 18}" text-anchor="middle">${num(v, 4)}</text>`;
    g += `<line class="axis" x1="${m.l}" x2="${W - m.r}" y1="${H - m.b}" y2="${H - m.b}"/>`;
    g += `<line class="band-e" x1="${X(c.band[0])}" x2="${X(c.band[0])}" y1="${m.t}" y2="${H - m.b}"/><line class="band-e" x1="${X(c.band[1])}" x2="${X(c.band[1])}" y1="${m.t}" y2="${H - m.b}"/>`;
    g += `<text class="t" x="${(X(c.band[0]) + X(c.band[1])) / 2}" y="${m.t + 13}" text-anchor="middle">your band</text>`;
    if (c.spec != null) g += `<line class="spec" x1="${m.l}" x2="${W - m.r}" y1="${Y(c.spec)}" y2="${Y(c.spec)}"/><text class="t" x="${W - m.r - 4}" y="${Y(c.spec) - 5}" text-anchor="end">target ${num(c.spec).replace('-', '−')} dB</text>`;
    g += `<text class="t" x="${W - m.r}" y="${H - 3}" text-anchor="end">frequency, ${uName}</text><text class="t" x="${m.l - 7}" y="10" text-anchor="end">${c.unit || 'dB'}</text>`;
    const lo = c.y0 - 0.06 * (c.y1 - c.y0);
    c.series.forEach(sr => { let pen = 'M'; const d = sr.data.map((v, i) => { if (!isFinite(v)) { pen = 'M'; return ''; } const p = pen + X(fs[i]).toFixed(1) + ' ' + Y(Math.max(lo, Math.min(c.y1 + 1, v))).toFixed(1); pen = 'L'; return p; }).join('');
      g += `<path class="tr ${sr.cls}${sr.ghost ? ' ghost' : ''}${sr.meas ? ' meas' : ''}" clip-path="url(#${c.id}-clip)" d="${d}"/>`; });
    g += `<g class="hov" style="display:none"><line class="cross" y1="${m.t}" y2="${H - m.b}"/>${c.series.filter(sr => !sr.ghost).map(sr => `<circle class="mk ${sr.cls}" r="4.5"/>`).join('')}</g>`;
    g += `<rect class="hit" x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}" fill="transparent"/>`;
    host.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${c.title}">${g}</svg><div class="tip-box" style="display:none"></div>`;
    const hov = host.querySelector('.hov'), tip = host.querySelector('.tip-box'), hit = host.querySelector('.hit'), solid = c.series.filter(sr => !sr.ghost);
    const move = ev => {
      const r = hit.getBoundingClientRect(), i = Math.max(0, Math.min(fs.length - 1, Math.round((ev.clientX - r.left) / r.width * (fs.length - 1))));
      hov.style.display = ''; hov.querySelector('line').setAttribute('x1', X(fs[i])); hov.querySelector('line').setAttribute('x2', X(fs[i]));
      hov.querySelectorAll('circle').forEach((ci, k) => { const v = solid[k].data[i]; ci.setAttribute('cx', X(fs[i])); ci.setAttribute('cy', Y(Math.max(c.y0, Math.min(c.y1, v)))); ci.style.display = !isFinite(v) || v < c.y0 || v > c.y1 ? 'none' : ''; });
      tip.innerHTML = `<b>${fmtF(fs[i], 4)}</b>` + solid.filter(sr => isFinite(sr.data[i])).map(sr => `<div><span><i class="${sr.cls}${sr.meas ? ' m' : ''}"></i>${sr.name}${sr.meas ? ', measured' : ''}</span><em>${dBs(sr.data[i], c.dec)}${c.unit || ' dB'}</em></div>`).join('');
      tip.style.display = ''; const tw = tip.offsetWidth, px = X(fs[i]);
      tip.style.left = Math.max(0, Math.min(W - tw, px + (px > W / 2 ? -tw - 12 : 12))) + 'px'; tip.style.top = (m.t + 6) + 'px';
    };
    hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move);
    hit.addEventListener('pointerleave', () => { hov.style.display = 'none'; tip.style.display = 'none'; });
  }
  let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (document.documentElement.classList.contains('printing')) return; if (tab === 'perf') charts.forEach(drawChart); if (tab === 'what') whatUpdate(); }, 120); });


  /* ---------- "what if" sliders: change one value, see why the response moves ---------- */
  function whatNet() {
    const { d, cfg } = st, w = st.wi, vals = st.use.slice();
    let phys = null;
    if (d.lumped) {
      d.params.forEach((p, i) => { const k = 1 + (w.pct[i] || 0) / 100, g = (p.kind === 'L' || p.kind === 'C') ? 1 + w.all / 100 : 1; vals[i] *= k * g; });
    } else {
      phys = {}; const sub = cfg.sub;
      d.params.forEach((p, i) => {
        if (p.kind === 'R') { vals[i] *= 1 + (w.pct[i] || 0) / 100; return; }
        if (p.kind === 'K') { const o = st.phys[i]; if (o.ok) phys[i] = Object.assign({}, o, { S: o.S * (1 + (w.pct[i] || 0) / 100), len: o.len * (1 + w.all / 100) }); else phys[i] = o; return; }
        if (p.kind !== 'Z') return;
        const o = st.phys[i], W = o.W * (1 + (w.pct[i] || 0) / 100), lamG = o.lamG * (1 + w.all / 100);
        if (!w.pct[i]) { phys[i] = Object.assign({}, o, { lamG }); return; }
        const an = cfg.tech === 'ms' ? RF.msAnalyze(W, sub.h, sub.t, sub.er) : RF.slAnalyze(W, sub.b, sub.t, sub.er);
        phys[i] = Object.assign({}, o, { W, Z: an.z0, lamG, mdl: RF.lineModel(Object.assign({ kind: cfg.tech }, sub), W, an.z0, an.eeff) });
      });
    }
    return { net: d.build(vals, { real: true, phys: phys || st.phys }), vals, phys };
  }
  function bestMatchF(sw) { let k = 0; sw.s11.forEach((v, i) => { if (v < sw.s11[k]) k = i; }); return sw.s11[k] < -20 ? st.freqs[k] : null; }   // null: no clear dip
  function whyText(base, now, fB, fN) {
    const { d } = st, w = st.wi, i = w.last, circ = d.circuit;
    if (i == null) return '<p>Move any slider. The explanation for that part appears here.</p>';
    const pct = i === 'all' ? w.all : (w.pct[i] || 0);
    let t;
    if (i === 'all') t = d.lumped
      ? `Every L and C sets a frequency through f = 1/(2π√LC). Scale all of them by the same factor and every one of those frequencies moves together: about ${(100 * (1 / (1 + pct / 100) - 1)).toFixed(0)}% for ${pct > 0 ? '+' : ''}${pct}% on the parts. The shape of the response stays the same; it just slides along the frequency axis. This is what parts that all drift the same way do (one batch, or temperature).`
      : `A quarter-wave line only does its job at the frequency where it is exactly λ/4 long. Make every line ${pct > 0 ? 'longer' : 'shorter'} by ${Math.abs(pct)}% and that frequency moves about ${(100 * (1 / (1 + pct / 100) - 1)).toFixed(0)}%, so the whole response slides along the axis. The same thing happens when the board's εr is not what you assumed: a higher εr slows the wave, so the same copper is electrically longer.`;
    else {
      const p = d.params[i], role = p.role.toLowerCase();
      if (p.kind === 'K') {
        const o = st.phys[i], a = pairK(o.W, o.S), b = pairK(o.W, o.S * (1 + pct / 100));
        t = `A ${pct > 0 ? 'wider' : 'narrower'} gap lets ${pct > 0 ? 'less' : 'more'} of the field reach the other track, so each section couples ${pct > 0 ? 'less' : 'more'}: k = (Z0e − Z0o)/(Z0e + Z0o) goes from ${num(a.k, 3)} (${(-20 * Math.log10(a.k)).toFixed(2)} dB) to ${num(b.k, 3)} (${(-20 * Math.log10(b.k)).toFixed(2)} dB). ${d.N > 1 ? `With ${d.N} sections in tandem that change adds up, so the split moves a lot: this is why the gap is the number to get right when the board is etched. ` : 'The coupled output follows it directly. '}The match also shifts a little, because √(Z0e·Z0o) moves from ${num(a.Z, 3)} Ω to ${num(b.Z, 3)} Ω.`;
      } else if (p.kind === 'R') t = isTri(circ)
        ? `When the outputs carry the same signal, both ends of ${p.des} sit at the same voltage, so no current flows in it. That is why the input match and the loss barely move. It only works when something comes back from one output: it soaks that up so it does not reach the other output. So a wrong value shows up in <b>isolation</b> and <b>output match</b> first.`
        : `This resistor terminates a port. A wrong value reflects part of the power back into the coupler.`;
      else if (circ === 'wideq' && /^(low|high)-pass arm/.test(role)) t = /^low/.test(role)
        ? `This part belongs to the low-pass arm, which <b>delays</b> its output. A bigger value delays it more, so the phase between the outputs grows, mostly at the top of the band. It also pulls the arm's cutoff down, so this output loses power first near the top.`
        : `This part belongs to the high-pass arm, which <b>advances</b> its output. A smaller value advances it more, so the phase between the outputs grows, mostly at the bottom of the band. It also pushes the arm's cutoff up, so this output loses power first near the bottom.`;
      else if (p.kind === 'L') t = /shunt/.test(role)
        ? `This inductor cancels the leftover capacitance seen at the outputs of the unequal design. Off value, and the outputs stop being matched, so the output match and the split move first.`
        : `A series inductor and its shunt capacitors copy a short piece of line (π-cell). L = Z·sinθ/ω: more L makes the cell act like a line that is both longer and higher in impedance. So the frequency where it works best moves ${pct > 0 ? 'down' : 'up'}, and the match gets worse because the impedance is no longer right.`;
      else if (p.kind === 'C') t = /series/.test(role)
        ? `This capacitor stands in for the 3λ/4 arm. That arm has to give a phase step of 270° (the same as −90°), and a capacitor gives it only near f₀. Change it and the frequency where the two paths cancel at the Δ port moves, so <b>isolation</b> is hit first.`
        : /ports 2 and 4/.test(role)
        ? `This capacitor cancels the leftover inductance seen at the outputs of the unequal design. Off value, and the outputs stop being matched.`
        : `A shunt capacitor is the other half of the π-cell: C = tan(θ/2)/(ωZ). More C makes the cell look like a line that is longer and lower in impedance. Too much also pulls the cell's low-pass cutoff down, which is why lumped designs lose power at the top of the band.`;
      else {
        const o = st.phys[i], W = o.W * (1 + pct / 100), sub = st.cfg.sub, an = pct ? (st.cfg.tech === 'ms' ? RF.msAnalyze(W, sub.h, sub.t, sub.er) : RF.slAnalyze(W, sub.b, sub.t, sub.er)) : { z0: o.Z };
        t = `A ${pct > 0 ? 'wider' : 'narrower'} track has ${pct > 0 ? 'lower' : 'higher'} impedance: ${num(o.Z, 3)} Ω → ${num(an.z0, 3)} Ω here. The length stays the same, so the main change is the impedance step the quarter-wave makes (Z<sub>in</sub> = Z²/Z<sub>load</sub>). `
          + (circ === 'branchline' ? (/branch/.test(role) ? 'The branch (cross) lines set how much power couples across, so the coupled output and the match move first.' : 'The through lines set how much power stays on the top line, so the split between through and coupled moves first.')
            : circ === 'ratrace' ? 'In a rat-race the ratio of the arm impedances sets the split, so the two outputs move apart.'
            : 'In a Wilkinson each arm transforms the output load up to the input. The wrong impedance spoils the input match first, and in an unequal split it also moves the split.');
      }
    }
    // what actually happened
    const rows = [['input match', base.s11, now.s11], ['isolation', base.iso, now.iso]].concat(isTri(d.circuit) ? [['output match', base.s22, now.s22]] : [])
      .concat(d.circuit === 'wideq' ? [['phase error', base.phErr, now.phErr, '°']] : []);
    const worst = rows.map(r => [r[0], r[2] - r[1], r]).sort((a, b) => b[1] - a[1])[0];
    let what = '';
    if (fB && fN && Math.abs(fN - fB) / fB > 0.01) what += ` The best match moved from ${fmtF(fB, 4)} to ${fmtF(fN, 4)}.`;
    if (worst[1] > 0.5) what += ` Biggest change in your band: ${worst[0]}, from ${worst[2][3] ? `${worst[2][1].toFixed(1)}° to ${worst[2][2].toFixed(1)}°` : `${dBs(worst[2][1])} to ${dBs(worst[2][2])} dB`}.`;
    else if (pct && !what) what += ' In your band nothing gets more than 0.5 dB worse, so this part is forgiving.';
    return `<p>${t}</p>${what ? `<p class="wh-res"><b>What happened:</b>${what}</p>` : ''}`;
  }
  const pairK = (W, S) => { const m = RF.clModes(st.cfg.tech, st.cfg.sub, W, S, st.d.f0); return { k: (m.Ze - m.Zo) / (m.Ze + m.Zo), Z: Math.sqrt(m.Ze * m.Zo) }; };
  function whatValue(i) {
    const { d } = st, w = st.wi, p = d.params[i], pct = w.pct[i] || 0;
    if (p.kind === 'K') { const o = st.phys[i]; if (!o.ok) return ''; const S = o.S * (1 + pct / 100), c = pairK(o.W, S); return `${S.toFixed(3)} mm, ${(-20 * Math.log10(c.k)).toFixed(2)} dB each`; }
    if (p.kind === 'Z') { const o = st.phys[i], W = o.W * (1 + pct / 100), sub = st.cfg.sub, an = st.cfg.tech === 'ms' ? RF.msAnalyze(W, sub.h, sub.t, sub.er) : RF.slAnalyze(W, sub.b, sub.t, sub.er); return `${W.toFixed(2)} mm, ${num(pct ? an.z0 : o.Z, 3)} Ω`; }
    return fmtV(p.kind, st.use[i] * (1 + pct / 100) * ((p.kind === 'L' || p.kind === 'C') && d.lumped ? 1 + w.all / 100 : 1));
  }
  function whatPane() {
    const { d } = st, w = st.wi, sl = (id, lab, sub, val, v) => `<div class="wh-row"><label for="wi-${id}"><b>${lab}</b><small>${sub}</small></label><input type="range" id="wi-${id}" data-k="${id}" min="-50" max="50" step="1" value="${v}"><output id="wo-${id}">${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v)}%<small>${val}</small></output></div>`;
    const list = [sl('all', d.lumped ? 'All inductors and capacitors' : 'All line lengths', d.lumped ? 'moves every resonance together' : 'like a board with a different εr', '', w.all)]
      .concat(d.params.map((p, i) => sl(i, `${p.des}${p.count > 1 ? ' ×' + p.count : ''}${p.kind === 'Z' ? ' width' : p.kind === 'K' ? ' gap' : ''}`, p.role, whatValue(i), w.pct[i] || 0)));
    return `<div class="blk"><h3><span class="grow">Change one value and see why</span><button type="button" class="btn" id="wi-reset">Reset</button></h3>
      <p class="sub">Each slider moves one ${d.lumped ? 'part' : 'track or part'} away from the value in your design (−50% to +50%). Dashed lines are your design; solid lines are the changed one. Nothing here changes your design.</p>
      <div class="wh-grid"><div class="wh-list">${list.join('')}</div><div class="wh-why" id="wi-why" aria-live="polite"></div></div></div>
    <div class="blk"><h3>Match and isolation</h3><div class="legend" id="wi-leg"></div><div class="chart" id="ch-wi"></div></div>
    <div class="blk"><h3>Power split</h3><div class="chart" id="ch-wi2"></div></div>
    <div class="blk"><h3>Worst values across ${band(st.cfg)}</h3><div id="wi-tab"></div></div>`;
  }
  function whatUpdate() {
    if (!st || !$('ch-wi')) return;
    const { d, cfg, spec } = st, wilk = d.circuit === 'wilkinson', tri = isTri(d.circuit), fsB = RF.linspace(cfg.f1, cfg.f2, 41);
    const W = whatNet(), sw = sweepOf(W.net, st.freqs), base = st.sum.use, now = RF.bandSummary(d.circuit, W.net, fsB, spec);
    const keys = tri ? ['s11', 's22', 'iso'] : ['s11', 'iso'], names = tri ? ['Input match', 'Output match', 'Isolation'] : ['Input match', 'Isolation'];
    const sk = wilk && !d.unequal && !NW() ? ['thru'] : ['thru', 'coup'], sn = NW() ? ['Strongest output', 'Weakest output'] : wilk ? (d.unequal ? ['Output 1', 'Output 2'] : ['Each output']) : (d.circuit === 'branchline' || d.circuit === 'coupled') ? ['Through', 'Coupled'] : d.circuit === 'wideq' ? ['Output 0°', 'Output +90°'] : ['Output A', 'Output B'];
    $('wi-leg').innerHTML = names.map((n, i) => `<span><i class="c${i + 1}"></i>${n}</span>`).join('') + '<span><i class="g"></i>dashed: your design</span>';
    const ser = (ks, ns, a, b) => ks.map((k, i) => ({ cls: 'c' + (i + 1), name: ns[i] + ', design', data: a[k], ghost: 1 })).concat(ks.map((k, i) => ({ cls: 'c' + (i + 1), name: ns[i], data: b[k] })));
    let lo = -3.5, hi = -2.5; sk.forEach(k => [st.sw.use[k], sw[k]].forEach(a => a.forEach((v, j) => { if (isFinite(v) && st.freqs[j] >= cfg.f1 && st.freqs[j] <= cfg.f2) { lo = Math.min(lo, v); hi = Math.max(hi, v); } })));
    const zy0 = Math.max(-16, Math.floor(lo - 0.6)), zy1 = Math.min(0, Math.ceil(hi + 0.4));
    drawChart({ id: 'ch-wi', h: 280, freqs: st.freqs, band: [cfg.f1, cfg.f2], y0: -40, y1: 0, step: 10, spec: -spec.rl, dec: 1, title: 'Match and isolation, design and changed', series: ser(keys, names, st.sw.use, sw) });
    drawChart({ id: 'ch-wi2', h: 190, freqs: st.freqs, band: [cfg.f1, cfg.f2], y0: zy0, y1: zy1, step: (zy1 - zy0) > 6 ? 2 : 1, spec: null, dec: 2, title: 'Power to each output, design and changed', series: ser(sk, sn, st.sw.use, sw) });
    const fB = bestMatchF(st.sw.use), fN = bestMatchF(sw);
    const cell = (a, b, lowerBetter, f) => { const dd = b - a, cls = Math.abs(dd) < 0.05 ? '' : (dd < 0) === lowerBetter ? 'ok-t' : 'bad-t'; return `<td class="n">${f(a)}</td><td class="n ${cls}">${f(b)}</td>`; };
    const db = v => dBs(v) + ' dB', rows = [['Input match', base.s11, now.s11, 1, db], tri ? ['Output match', base.s22, now.s22, 1, db] : null, ['Isolation', base.iso, now.iso, 1, db], ['Highest loss to an output', base.ilMax, now.ilMax, 1, v => v.toFixed(2) + ' dB'],
      (!wilk || d.unequal || NW()) ? [d.unequal ? 'Split error' : NW() ? 'Spread between outputs' : 'Imbalance', base.imb, now.imb, 1, v => v.toFixed(2) + ' dB'] : null, (!wilk || NW()) ? [NW() ? 'Phase spread' : 'Phase error', base.phErr, now.phErr, 1, v => v.toFixed(1) + '°'] : null].filter(Boolean);
    $('wi-tab').innerHTML = `<div class="scroll"><table><thead><tr><th></th><th class="n">Your design</th><th class="n">Changed</th></tr></thead><tbody>${rows.map(r => `<tr><td>${r[0]}</td>${cell(r[1], r[2], r[3], r[4])}</tr>`).join('')}
      <tr><td>Best match at</td><td class="n">${fB ? fmtF(fB, 4) : 'no clear dip'}</td><td class="n">${fN ? fmtF(fN, 4) : 'no clear dip'}</td></tr>
      <tr><td>Meets your targets</td><td class="n">${base.pass ? 'yes' : 'no'}</td><td class="n ${now.pass === base.pass ? '' : now.pass ? 'ok-t' : 'bad-t'}">${now.pass ? 'yes' : 'no'}</td></tr></tbody></table></div>`;
    $('wi-why').innerHTML = whyText(base, now, fB, fN);
    d.params.forEach((p, i) => { const o = $('wo-' + i); if (o) { const v = st.wi.pct[i] || 0; o.innerHTML = `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v)}%<small>${whatValue(i)}</small>`; } });
    const oa = $('wo-all'); if (oa) oa.innerHTML = `${st.wi.all > 0 ? '+' : st.wi.all < 0 ? '−' : '±'}${Math.abs(st.wi.all)}%<small></small>`;
  }

  /* ---------- print / PDF sheet ---------- */
  let printPrev = null;
  function printPrep() {
    if (!st || printPrev) return;
    printPrev = document.documentElement.getAttribute('data-theme');
    document.documentElement.setAttribute('data-theme', 'light'); document.documentElement.classList.add('printing');
    sheet.querySelectorAll('[role=tabpanel]').forEach(p => { p.hidden = false; });
    charts.forEach(drawChart);
  }
  function printDone() {
    if (printPrev === null && !document.documentElement.classList.contains('printing')) return;
    document.documentElement.classList.remove('printing');
    if (printPrev) document.documentElement.setAttribute('data-theme', printPrev); else document.documentElement.removeAttribute('data-theme');
    printPrev = null; if (st) render();
  }
  window.addEventListener('beforeprint', printPrep); window.addEventListener('afterprint', printDone);
  function printInputs() {
    const { cfg, spec, d } = st, t = cfg.tol, P = cfg.parts || {};
    const rows = [['Band', `${band(cfg)}, centre ${fmtF(d.f0, 4)}`], ['Built as', TECH[cfg.tech] + (cfg.tech === 'ms' ? `, εr ${cfg.sub.er}, h ${cfg.sub.h} mm, copper ${cfg.sub.t} mm, tan δ ${cfg.sub.tand}` : cfg.tech === 'sl' ? `, εr ${cfg.sub.er}, b ${cfg.sub.b} mm, copper ${cfg.sub.t} mm` : '')],
      ['Targets', `match and isolation ≤ −${spec.rl} dB${d.circuit === 'wilkinson' && !d.unequal ? '' : `, ${d.unequal ? 'split error' : 'imbalance'} ≤ ${spec.imb} dB`}${d.circuit === 'wilkinson' ? '' : `, phase ≤ ${spec.ph}°`}`],
      d.unequal ? ['Power split', `${d.split} dB`] : null,
      d.lumped ? ['Parts', `${P.lcSeries || 'E24'} L and C (inductors: ${[P.stock && P.stock.length ? `${P.stock.map(fmtL).join(', ')} at Q ${P.qL}` : '', P.lmax ? `kit up to ${fmtL(P.lmax)}${P.lres ? `, ${num(P.lres)} Ω` : ''}` : ''].filter(Boolean).join(' and ') || `Q ${P.qL}`}; capacitors Q ${P.qC}), ${P.rSeries || 'E24'} resistors`] : null,
      ['Tolerances', d.lumped ? `L ±${num(t.L * 100)}%, C ±${num(t.C * 100)}%, R ±${num(t.R * 100)}%` : `εr ±${t.er}, width ±${num(t.w * 100)}%`]].filter(Boolean);
    return `<div class="ponly pin"><table><tbody>${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</tbody></table></div>`;
  }

  /* ---------- text blocks ---------- */
  const TECH = { lumped: 'Lumped L-C', ms: 'Microstrip', sl: 'Stripline' };
  // names of the two outputs and the ideal loss to each for the chosen split
  function outNames() { const c = st.d.circuit; return c === 'wilkinson' ? ['output 1', 'output 2'] : c === 'wideq' ? ['the 0° output', 'the +90° output'] : (c === 'branchline' || c === 'coupled') ? ['through', 'coupled'] : ['output A', 'output B']; }
  function theOut(i) { const n = outNames()[i]; return st.d.circuit === 'wilkinson' ? n : 'the ' + n; }
  function idealLoss() { const r = Math.pow(10, -(st.d.split || 0) / 10); return [10 * Math.log10(1 + r), 10 * Math.log10(1 + 1 / r)]; }
  const NW = () => st.d.ways > 2;
  const idealDb = () => NW() ? 10 * Math.log10(st.d.ways) : 3.0103;
  function title() {
    const { d } = st;
    if (d.circuit === 'coupled') return `${num(d.proto.C)} dB coupled-line ${Math.abs(d.proto.C - 3) < 0.05 ? '90° hybrid' : 'coupler'}${d.N > 1 ? `, ${d.N} sections in tandem` : ''}`;
    if (d.circuit === 'wideq') return `Wideband quad (90°) splitter, ${d.N} section${d.N > 1 ? 's' : ''}`;
    if (NW()) return `${d.ways}-way Wilkinson power divider, ${d.topo === 'star' ? 'star' : 'tree' + (d.N > 1 ? ` of ${d.N}-section stages` : ' of 2-way stages')}`;
    const tail = d.unequal ? `, ${num(Math.abs(d.split))} dB unequal split` : '';
    if (d.unequal) return (d.circuit === 'wilkinson' ? 'Wilkinson power divider' : d.circuit === 'branchline' ? 'Branch-line 90° hybrid' : 'Rat-race 180° hybrid') + tail;
    return d.circuit === 'wilkinson' ? (d.N > 1 ? d.N + '-section ' : '') + 'Wilkinson power divider' : d.circuit === 'branchline' ? (d.N > 1 ? d.N + '-section branch-line 90° hybrid' : 'Branch-line 90° hybrid') : 'Rat-race 180° hybrid';
  }
  function notices() {
    const { d, cfg, spec, sum } = st, out = [], add = (lvl, html) => out.push({ lvl, html });
    const f0 = d.f0, ratio = cfg.f2 / cfg.f1, bw = 100 * (cfg.f2 - cfg.f1) / f0;
    // what a branch-line can really do: even 3 sections run out at about 1.4:1 (±17%) for 20 dB, a little more for 15 dB
    const tooWide = d.circuit === 'branchline' && ratio > 1.6, lam = RF.C0 / f0 / 4 / Math.sqrt(3.3) * 1000;   // λ/4 on FR-4, mm
    const wideOk = f0 < 500e6 && ratio <= 5;        // L and C parts still behave here
    if (!sum.use.pass && !st.busy) {
      const fixes = [], big = `<button type="button" class="btn" id="go-wideq">Switch to the wideband quad</button>`;
      if (tooWide) {
        add('crit', `<b>A branch-line cannot cover ${band(cfg)}.</b> It misses the ${st.worst.target} target by ${st.worst.miss} (${st.worst.what} is ${st.worst.value} at ${fmtF(st.worst.f)}). Its arms are a quarter-wave long at ${fmtF(f0, 3)} only; your band is ${num(ratio, 2)}:1, and even 3 sections stay good over about 1.4:1. No part values fix that. `
          + (wideOk ? `Use a circuit made for wide bands instead: ${big}` : lam < 150 ? 'For a band this wide use the coupled-line coupler (circuit 4) with 2 or 3 sections in tandem.' : 'Narrow the band.'));
      } else {
        if (d.circuit !== 'ratrace' && d.N < 3 && !d.unequal && !(NW() && d.topo === 'star')) fixes.push(d.circuit === 'coupled' ? `add a section in tandem (try ${d.N + 1})` : `add a section (try ${d.N + 1})`);
        if (d.circuit === 'coupled' && st.sum.use.imb > spec.imb) fixes.push(`allow more imbalance: the ideal lines alone drift up to ${num(d.proto.errBest, 2)} dB over this band, so set “Allowed imbalance” to at least ${num(Math.ceil((st.sum.use.imb + 0.05) * 10) / 10, 2)} dB`);
        if (d.circuit === 'wideq' && sum.use.phErr > spec.ph) fixes.push(`allow ${Math.ceil(sum.use.phErr)}° of phase error`);
        if (d.circuit === 'wideq' && sum.use.imb > spec.imb) fixes.push(`allow ${num(Math.ceil(sum.use.imb * 10 + 0.5) / 10, 2)} dB of imbalance${cfg.parts.lres ? ' (the inductor resistance causes most of it)' : ''}`);
        if (NW() && d.topo === 'star') fixes.push('switch to the tree with 2 sections');
        if (d.unequal) fixes.push('use a smaller split');
        if (d.lumped && d.m === 1 && !RF.limited(cfg.parts)) fixes.push('use 2 L-C cells per quarter-wave');
        if (d.lumped && !cfg.optimise) fixes.push('turn the optimiser on');
        if (d.lumped && RF.limited(cfg.parts)) fixes.push('add more values under “My inductors”, or clear that list to see which values to buy');
        fixes.push('narrow the band');
        const wm = Math.max(sum.use.s11, isTri(d.circuit) ? sum.use.s22 : -99, sum.use.iso);
        if (/match|isolation/.test(st.worst.what) && wm < -3) fixes.push(d.circuit === 'wideq' && spec.rl > 15 ? '<button type="button" class="btn" id="go-rl">use a 15 dB target</button>' : `accept a ${Math.max(3, Math.floor(-wm + 0.05))} dB target`);
        if (d.circuit === 'ratrace') fixes.push('for wide bands, use a coupled-line rat-race (not in this version)');
        if (d.circuit === 'branchline' && d.N === 3 && wideOk) fixes.push(`or use a circuit made for wide bands: ${big}`);
        else if (d.circuit === 'branchline' && d.N === 3 && lam < 150) fixes.push('for wide bands, try the coupled-line coupler (circuit 4) with 2 or 3 sections in tandem');
        add('crit', `<b>This design misses the ${st.worst.target} target by ${st.worst.miss}.</b> The weakest point is ${st.worst.what}, ${st.worst.value} at ${fmtF(st.worst.f)}. To fix it you can: ${fixes.join('; ')}.`);
      }
    }
    if (st.checked) { const k = st.checked; add('good', `<b>Checked design.</b> These values were picked by a longer search (${k.need.map(fmtL).join(' and ')} inductors, common capacitor and resistor values), then checked in Qucs-S and with an <b>EM simulation</b> of a real-size board: SWR ${k.em.swr} or better and ${k.em.ph[0]}° to ${k.em.ph[1]}° from ${band(cfg)}${cfg.parts.qL === 25 ? '' : ' (with Q 25 inductors)'}. See “How it was calculated”.`); }
    if (d.lumped && RF.limited(cfg.parts)) {
      const ch = d.params.map((p, i) => p.kind === 'L' ? [p, chainTxt(st.use[i], cfg.parts)] : null).filter(x => x && x[1]);
      const tot = d.params.reduce((a, p, i) => a + (p.kind === 'L' ? p.count * RF.chainN(st.use[i], cfg.parts) : 0), 0);
      if (ch.length) add(tot > 16 ? 'warn' : 'tip', `<b>Some inductors are made from several in series:</b> ${ch.map(([p, s]) => `${p.des} = ${s}`).join(', ')}. That makes ${tot} inductors on the board. Values in series add up, and so do their resistances and solder joints.`);
      if (cfg.parts.lres > 0) {
        const x = 2 * Math.PI * f0 * cfg.parts.lmax, Q = x / cfg.parts.lres, kitOnly = !cfg.parts.stock.length, used = d.params.some((p, i) => p.kind === 'L' && RF.lMake(st.use[i], cfg.parts).kit > 0);
        if (used) add(Q < 15 && kitOnly ? 'warn' : 'tip', `<b>Your ${fmtL(cfg.parts.lmax)} kit inductors have a Q of about ${num(Q, 2)} at ${fmtF(f0, 2)}</b> (ωL / R = ${num(x, 3)} / ${num(cfg.parts.lres)} Ω). ${Q < 15 ? (kitOnly ? `They turn part of your signal into heat: up to ${(sum.use.ilMax - idealDb()).toFixed(1)} dB extra loss here. Bigger parts (1206, or wire-wound 0805) lose much less.` : 'That is low, so the design uses as few of them as it can.') : 'That is fine for this circuit.'}`);
      }
      if (cfg.parts.stock.length) add('tip', `<b>The other inductors are assumed to have a Q of ${cfg.parts.qL}</b> (change it under “Parts and tolerances”). Measure one before you build: solder it from an SMA centre pin to ground and read its L and R with a VNA at the bottom, middle and top of your band. Q = 2π·f·L / R.`);
    }
    if (d.circuit !== 'wilkinson' && st.pass) {
      const w = 100 * (st.pass[1] - st.pass[0]) / f0;
      add(sum.use.pass ? 'tip' : 'warn', `<b>Usable range: ${fmtF(st.pass[0])} to ${fmtF(st.pass[1])} (about ${num(w, 2)}% wide).</b> ${d.circuit === 'ratrace' ? 'A single rat-race ring only works well close to its centre frequency.' : d.circuit === 'wideq' ? 'The two arms shift their phase together, so the difference stays close to 90° over a wide band.' : d.circuit === 'coupled' ? (d.N === 1 ? 'A single coupled section keeps its coupling within about ±0.5 dB over roughly an octave.' : `Sections in tandem trade a little balance for a wide band.`) : d.N === 1 ? 'A single-section branch-line only works well close to its centre frequency. Adding sections widens it.' : `A ${d.N}-section branch-line covers more than the classic one.`} You asked for ${num(bw, 2)}%.`);
    }
    if (sum.use.pass && st.mc.yield < 0.5) add('warn', `<b>This design only just passes.</b> With normal part tolerances, ${Math.round(100 * st.mc.yield)}% of builds meet every target, because the nominal values sit right at the limit. ${d.N < 3 && d.circuit !== 'ratrace' && !d.unequal && !(NW() && d.topo === 'star') ? 'One more section gives margin. ' : ''}${d.circuit === 'wideq' && spec.rl > 15 ? 'For a band this wide, 15 dB is the realistic target: <button type="button" class="btn" id="go-rl">Use 15 dB</button>' : 'Otherwise accept a slightly lower target, or buy tighter parts (2% inductors, 1% C0G capacitors) and measure them before soldering.'}`);
    if (NW() && d.topo === 'star') add(d.lumped ? 'tip' : 'warn', d.lumped
      ? `<b>The ${d.ways} resistors meet at one point.</b> With L-C parts that is easy: give the centre point its own pad and solder one end of every resistor to it.`
      : `<b>A ${d.ways}-way star cannot be laid flat.</b> All ${d.ways} resistors must meet at one centre point that sits between the arms, so on a PCB at least one track has to cross another (a jumper, a via to the back or an air bridge). That extra length hurts isolation at high frequency. Most real boards use the tree arrangement instead.`);
    if (NW() && d.topo === 'tree' && d.delays.some(x => x > 0)) add('tip', `<b>Phase-matching lines.</b> In this tree some outputs pass through fewer stages, so they would arrive earlier (${d.delays.map((x, i) => x ? `output ${i + 1} by ${x}°` : null).filter(Boolean).join(', ')}). A Z₀ line of that length is added before those outputs so all ${d.ways} arrive in phase. Leave them out if phase does not matter to you.`);
    if (d.lumped) {
      const vals = st.use;
      if (cfg.f2 > 0.88 * d.cutoff) add(st.opt || st.checked ? 'tip' : 'warn', `<b>Why the textbook values fail here:</b> series inductors with shunt capacitors form a low-pass filter. With ${d.m} cell${d.m > 1 ? 's' : ''} per quarter-wave it cuts off at ${fmtF(d.cutoff)}, and your band reaches ${fmtF(cfg.f2)}. ${st.opt || st.checked ? 'The values here move the cutoff up with smaller capacitors, and the rest is re-tuned.' : 'Turn the optimiser on, or use 2 cells per quarter-wave.'}`);
      const tinyL = d.params.some((p, i) => p.kind === 'L' && vals[i] < 1.5e-9), tinyC = d.params.some((p, i) => p.kind === 'C' && vals[i] < 0.7e-12);
      if (tinyL || tinyC) add('crit', `<b>Some values are too small to build reliably.</b> A PCB pad and a few millimetres of track already add roughly 0.5–1 nH and 0.1–0.3 pF, which is comparable to ${tinyL ? 'your smallest inductor' : 'your smallest capacitor'}. At this frequency use microstrip instead.`);
      else if (f0 > 1.2e9) add('warn', `<b>Lumped parts are hard above about 1 GHz.</b> Pad and track parasitics shift the response, and inductor Q drops near self-resonance. Microstrip is usually the better choice here.`);
      add('tip', `<b>When you pick inductors:</b> choose parts whose self-resonant frequency is above ${fmtF(3 * cfg.f2, 2)} (three times the top of your band)${cfg.parts.lres ? '' : ` and whose Q at ${fmtF(f0, 2)} is at least the ${cfg.parts.qL} assumed here`}. Use C0G/NP0 capacitors.`);
    } else {
      const ph = st.phys, sub = cfg.sub, lam4 = Object.values(ph)[0].lamG / 4 * 1000;
      d.params.forEach((p, i) => {
        if (p.kind === 'K') {
          const q = ph[i];
          if (!q.ok) { add('crit', `<b>The coupled lines cannot be made.</b> ${num(d.proto.C)} dB in ${d.N === 1 ? 'one section' : d.N + ' sections'} needs Z0e ${num(q.Ze)} Ω and Z0o ${num(q.Zo)} Ω, which no width and gap on this board gives. ${d.N < 3 ? `Use more sections in tandem (each one is then looser)` : 'Use a looser coupling'}.`); return; }
          if (q.S < sub.wmin) add('crit', `<b>The gap between the coupled lines is ${q.S.toFixed(3)} mm</b>, below your ${sub.wmin} mm limit. ${d.N < 3 ? `Use ${d.N + 1} sections in tandem: each one then couples less, so the gap grows.` : 'Use a thinner board or a looser coupling.'}`);
          else if (q.S < 0.2) add('warn', `<b>The gap is only ${q.S.toFixed(3)} mm.</b> Small errors in the etch change the coupling a lot. Ask your board maker for their minimum gap and tolerance.`);
          if (q.W < sub.wmin) add('crit', `<b>The coupled tracks are ${q.W.toFixed(3)} mm wide</b>, below your ${sub.wmin} mm limit.`);
          return;
        }
        if (p.kind !== 'Z') return; const W = ph[i].W;
        if (W < sub.wmin) add('crit', `<b>${p.des} is too narrow to make.</b> ${num(ph[i].Z)} Ω needs a ${W.toFixed(3)} mm track, below your ${sub.wmin} mm limit. Use a ${cfg.tech === 'ms' ? 'thicker board' : 'larger ground spacing'} or a lower-εr material.`);
        else if (W > lam4 / 3) add('warn', `<b>${p.des} is very wide for its length</b> (${fmtLen(W)} wide, ${fmtLen(lam4)} long). The junctions will not behave like the ideal model. Use a thinner board.`);
      });
      if (lam4 > 150) add('crit', `<b>Each quarter-wave line is ${fmtLen(lam4)} long.</b> At ${fmtF(f0, 2)} a ${TECH[cfg.tech].toLowerCase()} version would not fit on a normal board. Switch "Built with" to L and C parts.`);
      else if (lam4 > 60) add('warn', `<b>Each quarter-wave line is ${fmtLen(lam4)} long.</b> It works, but the board is large. Meander the lines or consider L and C parts.`);
      if (cfg.tech === 'ms' && sub.h * 1e-3 * cfg.f2 / RF.C0 > 0.05) add('warn', `<b>The board is thick for this frequency.</b> The microstrip formulas lose accuracy and the line starts to radiate. Use a thinner board.`);
      if (sub.tand >= 0.015 && cfg.f2 > 3e9) add('warn', `<b>FR-4 is lossy and its εr is loosely controlled above about 3 GHz.</b> Expect extra loss and a frequency shift. A low-loss laminate such as RO4350B is the usual choice.`);
      if (d.circuit === 'coupled') {
        const q = Object.values(ph)[0];
        if (q.ok && cfg.tech === 'ms') add('warn', `<b>Microstrip couplers leak a little.</b> The even mode travels slower than the odd mode here (εeff ${q.eeE.toFixed(2)} against ${q.eeO.toFixed(2)}), so the isolation and match cannot be perfect. That is already in the board simulation. Stripline does not have this problem.`);
        add('tip', `<b>Before you order:</b> these width and gap formulas are quasi-static. On a real board the coupling often comes out 1 to 2 dB stronger than they say, so check one section in an EM simulator (openEMS, Sonnet Lite) and adjust the gap. ${d.N > 1 ? 'The crossovers between sections (0 Ω jumpers) and the bends are not modelled either.' : ''}`);
      } else add('tip', `<b>Before you order:</b> T-junctions, bends and the connector launch are not modelled. Check the layout in an EM simulator (Sonnet Lite, openEMS) or at least in Qucs-S with junction models.`);
    }
    if (d.circuit === 'wilkinson' && ratio > 1.6 && d.N === 1 && sum.use.pass) add('tip', `A single section just covers this band. Two sections would give more margin.`);
    return out;
  }

  const ratio2 = cfg => cfg.f2 / cfg.f1;
  const tag = (t, alt) => `<span class="tag${alt ? ' t2' : ''}">${t}</span>`;
  function steps() {
    const { d, cfg, sum, spec } = st, z0 = cfg.z0, f0 = d.f0, o = [], S = (h, tg, body) => o.push(`<li><div><h3>${h} ${tg}</h3>${body}</div></li>`);
    const w0 = 2 * Math.PI * f0, th = 90 / d.m;
    S('Centre frequency', tag('Formula'), `<p>${d.circuit === 'wideq' ? 'The splitter at the front' : 'Everything'} is designed at the middle of your band.</p><div class="eq">f₀ = (f₁ + f₂) / 2 = ${fmtF(f0, 4)} &nbsp;&nbsp; ω₀ = 2π·f₀ = ${sci(w0)} rad/s</div>`);
    const dSplit = d.split || 0, pr = Math.pow(10, dSplit / 10);
    if (d.unequal) S('Turn the split into a power ratio', tag('Formula'), `<p>A split of ${num(dSplit)} dB means ${theOut(0)} gets 10^(${num(dSplit)}/10) = ${num(pr, 4)} times the power of ${theOut(1)}.</p><div class="eq">${outNames()[0]}: ${num(100 * pr / (1 + pr), 3)}% of the power (${idealLoss()[0].toFixed(2)} dB) &nbsp;&nbsp; ${outNames()[1]}: ${num(100 / (1 + pr), 3)}% (${idealLoss()[1].toFixed(2)} dB)</div>`);
    if (NW() && d.topo === 'star') {
      const W = d.ways, P = d.proto;
      S('Arm impedance', tag('Formula') + ' ' + tag('Wilkinson 1960', 1), `<p>At the input the ${W} arms are in parallel, so each arm must look like ${W} × ${num(z0)} = ${num(W * z0)} Ω there. A quarter-wave line turns its ${num(z0)} Ω output load into Z² / ${num(z0)}, so Z² / Z₀ = ${W}·Z₀.</p><div class="eq">Z(arm) = √${W} · Z₀ = ${num(P.Z, 4)} Ω</div>`);
      S('Isolation resistors', tag('Formula'), `<p>Each output is tied to one shared centre point by a resistor. When every output carries the same signal, the centre point sits at that same voltage and no current flows. When a signal comes back into one output, the resistors share it out so it does not reach the others. That works when each resistor equals Z₀.</p><div class="eq">R = Z₀ = ${num(z0)} Ω, one per output (${W} in total)</div>`);
      S('Ideal loss', tag('Formula'), `<p>The power splits ${W} ways.</p><div class="eq">loss to each output = 10 · log₁₀(${W}) = ${idealDb().toFixed(2)} dB</div>`);
    } else if (NW()) {
      const W = d.ways;
      S('Split into a tree of 2-way stages', tag('Structure'), `<p>Each stage splits its outputs as evenly as it can, ${d.stages.map(x => `stage ${x.name}: ${x.n} → ${x.big} + ${x.small}`).join('; ')}. ${W & (W - 1) ? 'An uneven stage must send more power to the bigger side, in proportion to how many outputs that side feeds.' : 'Every stage is an equal 2-way split.'}</p>`);
      d.stages.forEach(x => {
        const p = x.proto;
        if (x.sdb) S(`Stage ${x.name}: unequal ${x.big} : ${x.small} split`, tag('Formula') + ' ' + tag('Pozar', 1), `<p>The bigger side must get ${x.big}/${x.small} of the power of the smaller side, which is 10·log₁₀(${x.big}/${x.small}) = ${num(x.sdb, 4)} dB. This uses the unequal-split design: K² = ${num(p.K * p.K, 4)}.</p><div class="eq">Z(arm, bigger side) = ${num(p.Z02, 4)} Ω &nbsp;&nbsp; Z(arm, smaller side) = ${num(p.Z03, 4)} Ω &nbsp;&nbsp; R = ${num(p.R, 4)} Ω</div><div class="eq">output transformers: ${num(p.Zt2, 4)} Ω and ${num(p.Zt3, 4)} Ω</div>`);
        else S(`Stage ${x.name}: equal split`, tag(x.N > 1 ? 'Band search' : 'Formula'), `<p>An ordinary ${x.N > 1 ? x.N + '-section ' : ''}2-way Wilkinson.</p><div class="eq">${p.Z.map((z, k) => `Z${x.N > 1 ? k + 1 : ''} = ${num(z, 4)} Ω`).join(' &nbsp;&nbsp; ')} &nbsp;&nbsp; ${p.R.map((r, k) => `R${x.N > 1 ? k + 1 : ''} = ${num(r, 4)} Ω`).join(' &nbsp;&nbsp; ')}</div>`);
      });
      if (d.delays.some(v => v > 0)) S('Phase-matching lines', tag('Formula'), `<p>Each quarter-wave adds 90° of delay at f₀. Count the quarter-waves from the input to each output, then add a Z₀ line to the shorter paths so every output is delayed by the same amount.</p><div class="eq">${d.delays.map((x, i) => `output ${i + 1}: +${x}°`).join(' &nbsp;&nbsp; ')}</div>`);
      S('Ideal loss', tag('Formula'), `<div class="eq">loss to each output = 10 · log₁₀(${W}) = ${idealDb().toFixed(2)} dB</div>`);
    } else if (d.circuit === 'wilkinson' && d.unequal) {
      const P = d.proto;
      S('Arm impedances and resistor', tag('Formula') + ' ' + tag('Pozar', 1), `<p>With K² = P(output 2) / P(output 1) = ${num(P.K * P.K, 4)}, the arm to the stronger output gets the lower impedance, so more current flows that way. The resistor is chosen so the outputs stay isolated.</p><div class="eq">Z(arm to output 2) = Z₀·√((1+K²)/K³) = ${num(P.Z03, 4)} Ω &nbsp;&nbsp; Z(arm to output 1) = K²·Z(arm 2) = ${num(P.Z02, 4)} Ω</div><div class="eq">R = Z₀·(K + 1/K) = ${num(P.R, 4)} Ω</div>`);
      S('Output transformers', tag('Formula'), `<p>The arms leave output 1 at Z₀·K = ${num(z0 * P.K, 4)} Ω and output 2 at Z₀/K = ${num(z0 / P.K, 4)} Ω. A quarter-wave transformer on each brings them back to Z₀, using the geometric mean.</p><div class="eq">Z(transformer 1) = √(Z₀·K·Z₀) = ${num(P.Zt2, 4)} Ω &nbsp;&nbsp; Z(transformer 2) = √(Z₀/K·Z₀) = ${num(P.Zt3, 4)} Ω</div>`);
    } else if (d.circuit === 'wilkinson') {
      const P = d.proto, N = d.N;
      if (N === 1) {
        S('Line impedance and resistor', tag('Formula'), `<p>Each branch must turn the ${num(2 * z0)} Ω it sees at the input (two branches in parallel make ${num(z0)} Ω) into ${num(z0)} Ω at its output. One quarter-wave line does that when its impedance is the geometric mean. In odd mode each output sees half the resistor, so R/2 = Z₀.</p><div class="eq">Z = √2 · Z₀ = ${num(P.Z[0], 4)} Ω &nbsp;&nbsp; R = 2 · Z₀ = ${num(P.R[0])} Ω</div>`);
      } else {
        S('Line impedances', tag('Band search'), `<p>Each branch steps ${num(2 * z0)} Ω down to ${num(z0)} Ω in ${N} quarter-wave stages. The stage impedances are chosen so the input reflection has equal ripple across ${band(cfg)} (a Chebyshev transformer). ${Math.abs(cfg.f2 / cfg.f1 - 2) < 0.02 && N === 2 ? 'For a 2:1 band this reproduces Cohn’s table: 1.6398 and 1.2197 × Z₀.' : ''}</p><div class="eq">${P.Z.map((z, k) => `Z${k + 1} = ${num(z, 4)} Ω`).join(' &nbsp;&nbsp; ')} &nbsp;&nbsp; (section 1 is at the input)</div><p>Check: Z₁ × Z${N} = ${num(P.Z[0] * P.Z[N - 1], 4)} = 2 · Z₀².${N === 3 ? ' The middle section is √2 · Z₀.' : ''}</p>`);
        if (N === 2) S('Isolation resistors', tag('Formula') + ' ' + tag('Cohn 1968', 1), `<p>Two resistors share the job, so neither is simply 2·Z₀. Cohn’s closed-form design gives both from the line impedances and the bandwidth (z₁ = Z₂/Z₀ is the output-side line, z₂ = Z₁/Z₀ the input-side line):</p><div class="eq">φ = 90° · [1 − (1/√2)·(f₂/f₁ − 1)/(f₂/f₁ + 1)] = ${num(P.info.phi, 4)}°</div><div class="eq">r = 2·z₁·z₂ / √[(z₁+z₂)·(z₂ − z₁·cot²φ)] = ${num(P.R[0] / z0, 4)} &nbsp;→&nbsp; R1 = r·Z₀ = ${num(P.R[0], 4)} Ω &nbsp;(between the sections)</div><div class="eq">R2 = Z₀ · 2·r·(z₁+z₂) / [r·(z₁+z₂) − 2·z₂] = ${num(P.R[1], 4)} Ω &nbsp;(across the outputs)</div>`);
        else S('Isolation resistors', tag('Band search'), `<p>There is no closed formula for three resistors. Cohn himself had none. They were found by search: the three values that give the best worst-case output match and isolation across your band, with ideal lines.</p><div class="eq">${P.R.map((r, k) => `R${k + 1} = ${num(r, 4)} Ω`).join(' &nbsp;&nbsp; ')} &nbsp;&nbsp; (R${N} is across the outputs)</div>`);
      }
    } else if (d.circuit === 'wideq') {
      const P = d.proto, wg = 2 * Math.PI * d.fg;
      S('Why not a branch-line', tag('Idea'), `<p>A branch-line gets its 90° from lines that are a quarter-wave long at one frequency, so the phase falls apart away from it. Here the signal is first split equally with a Wilkinson. Then one half is <b>delayed</b> by a low-pass filter and the other half is <b>advanced</b> by a high-pass filter. When the frequency goes up, the delay grows and the advance shrinks by almost the same amount, so the gap between them stays near 90°.</p>`);
      S('The Wilkinson splitter', tag('Band search'), `<p>An ordinary ${d.N > 1 ? d.N + '-section ' : ''}Wilkinson for ${band(cfg)}, designed at f₀.</p><div class="eq">${P.Z.map((z, k) => `Z${k + 1} = ${num(z, 4)} Ω`).join(' &nbsp;&nbsp; ')} &nbsp;&nbsp; ${P.R.map((r, k) => `R${k + 1} = ${num(r, 4)} Ω`).join(' &nbsp;&nbsp; ')}</div>`);
      S('The two phase arms', tag('Formula'), `<p>The delay of the low-pass arm is proportional to f and the advance of the high-pass arm to 1/f, so they balance at the geometric centre of the band, not the middle. Each arm gives 45° there and is matched to Z₀.</p><div class="eq">f(arms) = √(f₁·f₂) = ${fmtF(d.fg, 4)}</div>
        <div class="eq">low-pass π: &nbsp; L = Z₀·sin 45° / ω = ${fmtL(P.Llp)} &nbsp;&nbsp; C = tan 22.5° / (ω·Z₀) = ${fmtC(P.Clp)} at each end</div>
        <div class="eq">high-pass T: &nbsp; C = 1 / (ω·Z₀·tan 22.5°) = ${fmtC(P.Chp)} each &nbsp;&nbsp; L = Z₀ / (ω·sin 45°) = ${fmtL(P.Lhp)}</div>
        <p>Phase between the outputs at the band edges, if both arms were perfect: about 45° × (r + 1/r) with r = √(f₂/f₁) = ${num(Math.sqrt(ratio2(cfg)), 3)}, so ${num(45 * (Math.sqrt(ratio2(cfg)) + 1 / Math.sqrt(ratio2(cfg))), 3)}°. This is why a wide band always leaves a few degrees of error, and why you set how much you allow.</p>`);
    } else if (d.circuit === 'branchline' && d.unequal) {
      const c = d.proto.c;
      S('Line impedances', tag('Formula'), `<p>The coupled port gets a voltage fraction c = 1/√(1 + 10^(${num(dSplit)}/10)) = ${num(c, 4)}. The through arms carry the rest, and the branch arms set how much couples across.</p><div class="eq">Z(through) = Z₀·√(1 − c²) = ${num(d.proto.Za, 4)} Ω &nbsp;&nbsp; Z(branch) = Z(through) / c = ${num(d.proto.Zb, 4)} Ω</div><p>Check: 1/Z(through)² − 1/Z(branch)² = 1/Z₀², the condition for a matched input.</p>`);
    } else if (d.circuit === 'branchline' && d.N === 1) {
      S('Line impedances', tag('Formula'), `<p>A square of four quarter-wave lines. The two through arms are lower impedance than the system, the two branch arms equal it. That combination cancels the reflection at the input and at the isolated port.</p><div class="eq">Z(through) = Z₀ / √2 = ${num(d.proto.Za, 4)} Ω &nbsp;&nbsp; Z(branch) = Z₀ = ${num(d.proto.Zb, 4)} Ω</div>`);
    } else if (d.circuit === 'branchline') {
      const P = d.proto, N = d.N;
      S('Ladder layout', tag('Structure'), `<p>Two through lines, each made of ${N} quarter-wave sections, joined by ${N + 1} quarter-wave branches. Each extra branch adds another path whose reflections cancel at a slightly different frequency, which is what widens the band.</p>`);
      if (N === 2) S('Where the search starts', tag('Formula'), `<p>The three-branch coupler has an exact solution at f₀: through sections of Z₀, outer branches of Z₀·(1+√2) and a middle branch of Z₀·√2. It gives a perfect 3 dB, 90° split at the centre frequency.</p><div class="eq">Z(through) = ${num(z0)} Ω &nbsp;&nbsp; Z(outer branches) = ${num(z0 * (1 + Math.SQRT2), 4)} Ω &nbsp;&nbsp; Z(middle branch) = ${num(z0 * Math.SQRT2, 4)} Ω</div>`);
      S('Line impedances for your band', tag('Band search'), `<p>There is no simple formula for ${N === 2 ? 'the widest-band' : 'a four-branch'} design, so the impedances were found by search with ideal lines: the set that gives the best worst-case input match, isolation, amplitude balance and 90° phase across ${band(cfg)}. Branches were capped at 3·Z₀ (${num(3 * z0)} Ω), because thinner tracks cannot be made reliably. Top and bottom, and left and right, stay symmetric.</p><div class="eq">${P.Zs.map((z, k) => `${'TL' + (k + 1)} (through) = ${num(z, 4)} Ω`).join(' &nbsp;&nbsp; ')}</div><div class="eq">${P.Zb.map((z, j) => `${'TL' + (P.Zs.length + j + 1)} (${j === 0 ? 'outer branches' : 2 * j === N ? 'middle branch' : 'inner branches'}) = ${num(z, 4)} Ω`).join(' &nbsp;&nbsp; ')}</div>${P.Zb.some(z => z >= 2.99 * z0) ? `<p>The branches hit the ${num(3 * z0)} Ω cap. With equal 3 dB coupling, a ${N}-section design wants even higher branch impedances, which is why designs with this many branches are rare.</p>` : ''}`);
    } else if (d.circuit === 'coupled') {
      const P = d.proto, N = d.N, kdb = k => (-20 * Math.log10(k)).toFixed(2);
      S('Coupling factor', tag('Formula'), `<p>${num(P.C)} dB of coupling means the coupled port gets a voltage fraction K of the input; the through port gets the rest of the power.</p><div class="eq">K = 10^(−${num(P.C)}/20) = ${num(P.K, 4)} &nbsp;&nbsp; through = √(1 − K²) = ${num(Math.sqrt(1 - P.K * P.K), 4)} (${(20 * Math.log10(Math.sqrt(1 - P.K * P.K))).toFixed(2).replace('-', '−')} dB)</div>`);
      if (N > 1) S(`Share it over ${N} sections in tandem`, tag('Formula') + ' ' + tag('Shelton, Wolfe & Van Wagoner 1965', 1), `<p>Each section's through output feeds the next section's input, and its coupled output feeds the next section's isolated port. The two paths add, so ${N} sections of k = sin φ couple like one section of sin(${N}·φ). That lets each section be much looser, so the gap between the lines is wide enough to etch.</p><div class="eq">φ = asin(K) / ${N} = ${num(Math.asin(P.K) * 180 / Math.PI / N, 4)}° &nbsp;&nbsp; k = sin φ = ${num(P.kExact, 4)} (${kdb(P.kExact)} dB per section)</div>`);
      if (Math.abs(P.k - P.kExact) > 1e-4) S('Best balance across your band', tag('Band search'), `<p>With exactly ${kdb(P.kExact)} dB per section the split is perfect at f₀ but drifts towards the band edges (worst error ${P.errExact.toFixed(2)} dB, ideal lines). A slightly stronger section over-couples the middle and under-couples the edges, so the error is spread evenly (equal ripple):</p><div class="eq">k = ${num(P.k, 4)} (${kdb(P.k)} dB per section) &nbsp;&nbsp; worst split error ${P.errExact.toFixed(2)} → ${P.errBest.toFixed(2)} dB</div>`);
      S('Even- and odd-mode impedances', tag('Formula') + ' ' + tag('Pozar', 1), `<p>Two lines side by side carry two waves: the even mode (both lines at the same voltage) and the odd mode (opposite voltages). Their impedances set the coupling, and their geometric mean must be Z₀ so every port is matched.</p><div class="eq">Z0e = Z₀·√((1+k)/(1−k)) = ${num(P.Ze, 4)} Ω &nbsp;&nbsp; Z0o = Z₀·√((1−k)/(1+k)) = ${num(P.Zo, 4)} Ω &nbsp;&nbsp; √(Z0e·Z0o) = ${num(Math.sqrt(P.Ze * P.Zo), 4)} Ω</div>`);
    } else {
      if (d.unequal) S('Ring impedances', tag('Formula'), `<p>With a voltage ratio k = 10^(−${num(dSplit)}/20) = ${num(Math.pow(10, -dSplit / 20), 4)}, the arms next to the stronger output get the lower impedance. The two values alternate round the ring.</p><div class="eq">Z(arms 2-1 and 3-4) = Z₀·√(1+k²) = ${num(d.proto.Zx, 4)} Ω &nbsp;&nbsp; Z(arm 1-3 and the 3λ/4 arm) = Z₀·√(1+k²)/k = ${num(d.proto.Zy, 4)} Ω</div>`); else
      S('Ring impedance', tag('Formula'), `<p>A ring one and a half wavelengths around. Three arms are a quarter-wave long and one is three quarter-waves. From the sum port the two paths to each output differ by nothing, and the two paths to the difference port differ by half a wavelength, so they cancel there.</p><div class="eq">Z(ring) = √2 · Z₀ = ${num(d.proto.Zr, 4)} Ω</div>`);
    }
    if (d.lumped) {
      const zs = NW() ? d.zlist : d.circuit === 'wilkinson' && d.unequal ? [[d.proto.Z02, 'arm to output 1'], [d.proto.Zt2, 'transformer 1'], [d.proto.Z03, 'arm to output 2'], [d.proto.Zt3, 'transformer 2']] : d.circuit === 'ratrace' && d.unequal ? [[d.proto.Zx, 'arms 2-1, 3-4'], [d.proto.Zy, 'arm 1-3']] : isTri(d.circuit) ? d.proto.Z.map((z, k) => [z, 'section ' + (k + 1)]) : d.circuit === 'branchline' ? (d.N === 1 ? [[d.proto.Za, 'through arm'], [d.proto.Zb, 'branch arm']] : d.proto.Zs.map((z, k) => [z, 'through section ' + (k + 1)]).concat(d.proto.Zb.map((z, j) => [z, 'branch ' + (j + 1)]))) : [[d.proto.Zr, 'each arm']];
      S('Swap each line for inductors and capacitors', tag('Formula'), `<p>A line of impedance Z and electrical length θ behaves, at f₀, exactly like one series inductor with a shunt capacitor at each end (a π-cell). Here θ = 90° / ${d.m} = ${num(th)}° per cell.</p><div class="eq">L = Z · sin θ / ω₀ &nbsp;&nbsp;&nbsp; C(each end) = tan(θ/2) / (ω₀ · Z)</div>${zs.map(([z, nm]) => `<div class="eq">${nm}: L = ${num(z, 4)} × ${num(Math.sin(th * Math.PI / 180), 4)} / ${sci(w0)} = ${fmtL(z * Math.sin(th * Math.PI / 180) / w0)} &nbsp;&nbsp; C = ${fmtC(Math.tan(th * Math.PI / 360) / (w0 * z))}</div>`).join('')}${d.circuit === 'ratrace' ? `<p>The 3λ/4 arm is replaced by a high-pass cell (a series capacitor of 1/(ω₀·Z) with shunt inductors), which gives the same phase with one part. ${d.m === 1 ? 'Its shunt inductors resonate with the shunt capacitors at ports 2 and 4, so both are left out.' : 'Its shunt inductors combine with the shunt capacitors at ports 2 and 4 into one inductor each (L3).'}</p>` : ''}`);
      S('Add up capacitors that share a node', tag('Formula'), `<p>Capacitors to ground at the same point are in parallel, so their values add. That is why the parts list has fewer capacitors than the cell count suggests.</p><div class="eq">${d.params.map((p, i) => p.kind === 'C' ? `${p.des} = ${fmtC(st.formula[i])}` : null).filter(Boolean).join(' &nbsp;&nbsp; ')}</div>`);
      S('Test the formula values across your band', tag('Simulation'), `<p>The circuit was simulated at 41 frequencies from ${band(cfg)} with ideal parts. Worst input match ${dBs(sum.formula.s11)} dB, worst isolation ${dBs(sum.formula.iso)} dB. ${sum.formula.pass ? 'That meets your targets, so the formula values are kept.' : `That misses your target${d.circuit === 'wideq' ? ` (phase error up to ${sum.formula.phErr.toFixed(1)}°)` : ''}.`} The formulas are exact only at f₀: the π-cells are a low-pass filter with cutoff at ${fmtF(d.cutoff)}.</p>`);
      if (st.checked) {
        const k = st.checked, u = sum.use, row = (n, a, b) => `<tr><td>${n}</td><td class="n">${a}</td><td class="n use">${b}</td></tr>`;
        S('How these values were picked', tag('Checked design'), `<p>For this band and these inductors the page does not search again. It uses values found once by a longer search:</p><p><b>1.</b> 2560 ways to fill L1 to L5 from 470 nH, 680 nH and a kit up to 270 nH were tried. 470 nH for L1, L2 and L3 came out best.<br><b>2.</b> For the best sets, the capacitors and resistors were moved from one standard value to the next on hundreds of random builds (parts off by up to ±5%). The set that passed most often won, not the one that looks best on paper.<br><b>3.</b> The winner was simulated in Qucs-S and on an EM model of a real board.</p>`);
        S('EM check on a real-size board', tag('openEMS'), `<p>The copper of a test board (${k.board}) was simulated with openEMS, a 3-D field solver, with a gap wherever a part goes. The real part values were then put into those gaps, with a Q of 25 for the big inductors and 4.94 Ω for the 270 nH one. This includes the pads, tracks and vias that the circuit simulation leaves out.</p>
          <div class="scroll fit"><table><thead><tr><th>Worst from ${band(cfg)}</th><th class="n">This page (circuit)</th><th class="n use">EM board</th></tr></thead><tbody>${row('Input match', dBs(u.s11) + ' dB', dBs(k.em.s11) + ' dB')}${row('Output match', dBs(u.s22) + ' dB', dBs(k.em.s22) + ' dB')}${row('Isolation', dBs(u.iso) + ' dB', dBs(k.em.iso) + ' dB')}${row('Imbalance', u.imb.toFixed(2) + ' dB', k.em.imb.toFixed(2) + ' dB')}${row('Phase error', u.phErr.toFixed(1) + '°', Math.max(90 - k.em.ph[0], k.em.ph[1] - 90).toFixed(1) + '°')}</tbody></table></div>
          <p>They agree, because the board is tiny next to the wavelength (10 m at 30 MHz). The copper only adds about 1 pF at each joint. On the EM board ${Math.round(100 * k.builds)} of 100 random builds passed. The inductors are the real risk, not the tracks.</p>`);
      }
      if (st.opt) S('Optimise all values together', tag('Optimiser'), `<p>${st.optInfo.dims} values were allowed to change at once. The optimiser (differential evolution) bred a population of candidate designs for ${st.optInfo.gens} generations, simulating each across the band and keeping whichever had the best worst-case figure. Result ${d.optReal ? 'with your inductors and their losses' : 'with ideal parts'}: input match ${dBs(sum.opt.s11)} dB, output match ${dBs(sum.opt.s22)} dB, isolation ${dBs(sum.opt.iso)} dB${d.circuit === 'wilkinson' ? '' : `, imbalance ${sum.opt.imb.toFixed(2)} dB, phase error ${sum.opt.phErr.toFixed(1)}°`}.</p><p>The values no longer follow the formulas. Typically the capacitors shrink (raising the cutoff) and the resistors trade places to keep the match.</p>`);
      if (!st.checked) S('Round to values you can buy', tag('Standard values'), `<p>Each value was rounded to the nearest ${cfg.parts.lcSeries} (L, C) or ${cfg.parts.rSeries} (R) value. Then neighbouring standard values were tried one part at a time and kept when they improved the worst in-band figure${st.refChanged ? ` (${st.refChanged} swap${st.refChanged > 1 ? 's' : ''} helped)` : ' (none helped)'}.</p>${RF.limited(cfg.parts) ? `<p>The inductors are limited to the ones you have. Other values are made from several in series, and an extra part is only used when it clearly improves the result.</p>` : ''}`);
      if (st.centred) S('Make real builds pass', tag('Tolerance search'), `<p>The best values on paper often sit right at the edge of a limit, so a few percent of part tolerance breaks them. So the standard values were moved again, one and two at a time (${st.centred.tried} tries), on the same set of random builds, keeping whatever made more of them pass.</p><div class="eq">builds that pass: ${Math.round(100 * st.centred.before)}% → ${Math.round(100 * st.mc.yield)}%</div>`);
      S('Add real part losses', tag('Simulation'), `<p>The final column is simulated with ${cfg.parts.lres ? `${num(cfg.parts.lres)} Ω of wire resistance for every ${fmtL(cfg.parts.lmax)} of kit inductor${cfg.parts.stock.length ? `, Q = ${cfg.parts.qL} for the others,` : ''}` : `inductor Q = ${cfg.parts.qL}`} and capacitor Q = ${cfg.parts.qC}. Each inductor gets a series resistance and each capacitor a parallel conductance:</p><div class="eq">${[cfg.parts.lres ? `${cfg.parts.stock.length ? 'kit inductors: ' : ''}R = ${num(cfg.parts.lres)} Ω × L / ${fmtL(cfg.parts.lmax)}` : '', !cfg.parts.lres || cfg.parts.stock.length ? `${cfg.parts.lres ? 'others: ' : ''}R(series) = ω·L / Q` : '', 'G(parallel) = ω·C / Q'].filter(Boolean).join(' &nbsp;&nbsp;&nbsp; ')}</div><p>${d.unequal ? `Loss to ${theOut(0)}: ${sum.use.l1[0].toFixed(2)}–${sum.use.l1[1].toFixed(2)} dB (ideal ${idealLoss()[0].toFixed(2)}); to ${theOut(1)}: ${sum.use.l2[0].toFixed(2)}–${sum.use.l2[1].toFixed(2)} dB (ideal ${idealLoss()[1].toFixed(2)}).` : `Loss to each output rises from the ideal ${idealDb().toFixed(2)} dB to ${sum.use.ilMin.toFixed(2)}–${sum.use.ilMax.toFixed(2)} dB across the band.`}</p>`);
    } else {
      const ph = st.phys, sub = cfg.sub, ms = cfg.tech === 'ms';
      if (d.circuit === 'coupled') {
        const q = Object.values(ph)[0];
        if (q.ok) {
          S('Width and gap', tag(ms ? 'Kirschning–Jansen model' : 'Cohn model') + ' ' + tag('same as KiCad', 1), `<p>The coupled-line equations give Z0e and Z0o from the width W and gap S, not the other way round. So both are found together by Newton's method until the model returns the impedances you need (εr = ${sub.er}, ${ms ? 'h = ' + sub.h : 'b = ' + sub.b} mm, copper ${sub.t * 1000} µm, at f₀).</p><div class="eq">W = ${q.W.toFixed(3)} mm &nbsp;&nbsp; S = ${q.S.toFixed(3)} mm &nbsp;&nbsp; → Z0e ${num(q.Zeb, 4)} Ω, Z0o ${num(q.Zob, 4)} Ω</div>`);
          S('Section length', tag('Formula'), `<p>${ms ? `In microstrip the two modes travel at different speeds: the even mode has more of its field in the board (εeff ${q.eeE.toFixed(3)}), the odd mode more in the air (εeff ${q.eeO.toFixed(3)}). Each section is made a quarter-wave long for the average of the two.` : 'In stripline both modes travel at the same speed, so this is an ordinary quarter-wave.'}</p><div class="eq">L = c / (4 · f₀ · ${ms ? '(εe·εo)^¼' : '√εr'}) = ${fmtLen(q.len * 1000)}${d.N > 1 ? ` &nbsp;&nbsp; × ${d.N} sections` : ''}</div>`);
        }
      } else {
        S('Track width for each impedance', tag(ms ? 'Hammerstad–Jensen model' : 'Cohn / Wheeler model'), `<p>${ms ? `The microstrip equations give impedance from width, not the other way round. So the width is found by trying values until the model returns the impedance you need (εr = ${sub.er}, h = ${sub.h} mm, copper ${sub.t} mm).` : `Stripline impedance depends on the track width and the ground-to-ground spacing (εr = ${sub.er}, b = ${sub.b} mm, copper ${sub.t} mm). The width is found by trying values until the model returns the impedance you need.`}</p>${d.params.map((p, i) => p.kind === 'Z' ? `<div class="eq">${p.des}: ${num(ph[i].Z, 4)} Ω → W = ${ph[i].W.toFixed(3)} mm${ms ? ` &nbsp;&nbsp; W/h = ${num(ph[i].W / sub.h)} &nbsp;&nbsp; ε(eff) = ${num(ph[i].eeffF, 4)}` : ''}</div>` : '').join('')}`);
        S('Line length', tag('Formula'), `<p>The wave travels slower on the board than in air by √ε(eff)${ms ? ', which depends on the width, so each line has its own wavelength' : ' = √εr, because stripline is fully inside the dielectric'}.</p><div class="eq">λ/4 = c / (4 · f₀ · √ε(eff))</div>${d.params.map((p, i) => p.kind === 'Z' ? `<div class="eq">${p.des}: λ/4 = ${fmtLen(ph[i].lamG / 4 * 1000)}</div>` : '').join('')}`);
      }
      if (d.circuit === 'wilkinson') S('Round the resistors', tag('Standard values'), `<p>Resistors are rounded to ${cfg.parts.rSeries}, then neighbouring values are tried and kept if they improve the worst in-band figure. Use small thin-film chip resistors (0402 or 0603) so their own inductance stays low.</p>`);
      if (ms && d.jspec && cfg.jx !== 'o') {
        const lns = d.params.map((p, i) => [p, i]).filter(([p, i]) => p.kind === 'Z' && st.jcorr && Math.abs(st.jcorr[i]) > 1e-7);
        S('T-junctions', tag('Qucs MTEE model') + ' ' + tag('Hammerstad 1981', 1), `<p>Where lines meet in a T (${d.circuit === 'wilkinson' ? 'the input split of each 2-way stage' : d.circuit === 'branchline' ? 'every corner and joint' : 'where each port joins the ring'}), the wave does not turn exactly at the centre of the junction. The junction acts like a slightly shorter or longer piece of line, plus a tiny capacitor, so a line drawn to the textbook length works at a slightly different frequency. The board simulation includes every T-junction with the same model Qucs-S uses (MTEE).</p>${cfg.jx === 'c' && lns.length ? `<p>To cancel this, each line is lengthened or shortened by the shift at its ends:</p><div class="eq">${lns.map(([p, i]) => `${p.des}: ${st.jcorr[i] > 0 ? '+' : '−'}${Math.abs(st.jcorr[i] * 1000).toFixed(2)} mm`).join(' &nbsp;&nbsp; ')}</div>${st.jscale && Math.abs(st.jscale - 1) > 1e-4 ? `<p>Then every line was scaled together by ${st.jscale > 1 ? '+' : '−'}${Math.abs((st.jscale - 1) * 100).toFixed(2)} % so the response sits best in your band. This takes up what the length shift alone leaves, mostly the junctions' small shunt capacitance.</p>` : ''}<p>The track sizes, the board drawing and the exported files already include these changes.</p>` : cfg.jx === 'm' ? '<p>The lengths are kept at the textbook values, so you can see how far the junctions move the response. Choose “correct the lengths” under Board settings to fix it.</p>' : ''}`);
      }
      S('Add board losses and dispersion', tag('Simulation'), `<p>The final column includes copper loss, dielectric loss (loss tangent ${sub.tand})${ms ? ' and the small rise of ε(eff) with frequency (Kirschning–Jansen)' : ''}. Line loss here is about ${num(Object.values(ph)[0].lossDbPerM * Object.values(ph)[0].lamG / 4, 2)} dB per quarter-wave. ${d.unequal ? `Loss to ${theOut(0)}: ${sum.use.l1[0].toFixed(2)}–${sum.use.l1[1].toFixed(2)} dB (ideal ${idealLoss()[0].toFixed(2)}); to ${theOut(1)}: ${sum.use.l2[0].toFixed(2)}–${sum.use.l2[1].toFixed(2)} dB (ideal ${idealLoss()[1].toFixed(2)}).` : `Loss to each output across the band: ${sum.use.ilMin.toFixed(2)}–${sum.use.ilMax.toFixed(2)} dB (${idealDb().toFixed(2)} dB is a perfect split).`}</p>`);
    }
    return o.join('');
  }

  /* ---------- the resistor question ---------- */
  // A four-port coupler needs a load on its fourth port. It is easy to miss, because it is not part of the pattern.
  function loadRow() {
    const c = st.d.circuit;
    return c === 'branchline' || c === 'coupled' ? `Load on port 4 (isolated), to ground. Needed unless port 4 goes to a connector with its own ${num(st.cfg.z0)} Ω load` : '';
  }
  function whyResistors() {
    const { d, cfg } = st, z = num(cfg.z0), k = st.checked;
    const idea = 'Both outputs feed something: an antenna, an amplifier, a cable. If one of them sends a little power back, that power has to go somewhere. Without a place to end, it comes out of the other output.';
    if (d.circuit === 'wideq') return `<div class="blk"><h3>Why are there resistors?</h3><p class="sub">${idea} ${d.N > 1 ? `R1 to R${d.N} are` : 'R1 is'} that place, like a drain. A normal quad coupler needs the same thing: there it is the ${z} Ω load on port 4, the isolated port. This circuit has no port 4, so the drain is inside.</p>
      <p class="sub">When both outputs are well matched, the two arms carry almost the same voltage, so almost no current flows in the resistors and they cost next to nothing.${k ? ` In the EM simulation, taking them out makes the SWR at the outputs ${k.noR.swr} instead of ${k.em.swr}, and the isolation ${dBs(k.noR.iso)} dB instead of ${dBs(k.em.iso)} dB.` : ''}</p></div>`;
    // with port 4 open, power entering output 2 goes to port 4, bounces, and leaves by output 3: through × coupled
    const r = 10 ** ((d.split || 0) / 10), open = -20 * Math.log10(Math.sqrt(r) / (1 + r));
    if (d.circuit === 'branchline' || d.circuit === 'coupled') return `<div class="blk"><h3>Where is the resistor?</h3><p class="sub">There is none inside, but this coupler does need one: a <b>${z} Ω load on port 4</b>, the isolated port. ${idea} Here it ends in the load on port 4. Leave port 4 open and the isolation between the outputs drops to about ${open.toFixed(0)} dB, even at the centre frequency. Every result on this page assumes the load is there.</p></div>`;
    if (d.circuit === 'ratrace') return `<div class="blk"><h3>Where is the resistor?</h3><p class="sub">There is none inside, but the port you do not use (normally Δ) needs a <b>${z} Ω load</b>. ${idea} Every result on this page assumes it is there.</p></div>`;
    return '';
  }

  /* ---------- render ---------- */
  function partsTable() {
    const { d, cfg } = st, hasOpt = !!st.opt;
    if (d.lumped) {
      const extra = showAll ? `<th class="n">Formula</th>${hasOpt ? '<th class="n">Optimised</th>' : ''}` : '';
      const note = showAll
        ? `<p class="note">The formula values are exact only at the centre frequency. ${st.opt ? 'The optimiser re-tuned every value together for your whole band. ' : ''}Each value was then rounded to a standard ${cfg.parts.lcSeries} or ${cfg.parts.rSeries} value, and neighbouring standard values were tried one part at a time and kept when they improved the worst point in your band${st.refChanged ? ` (${st.refChanged} swap${st.refChanged > 1 ? 's' : ''} helped)` : ''}. Build with the Value column.</p>`
        : st.checked ? `<p class="note">Standard E12 values, the ones in every basic kit.</p>` : `<p class="note">Standard ${cfg.parts.lcSeries} / ${cfg.parts.rSeries} values, checked across your whole band. They can differ from the textbook formula values; tick “Compare with formula values” to see both.</p>`;
      const cn = (p, i) => p.kind === 'L' ? RF.chainN(st.use[i], cfg.parts) : 1, ld = loadRow();
      return `<div class="scroll${showAll ? '' : ' fit'}"><table><thead><tr><th>Ref</th><th>Part</th><th class="n">Qty</th>${extra}<th class="n use">Value</th></tr></thead><tbody>${d.params.map((p, i) =>
        `<tr><td class="ref">${p.des}</td><td>${p.role}</td><td class="n">${p.count}${cn(p, i) > 1 ? `<small class="dim" style="display:block">${p.count * cn(p, i)} parts</small>` : ''}</td>${showAll ? `<td class="n dim">${fmtV(p.kind, st.formula[i])}</td>${hasOpt ? `<td class="n dim">${fmtV(p.kind, st.opt[i])}</td>` : ''}` : ''}<td class="n use">${fmtV(p.kind, st.use[i])}${cn(p, i) > 1 ? `<small class="dim" style="display:block">${p.count > 1 ? 'each ' : ''}${chainTxt(st.use[i], cfg.parts)} in series</small>` : ''}</td></tr>`).join('')}${ld ? `<tr><td class="ref">RT</td><td>${ld}</td><td class="n">1</td>${showAll ? `<td class="n dim">${num(cfg.z0)} Ω</td>${hasOpt ? '<td></td>' : ''}` : ''}<td class="n use">${num(cfg.z0)} Ω${cfg.z0 === 50 ? '<small class="dim" style="display:block">49.9 or 51 Ω</small>' : ''}</td></tr>` : ''}</tbody></table></div>${note}`;
    }
    if (d.circuit === 'coupled') {
      const ph = st.phys, i = d.params.findIndex(p => p.kind === 'K'), p = d.params[i], q = ph[i];
      if (!q.ok) return `<p class="note">No width and gap on this board gives Z0e ${num(q.Ze, 4)} Ω and Z0o ${num(q.Zo, 4)} Ω. See the notes above.</p>`;
      const air = RF.C0 / d.f0 / 4 * 1000;
      return `<div class="scroll"><table><thead><tr><th>Ref</th><th>Line</th><th class="n">Qty</th><th class="n">Z0e / Z0o</th><th class="n use">Width</th><th class="n use">Gap</th><th class="n use">Length</th><th class="n">Loss</th></tr></thead><tbody>`
        + `<tr><td class="ref">${p.des}</td><td>${p.role}</td><td class="n">${p.count}</td><td class="n">${num(q.Ze, 4)} / ${num(q.Zo, 4)} Ω<small class="dim" style="display:block">k = ${num(q.k, 4)} (${(-20 * Math.log10(q.k)).toFixed(2)} dB)</small></td><td class="n use">${q.W.toFixed(3)} mm</td><td class="n use">${q.S.toFixed(3)} mm</td><td class="n use">${fmtLen(q.len * 1000)}</td><td class="n dim">${num(q.lossDbPerM * q.len, 2)} dB per section</td></tr>`
        + `</tbody></table></div><p class="note"><b>Width, gap and length are on your board.</b> Width is each of the two tracks; gap is the copper-free space between them. For an ideal check in Qucs-S use the coupled-line part CTLIN with Ze = ${num(q.Ze, 4)} Ω, Zo = ${num(q.Zo, 4)} Ω and a length of ${fmtLen(air)} (90° in air); on your board use MCOUPLED with the width, gap and length above.${d.N > 1 ? ` Join the ${d.N} sections as in the schematic: through to the next input, coupled to the next isolated port.` : ''}</p>`;
    }
    const ph = st.phys, lines = d.params.map((p, i) => [p, i]).filter(([p]) => p.kind === 'Z'), res = d.params.map((p, i) => [p, i]).filter(([p]) => p.kind === 'R');
    let h = `<div class="scroll"><table><thead><tr><th>Ref</th><th>Line</th><th class="n">Qty</th><th class="n">Impedance</th><th class="n use">Width</th><th class="n use">Length</th><th class="n">Loss</th></tr></thead><tbody>${lines.map(([p, i]) => {
      const q = ph[i].lamG / 4 * 1000, dl = (ph[i].dL || 0) * 1000;
      return `<tr><td class="ref">${p.des}</td><td>${p.role}</td><td class="n">${p.count}</td><td class="n">${num(ph[i].Z, 4)} Ω</td><td class="n use">${ph[i].W.toFixed(3)} mm</td><td class="n use">${p.theta === 540 ? fmtLen(6 * q + 4 * dl) + ' around' : fmtLen(q * p.theta / 90 + dl)}${dl ? `<small class="dim" style="display:block">${dl > 0 ? '+' : '−'}${Math.abs(dl).toFixed(2)} mm for junctions</small>` : ''}</td><td class="n dim">${num(ph[i].lossDbPerM * ph[i].lamG / 4, 2)} dB per λ/4</td></tr>`;
    }).join('')}</tbody></table></div>`;
    { const air = RF.C0 / d.f0 / 4 * 1000;
      h += `<p class="note"><b>These lengths are on your board${cfg.tech === 'ms' ? ' (microstrip, with ε(eff) of each line)' : ' (inside the dielectric)'}.</b> To check the design with ideal lines in a simulator, such as TLIN in Qucs-S or an ideal line in ADS, do not use these lengths: enter an electrical length of 90° (270° for a 3λ/4 arm), or a physical length of ${fmtLen(air)} in air. Use the widths and lengths above only with a microstrip or stripline component and your substrate.</p>`; }
    if (d.circuit === 'ratrace') { const i0 = lines[0][1], q = ph[i0].lamG / 4 * 1000, dl = (ph[i0].dL || 0) * 1000; h += `<p class="note">Ring measured along the middle of the track: λ/4 arms of ${fmtLen(q + dl)}, the 3λ/4 arm ${fmtLen(3 * q + dl)}, mean radius ${fmtLen((6 * q + 4 * dl) / (2 * Math.PI))}.</p>`; }
    if (loadRow()) h += `<p class="note"><b>One more part:</b> a ${num(cfg.z0)} Ω resistor (49.9 or 51 Ω) from port 4, the isolated port, to ground, unless port 4 goes to a connector with its own load.</p>`;
    if (res.length) h += `<div class="scroll" style="margin-top:14px"><table><thead><tr><th>Ref</th><th>Part</th><th class="n">Qty</th><th class="n">Ideal</th><th class="n use">Value</th></tr></thead><tbody>${res.map(([p, i]) => `<tr><td class="ref">${p.des}</td><td>${p.role}</td><td class="n">${p.count}</td><td class="n dim">${fmtV('R', st.formula[i])}</td><td class="n use">${fmtV('R', st.use[i])}</td></tr>`).join('')}</tbody></table></div>`;
    return h;
  }
  function perfTable() {
    const { d, sum, spec } = st, cols = [];
    if (d.lumped) { cols.push(['Formula values', 'ideal parts', sum.formula]); if (sum.opt) cols.push(['Optimised', d.optReal ? 'with part losses' : 'ideal parts', sum.opt]); cols.push(['Standard values', 'with part losses', sum.use, 1]); }
    else { cols.push(['Ideal lines', 'no loss', sum.formula]); cols.push(['On your board', 'loss, dispersion', sum.use, 1]); }
    const rows = [['Input match, worst', s => dBs(s.s11) + ' dB', s => s.s11 <= -spec.rl + 0.05, `≤ −${spec.rl} dB`]];
    if (isTri(d.circuit)) rows.push(['Output match, worst', s => dBs(s.s22) + ' dB', s => s.s22 <= -spec.rl + 0.05, `≤ −${spec.rl} dB`]);
    rows.push(['Isolation, worst', s => dBs(s.iso) + ' dB', s => s.iso <= -spec.rl + 0.05, `≤ −${spec.rl} dB`]);
    if (d.unequal) outNames().forEach((n, i) => rows.push([`Loss to ${n}`, s => s['l' + (i + 1)][0].toFixed(2) + '–' + s['l' + (i + 1)][1].toFixed(2) + ' dB', null, `${idealLoss()[i].toFixed(2)} dB ideal`]));
    else rows.push(['Loss to each output', s => s.ilMin.toFixed(2) + '–' + s.ilMax.toFixed(2) + ' dB', null, idealDb().toFixed(2) + ' dB ideal']);
    if (NW()) { rows.push(['Spread between outputs, worst', s => s.imb.toFixed(2) + ' dB', s => s.imb <= spec.imb + 0.01, `≤ ${spec.imb} dB`]); rows.push(['Phase spread between outputs, worst', s => s.phErr.toFixed(1) + '°', s => s.phErr <= spec.ph + 0.05, `≤ ${spec.ph}°`]); }
    if (d.circuit === 'wilkinson' && d.unequal) rows.push(['Split error, worst', s => s.imb.toFixed(2) + ' dB', s => s.imb <= spec.imb + 0.01, `≤ ${spec.imb} dB`]);
    if (d.circuit !== 'wilkinson') {
      rows.push([d.unequal ? 'Split error, worst' : 'Amplitude imbalance, worst', s => s.imb.toFixed(2) + ' dB', s => s.imb <= spec.imb + 0.01, `≤ ${spec.imb} dB`]);
      rows.push([`Phase error from ${d.circuit === 'ratrace' ? '0°' : '90°'}, worst`, s => s.phErr.toFixed(1) + '°', s => s.phErr <= spec.ph + 0.05, `≤ ${spec.ph}°`]);
    }
    return `<div class="scroll"><table><thead><tr><th>Across ${band(st.cfg)}</th>${cols.map(c => `<th class="n${c[3] ? ' use' : ''}">${c[0]}<br><span style="font-weight:400">${c[1]}</span></th>`).join('')}<th class="n">Target</th></tr></thead><tbody>${rows.map(r =>
      `<tr><td>${r[0]}</td>${cols.map(c => `<td class="n${c[3] ? ' use' : ''}">${r[1](c[2])}${r[2] ? `<span class="mark ${r[2](c[2]) ? 'ok' : 'bad'}">${r[2](c[2]) ? '✓' : '✗'}</span>` : ''}</td>`).join('')}<td class="n dim">${r[3]}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function render() {
    const { d, cfg, spec, sum } = st, wilk = d.circuit === 'wilkinson', tri = isTri(d.circuit), q90 = ['branchline', 'coupled', 'wideq'].includes(d.circuit), nParts = d.params.reduce((a, p, i) => a + (p.kind === 'Z' || p.kind === 'K' ? 0 : p.count * (p.kind === 'L' ? RF.chainN(st.use[i], cfg.parts) : 1)), 0);
    const status = st.busy
      ? `<div class="status busy">${ICON.busy}<div><b>Optimising…</b><small>Trying value sets across your band</small><div class="bar"><i></i></div></div></div>`
      : sum.use.pass
        ? `<div class="status ok">${ICON.ok}<div><b>Meets your targets</b><small>across the whole band, with ${d.lumped ? 'standard values and part losses' : 'board losses'}</small></div></div>`
        : `<div class="status bad">${ICON.bad}<div><b>Misses the ${st.worst.target} target by ${st.worst.miss}</b><small>${st.worst.what} is ${st.worst.value} at ${fmtF(st.worst.f)}</small></div></div>`;
    const nts = notices().sort((a, b) => (a.lvl === 'good' ? 0 : 1) - (b.lvl === 'good' ? 0 : 1)), alerts = nts.filter(n => n.lvl !== 'tip'), tips = nts.filter(n => n.lvl === 'tip');
    const mc = st.mc, tol = cfg.tol, u = sum.use;
    const ok = (good, txt) => `<span class="${good ? 'ok-t' : 'bad-t'}">${good ? '✓' : '✗'}</span>${txt}`;
    const tiles = [
      ['Input match, worst', dBs(u.s11), 'dB', ok(u.s11 <= -spec.rl + 0.05, `target ≤ −${spec.rl}`)],
      tri ? ['Output match, worst', dBs(u.s22), 'dB', ok(u.s22 <= -spec.rl + 0.05, `target ≤ −${spec.rl}`)] : null,
      ['Isolation, worst', dBs(u.iso), 'dB', ok(u.iso <= -spec.rl + 0.05, `target ≤ −${spec.rl}`)],
      ...(d.unequal ? outNames().map((n, i) => [`Loss to ${n}`, `${u['l' + (i + 1)][0].toFixed(2)}–${u['l' + (i + 1)][1].toFixed(2)}`, 'dB', `ideal ${idealLoss()[i].toFixed(2)} dB`])
        : [['Loss to each output', `${u.ilMin.toFixed(2)}–${u.ilMax.toFixed(2)}`, 'dB', `${idealDb().toFixed(2)} dB is a perfect ${NW() ? d.ways + '-way ' : ''}split`]]),
      NW() ? ['Spread between outputs', u.imb.toFixed(2), `dB · ${u.phErr.toFixed(1)}°`, ok(u.imb <= spec.imb + 0.01 && u.phErr <= spec.ph + 0.05, `target ≤ ${spec.imb} dB, ${spec.ph}°`)] :
      wilk && !d.unequal ? null : [d.unequal ? 'Split error, worst' : 'Balance, worst', u.imb.toFixed(2), wilk ? 'dB' : `dB · ${u.phErr.toFixed(1)}°`, ok(u.imb <= spec.imb + 0.01 && (wilk || u.phErr <= spec.ph + 0.05), wilk ? `target ≤ ${spec.imb} dB` : `target ≤ ${spec.imb} dB, ${spec.ph}°`)],
      ['Builds that pass', Math.round(100 * mc.yield), '%', `of ${mc.runs} with part tolerances`]
    ].filter(Boolean);
    const names = NW() ? ['Input match (S11)', 'Output match, worst output', 'Isolation, worst pair of outputs'] : tri ? ['Input match (S11)', wilk ? 'Output match (S22)' : 'Output match, worst output', 'Isolation between outputs (S32)'] : ['Input match (S11)', 'Isolation (S41)'];
    const keys = tri ? ['s11', 's22', 'iso'] : ['s11', 'iso'];
    const splitNames = NW() ? ['Strongest output', 'Weakest output'] : wilk ? (d.unequal ? ['To output 1 (S21)', 'To output 2 (S31)'] : ['To each output (S21)']) : (d.circuit === 'branchline' || d.circuit === 'coupled') ? ['Through (S21)', 'Coupled (S31)'] : d.circuit === 'wideq' ? ['Output 0° (S21)', 'Output +90° (S31)'] : ['Output A (S21)', 'Output B (S31)'], splitKeys = wilk && !d.unequal && !NW() ? ['thru'] : ['thru', 'coup'];
    const ghostName = d.lumped ? 'textbook-formula values' : 'ideal lossless lines';
    const tolText = d.lumped ? `inductors ±${num(tol.L * 100)}%, capacitors ±${num(tol.C * 100)}%, resistors ±${num(tol.R * 100)}%` : `εr ±${tol.er}, track width ±${num(tol.w * 100)}%${wilk ? `, resistors ±${num(tol.R * 100)}%` : ''}`;
    const TABS = [['design', d.lumped ? 'Parts' : 'Dimensions'], ['perf', 'Performance'], ['what', 'What if?'], ['tol', 'Tolerance'], ['how', 'How it was calculated'], ['src', 'Limits and sources']];
    const meta = [`${band(cfg)} (${num(cfg.f2 / cfg.f1)}:1)`, `centre ${fmtF(d.f0, 4)}`, `Z₀ ${num(cfg.z0)} Ω`, d.lumped ? `${nParts} parts${loadRow() ? ` + ${num(cfg.z0)} Ω load on port 4` : ''}` : cfg.tech === 'ms' ? `microstrip, εr ${cfg.sub.er}, h ${cfg.sub.h} mm` : `stripline, εr ${cfg.sub.er}, b ${cfg.sub.b} mm`];
    sheet.innerHTML = `
<section class="card">
  <div class="head">
    <div><h1>${title()}</h1><div class="meta">${meta.map(m => `<span>${m}</span>`).join('')}</div>
      <div class="row noprint" style="margin-top:10px"><button type="button" class="btn" id="share">Copy link to this design</button><button type="button" class="btn" id="print">Print or save as PDF</button><span class="hint" id="share-msg" aria-live="polite"></span></div>${printInputs()}</div>
    ${status}
  </div>
  <div class="tiles">${tiles.map(t => `<div class="tile"><span class="k">${t[0]}</span><span class="v">${t[1]}<small>${t[2]}</small></span><span class="t">${t[3]}</span></div>`).join('')}</div>
  ${alerts.length ? `<ul class="alerts">${alerts.map(n => `<li class="${n.lvl}">${ICON[n.lvl]}<div>${n.html}</div></li>`).join('')}</ul>` : ''}
</section>
<section class="card">
  <div class="tabs" role="tablist">${TABS.map(([k, n]) => `<button type="button" role="tab" id="tab-${k}" aria-controls="pane-${k}" aria-selected="${tab === k}">${n}</button>`).join('')}</div>

  <div class="panel-body" id="pane-design" role="tabpanel" ${tab === 'design' ? '' : 'hidden'}>
    <h2 class="ponly ptitle">${d.lumped ? 'Parts' : 'Dimensions'}</h2>
    <div class="blk"><h3><span class="grow">Schematic</span><button type="button" class="btn" id="copy">Copy ${d.lumped ? 'parts' : 'dimensions'} list</button></h3>
      <div class="schem scroll">${schematic()}</div></div>
    ${whyResistors()}
    ${d.circuit === 'coupled' ? `<div class="blk"><h3>Board layout</h3><p class="note">There is no board preview or layout export for coupled lines. Draw the sections in your PCB tool from the width, gap and length below.${d.N > 1 ? ` With ${d.N} sections in tandem the joins cross each other, so you will need crossovers (for example 0 Ω jumpers over a narrowed track).` : ''}</p></div>` : ''}
    ${d.lumped || d.circuit === 'coupled' ? '' : (() => { st.layoutNote = ''; const L = layoutSvg(); return `<div class="blk"><h3>Board layout, to scale</h3>
      <p class="sub">Top view of the copper${cfg.tech === 'sl' ? ' on the inner layer' : ''}, drawn from the real widths and lengths. Hover a track for its numbers. Copper area about <b>${L.size[0].toFixed(1)} × ${L.size[1].toFixed(1)} mm</b>, plus connectors. Feed lines are ${num(cfg.z0)} Ω (${L.w50.toFixed(2)} mm).${L.narrow ? ' <b style="color:var(--bad)">Red tracks are narrower than your fab limit.</b>' : ''}</p>
      ${d.circuit === 'wilkinson' ? `<label class="mini" style="max-width:300px;margin-bottom:8px">Resistor size<select id="respkg">${[['0402', '0.5 mm gap'], ['0603', '0.8 mm gap'], ['0805', '1.0 mm gap'], ['1206', '1.6 mm gap']].map(([k, t]) => `<option value="${k}" ${resPkg === k ? 'selected' : ''}>${k} (${t} in the copper)</option>`).join('')}</select></label>` : ''}
      <div class="board">${L.svg}</div>
      <p class="note">A preview, not a finished layout: folds are drawn square, ${d.circuit === 'wilkinson' ? `resistors are ${resPkg} chips across a ${({ '0402': 0.5, '0603': 0.8, '0805': 1.0, '1206': 1.6 })[resPkg]} mm copper gap, ` : ''}and junction and bend effects are not corrected. Mitre the corners and check the layout in an EM simulator before ordering.${st.layoutNote ? ' ' + st.layoutNote : ''}</p>
      <div class="noprint" style="margin-top:12px"><b style="font-size:14px">Take the copper to your PCB tool</b>
        <p class="sub" style="margin:4px 0 8px">Exactly the copper drawn above, in millimetres${cfg.tech === 'sl' ? ' (it belongs on the inner layer)' : ''}. For EasyEDA use the EasyEDA file and open it with <b>File → Open → EasyEDA…</b> (tested in EasyEDA Standard 6.5): the copper comes in as solid filled regions on the top layer, and the resistor sites are thin lines on the Document layer. Copy the copper into your own board from there. A DXF only comes into EasyEDA as outlines. DXF is for Altium, KiCad and other CAD tools: import the COPPER layer onto top copper, and use RESISTORS as a guide for where the chips go. The KiCad footprint has the copper, a pad at each port and the resistor sites marked, ready to drop onto a board.</p>
        <div class="row"><button type="button" class="btn" id="lx-easyeda">Download EasyEDA (.json)</button><button type="button" class="btn" id="lc-easyeda">Copy</button><button type="button" class="btn" id="lx-dxf">Download DXF</button><button type="button" class="btn" id="lc-dxf">Copy</button><button type="button" class="btn" id="lx-kicad">Download KiCad footprint (.kicad_mod)</button><button type="button" class="btn" id="lc-kicad">Copy</button></div>
        <p class="hint" id="lx-msg" aria-live="polite" style="margin-top:6px"></p></div></div>`; })()}
    <div class="blk"><h3><span class="grow">${d.lumped ? 'Parts to buy' : 'Track sizes'}</span>${d.lumped ? `<label class="check"><input type="checkbox" id="showall" ${showAll ? 'checked' : ''}><span>Compare with formula values</span></label>` : ''}</h3>${partsTable()}</div>
    <div class="blk noprint"><h3>Open it in Qucs-S</h3>
      <p class="sub">A ready-to-run schematic with every part, the ports, an S-parameter sweep and a plot. Made for Qucs-S 26. ${d.lumped ? (d.circuit === 'wideq' ? 'It has a table for every result (match, SWR, isolation, levels, phase) and the worst value of each across your band. ' : '') + '“With losses” adds the series resistance of every inductor; the other one has ideal parts. Qucs-S keeps that resistance fixed at its centre-frequency value, so at the band edges it can differ from this page by a few tenths of a dB.' : cfg.tech === 'ms' ? '“Ideal lines” checks the design itself; “Real board” uses microstrip lines on your substrate.' : 'Stripline is exported as ideal lines.'}</p>
      <div class="row">
        <button type="button" class="btn" id="qx-ideal">Download ${d.lumped ? 'ideal parts' : 'ideal lines'} (.sch)</button><button type="button" class="btn" id="qc-ideal">Copy</button>
        ${d.lumped ? '<button type="button" class="btn" id="qx-board">Download with losses (.sch)</button><button type="button" class="btn" id="qc-board">Copy</button>' : ''}${!d.lumped && cfg.tech === 'ms' ? '<button type="button" class="btn" id="qx-board">Download real board (.sch)</button><button type="button" class="btn" id="qc-board">Copy</button>' : ''}
      </div><p class="hint" id="qx-msg" aria-live="polite" style="margin-top:6px"></p></div>
    ${tips.length ? `<div class="blk"><h3>Good to know</h3><ul class="goodtoknow">${tips.map(n => `<li>${n.html}</li>`).join('')}</ul></div>` : ''}
  </div>

  <div class="panel-body" id="pane-perf" role="tabpanel" ${tab === 'perf' ? '' : 'hidden'}>
    <h2 class="ponly ptitle">Performance</h2>
    <div class="blk${meas ? '' : ' noprint'}"><h3>Compare with your measurement</h3>
      <p class="sub">Load a Touchstone file from your VNA or simulator (Qucs-S, ADS, Sonnet). It is drawn as dotted lines on both charts. ${NW() ? `A ${d.ways + 1}-port file (.s${d.ways + 1}p) gives every curve; a 2-port file gives the one path you measured. Port order: 1 input, then 2 to ${d.ways + 1} for outputs 1 to ${d.ways}.` : `${tri ? 'A 3-port file' : 'A 4-port file'} gives every curve; a 2-port file gives the pair you measured. Port order: 1 input, 2 ${wilk ? 'output 1' : tri ? 'output 0°' : 'through'}, 3 ${wilk ? 'output 2' : tri ? 'output +90°' : 'coupled'}${tri ? '' : ', 4 isolated'}.`} The file stays in your browser.</p>
      <div class="row noprint"><label class="btn" for="measfile">Choose a Touchstone file (.s2p to .s${NW() ? d.ways + 1 : 4}p)</label><input type="file" id="measfile" accept="${[2, 3, 4, 5, 6, 7, 8, 9].map(k => `.s${k}p,.S${k}P`).join(',')}" hidden>
        ${meas ? `<span class="hint">${meas.name} · ${meas.n}-port · ${meas.f.length} points, ${fmtF(meas.f[0])}–${fmtF(meas.f[meas.f.length - 1])}</span><button type="button" class="btn" id="measclear">Remove</button>` : ''}</div>
      ${meas && meas.n === 2 ? `<label class="mini" style="margin-top:10px;max-width:360px">This 2-port file measured<select id="measmode">${MODES[NW() ? 'nway' : tri ? 'wilkinson' : 'hybrid'].map(([k, n]) => `<option value="${k}" ${measMode === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>` : ''}
      ${measErr ? `<p class="note" style="color:var(--bad)">${measErr}</p>` : ''}
      <div class="noprint">${planHtml()}</div>
      ${measSummary()}
    </div>
    <div class="blk"><h3>Match and isolation</h3><p class="sub">Lower is better. Every curve should stay under the dashed target line inside the shaded band.</p>
      <div class="legend">${names.map((n, i) => `<span><i class="c${i + 1}"></i>${n}</span>`).join('')}${meas ? '<span><i class="m"></i>dotted: measured</span>' : ''}</div>
      <div class="chart" id="ch-main"></div></div>
    <div class="blk"><h3>Power split</h3><p class="sub">${NW() ? `The strongest and weakest of the ${d.ways} outputs. ${idealDb().toFixed(2)} dB is a perfect ${d.ways}-way split, so both lines should sit close to it.` : d.unequal ? `Power reaching each output. The ideal split is ${idealLoss()[0].toFixed(2)} dB to ${theOut(0)} and ${idealLoss()[1].toFixed(2)} dB to ${theOut(1)}.` : wilk ? 'Power reaching each output. Both outputs follow the same curve; 3.01 dB is a perfect split.' : 'The two outputs should sit on top of each other near 3 dB.'}</p>
      <div class="legend">${splitNames.map((n, i) => `<span><i class="c${i + 1}"></i>${n}</span>`).join('')}${meas ? '<span><i class="m"></i>dotted: measured</span>' : ''}</div>
      <div class="chart" id="ch-zoom"></div>
      <label class="check" style="margin-top:8px"><input type="checkbox" id="ovl" ${overlay ? 'checked' : ''}><span>Also show the ${ghostName} as dashed lines</span></label></div>
    ${q90 ? `<div class="blk"><h3>Phase between the outputs</h3><p class="sub">90° is perfect. The curve should stay between ${90 - spec.ph}° and ${90 + spec.ph}° inside the shaded band.</p><div class="chart" id="ch-phase"></div></div>` : ''}
    <div class="blk"><h3>Worst values across ${band(cfg)}</h3>${perfTable()}</div>
    <div class="blk noprint"><h3>Save the simulated results</h3>
      <p class="sub">A Touchstone file (.s${st.d.ports.length}p) of these curves, 401 points from ${fmtF(st.freqs[0])} to ${fmtF(st.freqs[st.freqs.length - 1])}. Open it in Qucs-S, a VNA's software, scikit-rf or MATLAB, or load it next to a measurement. Ports: ${portNamesOf(d).map((x, i) => `${i + 1} = ${x}`).join(', ')}.</p>
      <div class="row">
        <button type="button" class="btn" id="tx-board">Download ${d.lumped ? 'with part losses' : 'on your board'} (.s${st.d.ports.length}p)</button><button type="button" class="btn" id="tc-board">Copy</button>
        <button type="button" class="btn" id="tx-ideal">Download ${d.lumped ? 'lossless' : 'ideal lines'}</button><button type="button" class="btn" id="tc-ideal">Copy</button>
      </div><p class="hint" id="tx-msg" aria-live="polite" style="margin-top:6px"></p></div>

  </div>

  <div class="panel-body noprint" id="pane-what" role="tabpanel" ${tab === 'what' ? '' : 'hidden'}>${whatPane()}</div>

  <div class="panel-body" id="pane-tol" role="tabpanel" ${tab === 'tol' ? '' : 'hidden'}>
    <h2 class="ponly ptitle">Tolerance</h2>
    <div class="blk"><div class="yield"><div class="big">${Math.round(100 * mc.yield)}<small>%</small></div>
      <div><p><b>${Math.round(mc.yield * mc.runs)} of ${mc.runs} simulated builds meet your targets</b> when every part is picked at random inside its tolerance (${tolText}).</p></div></div></div>
    <div class="blk"><h3>19 builds in 20 are at least this good</h3>
      <div class="scroll"><table><tbody>
        <tr><td>Input match</td><td class="n">${dBs(mc.p95.s11)} dB</td></tr>
        ${d.circuit === 'wideq' ? `<tr><td>Output match</td><td class="n">${dBs(mc.p95.s22)} dB</td></tr>` : ''}<tr><td>Isolation</td><td class="n">${dBs(mc.p95.iso)} dB</td></tr>
        <tr><td>Loss to an output</td><td class="n">${mc.p95.ilMax.toFixed(2)} dB</td></tr>
        <tr><td>${d.unequal ? 'Split error' : 'Output imbalance'}</td><td class="n">${mc.p95.imb.toFixed(2)} dB</td></tr>
        ${wilk ? '' : `<tr><td>Phase error</td><td class="n">${mc.p95.phErr.toFixed(1)}°</td></tr>`}
      </tbody></table></div>
      <p class="note noprint">Change the tolerances under “Parts and tolerances” in the inputs.</p></div>
  </div>

  <div class="panel-body" id="pane-how" role="tabpanel" ${tab === 'how' ? '' : 'hidden'}>
    <h2 class="ponly ptitle">How it was calculated</h2>
    <ol class="steps">${steps()}</ol>
  </div>

  <div class="panel-body noprint" id="pane-src" role="tabpanel" ${tab === 'src' ? '' : 'hidden'}>
    <div class="cols fine">
      <div><h3>Not modelled</h3><ul>
        <li>Pad, via and track parasitics, and the connector launch.</li>
        <li>Inductor and capacitor self-resonance. Q is treated as constant with frequency.</li>
        <li>Microstrip bends, width steps and stray coupling between neighbouring lines. (T-junctions are modelled on microstrip boards when that option is on.)</li>
        <li>The crossovers (0 Ω jumpers) between coupled-line sections in tandem.</li>
        <li>Stripline uses one centred track between two grounds.</li>
      </ul><p style="margin-top:8px">Treat the result as a strong first design. Check it in Qucs-S or an EM simulator before you order boards.</p></div>
      <div><h3>Checked against</h3><ul>
        <li>Cohn’s two-section table: 1.2197 and 1.6398 × Z₀, resistors 1.9602 and 4.8204 × Z₀.</li>
        <li>Pozar’s 50 Ω microstrip example (εr 2.2, h 1.27 mm): 3.91 mm.</li>
        <li>Pozar’s 50 Ω stripline example (εr 2.2, b 3.2 mm): 2.66 mm.</li>
        <li>Steer’s 400 MHz lumped Wilkinson: 28.13 nH, 5.627 pF, 100 Ω.</li>
        <li>The three-branch coupler closed form at f₀.</li>
        <li>Qucs-S (qucsator) for every exported file: MLIN, MTEE, MCOUPLED and CTLIN against this page's own simulation.</li>
        <li>KiCad's PCB calculator for coupled microstrip and stripline.</li><li>openEMS (3-D field solver) for the 10–30 MHz wideband quad from 470 and 270 nH inductors, on a 50 × 25 mm FR-4 test board.</li>
      </ul></div>
      <div><h3>Sources</h3><ul>
        <li>S. B. Cohn, “A Class of Broadband Three-Port TEM-Mode Hybrids”, IEEE Trans. MTT, 1968.</li>
        <li>D. M. Pozar, <i>Microwave Engineering</i>, 4th ed.</li>
        <li>J. P. Shelton, J. Wolfe and R. Van Wagoner, “Tandem Couplers and Phase Shifters for Multi-Octave Bandwidth”, <i>Microwaves</i>, April 1965.</li>
        <li>Wideband 90° splitter: high-pass / low-pass phase shifting after R. V. Garver, “Broad-Band Diode Phase Shifters”, IEEE Trans. MTT, vol. 20, no. 5, May 1972.</li>
        <li>M. Kirschning and R. H. Jansen, coupled microstrip (1984); S. B. Cohn, coupled stripline (1955).</li>
        <li>Hammerstad and Jensen (1980) and Kirschning and Jansen (1982), as given in the <a href="https://qucs.sourceforge.net/tech/node75.html">Qucs technical papers</a>.</li>
        <li>M. Steer, <a href="https://eng.libretexts.org/Bookshelves/Electrical_Engineering/Electronics/Fundamentals_of_Microwave_and_RF_Design_(Steer)/09:_Passive_Components/9.10:_Wilkinson_Combiner_and_Divider">Wilkinson combiner and divider</a>.</li>
        <li><a href="https://www.microwaves101.com/encyclopedias/multistage-wilkinsons">Microwaves101, multistage Wilkinsons</a>.</li>
      </ul></div>
    </div>
  </div>
</section>
<p class="ponly pfoot">Made with RF Coupler Designer · ${new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })} · open this exact design: ${shareUrl().replace(/&/g, '&amp;')}</p>`;
    // charts
    const sw = st.sw, mk = (src, ghost) => keys.map((k, i) => ({ cls: 'c' + (i + 1), name: names[i].replace(/ \(.*/, ''), data: src[k], ghost }));
    const zs = (src, ghost) => splitKeys.map((k, i) => ({ cls: 'c' + (i + 1), name: splitNames[i].replace(/ \(.*/, ''), data: src[k], ghost }));
    let lo = -3.5, hi = -2.5; const mcz = measCurves(st.freqs) || {};
    splitKeys.forEach(k => [sw.use[k], mcz[k] || []].forEach(arr => arr.forEach((v, j) => { if (isFinite(v) && st.freqs[j] >= cfg.f1 && st.freqs[j] <= cfg.f2) { lo = Math.min(lo, v); hi = Math.max(hi, v); } })));
    const zy0 = Math.max(-16, Math.floor(lo - 0.6)), zy1 = Math.min(0, Math.ceil(hi + 0.4)), zstep = (zy1 - zy0) > 6 ? 2 : 1;
    const mc2 = measCurves(st.freqs) || {};
    const mm = keys.map((k, i) => mc2[k] ? { cls: 'c' + (i + 1), name: names[i].replace(/ \(.*/, ''), data: mc2[k], meas: 1 } : null).filter(Boolean);
    const mz = splitKeys.map((k, i) => mc2[k] ? { cls: 'c' + (i + 1), name: splitNames[i].replace(/ \(.*/, ''), data: mc2[k], meas: 1 } : null).filter(Boolean);
    charts.length = 0;
    charts.push({ id: 'ch-main', h: 300, freqs: st.freqs, band: [cfg.f1, cfg.f2], y0: -40, y1: 0, step: 10, spec: -spec.rl, dec: 1, title: 'Match and isolation against frequency, in dB', series: (overlay ? mk(sw.formula, 1) : []).concat(mk(sw.use), mm) });
    charts.push({ id: 'ch-zoom', h: 200, freqs: st.freqs, band: [cfg.f1, cfg.f2], y0: zy0, y1: zy1, step: zstep, spec: null, dec: 2, title: 'Power to each output against frequency, in dB', series: (overlay ? zs(sw.formula, 1) : []).concat(zs(sw.use), mz) });
    if (q90) charts.push({ id: 'ch-phase', h: 200, freqs: st.freqs, band: [cfg.f1, cfg.f2], y0: 45, y1: 135, step: 15, spec: null, dec: 1, unit: '°', title: 'Phase between the two outputs against frequency, in degrees',
      series: (overlay ? [{ cls: 'c1', name: 'Phase', data: sw.formula.dph.map(Math.abs), ghost: 1 }] : []).concat([{ cls: 'c1', name: 'Phase between outputs', data: sw.use.dph.map(v => d.circuit === 'wideq' ? v : Math.abs(v)) }]) });
    if ($('go-rl')) $('go-rl').addEventListener('click', () => { $('spec').value = 15; exPick = null; changed(); exShow(); });
    if ($('go-wideq')) $('go-wideq').addEventListener('click', () => { $('c-wq').checked = true; $('n3').checked = true; tab = 'design'; exPick = null; syncForm(); saveForm(); writeHash(); exShow(); compute(); $('sheet').scrollIntoView({ block: 'start' }); });
    if (tab === 'perf')     charts.forEach(drawChart);
    if (tab === 'what') whatUpdate();
    let wraf = 0;
    $('pane-what').addEventListener('input', e => { const k = e.target.dataset && e.target.dataset.k; if (k == null) return;
      if (k === 'all') st.wi.all = +e.target.value; else st.wi.pct[+k] = +e.target.value; st.wi.last = k === 'all' ? 'all' : +k;
      cancelAnimationFrame(wraf); wraf = requestAnimationFrame(whatUpdate); });
    $('wi-reset').addEventListener('click', () => { st.wi = { pct: {}, all: 0, last: null }; $('pane-what').querySelectorAll('input[type=range]').forEach(r => { r.value = 0; }); whatUpdate(); });
    $('print').addEventListener('click', () => { const msg = $('share-msg'); msg.textContent = 'If no print window opens, use the GitHub site and press Ctrl+P (⌘P on a Mac).';
      setTimeout(() => { if (msg.textContent.startsWith('If no print')) msg.textContent = ''; }, 7000);
      printPrep(); setTimeout(() => { try { window.print(); } catch (e) {} setTimeout(printDone, 400); }, 60); });
    $('ovl').addEventListener('change', e => { overlay = e.target.checked; render(); });
    $('share').addEventListener('click', () => {
      const url = shareUrl(), msg = $('share-msg');
      const show = t => { msg.textContent = t; setTimeout(() => { if (msg.textContent === t) msg.textContent = ''; }, 4000); };
      try { navigator.clipboard.writeText(url).then(() => show('Copied. Anyone who opens it sees this exact design.'), () => show('Copy blocked here. Link: ' + url)); }
      catch (e) { show('Copy blocked here. Link: ' + url); }
    });
    $('measfile').addEventListener('change', e => { const f = e.target.files && e.target.files[0]; if (f) readMeas(f); });
    if ($('measclear')) $('measclear').addEventListener('click', () => { meas = null; measErr = ''; render(); });
    if ($('measmode')) $('measmode').addEventListener('change', e => { measMode = e.target.value; render(); });
    const pl = $('plan');
    if (pl) {
      pl.addEventListener('toggle', () => { planOpen = pl.open; });
      pl.querySelectorAll('input[data-pair]').forEach(inp => inp.addEventListener('change', e => {
        const f = e.target.files && e.target.files[0], key = e.target.dataset.pair; if (!f) return;
        const r = new FileReader();
        r.onload = () => { try { const t = RF.parseTouchstone(String(r.result), 2); pairs.files[key] = { name: f.name, data: t, swap: false }; planMsg = ''; } catch (er) { planMsg = `<span class="bad-t">Couldn't read ${escH(f.name)}: ${escH(er.message)}</span>`; } planOpen = true; render(); };
        r.readAsText(f);
      }));
      pl.querySelectorAll('input[data-swap]').forEach(cb => cb.addEventListener('change', e => { pairs.files[e.target.dataset.swap].swap = e.target.checked; }));
      const mg = $('pl-merge'), sv = $('pl-save'), cl = $('pl-clear');
      if (mg) mg.addEventListener('click', () => { try { meas = mergePairs(); measErr = ''; planMsg = '<span class="ok-t">Merged.</span> The dotted lines are now your measurement.'; } catch (er) { planMsg = `<span class="bad-t">${escH(er.message)}</span>`; } planOpen = true; render(); });
      if (sv) sv.addEventListener('click', () => { try { const m = mergePairs(); saveText(`merged.s${m.n}p`, mergedText(m), pl.querySelector('.hint')); } catch (er) { pl.querySelector('.hint').textContent = er.message; } });
      if (cl) cl.addEventListener('click', () => { pairs = { n: pairs.n, files: {} }; planMsg = ''; planOpen = true; render(); });
    }
    ['ideal', 'board'].forEach(k => {
      const dl = $('qx-' + k), cp = $('qc-' + k), msg = $('qx-msg');
      if (dl) dl.addEventListener('click', () => { const f = qucsSch(k); saveText(f.name, f.text, msg); });
      if (cp) cp.addEventListener('click', () => { const f = qucsSch(k);
        try { navigator.clipboard.writeText(f.text).then(() => { msg.textContent = `Copied. Paste into a text file and save it as ${f.name}.`; }, () => { msg.textContent = 'Copy blocked here. Use Download on the GitHub site.'; }); }
        catch (e) { msg.textContent = 'Copy blocked here. Use Download on the GitHub site.'; } });
    });
    [['easyeda', layoutEasyeda], ['dxf', layoutDxf], ['kicad', layoutKicad]].forEach(([k, fn]) => {
      const dl = $('lx-' + k), cp = $('lc-' + k), msg = $('lx-msg');
      if (dl) dl.addEventListener('click', () => { const f = fn(); saveText(f.name, f.text, msg); });
      if (cp) cp.addEventListener('click', () => { const f = fn();
        try { navigator.clipboard.writeText(f.text).then(() => { msg.textContent = `Copied. Paste into a text file and save it as ${f.name}.`; }, () => { msg.textContent = 'Copy blocked here. Use Download on the GitHub site.'; }); }
        catch (e) { msg.textContent = 'Copy blocked here. Use Download on the GitHub site.'; } });
    });
    ['board', 'ideal'].forEach(k => {
      const dl = $('tx-' + k), cp = $('tc-' + k), msg = $('tx-msg');
      if (dl) dl.addEventListener('click', () => { const f = touchstone(k); saveText(f.name, f.text, msg); });
      if (cp) cp.addEventListener('click', () => { const f = touchstone(k);
        try { navigator.clipboard.writeText(f.text).then(() => { msg.textContent = `Copied. Paste into a text file and save it as ${f.name}.`; }, () => { msg.textContent = 'Copy blocked here. Use Download on the GitHub site.'; }); }
        catch (e) { msg.textContent = 'Copy blocked here. Use Download on the GitHub site.'; } });
    });
    const rp = $('respkg'); if (rp) rp.addEventListener('change', e => { resPkg = e.target.value; try { localStorage.setItem('rfcd-respkg', resPkg); } catch (er) {} render(); });
    const sa = $('showall'); if (sa) sa.addEventListener('change', e => { showAll = e.target.checked; render(); });
    sheet.querySelectorAll('.tabs button').forEach(bt => bt.addEventListener('click', () => {
      tab = bt.id.slice(4);
      sheet.querySelectorAll('.tabs button').forEach(x => x.setAttribute('aria-selected', x === bt));
      sheet.querySelectorAll('[role=tabpanel]').forEach(p => { p.hidden = p.id !== 'pane-' + tab; });
      if (tab === 'perf') charts.forEach(drawChart);
      if (tab === 'what') whatUpdate();
    }));
    $('copy').addEventListener('click', e => {
      const txt = `${title()} — ${TECH[cfg.tech]}, ${band(cfg)}, Z0 ${num(cfg.z0)} ohm\n` + d.params.map((p, i) => p.kind === 'Z'
        ? `${p.des}  x${p.count}  ${num(st.phys[i].Z, 4)} ohm  W ${st.phys[i].W.toFixed(3)} mm  quarter-wave ${fmtLen(st.phys[i].lamG / 4 * 1000)}  (${p.role})`
        : `${p.des}  x${p.count}  ${fmtV(p.kind, st.use[i])}${p.kind === 'L' && chainTxt(st.use[i], cfg.parts) ? ` = ${chainTxt(st.use[i], cfg.parts)} in series` : ''}  (${p.role})`).concat(loadRow() ? [`RT  x1  ${num(cfg.z0)} ohm  (load on port 4, isolated, to ground)`] : []).join('\n');
      const done = ok => { e.target.textContent = ok ? 'Copied' : 'Copy failed'; setTimeout(() => { e.target.textContent = 'Copy list'; }, 1500); };
      try { navigator.clipboard.writeText(txt).then(() => done(true), () => done(false)); } catch (err) { done(false); }
    });
  }

  /* ---------- wiring ---------- */
  let deb;
  const changed = () => { syncForm(); saveForm(); writeHash(); clearTimeout(deb); deb = setTimeout(compute, 180); };
  $('preset').addEventListener('change', () => { const p = PRESETS[$('preset').value]; if (p) { $('er').value = p[0]; $('tand').value = p[1]; $('h').value = p[2]; $('t').value = p[3]; } });
  ['er', 'tand', 'h', 't'].forEach(id => $(id).addEventListener('input', () => { if (radio('tech') === 'ms') $('preset').value = 'custom'; }));
  // ready-made examples: each is a share-link code; loading one fills the whole form
  // The menu shows which design you are on: a ready-made one while it is untouched,
  // "My own design" as soon as you change any value (or pick that entry).
  let exPick = null; // { opt: option value, code: the full link code right after loading it }
  const exShow = () => { $('example').value = (exPick && linkCode() === exPick.code) ? exPick.opt : ''; };
  $('example').addEventListener('change', e => {
    e.stopPropagation(); const c = e.target.value;
    if (!c) { exPick = null; return; }   // "My own design": keep the current values, just stop calling it an example
    applyLink('d-' + c); tab = 'design'; syncForm(); saveForm(); writeHash();
    exPick = { opt: c, code: linkCode() }; exShow(); compute();
  });
  $('example').addEventListener('input', e => e.stopPropagation());
  $('form').addEventListener('input', () => { changed(); exShow(); }); $('form').addEventListener('change', () => { changed(); exShow(); });
  $('form').addEventListener('submit', e => e.preventDefault());
  if (!applyLink(location.hash.slice(1))) loadForm();
  syncForm(); writeHash();
  { const now = linkCode(); for (const o of $('example').querySelectorAll('option[value]')) { if (!o.value) continue; const keep = now; applyLink('d-' + o.value); const c = linkCode(); applyLink(keep); if (c === now) { exPick = { opt: o.value, code: c }; break; } } syncForm(); exShow(); }
  compute();
  window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (h !== linkCode() && applyLink(h)) { syncForm(); saveForm(); exShow(); compute(); } });
  window.__rf = { get st() { return st; }, compute, qucsSch: k => qucsSch(k), touchstone: k => touchstone(k), mergePairs: () => mergePairs(), layoutDxf: () => layoutDxf(), layoutKicad: () => layoutKicad(), layoutEasyeda: () => layoutEasyeda(), zipOne, saveText };
})();
