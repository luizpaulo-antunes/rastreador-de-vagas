import assert from 'node:assert/strict';
import test from 'node:test';
import {parseJobBackup, restoreJobBackup} from '../job-records.js';

const job = {id: '12345678-1234-4234-8234-123456789abc', status: 'Aplicada', updatedAt: '2026-12-20T12:00:00Z'};

test('aceita backup v2 e lista antiga, normaliza registros e rejeita lote malformado', () => {
  assert.deepEqual(parseJobBackup(JSON.stringify({version: 2, records: [job]})), [job]);
  const [legacy] = parseJobBackup(JSON.stringify([{role: 'QA'}]));
  assert.match(legacy.id, /^[0-9a-f-]{36}$/);
  assert.ok(Date.parse(legacy.updatedAt));
  for (const input of ['{', '{}', 'null', '[null]', '[1]', '[[]]']) assert.throws(() => parseJobBackup(input));
});

test('importação aditiva preserva vagas, histórico e operações pendentes em reimportações', () => {
  const event = {id: 'event', date: '2026-12-10', type: 'information'};
  const previous = {...job, processHistory: [event]};
  const other = {id: 'other'};
  const pending = {id: 'deleted', op: 'delete'};
  const incoming = [job, {...job, role: 'QA'}];
  const result = restoreJobBackup([previous, other], [pending], incoming);
  assert.deepEqual(result.records.map(record => record.id), [job.id, other.id]);
  assert.deepEqual(result.records[0].processHistory, [event]);
  assert.equal(result.records[0].role, 'QA');
  assert.deepEqual(result.outbox, [pending, {op: 'upsert', id: job.id, record: result.records[0], restore: true}]);
  assert.deepEqual(result.importedIds, new Set([job.id]));
  assert.deepEqual(restoreJobBackup(result.records, result.outbox, incoming), result);
});

test('substituição local explícita conserva a fila e não agenda exclusões na nuvem', () => {
  const pending = {op: 'upsert', id: 'other', record: {id: 'other'}};
  const result = restoreJobBackup([pending.record], [pending], [job], {replaceLocal: true});
  assert.deepEqual(result.records, [job]);
  assert.deepEqual(result.outbox.map(entry => entry.op), ['upsert', 'upsert']);
});
