import assert from 'node:assert/strict';
import test from 'node:test';

import {
  contaminatedCloudIds,
  findLegacyContamination,
  partitionCloudRows,
  purgeLegacyLocalState
} from '../account-isolation.js';

const ownerId = '11111111-1111-4111-8111-111111111111';
const otherId = '22222222-2222-4222-8222-222222222222';

test('detecta cópia legada pelo mesmo id, mesmo que o conteúdo tenha sido alterado', () => {
  const legacyRecords = [{id: 'job-1', company: 'LTM', status: 'Aplicada'}];
  const cloudRows = [{id: 'job-1', user_id: otherId, payload: {id: 'job-1', company: 'LTM', status: 'Triagem'}}];

  const [match] = findLegacyContamination({legacyRecords, cloudRows, targetUserId: otherId});
  assert.deepEqual({...match, fingerprint: '<fingerprint>'}, {
    id: 'job-1',
    cloudIndex: 0,
    reason: 'same-id',
    sameId: true,
    samePayload: false,
    legacyIndexes: [0],
    legacyIds: ['job-1'],
    fingerprint: '<fingerprint>'
  });
  assert.match(match.fingerprint, /^fnv1a64:[0-9a-f]{16}:\d+$/);
});

test('detecta payload exatamente igual mesmo com outra ordem de propriedades', () => {
  const legacyRecords = [{id: 'job-1', company: 'LTM', details: {source: 'LinkedIn', fit: 90}}];
  const cloudRows = [{
    id: 'copied-with-another-id',
    user_id: otherId,
    payload: {details: {fit: 90, source: 'LinkedIn'}, company: 'LTM', id: 'job-1'}
  }];

  const [match] = findLegacyContamination({legacyRecords, cloudRows});
  assert.equal(match.reason, 'same-payload');
  assert.equal(match.sameId, false);
  assert.equal(match.samePayload, true);
  assert.deepEqual(match.legacyIds, ['job-1']);
});

test('não usa semelhança parcial para classificar uma candidatura legítima', () => {
  const legacyRecords = [{id: 'job-1', company: 'Acme', role: 'Senior QA', status: 'Aplicada'}];
  const cloudRows = [{
    id: 'job-2',
    user_id: otherId,
    payload: {id: 'job-2', company: 'Acme', role: 'Senior QA', status: 'Aplicada'}
  }];

  assert.deepEqual(findLegacyContamination({legacyRecords, cloudRows}), []);
});

test('restringe a detecção à conta-alvo e não marca a linha original do proprietário', () => {
  const legacyRecords = [{id: 'job-1', company: 'Acme'}];
  const cloudRows = [
    {id: 'job-1', user_id: ownerId, payload: {id: 'job-1', company: 'Acme'}},
    {id: 'job-1', user_id: otherId, payload: {id: 'job-1', company: 'Acme'}}
  ];

  const matches = findLegacyContamination({legacyRecords, cloudRows, targetUserId: otherId});
  assert.equal(matches.length, 1);
  assert.equal(matches[0].cloudIndex, 1);
});

test('particiona sem modificar a entrada e retorna ids únicos para quarentena', () => {
  const legacyRecords = [{id: 'job-1', company: 'Acme'}];
  const copied = {id: 'job-1', user_id: otherId, payload: {id: 'job-1', company: 'Acme'}};
  const legitimate = {id: 'job-2', user_id: otherId, payload: {id: 'job-2', company: 'Outra'}};
  const cloudRows = [copied, legitimate];

  const result = partitionCloudRows({legacyRecords, cloudRows, targetUserId: otherId});
  assert.deepEqual(result.contaminatedIds, ['job-1']);
  assert.deepEqual(result.contaminatedRows, [copied]);
  assert.deepEqual(result.cleanRows, [legitimate]);
  assert.deepEqual(cloudRows, [copied, legitimate]);
  assert.deepEqual(contaminatedCloudIds({legacyRecords, cloudRows}), ['job-1']);
});

test('ignora entradas malformadas em vez de sugerir uma exclusão', () => {
  const result = partitionCloudRows({
    legacyRecords: [null, 'texto', {id: 'job-1', company: 'Acme'}],
    cloudRows: [null, {id: 'job-x', payload: null}, {payload: {company: 'Outra'}}]
  });

  assert.deepEqual(result.matches, []);
  assert.deepEqual(result.contaminatedRows, []);
  assert.equal(result.cleanRows.length, 3);
});

test('remove cópias legadas do cache e da fila antes que possam ser reenviadas', () => {
  const result = purgeLegacyLocalState({
    records: [{id: 'legacy-1', company: 'Conta antiga'}, {id: 'mine-1', company: 'Minha vaga'}],
    outbox: [
      {id: 'legacy-1', op: 'upsert', record: {id: 'legacy-1'}},
      {id: 'mine-1', op: 'upsert', record: {id: 'mine-1'}}
    ],
    legacyRecords: [{id: 'legacy-1'}]
  });

  assert.deepEqual(result.records.map(item => item.id), ['mine-1']);
  assert.deepEqual(result.outbox.map(item => item.id), ['mine-1']);
  assert.deepEqual(result.removedIds, ['legacy-1']);
});
