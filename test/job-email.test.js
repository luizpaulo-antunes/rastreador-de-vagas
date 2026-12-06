import assert from 'node:assert/strict';
import test from 'node:test';
import {buildJobEmail, emailFromJobDescription, jobEmailLinks} from '../job-email.js';
import {buildUserProfileFromResumeText} from '../user-profile.js';

test('extrai endereço único e exige escolha quando a publicação tem vários contatos', () => {
  assert.equal(emailFromJobDescription('Envie CV para <Vagas@Empresa.com.br>. Fale com vagas@empresa.com.br'), 'vagas@empresa.com.br');
  assert.equal(emailFromJobDescription('CV para a@empresa.com ou b@empresa.com'), '');
  assert.equal(emailFromJobDescription('Nenhum contato informado'), '');
  assert.equal(emailFromJobDescription('+55 11 98983-7091|lana.anjos@entrustit.com.br'), 'lana.anjos@entrustit.com.br');
});

test('preserva assunto e mensagem com acentos, sinais e parágrafos nos dois clientes', () => {
  const draft = {to: 'qa+jobs@example.com', subject: 'QA / Automação & APIs #42', body: 'Olá!\n\nTypeScript & Playwright + API?\nObrigada.'};
  const links = jobEmailLinks(draft);
  const mailto = new URL(links.mailto);
  const gmail = new URL(links.gmail);
  assert.equal(decodeURIComponent(mailto.pathname), draft.to);
  assert.equal(mailto.searchParams.get('subject'), draft.subject);
  assert.equal(gmail.searchParams.get('su'), draft.subject);
  assert.equal(gmail.searchParams.get('to'), draft.to);
  assert.equal(mailto.searchParams.get('body'), draft.body.replaceAll('\n', '\r\n'));
  assert.equal(gmail.searchParams.get('body'), mailto.searchParams.get('body'));
  assert.equal(gmail.searchParams.has('bcc'), false);
});

test('impede cabeçalhos e destinatários injetados em contatos legados', () => {
  for (const to of ['', 'invalid', 'a@example.com\r\nbcc:hidden@example.com', 'a@example.com?bcc=x@example.com', 'a@example.com,b@example.com']) {
    assert.equal(jobEmailLinks({to}), null);
  }
  const links = jobEmailLinks({to: 'a@example.com', subject: 'QA\r\nBcc: hidden@example.com'});
  const url = new URL(links.mailto);
  assert.equal(url.searchParams.get('subject'), 'QA Bcc: hidden@example.com');
  assert.equal(url.searchParams.has('bcc'), false);
});

test('usa dados da vaga e evidências do perfil sem depender da análise em memória', () => {
  const profile = buildUserProfileFromResumeText('Ana Silva\nSenior QA Engineer. Built Playwright and TypeScript automated tests.');
  const record = {company: 'Acme', role: 'QA Engineer', jobDescription: 'Required: SAP and Tricentis Tosca. Contact jobs@acme.com'};
  const original = JSON.stringify(record);
  const draft = buildJobEmail({record, profile, candidateName: 'Ana Silva', language: 'en'});
  assert.equal(draft.to, 'jobs@acme.com');
  assert.match(draft.subject, /QA Engineer/);
  assert.match(draft.body, /Acme/);
  assert.match(draft.body, /Ana Silva/);
  assert.doesNotMatch(draft.body, /experience (?:in|with) (?:SAP|Tricentis)/i);
  assert.equal(JSON.stringify(record), original);
  assert.equal(buildJobEmail({record: {...record, contactEmail: 'chosen@acme.com'}, profile}).to, 'chosen@acme.com');
  assert.doesNotThrow(() => buildJobEmail({record: {company: 'Antiga', role: 'QA'}}));
});
