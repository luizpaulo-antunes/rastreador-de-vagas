import assert from 'node:assert/strict';
import test from 'node:test';

import {SKILL_CATALOG, analyzeJobDescription, visibleSkillsByGroup} from '../profile-data.js';
import {
  buildUserProfileFromResumeText,
  createUserProfileFromResumeText,
  masterProfileHasResume,
  mergeMasterProfiles,
  mergeMasterProfilesForResumes,
  reconcileMasterProfileResumes,
  upsertMasterProfileSource,
  upsertResumeProfile,
} from '../user-profile.js';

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

test('perfil-base acumula currículos PT e EN sem depender do principal', () => {
  const pt = buildUserProfileFromResumeText('QA Engineer com 10+ anos de experiência. Utilizei Java e Selenium em automação.');
  const en = buildUserProfileFromResumeText('Senior QA Engineer. Built Playwright and TypeScript automated tests.');
  const ptResume = {id: 'pt-id', version: 1, title: 'Currículo PT', language_code: 'pt-BR', is_primary: true};
  const enResume = {id: 'en-id', version: 1, title: 'Resume EN', language_code: 'en', is_primary: false};

  const withPt = upsertResumeProfile(null, {resume: ptResume, profile: pt});
  const master = upsertResumeProfile(withPt, {resume: enResume, profile: en});

  assert.equal(master.source, 'resume-library');
  assert.equal(master.stats.resumeCount, 2);
  assert.equal(skill(master, 'java').level, 'working');
  assert.equal(skill(master, 'playwright').level, 'working');
  assert.equal(master.seniority.years, 10);
  assert.ok(masterProfileHasResume(master, ptResume));
  assert.ok(masterProfileHasResume(master, enResume));

  const afterPrimarySwitch = upsertResumeProfile(master, {
    resume: {...enResume, is_primary: true},
    profile: en,
  });
  assert.equal(skill(afterPrimarySwitch, 'java').level, 'working');
  assert.equal(afterPrimarySwitch.stats.resumeCount, 2);
  const result = analyzeJobDescription('Requisitos: Experiência com Java e Playwright.', {profile: afterPrimarySwitch});
  assert.ok(result.matches.some(item => item.id === 'java'));
  assert.ok(result.matches.some(item => item.id === 'playwright'));
});

test('substituir uma versão atualiza somente sua fonte e excluir remove somente aquela evidência', () => {
  const first = buildUserProfileFromResumeText('Built Selenium automated tests.');
  const replacement = buildUserProfileFromResumeText('Built Playwright automated tests.');
  const other = buildUserProfileFromResumeText('Used Postman for REST API testing.');
  const resume = {id: 'resume-a', version: 1, title: 'Base', language_code: 'pt-BR'};
  const otherResume = {id: 'resume-b', version: 1, title: 'API', language_code: 'en'};
  let master = upsertResumeProfile(null, {resume, profile: first});
  master = upsertResumeProfile(master, {resume: otherResume, profile: other});
  master = upsertResumeProfile(master, {resume: {...resume, version: 2}, profile: replacement});

  assert.equal(master.stats.resumeCount, 2);
  assert.equal(skill(master, 'selenium').level, 'gap');
  assert.equal(skill(master, 'playwright').level, 'working');
  assert.equal(skill(master, 'postman').level, 'working');
  assert.ok(masterProfileHasResume(master, {...resume, version: 2}));
  assert.equal(masterProfileHasResume(master, resume), false);

  const reconciled = reconcileMasterProfileResumes(master, [{...resume, version: 2, is_ready: true}]);
  assert.equal(reconciled.stats.resumeCount, 1);
  assert.equal(skill(reconciled, 'postman').level, 'gap');
  assert.equal(skill(reconciled, 'playwright').level, 'working');
});

