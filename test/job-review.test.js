import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateSeniorQa} from '../eligibility.js';
import {reviewJobId, registerReview, startReview, reviewedEligibility} from '../job-review.js';
import {isApplication} from '../job-metrics.js';
import {existingPosting} from '../job-discovery.js';
import {reconcileCloudJobs, saveCloudJob} from '../job-sync.js';

const owner = 'fd78aa44-cfa2-42bd-ba40-2d06dff3f9ef';
const link = 'https://jobs.quickin.io/acme/jobs/123';
const job = {link, title:'QA Sênior',company:'Acme',location:'LATAM',workplace:'remote'};
const pending = startReview({
  id:'job', role:job.title, company:job.company, jobLink:link, dateApplied:'',
  updatedAt:'2026-12-30T09:00:00Z', postingEligibility:evaluateSeniorQa(job,'remote')
});
function reply(record, label, state='ok', date='2026-12-31') {
  return registerReview(record, {date,source:'RH por e-mail',response:'Resposta sobre ' + label,answers:[{label,state}]},
    {id:crypto.randomUUID(),now:date+'T12:00:00Z',today:'2026-12-31'});
}

test('pendência, confirmação parcial e promoção preservam as evidências e o salário a negociar', () => {
  const partial = reply(pending,'Contrato');
  const ready = reply(partial,'Local de contratação');
  assert.equal(partial.status,'A confirmar');
  assert.equal(ready.status,'Para aplicar');
  assert.equal(ready.reviewHistory.length,2);
  assert.equal(isApplication(ready),false);
  assert.equal(reviewedEligibility(ready).state,'eligible');
  assert.match(reviewedEligibility(ready).criteria.find(c=>c.label==='Remuneração').evidence,/A negociar/);
  assert.equal(ready.postingEligibility.criteria.find(c=>c.label==='Local de contratação').evidence,'LATAM');
  assert.equal(reviewedEligibility(ready).criteria.find(c=>c.label==='Local de contratação').evidence,'Resposta sobre Local de contratação');
});

test('incompatibilidade impede sugestão repetida e resposta antiga não substitui uma decisão posterior', () => {
  const rejected = reply(pending,'Contrato','excluded');
  const delayed = reply(rejected,'Contrato','ok','2026-12-30');
  assert.equal(delayed.status,'Descartada');
  assert.equal(existingPosting(job,[delayed]),delayed);
  assert.equal(isApplication(delayed),false);
  assert.throws(()=>reply(pending,'Contrato','ok','2027-01-01'));
  assert.throws(()=>reply(pending,'Desconhecido'));
});

test('a identidade do anúncio é estável nos aparelhos e isolada por conta', async () => {
  assert.equal(await reviewJobId(owner,link),await reviewJobId(owner,link));
  assert.notEqual(await reviewJobId(owner,link),await reviewJobId('b724cf41-aa4c-4209-a6b3-e93a78620478',link));
});

test('dois aparelhos, cache vazio, edição offline e resposta simultânea convergem sem perder histórico', async () => {
  let row;
  const table = {
    select(){return this;}, eq(){return this;}, maybeSingle(){return {data:row};},
    insert(value){row=structuredClone(value);return {};},
    update(value){return {eq(){return this;},select(){row=structuredClone(value);return {data:[{id:row.id}]};}};}
  };
  const client = {from:()=>table};
  const write = (record,flags) => saveCloudJob(client,{record,...flags},owner,()=>true);
  const coldStart = () => reconcileCloudJobs([],structuredClone([row]),[]).records[0];
  await write(pending,{reviewDiscoveryOnly:true});
  const phone = coldStart();
  const computer = coldStart();
  await write({...phone,notes:'Contato pelo RH'});
  const location = reply(phone,'Local de contratação');
  const contract = reply(computer,'Contrato');
  await write(location,{reviewReplyOnly:true});
  await write(contract,{reviewReplyOnly:true});
  await write(contract,{reviewReplyOnly:true});
  await write(pending,{reviewDiscoveryOnly:true});
  const fresh = coldStart();
  assert.equal(fresh.status,'Para aplicar');
  assert.equal(fresh.notes,'Contato pelo RH');
  assert.equal(fresh.reviewHistory.length,2);
  assert.ok(fresh.reviewHistory.every(e=>e.date && e.source && e.response));
  await write({...fresh,status:'Aplicada',dateApplied:'2026-12-31'});
  await write(contract,{reviewReplyOnly:true});
  assert.equal(coldStart().status,'Aplicada');
});
