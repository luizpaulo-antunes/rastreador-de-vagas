import test from 'node:test';
import assert from 'node:assert/strict';
import {applyPostingCheck, reconcilePostingClosure, canCheckPosting, isClosedUnappliedPosting, checkPosting, checkPostingDetail, readerState} from '../posting-check.js';

const link = 'https://example.com/jobs/123';
const at = '2026-12-22T12:30:00Z';
test('encerramento explícito arquiva a vaga pendente e registra uma única transição', () => {
  for (const status of ['Vaga salva', 'Avaliando', 'Para aplicar']) {
    const saved = applyPostingCheck({jobLink: link, status}, 'closed', at);
    assert.equal(saved.status, 'Vaga encerrada');
    assert.equal(saved.postingHistory[0].from, status);
    assert.equal(applyPostingCheck(saved, 'closed', at).postingHistory.length, 1);
  }
  for (const record of [
    ...['Aplicada', 'Entrevista RH', 'Contratada', 'Rejeitada', 'Descartada', 'Vaga encerrada'].map(status => ({status})),
    ...['Vaga salva', 'Avaliando', 'Para aplicar'].map(status => ({status, dateApplied:'2026-12-01'})),
    {status:'Para aplicar', processHistory:[{id:'event-1', type:'confirmation', date:'2026-12-02'}]}
  ]) {
    assert.equal(canCheckPosting(record), false);
    for (const state of ['open', 'closed', 'unknown']) assert.equal(applyPostingCheck(record, state, at), record);
  }
});
test('leitor reconhece aviso curto e ignora páginas de login, redirecionamentos e erros', () => {
  assert.equal(readerState({content:'Inscrições encerradas.'}, link), 'closed');
  for (const evidence of [{httpStatus:404}, {title:'Sign in'}, {url:'https://example.com/jobs/456'}]) {
    assert.equal(readerState({...evidence, content:'Vaga encerrada'}, link), 'unknown');
  }
  assert.equal(readerState({title:'QA',content:'Estamos estudando alternativas.'}, link), 'unknown');
});
test('status oficial da InHire deve corresponder ao identificador e ser explícito', async () => {
  const id = 'b709de5e-c8eb-4fec-abb3-3d27eebb6713';
  for (const [status, expected] of [['published','open'],['closed','closed'],[null,'unknown']]) {
    const fetchPage = async () => Response.json({jobId:id,status});
    assert.equal(await checkPosting('https://exemplo.inhire.app/vagas/'+id,{fetchPage}),expected);
  }
  assert.equal(await checkPosting(link,{fetchPage:async()=>new Response(null,{status:404})}),'unknown');
  assert.equal(applyPostingCheck({status:'Para aplicar'},'unknown',at).status,'Para aplicar');
});

test('migra encerramento já confirmado sem repetir a consulta nem duplicar o histórico', () => {
  const check = {link, state:'closed', at};
  const before = {jobLink:link, status:'Para aplicar', postingCheck:check, postingHistory:[check]};
  const after = reconcilePostingClosure(before);
  assert.equal(isClosedUnappliedPosting(after), true);
  assert.equal(isClosedUnappliedPosting({...after, postingHistory:[{...check, from:'Aplicada', to:'Vaga encerrada'}]}), false);
  const submitted = {...before, status:'Entrevista RH'};
  assert.equal(reconcilePostingClosure(submitted), submitted);
  assert.equal(isClosedUnappliedPosting(submitted), false);
  assert.equal(after.status, 'Vaga encerrada');
  assert.deepEqual(after.postingHistory, [{...check, from:'Para aplicar', to:'Vaga encerrada'}]);
  assert.equal(reconcilePostingClosure(after), after);
  assert.equal(reconcilePostingClosure({...before, jobLink:link+'/outra'}).status, 'Para aplicar');
});

test('Lever encerra a vaga quando a API confirma que o anúncio foi removido', async () => {
  const id = '7c4457d5-18b8-4fcd-aff5-69063dee1136';
  const jobLink = 'https://jobs.lever.co/ciandt/' + id;
  const state = await checkPosting(jobLink, {fetchPage: async endpoint => {
    assert.equal(endpoint, 'https://api.lever.co/v0/postings/ciandt/' + id + '?mode=json');
    return Response.json({ok: false, error: 'Document not found'}, {status: 404});
  }});
  assert.equal(state, 'closed');
  assert.equal(applyPostingCheck({jobLink, status: 'Para aplicar'}, state, at).status, 'Vaga encerrada');

  for (const response of [
    new Response('Not found', {status: 404}),
    Response.json({error: 'Unknown route'}, {status: 404}),
    Response.json({ok: false, error: 'Document not found'}, {status: 503})
  ]) {
    assert.equal(await checkPosting(jobLink, {fetchPage: async () => response}), 'unknown');
  }
});

