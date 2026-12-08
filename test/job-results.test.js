import assert from 'node:assert/strict';
import test from 'node:test';
import {mergeProcessHistory, processEvents, recordProcessEvent, resultFacts, summarizeSearch} from '../job-results.js';

const today = '2026-12-20';
const initial = {company: 'Acme', status: 'Aplicada', dateApplied: '2026-12-02', response: 'Aguardando', source: 'Indicação', resumeUsed: 'QA · v2'};

function log(record, type, date, fields = {}) {
  const id = `${type}-${date}`;
  const result = recordProcessEvent(record, {type, date, ...fields}, {today, id, timestamp: `${today}T17:00:00Z`});
  assert.equal(result.error, undefined);
  return result.record;
}

test('confirmação mantém a vaga aguardando e o primeiro retorno resolve o atraso', () => {
  let record = log(initial, 'confirmation', '2026-12-03');
  assert.equal(record.status, 'Confirmação recebida');
  assert.equal(resultFacts(record, '2026-12-08').waiting, true);
  assert.equal(resultFacts(record, today).overdue, true);
  assert.equal(resultFacts(record, today).replied, false);
  record = log(record, 'information', '2026-12-14');
  const facts = resultFacts(record, today);
  assert.equal(facts.replied, true);
  assert.equal(facts.advances, false);
  assert.equal(facts.overdue, false);
  assert.equal(record.responseDate, '2026-12-14');
});

test('entrevistas e avanços continuam no funil após rejeição e contam uma vez por vaga', () => {
  let record = log(initial, 'advance', '2026-12-04', {stage: 'Entrevista RH'});
  assert.equal(resultFacts(record, today).interviews, false);
  record = log(record, 'interview', '2026-12-06', {stage: 'Entrevista RH'});
  record = log(record, 'interview', '2026-12-10', {stage: 'Entrevista técnica'});
  record = log(record, 'rejected', '2026-12-11', {reason: 'Senioridade'});
  assert.equal(record.status, 'Rejeitada');
  assert.equal(record.responseDate, '2026-12-04');
  const report = summarizeSearch([record], {today});
  assert.equal(report.counts.advances, 1);
  assert.equal(report.counts.interviews, 1);
  assert.equal(report.stageCounts['Entrevista RH'], 1);
  assert.equal(report.stageCounts['Entrevista técnica'], 1);
  assert.equal(report.stageCounts.Triagem, 0);
  assert.deepEqual(report.rejections, [{stage: 'Entrevista técnica', count: 1}]);
});

test('agrupa rejeições da mesma etapa com motivos diferentes ou sem motivo', () => {
  const rejected = (stage, reason) => log(initial, 'rejected', '2026-12-10', {stage, reason});
  const report = summarizeSearch([
    rejected('Entrevista RH', 'Idioma'), rejected('Entrevista RH', 'Senioridade'), rejected('Entrevista RH'),
    rejected('Entrevista técnica', 'Idioma')
  ], {today});
  assert.deepEqual(report.rejections, [{stage: 'Entrevista RH', count: 3}, {stage: 'Entrevista técnica', count: 1}]);
  assert.equal(report.counts.rejections, 4);
});

test('edição corrige o retorno sem duplicar, perder as etapas anteriores ou reabrir a vaga', () => {
  let record = log(initial, 'advance', '2026-12-04', {stage: 'Entrevista RH'});
  record = log(record, 'rejected', '2026-12-12');
  record = log(record, 'interview', '2026-12-06', {stage: 'Entrevista RH'});
  record = log(record, 'rejected', '2026-12-12', {id: 'rejected-2026-12-12', reason: 'Idioma'});
  assert.equal(record.status, 'Rejeitada');
  assert.equal(processEvents(record).length, 3);
  assert.equal(resultFacts(record, today).rejection.reason, 'Idioma');
  record = log(record, 'reopened', '2026-12-14');
  assert.equal(record.status, 'Aplicada');
  assert.equal(resultFacts(record, today).interviews, true);
});

