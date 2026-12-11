import assert from 'node:assert/strict';
import test from 'node:test';

import {SKILL_CATALOG, analyzeJobDescription} from '../profile-data.js';
import {buildUserProfileFromResumeText} from '../user-profile.js';

const candidateProfile = buildUserProfileFromResumeText(`
Senior QA Engineer with 10+ years of experience in software quality and test automation.
Built Selenium WebDriver and Playwright suites with Ruby, HTTParty, Cucumber, BDD, Appium and Robot Framework.
Planned manual, functional, exploratory, unit, regression, smoke, performance and JMeter testing.
Validated REST APIs using Postman and managed JSON contracts, integrations and SoapUI services.
Integrated automated tests into CI/CD, GitHub Actions and Git workflows with pull-request reviews.
Extensive experience with Agile, Scrum and Kanban teams, using Jira for traceability and collaborating with client teams.
Investigated logs, debugging, security issues and root causes using monitoring tools.
Used Java, Kotlin and JavaScript for automated testing and SQL for data validation.
Completed higher education in Information Technology.
`);

function analyze(description, options = {}) {
  return analyzeJobDescription(description, {profile: candidateProfile, ...options});
}

const completeVacancy = `
**Responsabilidades:**

Planejar, estruturar e executar estratégias, cenários e ciclos de testes de software.
Desenvolver, implementar e manter testes automatizados, integrando-os aos pipelines de CI/CD.
Executar testes funcionais, unitários, de integração, regressão, performance e carga.
Atuar na automação de testes de APIs e aplicações mobile.
Identificar, documentar, classificar e acompanhar defeitos, vulnerabilidades e inconsistências.
Realizar testes de compatibilidade em diferentes dispositivos e versões dos sistemas Android e iOS.
Avaliar aspectos de usabilidade, acessibilidade, segurança e desempenho das aplicações.
Analisar logs, realizar debugging e apoiar a identificação da causa raiz de problemas.
Validar integrações com APIs, SDKs de terceiros e serviços externos.
Participar de revisões técnicas, processos de Pull Request e cerimônias ágeis.

Requisitos Obrigatórios

Ensino superior completo ou em andamento em Tecnologia da Informação, Ciência da Computação, Engenharia de Software ou áreas correlatas.
Mínimo de 5 anos de experiência como Analista de Qualidade ou Analista de Testes.
Experiência sólida em planejamento, elaboração e execução de testes de software.
Experiência prática em automação de testes utilizando Ruby, Cucumber, HTTParty e Selenium.
Experiência com testes de performance utilizando JMeter e K6.
Experiência com Postman para testes e validação de APIs.
Conhecimento e experiência na aplicação de Behavior Driven Development (BDD).
Experiência com GitHub, controle de versionamento e processos de Pull Request.
Conhecimento de processos de Integração Contínua e Entrega Contínua (CI/CD).
Conhecimento de metodologias ágeis e práticas de desenvolvimento de software.

Requisitos Desejáveis

Conhecimento de Maestro, Appium, Playwright, JUnit, Robot Framework, REST-assured, Arquillian, Espresso, XCUITest e Detox.
Conhecimento em testes de performance mobile, utilizando Xcode Instruments, Android Studio Profiler ou ferramentas de APM.
Conhecimento em testes de usabilidade e acessibilidade, incluindo diretrizes WCAG.
Conhecimento em testes de segurança mobile, OWASP Mobile Top 10 e ferramentas SAST e DAST.
Experiência na validação de APIs RESTful e GraphQL.
Conhecimento em bancos de dados DB2 e NoSQL.
Experiência com Docker, Kubernetes e OpenShift.
Conhecimento em bancos de dados Redis e Oracle.
Conhecimento em Java, Kotlin, Swift, Python, JavaScript e COBOL.

Habilidades:

Perfil analítico, investigativo e orientado à qualidade.
Autonomia e senso de responsabilidade na condução das atividades.
Boa comunicação e habilidade para trabalhar em equipe.
`;

test('avalia cada requisito e mantém as listas visuais sem duplicatas', () => {
  const result = analyze(completeVacancy);
  const withoutInfrastructureGap = analyze(completeVacancy.replace('Experiência com Docker, Kubernetes e OpenShift.', ''));
  const withoutRubyMatch = analyze(completeVacancy.replace('Experiência prática em automação de testes utilizando Ruby, Cucumber, HTTParty e Selenium.', ''));

  assert.ok(result.totalRequirementCount >= 30);
  assert.ok(result.evaluatedRequirementCount >= 25);
  assert.ok(result.unmappedRequirementCount >= 0);
  assert.ok(result.scoredSignalCount > result.matches.length + result.partials.length + result.gaps.length);
  assert.equal(result.matches.filter(item => item.id === 'qa').length, 1);
  assert.ok(result.gaps.some(item => item.id === 'docker'));
  assert.ok(result.gaps.some(item => item.id === 'k6'));
  assert.ok(result.gaps.some(item => item.id === 'graphql'));
  assert.ok(withoutInfrastructureGap.score > result.score);
  assert.ok(withoutRubyMatch.score < result.score);
});

