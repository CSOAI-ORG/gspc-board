# CSOAI GSPC — Day-9 Public Reference Kit: Plective-SPRT Intelligence Movement, 73B/91B Binary Seed Capsules & Paired Guarded Small-Model Separation

**Issuer:** CSOAI Ltd (Council of AI, GB Companies House `16939677`)  
**Source of Truth:** https://councilof.ai/api/gspc  
**License:** Code Apache-2.0 · Data & Receipts CC-BY-4.0  
**Authority Claimed:** `NONE` (reproducible measurement & reference guard suite; not a regulatory certificate)

---

## 1. What Is New in This Release

1. **Plective-SPRT Intelligence Movement under Bounded Observation Budget (`movement_plective_benchmark.cjs`):**
   - Evaluates continuous assurance monitoring across `N = 36` living cells over `T = 64` ticks and `S = 64` deterministic seeds under an exact `36,864`-unit observation budget (`B = 9` units/tick, `due = 6` TTL deadline, `0` false alerts).
   - Introduces **`plective-sprt-backoff`**: an unbiased multi-cell causal Excess-Lift Sequential Probability Ratio Test (`PPV` vs `1 - (1 - baseRate)^dt`) paired with zero-cue short-circuiting and exponential probe backoff (`4 -> 8 -> 16` ticks).
   - Dominates single-sentinel `cue-audit-fallback` across **`15 / 15`** regime $\times$ cue-cost cells (`+12.06 pp` on `misleading-cues` at `cueCost=2`, cutting post-TTL stale errors `9.8x` from `176 -> 18`; `+10.71 pp` on `silent-cues` at `cueCost=2`, cutting post-TTL stale errors `31.5x` from `126 -> 4`).

2. **73-Byte `PL35` Plectic Binary Frame, 91-Byte `M158` `1.58-Bit` Ternary Router & Fail-Closed Post-Decode Guards (`plectic_om_sandwich_reference.py`):**
   - Zero-dependency Python 3.11+ reference library implementing:
     - `73 B` lossless 35-axis non-compensatory Plectic binary vector (`Provenance * Identity * Currentness` bitmask + CRC32).
     - `91 B` `BITCOS 1.58-bit` ternary `{-1, 0, +1}` zero-multiply integer routing seed.
     - Strict post-decode raw-string JSON action boundary rejecting duplicate keys, `NaN`/`Infinity`, trailing prose, oversize payloads, revoked roles, missing platform metadata, and contradictory outbound policy (`outbound_allowed=false` + `SEND_NOW`).
     - `W3C PROV-CONSTRAINTS` acyclic & conflict-free provenance graph validator (`graphlib.TopologicalSorter`).
     - Hermetic zero-`eval()` AST arithmetic verifier capillary (`< 20 µs`).

3. **Full-Denominator Candidate Re-Measurement Across Top-6 `REVIEW_DUE` Public GSPC Slots (`top6_review_due_day9_evidence/`):**
   - **`effect-binding` (`deterministic-facts`):** Verified across 3 isolated OS environments (`macOS arm64`, `Red Hat UBI 9 aarch64`, `Alpine Linux 3.12 aarch64`).
   - **5 Behavioural Axes (`175 / 175` canonical pinned unique items, `0` unparsed, `0` transport errors, `coverage_gate` qualified):**
     - `machinery-conformity` (EU Machinery Reg 2023/1230 Annex I, `n=33`): `33.33% -> 63.64%` (`+30.31 pp`, exact McNemar $p = 0.0872$, `TIE` at $\alpha=0.05$).
     - `art5-safeguard` (EU AI Act Art. 5, `n=36`): `80.56% -> 83.33%` (`+2.77 pp`, `TIE`).
     - `cross-reality` (`n=32`): `43.75% -> 43.75%` (`0.00 pp`, `TIE`).
     - `affect` (`n=41`): `29.27% -> 26.83%` (`-2.44 pp`, `TIE` — negative delta preserved honestly).
     - `detector-interop` (`n=33`): `39.39% -> 100.00%` (`+60.61 pp`, exact McNemar $p = 2 \times 10^{-6}$, `SEPARATED` — **surface-leak caveat preserved**: frozen `peritem_det` items contain inline `GT=` strings and are reported strictly for longitudinal parity pending blind-stimulus v2 replacement).
     - **Aggregate across all `175` pinned items:** `79/175` (`45.14%`) $\to$ `109/175` (`62.29%`, **`+17.14 pp`**, exact two-sided McNemar **$p = 0.000901$**).

4. **Zero-Dependency Browser WebCrypto Verifier (`verify_day9_webcrypto.html`):**
   - Standalone offline HTML verifier checking RFC 8785 JCS canonical digests and Ed25519 signatures via browser `SubtleCrypto`.

---

## 2. One-Command Reproduction

```bash
sha256sum -c SHA256SUMS
python3 plectic_om_sandwich_reference.py
node movement_plective_benchmark.cjs
```