test('lançamentos concorrentes de dois aparelhos são reunidos mesmo se um estava offline', () => {
  const phone = log(initial, 'interview', '2026-12-06', {stage: 'Entrevista técnica'});
  const desktop = log(initial, 'rejected', '2026-12-10', {stage: 'Entrevista técnica'});
  const combined = mergeProcessHistory(phone, desktop);
  assert.equal(combined.status, 'Rejeitada');
  assert.equal(processEvents(combined).length, 2);
  assert.equal(mergeProcessHistory(combined, desktop), combined);
  assert.equal(resultFacts(combined, today).interviews, true);
});

test('relatório agrupa empresas, exclui vagas salvas e recorta pela data do envio', () => {
  const records = [
    initial,
    log({...initial, company: ' ACME ', resumeUsed: 'QA · v1', source: 'LinkedIn'}, 'advance', '2026-12-17', {stage: 'Oferta recebida'}),
    {company: 'B', status: 'Rejeitada', response: 'Resposta negativa'},
    {company: 'C', status: 'Vaga salva'}
  ];
  const total = summarizeSearch(records, {today});
  assert.equal(total.applications, 3);
  assert.equal(total.companies, 2);
  assert.equal(total.sentResumes, 3);
  assert.equal(total.withResumeVersion, 2);
  assert.equal(total.counts.interviews, 0);
  assert.deepEqual(total.rejections, [{stage: 'Etapa não informada', count: 1}]);
  const period = summarizeSearch(records, {today, from: '2026-12-01', to: '2026-12-07'});
  assert.equal(period.applications, 2);
  assert.equal(period.companies, 1);
  assert.equal(period.undated, 1);
  assert.equal(period.counts.offers, 1);
  assert.deepEqual(period.resumes.map(item => [item.label, item.advances]), [['QA · v1', 1], ['QA · v2', 0]]);
});

test('cancelamento, desistência, oferta recusada e contratação preservam significados distintos', () => {
  const records = [
    log(initial, 'cancelled', '2026-12-07'), log(initial, 'withdrawn', '2026-12-08'),
    log(initial, 'offerDeclined', '2026-12-09'), log(initial, 'hired', '2026-12-10')
  ];
  const report = summarizeSearch(records, {today});
  assert.equal(report.counts.cancelled, 1);
  assert.equal(report.counts.withdrawn, 1);
  assert.equal(report.counts.offerDeclined, 1);
  assert.equal(report.counts.hires, 1);
  assert.equal(report.counts.rejections, 0);
  assert.equal(report.counts.overdue, 0);
  assert.equal(report.replies, 3);
});

test('datas inválidas e etapas incompatíveis são rejeitadas sem mudar a vaga', () => {
  const options = {today, id: 'test'};
  assert.equal(recordProcessEvent(initial, {type: 'advance', date: '2026-12-21'}, options).field, 'eventDate');
  assert.equal(recordProcessEvent(initial, {type: 'advance', date: '2026-12-01'}, options).field, 'eventDate');
  assert.equal(recordProcessEvent(initial, {type: 'advance', date: '2026-02-30'}, options).field, 'eventDate');
  assert.equal(recordProcessEvent(initial, {type: 'interview', date: '2026-12-06', stage: 'Desafio técnico'}, options).field, 'eventStage');
  assert.equal(initial.processHistory, undefined);
});

test('cada aplicação no período conta um currículo, mesmo sem versão escolhida no cadastro antigo', () => {
  const range = {today, from: '2026-12-01', to: '2026-12-06'};
  const records = [
    {...initial, resumeUsed: 'Não enviado'}, {...initial, resumeUsed: ''}, initial,
    {...initial, dateApplied: '2026-11-30'}, {status: 'Para aplicar', resumeUsed: 'QA · v2'}
  ];
  const report = summarizeSearch(records, range);
  assert.equal(report.sentResumes, 3);
  assert.equal(report.withResumeVersion, 1);
  assert.equal(report.resumes.find(group => group.label === 'Versão não informada').applications, 2);
  records[0] = {...records[0], status: 'Para aplicar', dateApplied: ''};
  assert.equal(summarizeSearch(records, range).sentResumes, 2);
});

