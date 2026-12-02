import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

import {
  applicationFormDefaults,
  applicationRecords,
  ensureApplicationDate,
  hasApplicationStatus,
  isApplication,
  trackedRecords
} from '../job-metrics.js';

const appSource = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('atalho da análise prepara uma candidatura enviada e contabilizável', () => {
  const defaults = applicationFormDefaults('2026-12-02', '2026-12-09');
  assert.deepEqual(defaults, {
    status: 'Aplicada',
    response: 'Aguardando',
    dateApplied: '2026-12-02',
    lastInteraction: '2026-12-02',
    followupDate: '2026-12-09',
    nextAction: 'Acompanhar retorno e fazer follow-up'
  });
  assert.equal(isApplication(defaults), true);
  assert.match(indexHtml, /id="useAnalysisBtn"[^>]*>Registrar candidatura com este resultado</);
  assert.match(appSource, /applicationFormDefaults\(appliedToday, addDays\(appliedToday, 7\)\)/);
});

test('vaga salva entra no total rastreado, mas não distorce a taxa de candidaturas enviadas', () => {
  for (const status of ['Vaga salva', 'Avaliando', 'Para aplicar']) {
    assert.equal(isApplication({status, dateApplied: ''}), false, status);
  }
  const saved = {id: 'saved', status: 'Vaga salva', dateApplied: ''};
  assert.deepEqual(trackedRecords([saved]), [saved]);
  assert.deepEqual(applicationRecords([saved]), []);
});

test('conta status de candidatura mesmo quando um registro antigo não tem data', () => {
  for (const status of [
    'Aplicada', 'Confirmação recebida', 'Triagem', 'Entrevista RH', 'Entrevista técnica',
    'Desafio técnico', 'Entrevista final', 'Oferta recebida', 'Contratada', 'Rejeitada',
    'Sem resposta', 'Retirada'
  ]) {
    assert.equal(isApplication({status, dateApplied: ''}), true, status);
  }
});

test('conta data explícita mesmo quando o status ainda está como vaga salva', () => {
  assert.equal(isApplication({status: 'Vaga salva', dateApplied: '2026-12-02'}), true);
});

test('preenche a data ao salvar qualquer status inequívoco de candidatura', () => {
  assert.deepEqual(
    ensureApplicationDate({status: 'Sem resposta', dateApplied: ''}, '2026-12-02'),
    {status: 'Sem resposta', dateApplied: '2026-12-02'}
  );
  assert.deepEqual(
    ensureApplicationDate({status: 'Vaga salva', dateApplied: ''}, '2026-12-02'),
    {status: 'Vaga salva', dateApplied: ''}
  );
  assert.deepEqual(
    ensureApplicationDate({status: 'Aplicada', dateApplied: ' '}, '2026-12-02'),
    {status: 'Aplicada', dateApplied: '2026-12-02'}
  );
});

test('métrica e origens contabilizam todo card, inclusive vaga salva', () => {
  const records = [
    {id: '1', status: 'Vaga salva', dateApplied: '', source: 'LinkedIn'},
    {id: '2', status: 'Aplicada', dateApplied: '', source: 'LinkedIn'},
    {id: '3', status: 'Vaga salva', dateApplied: '2026-12-01', source: 'Indicação'},
    {id: '4', status: 'Descartada', dateApplied: '', source: 'LinkedIn'}
  ];
  assert.deepEqual(trackedRecords(records).map(record => record.id), ['1', '2', '3', '4']);
  assert.deepEqual(applicationRecords(records).map(record => record.id), ['2', '3']);
  assert.match(appSource, /metricApplied'\)\.textContent = tracked\.length/);
  assert.match(appSource, /stat\.tracked \+= 1/);
  assert.match(indexHtml, /<span>Vagas rastreadas<\/span><strong id="metricApplied">0<\/strong><small><span id="metricApplications">0<\/span> candidaturas enviadas<\/small>/);
});
test('reconhece o status sem depender da posição dele no seletor', () => {
  assert.equal(hasApplicationStatus('  Confirmação recebida  '), true);
  assert.equal(hasApplicationStatus('Descartada'), false);
});
