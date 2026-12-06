import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

import {
  applicationFormDefaults,
  applicationFormRecord,
  applicationRecords,
  ensureApplicationDate,
  fitPercentage,
  hasApplicationStatus,
  isApplication,
  savedJobFormDefaults,
  trackedRecords
} from '../job-metrics.js';

const appSource = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('atalho da análise salva para aplicar e confirmação de envio preenche datas', () => {
  const saved = savedJobFormDefaults();
  assert.equal(saved.status, 'Para aplicar');
  assert.equal(saved.response, 'Não se aplica');
  assert.equal(saved.dateApplied, '');
  assert.equal(saved.followupDate, '');
  assert.equal(isApplication(saved), false);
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
  assert.match(indexHtml, /id="useAnalysisBtn"[^>]*>Salvar vaga para aplicar</);
  assert.match(appSource, /\.\.\.savedJobFormDefaults\(\)/);
});

test('vaga salva entra no total rastreado, mas não distorce a taxa de candidaturas enviadas', () => {
  for (const status of ['Vaga salva', 'Avaliando', 'Para aplicar']) {
    assert.equal(isApplication({status, dateApplied: ''}), false, status);
  }
  const saved = {id: 'saved', status: 'Vaga salva', dateApplied: ''};
  assert.deepEqual(trackedRecords([saved]), [saved]);
  assert.deepEqual(applicationRecords([saved]), []);
});

test('corrigir uma candidatura antiga para Para aplicar remove os dados que a classificavam como enviada', () => {
  const previous = {
    id: 'legacy', company: 'Empresa', role: 'QA', status: 'Aplicada', dateApplied: '2026-12-01',
    response: 'Aguardando', responseDate: '2026-12-02', lastInteraction: '2026-12-01', followupDate: '2026-12-08',
    nextAction: 'Acompanhar retorno e fazer follow-up', contactEmail: 'jobs@example.com',
    jobDescription: 'Descrição completa com requisitos e contato.',
    processBaseline: {status: 'Aplicada', response: 'Aguardando'},
    applicationEmail: {subject: 'Vaga QA', body: 'Meu texto editado'}
  };
  const snapshot = JSON.stringify(previous);
  for (const status of ['Vaga salva', 'Avaliando', 'Para aplicar', 'Descartada']) {
    const record = applicationFormRecord({...previous, status}, previous, {today: '2026-12-06', followupDate: '2026-12-13'});
    const reloaded = JSON.parse(JSON.stringify(record));
    assert.equal(reloaded.status, status);
    assert.equal(isApplication(reloaded), false);
    assert.equal(reloaded.dateApplied, '');
    assert.equal(reloaded.response, 'Não se aplica');
    assert.equal(reloaded.responseDate, '');
    assert.equal(reloaded.lastInteraction, '');
    assert.equal(reloaded.followupDate, '');
    assert.equal(reloaded.processBaseline, undefined);
    assert.equal(reloaded.jobDescription, previous.jobDescription);
    assert.deepEqual(reloaded.applicationEmail, previous.applicationEmail);
    assert.equal(reloaded.contactEmail, previous.contactEmail);
  }
  assert.equal(JSON.stringify(previous), snapshot);
});

test('data antiga não sobrepõe o status escolhido e dados de envios existentes são preservados', () => {
  const date = {today: '2026-12-06', followupDate: '2026-12-13'};
  const saved = applicationFormRecord({status: 'Para aplicar', dateApplied: '2026-12-01'}, null, date);
  assert.equal(isApplication(saved), false);
  const sent = applicationFormRecord({...saved, status: 'Aplicada'}, saved, date);
  assert.equal(sent.dateApplied, date.today);
  assert.equal(sent.followupDate, date.followupDate);
  const edited = applicationFormRecord({...sent, jobDescription: 'Requisitos atualizados', followupDate: ''}, sent, date);
  assert.equal(edited.followupDate, '');
  assert.equal(edited.status, 'Aplicada');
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

test('resumo do pipeline separa vagas rastreadas de candidaturas enviadas', () => {
  const records = [
    {id: '1', status: 'Vaga salva', dateApplied: '', source: 'LinkedIn'},
    {id: '2', status: 'Aplicada', dateApplied: '', source: 'LinkedIn'},
    {id: '3', status: 'Vaga salva', dateApplied: '2026-12-01', source: 'Indicação'},
    {id: '4', status: 'Descartada', dateApplied: '', source: 'LinkedIn'}
  ];
  assert.deepEqual(trackedRecords(records).map(record => record.id), ['1', '2', '3', '4']);
  assert.deepEqual(applicationRecords(records).map(record => record.id), ['2', '3']);
  assert.match(appSource, /metricApplied'\)\.textContent = tracked\.length/);
  assert.match(indexHtml, /<span>Vagas rastreadas<\/span><strong id="metricApplied">0<\/strong><small><span id="metricApplications">0<\/span> candidaturas enviadas<\/small>/);
});
test('reconhece o status sem depender da posição dele no seletor', () => {
  assert.equal(hasApplicationStatus('  Confirmação recebida  '), true);
  assert.equal(hasApplicationStatus('Descartada'), false);
});

test('editar uma candidatura antiga sem data mantém o envio fora dos recortes por data', () => {
  const legacy = {status: 'Aplicada', dateApplied: '', nextAction: 'Solicitar retorno'};
  const dates = {today: '2026-12-06', followupDate: '2026-12-13'};
  const edited = applicationFormRecord({...legacy, company: 'Outra'}, legacy, dates);
  assert.equal(edited.dateApplied, '');
  assert.equal(edited.nextAction, legacy.nextAction);
  assert.equal(isApplication(edited), true);
  const saved = savedJobFormDefaults();
  const applied = applicationFormRecord({...saved, status: 'Aplicada'}, saved, dates);
  assert.equal(applied.dateApplied, dates.today);
  assert.equal(applied.nextAction, applicationFormDefaults(dates.today, dates.followupDate).nextAction);
});

test('zero de aderência é uma nota válida e campos vazios ou inválidos ficam indeterminados', () => {
  for (const value of ['', '  ', null, undefined, false, [], 'NaN', -1, Infinity, 101]) assert.equal(fitPercentage(value), null);
  for (const value of [0, '0', '50', 100]) assert.equal(fitPercentage(value), Number(value));
});

test('editar uma vaga descartada após o envio preserva a data e o histórico do balanço', () => {
  const dates = {today: '2026-12-06', followupDate: '2026-12-13'};
  const original = {status: 'Descartada', dateApplied: '2026-12-01', response: 'Resposta negativa', responseDate: '2026-12-02'};
  const edited = applicationFormRecord({...original, notes: 'Histórico revisado'}, original, dates);
  assert.equal(isApplication(edited), true);
  assert.equal(edited.dateApplied, original.dateApplied);
  assert.equal(edited.responseDate, original.responseDate);
  assert.equal(edited.response, original.response);
  const corrected = applicationFormRecord({...edited, status: 'Para aplicar'}, edited, dates);
  assert.equal(isApplication(corrected), false);
  assert.equal(corrected.dateApplied, '');
});