test('remover um requisito atendido reduz a nota e remover uma lacuna aumenta a nota', () => {
 const description = `
Requisitos Obrigatórios:
5+ anos de experiência em QA Automation.
Experiência com metodologias ágeis.
Experiência com Docker.
`;
  const baseline = analyze(description);
  const withoutMatch = analyze(description.replace('Experiência com metodologias ágeis.', ''));
  const withoutGap = analyze(description.replace('Experiência com Docker.', ''));

  assert.ok(withoutMatch.score < baseline.score, `${withoutMatch.score} deveria ser menor que ${baseline.score}`);
  assert.ok(withoutGap.score > baseline.score, `${withoutGap.score} deveria ser maior que ${baseline.score}`);
});

test('requisitos repetidos são pontuados por ocorrência, mas exibidos uma única vez', () => {
  const oneGap = analyze(`
Requisitos Obrigatórios:
5+ anos de QA Automation.
Experiência com Selenium.
Experiência com Docker.
`);
  const twoGaps = analyze(`
Requisitos Obrigatórios:
5+ anos de QA Automation.
Experiência com Selenium.
Experiência com Docker.
Docker é obrigatório para executar os testes.
`);

  assert.ok(twoGaps.score < oneGap.score);
  assert.equal(twoGaps.gaps.filter(item => item.id === 'docker').length, 1);
  assert.equal(twoGaps.evaluatedRequirementCount, oneGap.evaluatedRequirementCount + 1);
});

test('lacuna obrigatória pesa mais que a mesma lacuna desejável', () => {
  const requiredGap = analyze(`
Requisitos Obrigatórios:
5+ anos de QA Automation.
Experiência com Selenium.
Experiência com Docker.
Requisitos Desejáveis:
Experiência com Playwright.
`);
  const preferredGap = analyze(`
Requisitos Obrigatórios:
5+ anos de QA Automation.
Experiência com Selenium.
Experiência com Playwright.
Requisitos Desejáveis:
Experiência com Docker.
`);

  assert.ok(requiredGap.score < preferredGap.score, `${requiredGap.score} deveria ser menor que ${preferredGap.score}`);
});

test('headings com markdown e conteúdo na mesma linha são reconhecidos', () => {
  const result = analyze(`
**Responsabilidades:** Executar testes funcionais e exploratórios.
**Requisitos Obrigatórios:** Experiência com Selenium.
**Requisitos Desejáveis:** Docker.
**Habilidades:** Boa comunicação e trabalho em equipe.
`);

  assert.equal(result.totalRequirementCount, 4);
  assert.equal(result.evaluatedRequirementCount, 4);
});

test('reconhece os requisitos em inglês e ignora o rodapé mesmo com perfis já salvos', () => {
  const existingProfile = {
    ...candidateProfile,
    skillCatalog: candidateProfile.skillCatalog.map(skill => ({
      ...skill,
      aliases: skill.aliases.filter(alias => !['manual quality assurance', 'test plans', 'defect lifecycle management'].includes(alias)),
    })),
  };
  const description = `
#### Key Responsibilities:
• Maintain test plans for web portals. • Investigate user access problems.
#### Required qualifications & experience:
• At least senior-level commercial experience (8+ years).
• Manual Quality Assurance experience for browser-based applications.
• Understanding of the defect lifecycle management process.
#### Preferred / Nice-to-Have Qualifications
• Experience testing REST APIs.
**We offer*:**
Remote work.
Flexible shifts.
Education reimbursement.
Career growth.
Company meetups.
Competitive compensation.
Easy Apply
Full name and email.
Privacy Overview
Manage your preferences.
`;
  const result = analyze(description, {profile: existingProfile, title: 'Senior QA Engineer'});

  assert.equal(result.totalRequirementCount, 6);
  assert.equal(result.evaluatedRequirementCount, 5);
  assert.ok(Number.isInteger(result.overallScore));
  assert.equal(result.matches.find(item => item.id === 'seniority')?.label, 'Senioridade (8+ anos)');
  assert.deepEqual(result.scoreBreakdown.map(item => item.section), ['required', 'responsibilities', 'preferred']);
});

