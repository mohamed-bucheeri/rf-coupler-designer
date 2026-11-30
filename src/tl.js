// Transmission-line calculator: microstrip, coupled microstrip, stripline, coupled stripline.
// Same published models as the KiCad PCB calculator, so the numbers line up with it:
//   microstrip: Hammerstad & Jensen (1980) static, Kirschning & Jansen (1982) dispersion
//   coupled microstrip: Kirschning & Jansen (1984) with Jansen (1978) thickness correction
//   stripline: Wheeler / Cohn finite-thickness formulas as in Qucs and KiCad
//   coupled stripline: Cohn (1954, 1955) zero-thickness plus fringe-capacitance thickness correction
// Inputs in mm, GHz, ohm·m; results in ohm, dB, ps/cm, degrees.
const TL = (() => {
  const C0 = 299792458, ZF0 = 376.730313668, MU0 = 4e-7 * Math.PI, E0 = 8.8541878128e-12, LOG2DB = 20 / Math.LN10;
  const { pow, sqrt, log, exp, tanh, cosh, atan, PI } = Math;
  const sech = x => 1 / cosh(x), coth = x => 1 / tanh(x);
  // complete elliptic integral of the first kind, modulus k (arithmetic-geometric mean)
  const ellK = k => { if (k >= 1) return Infinity; let a = 1, b = sqrt(1 - k * k); for (let i = 0; i < 40 && Math.abs(a - b) > 1e-15; i++) { const t = (a + b) / 2; b = sqrt(a * b); a = t; } return PI / (2 * a); };
  const skin = (f, rho) => sqrt(rho / (PI * f * MU0));          // m
  const delay = ee => sqrt(ee) * 1e10 / 2.99e8;                 // ps/cm, as KiCad prints it

  /* ---------- single microstrip ---------- */
  const Zh = u => (ZF0 / (2 * PI)) * log((6 + (2 * PI - 6) * exp(-pow(30.666 / u, 0.7528))) / u + sqrt(1 + 4 / (u * u)));
  const fillMs = (u, er) => { const u2 = u * u, u3 = u2 * u, u4 = u3 * u;
    const a = 1 + log((u4 + u2 / 2704) / (u4 + 0.432)) / 49 + log(1 + u3 / 5929.741) / 18.7, b = 0.564 * pow((er - 0.9) / (er + 3), 0.053);
    return pow(1 + 10 / u, -a * b); };
  const dqT = (u, th) => (2 * Math.LN2 / PI) * (th / sqrt(u));
  const duT = (u, th, er) => { if (!(th > 0)) return 0; const d = (th / PI) * log(1 + 4 * Math.E * pow(tanh(sqrt(6.517 * u)), 2) / th); return 0.5 * d * (1 + 1 / cosh(sqrt(er - 1))); };
  const dispP = (u, er, fn) => { const P1 = 0.27488 + u * (0.6315 + 0.525 / pow(1 + 0.0157 * fn, 20)) - 0.065683 * exp(-8.7513 * u), P2 = 0.33622 * (1 - exp(-0.03442 * er)),
    P3 = 0.0363 * exp(-4.6 * u) * (1 - exp(-pow(fn / 38.7, 4.97))), P4 = 1 + 2.751 * (1 - exp(-pow(er / 15.916, 8))); return P1 * P2 * pow((P3 * P4 + 0.1844) * fn, 1.5763); };
  const zDisp = (u, er, e0, ef, fn) => {
    const R1 = 0.03891 * pow(er, 1.4), R2 = 0.267 * pow(u, 7), R3 = 4.766 * exp(-3.228 * pow(u, 0.641)), R4 = 0.016 + pow(0.0514 * er, 4.524), R5 = pow(fn / 28.843, 12), R6 = 22.2 * pow(u, 1.92);
    const R7 = 1.206 - 0.3144 * exp(-R1) * (1 - exp(-R2)), R8 = 1 + 1.275 * (1 - exp(-0.004625 * R3 * pow(er, 1.674) * pow(fn / 18.365, 2.745)));
    let tf = pow(er - 1, 6); const R9 = 5.086 * R4 * (R5 / (0.3838 + 0.386 * R4)) * (exp(-R6) / (1 + 1.2992 * R5)) * (tf / (1 + 10 * tf));
    const R10 = 0.00044 * pow(er, 2.136) + 0.0184; tf = pow(fn / 19.47, 6); const R11 = tf / (1 + 0.0962 * tf), R12 = 1 / (1 + 0.00245 * u * u);
    const R13 = 0.9408 * pow(ef, R8) - 0.9603, R14 = (0.9408 - R9) * pow(e0, R8) - 0.9603, R15 = 0.707 * R10 * pow(fn / 12.3, 1.097), R16 = 1 + 0.0503 * er * er * R11 * (1 - exp(-pow(u / 15, 6)));
    const R17 = R7 * (1 - 1.1241 * (R12 / R16) * exp(-0.026 * pow(fn, 1.15656) - R15));
    return pow(R13 / R14, R17);
  };
  // core single-line numbers. W,h,t in metres, f in Hz
  function msCore(W, h, t, er, f) {
    let u = W / h; const th = t / h, u0 = u;
    const zh1 = Zh(u + duT(u, th, 1)); u += duT(u, th, er);
    const zhr = Zh(u), q = fillMs(u, er) - dqT(u, th), eet = 0.5 * (er + 1) + 0.5 * q * (er - 1);
    const ee0 = eet * pow(zh1 / zhr, 2), Z00 = zhr / sqrt(eet), fn = f * h / 1e6;
    const eef = er - (er - ee0) / (1 + dispP(u0, er, fn)), Zf = Z00 * zDisp(u0, er, ee0, eef, fn);
    return { Z00, ee0, eef, Zf, zh1 };
  }
  function msAnalyze(p) {
    const W = p.W * 1e-3, h = p.h * 1e-3, t = p.t * 1e-3, L = p.L * 1e-3, f = p.f * 1e9, er = p.er;
    const c = msCore(W, h, t, er, f), d = skin(f, p.rho);
    const K = exp(-1.2 * pow(c.zh1 / ZF0, 0.7)), Rs = (p.rho / d) * (1 + (2 / PI) * atan(1.4 * pow((p.rough || 0) * 1e-3 / d, 2)));
    const Qc = (PI * c.zh1 * W * f) / (Rs * C0 * K), ac = (20 * PI / Math.LN10) * f * sqrt(c.ee0) / (C0 * Qc);
    const ad = (20 * PI / Math.LN10) * (f / C0) * (er / sqrt(c.ee0)) * ((c.ee0 - 1) / (er - 1)) * p.tand;
    const mur = 1;                                               // non-magnetic substrate
    return { Z0: c.Zf, Z0static: c.Z00, eeff: c.eef, eeff0: c.ee0, delay: delay(c.eef), cond: ac * L, diel: ad * L, skin: d * 1e6,
      ang: 360 * L * f * sqrt(c.eef * mur) / C0, lamG: C0 / (f * sqrt(c.eef)) * 1e3 };
  }

  /* ---------- coupled microstrip ---------- */
  function cmsAnalyze(p) {
    const W = p.W * 1e-3, S = p.S * 1e-3, h = p.h * 1e-3, t = p.t * 1e-3, L = p.L * 1e-3, f = p.f * 1e9, er = p.er;
    const u = W / h, g = S / h, th = t / h, fn = f * h / 1e6;
    // thickness correction (Jansen 1978)
    let due = 0, duo = 0;
    if (th > 0) { const du = (1.25 * th / PI) * (1 + log((2 + (4 * PI * u - 2) / (1 + exp(-100 * (u - 1 / (2 * PI))))) / th)), dt = th / (g * er);
      due = du * (1 - 0.5 * exp(-0.69 * du / dt)); duo = due + dt; }
    const ue = u + due, uo = u + duo;
    const s1 = msCore(W, h, 0, er, f);                            // zero-thickness single line
    // static even/odd effective permittivity
    const v = ue * (20 + g * g) / (10 + g * g) + g * exp(-g), v3 = v * v * v, v4 = v3 * v;
    const ae = 1 + log((v4 + v * v / 2704) / (v4 + 0.432)) / 49 + log(1 + v3 / 5929.741) / 18.7, be = 0.564 * pow((er - 0.9) / (er + 3), 0.053);
    const eeE0 = 0.5 * (er + 1) + 0.5 * (er - 1) * (pow(1 + 10 / v, -ae * be) - dqT(ue, th));
    const bo = 0.747 * er / (0.15 + er), co = bo - (bo - 0.207) * exp(-0.414 * uo), dO = 0.593 + 0.694 * exp(-0.562 * uo);
    const qo = exp(-co * pow(g, dO)) - dqT(uo, th), ao = 0.7287 * (s1.ee0 - 0.5 * (er + 1)) * (1 - exp(-0.179 * uo));
    const eeO0 = (0.5 * (er + 1) + ao - s1.ee0) * qo + s1.ee0;
    // static even/odd impedances
    const Q1 = 0.8695 * pow(ue, 0.194), Q2 = 1 + 0.7519 * g + 0.189 * pow(g, 2.31);
    const Q3 = 0.1975 + pow(16.6 + pow(8.4 / g, 6), -0.387) + log(pow(g, 10) / (1 + pow(g / 3.4, 10))) / 241;
    const Q4 = 2 * Q1 / (Q2 * (exp(-g) * pow(ue, Q3) + (2 - exp(-g)) * pow(ue, -Q3)));
    const Ze0 = s1.Z00 * sqrt(s1.ee0 / eeE0) / (1 - sqrt(s1.ee0) * Q4 * s1.Z00 / ZF0);
    const Q5 = 1.794 + 1.14 * log(1 + 0.638 / (g + 0.517 * pow(g, 2.43))), Q6 = 0.2305 + log(pow(g, 10) / (1 + pow(g / 5.8, 10))) / 281.3 + log(1 + 0.598 * pow(g, 1.154)) / 5.1;
    const Q7 = (10 + 190 * g * g) / (1 + 82.3 * g * g * g), Q8 = exp(-6.5 - 0.95 * log(g) - pow(g / 0.15, 5)), Q9 = log(Q7) * (Q8 + 1 / 16.5);
    const Q10 = (Q2 * Q4 - Q5 * exp(log(uo) * Q6 * pow(uo, -Q9))) / Q2;
    const Zo0 = s1.Z00 * sqrt(s1.ee0 / eeO0) / (1 - sqrt(s1.ee0) * Q10 * s1.Z00 / ZF0);
    // dispersion of permittivity (Kirschning & Jansen 1984)
    const P1 = 0.27488 + (0.6315 + 0.525 / pow(1 + 0.0157 * fn, 20)) * u - 0.065683 * exp(-8.7513 * u), P2 = 0.33622 * (1 - exp(-0.03442 * er));
    const P3 = 0.0363 * exp(-4.6 * u) * (1 - exp(-pow(fn / 38.7, 4.97))), P4 = 1 + 2.751 * (1 - exp(-pow(er / 15.916, 8)));
    const P5 = 0.334 * exp(-3.3 * pow(er / 15, 3)) + 0.746, P6 = P5 * exp(-pow(fn / 18, 0.368));
    const P7 = 1 + 4.069 * P6 * pow(g, 0.479) * exp(-1.347 * pow(g, 0.595) - 0.17 * pow(g, 2.5));
    const Fe = P1 * P2 * pow((P3 * P4 + 0.1844 * P7) * fn, 1.5763), eeE = er - (er - eeE0) / (1 + Fe);
    const P8 = 0.7168 * (1 + 1.076 / (1 + 0.0576 * (er - 1))), P9 = P8 - 0.7913 * (1 - exp(-pow(fn / 20, 1.424))) * atan(2.481 * pow(er / 8, 0.946));
    const P10 = 0.242 * pow(er - 1, 0.55), P11 = 0.6366 * (exp(-0.3401 * fn) - 1) * atan(1.263 * pow(u / 3, 1.629)), P12 = P9 + (1 - P9) / (1 + 1.183 * pow(u, 1.376));
    const P13 = 1.695 * P10 / (0.414 + 1.605 * P10), P14 = 0.8928 + 0.1072 * (1 - exp(-0.42 * pow(fn / 20, 3.215)));
    const P15 = Math.abs(1 - 0.8928 * (1 + P11) * P12 * exp(-P13 * pow(g, 1.092)) / P14);
    const Fo = P1 * P2 * pow((P3 * P4 + 0.1844) * fn * P15, 1.5763), eeO = er - (er - eeO0) / (1 + Fo);
    // dispersion of impedances
    const Q11 = 0.893 * (1 - 0.3 / (1 + 0.7 * (er - 1))), Q12 = 2.121 * (pow(fn / 20, 4.91) / (1 + Q11 * pow(fn / 20, 4.91))) * exp(-2.87 * g) * pow(g, 0.902);
    const Q13 = 1 + 0.038 * pow(er / 8, 5.1), Q14 = 1 + 1.203 * pow(er / 15, 4) / (1 + pow(er / 15, 4));
    const Q15 = 1.887 * exp(-1.5 * pow(g, 0.84)) * pow(g, Q14) / (1 + 0.41 * pow(fn / 15, 3) * pow(u, 2 / Q13) / (0.125 + pow(u, 1.626 / Q13)));
    const Q16 = (1 + 9 / (1 + 0.403 * pow(er - 1, 2))) * Q15, Q17 = 0.394 * (1 - exp(-1.47 * pow(u / 7, 0.672))) * (1 - exp(-4.25 * pow(fn / 20, 1.87)));
    const Q18 = 0.61 * (1 - exp(-2.13 * pow(u / 8, 1.593))) / (1 + 6.544 * pow(g, 4.17)), Q19 = 0.21 * pow(g, 4) / ((1 + 0.18 * pow(g, 4.9)) * (1 + 0.1 * u * u) * (1 + pow(fn / 24, 3)));
    const Q20 = (0.09 + 1 / (1 + 0.1 * pow(er - 1, 2.7))) * Q19, Q21 = Math.abs(1 - 42.54 * pow(g, 0.133) * exp(-0.812 * g) * pow(u, 2.5) / (1 + 0.033 * pow(u, 2.5)));
    const re = pow(fn / 28.843, 12), qe = 0.016 + pow(0.0514 * er * Q21, 4.524), pe = 4.766 * exp(-3.228 * pow(u, 0.641));
    const de = 5.086 * qe * (re / (0.3838 + 0.386 * qe)) * (exp(-22.2 * pow(u, 1.92)) / (1 + 1.2992 * re)) * (pow(er - 1, 6) / (1 + 10 * pow(er - 1, 6)));
    const Ce = 1 + 1.275 * (1 - exp(-0.004625 * pe * pow(er, 1.674) * pow(fn / 18.365, 2.745))) - Q12 + Q16 - Q17 + Q18 + Q20;
    const R1 = 0.03891 * pow(er, 1.4), R2 = 0.267 * pow(u, 7), R7 = 1.206 - 0.3144 * exp(-R1) * (1 - exp(-R2)), R10 = 0.00044 * pow(er, 2.136) + 0.0184;
    let tf = pow(fn / 19.47, 6); const R11 = tf / (1 + 0.0962 * tf), R12 = 1 / (1 + 0.00245 * u * u), R15 = 0.707 * R10 * pow(fn / 12.3, 1.097);
    const R16 = 1 + 0.0503 * er * er * R11 * (1 - exp(-pow(u / 15, 6))), Q0 = R7 * (1 - 1.1241 * (R12 / R16) * exp(-0.026 * pow(fn, 1.15656) - R15));
    const Ze = Ze0 * pow(0.9408 * pow(s1.eef, Ce) - 0.9603, Q0) / pow((0.9408 - de) * pow(s1.ee0, Ce) - 0.9603, Q0);
    const Q29 = 15.16 / (1 + 0.196 * pow(er - 1, 2)); tf = pow(er - 1, 3); const Q28 = 0.149 * tf / (94.5 + 0.038 * tf);
    tf = pow(er - 1, 1.5); const Q27 = 0.4 * pow(g, 0.84) * (1 + 2.5 * tf / (5 + tf)); tf = pow((er - 1) / 13, 12); const Q26 = 30 - 22.2 * (tf / (1 + 3 * tf)) - Q29;
    tf = (er - 1) * (er - 1); const Q25 = (0.3 * fn * fn / (10 + fn * fn)) * (1 + 2.333 * tf / (5 + tf));
    const Q24 = 2.506 * Q28 * pow(u, 0.894) * pow((1 + 1.3 * u) * fn / 99.25, 4.29) / (3.575 + pow(u, 0.894));
    const Q23 = 1 + 0.005 * fn * Q27 / ((1 + 0.812 * pow(fn / 15, 1.9)) * (1 + 0.025 * u * u)), Q22 = 0.925 * pow(fn / Q26, 1.536) / (1 + 0.3 * pow(fn / 30, 1.536));
    const Zo = s1.Zf + (Zo0 * pow(eeO / eeO0, Q22) - s1.Zf * Q23) / (1 + Q24 + pow(0.46 * g, 2.2) * Q25);
    // losses
    const d = skin(f, p.rho), K = exp(-1.2 * pow((Ze0 * sqrt(eeE0) + Zo0 * sqrt(eeO0)) / (2 * ZF0), 0.7));
    const Rs = (p.rho / d) * (1 + (2 / PI) * atan(1.4 * pow((p.rough || 0) * 1e-3 / d, 2)));
    const cond = (Zh0, ee) => (20 * PI / Math.LN10) * f * sqrt(ee) / (C0 * ((PI * Zh0 * W * f) / (Rs * C0 * K))) * L;
    const diel = ee => (20 * PI / Math.LN10) * (f / C0) * (er / sqrt(ee)) * ((ee - 1) / (er - 1)) * p.tand * L;
    return { Ze, Zo, Ze0, Zo0, eeE, eeO, delayE: delay(eeE), delayO: delay(eeO), condE: cond(Ze0 * sqrt(eeE0), eeE0), condO: cond(Zo0 * sqrt(eeO0), eeO0),
      dielE: diel(eeE0), dielO: diel(eeO0), skin: d * 1e6, angE: 360 * L * f * sqrt(eeE) / C0, angO: 360 * L * f * sqrt(eeO) / C0,
      lamE: C0 / (f * sqrt(eeE)) * 1e3, lamO: C0 / (f * sqrt(eeO)) * 1e3 };
  }

  /* ---------- single stripline (centred strip) ---------- */
  // one half of the stripline, strip to one ground plane (Qucs/KiCad). H, W, t metres; returns [Z, conductor loss dB/m]
  function slHalf(H, W, t, er, f, sigma) {
    const hmt = H - t; let ZL, ac = sqrt(f / sigma / 17.2);
    if (W / hmt >= 0.35) {
      ZL = W + (2 * H * log((2 * H - t) / hmt) - t * log(H * H / hmt / hmt - 1)) / PI; ZL = ZF0 * hmt / sqrt(er) / 4 / ZL;
      ac *= 2.02e-6 * er * ZL / hmt; ac *= 1 + 2 * W / hmt + (H + t) / hmt / PI * log(2 * H / t - 1);
    } else {
      const inv = t / W > 1, tdw = inv ? W / t : t / W;
      let de = 1 + tdw / PI * (1 + log(4 * PI / tdw)) + 0.236 * pow(tdw, 1.65); de *= (inv ? t : W) / 2;
      ZL = ZF0 / 2 / PI / sqrt(er) * log(4 * H / PI / de);
      ac *= 0.01141 / ZL / de; ac *= de / H + 0.5 + tdw / 2 / PI + 0.5 / PI * log(4 * PI / tdw) + 0.1947 * pow(tdw, 0.65) - 0.0767 * pow(tdw, 1.65);
    }
    return [ZL, ac];
  }
  // strip with its bottom a metres above the lower ground, plate spacing h
  function slCore(W, h, t, er, f, sigma, a) {
    const [z1, a1] = slHalf(2 * a + t, W, t, er, f, sigma), [z2, a2] = slHalf(2 * (h - a) - t, W, t, er, f, sigma);
    return { Z: 2 / (1 / z1 + 1 / z2), ac: a1 + a2 };
  }
  function slAnalyze(p) {
    const W = p.W * 1e-3, h = p.h * 1e-3, t = Math.max(p.t, 1e-6) * 1e-3, L = p.L * 1e-3, f = p.f * 1e9, er = p.er, sigma = 1 / p.rho;
    const c = slCore(W, h, t, er, f, sigma, (h - t) / 2);
    return { Z0: c.Z, eeff: er, delay: delay(er), cond: c.ac * L, diel: LOG2DB * L * (PI / C0) * f * sqrt(er) * p.tand, skin: skin(f, p.rho) * 1e6,
      ang: 360 * L * f * sqrt(er) / C0, lamG: C0 / (f * sqrt(er)) * 1e3 };
  }

  /* ---------- coupled stripline (Cohn) ---------- */
  function cslAnalyze(p) {
    const w = p.W * 1e-3, s = p.S * 1e-3, h = p.h * 1e-3, t = p.t * 1e-3, L = p.L * 1e-3, f = p.f * 1e9, er = p.er, sigma = 1 / p.rho;
    const ke = tanh(PI * w / (2 * h)) * tanh(PI * (w + s) / (2 * h)), ko = tanh(PI * w / (2 * h)) * coth(PI * (w + s) / (2 * h));
    const Ze0 = (ZF0 / (4 * sqrt(er))) * ellK(sqrt(1 - ke * ke)) / ellK(ke), Zo0 = (ZF0 / (4 * sqrt(er))) * ellK(sqrt(1 - ko * ko)) / ellK(ko);
    let Ze = Ze0, Zo = Zo0;
    const single = slCore(w, h, Math.max(t, 1e-9), er, f, sigma, h / 2);      // KiCad's reference strip
    if (t > 0) {
      const Zwt = single.Z, Zw0 = (ZF0 / (4 * sqrt(er))) * ellK(sech(PI * w / (2 * h))) / ellK(tanh(PI * w / (2 * h)));
      const r = t / h, Cft = (E0 * er / PI) * ((2 / (1 - r)) * log(1 / (1 - r) + 1) - (1 / (1 - r) - 1) * log(1 / pow(1 - r, 2) - 1)), Cf0 = (E0 * er / PI) * 2 * Math.LN2;
      Ze = 1 / (1 / Zwt - (Cft / Cf0) * (1 / Zw0 - 1 / Ze0));
      const eta = ZF0 / sqrt(er);
      Zo = s / t >= 5 ? 1 / (1 / Zwt + (Cft / Cf0) * (1 / Zo0 - 1 / Zw0))
        : 1 / (1 / Zo0 + (1 / Zwt - 1 / Zw0) - (2 / eta) * (Cft - Cf0) / (E0 * er) + (2 * t) / (eta * s));
    }
    const diel = LOG2DB * (PI / C0) * f * sqrt(er) * p.tand * L, lossS = single.ac * L;
    return { Ze, Zo, eeE: er, eeO: er, delayE: delay(er), delayO: delay(er), condE: lossS * single.Z / Ze, condO: lossS * single.Z / Zo, dielE: diel, dielO: diel,
      skin: skin(f, p.rho) * 1e6, angE: 360 * L * f * sqrt(er) / C0, angO: 360 * L * f * sqrt(er) / C0, lamE: C0 / (f * sqrt(er)) * 1e3, lamO: C0 / (f * sqrt(er)) * 1e3 };
  }

  /* ---------- synthesis ---------- */
  // single line: Z falls as W grows, so bisect on log W
  function synth1(an, p, Z) {
    let lo = Math.log(p.h * 1e-4), hi = Math.log(p.h * 60);
    const z = lw => an(Object.assign({}, p, { W: Math.exp(lw), L: 1 })).Z0;
    if (!(z(lo) > Z && z(hi) < Z)) return null;
    for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (z(m) > Z) lo = m; else hi = m; }
    return Math.exp((lo + hi) / 2);
  }
  // coupled: find W and S that give Ze and Zo. Coarse grid in log space, then damped Newton.
  function synth2(an, p, Ze, Zo) {
    const ev = (lw, ls) => { const r = an(Object.assign({}, p, { W: Math.exp(lw), S: Math.exp(ls), L: 1 })); return [Math.log(r.Ze / Ze), Math.log(r.Zo / Zo)]; };
    const nrm = e => isFinite(e[0]) && isFinite(e[1]) ? Math.hypot(e[0], e[1]) : Infinity;
    const lh = Math.log(p.h), A = lh + Math.log(1e-3), B = lh + Math.log(20);
    const grid = [];
    for (let i = 0; i <= 28; i++) for (let j = 0; j <= 28; j++) { const lw = A + (B - A) * i / 28, ls = A + (B - A) * j / 28; grid.push([lw, ls, nrm(ev(lw, ls))]); }
    grid.sort((a, b) => a[2] - b[2]);
    const newton = (x, y) => {
      let e = ev(x, y), err = nrm(e);
      for (let it = 0; it < 100 && err > 1e-8; it++) {
        const dh = 1e-6, ex = ev(x + dh, y), ey = ev(x, y + dh);
        const j11 = (ex[0] - e[0]) / dh, j21 = (ex[1] - e[1]) / dh, j12 = (ey[0] - e[0]) / dh, j22 = (ey[1] - e[1]) / dh, det = j11 * j22 - j12 * j21;
        if (!isFinite(det) || Math.abs(det) < 1e-16) break;
        let dx = (-e[0] * j22 + e[1] * j12) / det, dy = (-e[1] * j11 + e[0] * j21) / det;
        const st = Math.max(Math.abs(dx), Math.abs(dy)); if (st > 0.5) { dx *= 0.5 / st; dy *= 0.5 / st; }
        let lam = 1, ok = false;
        for (let k = 0; k < 30; k++) { const e2 = ev(x + lam * dx, y + lam * dy), n2 = nrm(e2); if (n2 < err) { x += lam * dx; y += lam * dy; e = e2; err = n2; ok = true; break; } lam /= 2; }
        if (!ok) break;
      }
      return [x, y, err];
    };
    let best = [grid[0][0], grid[0][1], Infinity];
    for (const g of grid.slice(0, 8)) { const r = newton(g[0], g[1]); if (r[2] < best[2]) best = r; if (best[2] < 1e-6) break; }
    const [x, y, err] = best;
    // err is the log error; < 2% means close enough (coupled stripline has a step in Zodd at S = 5T)
    return { W: Math.exp(x), S: Math.exp(y), ok: err < 0.02, exact: err < 1e-5, err };
  }

  /* ---------- one call for the page ---------- */
  const KIND = { ms: msAnalyze, cms: cmsAnalyze, sl: slAnalyze, csl: cslAnalyze };
  const coupled = k => k === 'cms' || k === 'csl';
  function analyze(kind, p) {
    const r = KIND[kind](p);
    if (coupled(kind)) Object.assign(r, { Zdiff: 2 * r.Zo, Zcomm: r.Ze / 2, Z0: sqrt(r.Ze * r.Zo), k: (r.Ze - r.Zo) / (r.Ze + r.Zo), CdB: -20 * Math.log10((r.Ze - r.Zo) / (r.Ze + r.Zo)), ang: sqrt(r.angE * r.angO) });
    return r;
  }
  // target: {Z0, deg} or {Ze, Zo, deg}. Returns {W, S?, L, ok}
  function synthesize(kind, p, target) {
    let W, S, ok = true;
    let exact = true;
    if (coupled(kind)) { const r = synth2(KIND[kind], p, target.Ze, target.Zo); W = r.W; S = r.S; ok = r.ok; exact = r.exact; }
    else { W = synth1(KIND[kind], p, target.Z0); ok = W != null; }
    if (!ok || !W) return { ok: false, W, S };
    const one = analyze(kind, Object.assign({}, p, { W, S, L: 1 }));            // angle per mm
    const L = target.deg / one.ang;
    return { ok: true, exact, W, S, L };
  }
  // ideal coupled-line coupler numbers from coupling in dB
  function fromCoupling(CdB, z0) { const c = pow(10, -CdB / 20); return { Ze: z0 * sqrt((1 + c) / (1 - c)), Zo: z0 * sqrt((1 - c) / (1 + c)), c }; }
  return { analyze, synthesize, fromCoupling, coupled, ellK };
})();
if (typeof module !== 'undefined') module.exports = TL;
