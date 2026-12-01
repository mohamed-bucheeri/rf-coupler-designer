'use strict';
/* RF engine: nodal S-parameter simulator, design formulas, line models, optimiser. No DOM. */
const RF = (() => {
  const C0 = 299792458, ETA0 = 376.730313668, MU0 = 4e-7 * Math.PI, RHO_CU = 1.72e-8;
  const rad = d => d * Math.PI / 180;
  const num2 = v => (+v.toPrecision(3)).toString();

  /* ---------- seeded random numbers (so results repeat) ---------- */
  function rng(seed) {
    let a = seed | 0;
    return () => {
      a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  /* ---------- transmission-line models ---------- */
  // Hammerstad-Jensen microstrip analysis. Lengths in the same unit (mm).
  function msStatic(u, er) {
    const fu = 6 + (2 * Math.PI - 6) * Math.exp(-Math.pow(30.666 / u, 0.7528));
    const zl1 = ETA0 / (2 * Math.PI) * Math.log(fu / u + Math.sqrt(1 + 4 / (u * u)));
    const a = 1 + Math.log((u ** 4 + (u / 52) ** 2) / (u ** 4 + 0.432)) / 49 + Math.log(1 + (u / 18.1) ** 3) / 18.7;
    const b = 0.564 * Math.pow((er - 0.9) / (er + 3), 0.053);
    const eeff = (er + 1) / 2 + (er - 1) / 2 * Math.pow(1 + 10 / u, -a * b);
    return { zl1, eeff };
  }
  function msAnalyze(W, h, t, er) {
    const u = W / h, th = t / h;
    if (!(th > 0)) { const s = msStatic(u, er); return { z0: s.zl1 / Math.sqrt(s.eeff), eeff: s.eeff, u }; }
    const coth = x => 1 / Math.tanh(x), sech = x => 1 / Math.cosh(x);
    const du1 = th / Math.PI * Math.log(1 + 4 * Math.E / (th * coth(Math.sqrt(6.517 * u)) ** 2));
    const dur = 0.5 * du1 * (1 + sech(Math.sqrt(er - 1)));
    const s1 = msStatic(u + du1, er), sr = msStatic(u + dur, er);
    return { z0: sr.zl1 / Math.sqrt(sr.eeff), eeff: sr.eeff * (s1.zl1 / sr.zl1) ** 2, u };
  }
  function msSynth(Z, h, t, er) {       // width for a target impedance (bisection on W/h)
    let lo = 0.005, hi = 200;
    for (let i = 0; i < 70; i++) {
      const mid = Math.sqrt(lo * hi);
      if (msAnalyze(mid * h, h, t, er).z0 > Z) lo = mid; else hi = mid;
    }
    const W = Math.sqrt(lo * hi) * h;
    return Object.assign({ W }, msAnalyze(W, h, t, er));
  }
  // Kirschning-Jansen dispersion: effective permittivity at frequency f (Hz), h in mm
  function msEeffF(eeff0, er, u, h_mm, f) {
    const fn = f / 1e9 * h_mm;
    const P1 = 0.27488 + (0.6315 + 0.525 / Math.pow(1 + 0.0157 * fn, 20)) * u - 0.065683 * Math.exp(-8.7513 * u);
    const P2 = 0.33622 * (1 - Math.exp(-0.03442 * er));
    const P3 = 0.0363 * Math.exp(-4.6 * u) * (1 - Math.exp(-Math.pow(fn / 38.7, 4.97)));
    const P4 = 1 + 2.751 * (1 - Math.exp(-Math.pow(er / 15.916, 8)));
    const P = P1 * P2 * Math.pow((0.1844 + P3 * P4) * fn, 1.5763);
    return er - (er - eeff0) / (1 + P);
  }
  // Stripline: Cohn exact (zero thickness) and Wheeler/Wadell finite thickness. W, b, t same unit.
  function agm(a, b) { for (let i = 0; i < 40 && Math.abs(a - b) > 1e-15 * a; i++) { const m = (a + b) / 2; b = Math.sqrt(a * b); a = m; } return a; }
  function slExact(W, b, er) {
    const x = Math.PI * W / (2 * b), k = 1 / Math.cosh(x), kp = Math.tanh(x);
    return 30 * Math.PI / Math.sqrt(er) * agm(1, k) / agm(1, kp);   // K(k)/K(k') = agm(1,k)/agm(1,k')
  }
  function slAnalyze(W, b, t, er) {
    if (!(t > 0)) return { z0: slExact(W, b, er), eeff: er };
    const x = t / b, m = 2 / (1 + 2 * x / (3 * (1 - x)));
    const dW = (b - t) * x / (Math.PI * (1 - x)) * (1 - 0.5 * Math.log((x / (2 - x)) ** 2 + Math.pow(0.0796 * x / (W / b + 1.1 * x), m)));
    const q = 8 * (b - t) / (Math.PI * (W + dW));
    return { z0: 30 / Math.sqrt(er) * Math.log(1 + q / 2 * (q + Math.sqrt(q * q + 6.27))), eeff: er };
  }
  function slSynth(Z, b, t, er) {
    let lo = 1e-4, hi = 50;
    for (let i = 0; i < 70; i++) {
      const mid = Math.sqrt(lo * hi);
      if (slAnalyze(mid * b, b, t, er).z0 > Z) lo = mid; else hi = mid;
    }
    const W = Math.sqrt(lo * hi) * b;
    return Object.assign({ W }, slAnalyze(W, b, t, er));
  }
  // physical description of one line for the simulator. tech lengths in mm.
  function lineModel(tech, W, Z, eeff0) {
    const m = { kind: tech.kind, Z, eeff0, W };
    const Wm = W * 1e-3;
    if (tech.kind === 'ms') {
      m.u = W / tech.h; m.h = tech.h; m.er = tech.er;
      m.kd = tech.tand; // dielectric loss handled with eeff(f)
      const Ki = Math.exp(-1.2 * Math.pow(Z / ETA0, 0.7));
      m.kc = Math.sqrt(Math.PI * MU0 * RHO_CU) / (Z * Wm) * Ki;         // alpha_c = kc * sqrt(f)  [Np/m]
    } else {
      m.er = tech.er; m.kd = tech.tand;
      const b = tech.b * 1e-3, t = Math.max(tech.t, 0.005) * 1e-3, rs1 = Math.sqrt(Math.PI * MU0 * RHO_CU);
      if (Math.sqrt(tech.er) * Z < 120) {
        const A = 1 + 2 * Wm / (b - t) + (b + t) / (Math.PI * (b - t)) * Math.log((2 * b - t) / t);
        m.kc = 2.7e-3 * rs1 * tech.er * Z / (30 * Math.PI * (b - t)) * A;
      } else {
        const B = 1 + b / (0.5 * Wm + 0.7 * t) * (0.5 + 0.414 * t / Wm + Math.log(4 * Math.PI * Wm / t) / (2 * Math.PI));
        m.kc = 0.16 * rs1 / (Z * b) * B;
      }
    }
    return m;
  }
  function lineEeff(m, f) { return m.kind === 'ms' ? msEeffF(m.eeff0, m.er, m.u, m.h, f) : m.er; }
  function lineAlpha(m, f, ee) {      // Np/m
    const ad = m.kind === 'ms'
      ? (m.er / Math.sqrt(ee)) * ((ee - 1) / (m.er - 1)) * Math.PI * f / C0 * m.kd
      : Math.PI * f * Math.sqrt(m.er) / C0 * m.kd;
    return ad + m.kc * Math.sqrt(f);
  }

  /* ---------- nodal S-parameter simulator ---------- */
  // net = { n, ports:[node...], z0, els:[{t:'R'|'L'|'C'|'TL', a, b, v, q, z, th0, f0, len, m}] }, node 0 = ground
  function simulate(net, f) {
    const n = net.n, w = 2 * Math.PI * f, np = net.ports.length, z0 = net.z0;
    const Yr = new Float64Array(n * n), Yi = new Float64Array(n * n);
    const els = net.els;
    for (let k = 0; k < els.length; k++) {
      const e = els[k], a = e.a - 1, b = e.b - 1;
      let gr = 0, gi = 0;
      if (e.t === 'NP') {                    // an N-port given by its admittance matrix at f (e.g. a T-junction)
        const Y = e.yf(f), m = e.nodes.length;
        for (let i = 0; i < m; i++) { const r = e.nodes[i] - 1; if (r < 0) continue;
          for (let j = 0; j < m; j++) { const c = e.nodes[j] - 1; if (c < 0) continue; Yr[r * n + c] += Y[i][j].re; Yi[r * n + c] += Y[i][j].im; } }
        continue;
      }
      if (e.t === 'TL') {
        let th, al, Z = e.z;
        if (e.m) { const ee = lineEeff(e.m, f); th = w * Math.sqrt(ee) / C0 * e.len; al = Math.max(lineAlpha(e.m, f, ee) * e.len, 1e-7); }
        else { th = e.th0 * f / e.f0; al = 1e-7; }
        const sr = Math.sinh(al) * Math.cos(th), si = Math.cosh(al) * Math.sin(th);
        const cr = Math.cosh(al) * Math.cos(th), ci = Math.sinh(al) * Math.sin(th);
        const d = sr * sr + si * si, ir = sr / d, ii = -si / d;
        const y11r = (cr * ir - ci * ii) / Z, y11i = (cr * ii + ci * ir) / Z, y12r = -ir / Z, y12i = -ii / Z;
        if (a >= 0) { Yr[a * n + a] += y11r; Yi[a * n + a] += y11i; }
        if (b >= 0) { Yr[b * n + b] += y11r; Yi[b * n + b] += y11i; }
        if (a >= 0 && b >= 0) { Yr[a * n + b] += y12r; Yi[a * n + b] += y12i; Yr[b * n + a] += y12r; Yi[b * n + a] += y12i; }
        continue;
      }
      if (e.t === 'R') gr = 1 / e.v;
      else if (e.t === 'L') { const x = w * e.v, r = e.q ? x / e.q : 0, d = r * r + x * x; gr = r / d; gi = -x / d; }
      else { const bb = w * e.v; gr = e.q ? bb / e.q : 0; gi = bb; }
      if (a >= 0) { Yr[a * n + a] += gr; Yi[a * n + a] += gi; }
      if (b >= 0) { Yr[b * n + b] += gr; Yi[b * n + b] += gi; }
      if (a >= 0 && b >= 0) { Yr[a * n + b] -= gr; Yi[a * n + b] -= gi; Yr[b * n + a] -= gr; Yi[b * n + a] -= gi; }
    }
    for (let p = 0; p < np; p++) { const i = net.ports[p] - 1; Yr[i * n + i] += 1 / z0; }
    // solve Y X = E for unit currents at each port (Gaussian elimination, partial pivoting)
    const Br = new Float64Array(n * np), Bi = new Float64Array(n * np);
    for (let p = 0; p < np; p++) Br[(net.ports[p] - 1) * np + p] = 1;
    for (let c = 0; c < n; c++) {
      let piv = c, best = -1;
      for (let r = c; r < n; r++) { const m = Yr[r * n + c] ** 2 + Yi[r * n + c] ** 2; if (m > best) { best = m; piv = r; } }
      if (piv !== c) {
        for (let j = 0; j < n; j++) { let t = Yr[c * n + j]; Yr[c * n + j] = Yr[piv * n + j]; Yr[piv * n + j] = t; t = Yi[c * n + j]; Yi[c * n + j] = Yi[piv * n + j]; Yi[piv * n + j] = t; }
        for (let j = 0; j < np; j++) { let t = Br[c * np + j]; Br[c * np + j] = Br[piv * np + j]; Br[piv * np + j] = t; t = Bi[c * np + j]; Bi[c * np + j] = Bi[piv * np + j]; Bi[piv * np + j] = t; }
      }
      const pr = Yr[c * n + c], pi = Yi[c * n + c], pd = pr * pr + pi * pi, qr = pr / pd, qi = -pi / pd;
      for (let r = 0; r < n; r++) {
        if (r === c) continue;
        const ar = Yr[r * n + c], ai = Yi[r * n + c];
        if (ar === 0 && ai === 0) continue;
        const fr = ar * qr - ai * qi, fi = ar * qi + ai * qr;
        for (let j = c; j < n; j++) { const xr = Yr[c * n + j], xi = Yi[c * n + j]; Yr[r * n + j] -= fr * xr - fi * xi; Yi[r * n + j] -= fr * xi + fi * xr; }
        for (let j = 0; j < np; j++) { const xr = Br[c * np + j], xi = Bi[c * np + j]; Br[r * np + j] -= fr * xr - fi * xi; Bi[r * np + j] -= fr * xi + fi * xr; }
      }
    }
    const Sr = new Float64Array(np * np), Si = new Float64Array(np * np);
    for (let i = 0; i < np; i++) {
      const r = net.ports[i] - 1, pr = Yr[r * n + r], pi = Yi[r * n + r], pd = pr * pr + pi * pi;
      for (let j = 0; j < np; j++) {
        const xr = Br[r * np + j], xi = Bi[r * np + j];
        Sr[i * np + j] = 2 * (xr * pr + xi * pi) / pd / z0 - (i === j ? 1 : 0);
        Si[i * np + j] = 2 * (xi * pr - xr * pi) / pd / z0;
      }
    }
    return { re: Sr, im: Si, np };
  }
  const dB = (S, i, j) => { const k = (i - 1) * S.np + (j - 1); return 10 * Math.log10(S.re[k] ** 2 + S.im[k] ** 2 + 1e-30); };
  const ph = (S, i, j) => { const k = (i - 1) * S.np + (j - 1); return Math.atan2(S.im[k], S.re[k]) * 180 / Math.PI; };
  const wrap = d => ((d + 180) % 360 + 360) % 360 - 180;

  /* ---------- per-frequency figures for each circuit ---------- */
  // returns { s11, s22, iso, thru, coup, imb, phErr }
  // split: how many dB more output 1 (port 2) should get than output 2 (port 3); imb is the error from that
  function figures(circuit, S, split = 0) {
    if (circuit === 'wilkinson' && S.np > 3) {
      // N-way: strongest and weakest output, worst output match, worst isolation over every output pair,
      // amplitude spread and phase spread between outputs
      let hi = -1e9, lo = 1e9, s22 = -1e9, iso = -1e9, p0 = ph(S, 2, 1), pmin = 0, pmax = 0;
      for (let j = 2; j <= S.np; j++) {
        const t = dB(S, j, 1); hi = Math.max(hi, t); lo = Math.min(lo, t); s22 = Math.max(s22, dB(S, j, j));
        const dp = wrap(ph(S, j, 1) - p0); pmin = Math.min(pmin, dp); pmax = Math.max(pmax, dp);
        for (let k = j + 1; k <= S.np; k++) iso = Math.max(iso, dB(S, k, j));
      }
      return { s11: dB(S, 1, 1), s22, iso, thru: hi, coup: lo, imb: hi - lo, phErr: pmax - pmin, nway: S.np - 1 };
    }
    if (circuit === 'wilkinson') {
      const a = dB(S, 2, 1), b = dB(S, 3, 1);
      return { s11: dB(S, 1, 1), s22: Math.max(dB(S, 2, 2), dB(S, 3, 3)), iso: dB(S, 3, 2), thru: a, coup: b, imb: Math.abs(a - b - split), phErr: Math.abs(wrap(ph(S, 2, 1) - ph(S, 3, 1))) };
    }
    const a = dB(S, 2, 1), b = dB(S, 3, 1), dph = wrap(ph(S, 2, 1) - ph(S, 3, 1));
    const phErr = (circuit === 'branchline' || circuit === 'coupled') ? Math.abs(Math.abs(dph) - 90) : Math.abs(dph);
    return { s11: dB(S, 1, 1), s22: dB(S, 2, 2), iso: dB(S, 4, 1), thru: a, coup: b, imb: Math.abs(a - b - split), phErr };
  }
  // how far a single frequency point is from the spec, in dB-like units. <= 0 means it passes.
  function violation(circuit, F, spec) {
    if (F.nway) return Math.max(Math.max(F.s11, F.s22, F.iso) + spec.rl, (F.imb - spec.imb) * 6, F.phErr - spec.ph);
    if (circuit === 'wilkinson') return spec.split ? Math.max(Math.max(F.s11, F.s22, F.iso) + spec.rl, (F.imb - spec.imb) * 6) : Math.max(F.s11, F.s22, F.iso) + spec.rl;
    return Math.max(F.s11 + spec.rl, F.iso + spec.rl, (F.imb - spec.imb) * 6, (F.phErr - spec.ph));
  }
  function bandSummary(circuit, net, freqs, spec) {
    const w = { s11: -99, s22: -99, iso: -99, ilMax: 0, ilMin: 99, imb: 0, phErr: 0, viol: -99, l1: [99, 0], l2: [99, 0] };
    for (const f of freqs) {
      const F = figures(circuit, simulate(net, f), spec.split || 0);
      w.l1 = [Math.min(w.l1[0], -F.thru), Math.max(w.l1[1], -F.thru)]; w.l2 = [Math.min(w.l2[0], -F.coup), Math.max(w.l2[1], -F.coup)];
      w.s11 = Math.max(w.s11, F.s11); w.s22 = Math.max(w.s22, F.s22); w.iso = Math.max(w.iso, F.iso);
      w.ilMax = Math.max(w.ilMax, -Math.min(F.thru, F.coup)); w.ilMin = Math.min(w.ilMin, -Math.max(F.thru, F.coup));
      w.imb = Math.max(w.imb, F.imb); w.phErr = Math.max(w.phErr, F.phErr);
      w.viol = Math.max(w.viol, violation(circuit, F, spec));
    }
    w.pass = w.viol <= 0.05;
    return w;
  }
  const linspace = (a, b, n) => Array.from({ length: n }, (_, i) => a + (b - a) * i / (n - 1));

  /* ---------- differential evolution (best/1/bin with dither), steppable ---------- */
  function makeDE(cost, lo, hi, x0, opts = {}) {
    const d = lo.length, NP = opts.pop || Math.max(24, 8 * d), rnd = rng(opts.seed || 7);
    const pop = [], val = [];
    for (let i = 0; i < NP; i++) {
      const x = new Float64Array(d);
      for (let j = 0; j < d; j++) x[j] = (i === 0 && x0) ? Math.min(hi[j], Math.max(lo[j], x0[j])) : lo[j] + rnd() * (hi[j] - lo[j]);
      pop.push(x); val.push(cost(x));
    }
    let best = 0; for (let i = 1; i < NP; i++) if (val[i] < val[best]) best = i;
    return {
      get best() { return pop[best]; }, get bestVal() { return val[best]; },
      step() {
        const F = 0.5 + 0.5 * rnd(), CR = 0.8;
        for (let i = 0; i < NP; i++) {
          let a, b; do a = Math.floor(rnd() * NP); while (a === i); do b = Math.floor(rnd() * NP); while (b === i || b === a);
          const tr = new Float64Array(d), jr = Math.floor(rnd() * d);
          for (let j = 0; j < d; j++) {
            let v = (rnd() < CR || j === jr) ? pop[best][j] + F * (pop[a][j] - pop[b][j]) : pop[i][j];
            if (v < lo[j] || v > hi[j]) v = lo[j] + rnd() * (hi[j] - lo[j]);
            tr[j] = v;
          }
          const c = cost(tr);
          if (c <= val[i]) { pop[i] = tr; val[i] = c; if (c < val[best]) best = i; }
        }
      }
    };
  }
  function golden(fn, a, b, it = 60) {
    const g = (Math.sqrt(5) - 1) / 2; let c = b - g * (b - a), d = a + g * (b - a), fc = fn(c), fd = fn(d);
    for (let i = 0; i < it; i++) {
      if (fc < fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = fn(c); }
      else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = fn(d); }
    }
    return (a + b) / 2;
  }

  /* ---------- ideal prototypes (lines and resistors) ---------- */
  // Wilkinson: sections numbered from the INPUT. Z[k] line of section k, R[k] resistor at the end of section k.
  function wilkNetIdeal(Z, R, z0, f0) {
    const N = Z.length, els = [];
    for (let br = 0; br < 2; br++) for (let k = 0; k < N; k++)
      els.push({ t: 'TL', a: k === 0 ? 1 : 1 + br * N + k, b: 2 + br * N + k, z: Z[k], th0: Math.PI / 2, f0 });
    for (let k = 0; k < N; k++) els.push({ t: 'R', a: 2 + k, b: 2 + N + k, v: R[k] });
    return { n: 1 + 2 * N, ports: [1, 1 + N, 1 + 2 * N], z0, els };
  }
  const protoCache = {};
  function wilkPrototype(N, f1, f2, z0) {
    const key = N + '|' + (f2 / f1).toFixed(4);
    if (!protoCache[key]) protoCache[key] = wilkProto1(N, 1, f2 / f1, 1);
    const c = protoCache[key];
    return { Z: c.Z.map(v => v * z0), R: c.R.map(v => v * z0), f0: (f1 + f2) / 2, info: c.info };
  }
  function wilkProto1(N, f1, f2, z0) {
    const f0 = (f1 + f2) / 2, r = Math.max(f2 / f1, 1.1);
    const lo = 2 * f0 / (1 + r), hi = 2 * f0 * r / (1 + r), fs = linspace(lo, hi, 31);
    const info = { ratio: f2 / f1 };
    let Z, R;
    if (N === 1) { Z = [Math.SQRT2 * z0]; R = [2 * z0]; return { Z, R, f0, info }; }
    const zs = x => N === 2 ? [x, 2 * z0 * z0 / x] : [x, Math.SQRT2 * z0, 2 * z0 * z0 / x];
    const dummyR = new Array(N).fill(2 * z0);
    const worstS11 = x => { let w = -1e9; const net = wilkNetIdeal(zs(x), dummyR, z0, f0); for (const f of fs) w = Math.max(w, dB(simulate(net, f), 1, 1)); return w; };
    const x = golden(worstS11, Math.SQRT2 * z0 * 1.001, 1.999 * z0);
    Z = zs(x);
    if (N === 2) {
      const z1 = Z[1] / z0, z2 = Z[0] / z0;   // Cohn: subscript 1 at the outputs
      const phi = rad(90 * (1 - (1 / Math.SQRT2) * (r - 1) / (r + 1))), cot2 = 1 / Math.tan(phi) ** 2;
      const R2 = 2 * z1 * z2 / Math.sqrt((z1 + z2) * (z2 - z1 * cot2));
      const R1 = 2 * R2 * (z1 + z2) / (R2 * (z1 + z2) - 2 * z2);
      R = [R2 * z0, R1 * z0]; info.phi = phi * 180 / Math.PI; info.method = 'cohn';
    } else {
      const cost = v => { let w = -1e9; const net = wilkNetIdeal(Z, [Math.exp(v[0]), Math.exp(v[1]), Math.exp(v[2])], z0, f0); for (let i = 0; i < fs.length; i += 2) { const S = simulate(net, fs[i]); w = Math.max(w, dB(S, 2, 2), dB(S, 3, 2)); } return w; };
      const L = v => Math.log(v * z0);
      const de = makeDE(cost, [L(0.8), L(1.2), L(2)], [L(6), L(12), L(40)], [L(2), L(4), L(8)], { pop: 30, seed: 11 });
      for (let g = 0; g < 110; g++) de.step();
      R = Array.from(de.best, Math.exp); info.method = 'minimax'; info.worst = de.bestVal;
    }
    return { Z, R, f0, info };
  }


  /* ---------- branch-line prototype: N quarter-wave sections along each through line, N+1 branches ---------- */
  // Symmetry: series section k equals section N-1-k, branch j equals branch N-j, top equals bottom.
  const blGroups = N => ({ gs: k => Math.min(k, N - 1 - k), gb: j => Math.min(j, N - j), Gs: Math.ceil(N / 2), Gb: Math.floor(N / 2) + 1 });
  function blNetIdeal(Zs, Zb, N, z0, f0) {
    const g = blGroups(N), els = [], T = j => j + 1, B = j => N + 2 + j;
    for (let k = 0; k < N; k++) { els.push({ t: 'TL', a: T(k), b: T(k + 1), z: Zs[g.gs(k)], th0: Math.PI / 2, f0 }); els.push({ t: 'TL', a: B(k), b: B(k + 1), z: Zs[g.gs(k)], th0: Math.PI / 2, f0 }); }
    for (let j = 0; j <= N; j++) els.push({ t: 'TL', a: T(j), b: B(j), z: Zb[g.gb(j)], th0: Math.PI / 2, f0 });
    return { n: 2 * N + 2, ports: [T(0), T(N), B(N), B(0)], z0, els };
  }
  const blCache = {};
  function blPrototype(N, f1, f2, z0) {
    if (N === 1) return { Zs: [z0 / Math.SQRT2], Zb: [z0], info: { method: 'formula' } };
    const r = Math.max(f2 / f1, 1.15), key = N + '|' + r.toFixed(3);
    if (!blCache[key]) {
      const g = blGroups(N), fs = linspace(2 / (1 + r), 2 * r / (1 + r), 15);
      const split = x => [Array.from(x.slice(0, g.Gs), Math.exp), Array.from(x.slice(g.Gs), Math.exp)];
      const cost = x => {
        const [Zs, Zb] = split(x), net = blNetIdeal(Zs, Zb, N, 1, 1); let w = -1e9;
        for (const f of fs) { const F = figures('branchline', simulate(net, f)); w = Math.max(w, F.s11, F.iso, -40 + 36 * F.imb, -40 + 4 * F.phErr); }
        // once the band is met with margin, prefer values close to the classic design
        let pull = 0; for (let i = 0; i < x.length; i++) pull += (x[i] - lseed[i]) ** 2;
        return Math.max(w, -35) + 3 * pull;
      };
      // seeds: three-branch closed form (series Z0, branches Z0(1+√2) and Z0·√2); four-branch rough start
      const seed = N === 2 ? [1, 1 + Math.SQRT2, Math.SQRT2] : [1, 1, 2.8, 1.6], lseed = seed.map(Math.log);
      const lo = [], hi = [];
      for (let i = 0; i < g.Gs; i++) { lo.push(Math.log(0.4)); hi.push(Math.log(2.2)); }
      for (let i = 0; i < g.Gb; i++) { lo.push(Math.log(0.6)); hi.push(Math.log(3.0)); }
      const de = makeDE(cost, lo, hi, lseed, { pop: 30, seed: 21 });
      for (let i = 0; i < 130; i++) de.step();
      const [Zs, Zb] = split(de.best);
      blCache[key] = { Zs, Zb, worst: de.bestVal, closed: N === 2 && r <= 1.15 };
    }
    const c = blCache[key];
    return { Zs: c.Zs.map(v => v * z0), Zb: c.Zb.map(v => v * z0), info: { method: 'minimax', worst: c.worst } };
  }


  /* ---------- Touchstone (.sNp) reader: returns { n, z0, f:[Hz], S:[n][n][{re,im}] per frequency } ---------- */
  function parseTouchstone(text, nports) {
    const n = nports, mult = { HZ: 1, KHZ: 1e3, MHZ: 1e6, GHZ: 1e9 };
    let fm = 1e9, fmt = 'MA', z0 = 50, kind = 'S', seenOpt = false;
    const nums = [];
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.replace(/!.*/, '').trim();
      if (!line) continue;
      if (line[0] === '#') {
        if (seenOpt) continue; seenOpt = true;
        const tk = line.slice(1).trim().toUpperCase().split(/\s+/);
        for (let i = 0; i < tk.length; i++) {
          const t = tk[i];
          if (mult[t]) fm = mult[t];
          else if (t === 'RI' || t === 'MA' || t === 'DB') fmt = t;
          else if ('SYZHG'.includes(t) && t.length === 1) kind = t;
          else if (t === 'R' && tk[i + 1]) { z0 = parseFloat(tk[i + 1]); i++; }
        }
        continue;
      }
      if (line[0] === '[') throw new Error('Touchstone version 2 keywords are not supported. Export the file as Touchstone 1.1.');
      for (const t of line.split(/[\s,]+/)) { const v = parseFloat(t); if (!isNaN(v)) nums.push(v); }
    }
    if (kind !== 'S') throw new Error('The file holds ' + kind + '-parameters. Export S-parameters instead.');
    const per = 1 + 2 * n * n;
    if (nums.length < per) throw new Error('No data found. Check that the file is a ' + n + '-port Touchstone file.');
    const rows = Math.floor(nums.length / per), f = [], S = [];
    for (let r = 0; r < rows; r++) {
      const o = r * per; f.push(nums[o] * fm);
      const M = Array.from({ length: n }, () => new Array(n));
      for (let k = 0; k < n * n; k++) {
        const a = nums[o + 1 + 2 * k], b = nums[o + 2 + 2 * k];
        // 2-port files list S11 S21 S12 S22; all others row by row
        const i = n === 2 ? k % 2 : Math.floor(k / n), j = n === 2 ? Math.floor(k / 2) : k % n;
        let re, im;
        if (fmt === 'RI') { re = a; im = b; }
        else { const mag = fmt === 'DB' ? Math.pow(10, a / 20) : a, ang = b * Math.PI / 180; re = mag * Math.cos(ang); im = mag * Math.sin(ang); }
        M[i][j] = { re, im };
      }
      S.push(M);
    }
    for (let r = 1; r < f.length; r++) if (!(f[r] > f[r - 1])) throw new Error('Frequencies must increase down the file (row ' + (r + 1) + ').');
    return { n, z0, f, S };
  }

  /* ---------- E-series rounding ---------- */
  const E12 = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];
  const E24 = [1, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2, 2.2, 2.4, 2.7, 3, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1];
  const E96 = Array.from({ length: 96 }, (_, i) => Math.round(Math.pow(10, i / 96) * 100) / 100);
  const SERIES = { E12, E24, E96 };
  function roundE(v, series) {
    const tab = SERIES[series]; if (!tab || !(v > 0)) return v;
    const dec = Math.floor(Math.log10(v)), mant = v / 10 ** dec;
    let best = tab[0], bd = Infinity;
    for (const c of tab.concat([10])) { const d = Math.abs(Math.log(c / mant)); if (d < bd) { bd = d; best = c; } }
    return parseFloat((best * 10 ** dec).toPrecision(4));
  }

  /* ---------- build a design ---------- */
  // cfg = { circuit, tech:'lumped'|'ms'|'sl', f1, f2 (Hz), z0, sections, cells, sub:{er,h,t,tand,b}, parts:{lcSeries,rSeries,qL,qC}, spec }
  // returns design = { params:[{des,kind,role,count,theta}], seed:[...], proto, build(values, opts) -> net, ... }

  /* ---------- microstrip T-junction: the Qucs MTEE model (Hammerstad 1981) ----------
     Main arms a and b are in line, arm 2 is the side arm. The junction is three short microstrip lines from the
     edge of the junction to its centre (lengths W2/2 − da, W2/2 − db and max(Wa, Wb)/2 − d2), transformers of
     ratio Ta², Tb² on the main arms and a shunt susceptance Bt at the centre. Lengths in metres. */
  const ZF0 = 376.730313668;
  const cx = (re, im) => ({ re, im }), cadd = (a, b) => cx(a.re + b.re, a.im + b.im), csub = (a, b) => cx(a.re - b.re, a.im - b.im);
  const cmul = (a, b) => cx(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
  const cdiv = (a, b) => { const d = b.re * b.re + b.im * b.im; return cx((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d); };
  const csc = (a, k) => cx(a.re * k, a.im * k);
  function cinv(M) {                        // complex matrix inverse, Gauss–Jordan
    const n = M.length, A = M.map((r, i) => r.map(v => cx(v.re, v.im)).concat(Array.from({ length: n }, (_, j) => cx(i === j ? 1 : 0, 0))));
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.hypot(A[r][c].re, A[r][c].im) > Math.hypot(A[p][c].re, A[p][c].im)) p = r;
      [A[c], A[p]] = [A[p], A[c]];
      const pv = A[c][c]; for (let j = 0; j < 2 * n; j++) A[c][j] = cdiv(A[c][j], pv);
      for (let r = 0; r < n; r++) if (r !== c) { const fct = A[r][c]; for (let j = 0; j < 2 * n; j++) A[r][j] = csub(A[r][j], cmul(fct, A[c][j])); }
    }
    return A.map(r => r.slice(n));
  }
  const cmm = (A, B) => A.map((r, i) => B[0].map((_, j) => r.reduce((s2, v, k) => cadd(s2, cmul(v, B[k][j])), cx(0, 0))));
  function msLineAt(W, sub, f) { const an = msAnalyze(W, sub.h, sub.t, sub.er), m = lineModel(Object.assign({ kind: 'ms' }, sub), W, an.z0, an.eeff), ee = lineEeff(m, f); return { Z: an.z0, ee, m }; }
  function teeParams(sub, Wa, Wb, W2, f) {   // widths in mm
    const h = sub.h * 1e-3, er = sub.er, A = msLineAt(Wa, sub, f), B = msLineAt(Wb, sub, f), S2 = msLineAt(W2, sub, f);
    const Zla = A.Z, Zlb = B.Z, Zl2 = S2.Z, Era = A.ee, Erb = B.ee, Er2 = S2.ee;
    const Da = ZF0 / Zla * h / Math.sqrt(Era), Db = ZF0 / Zlb * h / Math.sqrt(Erb), D2 = ZF0 / Zl2 * h / Math.sqrt(Er2);
    const fpa = 0.4e6 * Zla / h, fpb = 0.4e6 * Zlb / h, lda = C0 / Math.sqrt(Era) / f, ldb = C0 / Math.sqrt(Erb) / f;
    const da = 0.055 * D2 * Zla / Zl2 * (1 - 2 * Zla / Zl2 * (f / fpa) ** 2), db = 0.055 * D2 * Zlb / Zl2 * (1 - 2 * Zlb / Zl2 * (f / fpb) ** 2);
    const r = Math.sqrt(Zla * Zlb) / Zl2, q = f * f / fpa / fpb;
    const d2 = Math.sqrt(Da * Db) * (0.5 - r * (0.05 + 0.7 * Math.exp(-1.6 * r) + 0.25 * r * q - 0.17 * Math.log(r)));
    const Ta2 = Math.max(1 - Math.PI * (f / fpa) ** 2 * ((Zla / Zl2) ** 2 / 12 + (0.5 - d2 / Da) ** 2), 1e-30);
    const Tb2 = Math.max(1 - Math.PI * (f / fpb) ** 2 * ((Zlb / Zl2) ** 2 / 12 + (0.5 - d2 / Db) ** 2), 1e-30);
    const Bt = 5.5 * (er + 2) / er * 0.5 * (da * Da / (Ta2 * lda) + db * Db / (Tb2 * ldb)) / (D2 * Zl2) * (1 + 0.9 * Math.log(r) + 4.5 * r * q - 4.4 * Math.exp(-1.3 * r) - 20 * (Zl2 / ZF0) ** 2);
    const W2m = W2 * 1e-3, Wmax = Math.max(Wa, Wb) * 1e-3;
    return { da, db, d2, Ta2, Tb2, Bt, La: 0.5 * W2m - da, Lb: 0.5 * W2m - db, L2: 0.5 * Wmax - d2, lines: [A, B, S2] };
  }
  // 3×3 admittance matrix of the junction with its three short lines, ports at the junction edges
  function teeY(sub, Wa, Wb, W2, f, z0) {
    const T = teeParams(sub, Wa, Wb, W2, f), bz = T.Bt * z0, ta = Math.sqrt(T.Ta2), tb = Math.sqrt(T.Tb2);
    const n1 = cmul(cx(T.Ta2, 0), cx(1 + 1 / T.Tb2, bz)), n2 = cmul(cx(T.Tb2, 0), cx(1 + 1 / T.Ta2, bz)), n3 = cx(1 / T.Ta2 + 1 / T.Tb2, bz);
    const one = cx(1, 0), s11 = cdiv(csub(one, n1), cadd(one, n1)), s22 = cdiv(csub(one, n2), cadd(one, n2)), s33 = cdiv(csub(one, n3), cadd(one, n3));
    const s13 = cdiv(cx(2 * ta, 0), cadd(one, n1)), s23 = cdiv(cx(2 * tb, 0), cadd(one, n2));
    const s12 = cdiv(cx(2, 0), cadd(cmul(cx(ta * tb, 0), cx(1, bz)), cx(ta / tb + tb / ta, 0)));
    const Sc = [[s11, s12, s13], [s12, s22, s23], [s13, s23, s33]];
    // the short lines: S of a line of impedance Z, length l (may be negative) in a z0 system
    const ls = [T.La, T.Lb, T.L2].map((l, k) => {
      const L = T.lines[k], beta = 2 * Math.PI * f * Math.sqrt(L.ee) / C0, alpha = lineAlpha(L.m, f, L.ee), g = cx(alpha * l, beta * l);
      const ch = cx(Math.cosh(g.re) * Math.cos(g.im), Math.sinh(g.re) * Math.sin(g.im)), sh = cx(Math.sinh(g.re) * Math.cos(g.im), Math.cosh(g.re) * Math.sin(g.im));
      const Z = L.Z, Ds = cadd(csc(ch, 2 * Z * z0), csc(sh, Z * Z + z0 * z0));
      return { s11: cdiv(csc(sh, Z * Z - z0 * z0), Ds), s21: cdiv(cx(2 * Z * z0, 0), Ds) };
    });
    // outer ports through the lines: S' = A + B·Sc·(I − D·Sc)⁻¹·C with A = D = diag(s11), B = C = diag(s21)
    const I = [0, 1, 2].map(i => [0, 1, 2].map(j => cx(i === j ? 1 : 0, 0))), D = I.map((r, i) => r.map((v, j) => i === j ? ls[i].s11 : cx(0, 0)));
    const inner = cinv(I.map((r, i) => r.map((v, j) => csub(v, cmul(D[i][i], Sc[i][j])))));
    const M = cmm(Sc, inner), Sp = M.map((r, i) => r.map((v, j) => { const t = cmul(cmul(ls[i].s21, v), ls[j].s21); return i === j ? cadd(ls[i].s11, t) : t; }));
    // Y = (I − S')(I + S')⁻¹ / z0
    const ImS = I.map((r, i) => r.map((v, j) => csub(v, Sp[i][j]))), IpS = I.map((r, i) => r.map((v, j) => cadd(v, Sp[i][j])));
    return cmm(ImS, cinv(IpS)).map(r => r.map(v => csc(v, 1 / z0)));
  }
  /* Put T-junctions into a board netlist. A spec names the junction node, its two in-line (main) arms and its
     side arm; an arm is a line element, or 'rest' for whatever else meets there (a port, a resistor, a link).
     ref 'center': the lines were drawn to the junction centre, so each loses the half-width that the junction
     now covers. ref 'edge': the lines were drawn from the junction edge (Wilkinson arms off the feed line). */
  function addJunctions(net, specs, sub, wRest) {
    const els = net.els.map(e => Object.assign({}, e)); let n = net.n;
    specs.forEach(sp => {
      const arms = [sp.main[0], sp.main[1], sp.side], keep = arms.indexOf('rest') >= 0 ? arms.indexOf('rest') : 2;
      const W = arms.map(a => a === 'rest' ? wRest : els[a].m.W), half = [W[2] / 2, W[2] / 2, Math.max(W[0], W[1]) / 2];
      const term = arms.map((a, k) => {
        if (k === keep) return sp.node;
        const e = els[a], t = ++n;
        if (e.a === sp.node) e.a = t; else e.b = t;
        if (sp.ref === 'center') e.len -= half[k] * 1e-3;
        return t;
      });
      if (keep === 2 && arms[2] !== 'rest' && sp.ref === 'center') els[arms[2]].len -= half[2] * 1e-3;
      els.push({ t: 'NP', kind: 'tee', nodes: term, W, keep, armEls: arms.map(x => x === 'rest' ? null : els[x]), yf: f => teeY(sub, W[0], W[1], W[2], f, net.z0) });
    });
    return { n, ports: net.ports, z0: net.z0, els };
  }
  // how much longer each line should be so it keeps its electrical length once the junctions are in (metres)
  function junctionCorrection(els, specs, sub, wRest, f0, nParams) {
    const ex = els.map(() => 0);
    specs.forEach(sp => {
      const arms = [sp.main[0], sp.main[1], sp.side], W = arms.map(a => a === 'rest' ? wRest : els[a].m.W);
      const T = teeParams(sub, W[0], W[1], W[2], f0), d = [T.da, T.db, T.d2], half = [W[2] / 2, W[2] / 2, Math.max(W[0], W[1]) / 2];
      arms.forEach((a, k) => { if (a !== 'rest') ex[a] += (sp.ref === 'edge' ? half[k] * 1e-3 : 0) - d[k]; });
    });
    const sum = new Array(nParams).fill(0), cnt = new Array(nParams).fill(0);
    els.forEach((e, k) => { if (e.t === 'TL' && e.p != null) { sum[e.p] += ex[k]; cnt[e.p]++; } });
    return sum.map((v, i) => cnt[i] ? -v / cnt[i] : 0);
  }

  /* ---------- coupled lines (4-port) ---------- */
  // Ports in order [a1, a2, b1, b2]: line A runs a1→a2, line B runs b1→b2 beside it.
  // Even and odd modes are two separate lines (impedance Z, loss α Np, phase β rad over the length);
  // the 4-port is their average (same line) and half-difference (other line).
  function modeY(Z, al, be) {   // 2-port Y of one mode: Y11 = coth(γl)/Z, Y12 = −csch(γl)/Z
    const sh = cx(Math.sinh(al) * Math.cos(be), Math.cosh(al) * Math.sin(be)), ch = cx(Math.cosh(al) * Math.cos(be), Math.sinh(al) * Math.sin(be));
    const y12 = cdiv(cx(-1 / Z, 0), sh);
    return { y11: cdiv(csc(ch, 1 / Z), sh), y12 };
  }
  function clY(Ze, Zo, ae, be, ao, bo) {
    const E = modeY(Ze, ae, be), O = modeY(Zo, ao, bo);
    const s11 = csc(cadd(E.y11, O.y11), 0.5), s12 = csc(cadd(E.y12, O.y12), 0.5), d11 = csc(csub(E.y11, O.y11), 0.5), d12 = csc(csub(E.y12, O.y12), 0.5);
    return [[s11, s12, d11, d12], [s12, s11, d12, d11], [d11, d12, s11, s12], [d12, d11, s12, s11]];
  }
  // mode data of a physical coupled pair at f (Hz): microstrip (Kirschning–Jansen) or stripline (Cohn), via the TL models
  const TLlib = () => (typeof TL !== 'undefined' ? TL : require('./tl.js'));
  function clModes(tech, sub, W, S, f) {
    const p = { W, S, h: tech === 'ms' ? sub.h : sub.b, t: sub.t, er: sub.er, tand: sub.tand, rho: RHO_CU, rough: 0, L: 1, f: f / 1e9 };
    const r = TLlib().analyze(tech === 'ms' ? 'cms' : 'csl', p);
    // losses come back in dB for 1 mm
    return { Ze: r.Ze, Zo: r.Zo, eeE: r.eeE, eeO: r.eeO, aE: (r.condE + r.dielE) / 8.686 * 1e3, aO: (r.condO + r.dielO) / 8.686 * 1e3 };   // α in Np/m
  }
  // ideal TEM section (coupling k, impedance z0, θ0 at f0) or a physical one ({tech, sub, W, S, len m})
  function clElement(nodes, spec) {
    if (spec.ideal) {
      const { k, z0, th0, f0 } = spec, Ze = z0 * Math.sqrt((1 + k) / (1 - k)), Zo = z0 * Math.sqrt((1 - k) / (1 + k));
      return { t: 'NP', kind: 'cl', nodes, spec, yf: f => { const b = th0 * f / f0; return clY(Ze, Zo, 1e-7, b, 1e-7, b); } };
    }
    const cache = new Map();
    return { t: 'NP', kind: 'cl', nodes, spec, yf: f => {
      let m = cache.get(f); if (!m) { m = clModes(spec.tech, spec.sub, spec.W, spec.S, f); cache.set(f, m); }
      const k0 = 2 * Math.PI * f / C0, L = spec.len;
      return clY(m.Ze, m.Zo, Math.max(m.aE * L, 1e-7), k0 * Math.sqrt(m.eeE) * L, Math.max(m.aO * L, 1e-7), k0 * Math.sqrt(m.eeO) * L);
    } };
  }
  // ideal tandem of N equal sections: S-parameters at f (ports in, through, coupled, isolated)
  function tandemNet(N, k, z0, f0) {
    const els = [];
    for (let s = 0; s < N; s++) els.push(clElement(clNodes(s, N), { ideal: true, k, z0, th0: Math.PI / 2, f0 }));
    return { n: 4 * N - 2 * (N - 1), ports: clPorts(N), z0, els };
  }
  // node numbers: section s has a1, a2, b1, b2. Section s's a2 is section s+1's a1, its b1 is section s+1's b2.
  // ports: 1 = first a1 (input), 2 = last a2 (through), 3 = last b1 (coupled), 4 = first b2 (isolated)
  function clNodes(s, N) {
    // nodes 1..4 are the ports; inner joints numbered after them
    const a1 = s === 0 ? 1 : 4 + 2 * (s - 1) + 1, b2 = s === 0 ? 4 : 4 + 2 * (s - 1) + 2;
    const a2 = s === N - 1 ? 2 : 4 + 2 * s + 1, b1 = s === N - 1 ? 3 : 4 + 2 * s + 2;
    return [a1, a2, b1, b2];
  }
  const clPorts = () => [1, 2, 3, 4];

  function makeDesign(cfg) {
    const { circuit, z0 } = cfg, f0 = (cfg.f1 + cfg.f2) / 2, w0 = 2 * Math.PI * f0;
    const lumped = cfg.tech === 'lumped', m = lumped ? (cfg.cells || 1) : 1, thc = rad(90 / m);
    const cellL = Z => Z * Math.sin(thc) / w0, cellC = Z => Math.tan(thc / 2) / (w0 * Z);
    const params = [], seed = [];
    const P = (des, kind, role, count, val, extra) => { params.push(Object.assign({ des, kind, role, count }, extra)); seed.push(val); return params.length - 1; };
    const d = { cfg, circuit, f0, w0, m, lumped, params, seed, lines: null };
    const cut = Math.sqrt(2 / (Math.sin(thc) * Math.tan(thc / 2)));
    d.cutoff = lumped ? f0 * cut : null;

    let structure;   // function(values, add) placing elements; add.L/C/R/TL(a,b,paramIndex,theta)
    const split = cfg.split || 0; d.split = split; d.unequal = Math.abs(split) > 1e-9;
    if (circuit === 'wilkinson' && (cfg.ways || 2) > 2) {
      const W = cfg.ways, topo = cfg.topo === 'tree' ? 'tree' : 'star';
      d.ways = W; d.topo = topo; d.split = 0; d.unequal = false;
      // drawing plan shared by the page schematic and the Qucs-S export (Qucs grid units)
      const SPr = lumped ? 340 : 240, Sx = lumped ? 200 : 220, JOG = lumped ? 80 : 40, x0 = 200, r10 = v => Math.round(v / 10) * 10;
      const sch = d.sch = { pos: {}, portDir: {}, shunt: {}, rowFirst: {}, jog: {}, jogLen: JOG, names: {} };
      if (topo === 'star') {
        // Wilkinson's original N-way: N quarter-wave arms of Z0·√N, each output tied to one centre point by Z0
        const Z = z0 * Math.sqrt(W); d.N = 1; d.proto = { Z, R: z0, ways: W }; d.zlist = [[Z, 'each arm']];
        const out = j => 2 + j * m + m - 1, centre = 2 + W * m;
        d.n = centre; d.ports = [1].concat(Array.from({ length: W }, (_, j) => out(j)));
        const iR = () => P('R1', 'R', 'Isolation resistor from each output to the common centre point', W, z0);
        if (lumped) {
          const iL = P('L1', 'L', 'Series inductor in each arm', W * m, cellL(Z)), iC0 = P('C0', 'C', 'Shunt capacitor at the input', 1, W * cellC(Z));
          const iC1 = P('C1', 'C', 'Shunt capacitor at each output', W, cellC(Z)), iCm = m > 1 ? P('C2', 'C', 'Shunt capacitor between the inductors of each arm', W * (m - 1), 2 * cellC(Z)) : -1, iRr = iR();
          structure = add => {
            add.C(1, 0, iC0);
            for (let j = 0; j < W; j++) { let prev = 1; for (let c = 0; c < m; c++) { const nd = 2 + j * m + c; add.L(prev, nd, iL); add.C(nd, 0, c === m - 1 ? iC1 : iCm); prev = nd; } add.R(out(j), centre, iRr); }
          };
        } else {
          const iZ = P('TL1', 'Z', 'Quarter-wave arm to each output', W, Z, { theta: 90 }), iRr = iR();
          structure = add => { for (let j = 0; j < W; j++) { add.TL(1, out(j), iZ, 90); add.R(out(j), centre, iRr); } };
        }
        const ys = Array.from({ length: W }, (_, j) => 200 + j * SPr), ym = r10((ys[0] + ys[W - 1]) / 2), x1 = x0 + JOG + m * Sx, xc = x1 + 160;
        sch.pos[1] = [x0, ym]; sch.portDir[1] = 'L'; sch.shunt[1] = ['U', 'D']; sch.jog[1] = true;
        for (let j = 0; j < W; j++) for (let c = 0; c < m; c++) { const nd = 2 + j * m + c; sch.pos[nd] = [x0 + JOG + (c + 1) * Sx, ys[j]]; sch.shunt[nd] = c === m - 1 ? ['U'] : ['U', 'D']; }
        for (let j = 0; j < W; j++) sch.portDir[out(j)] = 'D';
        sch.pos[centre] = [xc, ys[0]]; sch.rowFirst[centre] = true;
      } else {
        // tree of 2-way Wilkinsons. Each stage splits n outputs into ceil(n/2) + floor(n/2); an uneven stage
        // uses the unequal-split design. Short paths get a Z0 phase-matching line so all outputs arrive in phase.
        const stages = [], leaves = [];
        const mk = (n, depth) => {
          const big = Math.ceil(n / 2), small = n - big, sdb = big === small ? 0 : 10 * Math.log10(big / small);
          const ccfg = Object.assign({}, cfg, { ways: 2, split: sdb, sections: sdb ? 1 : cfg.sections, spec: Object.assign({}, cfg.spec, { split: sdb }) });
          const st = { n, big, small, sdb, depth, child: makeDesign(ccfg), kids: [] };
          st.delay = sdb ? 180 : 90 * st.child.N;                   // degrees at f0 through each branch
          stages.push(st);
          st.kids = [big, small].map(k => k > 1 ? mk(k, depth + 1) : null);
          return st;
        };
        const root = mk(W, 0);
        // names in breadth-first order: A is the input stage
        const bfs = [root]; for (let i = 0; i < bfs.length; i++) bfs[i].kids.forEach(k => k && bfs.push(k));
        bfs.forEach((st, i) => { st.name = String.fromCharCode(65 + i); });
        // parameters of every stage, prefixed with the stage letter
        const lc = t => t.charAt(0).toLowerCase() + t.slice(1);
        bfs.forEach(st => {
          st.off = params.length;
          const what = st.sdb ? `splits ${st.n} outputs ${st.big} + ${st.small}, ${num2(st.sdb)} dB unequal` : `splits ${st.n} outputs ${st.big} + ${st.small}`;
          st.desc = what;
          st.child.params.forEach((p, i) => P(`${st.name}.${p.des}`, p.kind, `Stage ${st.name} (${what}): ${lc(p.role)}`, p.count, st.child.seed[i], p.theta ? { theta: p.theta } : undefined));
        });
        // node numbering, depth first: stage input given, then its inner nodes, then its two outputs
        let next = 2;
        const place = (st, inNode) => {
          const c = st.child, map = { 0: 0, 1: inNode };
          for (let k = 2; k <= c.n; k++) if (!c.ports.includes(k)) map[k] = next++;
          st.outs = [];
          [1, 2].forEach(b => { const g = next++; map[c.ports[b]] = g; st.outs.push(g); });
          st.map = map;
          st.kids.forEach((k, b) => { if (k) place(k, st.outs[b]); else leaves.push({ st, b, node: st.outs[b] }); });
        };
        place(root, 1);
        // each stage's input split, for the T-junction model: the node and the parameters of its first two arms
        d.treeIn = bfs.map(st => { const c = st.child, nm = c.wlab ? [c.wlab.L[0][0], c.wlab.L[1][0]] : ['TL1']; return { node: st.map[1], params: [...new Set(nm.map(x => st.off + c.params.findIndex(p => p.des === x)))] }; });
        // phase of each leaf at f0 and the line that brings it up to the slowest path
        const phase = (st, b) => { let p = st.delay; for (let s2 = st; s2.parent; s2 = s2.parent) p += s2.parent.delay; return p; };
        bfs.forEach(st => st.kids.forEach(k => { if (k) k.parent = st; }));
        leaves.forEach(L => { L.ph = phase(L.st, L.b); });
        const maxPh = Math.max(...leaves.map(L => L.ph));
        leaves.forEach((L, i) => { L.extra = maxPh - L.ph; L.idx = i; });
        const dl = leaves.filter(L => L.extra > 0);
        let iLD = -1, iCD1 = -1, iCD2 = -1; const iTD = {};
        if (dl.length) {
          if (lumped) {
            const cells = dl.reduce((a, L) => a + L.extra / 90 * m, 0), inner = dl.reduce((a, L) => a + L.extra / 90 * m - 1, 0);
            iLD = P('PM.L1', 'L', 'Phase-matching line (Z₀ π-cells): series inductor', cells, cellL(z0));
            iCD1 = P('PM.C1', 'C', 'Phase-matching line: shunt capacitor at each end', 2 * dl.length, cellC(z0));
            if (inner > 0) iCD2 = P('PM.C2', 'C', 'Phase-matching line: shunt capacitor between its inductors', inner, 2 * cellC(z0));
          } else [...new Set(dl.map(L => L.extra))].sort((a, b) => a - b).forEach((x, k) => {
            const outs = dl.filter(L => L.extra === x).map(L => L.idx + 1);
            iTD[x] = P(`PM.TL${k + 1}`, 'Z', `Phase-matching line, ${x}° of Z₀, before output${outs.length > 1 ? 's' : ''} ${outs.join(', ')}`, outs.length, z0, { theta: x });
          });
        }
        leaves.forEach(L => {
          if (!L.extra) { L.port = L.node; return; }
          if (lumped) { const nc = L.extra / 90 * m; L.chain = []; for (let q = 0; q < nc; q++) L.chain.push(next++); L.port = L.chain[nc - 1]; }
          else L.port = next++;
        });
        d.n = next - 1; d.ports = [1].concat(leaves.map(L => L.port));
        d.N = cfg.sections || 1; d.stages = bfs.map(st => ({ name: st.name, n: st.n, big: st.big, small: st.small, sdb: st.sdb, N: st.child.N, proto: st.child.proto, delay: st.delay, wlab: st.child.wlab || null, rAfter: st.child.rAfter || null, kids: st.kids.map(k => k ? k.name : null) }));
        d.leafOf = leaves.map(L => ({ stage: L.st.name, b: L.b, extra: L.extra }));
        d.delays = leaves.map(L => L.extra);
        d.proto = { ways: W, stages: d.stages };
        d.zlist = [];
        bfs.forEach(st => { const p = st.child.proto; (st.sdb ? [[p.Z02, 'arm to the bigger side'], [p.Zt2, 'its transformer'], [p.Z03, 'arm to the smaller side'], [p.Zt3, 'its transformer']] : p.Z.map((z, k) => [z, p.Z.length > 1 ? `section ${k + 1}` : 'each arm'])).forEach(([z, w]) => d.zlist.push([z, `stage ${st.name}, ${w}`])); });
        if (dl.length) d.zlist.push([z0, 'phase-matching lines']);
        structure = add => {
          bfs.forEach(st => {
            const M = x => st.map[x], o = st.off;
            st.child.structure({ L: (a, b, i) => add.L(M(a), M(b), o + i), C: (a, b, i) => add.C(M(a), M(b), o + i), R: (a, b, i) => add.R(M(a), M(b), o + i), TL: (a, b, i, th) => add.TL(M(a), M(b), o + i, th) });
          });
          leaves.forEach(L => {
            if (!L.extra) return;
            if (!lumped) { add.TL(L.node, L.port, iTD[L.extra], L.extra); return; }
            add.C(L.node, 0, iCD1); let prev = L.node;
            L.chain.forEach((nd, q) => { add.L(prev, nd, iLD); add.C(nd, 0, q === L.chain.length - 1 ? iCD1 : iCD2); prev = nd; });
          });
        };
        // drawing plan: leaves on rows, each stage centred between its two branches
        leaves.forEach((L, i) => { L.y = 200 + i * SPr; });
        const yOf = (st, b) => st.kids[b] ? st.kids[b].yin : leaves.find(L => L.st === st && L.b === b).y;
        const setY = st => { st.kids.forEach(k => k && setY(k)); st.yin = r10((yOf(st, 0) + yOf(st, 1)) / 2); };
        setY(root);
        const setX = (st, xs) => {
          const c = st.child, N = c.N, M = st.map;
          sch.pos[M[1]] = [xs, st.yin]; sch.jog[M[1]] = true; if (!sch.shunt[M[1]]) sch.shunt[M[1]] = ['U', 'D'];
          for (let br = 0; br < 2; br++) for (let k = 0; k < N; k++) for (let cc = 0; cc < m; cc++) {
            const ln = 2 + br * N * m + k * m + cc; sch.pos[M[ln]] = [xs + JOG + (k * m + cc + 1) * Sx, yOf(st, br)]; sch.shunt[M[ln]] = br ? ['D', 'U'] : ['U', 'D'];
          }
          const xe = xs + JOG + N * m * Sx;
          st.kids.forEach(k => k && setX(k, xe));
          st.xe = xe;
        };
        setX(root, x0);
        sch.portDir[1] = 'L';
        leaves.forEach(L => {
          sch.shunt[L.node] = ['U', 'D'];
          if (L.extra) {
            const xe = L.st.xe;
            if (lumped) L.chain.forEach((nd, q) => { sch.pos[nd] = [xe + 80 + (q + 1) * Sx, L.y]; sch.shunt[nd] = ['U', 'D']; });
            else sch.pos[L.port] = [xe + Sx * L.extra / 90, L.y];
          }
          sch.portDir[L.port] = 'R';
        });
      }
      d.portNames = ['Input'].concat(Array.from({ length: W }, (_, j) => 'Output ' + (j + 1)));
    } else if (circuit === 'wilkinson' && d.unequal) {
      // Pozar: K² = P3/P2; output 1 is port 2. Arms Z02, Z03; resistor R; outputs see Z0·K and Z0/K, so
      // quarter-wave transformers √(Z0·K·Z0) and √(Z0/K·Z0) bring them back to Z0.
      const K2 = Math.pow(10, -split / 10), K = Math.sqrt(K2);
      const Z03 = z0 * Math.sqrt((1 + K2) / (K * K2)), Z02 = K2 * Z03, R = z0 * (K + 1 / K), Zt2 = z0 * Math.sqrt(K), Zt3 = z0 / Math.sqrt(K);
      d.proto = { Z02, Z03, R, Zt2, Zt3, K, f0 }; d.N = 2; d.wlab = { L: [[], []], C: [[], []], Cm: [[], []] };
      const Zb = [[Z02, Zt2], [Z03, Zt3]], nm = [['arm to output 1', 'transformer at output 1'], ['arm to output 2', 'transformer at output 2']];
      const N = 2, node = (br, k, c) => 2 + br * N * m + k * m + c;
      d.n = 1 + 2 * N * m; d.ports = [1, node(0, N - 1, m - 1), node(1, N - 1, m - 1)];
      if (lumped) {
        const iL = [[], []], iC = [[], []], iCi = [[], []];
        let li = 0, ci = 0;
        for (let br = 0; br < 2; br++) for (let k = 0; k < 2; k++) { iL[br].push(P(`L${++li}`, 'L', `Series inductor, ${nm[br][k]}`, m, cellL(Zb[br][k]))); d.wlab.L[br].push(`L${li}`); }
        const iC0 = P('C0', 'C', 'Shunt capacitor at the input', 1, cellC(Z02) + cellC(Z03));
        for (let br = 0; br < 2; br++) for (let k = 0; k < 2; k++) { iC[br].push(P(`C${++ci}`, 'C', k === 0 ? `Shunt capacitor after the ${nm[br][0]}` : `Shunt capacitor at output ${br + 1}`, 1, cellC(Zb[br][k]) + (k === 0 ? cellC(Zb[br][1]) : 0))); d.wlab.C[br].push(`C${ci}`); }
        if (m > 1) for (let br = 0; br < 2; br++) for (let k = 0; k < 2; k++) { iCi[br].push(P(`C${++ci}`, 'C', `Shunt capacitor between the inductors of the ${nm[br][k]}`, m - 1, 2 * cellC(Zb[br][k]))); d.wlab.Cm[br].push(`C${ci}`); }
        const iR = P('R1', 'R', 'Isolation resistor between the two arms', 1, R);
        structure = add => {
          add.C(1, 0, iC0);
          for (let br = 0; br < 2; br++) { let prev = 1; for (let k = 0; k < N; k++) for (let c = 0; c < m; c++) { const nd = node(br, k, c); add.L(prev, nd, iL[br][k]); add.C(nd, 0, c === m - 1 ? iC[br][k] : iCi[br][k]); prev = nd; } }
          add.R(node(0, 0, m - 1), node(1, 0, m - 1), iR);
        };
      } else {
        const iZ = [[], []]; let ti = 0;
        for (let br = 0; br < 2; br++) for (let k = 0; k < 2; k++) { iZ[br].push(P(`TL${++ti}`, 'Z', `Quarter-wave, ${nm[br][k]}`, 1, Zb[br][k], { theta: 90 })); d.wlab.L[br].push(`TL${ti}`); }
        const iR = P('R1', 'R', 'Isolation resistor between the two arms', 1, R);
        structure = add => {
          for (let br = 0; br < 2; br++) for (let k = 0; k < N; k++) add.TL(k === 0 ? 1 : node(br, k - 1, 0), node(br, k, 0), iZ[br][k], 90);
          add.R(node(0, 0, 0), node(1, 0, 0), iR);
        };
      }
      d.rAfter = [true, false];
      d.portNames = ['Input', 'Output 1', 'Output 2'];
    } else if (circuit === 'wilkinson') {
      const N = cfg.sections || 1, proto = wilkPrototype(N, cfg.f1, cfg.f2, z0); d.proto = proto; d.N = N;
      const pos = k => N === 1 ? '' : (k === 0 ? ', section 1 (input side)' : k === N - 1 ? `, section ${N} (output side)` : `, section ${k + 1}`);
      const rpos = k => N === 1 ? 'across the two outputs' : k === N - 1 ? 'across the two outputs' : `across the branches after section ${k + 1}`;
      if (lumped) {
        const iL = [], iC = [], iCi = [], iR = [];
        for (let k = 0; k < N; k++) iL.push(P(`L${k + 1}`, 'L', 'Series inductor' + pos(k), 2 * m, cellL(proto.Z[k])));
        iC.push(P('C0', 'C', 'Shunt capacitor at the input', 1, 2 * cellC(proto.Z[0])));
        for (let k = 0; k < N; k++) iC.push(P(`C${k + 1}`, 'C', k === N - 1 ? 'Shunt capacitor at each output' : `Shunt capacitor after section ${k + 1}`, 2,
          cellC(proto.Z[k]) + (k < N - 1 ? cellC(proto.Z[k + 1]) : 0)));
        if (m > 1) for (let k = 0; k < N; k++) iCi.push(P(`C${k + 1}m`, 'C', `Shunt capacitor between the ${m} inductors of section ${k + 1}`, 2 * (m - 1), 2 * cellC(proto.Z[k])));
        for (let k = 0; k < N; k++) iR.push(P(`R${k + 1}`, 'R', 'Isolation resistor ' + rpos(k), 1, proto.R[k]));
        const node = (br, k, c) => 2 + br * N * m + k * m + c;   // end of cell c of section k
        d.n = 1 + 2 * N * m; d.ports = [1, node(0, N - 1, m - 1), node(1, N - 1, m - 1)];
        structure = add => {
          add.C(1, 0, iC[0]);
          for (let br = 0; br < 2; br++) { let prev = 1; for (let k = 0; k < N; k++) for (let c = 0; c < m; c++) { const nd = node(br, k, c); add.L(prev, nd, iL[k]); add.C(nd, 0, c === m - 1 ? iC[k + 1] : iCi[k]); prev = nd; } }
          for (let k = 0; k < N; k++) add.R(node(0, k, m - 1), node(1, k, m - 1), iR[k]);
        };
      } else {
        const iZ = [], iR = [];
        for (let k = 0; k < N; k++) iZ.push(P(`TL${k + 1}`, 'Z', 'Quarter-wave line' + pos(k), 2, proto.Z[k], { theta: 90 }));
        for (let k = 0; k < N; k++) iR.push(P(`R${k + 1}`, 'R', 'Isolation resistor ' + rpos(k), 1, proto.R[k]));
        d.n = 1 + 2 * N; d.ports = [1, 1 + N, 1 + 2 * N];
        structure = add => {
          for (let br = 0; br < 2; br++) for (let k = 0; k < N; k++) add.TL(k === 0 ? 1 : 1 + br * N + k, 2 + br * N + k, iZ[k], 90);
          for (let k = 0; k < N; k++) add.R(2 + k, 2 + N + k, iR[k]);
        };
      }
      d.portNames = ['Input', 'Output 1', 'Output 2'];
    } else if (circuit === 'branchline') {
      const N = d.unequal ? 1 : (cfg.sections || 1), g = blGroups(N);
      let proto = blPrototype(N, cfg.f1, cfg.f2, z0);
      if (d.unequal) { const c = Math.sqrt(1 / (1 + Math.pow(10, split / 10))), Za = z0 * Math.sqrt(1 - c * c); proto = { Zs: [Za], Zb: [Za / c], info: { method: 'formula' }, c }; }
      d.proto = Object.assign({ f0, N }, proto); d.N = N;
      if (N === 1) { d.proto.Za = proto.Zs[0]; d.proto.Zb = proto.Zb[0]; }
      const T = j => j + 1, B = j => N + 2 + j;
      const sName = k => N === 1 ? 'through arms (ports 1-2 and 4-3)' : (2 * k === N - 1 ? `through-line section ${k + 1} (middle), top and bottom` : `through-line sections ${k + 1} and ${N - k}, top and bottom`);
      const bName = j => N === 1 ? 'branch arms (ports 1-4 and 2-3)' : (2 * j === N ? `branch ${j + 1} (middle)` : `branches ${j + 1} and ${N + 1 - j}`);
      const sCount = k => (2 * k === N - 1 ? 1 : 2) * 2, bCount = j => (2 * j === N ? 1 : 2);
      if (lumped) {
        const iLs = [], iLb = [], iCn = [], iCs = [], iCb = [];
        for (let k = 0; k < g.Gs; k++) iLs.push(P(`L${k + 1}`, 'L', 'Series inductor, ' + sName(k), sCount(k) * m, cellL(proto.Zs[k])));
        for (let j = 0; j < g.Gb; j++) iLb.push(P(`L${g.Gs + j + 1}`, 'L', 'Series inductor, ' + bName(j), bCount(j) * m, cellL(proto.Zb[j])));
        for (let j = 0; j < g.Gb; j++) {
          const v = cellC(proto.Zb[j]) + (j > 0 ? cellC(proto.Zs[g.gs(j - 1)]) : 0) + (j < N ? cellC(proto.Zs[g.gs(j)]) : 0);
          iCn.push(P(`C${j + 1}`, 'C', N === 1 ? 'Shunt capacitor at each of the four corners' : `Shunt capacitor where ${2 * j === N ? `branch ${j + 1}` : `branches ${j + 1} and ${N + 1 - j}`} meet the through lines`, bCount(j) * 2, v));
        }
        if (m > 1) {
          for (let k = 0; k < g.Gs; k++) iCs.push(P(`C${g.Gb + k + 1}`, 'C', 'Shunt capacitor between the inductors of ' + sName(k), sCount(k) * (m - 1), 2 * cellC(proto.Zs[k])));
          for (let j = 0; j < g.Gb; j++) iCb.push(P(`C${g.Gb + g.Gs + j + 1}`, 'C', 'Shunt capacitor between the inductors of ' + bName(j), bCount(j) * (m - 1), 2 * cellC(proto.Zb[j])));
        }
        d.n = 2 * N + 2 + (3 * N + 1) * (m - 1); d.ports = [T(0), T(N), B(N), B(0)];
        structure = add => {
          let next = 2 * N + 3;
          const arm = (a, b, iL, iC) => { let prev = a; for (let c = 0; c < m; c++) { const nd = c === m - 1 ? b : next++; add.L(prev, nd, iL); if (c < m - 1) add.C(nd, 0, iC); prev = nd; } };
          for (let j = 0; j <= N; j++) { add.C(T(j), 0, iCn[g.gb(j)]); add.C(B(j), 0, iCn[g.gb(j)]); }
          for (let k = 0; k < N; k++) { arm(T(k), T(k + 1), iLs[g.gs(k)], iCs[g.gs(k)]); arm(B(k), B(k + 1), iLs[g.gs(k)], iCs[g.gs(k)]); }
          for (let j = 0; j <= N; j++) arm(T(j), B(j), iLb[g.gb(j)], iCb[g.gb(j)]);
        };
      } else {
        const iZs = [], iZb = [];
        for (let k = 0; k < g.Gs; k++) iZs.push(P(`TL${k + 1}`, 'Z', 'Quarter-wave, ' + sName(k), sCount(k), proto.Zs[k], { theta: 90 }));
        for (let j = 0; j < g.Gb; j++) iZb.push(P(`TL${g.Gs + j + 1}`, 'Z', 'Quarter-wave, ' + bName(j), bCount(j), proto.Zb[j], { theta: 90 }));
        d.n = 2 * N + 2; d.ports = [T(0), T(N), B(N), B(0)];
        structure = add => {
          for (let k = 0; k < N; k++) { add.TL(T(k), T(k + 1), iZs[g.gs(k)], 90); add.TL(B(k), B(k + 1), iZs[g.gs(k)], 90); }
          for (let j = 0; j <= N; j++) add.TL(T(j), B(j), iZb[g.gb(j)], 90);
        };
      }
      d.portNames = ['Input', 'Through', 'Coupled', 'Isolated'];
    } else if (circuit === 'coupled') {
      // Coupled-line (backward-wave) coupler, one section or N equal sections in tandem.
      // Tandem: each section's through feeds the next one's input, its coupled port the next one's isolated port,
      // so the total coupling is K = sin(N·φ) with each section k = sin φ (Pozar; Shelton's tandem).
      const N = Math.max(1, cfg.sections || 1), C = cfg.coup || 3, K = Math.pow(10, -C / 20), kExact = Math.sin(Math.asin(K) / N);
      d.N = N; d.coupK = K; d.split = 20 * Math.log10(Math.sqrt(1 - K * K) / K);
      // Best balance across the band: a little more coupling per section than the centre-frequency value spreads the
      // error evenly over the band (equal ripple). Found on the ideal lines, so it is the same for any board.
      const fs = linspace(cfg.f1, cfg.f2, 41), err = k => { const net = tandemNet(N, k, z0, f0); let w = 0; for (const f of fs) { const S = simulate(net, f); w = Math.max(w, Math.abs(dB(S, 2, 1) - dB(S, 3, 1) - d.split)); } return w; };
      let kUse = kExact;
      if (N > 1 || cfg.f2 / cfg.f1 > 1.05) { const kb = golden(err, kExact * 0.97, Math.min(0.95, kExact * 1.25)); if (err(kb) < err(kExact) - 1e-3) kUse = kb; }
      d.proto = { K, C, N, kExact, k: kUse, Ze: z0 * Math.sqrt((1 + kUse) / (1 - kUse)), Zo: z0 * Math.sqrt((1 - kUse) / (1 + kUse)), errExact: err(kExact), errBest: err(kUse), f0 };
      const iK = P('CL1', 'K', N === 1 ? 'Coupled-line section, quarter-wave' : `Coupled-line section, quarter-wave (all ${N} the same)`, N, kUse, { theta: 90 });
      d.n = 4 + 2 * (N - 1); d.ports = clPorts(N);
      structure = add => { for (let s = 0; s < N; s++) add.CL(clNodes(s, N), iK); };
      d.portNames = ['Input', 'Through', 'Coupled', 'Isolated'];
    } else {   // rat-race: ring order 2 - 1 - 3 - 4 - (three quarter-waves) - back to 2
      // Unequal: output A (port 2) gets `split` dB more. Arms next to the louder output are the lower impedance.
      const k = Math.pow(10, -split / 20), Zx = d.unequal ? z0 * Math.sqrt(1 + k * k) : Math.SQRT2 * z0, Zy = d.unequal ? Zx / k : Zx;
      const Zr = Math.SQRT2 * z0; d.proto = { Zr, Zx, Zy, f0 };
      const arms = [[2, 1, 0], [1, 3, 1], [3, 4, 0]], Zarm = [Zx, Zy];
      if (lumped) {
        const iL = [P('L1', 'L', 'Series inductor, arms 2-1 and 3-4', 2 * m, cellL(Zx)), P('L2', 'L', 'Series inductor, arm 1-3', m, cellL(Zy))];
        const iCn = P('C1', 'C', 'Shunt capacitor at ports 1 and 3', 2, cellC(Zx) + cellC(Zy));
        const iCs = P('C2', 'C', 'Series capacitor between ports 4 and 2 (replaces the 3λ/4 arm)', 1, 1 / (w0 * Zy));
        let iCi = [], iX = null;
        if (m > 1) iCi = d.unequal ? [P('C3', 'C', 'Shunt capacitor between the inductors of arms 2-1 and 3-4', 2 * (m - 1), 2 * cellC(Zx)), P('C4', 'C', 'Shunt capacitor between the inductors of arm 1-3', m - 1, 2 * cellC(Zy))]
          : [P('C3', 'C', 'Shunt capacitor between the inductors of each arm', 3 * (m - 1), 2 * cellC(Zr))];
        // at ports 2 and 4 the low-pass arm's capacitor meets the high-pass section's shunt inductor (Zy/ω0)
        const Bnet = Math.tan(thc / 2) / Zx - 1 / Zy;
        if (Math.abs(Bnet) * Zy > 1e-6) iX = Bnet > 0 ? P('C' + (2 + iCi.length + 1), 'C', 'Shunt capacitor at ports 2 and 4', 2, Bnet / w0) : P('L3', 'L', 'Shunt inductor at ports 2 and 4', 2, 1 / (-Bnet * w0));
        d.n = 4 + 3 * (m - 1); d.ports = [1, 2, 3, 4];
        structure = add => {
          add.C(1, 0, iCn); add.C(3, 0, iCn); add.C(4, 2, iCs);
          if (iX !== null) { const t = params[iX].kind; add[t](2, 0, iX); add[t](4, 0, iX); }
          arms.forEach(([a, b, g], ai) => { let prev = a; for (let c = 0; c < m; c++) { const nd = c === m - 1 ? b : 5 + ai * (m - 1) + c; add.L(prev, nd, iL[g]); if (c < m - 1) add.C(nd, 0, iCi[d.unequal ? g : 0]); prev = nd; } });
        };
      } else if (d.unequal) {
        const iA = P('TL1', 'Z', 'Ring arms 2-1 and 3-4, quarter-wave', 2, Zx, { theta: 90 }), iB = P('TL2', 'Z', 'Ring arm 1-3, quarter-wave', 1, Zy, { theta: 90 }), iC3 = P('TL3', 'Z', 'Ring arm 4-2, three quarter-waves', 1, Zy, { theta: 270 });
        d.n = 4; d.ports = [1, 2, 3, 4];
        structure = add => { add.TL(2, 1, iA, 90); add.TL(1, 3, iB, 90); add.TL(3, 4, iA, 90); add.TL(4, 2, iC3, 270); };
      } else {
        const iZ = P('TL1', 'Z', 'Ring line (three λ/4 arms and one 3λ/4 arm)', 1, Zr, { theta: 540 });
        d.n = 4; d.ports = [1, 2, 3, 4];
        structure = add => { arms.forEach(([a, b]) => add.TL(a, b, iZ, 90)); add.TL(4, 2, iZ, 270); };
      }
      d.portNames = ['Sum input (Σ)', 'Output A', 'Output B', 'Difference port (Δ)'];
    }

    // where the T-junctions are (microstrip boards). Lines are found by their parameter, so this works on any build.
    if (!lumped) {
      const inc = (els, nd) => els.map((e, k) => [e, k]).filter(([e]) => e.t === 'TL' && (e.a === nd || e.b === nd)).map(([, k]) => k);
      if (circuit === 'wilkinson' && !(d.ways > 2)) {
        // input split: the two first-section arms leave the edges of the input line (drawn from the junction edge)
        const set = new Set(d.wlab ? [0, 1].map(br => params.findIndex(p => p.des === d.wlab.L[br][0])) : [params.findIndex(p => p.des === 'TL1')]);
        d.jspec = els => { const m2 = inc(els, 1).filter(k => set.has(els[k].p)); return m2.length === 2 ? [{ node: 1, main: m2, side: 'rest', ref: 'edge' }] : []; };
      } else if (circuit === 'wilkinson' && d.topo === 'tree') {
        d.jspec = els => d.treeIn.map(t => { const m2 = inc(els, t.node).filter(k => t.params.includes(els[k].p)); return m2.length === 2 ? { node: t.node, main: m2, side: 'rest', ref: 'edge' } : null; }).filter(Boolean);
      } else if (circuit === 'branchline') {
        // every corner and every joint: the through lines are the in-line arms, the branch is the side arm
        const isBr = i => /branch/i.test(params[i].role);
        d.jspec = els => {
          const nodes = [...new Set(els.filter(e => e.t === 'TL').flatMap(e => [e.a, e.b]))], out = [];
          nodes.forEach(nd => {
            const ks = inc(els, nd), br = ks.filter(k => isBr(els[k].p)), se = ks.filter(k => !isBr(els[k].p));
            if (br.length !== 1) return;
            if (se.length === 2) out.push({ node: nd, main: se, side: br[0], ref: 'center' });
            else if (se.length === 1 && d.ports.includes(nd)) out.push({ node: nd, main: [se[0], 'rest'], side: br[0], ref: 'center' });
          });
          return out;
        };
      } else if (circuit === 'ratrace') {
        // each port joins the ring: the two ring arms are in line, the port line is the side arm
        d.jspec = els => d.ports.map(nd => { const ks = inc(els, nd); return ks.length === 2 ? { node: nd, main: ks, side: 'rest', ref: 'center' } : null; }).filter(Boolean);
      }
    }
    d.structure = structure;
    // physical lines for microstrip / stripline: width, length, loss model, from a set of impedances
    d.physical = values => {
      const sub = cfg.sub, out = {};
      params.forEach((p, i) => {
        if (p.kind === 'K') {
          // width and gap for the even/odd impedances, length for 90° of the average of the two modes at f0
          const k = values[i], Ze = z0 * Math.sqrt((1 + k) / (1 - k)), Zo = z0 * Math.sqrt((1 - k) / (1 + k));
          const tp = { h: cfg.tech === 'ms' ? sub.h : sub.b, t: sub.t, er: sub.er, tand: sub.tand, rho: RHO_CU, rough: 0, f: f0 / 1e9 };
          const s = TLlib().synthesize(cfg.tech === 'ms' ? 'cms' : 'csl', tp, { Ze, Zo, deg: 90 });
          if (!s.ok) { out[i] = { K: true, ok: false, Ze, Zo, k }; return; }
          const m = clModes(cfg.tech, sub, s.W, s.S, f0);
          out[i] = { K: true, ok: true, exact: s.exact, k, W: s.W, S: s.S, len: s.L * 1e-3, lamG: 4 * s.L * 1e-3, Ze, Zo, Zeb: m.Ze, Zob: m.Zo, eeE: m.eeE, eeO: m.eeO,
            lossDbPerM: 8.686 * (m.aE + m.aO) / 2, aE: m.aE, aO: m.aO, Z: Math.sqrt(Ze * Zo) };
          return;
        }
        if (p.kind !== 'Z') return;
        const s = cfg.tech === 'ms' ? msSynth(values[i], sub.h, sub.t, sub.er) : slSynth(values[i], sub.b, sub.t, sub.er);
        const mdl = lineModel(Object.assign({ kind: cfg.tech }, sub), s.W, values[i], s.eeff);
        const ee = lineEeff(mdl, f0), lamG = C0 / (f0 * Math.sqrt(ee));
        out[i] = { W: s.W, Z: values[i], eeff0: s.eeff, eeffF: ee, lamG, mdl, lossDbPerM: 8.686 * lineAlpha(mdl, f0, ee) };
      });
      return out;
    };

    // build a netlist. opts: { real:bool (losses, physical lines), phys (from d.physical), jit:{L,C,R} fn, mc:{er, wScale} }
    d.build = (values, opts = {}) => {
      const els = [], parts = cfg.parts || {}, jit = opts.jit;
      const add = {
        L: (a, b, i) => els.push({ t: 'L', a, b, p: i, v: values[i] * (jit ? jit('L') : 1), q: opts.real ? parts.qL : 0 }),
        C: (a, b, i) => els.push({ t: 'C', a, b, p: i, v: values[i] * (jit ? jit('C') : 1), q: opts.real ? parts.qC : 0 }),
        R: (a, b, i) => els.push({ t: 'R', a, b, p: i, v: values[i] * (jit ? jit('R') : 1) }),
        CL: (nodes, i) => {
          const ph0 = opts.real && opts.phys ? opts.phys[i] : null;
          if (!ph0 || !ph0.ok) { const el = clElement(nodes, { ideal: true, k: values[i], z0, th0: Math.PI / 2, f0 }); el.p = i; els.push(el); return; }
          const sub = opts.mc ? Object.assign({}, cfg.sub, { er: opts.mc.er }) : cfg.sub, W = ph0.W * (opts.mc ? opts.mc.wScale : 1), S = ph0.S + (ph0.W - W);   // wider tracks eat into the gap
          const el = clElement(nodes, { tech: cfg.tech, sub, W, S: Math.max(S, 0.01), len: ph0.len + (ph0.dL || 0) }); el.p = i; els.push(el);
        },
        TL: (a, b, i, theta) => {
          if (!opts.real || !opts.phys) { els.push({ t: 'TL', a, b, p: i, z: values[i], th0: rad(theta), f0 }); return; }
          const ph0 = opts.phys[i], len = theta / 360 * ph0.lamG + (ph0.dL || 0);
          if (opts.mc) {
            const sub = Object.assign({}, cfg.sub, { er: opts.mc.er }), W = ph0.W * opts.mc.wScale;
            const an = cfg.tech === 'ms' ? msAnalyze(W, sub.h, sub.t, sub.er) : slAnalyze(W, sub.b, sub.t, sub.er);
            els.push({ t: 'TL', a, b, p: i, z: an.z0, len, m: lineModel(Object.assign({ kind: cfg.tech }, sub), W, an.z0, an.eeff) });
          } else els.push({ t: 'TL', a, b, p: i, z: ph0.Z, len, m: ph0.mdl });
        }
      };
      structure(add);
      const net = { n: d.n, ports: d.ports, z0, els };
      if (opts.real && opts.phys && cfg.tech === 'ms' && cfg.jx !== 'o' && d.jspec) return addJunctions(net, d.jspec(els), cfg.sub, msSynth(z0, cfg.sub.h, cfg.sub.t, cfg.sub.er).W);
      return net;
    };
    // per-line length change that cancels the junctions (metres), for a given set of physical lines
    d.jcorr = phys => {
      if (cfg.tech !== 'ms' || !d.jspec || lumped) return null;
      const els = []; const add = { L() {}, C() {}, R() {}, CL() {}, TL: (a, b, i, theta) => { const ph0 = phys[i]; els.push({ t: 'TL', a, b, p: i, z: ph0.Z, len: theta / 360 * ph0.lamG, m: ph0.mdl }); } };
      structure(add);
      return junctionCorrection(els, d.jspec(els), cfg.sub, msSynth(z0, cfg.sub.h, cfg.sub.t, cfg.sub.er).W, d.f0, params.length);
    };
    d.round = values => values.map((v, i) => {
      const k = params[i].kind, parts = cfg.parts || {};
      return k === 'R' ? roundE(v, parts.rSeries || 'E24') : (k === 'Z' || k === 'K') ? v : roundE(v, parts.lcSeries || 'E24');
    });
    return d;
  }

  /* ---------- band optimiser for a design (lumped values, or lines + resistors) ---------- */
  function makeOptimiser(d, spec, seedVals) {
    const { cfg, params } = d, x0 = (seedVals || d.seed).map(Math.log);
    const idx = params.map((p, i) => i).filter(i => d.lumped || params[i].kind === 'R' || d.circuit !== 'ratrace');
    const lo = [], hi = [];
    idx.forEach(i => {
      const p = params[i], s = d.seed[i];
      if (p.kind === 'R') { lo.push(Math.log(0.5 * cfg.z0)); hi.push(Math.log(30 * cfg.z0)); }
      else if (p.kind === 'Z') { lo.push(Math.log(Math.max(20, s / 1.6))); hi.push(Math.log(Math.min(160, s * 1.6))); }
      else { lo.push(Math.log(s / 4)); hi.push(Math.log(s * 3)); }
    });
    const nf = d.n > 9 ? 13 : 17, fs = linspace(cfg.f1, cfg.f2, nf), full = d.seed.slice();
    const unpack = x => { idx.forEach((i, j) => { full[i] = Math.exp(x[j]); }); return full; };
    const cost = x => {
      const net = d.build(unpack(x)); let w = -1e9;
      for (const f of fs) w = Math.max(w, violation(d.circuit, figures(d.circuit, simulate(net, f), spec.split || 0), spec));
      return w;
    };
    const de = makeDE(cost, lo, hi, idx.map(i => x0[i]), { pop: Math.min(60, Math.max(28, 7 * idx.length)), seed: 5 });
    const gens = 120 + 40 * idx.length;
    return { de, gens, values: () => unpack(de.best).slice(), dims: idx.length };
  }


  /* ---------- standard-value refinement: try neighbouring values, keep what helps ---------- */
  function stepE(v, series, k) {
    const tab = SERIES[series]; if (!tab) return v;
    const r = roundE(v, series), dec = Math.floor(Math.log10(r) + 1e-9), mant = r / 10 ** dec;
    let i = 0, bd = Infinity; tab.forEach((c, j) => { const d = Math.abs(c - mant); if (d < bd) { bd = d; i = j; } });
    const j = i + k, n = tab.length, wrapDec = Math.floor(j / n);
    return parseFloat((tab[((j % n) + n) % n] * 10 ** (dec + wrapDec)).toPrecision(4));
  }
  function refineRounded(d, vals, spec) {
    const cfg = d.cfg, parts = cfg.parts || {}, fs = linspace(cfg.f1, cfg.f2, 17);
    let cur = d.round(vals);
    const phys = d.lumped ? null : d.physical(cur);
    const cost = v => { const net = d.build(v, { real: true, phys }); let w = -1e9; for (const f of fs) w = Math.max(w, violation(d.circuit, figures(d.circuit, simulate(net, f), spec.split || 0), spec)); return w; };
    let best = cost(cur), changed = 0;
    for (let pass = 0; pass < 4; pass++) {
      let improved = false;
      d.params.forEach((p, i) => {
        if (p.kind === 'Z' || p.kind === 'K') return;
        const series = p.kind === 'R' ? (parts.rSeries || 'E24') : (parts.lcSeries || 'E24');
        const base = cur[i];
        for (const k of [-2, -1, 1, 2]) {
          const cand = cur.slice(); cand[i] = stepE(base, series, k);
          const c = cost(cand);
          if (c < best - 0.02) { best = c; cur = cand; improved = true; changed++; }
        }
      });
      if (!improved) break;
    }
    return { values: cur, changed };
  }

  /* ---------- tolerance analysis: random builds within the stated tolerances ---------- */
  function monteCarlo(d, vals, phys, spec, tol, runs = 200) {
    const cfg = d.cfg, rnd = rng(99), fs = linspace(cfg.f1, cfg.f2, 13), u = () => 2 * rnd() - 1;
    const keys = ['s11', 's22', 'iso', 'ilMax', 'imb', 'phErr'], acc = {}; keys.forEach(k => acc[k] = []);
    let pass = 0;
    for (let r = 0; r < runs; r++) {
      const jit = k => 1 + (tol[k] || 0) * u();
      const mc = d.lumped ? null : { er: cfg.sub.er + (tol.er || 0) * u(), wScale: 1 + (tol.w || 0) * u() };
      const s = bandSummary(d.circuit, d.build(vals, { real: true, phys, jit, mc }), fs, spec);
      if (s.pass) pass++;
      keys.forEach(k => acc[k].push(s[k]));
    }
    const p95 = {}; keys.forEach(k => { acc[k].sort((a, b) => a - b); p95[k] = acc[k][Math.min(runs - 1, Math.floor(0.95 * runs))]; });
    return { yield: pass / runs, p95, runs };
  }

  return { clY, clModes, clElement, tandemNet, teeParams, teeY, parseTouchstone, blPrototype, blNetIdeal, stepE, refineRounded, monteCarlo, C0, simulate, dB, ph, wrap, figures, violation, bandSummary, linspace, makeDE, golden, rng,
    msAnalyze, msSynth, msEeffF, slExact, slAnalyze, slSynth, lineModel, lineEeff, lineAlpha,
    wilkPrototype, wilkNetIdeal, roundE, SERIES, makeDesign, makeOptimiser };
})();
if (typeof module !== 'undefined') module.exports = RF;
