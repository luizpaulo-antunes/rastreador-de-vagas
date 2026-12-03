import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

import {buildCoverLetter} from '../cover-letter.js';
import {analyzeJobDescription} from '../profile-data.js';
import {buildUserProfileFromResumeText} from '../user-profile.js';

const profile = buildUserProfileFromResumeText(`
Senior QA Engineer with 10+ years of experience in software quality and test automation.
Maintained a Playwright and TypeScript automation ecosystem with 248 spec files and 1,300+ test declarations covering more than 100 traceable product requirements.
Designed REST API service clients and contract checks using OpenAPI, Ajv, and JSON Schema.
Integrated automated tests into GitLab CI pipelines with smoke and regression profiles.
Managed Jira traceability and investigated defects through root cause analysis.
`);

const jobDescription = `
Job Summary
We need a Senior QA Automation Engineer.
Responsibilities: build Playwright and TypeScript automation, integrate tests into CI/CD,
manage defects with a bug tracker, and investigate root causes.
Qualifications: experience with Playwright, TypeScript, and Jira.
`;

const analysis = analyzeJobDescription(jobDescription, {profile, title: 'Senior QA Automation Engineer'});

test('gera cover letter em português com cargo, empresa, nome e evidências do perfil', () => {
  const result = buildCoverLetter({
    profile,
    analysis,
    jobTitle: 'Senior QA Automation Engineer',
    jobDescription,
    company: 'Acme Inc.',
    candidateName: 'Luiz Paulo Antunes',
    language: 'pt-BR',
  });

  assert.equal(result.language, 'pt-BR');
  assert.equal(result.generatedFrom, 'profile-evidence-and-job-context');
  assert.match(result.subject, /Senior QA Automation Engineer/);
  assert.match(result.body, /Acme Inc\./);
  assert.match(result.body, /Luiz Paulo Antunes/);
  assert.match(result.body, /Playwright/);
  assert.match(result.body, /CI\/CD/);
  assert.match(result.body, /248 specs Playwright/);
  assert.ok(result.highlights.some(item => item.id === 'cicd'));
  assert.ok(result.highlights.some(item => item.id === 'playwright'));
});

test('gera cover letter em inglês e não apresenta uma ferramenta ausente como experiência', () => {
  const result = buildCoverLetter({
    profile,
    analysis,
    jobTitle: 'Senior QA Automation Engineer',
    jobDescription: `${jobDescription} This role supports crypto payments and stablecoin flows.`,
    company: 'Acme Inc.',
    candidateName: 'Luiz Paulo Antunes',
    language: 'en',
  });

  assert.equal(result.language, 'en');
  assert.match(result.body, /Hello Acme Inc\. recruiting team/);
  assert.match(result.body, /Best regards/);
  assert.match(result.body, /Playwright/);
  assert.match(result.body, /payment flows/);
  assert.match(result.body, /248 Playwright spec files/);
  assert.doesNotMatch(result.body, /APIs REST|integrações|Testes manuais|Inglês|e quality gates/);
  assert.doesNotMatch(result.body, /My resume reflects hands-on experience/);
  assert.doesNotMatch(result.body, /Docker/);
});

test('usa evidências do perfil quando não há análise pronta e normaliza idioma desconhecido', () => {
  const result = buildCoverLetter({
    profile,
    jobTitle: 'QA Engineer',
    jobDescription: 'A web QA role focused on exploratory and API testing.',
    language: 'es',
  });

  assert.equal(result.language, 'pt-BR');
  assert.match(result.body, /posição de QA Engineer/);
  assert.match(result.body, /Playwright/);
  assert.ok(result.highlights.length > 0);
});

test('contrato da interface expõe edição, cópia e download da carta', () => {
  const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const appSource = readFileSync(new URL('../app.js', import.meta.url), 'utf8');

  for (const id of [
    'coverLetterPanel',
    'coverLetterLanguage',
    'coverLetterCompany',
    'coverLetterName',
    'generateCoverLetterBtn',
    'coverLetterEditor',
    'coverLetterText',
    'copyCoverLetterBtn',
    'downloadCoverLetterBtn',
    'exportCoverLetterPdfBtn',
    'coverLetterStatus',
  ]) {
    assert.match(indexHtml, new RegExp(`\\bid=["']${id}["']`), `Elemento #${id} não encontrado`);
  }

  assert.match(indexHtml, /Gerada localmente/);
  assert.match(appSource, /buildCoverLetter\(/);
  assert.match(appSource, /navigator\.clipboard\?\.writeText/);
  assert.match(appSource, /download\(coverLetterFilename/);
  assert.match(appSource, /window\.open\('', '_blank'\)/);
  assert.match(appSource, /Escolha “Salvar como PDF”/);
});