test('consulta o anúncio individual da SmartRecruiters e exige o ID, a empresa e o estado correspondentes', async () => {
  const job = {id: '123', company: {identifier: 'Empresa'}, active: true, applyUrl: link};
  for (const [patch, expected] of [
    [{}, 'open'], [{active: false}, 'closed'], [{active: null}, 'unknown'], [{applyUrl: ''}, 'unknown'],
    [{id: '456', active: false}, 'unknown'], [{company: {identifier: 'outra'}}, 'unknown']
  ]) {
    const state = await checkPosting('https://jobs.smartrecruiters.com/Empresa/123-qa?utm_source=site', {fetchPage: async endpoint => {
      assert.equal(endpoint, 'https://api.smartrecruiters.com/v1/companies/Empresa/postings/123');
      return Response.json({...job, ...patch});
    }});
    assert.equal(state, expected);
  }
});

test('Ashby exige a mesma vaga no catálogo público e preserva resultado inconclusivo para as ausentes', async () => {
  const link = 'https://jobs.ashbyhq.com/empresa/98a97aeb-8b50-469f-96fb-b6e14ec37c90';
  const job = {jobUrl: link, applyUrl: link+'/application'};
  for (const [jobs, expected] of [[[job], 'open'], [[], 'unknown'], [[{...job, isListed:false}], 'unknown']]) {
    assert.equal(await checkPosting(link+'/application', {fetchPage: async endpoint => {
      assert.equal(endpoint, 'https://api.ashbyhq.com/posting-api/job-board/empresa');
      return Response.json({jobs});
    }}), expected);
  }
});

test('expõe a causa de consultas inconclusivas sem arquivar a vaga', async () => {
  const record = {status: 'Avaliando', jobLink:link};
  for (const [status, reason] of [[401,'blocked'], [403,'blocked'], [429,'limited'], [503,'unavailable']]) {
    const result = await checkPostingDetail(link, {fetchPage: async () => new Response(null, {status})});
    assert.deepEqual(result, {state:'unknown', reason});
    const checked = applyPostingCheck(record, result.state, at, result.reason);
    assert.equal(checked.status, record.status);
    assert.equal(checked.postingCheck.reason, reason);
  }
  assert.equal((await checkPostingDetail('inválido')).reason, 'invalid');
  assert.equal((await checkPostingDetail(link, {fetchPage:async () => {throw new DOMException('timeout', 'TimeoutError');}})).reason, 'timeout');
});

test('leitor aceita URL canônica do mesmo ID no LinkedIn e ignora outra vaga', () => {
  const link = 'https://br.linkedin.com/jobs/view/123';
  const info = {content:'**Não está aceitando mais candidaturas**'};
  assert.equal(readerState({...info, url:'https://www.linkedin.com/jobs/view/qa-at-empresa-123/'}, link), 'closed');
  assert.equal(readerState({...info, url:'https://www.linkedin.com/jobs/view/qa-at-empresa-456/'}, link), 'unknown');
});

test('Workable confirma somente o código publicado no catálogo da empresa', async () => {
  const link = 'https://apply.workable.com/pavago/j/E8E414AA88/';
  for (const [jobs, expected] of [
    [[{shortcode:'E8E414AA88', title:'QA', application_url:link+'apply'}], 'open'],
    [[{shortcode:'outro', title:'QA', application_url:link+'apply'}], 'unknown'], [[], 'unknown']
  ]) {
    assert.equal(await checkPosting(link, {fetchPage: async endpoint => {
      assert.equal(endpoint, 'https://apply.workable.com/api/v1/widget/accounts/pavago');
      return Response.json({jobs});
    }}), expected);
  }
});

test('InHire distingue a remoção explícita de rota indisponível ou erro no serviço', async () => {
  const link = 'https://empresa.inhire.app/vagas/b709de5e-c8eb-4fec-abb3-3d27eebb6713';
  for (const [status, message, expected] of [
    [404, 'Job page not found', 'closed'], [404, 'Endpoint not found', 'unknown'], [500, 'Job page not found', 'unknown']
  ]) {
    assert.equal(await checkPosting(link, {fetchPage:async () => Response.json({message},{status})}), expected);
  }
});
