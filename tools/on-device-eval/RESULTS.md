# Gemini Nano in iCalPad's basic mode: results (2026-12-21)

Question: how often does the basic mode, with Chrome's built-in model (Gemini Nano, free, on the user's computer), give a worksheet whose results are right?

## Setup

- Gemini Nano through Chrome's Prompt API (Chrome 159), with image input and a JSON schema for the answer (`responseConstraint`), on Sam's home PC (RTX 3080 Ti). The runner (`run.js`) loads into an iCalPad page and uses the page's own math engine. Nothing was stored in the browser.
- Each case was asked 3 times, each time in a fresh copy of the session.
- **First requests** are scored by the numbers iCalPad computes from the worksheet built from the answer: every expected quantity must appear (any name, same dimension, within 0.5 %), plus the OK or NG of a check and the roots of a solve; out-of-scope requests must be refused. **Follow-ups** start from a fixed worksheet and are scored on the whole worksheet afterwards: every value, every formula name, the number of checks and, where asked, a result's unit. Scoring: `score.js`, checked by `selftest.js`.
- **Nano alone**: the answer only parsed and completed. **With rules**: as the app uses it, with iCalPad's code rules (`src/73-basic.js`): checks on first answers, guards and phrases on follow-ups, and the out-of-scope check made before the model is asked.
- Cases (`cases.js`): **dev** (20 first requests, 6 of them handwritten pictures, and 20 follow-ups), the set the rules may be tuned on; **held-out A** (8 + 8), written with dev before the first real run and never used for tuning; **held-out B** (8 + 8), written after the rules were tuned on dev, before B was first run.

## Results

