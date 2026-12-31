import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateSeniorQa} from '../eligibility.js';
import {linkedInSkillSource} from '../linkedin-skills.js';
import {buildMasterProfile, buildUserProfileFromResumeText} from '../user-profile.js';
import {rankPostings} from '../job-discovery.js';
import {rankResumes, resumeDraft} from '../resume-match.js';

const base = {company:'Empresa Teste', title:'QA Sênior',location:'Brasil',contract:'CLT',workplace:'remote',link:'https://jobs.quickin.io/teste/jobs/123',postedAt:'2026-12-30', description:'Requisitos\n- Playwright\n- TypeScript\n- Automação de testes'};
const cases = [
  [{title:'Junior QA Engineer'},'excluded'],[{title:'QA Pleno'},'excluded'],
  [{location:'LATAM',contract:'Contractor'},'review'],[{salary:'R$ 7.000 por mês'},'excluded'],
  [{salary:'R$ 12.000 por mês'},'eligible'],[{contract:'PJ'},'eligible'],
  [{location:'Brasil',contract:'',description:'Somos uma plataforma B2B'},'review'],
  [{contract:'B2B',location:'Remote Brazil'},'eligible'],
  [{location:'Brasil',description:'Obrigatório residir em São Paulo'},'excluded'],
  [{link:'https://upwork.com/job/teste'},'excluded'],
  [{salary:'BRL 144000 YEAR'},'eligible'],[{salary:'USD 3000 / mês'},'review'],
  [{description:'Remoto. Auxílio alimentação R$ 700.'},'eligible']
];
test('separa elegibilidade de afinidade técnica',()=>{
  for (const [fields,want] of cases) assert.equal(evaluateSeniorQa({...base,...fields},'remote').state,want,JSON.stringify(fields));
});
test('fonte privada distingue curso, vínculo e competência declarada, preservando termos fora da taxonomia',()=>{
  const src=linkedInSkillSource([{name:'Robot Framework',expanded:['Analista da empresa Exemplo']},{name:'Ferramenta Exótica',info:['Curso certificado']},{name:'Git',info:['2 recomendações de competência']}],{seniorQa:true});
  const profile=buildMasterProfile([src]);
  assert.equal(profile.skillCatalog.find(s=>s.label==='Ferramenta Exótica').level,'exposure');
  assert.equal(src.profile.linkedInEntries[0].work.length,1);
  assert.equal(src.profile.linkedInEntries[2].references.length,0);
  const standard=buildUserProfileFromResumeText('Automatizei testes com Playwright e TypeScript.');
  const account={...standard,sources:[src]};
  const jobs=cases.slice(0,6).map(([fields],i)=>({...base,...fields,company:'Empresa '+i,link:base.link+i}));
  const rank=(profile,includeReview)=>rankPostings(jobs,{profile,now:Date.parse('2026-12-31'),includeReview});
  assert.deepEqual(rank(account,false).map(j=>j.company).sort(),['Empresa 4','Empresa 5']);
  assert.equal(rank(account,true).filter(j=>j.eligibility.state==='review').length,1);
  assert.ok(rank(standard,false).length>2);
});
test('recomenda o PDF com evidências e preserva as linhas de experiência do original',()=>{
  const resumes=['geral','qa'].map((id,i)=>({id,title:id,language_code:'pt-BR',version:1,is_primary:i===0}));
  const sources=resumes.map((r,i)=>({kind:'resume',resumeId:r.id,resumeVersion:1,profile:buildUserProfileFromResumeText(i?'Trabalhei com Playwright e TypeScript. Automatizei testes de API.':'Trabalhei com design visual.')}));
  const [choice]=rankResumes(resumes,{sources},base.description,'pt-BR');
  assert.equal(choice.resume.id,'qa');
  const body='Nome\nEmprego 01/2024 – 03/2025\nTrabalhei com Playwright e TypeScript.';
  const draft=resumeDraft(body,choice);
  assert.ok(draft.text.includes(body.split('\n').slice(1).join('\n')));
  assert.ok(draft.terms.length>0);
});