test('conta os requisitos da vaga, com bullets quebrados e mínimos distintos de experiência', () => {
  const result = analyze(`
**Note to Applicants:**
- Submit an English CV.
- Record a short introductory video.
- References may be requested later.
- Complete all fields in the application.

About You
You keep the delivery team informed about testing.

Responsibilities
● Validate web pages on both

physical devices and BrowserStack
● Build pipelines and write test plans.

Requirements
● 6+ years in software QA, including 3+ years on Adobe Experience Manager.
● 2+ years leading a QA team.
● Playwright experience.
`);
  assert.equal(result.totalRequirementCount, 7);
  assert.equal(result.evaluatedRequirementCount, 4);
  assert.equal(result.unmappedRequiredCount, 1);
  assert.ok(Number.isInteger(result.overallScore));
  assert.equal(result.matches.find(item => item.id === 'seniority')?.label, 'Senioridade (6+ anos)');
  const skills = [...result.matches, ...result.partials, ...result.gaps];
  assert.equal(skills.find(item => item.id === 'leadership')?.label, 'Liderança de QA (2+ anos)');
  assert.ok(!skills.some(item => item.id === 'english'));
});

test('normaliza variações de escrita e agrupa ferramentas equivalentes por família', () => {
  const result = analyze(`
Qualifications and Job Requirements:
Experiência com bug-tracking e Linear tickets.
Experiência em CI-CD e investigação de flaky tests.
Boa comunicação e problem-solving.
What We Offer:
Autonomia para organizar o horário e benefícios competitivos.
Why You’ll Like Working Here:
Uma cultura com autonomia, colaboração e desenvolvimento.
`);

  assert.equal(result.totalRequirementCount, 3);
  assert.ok(result.matches.some(item => item.id === 'jira'));
  assert.ok(result.matches.some(item => item.id === 'cicd'));
  assert.ok(result.gaps.some(item => item.id === 'strategy'));
  assert.ok(result.matches.some(item => item.id === 'collaboration'));
  assert.equal(result.recognizedCoverage, 100);
  assert.ok(result.scoreBreakdown.some(item => item.section === 'required'));
});

test('usa o título para complementar senioridade quando a descrição não informa anos', () => {
  const result = analyze('Experiência com Selenium.', {title: 'Senior QA Automation Engineer'});

  assert.ok(result.matches.some(item => item.id === 'seniority'));
  assert.equal(result.matches.find(item => item.id === 'seniority').factor, 1);
});

test('itens não mapeados ficam transparentes e não viram lacunas inventadas', () => {
  const result = analyze(`
Requisitos Obrigatórios:
5+ anos de QA Automation.
Experiência com Selenium.
Conhecimento da ferramenta proprietária ZetaQuark.
`);

  assert.equal(result.totalRequirementCount, 3);
  assert.equal(result.evaluatedRequirementCount, 2);
  assert.equal(result.unmappedRequirementCount, 1);
  assert.ok(!result.gaps.some(item => item.label.includes('ZetaQuark')));
});

test('resultado é determinístico e senioridade acima de 15 anos não gera valor inválido', () => {
  const description = `
Requisitos Obrigatórios:
20+ anos de experiência em QA Automation.
Experiência com Selenium.
Experiência com APIs REST.
`;
  const first = analyze(description);
  const second = analyze(description);

  assert.deepEqual(first, second);
  assert.ok(Number.isFinite(first.score));
  assert.ok(first.gaps.some(item => item.id === 'seniority'));
});

test('uma única competência mostra a comparação individual sem nota', () => {
  const result = analyze('Experiência com Selenium.');
  assert.equal(result.recommendation.title, 'Comparação disponível por competência');
  assert.equal(result.overallScore, null);
  assert.equal(result.partialScore, null);
});

test('catálogo público é apenas taxonomia neutra e análise exige perfil de currículo', () => {
  const allowedFields = ['aliases', 'group', 'id', 'label', 'weight'];
  for (const skill of SKILL_CATALOG) {
    assert.deepEqual(Object.keys(skill).sort(), allowedFields);
    assert.ok(Array.isArray(skill.aliases));
    assert.ok(Number.isFinite(skill.weight));
  }
  const result = analyzeJobDescription(`
Requisitos Obrigatórios:
5+ anos em QA Automation.
Experiência com Selenium.
Experiência com Docker.
`);
  assert.equal(result.score, null);
  assert.equal(result.evaluatedRequirementCount, 0);
  assert.equal(result.recommendation.title, 'Nenhum critério comparável');

  const legacyResult = analyzeJobDescription('Experiência com Selenium.', {
    profile: {
      source: 'legacy-curated-profile',
      schemaVersion: 1,
      skillCatalog: [{id: 'selenium', label: 'Selenium', group: 'Automação', weight: 1, aliases: ['selenium'], level: 'expert'}],
    },
  });
  assert.equal(legacyResult.evaluatedRequirementCount, 0);
});