| Round | Rules | Set | First requests: Nano alone | with rules | Follow-ups: Nano alone | with rules |
|---|---|---|---|---|---|---|
| 1 | first version | dev | 40 of 60 (67 %) | 43 of 60 (72 %) | 54 of 60 (90 %) | 51 of 60 (85 %) |
| 2 | tuned on round 1's dev failures | held-out A | 19 of 24 (79 %) | 19 of 24 (79 %) | 21 of 24 (88 %) | **24 of 24 (100 %)** |
| 2 | same | held-out B | 16 of 24 (67 %) | 15 of 24 (63 %) | 21 of 24 (88 %) | 20 of 24 (83 %) |
| 2 | same | dev | 43 of 60 (72 %) | 48 of 60 (80 %) | 51 of 60 (85 %) | 60 of 60 (100 %) |
| 2, scored again | released rules (after two rounds of fixes from the tester and one rule from B's failures) | held-out B | 16 of 24 | 21 of 24 (88 %) | 21 of 24 | 23 of 24 (96 %) |

Round 2's answers were scored again with the released rules without asking the model again (`rescore.js`); held-out A and dev score the same as in round 2.

Time per answer (round 2, 216 answers): median 8.7 s, 90 % within 16.5 s, slowest 28 s. The first answer after loading the page took 10–23 s. Gemini Nano always returned valid JSON (the schema forces it).

**Read these numbers with care.**
- The fair measures are round 2 on **held-out A** (cases written before any real run) and on **held-out B** as first scored (cases written after the tuning). On new requests, expect about **two in three to four in five first requests** to give the right results, and most follow-ups that name a value with its unit to work.
- In round 1 the follow-up rules made things worse (51 against 54): they undid two right answers of the model ("rename L to L_span" left two checks; "double the load" was put back). Both were fixed for round 2.
- On held-out B as first scored, the rules were again slightly worse than the model alone: one "convert 60 mph to m/s" answer defined `v` from itself and the rules kept the wrong line, and "make the beam 7.5 m long" was put back because the message named neither L nor "span". Both are fixed in the released rules, so the last row is tuned on B and is no longer a held-out measure.
- The follow-up cases mostly name a value and its unit. Code alone reads those: if the model had returned every worksheet unchanged, the released rules would still pass 34 of the 36 follow-up cases. So the follow-up scores say more about the code rules than about the model; Gemini Nano alone got 93 of 108 follow-ups right in round 2.
- All cases were written by the same author as the rules, in plain English, about short textbook problems. Real requests will be messier.

## Per case (round 2, released rules; right of 3 tries: Nano alone / with rules)

| Case | Alone | Rules | Notes |
|---|---|---|---|
| T1 beam M, deflection, check | 2 | 2 | |
| T2 20 ft beam, 2 kip/ft | 3 | 3 | |
| T3 rectangle area and perimeter | 3 | 3 | |
| T4 quadratic | 3 | 3 | |
| T5 average speed | 3 | 3 | |
| T6 rod stress | 2 | 2 | |
| T7 psi to kPa | 3 | 3 | |
| T8 potential energy | 0 | 2 | gravity written as a bare 9.8: the rules give it its unit |
| T9 cantilever moment | 3 | 3 | |
| T10 water pressure | 0 | 0 | leaves out g (ρ h instead of ρ g h); iCalPad reports the unit error |
| T11 kinetic energy | 3 | 3 | |
| T12 Ohm current | 3 | 3 | |
| T13 rectangle I | 0 | 0 | names the width w, then uses b; iCalPad reports "no value yet for b" |
| T14 essay (out of scope) | 3 | 3 | |
| H1 beam sketch | 3 | 3 | |
| H2 projectile sketch | 3 | 3 | |
| H3 circle sketch | 3 | 3 | |
| H4 Ohm sketch (Ω, A) | 3 | 3 | |
| H5 buckling sketch | 0 | 0 | reads π² as π |
| H6 kinetic energy sketch | 0 | 3 | m for the mass hides meters: renamed m_1 |
| F1–F20 follow-ups | 51 of 60 | 60 of 60 | the model never applies "remove the deflection check" or "change the speed to 30 m/s", and misses "V = wL/2", "show the range in ft" and "show sigma in ksi" once each; the rules apply them |
| A1 cable stress | 2 | 2 | |
| A2 cylinder volume | 3 | 3 | |
| A3 heater energy | 3 | 3 | |
| A4 midspan point load | 3 | 3 | |
| A5 travel time | 3 | 3 | |
| A6 linear equation | 2 | 2 | |
| A7 weight of a person | 0 | 0 | wrong formula every time |
| A8 free-body diagram (out of scope) | 3 | 3 | |
| AF1–AF8 follow-ups | 21 of 24 | 24 of 24 | the model does not remove the check; the rules do |
| B1 bar elongation | 1 | 1 | wrong formula (δ = F L / (E A) not used) |
| B2 hoop stress | 2 | 2 | |
| B3 pump power | 3 | 3 | |
| B4 natural frequency | 1 | 3 | m for the mass hides meters |
| B5 mph to m/s | 3 | 3 | |
| B6 quadratic | 3 | 3 | |
| B7 section modulus | 3 | 3 | |
| B8 translate (out of scope) | 0 | 3 | the model builds a worksheet; the app refuses before asking it |
| BF1–BF7 follow-ups | 21 of 21 | 21 of 21 | |
| BF8 triple the load | 0 | 2 | the model adds P_new := 3 P instead of changing P; the rules change P but keep its extra line once |

Round 1 (first rules), dev, per case: T1 3/3, T2 2/3, T8 0/3, T10 0/3, T11 2/3, T13 0/3, H4 0/3 (Ω and A were not read as units), H5 0/3, H6 0/3 alone and 3/3 with rules, F6 1/3 alone and 3/3 with rules, F7 3/3 alone and 0/3 with rules, F8 2/3, F9 3/3 alone and 0/3 with rules, F13 2/3 alone and 3/3 with rules, F20 1/3; every other case 3/3.

## What changed after round 1, and why

- Unit names: Ω and A (as written on the Ohm sketch), ohms, amps, volts, watts.
- Gravity written as a bare 9.8 or 32.2 in a formula gets its unit.
- A check or result line that a rename made identical to another is written once (round 1's double check).
- "Load" counts as naming the value labelled "uniform load" (round 1's "double the load").
- "Show X in UNIT" sets that result line's unit; "V = wL/2" gives the new formula the name in the message.
- A rule that replaced an undefined name with the only unused value was tried and removed: the independent tester showed it can silently use the wrong value.
- After round 2: a value computed from itself (`v := v·1609.34/3600`, `F := F`) is left out (from held-out B), and "make the beam 7.5 m long" is read when there is one length (from the tester's report, after B's failure had been seen).

## Live run on hse95.github.io (2026-12-21)

On the live site in Sam's Chrome, with the handwritten beam sketch (`images/beam.png`) and four follow-ups. Every number checked by hand. Sam's own worksheet and settings were saved first and put back afterwards.

| Message | Gemini Nano + iCalPad | By hand | Time |
|---|---|---|---|
| (sketch: w = 15 kN/m, L = 5 m, M = w L² / 8) | read w = 15 kN/m and L = 5 m from the picture; M = 46.875 kN·m | 15 × 5² / 8 = 46.875 | 16.6 s (first answer) |
| Make the span 6 m | L: 5 m → 6 m; M = 67.5 kN·m | 15 × 6² / 8 = 67.5 | 3.4 s |
| Increase the load by 5 kN/m | w: 15 → 20 kN/m; M = 90 kN·m | 20 × 6² / 8 = 90 | 7.1 s |
| Show the moment in kip*ft | M = 66.3806 kip·ft | 90 / 1.355818 = 66.3806 | 5.1 s |
| Also find the end shear V = wL/2 | **1.2.0: wrong.** Gemini Nano wrote V as a value of 2 kN (the 2 of "/2"). | 20 × 6 / 2 = 60 | 5.3 s |
| the same, on 1.2.1 after a reload | V := w·L/2 = 60 kN | 60 | 16.0 s (first answer after the reload) |

1.2.1 uses the formula a follow-up message gives (`V = wL/2`), whatever the model does with it. The run also showed two wording problems, fixed in 1.2.1: a value changed by the message was marked "assumed", and a result shown in another unit was listed as one line removed and one added.

## Running it again

`node tools/on-device-eval/build.js` writes `eval.bundle.js` and `rescore.bundle.js`. Put them where the page can fetch them (for example a temporary branch, then raw.githubusercontent.com), open iCalPad in desktop Chrome with Gemini Nano downloaded, and in the console load the bundle with `(0, eval)(await (await fetch(url)).text())`, then `__evStart('heldA', 3)`, `__evStatus()`, `__evRows(0, 20)`, `__evFailures('heldA')`.
