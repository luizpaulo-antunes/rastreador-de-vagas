import assert from 'node:assert/strict';
import test from 'node:test';

import {SKILL_CATALOG, analyzeJobDescription, visibleSkillsByGroup} from '../profile-data.js';
import {buildUserProfileFromResumeText, createUserProfileFromResumeText} from '../user-profile.js';

function skill(profile, id) {
  return profile.skillCatalog.find(item => item.id === id);
}

test('gera um catálogo novo usando somente evidências do currículo enviado', () => {
  const resume = `
Senior QA Engineer with 7+ years of experience in software quality.
Built and maintained Selenium WebDriver suites for critical web applications.
Validated REST APIs and integrations with automated contract tests.
`;
  const profile = buildUserProfileFromResumeText(resume);
  const selenium = skill(profile, 'selenium');
  const playwright = skill(profile, 'playwright');

  assert.equal(profile.skillCatalog.length, SKILL_CATALOG.length);
  assert.equal(selenium.level, 'working');
  assert.equal(selenium.evidence, 'Built and maintained Selenium WebDriver suites for critical web applications.');
  assert.equal(playwright.level, 'gap');
  assert.equal(playwright.years, undefined);
  assert.equal(playwright.evidence, 'Competência não identificada no currículo enviado.');
  assert.ok(!selenium.evidence.includes('Experiência anterior'));
  assert.ok(!playwright.evidence.includes('248 specs'));
  assert.equal(SKILL_CATALOG.find(item => item.id === 'selenium').level, undefined);
  assert.equal(SKILL_CATALOG.find(item => item.id === 'selenium').evidence, undefined);
  assert.equal(SKILL_CATALOG.find(item => item.id === 'selenium').years, undefined);
});

test('não transforma simples conhecimento em experiência forte', () => {
  const profile = buildUserProfileFromResumeText(`
QA Analyst
Knowledge of Playwright and basic Docker familiarity.
Used Postman to validate REST APIs in a client project.
`);

  assert.equal(skill(profile, 'playwright').level, 'exposure');
  assert.equal(skill(profile, 'docker').level, 'exposure');
  assert.equal(skill(profile, 'postman').level, 'working');
  assert.equal(skill(profile, 'kubernetes').level, 'gap');
});

test('não transforma declarações explícitas de ausência de experiência em competências', () => {
  const profile = buildUserProfileFromResumeText(`
I have no Playwright experience.
No hands-on experience with Docker.
Sem experiência profissional em Kubernetes.
`);

  assert.equal(skill(profile, 'playwright').level, 'gap');
  assert.equal(skill(profile, 'docker').level, 'gap');
  assert.equal(skill(profile, 'kubernetes').level, 'gap');
});

test('infere senioridade por tempo explícito sem herdar os anos do perfil-base', () => {
  const mid = buildUserProfileFromResumeText('QA Engineer with 4 years of experience in software quality.');
  const senior = buildUserProfileFromResumeText('More than 8 years of experience in Quality Assurance and test automation.');
  const unknown = buildUserProfileFromResumeText('Automated tests with Selenium.');

  assert.equal(mid.seniority.level, 'mid');
  assert.equal(mid.seniority.years, 4);
  assert.equal(mid.seniority.confidence, 'high');
  assert.equal(senior.seniority.level, 'senior');
  assert.equal(senior.seniority.years, 8);
  assert.equal(unknown.seniority.level, 'unknown');
  assert.equal(unknown.seniority.years, null);
  assert.ok(!unknown.seniority.yearsLabel.includes('10'));
});

test('usa períodos profissionais como estimativa conservadora e ignora formação', () => {
  const profile = buildUserProfileFromResumeText(`
Education: University degree, 2010 - 2014
QA Analyst, Company A, Jan 2018 - Dec 2021
Senior QA Engineer, Company B, fev/2022 - atual
`, {referenceYear: 2025});

  assert.equal(profile.seniority.level, 'senior');
  assert.equal(profile.seniority.years, 6);
  assert.equal(profile.seniority.basis, 'employment-periods');
  assert.ok(!profile.seniority.evidence.includes('University'));
});

test('perfil personalizado altera a análise e a senioridade exigida', () => {
  const profile = buildUserProfileFromResumeText(`
QA Engineer with 4 years of experience in software quality.
Built Selenium automated tests for web applications.
`);
  const vacancy = `
Requisitos Obrigatórios:
5+ anos de experiência em QA.
Experiência com Selenium.
Experiência com Playwright.
`;
  const result = analyzeJobDescription(vacancy, {profile});

  assert.ok(result.matches.some(item => item.id === 'selenium'));
  assert.ok(result.matches.some(item => item.id === 'seniority'));
  assert.ok(result.gaps.some(item => item.id === 'playwright'));
  assert.equal(result.matches.find(item => item.id === 'seniority').years, '4+ anos informados no currículo');
});

test('aceita catálogo do perfil enviado e agrupa apenas as competências visíveis desse catálogo', () => {
  const catalog = [
    {id: 'one', label: 'Ferramenta One', group: 'Ferramentas', level: 'working', aliases: ['one'], evidence: 'Usei One.'},
    {id: 'two', label: 'Ferramenta Two', group: 'Ferramentas', level: 'gap', aliases: ['two'], evidence: 'Não identificada.'},
  ];
  const result = analyzeJobDescription('Requisitos: Experiência com One e Two.', {
    profile: {source: 'resume-text', schemaVersion: 1, skillCatalog: catalog},
  });
  const groups = visibleSkillsByGroup(catalog);

  assert.ok(result.matches.some(item => item.id === 'one'));
  assert.ok(result.gaps.some(item => item.id === 'two'));
  assert.deepEqual(groups.map(group => group.skills.map(item => item.id)), [['one']]);
});

test('catálogo personalizado isolado não herda a senioridade do perfil-base', () => {
  const catalog = [
    {id: 'qa-custom', label: 'QA personalizado', group: 'Qualidade', level: 'working', aliases: ['qa automation'], evidence: 'QA Automation.'},
  ];
  const result = analyzeJobDescription(`
Requisitos Obrigatórios:
10+ anos de QA Automation.
`, {profile: {source: 'resume-text', schemaVersion: 1, skillCatalog: catalog}});

  const seniority = result.gaps.find(item => item.id === 'seniority');
  assert.ok(seniority);
  assert.equal(seniority.years, 'Tempo não comprovado');
  assert.equal(seniority.evidence, 'O currículo enviado não informa senioridade.');
});

test('cargo sênior sem tempo declarado atende parcialmente, sem inventar anos', () => {
  const profile = buildUserProfileFromResumeText('Senior QA Engineer. Built Selenium automation.');
  const result = analyzeJobDescription('Requisitos: 5+ anos de QA Automation.', {profile});
  const seniority = result.matches.find(item => item.id === 'seniority');

  assert.ok(seniority);
  assert.equal(seniority.factor, 0.75);
  assert.equal(profile.seniority.years, null);
  assert.match(seniority.years, /tempo não comprovado/i);
});

test('alias de construção oferece a mesma API pura', () => {
  assert.deepEqual(
    createUserProfileFromResumeText('Worked with Selenium.'),
    buildUserProfileFromResumeText('Worked with Selenium.'),
  );
});