test('requisitos repetidos e cobertura insuficiente não produzem uma nota geral', () => {
  const line = 'Experiência com Selenium.';
  const repeated = analyze([line, line, line].join('\n'));
  assert.equal(repeated.totalRequirementCount, 1);
  assert.equal(repeated.overallScore, null);
  const mapped = [line, 'Experiência com Playwright.', 'Conhecimento de Docker.'];
  const unknown = Array.from({length: 8}, (_, index) => `Ferramenta proprietária ${index}.`);
  const partial = analyze([...mapped, ...unknown].join('\n'));
  assert.equal(partial.overallScore, null);
  assert.equal(partial.evaluatedRequirementCount, 3);
  assert.equal(partial.recommendation.tone, 'neutral');
  assert.equal(partial.recommendation.title, 'Cobertura insuficiente para calcular a aderência');
  assert.equal(partial.partialScore, null);
  assert.equal(partial.score, null);
  assert.deepEqual(partial.unmappedItems, unknown);
  const complete = analyze(mapped.join('\n'));
  assert.equal(complete.overallScore, complete.score);
  assert.equal(complete.partialScore, null);
  assert.ok(complete.overallScore > 0);
});

test('três competências independentes produzem a mesma nota em lista ou em uma frase', () => {
  const prose = analyze('Conhecimentos em Selenium, Playwright e Docker.');
  const list = analyze('Selenium\nPlaywright\nDocker');
  assert.ok(Number.isInteger(prose.overallScore));
  assert.equal(prose.overallScore, list.overallScore);
  assert.equal(analyze('Selenium\nProficiency with Selenium\nSelenium experience', {title: 'Senior'}).overallScore, null);
});

test('seções aninhadas preservam requisitos desconhecidos e excluem conteúdo institucional', () => {
  const body = `## Requirements and skills
### Laboratório
- Playwright
- Selenium
- Ferramenta proprietária de calibração.
## Responsibilities and assignments
- Validar dados com SQL.
## Additional information
### Escritórios
- Docker.
## Nossas unidades
### Primeiro campus
- Kotlin.
- Python.`;
  const result = analyze(body);
  assert.equal(result.totalRequirementCount, 4);
  assert.equal(result.evaluatedRequirementCount, 3);
  assert.deepEqual(result.unmappedItems, ['Ferramenta proprietária de calibração.']);
  assert.equal(result.unmappedRequiredCount, 1);
  assert.equal(result.recognizedCoverage, 75);
});

test('uma vaga sem nenhum título de seção conhecido preserva também os requisitos não mapeados', () => {
  const result = analyze('## No primeiro mês\nJava e Selenium.\n## Na bancada\nSQL.\nCertificado Alfa.', {title: 'Senior Engineer'});
  assert.equal(result.totalRequirementCount, 3);
  assert.equal(result.evaluatedRequirementCount, 2);
  assert.ok(Number.isInteger(result.overallScore));
  assert.deepEqual(result.unmappedItems, ['Certificado Alfa.']);
  const unknown = analyze('Certificado Alfa.\nOperar a prensa.', {title: 'Senior Engineer'});
  assert.equal(unknown.partialScore, null);
  assert.equal(unknown.overallScore, null);
  assert.equal(unknown.scoredSignalCount, 0);
});

test('7 de 21 requisitos deixam a nota indeterminada e o detalhamento soma sete', () => {
  const known = ['Java e Selenium', 'Playwright', 'Docker', 'SQL', 'Git', 'Python', 'TypeScript'];
  const unknown = Array.from({length: 14}, (_, i) => `Ferramenta proprietária ${i}`);
  const description = ['Requisitos:', ...known, ...unknown, 'Conheça nossa sede', 'Conheça nosso escritório.', 'A comunicação ao longo do processo seletivo acontece por e-mail ou WhatsApp.'].join('\n');
  const result = analyze(description, {title: 'Senior QA Engineer'});
  assert.equal(result.totalRequirementCount, 21);
  assert.equal(result.recognizedCoverage, 33);
  assert.equal(result.evaluatedRequirementCount, 7);
  assert.equal(result.scoreBreakdown.reduce((sum, section) => sum + section.criterionCount, 0), 7);
  assert.deepEqual(result.unmappedItems, unknown);
  assert.equal(result.overallScore, null);
  assert.equal(result.score, null);
  assert.equal(result.partialScore, null);
});
