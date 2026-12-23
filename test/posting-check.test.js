import test from 'node:test';
import assert from 'node:assert/strict';
import {applyPostingCheck, checkPosting, readerState} from '../posting-check.js';

const link = 'https://example.com/jobs/123';
const at = '2026-12-22T12:30:00Z';
test('encerramento explícito arquiva somente a vaga pendente e registra uma única transição', () => {
  for (const status of ['Vaga salva', 'Avaliando', 'Para aplicar']) {
    const saved = applyPostingCheck({jobLink: link, status}, 'closed', at);
    assert.equal(saved.status, 'Vaga encerrada');
    assert.equal(saved.postingHistory[0].from, status);
    assert.equal(applyPostingCheck(saved, 'closed', at).postingHistory.length, 1);
  }
  for (const status of ['Aplicada', 'Entrevista RH', 'Rejeitada', 'Descartada']) {
    assert.equal(applyPostingCheck({status, jobLink: link}, 'closed', at).status, status);
  }
  assert.equal(applyPostingCheck({status:'Vaga salva', dateApplied:'2026-12-01'}, 'closed', at).status, 'Vaga salva');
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
