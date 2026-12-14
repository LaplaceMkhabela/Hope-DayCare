import test from 'node:test';
import assert from 'node:assert/strict';
import { validateChildCreate, validateChildUpdate } from '../modules/children/child.validation.js';

test('validateChildCreate trims input and links a parent', () => {
  const { errors, values } = validateChildCreate({
    firstName: '  Lerato ',
    surname: ' Radebe  ',
    dob: '2024-05-14',
    sex: ' Female ',
    status: ' Pending ',
    allergies: '  Peanuts ',
    parentId: ' 6f1f0f1e-3e4d-4a5b-8c9d-0e1f2a3b4c5d ',
    relation: ' Mother ',
  });

  assert.deepEqual(errors, []);
  assert.deepEqual(values, {
    firstName: 'Lerato',
    surname: 'Radebe',
    dob: '2024-05-14',
    sex: 'female',
    status: 'pending',
    allergies: 'Peanuts',
    parentId: '6f1f0f1e-3e4d-4a5b-8c9d-0e1f2a3b4c5d',
    relation: 'mother',
  });
});

test('validateChildCreate defaults status and drops relation without a parent', () => {
  const { errors, values } = validateChildCreate({
    firstName: 'Kaya',
    surname: 'Mokoena',
    dob: '2023-11-02',
    sex: 'male',
  });

  assert.deepEqual(errors, []);
  assert.equal(values.status, 'enrolled');
  assert.equal(values.allergies, null);
  assert.equal(values.parentId, null);
  assert.equal(values.relation, null);
});

test('validateChildCreate reports missing and invalid fields', () => {
  const { errors } = validateChildCreate({
    firstName: ' ',
    dob: '2026-02-31',
    sex: 'other',
    status: 'withdrawn',
    parentId: 'not-a-uuid',
    relation: 'cousin',
  });

  assert.ok(errors.some((error) => /First name/.test(error)));
  assert.ok(errors.some((error) => /Surname/.test(error)));
  assert.ok(errors.some((error) => /Date of birth must be/.test(error)));
  assert.ok(errors.some((error) => /sex must be/.test(error)));
  assert.ok(errors.some((error) => /status must be/.test(error)));
  assert.ok(errors.some((error) => /Invalid parent id/.test(error)));
});

test('validateChildCreate rejects an unknown relation when a parent is linked', () => {
  const { errors } = validateChildCreate({
    firstName: 'Amahle',
    surname: 'Dlamini',
    dob: '2024-01-20',
    sex: 'female',
    parentId: '6f1f0f1e-3e4d-4a5b-8c9d-0e1f2a3b4c5d',
    relation: 'cousin',
  });

  assert.equal(errors.length, 1);
  assert.match(errors[0], /relation must be one of/);
});

test('validateChildUpdate accepts enrollment status changes', () => {
  for (const status of [' Pending ', 'ENROLLED', 'withdrawn']) {
    const { errors, values } = validateChildUpdate({ status });
    assert.deepEqual(errors, []);
    assert.equal(values.status, status.trim().toLowerCase());
  }
});

test('validateChildUpdate rejects a missing or unknown status', () => {
  for (const status of [undefined, '', 'graduated']) {
    const { errors } = validateChildUpdate({ status });
    assert.equal(errors.length, 1);
    assert.match(errors[0], /status must be one of/);
  }
});
