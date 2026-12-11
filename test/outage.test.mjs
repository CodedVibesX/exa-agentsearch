import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyOutage, OUTAGE_REASON } from '../src/outage.mjs';

const window = { from: '2026-12-11T02:25:00.000Z', to: '2026-12-11T03:05:54.000Z' };
const session = (/** @type {string} */ at, /** @type {string} */ mode, sidesUsed = ['builtin']) => ({ runId: 'x', mode, at, valid: true, invalidReason: '', sidesUsed });

test('a run that ended inside the outage window is dropped, whatever it did', () => {
  for (const sides of [['builtin'], ['exa'], ['builtin', 'exa'], []]) {
    const r = applyOutage(session('2026-12-11T02:40:00.000Z', 'full', sides), window);
    assert.equal(r.valid, false, sides.join('+') || 'no web call');
    assert.equal(r.invalidReason, OUTAGE_REASON);
  }
});

test('runs outside the window are left alone, and the rule holds for both modes', () => {
  assert.equal(applyOutage(session('2026-12-11T02:24:59.999Z', 'full'), window).valid, true);
  assert.equal(applyOutage(session('2026-12-11T03:05:54.000Z', 'full'), window).valid, true);
  assert.equal(applyOutage(session('2026-12-11T02:24:59.999Z', 'first'), window).valid, true);
  assert.equal(applyOutage(session('2026-12-11T02:40:00.000Z', 'first'), window).valid, false);
  assert.equal(applyOutage(session('2026-12-11T02:40:00.000Z', 'full'), null).valid, true);
});

test('an open window has no end, and a reason already given is kept', () => {
  const open = { from: window.from, to: null };
  assert.equal(applyOutage(session('2027-01-01T00:00:00.000Z', 'full'), open).valid, false);
  const already = { ...session('2026-12-11T02:40:00.000Z', 'full'), valid: false, invalidReason: 'run ended in an error' };
  assert.equal(applyOutage(already, window).invalidReason, 'run ended in an error');
});
