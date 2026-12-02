import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

import {
  applicationFormDefaults,
  applicationRecords,
  ensureApplicationDate,
  hasApplicationStatus,
  isApplication
} from '../job-metrics.js';

const appSource = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('atalho da análise prepara uma candidatura enviada e contabilizável', () => {
  const defaults = applicationFormDefaults('2026-12-02', '2026-12-09');
  assert.deepEqual(defaults, {
    status: 'Aplicada', response: 'Aguardando', dateApplied: '2026-12-02',
    lastInteraction: '2026-12-02', followupDate: '2026-12-09',
    nextAction: 'Acompanhar retorno e fazer follow-up'
  });
  assert.equal(isApplication(defaults), true);
  assert.match(indexHtml, /id="useAnalysisBtn"[^>]*>Registrar candidatura com este resultado</);
  assert.match(appSource, /applicationFormDefaults\(appliedToday, addDays\(appliedToday, 7\)\)/);
});

test('não conta oportunidade que foi apenas salva', () => {
  for (const status of ['Vaga salva', 'Avaliando', 'Para aplicar']) {
    assert.equal(isApplication({status, dateApplied: ''}), false, status);
  }
});

test('conta todos os status inequívocos de candidatura sem depender da data', () => {
  for (const status of [
    'Aplicada', 'Confirmação recebida', 'Triagem', 'Entrevista RH', 'Entrevista técnica',
    'Desafio técnico', 'Entrevista final', 'Oferta recebida', 'Contratada', 'Rejeitada',
    'Sem resposta', 'Retirada'
  ]) {
    assert.equal(isApplication({status, dateApplied: ''}), true, status);
  }
});

test('conta data explícita e preenche data ausente ao salvar candidatura', () => {
  assert.equal(isApplication({status: 'Vaga salva', dateApplied: '2026-12-02'}), true);
  assert.deepEqual(
    ensureApplicationDate({status: 'Sem resposta', dateApplied: ''}, '2026-12-02'),
    {status: 'Sem resposta', dateApplied: '2026-12-02'}
  );
  assert.deepEqual(
    ensureApplicationDate({status: 'Aplicada', dateApplied: ' '}, '2026-12-02'),
    {status: 'Aplicada', dateApplied: '2026-12-02'}
  );
  assert.equal(hasApplicationStatus('Descartada'), false);
});

test('métrica e origens compartilham exatamente o mesmo universo', () => {
  const records = [
    {id: '1', status: 'Vaga salva', dateApplied: '', source: 'LinkedIn'},
    {id: '2', status: 'Aplicada', dateApplied: '', source: 'LinkedIn'},
    {id: '3', status: 'Vaga salva', dateApplied: '2026-12-01', source: 'Indicação'},
    {id: '4', status: 'Descartada', dateApplied: '', source: 'LinkedIn'}
  ];
  assert.deepEqual(applicationRecords(records).map(record => record.id), ['2', '3']);
  assert.equal((appSource.match(/const applied = applicationRecords\(records\);/g) || []).length, 2);
});