test('fonte curada privada sobrevive a inclusão e exclusão de PDFs', () => {
  const curated = buildUserProfileFromResumeText('Senior QA with 12+ years of experience. Used Java and JMeter.');
  const pdf = buildUserProfileFromResumeText('Built Playwright tests.');
  let master = upsertMasterProfileSource(null, {
    id: 'legacy-curated',
    kind: 'curated',
    title: 'Perfil-base revisado',
    languageCode: 'pt-BR',
    profile: {...curated, name: 'Pessoa Usuária'},
  });
  master = upsertResumeProfile(master, {
    resume: {id: 'pdf', version: 1, title: 'Resume EN', language_code: 'en'},
    profile: pdf,
  });
  const reconciled = reconcileMasterProfileResumes(master, []);

  assert.equal(reconciled.stats.sourceCount, 1);
  assert.equal(reconciled.stats.resumeCount, 0);
  assert.equal(reconciled.name, 'Pessoa Usuária');
  assert.equal(skill(reconciled, 'java').level, 'working');
  assert.equal(skill(reconciled, 'playwright').level, 'gap');
});

test('sincronização une fontes criadas em aparelhos diferentes', () => {
  const pt = upsertResumeProfile(null, {
    resume: {id: 'pt', version: 1, title: 'PT', language_code: 'pt-BR', updated_at: '2026-12-01T10:00:00Z'},
    profile: buildUserProfileFromResumeText('Utilizei Selenium em automação.'),
  });
  const en = upsertResumeProfile(null, {
    resume: {id: 'en', version: 1, title: 'EN', language_code: 'en', updated_at: '2026-12-01T11:00:00Z'},
    profile: buildUserProfileFromResumeText('Built Playwright automated tests.'),
  });
  const merged = mergeMasterProfiles(pt, en);

  assert.equal(merged.stats.resumeCount, 2);
  assert.equal(skill(merged, 'selenium').level, 'working');
  assert.equal(skill(merged, 'playwright').level, 'working');
});

test('sincronização não ressuscita fonte excluída que ainda existe no cache remoto', () => {
  const keptResume = {id: 'kept', version: 1, title: 'PT', language_code: 'pt-BR', is_ready: true};
  const deletedResume = {id: 'deleted', version: 1, title: 'EN', language_code: 'en', is_ready: true};
  let remote = upsertResumeProfile(null, {
    resume: keptResume,
    profile: buildUserProfileFromResumeText('Utilizei Selenium em automação.'),
  });
  remote = upsertResumeProfile(remote, {
    resume: deletedResume,
    profile: buildUserProfileFromResumeText('Built Playwright automated tests.'),
  });
  const local = upsertResumeProfile(null, {
    resume: keptResume,
    profile: buildUserProfileFromResumeText('Utilizei Selenium em automação.'),
  });

  const merged = mergeMasterProfilesForResumes(remote, local, [keptResume]);

  assert.equal(merged.stats.resumeCount, 1);
  assert.equal(skill(merged, 'selenium').level, 'working');
  assert.equal(skill(merged, 'playwright').level, 'gap');
  assert.equal(masterProfileHasResume(merged, deletedResume), false);
});

test('sincronização descarta evidência de uma versão substituída antes de hidratar a nova', () => {
  const oldResume = {id: 'same-id', version: 1, title: 'Base', language_code: 'pt-BR', is_ready: true};
  const remote = upsertResumeProfile(null, {
    resume: oldResume,
    profile: buildUserProfileFromResumeText('Built Selenium automated tests.'),
  });

  const merged = mergeMasterProfilesForResumes(remote, null, [{...oldResume, version: 2}]);

  assert.equal(merged, null);
});

test('duração de carreira e de cada ferramenta ficam ligadas à sua evidência em PT e EN', () => {
  for (const text of [
    '10+ anos em QA, 2+ anos de experiência com Playwright e TypeScript. Selenium (1,5 anos).',
    '10+ years in QA, 2+ years using Playwright and TypeScript. Selenium (1.5 years).'
  ]) {
    const profile = buildUserProfileFromResumeText(text);
    assert.equal(profile.seniority.years, 10);
    assert.match(skill(profile, 'playwright').years, /^2\+/);
    assert.match(skill(profile, 'typescript').years, /^2\+/);
    assert.match(skill(profile, 'selenium').years, /^1\.5\+/);
    const result = analyzeJobDescription('3–5 years with Playwright.', {profile});
    assert.ok(result.partials.some(item => item.id === 'playwright' && item.label.includes('3+')));
    assert.ok(!result.matches.some(item => item.id === 'seniority'));
  }
  const profile = buildUserProfileFromResumeText('2 anos de experiência com Playwright.');
  assert.equal(profile.seniority.years, null);
});
