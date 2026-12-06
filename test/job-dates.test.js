import assert from 'node:assert/strict';
import test from 'node:test';
import {addDays, dayDiff, localToday, validDate} from '../job-dates.js';

test('dias de calendário respeitam virada do ano, ano bissexto e mudança de horário', () => {
  assert.equal(localToday(new Date(2026, 0, 1, 0, 1)), '2026-01-01');
  for (const [from, to] of [
    ['2024-02-28', '2024-02-29'], ['2025-02-28', '2025-03-01'],
    ['2025-12-31', '2026-01-01'], ['2026-03-07', '2026-03-08']
  ]) {
    assert.equal(addDays(from, 1), to);
    assert.equal(dayDiff(from, to), 1);
    assert.equal(dayDiff(to, from), -1);
  }
  for (const invalid of ['2025-02-29', '2026-04-31', null, 'ontem']) {
    assert.equal(validDate(invalid), '');
    assert.equal(addDays(invalid, 7), '');
    assert.equal(dayDiff(invalid), null);
  }
});
