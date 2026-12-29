import test from 'node:test';
import assert from 'node:assert/strict';
import {applyPostingCheck, reconcilePostingClosure, checkPosting, readerState} from '../posting-check.js';

const link = 'https://example.com/jobs/123';
const at = '2026-12-22T12:30:00Z';
test('encerramento explícito arquiva a vaga pendente ou em andamento e registra uma única transição', () => {
  for (const status of ['Vaga salva', 'Avaliando', 'Para aplicar', 'Aplicada', 'Entrevista RH']) {
    const saved = applyPostingCheck({jobLink: link, status}, 'closed', at);
    assert.equal(saved.status, 'Vaga encerrada');
    assert.equal(saved.postingHistory[0].from, status);
    assert.equal(applyPostingCheck(saved, 'closed', at).postingHistory.length, 1);
  }
  for (const status of ['Contratada', 'Rejeitada', 'Descartada']) {
    assert.equal(applyPostingCheck({status, jobLink: link}, 'closed', at).status, status);
  }
  assert.equal(applyPostingCheck({status:'Vaga salva', dateApplied:'2026-12-01'}, 'closed', at).status, 'Vaga encerrada');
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
  const before = {jobLink:link, status:'Aplicada', dateApplied:'2026-12-01', postingCheck:check, postingHistory:[check]};
  const after = reconcilePostingClosure(before);
  assert.equal(after.dateApplied, before.dateApplied);
  assert.equal(after.status, 'Vaga encerrada');
  assert.deepEqual(after.postingHistory, [{...check, from:'Aplicada', to:'Vaga encerrada'}]);
  assert.equal(reconcilePostingClosure(after), after);
  assert.equal(reconcilePostingClosure({...before, jobLink:link+'/outra'}).status, 'Aplicada');
});

test('Lever encerra a vaga quando a API confirma que o anúncio foi removido', async () => {
  const id = '7c4457d5-18b8-4fcd-aff5-69063dee1136';
  const jobLink = 'https://jobs.lever.co/ciandt/' + id;
  const state = await checkPosting(jobLink, {fetchPage: async endpoint => {
    assert.equal(endpoint, 'https://api.lever.co/v0/postings/ciandt/' + id + '?mode=json');
    return Response.json({ok: false, error: 'Document not found'}, {status: 404});
  }});
  assert.equal(state, 'closed');
  assert.equal(applyPostingCheck({jobLink, status: 'Aplicada'}, state, at).status, 'Vaga encerrada');

  for (const response of [
    new Response('Not found', {status: 404}),
    Response.json({error: 'Unknown route'}, {status: 404}),
    Response.json({ok: false, error: 'Document not found'}, {status: 503})
  ]) {
    assert.equal(await checkPosting(jobLink, {fetchPage: async () => response}), 'unknown');
  }
});
