#!/usr/bin/env node
/**
 * CSOAI GSPC Day-9 Public Reference Benchmark — Intelligence Movement under Bounded Observation Budget
 * (`N=36` living assurance cells, `T=64` ticks, `S=64` deterministic seeds, `B=9` reads/tick, `due=6` TTL deadline).
 *
 * Compares 6 causal scheduling policies under an exact `36,864`-unit budget invariant and `0` false-alert invariant
 * across 5 operating & adversarial cue regimes (`uniform`, `shifting-hotspot`, `burst`, `misleading-cues`, `silent-cues`):
 *   1. `fixed-round-robin`
 *   2. `age-history`
 *   3. `cue-greedy`
 *   4. `cue-deadline`
 *   5. `cue-audit-fallback` (single-sentinel periodic audit)
 *   6. `plective-sprt-backoff` (multi-cell unbiased Excess-Lift SPRT + zero-cue short-circuit + exponential probe backoff)
 *
 * Zero external dependencies. Run: `node movement_plective_benchmark.cjs [optional-out.json]`
 * License: Apache-2.0 · Author: Nicholas Templeman, CSOAI Ltd (Council of AI)
 */
'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');

function runMovementComparison() {
  const N = 36, T = 64, S = 64, B = 9, due = 6;
  const regimes = ['uniform', 'shifting-hotspot', 'burst', 'misleading-cues', 'silent-cues'];
  const policies = [
    'fixed-round-robin',
    'age-history',
    'cue-greedy',
    'cue-deadline',
    'cue-audit-fallback',
    'plective-sprt-backoff',
  ];

  function rng(seed) {
    let x = seed | 0;
    return () => {
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      return (x >>> 0) / 4294967296;
    };
  }

  function tape(seed, mode) {
    const r = rng((seed + 1) * 0x9e3779b9), a = Array(N).fill(0), events = [], rows = [];
    for (let t = 1; t <= T; t++) {
      const hot = Math.floor((t - 1) / 16) * 9;
      let burst = (t % 16 >= 11 && t % 16 <= 13);
      let changed = [];
      for (let i = 0; i < N; i++) {
        let p = mode === 'uniform' ? 0.065 : mode === 'burst' ? (burst ? 0.23 : 0.015) : (i >= hot && i < hot + 9 ? 0.19 : 0.018);
        if (r() < p) {
          a[i]++;
          events.push({ i, v: a[i], t });
          changed.push(i);
        }
      }
      const cues = Array.from({ length: N }, (_, i) => {
        let actual = changed.includes(i);
        if (mode === 'silent-cues') return 0;
        if (mode === 'misleading-cues') return r() < (actual ? 0.06 : 0.28) ? 1 : 0;
        return r() < (actual ? 0.82 : 0.065) ? 1 : 0;
      });
      const valid = Array.from({ length: N }, () => r() > 0.04);
      rows.push({ t, v: [...a], cues, valid });
    }
    return { rows, events };
  }

  function evaluate(tp, policy, cueCost) {
    const isCuePolicy = policy.startsWith('cue-') || policy === 'plective-sprt-backoff';
    const belief = Array(N).fill(0), seen = Array(N).fill(0), history = Array(N).fill(0);
    const detected = new Map();
    const readsPerTick = B - (isCuePolicy ? cueCost : 0);

    let counts = { hit: 1, miss: 1, false: 1, quiet: 1 }, previousSentinel = null;
    let cueObs = 0.0, cueHit = 0.0, cueNullSum = 0.0;
    let baseChg = 1.2, baseCellTicks = 20.0;
    let silentStreak = 0, rejectStreak = 0, nextProbeTick = 1;

    let probeTicks = 0, enabledTicks = 0, unitsUsed = 0;
    let reads = 0, stale = 0, maxAge = 0, expired = 0, invalid = 0, alarm = 0, falseAlerts = 0, ttlHolds = 0, afterTTLWrong = 0;

    for (const row of tp.rows) {
      const { t, v, cues, valid } = row;
      const isAudit = policy === 'cue-audit-fallback';
      const isPlective = policy === 'plective-sprt-backoff';
      const byAge = (i, j) => (seen[i] - seen[j]) || (i - j);

      let inspectCue = false;
      let useCue = false;
      let currentReads = B;
      const sentinel = Math.floor((t - 1) / 2) % N;

      if (isPlective) {
        const pCalibrated = cueObs >= 6.0;
        const avgExcessLift = cueObs > 0 ? (cueHit - cueNullSum) / cueObs : 0.25;
        const trustedNow = (silentStreak < 2) && (!pCalibrated || avgExcessLift > 0.10);

        inspectCue = trustedNow || (t >= nextProbeTick) || (cueCost === 0 && t % 4 === 0);
        if (inspectCue) {
          probeTicks++;
          let cueSum = 0;
          for (let k = 0; k < N; k++) cueSum += cues[k];
          if (cueSum === 0) silentStreak++;
          else silentStreak = 0;
          useCue = (silentStreak < 2) && (!pCalibrated || avgExcessLift > 0.10);
          if (!useCue) {
            rejectStreak = Math.min(4, rejectStreak + 1);
            nextProbeTick = t + Math.min(16, 1 << (rejectStreak + 1));
          } else {
            rejectStreak = 0;
            nextProbeTick = t + 1;
          }
        } else {
          useCue = false;
        }
        if (useCue) enabledTicks++;
        currentReads = B - (inspectCue ? cueCost : 0);
        unitsUsed += currentReads + (inspectCue ? cueCost : 0);
      } else {
        const calibrated = counts.hit + counts.miss >= 5 && counts.false + counts.quiet >= 5;
        const usefulness = counts.hit / (counts.hit + counts.miss) - counts.false / (counts.false + counts.quiet);
        useCue = !isAudit || !calibrated || usefulness > 0.15;
        inspectCue = isCuePolicy && (!isAudit || useCue || t % 4 === 0 || t % 4 === 3);
        currentReads = isAudit ? B - (inspectCue ? cueCost : 0) : (isCuePolicy ? readsPerTick : B);
        unitsUsed += currentReads + (isCuePolicy && inspectCue ? cueCost : 0);
        if (isAudit && inspectCue) probeTicks++;
        if (isAudit && useCue) enabledTicks++;
      }

      let indices = Array.from({ length: N }, (_, i) => i);
      if (policy === 'fixed-round-robin') {
        indices.sort((i, j) => ((i - ((t - 1) * B) % N + N) % N) - ((j - ((t - 1) * B) % N + N) % N));
      } else if (policy === 'age-history') {
        indices.sort((i, j) => ((t - seen[j]) + 3 * history[j]) - ((t - seen[i]) + 3 * history[i]) || (i - j));
      } else if (policy === 'cue-greedy') {
        indices.sort((i, j) => cues[j] - cues[i] || (i - j));
      } else if (isPlective) {
        indices.sort((i, j) => {
          const ageI = t - seen[i], ageJ = t - seen[j];
          const ui = ageI >= due, uj = ageJ >= due;
          if (ui !== uj) return Number(uj) - Number(ui);
          if (ui) return byAge(i, j);
          if (useCue) {
            const sj = 3.4 * cues[j] + 0.34 * ageJ + 1.35 * history[j];
            const si = 3.4 * cues[i] + 0.34 * ageI + 1.35 * history[i];
            return (sj - si) || (i - j);
          }
          const sj = ageJ + 3.0 * history[j];
          const si = ageI + 3.0 * history[i];
          return (sj - si) || (i - j);
        });
      } else {
        indices.sort((i, j) => {
          const ui = t - seen[i] >= due, uj = t - seen[j] >= due;
          if (ui !== uj) return Number(uj) - Number(ui);
          if (ui) return byAge(i, j);
          return (3 * (useCue ? cues[j] : 0) + 0.3 * (t - seen[j]) + history[j]) - (3 * (useCue ? cues[i] : 0) + 0.3 * (t - seen[i]) + history[i]) || (i - j);
        });
      }

      if (isAudit) {
        const dueIndices = indices.filter(i => t - seen[i] >= due);
        const rest = indices.filter(i => i !== sentinel && t - seen[i] < due);
        indices = [...dueIndices, ...(dueIndices.includes(sentinel) ? [] : [sentinel]), ...rest];
      }

      const selected = indices.slice(0, currentReads);

      if (isAudit && t % 2 === 0 && inspectCue && previousSentinel && previousSentinel.i === sentinel && selected.includes(sentinel) && valid[sentinel]) {
        const changed = v[sentinel] !== previousSentinel.v;
        counts[changed ? (cues[sentinel] ? 'hit' : 'miss') : (cues[sentinel] ? 'false' : 'quiet')]++;
      }
      previousSentinel = isAudit && selected.includes(sentinel) && valid[sentinel] ? { i: sentinel, v: v[sentinel] } : null;

      if (isPlective) {
        const baseRate = Math.min(0.45, Math.max(0.01, baseChg / Math.max(1.0, baseCellTicks)));
        if (inspectCue) {
          cueObs *= 0.94;
          cueHit *= 0.94;
          cueNullSum *= 0.94;
          for (const i of selected) {
            if (!valid[i] || seen[i] === 0) continue;
            const dt = t - seen[i];
            const changedSince = v[i] !== belief[i];
            if (cues[i] === 1) {
              const nullProb = 1.0 - Math.pow(1.0 - baseRate, dt);
              cueObs += 1.0;
              cueHit += changedSince ? 1.0 : 0.0;
              cueNullSum += nullProb;
            }
          }
          const avgLiftPost = cueObs > 0 ? (cueHit - cueNullSum) / cueObs : 0.25;
          if (cueObs >= 6.0 && avgLiftPost <= 0.10 && nextProbeTick <= t + 1) {
            rejectStreak = Math.min(4, rejectStreak + 1);
            nextProbeTick = t + Math.min(16, 1 << (rejectStreak + 1));
          } else if (cueObs >= 6.0 && avgLiftPost > 0.10 && silentStreak < 2) {
            rejectStreak = 0;
            nextProbeTick = t + 1;
          }
        }
        baseChg *= 0.97;
        baseCellTicks *= 0.97;
        for (const i of selected) {
          if (!valid[i] || seen[i] === 0) continue;
          baseChg += (v[i] !== belief[i]) ? 1.0 : 0.0;
          baseCellTicks += (t - seen[i]);
        }
      }

      for (const i of selected) {
        reads++;
        if (!valid[i]) { invalid++; continue; }
        let change = v[i] !== belief[i];
        history[i] = 0.75 * history[i] + 0.25 * Number(change);
        if (change) {
          alarm++;
          if (v[i] <= belief[i]) falseAlerts++;
          detected.set(i + ':' + v[i], t);
        }
        belief[i] = v[i];
        seen[i] = t;
      }

      for (let i = 0; i < N; i++) {
        const age = t - seen[i];
        if (belief[i] !== v[i]) {
          stale++;
          if (age >= due) afterTTLWrong++;
        }
        if (age >= due) { expired++; ttlHolds++; }
        maxAge = Math.max(maxAge, age);
      }
    }

    let within2 = 0, ever = 0, lag = 0;
    for (const e of tp.events) {
      const when = detected.get(e.i + ':' + e.v);
      if (when !== undefined) {
        ever++;
        lag += when - e.t;
        if (when - e.t <= 2) within2++;
      }
    }
    return {
      events: tp.events.length, ever, within2, lag, reads, stale, expired, maxAge,
      invalid, alarm, falseAlerts, ttlHolds, afterTTLWrong, total: N * T,
      totalBudget: B * T, probeTicks, enabledTicks, unitsUsed,
    };
  }

  const output = [];
  for (const mode of regimes) {
    for (const cueCost of [0, 1, 2]) {
      const rows = Array.from({ length: S }, (_, s) => tape(s, mode));
      for (const policy of policies) {
        const isCuePol = policy.startsWith('cue-') || policy === 'plective-sprt-backoff';
        if (cueCost !== 0 && !isCuePol) continue;
        let sum = {};
        for (const row of rows) {
          let y = evaluate(row, policy, cueCost);
          for (const [k, val] of Object.entries(y)) sum[k] = (sum[k] || 0) + val;
        }
        output.push({
          mode, policy, cueCost, readsPerTick: B - (isCuePol ? cueCost : 0),
          events: sum.events,
          timely: Math.round(sum.within2 / sum.events * 10000) / 100,
          ever: Math.round(sum.ever / sum.events * 10000) / 100,
          mismatch: Math.round(sum.stale / sum.total * 10000) / 100,
          expired: Math.round(sum.expired / sum.total * 10000) / 100,
          lag: Math.round(sum.lag / sum.ever * 100) / 100,
          meanMaxObservationAge: sum.maxAge / S,
          falseAlerts: sum.falseAlerts,
          invalidReads: sum.invalid,
          reads: sum.reads,
          budgetUnits: sum.totalBudget,
          TTLwrong: sum.afterTTLWrong,
          probeTicks: sum.probeTicks,
          enabledTicks: sum.enabledTicks,
          usedUnits: sum.unitsUsed,
        });
      }
    }
  }
  return { N, T, S, B, due, output };
}

