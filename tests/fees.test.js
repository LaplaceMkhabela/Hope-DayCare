import test from 'node:test';
import assert from 'node:assert/strict';
import { feeBreakdown, monthlyFee } from '../modules/payments/fees.js';

test('monthlyFee charges the base fee, then discounts each additional child', () => {
  assert.equal(monthlyFee(0, 2500, 10), 0);
  assert.equal(monthlyFee(1, 2500, 10), 2500);
  assert.equal(monthlyFee(2, 2500, 10), 4750);
  assert.equal(monthlyFee(3, 2500, 10), 6775);
  assert.equal(monthlyFee(2, 1000, 0), 2000);
});

test('feeBreakdown labels every child and rounds to cents', () => {
  const breakdown = feeBreakdown(3, 2500, 10);

  assert.deepEqual(breakdown, [
    { label: 'First child', amount: 2500 },
    { label: 'Child 2 (10% off)', amount: 2250 },
    { label: 'Child 3 (10% off)', amount: 2025 },
  ]);

  assert.deepEqual(feeBreakdown(3, 1000, 33.333), [
    { label: 'First child', amount: 1000 },
    { label: 'Child 2 (33.333% off)', amount: 666.67 },
    { label: 'Child 3 (33.333% off)', amount: 444.45 },
  ]);
});