test('balanço reconcilia estados legados, envios sem data e as duas bordas do período', () => {
  const records = [
    {...initial, status: 'Para aplicar', dateApplied: '2026-12-03'},
    {...initial, status: 'Vaga salva', dateApplied: '2026-02-30'},
    {...initial, status: 'Aplicada', dateApplied: 'inválida'},
    {...initial, status: 'Vaga cancelada ou suspensa', response: 'Resposta negativa', dateApplied: '2026-12-01'},
    {...initial, status: 'Oferta recusada', response: 'Resposta positiva', dateApplied: '2026-12-06'},
    {...initial, dateApplied: '2026-12-07'}
  ];
  const all = summarizeSearch(records, {today});
  const period = summarizeSearch(records, {today, from: '2026-12-01', to: '2026-12-06'});
  assert.equal(all.applications, 4);
  assert.equal(all.undated, 1);
  assert.equal(period.applications, 2);
  assert.equal(period.sentResumes, 2);
  assert.equal(period.replies, 2);
  assert.equal(period.companies, 1);
  assert.equal(period.counts.cancelled, 1);
  assert.equal(period.counts.offerDeclined, 1);
  assert.equal(period.counts.rejections, 0);
  assert.equal(period.counts.unspecified, 0);
  for (const groups of [period.sources, period.resumes]) {
    assert.equal(groups.reduce((sum, group) => sum + group.applications, 0), period.applications);
  }
});

test('convites são contados uma vez por vaga, antes do envio e independentemente do funil', () => {
  const saved = {status: 'Para aplicar', dateFound: '2026-11-30', contactInitiative: 'recruiter'};
  const applied = {...initial, dateFound: '2026-12-01', source: 'Recruiter/Headhunter', contactInitiative: 'recruiter'};
  const offered = log(applied, 'advance', '2026-12-10', {stage: 'Oferta recebida'});
  const records = [saved, offered, {...initial, status: 'Entrevista RH'}];
  const all = summarizeSearch(records, {today});
  assert.equal(all.recruiterInvites, 2);
  assert.equal(all.applications, 2);
  assert.equal(all.counts.offers, 1);
  const november = summarizeSearch(records, {today, from: '2026-11-30', to: '2026-11-30'});
  assert.equal(november.recruiterInvites, 1);
  assert.equal(november.applications, 0);
  assert.equal(november.counts.offers, 0);
  assert.equal(summarizeSearch(records, {today, from: '2026-12-02'}).recruiterInvites, 0);
  assert.equal(summarizeSearch([{...offered, contactInitiative: 'candidate'}], {today}).recruiterInvites, 0);
});

test('reconhece origem de recrutamento e contato explícito sem transformar entrevistas ou anúncios em convites', () => {
  const records = [
    {source: 'Recruiter/Headhunter'},
    {source: 'LinkedIn', sourceDetail: 'Recebi um convite da recrutadora pelo LinkedIn'},
    {source: 'Outro', sourceDetail: 'A recrutadora me chamou para a seleção'},
    {source: 'LinkedIn', sourceDetail: 'Mensagem no chat'},
    {source: 'Recruiter/Headhunter', sourceDetail: 'Publicação de uma oportunidade'},
    {source: 'LinkedIn', sourceDetail: 'Recrutador me chamou após minha candidatura'},
    {status: 'Entrevista RH', response: 'Resposta positiva'}
  ];
  assert.deepEqual(records.map(record => summarizeSearch([record], {today}).recruiterInvites), [1, 1, 1, 0, 0, 0, 0]);
  assert.equal(summarizeSearch(records, {today, to: today}).recruiterInvites, 0);
});
