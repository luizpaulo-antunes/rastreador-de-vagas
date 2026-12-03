import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

import {buildCoverLetter} from '../cover-letter.js';
import {analyzeJobDescription} from '../profile-data.js';
import {buildUserProfileFromResumeText} from '../user-profile.js';

const profile = buildUserProfileFromResumeText(`
Senior QA Engineer with 10+ years of experience in software quality and test automation.
Built Playwright and TypeScript automation suites for web applications.
Integrated automated tests into CI/CD pipelines and GitHub Actions.
Managed Jira traceability and investigated defects through root cause analysis.
`);

const analysis = analyzeJobDescription(`
Job Summary
We need a Senior QA Automation Engineer.
Responsibilities: build Playwright and TypeScript automation, integrate tests into CI/CD,
manage defects with a bug tracker, and investigate root causes.
Qualifications: experience with Playwright, TypeScript, and Jira.
`, {profile, title: 'Senior QA Automation Engineer'});

test('gera cover letter em português com cargo, empresa, nome e evidências do perfil', () => {
  const result = buildCoverLetter({
    profile,
    analysis,
    jobTitle: 'Senior QA Automation Engineer',
    company: 'Acme Inc.',
    candidateName: 'Luiz Paulo Antunes',
    language: 'pt-BR',
  });

  assert.equal(result.language, 'pt-BR');
  assert.equal(result.generatedFrom, 'profile-evidence');
  assert.match(result.subject, /Senior QA Automation Engineer/);
  assert.match(result.body, /Acme Inc\./);
  assert.match(result.body, /Luiz Paulo Antunes/);
  assert.match(result.body, /Playwright/);
  assert.match(result.body, /CI\/CD/);
  assert.ok(result.highlights.some(item => item.id === 'cicd'));
  assert.ok(result.highlights.some(item => item.id === 'playwright'));
});

test('gera cover letter em inglês e não apresenta uma ferramenta ausente como experiência', () => {
  const result = buildCoverLetter({
    profile,
    analysis,
    jobTitle: 'Senior QA Automation Engineer',
    company: 'Acme Inc.',
    candidateName: 'Luiz Paulo Antunes',
    language: 'en',
  });

  assert.equal(result.language, 'en');
  assert.match(result.body, /Hello Acme Inc\. recruiting team/);
  assert.match(result.body, /Best regards/);
  assert.match(result.body, /Playwright/);
  assert.doesNotMatch(result.body, /Docker/);
});

test('usa evidências do perfil quando não há análise pronta e normaliza idioma desconhecido', () => {
  const result = buildCoverLetter({
    profile,
    jobTitle: 'QA Engineer',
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
