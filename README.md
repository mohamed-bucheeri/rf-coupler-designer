# RF Coupler Designer

**Live site:** https://mohamed-bucheeri.github.io/rf-coupler-designer/

A browser calculator that designs RF power dividers and hybrid couplers for the band you need. Enter the frequency band, pick a circuit and how you will build it, and it gives you buildable part values or track sizes. It then simulates the result across your band, explains every number, and tells you when a method stops working.

[![RF Coupler Designer: a 2-section microstrip Wilkinson divider with its results and schematic](docs/screenshot.png)](https://mohamed-bucheeri.github.io/rf-coupler-designer/)

Built by Mohamed Bucheeri, Communications and Networks Engineering, Bahrain Polytechnic.

Useful if you are looking for a: Wilkinson power divider / power splitter calculator, branch-line or quadrature (90°) hybrid coupler calculator, rat-race (180°) hybrid calculator, coupled-line or tandem directional coupler calculator, microstrip and stripline width calculator, or an RF design tool that exports to Qucs-S, EasyEDA and KiCad.

## What it designs

| Circuit | Built with |
|---|---|
| Wilkinson power divider, 2 to 8 outputs (star or tree), 1, 2 or 3 sections, equal or unequal split | L and C parts, microstrip, stripline |
| Branch-line 90° hybrid, 1, 2 or 3 sections (2, 3 or 4 branches) | L and C parts, microstrip, stripline |
| Rat-race 180° hybrid | L and C parts, microstrip, stripline |
| Coupled-line 90° coupler, any coupling (1–30 dB), 1 section or 2–3 sections in tandem | microstrip, stripline |
| Wideband quad (90°) splitter for bands a branch-line cannot cover (such as 10–30 MHz): a Wilkinson followed by a low-pass arm and a high-pass arm, 1, 2 or 3 sections | L and C parts |

The coupled-line coupler finds the width and gap of each section (Kirschning–Jansen / Cohn), uses Shelton's tandem connection so a 3 dB hybrid can be made from looser, etchable sections, and picks the coupling per section that gives the best balance across your band (equal ripple). Its board model uses the full even/odd-mode coupled-line 4-port with dispersion and loss, and the Qucs-S files use MCOUPLED (microstrip) or CTLIN. There is no board layout export for it; draw it from the width, gap and length.

The wideband quad does the same job as a quad coupler, with three ports (input, 0° and +90° outputs). The power that a branch-line sends to the 50 Ω load on its isolated port is absorbed by resistors inside. You set how much phase error and imbalance to allow. After the search, the standard values are moved again on random builds, so that as many real builds as possible pass, not only the perfect one.

**Use the inductors you have:** type single values (for example 470, 680 nH) and/or a kit with every value up to a limit, and any L-C design is built from those, in series where needed, with their losses included.

**Checked design:** the 10–30 MHz wideband quad from 470 nH and 270 nH inductors comes with values picked by a longer offline search (2560 inductor sets, tuned for the highest pass rate) and checked in Qucs-S and with an EM simulation (openEMS) of a 50 × 25 mm FR-4 test board: SWR 1.35 or better, 82° to 96° between the outputs, isolation 16 dB.

**The load on port 4:** for branch-line and coupled-line couplers the parts list now includes the 50 Ω load that the isolated port needs.

The Wilkinson, branch-line and rat-race also take an **unequal power split** (for example output 1 gets 3 dB more than output 2), from −10 to +10 dB, as a single-section design.

For each design it shows:

- **Summary first:** pass or miss against your target, the key numbers, and anything that needs attention. Details sit in tabs: Parts, Performance, Tolerance, How it was calculated, Limits and sources.
- **Schematic and parts list** (or track widths and lengths), with formula values, optimised values and the standard E-series values to buy.
- **S-parameter curves** across the band, with the textbook-formula design as a dashed overlay.
- **Tolerance check:** 200 simulated builds with parts picked at random inside their tolerances.
- **Warnings** such as a lumped low-pass cutoff inside your band, tracks too narrow to make, or lines too long for a board.
- **Take the copper to your PCB tool:** export the board layout for EasyEDA (Standard JSON with the copper as solid filled regions on the top layer), as DXF (R12, mm; COPPER, RESISTORS, JUMPER and NOTES layers) for EasyEDA, Altium or KiCad, or as a KiCad footprint (.kicad_mod) with filled copper, a pad per port, a net tie and the resistor sites marked.
- **Only have a 2-port VNA?** A planner lists every port pair to measure (which VNA port goes where, which ports get a 50 Ω load), takes one .s2p per pair (reversed cables allowed, grids interpolated), merges them into the full N-port and compares it with the design.
- **Save the simulated results:** Touchstone 1.1 (.s2p to .s9p) of the board or ideal response, 401 points, with the port map in the header.
- **Start from an example:** one-click ready-made designs (10–30 MHz L-C Wilkinson, 10–30 MHz wideband quad (with any inductors, or from 470 and 270 nH ones), 2.5 GHz 2-section branch-line, 675 MHz rat-race, 2.4 GHz 4-way tree, 3 dB unequal Wilkinson, 2.5 GHz 10 dB coupler), all meeting a 15 dB target. Pick “My own design” to type your own values; the menu switches back to it as soon as you change one.
- **N-way Wilkinson (3 to 8 outputs):** the textbook star (N arms of Z₀·√N, resistors of Z₀ to one centre point) or a tree of 2-way stages that lies flat on a PCB. Odd counts use an unequal stage; short paths get Z₀ phase-matching lines. Every output pair is checked for isolation, plus amplitude and phase spread. Lumped or lines, with schematic, Qucs-S export, tolerance analysis and a to-scale board preview (the star shows its centre-point jumper; the tree equalises the 50 Ω track length to every output).
- **Line calculator:** a second tool for microstrip, coupled microstrip, stripline and coupled stripline. Analyze (W, S, L to Z even, Z odd, effective εr, delay, losses, Zdiff) and synthesize (impedances to W, S, L), using the same published models as the KiCad PCB calculator. A coupling-in-dB helper fills Z even and Z odd, with an 8.34 dB button for each half of a 3 dB tandem.
- **What if? tab:** a slider for every part and track (−50% to +50%), plus one that moves all L and C or all line lengths together. The design and the changed version are drawn on top of each other, with a plain explanation of why that part matters and what changed in your band.
- **Print or save as PDF:** a clean A4 sheet with your inputs, the result, schematic, layout, parts or track table, charts, tolerance and every calculation step.
- **Board layout preview:** for microstrip and stripline, a to-scale top view of the copper (round Wilkinson arms, branch-line ladder, rat-race ring) with a scale bar, the overall size, hover details and tracks below the fab limit in red.
- **Open it in Qucs-S:** download a ready-to-run Qucs-S schematic of the design, drawn as the real wired circuit with ports, an S-parameter sweep, equations and a plot. Microstrip designs also get a real-board version with MLIN lines on your substrate, and L-C designs a version with the resistance of every inductor. The file of the wideband quad also has a table for every result, and the worst value of each across the band. Tested in Qucs-S 26.1 and 26.2.
- **Compare with your measurement:** load a Touchstone file (.s2p, .s3p or .s4p) from a VNA or another simulator and see it drawn dotted over the simulation, with measured and simulated worst values side by side. The file never leaves your browser.
- **Shareable links:** the whole design is saved in the address. Use “Copy link to this design” to send a classmate or lecturer the exact setup.
- **How each number was found:** every step with its formula and the numbers filled in.

## Why it exists

The textbook way to make a lumped Wilkinson (replace each quarter-wave line with L = Z/ω₀ and C = 1/(ω₀Z)) is exact only at the centre frequency. Series inductors with shunt capacitors form a low-pass filter that cuts off at √2·f₀, so for a wide band like 10–30 MHz the formula values reflect most of the power at the top of the band. This tool detects that, optimises all values together across the band, and rounds them to parts you can buy.

## How it works

- **Simulator:** nodal admittance (Y-matrix) analysis of the whole circuit, giving full S-parameters at each frequency. Inductor and capacitor Q are included as series and parallel losses.
- **Lines:** Hammerstad–Jensen microstrip model with Kirschning–Jansen dispersion and conductor and dielectric loss; Cohn's exact stripline formula, with Wheeler's finite-thickness correction.
- **Multi-section Wilkinson:** line impedances by equal-ripple band search; two-section resistors from Cohn's closed-form design; three-section resistors by minimax search.
- **Unequal split:** Wilkinson arms Z₀·√((1+K²)/K³) and K²·that, resistor Z₀·(K+1/K) and quarter-wave output transformers (Pozar); branch-line through arms Z₀·√(1−c²) and branches Z(through)/c; rat-race arms alternating Z₀·√(1+k²) and Z₀·√(1+k²)/k, lower impedance next to the stronger output. Each was checked by simulation for exact split, match and isolation at f₀.
- **Multi-section branch-line:** symmetric ladder of quarter-wave sections; impedances by minimax search over the band (match, isolation, amplitude balance, 90° phase), starting from the exact three-branch solution (Z₀, Z₀·(1+√2), Z₀·√2), with branches capped at 3·Z₀ so they stay buildable.
- **Wideband quad:** an equal-ripple Wilkinson, then a low-pass π (45° delay) in one arm and a high-pass T (45° advance) in the other, both designed at the geometric centre of the band. All values are then optimised together.
- **Random builds:** for the wideband quad, the standard values are moved one and two at a time on the same set of random builds, keeping what makes more of them pass.
- **Optimiser:** differential evolution, minimising the worst in-band return loss, isolation, amplitude imbalance and phase error.
- **Standard values:** E12/E24/E96 rounding, then a neighbour search that keeps any swap improving the worst in-band point.

Everything runs in the browser. No server, no install.

## Checked against

- Cohn's two-section, 2:1 table: lines 1.6398 and 1.2197 × Z₀, resistors 1.9602 and 4.8204 × Z₀.
- Pozar's 50 Ω microstrip example (εr 2.2, h 1.27 mm): 3.91 mm.
- Pozar's 50 Ω stripline example (εr 2.2, b 3.2 mm): 2.66 mm.
- Steer's 400 MHz lumped Wilkinson: 28.13 nH, 5.627 pF, 100 Ω.
- Three-branch coupler closed form at f₀: perfect match and isolation, 3.01 dB to each output, 90° apart.
- A 10–30 MHz lumped Wilkinson built in Multisim, matching the calculator's AC sweep.
- Qucs-S (qucsator) for the exported files: ideal coupled lines (CTLIN) match exactly; microstrip MCOUPLED boards within |ΔS| 0.02, MTEE/MLIN boards within 0.002, and L-C designs with ideal parts within 0.006 (20 random designs).
- openEMS (3-D field solver) for the 10–30 MHz wideband quad from 470 and 270 nH inductors, on a 50 × 25 mm FR-4 test board: the worst values across the band agree within 0.5 dB.

## Limits

Pads, vias, bends, the connector launch, crossover jumpers and part self-resonance are not modelled (microstrip T-junctions are, when that option is on). Coupled-line widths and gaps come from quasi-static formulas; on real boards the coupling is often 1–2 dB stronger, so check one section in an EM simulator. Treat the result as a strong first design and confirm it in Qucs-S, Multisim or an EM simulator before ordering boards.

## Editing the code

The site is one file, `index.html`, so it can be hosted anywhere. It is built from the files in `src/`:

- `src/engine.js`: simulator, design formulas, line models, optimiser
- `src/ui.js`: form, schematic, charts and explanations
- `src/template.html`: page layout and styles

After editing, run `python3 src/build.py` to regenerate `index.html`.

## Sources

- S. B. Cohn, "A Class of Broadband Three-Port TEM-Mode Hybrids", IEEE Trans. MTT, vol. 16, no. 2, 1968.
- D. M. Pozar, *Microwave Engineering*, 4th ed.
- J. P. Shelton, J. Wolfe and R. Van Wagoner, "Tandem Couplers and Phase Shifters for Multi-Octave Bandwidth", *Microwaves*, April 1965.
- M. Kirschning and R. H. Jansen, coupled microstrip (1984); S. B. Cohn, coupled stripline (1955).
- E. Hammerstad and Ø. Jensen (1980); M. Kirschning and R. H. Jansen (1982), as given in the [Qucs technical papers](https://qucs.sourceforge.net/tech/node75.html).
- R. V. Garver, "Broad-Band Diode Phase Shifters", IEEE Trans. MTT, vol. 20, no. 5, May 1972 (low-pass and high-pass arms of the wideband quad).
- M. Steer, [Wilkinson combiner and divider](https://eng.libretexts.org/Bookshelves/Electrical_Engineering/Electronics/Fundamentals_of_Microwave_and_RF_Design_(Steer)/09:_Passive_Components/9.10:_Wilkinson_Combiner_and_Divider).
- [Microwaves101, multistage Wilkinsons](https://www.microwaves101.com/encyclopedias/multistage-wilkinsons).
