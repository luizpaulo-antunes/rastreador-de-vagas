import assert from 'node:assert/strict';
import test from 'node:test';
import {summarizeCompanies} from '../job-companies.js';

const today = '2026-12-20';
const application = {company: 'Ágil Tech', status: 'Aplicada', dateApplied: '2026-12-12', source: 'LinkedIn', priority: 'Alta', response: 'Aguardando'};
const records = [
  {...application, id: 'a'},
  {...application, id: 'b', company: ' ágil  tech ', dateApplied: '2026-12-13', status: 'Confirmação recebida'},
  {...application, id: 'c', company: 'Beta', status: 'Rejeitada', response: 'Resposta negativa',
    processHistory: [
      {id: '1', date: today, type: 'rejected', stage: 'Triagem', reason: 'Idioma'},
      {id: '2', date: today, type: 'reopened'},
      {id: '3', date: today, type: 'rejected', stage: 'Entrevista RH', reason: 'Senioridade'}
    ]},
  {...application, id: 'd', status: 'Para aplicar'}
];
const summarize = filters => summarizeCompanies(records, filters, today);
const ids = filters => summarize(filters).companies.flatMap(group => group.jobs.map(job => job.record.id));

test('agrupa apenas candidaturas e ordena vagas por data dentro da empresa', () => {
  const report = summarize({});
  assert.deepEqual(report.companies.map(group => group.name), ['Ágil Tech', 'Beta']);
  assert.deepEqual(ids({}), ['b', 'a', 'c']);
  assert.equal(report.count, 3);
  assert.equal(report.replies, 2);
  assert.deepEqual(ids({search: ' AGIL ', source: 'LinkedIn', priority: 'Alta', status: 'Aplicada',
    response: 'Aguardando', from: '2026-12-12', to: '2026-12-12'}), ['a']);
  for (const filters of [{response: 'Sem resposta'}, {priority: 'Baixa'}, {source: 'Gupy'}, {from: today}, {to: '2026-12-11'}]) {
    assert.equal(summarize(filters).count, 0);
  }
});

test('filtra histórico e exige etapa e motivo no mesmo evento de rejeição', () => {
  assert.deepEqual(ids({history: 'none'}), ['a']);
  assert.deepEqual(ids({history: 'received'}), ['b', 'c']);
  assert.deepEqual(ids({history: 'confirmations'}), ['b']);
  assert.deepEqual(ids({history: 'reopened'}), ['c']);
  assert.deepEqual(ids({history: 'rejections', stage: 'Triagem', reason: 'Idioma'}), ['c']);
  assert.deepEqual(ids({stage: 'Triagem', reason: 'Senioridade'}), []);
});
