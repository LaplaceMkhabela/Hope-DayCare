import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatDate,
  formatMonth,
  isValidDate,
  monthStart,
} from '../modules/common/dates.js';

test('isValidDate only accepts real YYYY-MM-DD dates', () => {
  assert.equal(isValidDate('2026-12-13'), true);
  assert.equal(isValidDate('2024-02-29'), true);
  assert.equal(isValidDate('2026-02-29'), false);
  assert.equal(isValidDate('2026-2-1'), false);
  assert.equal(isValidDate('13 December 2026'), false);
  assert.equal(isValidDate(20261213), false);
});

test('monthStart converts YYYY-MM and rejects malformed months', () => {
  assert.equal(monthStart('2026-12'), '2026-12-01');
  assert.equal(monthStart('2026-13'), null);
  assert.equal(monthStart('2026-1'), null);
  assert.equal(monthStart('December'), null);
});

test('date formatting uses the UTC date parts', () => {
  assert.equal(formatDate('2026-12-01'), '1 Dec 2026');
  assert.equal(formatDate('2026-12-01T10:30:00Z'), '1 Dec 2026');
  assert.equal(formatDate(null), null);
  assert.equal(formatDate('nope'), null);

  assert.equal(formatMonth('2026-12-01'), 'December 2026');
  assert.equal(formatMonth('2027-01-01'), 'January 2027');
  assert.equal(formatMonth(null), null);
});