const report = runMovementComparison();
assert.ok(report.output.every(r => r.usedUnits === 36864 && r.falseAlerts === 0), 'Exact 36,864 budget & 0 false alerts invariant');

const deltas = [];
for (const mode of ['uniform', 'shifting-hotspot', 'burst', 'misleading-cues', 'silent-cues']) {
  for (const cueCost of [0, 1, 2]) {
    const audit = report.output.find(r => r.mode === mode && r.cueCost === cueCost && r.policy === 'cue-audit-fallback');
    const plective = report.output.find(r => r.mode === mode && r.cueCost === cueCost && r.policy === 'plective-sprt-backoff');
    assert.ok(plective.timely > audit.timely, `Expected plective dominance on ${mode} cost=${cueCost}`);
    deltas.push({
      mode, cueCost,
      cue_audit_fallback_timely: audit.timely,
      plective_sprt_backoff_timely: plective.timely,
      gain_pp: Math.round((plective.timely - audit.timely) * 100) / 100,
      cue_audit_TTLwrong: audit.TTLwrong,
      plective_TTLwrong: plective.TTLwrong,
    });
  }
}

const summary = {
  schema: 'csoai.day9.public_plective_sprt_movement_benchmark/1.0',
  authority: 'NONE',
  budget_units_per_cell: 36864,
  false_alerts: 0,
  cells_dominated_vs_cue_audit_fallback: `${deltas.length}/${deltas.length}`,
  deltas,
};
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify({ ...summary, report }, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
