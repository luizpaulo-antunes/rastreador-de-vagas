import assert from 'node:assert/strict';
import test from 'node:test';
import {fitScoreFromJob, priorityFromFit, recordFromDiscoveredPosting} from '../job-posting-record.js';

test('reaproveita a análise já calculada na busca em vez de refazer o scoring', () => {
  assert.equal(fitScoreFromJob({analysis: {overallScore: 77}, description: 'x'}, null), '77');
  assert.equal(fitScoreFromJob({fit: '62', analysis: {overallScore: 77}}, null), '77');
});

test('define prioridade a partir da aderência salva', () => {
  assert.equal(priorityFromFit('80'), 'Alta');
  assert.equal(priorityFromFit('55'), 'Média');
  assert.equal(priorityFromFit(''), 'Média');
});

test('monta registro padronizado para o pipeline Para aplicar', () => {
  const record = recordFromDiscoveredPosting({
    company: 'Acme',
    title: 'QA Lead',
    link: 'https://jobs.example.com/qa',
    description: 'Remote Brazil\ncontato@acme.com',
    postedAt: '2026-12-20T00:00:00Z',
    platform: 'Greenhouse',
    analysis: {overallScore: 76}
  }, {id: 'id-1', profile: null, today: '2026-12-29'});
  assert.equal(record.status, 'Para aplicar');
  assert.equal(record.fit, '76');
  assert.equal(record.priority, 'Alta');
  assert.equal(record.postingDate, '2026-12-20');
  assert.equal(record.company, 'Acme');
});