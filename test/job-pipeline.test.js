import assert from 'node:assert/strict';
import test from 'node:test';

import {
  PIPELINE_GROUPS,
  followupTiming,
  groupPipelineRecords
} from '../job-pipeline.js';

const TODAY = '2026-12-02';

const STATUS_EXPECTATIONS = new Map([
  ['process', ['Triagem', 'Entrevista RH', 'Entrevista técnica', 'Desafio técnico', 'Entrevista final', 'Oferta recebida']],
  ['waiting', ['Aplicada', 'Confirmação recebida', 'Sem resposta']],
  ['review', ['A confirmar']],
  ['prepare', ['Vaga salva', 'Avaliando', 'Para aplicar']],
  ['closed', ['Contratada', 'Rejeitada', 'Retirada', 'Descartada']]
]);

test('PIPELINE_GROUPS define uma ordem estável e metadados para todas as seções', () => {
  assert.deepEqual(PIPELINE_GROUPS.map(group => group.id), [
    'attention', 'process', 'waiting', 'review', 'prepare', 'closed', 'other'
  ]);
  for (const group of PIPELINE_GROUPS) {
    assert.equal(typeof group.title, 'string');
    assert.equal(typeof group.description, 'string');
    assert.equal(typeof group.tone, 'string');
    assert.ok(group.title && group.description && group.tone);
  }
});

test('classifica todos os status conhecidos no grupo correspondente', () => {
  const records = [...STATUS_EXPECTATIONS].flatMap(([expectedGroup, statuses]) =>
    statuses.map((status, index) => ({id: `${expectedGroup}-${index}`, status}))
  );
  const groups = groupPipelineRecords(records, {today: TODAY});

  for (const [groupId, statuses] of STATUS_EXPECTATIONS) {
    assert.deepEqual(
      groups.find(group => group.id === groupId)?.records.map(record => record.status),
      statuses,
      groupId
    );
  }
});

test('follow-up vencido e aguardando tem prioridade sobre o status não terminal', () => {
  const overdue = [
    {id: 'process', status: 'Entrevista técnica', response: 'Aguardando', followupDate: '2026-12-01'},
    {id: 'waiting', status: 'Aplicada', response: ' Aguardando ', followupDate: '2026-11-30'},
    {id: 'unknown', status: 'Novo status', response: 'Aguardando', followupDate: '2026-11-29'}
  ];
  const groups = groupPipelineRecords(overdue, {today: TODAY});

  assert.deepEqual(groups.map(group => group.id), ['attention']);
  assert.deepEqual(groups[0].records.map(record => record.id), ['process', 'waiting', 'unknown']);
});

test('não move para atenção follow-up futuro, respondido ou de processo terminal', () => {
  const groups = groupPipelineRecords([
    {id: 'future', status: 'Aplicada', response: 'Aguardando', followupDate: '2026-12-03'},
    {id: 'answered', status: 'Entrevista RH', response: 'Resposta positiva', followupDate: '2026-12-01'},
    {id: 'terminal', status: 'Rejeitada', response: 'Aguardando', followupDate: '2026-12-01'}
  ], {today: TODAY});

  assert.equal(groups.some(group => group.id === 'attention'), false);
  assert.deepEqual(groups.find(group => group.id === 'process').records.map(record => record.id), ['answered']);
  assert.deepEqual(groups.find(group => group.id === 'waiting').records.map(record => record.id), ['future']);
  assert.deepEqual(groups.find(group => group.id === 'closed').records.map(record => record.id), ['terminal']);
});

test('preserva a ordem recebida, não duplica registros e omite grupos vazios', () => {
  const records = [
    {id: 'first', status: 'Aplicada'},
    {id: 'second', status: 'Vaga salva'},
    {id: 'third', status: 'Confirmação recebida'},
    {id: 'fourth', status: 'Avaliando'}
  ];
  const groups = groupPipelineRecords(records, {today: TODAY});
  const flattened = groups.flatMap(group => group.records);

  assert.deepEqual(groups.map(group => group.id), ['waiting', 'prepare']);
  assert.deepEqual(groups.find(group => group.id === 'waiting').records.map(record => record.id), ['first', 'third']);
  assert.deepEqual(groups.find(group => group.id === 'prepare').records.map(record => record.id), ['second', 'fourth']);
  assert.equal(flattened.length, records.length);
  assert.equal(new Set(flattened).size, records.length);
});

test('status desconhecido, vazio ou apenas com capitalização diferente é tratado com segurança', () => {
  const groups = groupPipelineRecords([
    {id: 'known', status: '  entrevista técnica  '},
    {id: 'unknown', status: 'Contato inicial'},
    {id: 'empty', status: ''}
  ], {today: TODAY});

  assert.deepEqual(groups.find(group => group.id === 'process').records.map(record => record.id), ['known']);
  assert.deepEqual(groups.find(group => group.id === 'other').records.map(record => record.id), ['unknown', 'empty']);
});

test('followupTiming produz rótulos para atraso, hoje, amanhã e próximos dias', () => {
  assert.deepEqual(followupTiming({followupDate: '2026-12-01'}, TODAY), {
    label: 'Atrasado há 1 dia', state: 'overdue'
  });
  assert.deepEqual(followupTiming({followupDate: '2026-11-29'}, TODAY), {
    label: 'Atrasado há 3 dias', state: 'overdue'
  });
  assert.deepEqual(followupTiming({followupDate: TODAY}, TODAY), {
    label: 'Hoje', state: 'today'
  });
  assert.deepEqual(followupTiming({followupDate: '2026-12-03'}, TODAY), {
    label: 'Amanhã', state: 'upcoming'
  });
  assert.deepEqual(followupTiming({followupDate: '2026-12-07'}, TODAY), {
    label: 'Em 5 dias', state: 'upcoming'
  });
});

test('aceita Date como referência sem sofrer desvio de fuso no calendário local', () => {
  const today = new Date(2026, 11, 2, 23, 30);
  assert.deepEqual(followupTiming({followupDate: '2026-12-03'}, today), {
    label: 'Amanhã', state: 'upcoming'
  });
});

test('inputs inválidos não lançam erro nem criam vagas fantasma', () => {
  for (const input of [undefined, null, {}, 'vagas']) {
    assert.deepEqual(groupPipelineRecords(input, {today: TODAY}), []);
  }
  assert.deepEqual(groupPipelineRecords([null, undefined, 'vaga', [], 42], null), []);

  for (const record of [undefined, null, 'vaga', {}, {followupDate: ''}, {followupDate: '2026-02-31'}]) {
    assert.deepEqual(followupTiming(record, TODAY), {label: 'Sem follow-up', state: 'none'});
  }
});
