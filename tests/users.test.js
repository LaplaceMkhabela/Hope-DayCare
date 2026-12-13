import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword } from '../modules/users/password.js';
import { normalizePhone } from '../modules/users/phone.js';
import {
  asTrimmedString,
  isBlank,
  isUuid,
} from '../modules/common/validation.js';

test('normalizePhone stores South African numbers as 0XXXXXXXXX', () => {
  assert.equal(normalizePhone('081 456 5643'), '0814565643');
  assert.equal(normalizePhone('081-456-5643'), '0814565643');
  assert.equal(normalizePhone('+27 81 456 5643'), '0814565643');
  assert.equal(normalizePhone('27814565643'), '0814565643');
  assert.equal(normalizePhone(null), '');
});

test('password hashes round-trip and reject bad input', async () => {
  const hash = await hashPassword('Password123');

  assert.match(hash, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
  assert.equal(await verifyPassword('Password123', hash), true);
  assert.equal(await verifyPassword('password123', hash), false);
  assert.equal(await verifyPassword('Password123', 'not-a-hash'), false);
  assert.equal(await verifyPassword('Password123', null), false);
});

test('common validation helpers', () => {
  assert.equal(isUuid('550e8400-e29b-41d4-a716-446655440000'), true);
  assert.equal(isUuid('not-a-uuid'), false);
  assert.equal(isUuid('550e8400-e29b-41d4-a716-44665544000'), false);

  assert.equal(isBlank('   '), true);
  assert.equal(isBlank(null), true);
  assert.equal(isBlank(0), false);

  assert.equal(asTrimmedString('  Thandi  '), 'Thandi');
  assert.equal(asTrimmedString('   ', 'fallback'), 'fallback');
});
