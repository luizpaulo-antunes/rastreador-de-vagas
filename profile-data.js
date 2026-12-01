export const BASE_PROFILE = {
  name: 'Luiz Paulo Antunes',
  headline: 'Senior QA Automation Engineer · Quality Engineering · AI Testing',
  updatedAt: '01/12/2026',
  summary: 'Profissional de Qualidade de Software com mais de 10 anos de experiência em QA, automação, APIs, integrações, estratégia de testes e liderança. Atua em aplicações web, mobile, healthcare e plataformas corporativas de IA, combinando análise de risco, automação sustentável, CI/CD, observabilidade e decisão de prontidão para releases.',
  facts: [
    {label: 'Experiência', value: '10+ anos em QA'},
    {label: 'Inglês', value: 'B2 · profissional'},
    {label: 'Localização', value: 'Brasil · LATAM'},
    {label: 'Modelo', value: 'Remoto'},
  ],
  experience: [
    {company: 'Maitha Tech', role: 'Senior QA Engineer · AI Quality & Test Automation', period: 'mai/2026–atual', summary: 'Playwright/TypeScript, E2E, APIs REST, contratos, OpenAPI, JSON Schema/Ajv, Okta/SSO, GitLab CI, Allure, Jira, agentes de IA, MCP, LLM e RAG.'},
    {company: 'NTT DATA', role: 'Testing Specialist', period: 'out/2024–mar/2026', summary: 'Automação web/API, evidências de qualidade, investigação por logs e Datadog, análise de causa-raiz e colaboração Agile.'},
    {company: 'TOTVS', role: 'Senior QA Engineer', period: 'ago/2023–mai/2024', summary: 'TestComplete, testes web manuais e automatizados, integrações REST com HTTParty, CI/CD e investigação de defeitos.'},
    {company: 'Ília', role: 'Senior QA Engineer', period: 'mai/2022–ago/2023', summary: 'Criação de processos, padrões e práticas de QA para squads ágeis.'},
    {company: 'Hospital Israelita Albert Einstein', role: 'Quality Assurance Test Lead', period: 'mar/2020–abr/2022', summary: 'Liderança de QA e testes de performance em sistemas críticos de saúde, auditorias e indicadores executivos.'},
    {company: 'Vector ITC Group / Triad Systems', role: 'QA Manager / QA Test Manager', period: 'nov/2017–dez/2019', summary: 'Gestão de QA, treinamento de equipe, testes funcionais, regressão, performance, fornecedores, auditoria e compliance.'},
    {company: 'Genesys', role: 'QA Analyst / Support Analyst', period: 'ago/2012–dez/2015', summary: 'Mocks SoapUI, massa de testes, integrações complexas e análise de dados para encontrar problemas sistêmicos.'},
  ],
};

const LEVELS = {
  expert: {factor: 1, label: 'Forte'},
  strong: {factor: 0.9, label: 'Forte'},
  working: {factor: 0.75, label: 'Prática'},
  recent: {factor: 0.6, label: 'Recente'},
  exposure: {factor: 0.35, label: 'Exposição'},
  b2: {factor: 0.6, label: 'B2'},
  gap: {factor: 0, label: 'Lacuna'},
};

export const SKILL_CATALOG = [
  {id: 'qa', label: 'QA / Test Automation', group: 'Qualidade', level: 'expert', years: '10+ anos', weight: 2, aliases: ['qa automation', 'quality assurance', 'test automation', 'automation engineer', 'qa engineer', 'sdet', 'software testing', 'engenheiro de qualidade', 'automação de testes'], evidence: 'Mais de 10 anos em qualidade, automação, estratégia, regressão, risco e releases.'},
  {id: 'manual', label: 'Testes manuais e exploratórios', group: 'Qualidade', level: 'expert', years: '10+ anos', aliases: ['manual testing', 'manual qa', 'exploratory testing', 'testes manuais', 'testes exploratórios'], evidence: 'Experiência contínua em testes funcionais, exploratórios, UAT e investigação de casos-limite.'},
  {id: 'strategy', label: 'Estratégia, smoke, regressão e release', group: 'Qualidade', level: 'expert', years: '10+ anos', aliases: ['test strategy', 'test planning', 'regression strategy', 'smoke testing', 'release readiness', 'go / no-go', 'go/no-go', 'defect management', 'estratégia de testes', 'planejamento de testes', 'prontidão de release'], evidence: 'Planejamento de QA, análise de risco, critérios de qualidade, gates de UAT e decisão de prontidão.'},
  {id: 'leadership', label: 'Liderança de QA', group: 'Qualidade', level: 'strong', years: '5+ anos', aliases: ['qa lead', 'test lead', 'qa manager', 'technical leadership', 'lead quality', 'leadership', 'liderança'], evidence: 'Atuação como Test Lead e QA Manager, incluindo treinamento de equipe de nove pessoas.'},
  {id: 'playwright', label: 'Playwright', group: 'Automação', level: 'recent', years: '<1 ano · uso intensivo', weight: 1.3, aliases: ['playwright'], evidence: 'Manutenção de ecossistema Playwright/TypeScript com 248 specs, 1.300+ testes, Page Objects, APIs e execução cross-browser.'},
  {id: 'typescript', label: 'TypeScript', group: 'Automação', level: 'recent', years: '<1 ano · uso intensivo', aliases: ['typescript'], evidence: 'Uso diário na automação Playwright, fixtures, helpers, clientes REST e contratos.'},
  {id: 'node', label: 'Node.js / npm', group: 'Automação', level: 'recent', years: '<1 ano', aliases: ['node.js', 'nodejs', 'node js', 'npm'], evidence: 'Stack atual de automação Playwright/TypeScript e gerenciamento de dependências npm.'},
  {id: 'selenium', label: 'Selenium WebDriver', group: 'Automação', level: 'working', years: '5+ anos', aliases: ['selenium', 'webdriver'], evidence: 'Experiência anterior em automação de aplicações web e frameworks de testes.'},
  {id: 'cucumber', label: 'Cucumber / Gherkin / BDD', group: 'Automação', level: 'working', years: '5+ anos', aliases: ['cucumber', 'gherkin', 'bdd', 'behavior driven'], evidence: 'Automação e especificação de cenários orientados a comportamento em projetos de QA.'},
  {id: 'appium', label: 'Appium / Mobile', group: 'Automação', level: 'working', years: '2+ anos', aliases: ['appium', 'mobile testing', 'mobile automation', 'automação mobile'], evidence: 'Experiência em qualidade e automação de aplicações mobile.'},
  {id: 'testcomplete', label: 'TestComplete', group: 'Automação', level: 'working', years: '1+ ano', aliases: ['testcomplete'], evidence: 'Automação web com TestComplete 14 na TOTVS.'},
  {id: 'robot', label: 'Robot Framework', group: 'Automação', level: 'exposure', years: 'Experiência anterior', aliases: ['robot framework'], evidence: 'Contato prático em contextos de automação; não é a stack principal atual.'},
  {id: 'java', label: 'Java', group: 'Linguagens', level: 'working', years: 'Experiência prática anterior', aliases: ['java'], evidence: 'Código Java e automação em ambientes Java; consegue ler, manter, depurar e desenvolver testes, mas não é a linguagem principal recente.'},
  {id: 'junit', label: 'JUnit', group: 'Automação', level: 'working', years: 'Uso em testes automatizados', aliases: ['junit'], evidence: 'Testes JUnit no projeto Android Seu React e experiência com suítes automatizadas.'},
  {id: 'testng', label: 'TestNG', group: 'Automação', level: 'gap', aliases: ['testng', 'test ng'], evidence: 'Não consta experiência comprovada com TestNG no perfil-base.'},
  {id: 'mockito', label: 'Mockito', group: 'Automação', level: 'gap', aliases: ['mockito'], evidence: 'Não consta experiência comprovada com Mockito no perfil-base.'},
  {id: 'hamcrest', label: 'Hamcrest', group: 'Automação', level: 'gap', aliases: ['hamcrest'], evidence: 'Não consta experiência comprovada com Hamcrest no perfil-base.'},
  {id: 'maven', label: 'Maven', group: 'Entrega', level: 'gap', aliases: ['maven'], evidence: 'Não consta experiência comprovada com Maven no perfil-base.'},
  {id: 'ruby', label: 'Ruby / HTTParty', group: 'Linguagens', level: 'working', years: '2+ anos', aliases: ['ruby', 'httparty'], evidence: 'Testes de integração REST reutilizáveis com HTTParty e automação Ruby.'},
  {id: 'kotlin', label: 'Kotlin / Android', group: 'Linguagens', level: 'recent', years: 'Projeto próprio', aliases: ['kotlin', 'jetpack compose', 'android'], evidence: 'Desenvolvimento do Seu React com Kotlin, Compose, CameraX, Media3, Room e WorkManager.'},
  {id: 'api', label: 'APIs REST e integrações', group: 'API e contratos', level: 'expert', years: '10+ anos', weight: 1.5, aliases: ['api testing', 'api automation', 'rest api', 'restful', 'rest APIs', 'backend testing', 'integration testing', 'teste de api', 'testes de api', 'integrações'], evidence: 'Validação de APIs e integrações desde Genesys; clientes REST, erros, autorização e fluxos backend no projeto atual.'},
  {id: 'openapi', label: 'OpenAPI / Swagger', group: 'API e contratos', level: 'recent', years: '<1 ano', aliases: ['openapi', 'swagger'], evidence: 'Contratos e documentação de APIs no Agent Hub.'},
  {id: 'jsonschema', label: 'JSON Schema / Ajv / contratos', group: 'API e contratos', level: 'recent', years: '<1 ano', aliases: ['json schema', 'ajv', 'contract testing', 'contract tests', 'schema validation', 'validação de schema'], evidence: 'Checks de contrato com OpenAPI, Ajv e JSON Schema para payloads e integrações.'},
  {id: 'jackson', label: 'Jackson', group: 'API e contratos', level: 'gap', aliases: ['jackson'], evidence: 'Não consta experiência comprovada com Jackson no perfil-base.'},
  {id: 'jsonpath', label: 'JsonPath', group: 'API e contratos', level: 'gap', aliases: ['jsonpath', 'json path'], evidence: 'Há experiência ampla com JSON e contratos, mas JsonPath não está comprovado como biblioteca utilizada.'},
  {id: 'soapui', label: 'SoapUI / SOAP', group: 'API e contratos', level: 'working', years: '2+ anos', aliases: ['soapui', 'soap api', 'soap services'], evidence: 'Mocks, massas e validação de integrações complexas na Genesys.'},
  {id: 'postman', label: 'Postman / Newman', group: 'API e contratos', level: 'exposure', years: 'Não destacado no currículo-base', aliases: ['postman', 'newman'], evidence: 'Conhecimento de testes de API, mas Postman/Newman não está comprovado como ferramenta principal no perfil-base.'},
  {id: 'restassured', label: 'REST Assured', group: 'API e contratos', level: 'gap', aliases: ['rest assured', 'restassured'], evidence: 'Não consta experiência comprovada no perfil-base.'},
  {id: 'cicd', label: 'CI/CD e quality gates', group: 'Entrega', level: 'strong', years: '5+ anos', weight: 1.3, aliases: ['ci/cd', 'cicd', 'continuous integration', 'continuous delivery', 'quality gate', 'pipeline'], evidence: 'Pipelines, smoke/regressão, gates de UAT, evidências e builds automatizados.'},
  {id: 'gitlab', label: 'GitLab CI', group: 'Entrega', level: 'recent', years: '<1 ano · uso atual', aliases: ['gitlab ci', 'gitlab pipeline'], evidence: 'Pipelines atuais com execução paralela, agendada e parametrizada, JUnit e Allure.'},
  {id: 'github', label: 'GitHub Actions', group: 'Entrega', level: 'working', years: 'Projeto próprio', aliases: ['github actions'], evidence: 'Quality gates do Seu React com mais de 90 testes, lint e builds Android.'},
  {id: 'git', label: 'Git / GitHub / GitLab', group: 'Entrega', level: 'strong', years: '5+ anos', aliases: ['git', 'github', 'gitlab'], evidence: 'Fluxos de versionamento, revisão e colaboração em automação e desenvolvimento.'},
  {id: 'allure', label: 'Allure / JUnit XML', group: 'Entrega', level: 'recent', years: '<1 ano · uso atual', aliases: ['allure', 'junit xml'], evidence: 'Relatórios Allure e JUnit em pipelines de automação.'},
  {id: 'extent', label: 'Extent Reports', group: 'Entrega', level: 'gap', aliases: ['extent reports', 'extent report'], evidence: 'Não consta experiência comprovada com Extent Reports no perfil-base.'},
  {id: 'shell', label: 'Shell scripting', group: 'Entrega', level: 'recent', years: 'Uso em automação e CI', aliases: ['shell scripting', 'bash script', 'shell script'], evidence: 'Scripts de apoio a automação, execução e pipelines CI/CD.'},
  {id: 'jenkins', label: 'Jenkins', group: 'Entrega', level: 'exposure', aliases: ['jenkins'], evidence: 'Experiência ampla com CI/CD, mas Jenkins não está comprovado como ferramenta principal no perfil-base.'},
  {id: 'docker', label: 'Docker', group: 'Infraestrutura', level: 'gap', aliases: ['docker', 'containerization'], evidence: 'Não consta experiência comprovada no perfil-base.'},
  {id: 'kubernetes', label: 'Kubernetes', group: 'Infraestrutura', level: 'gap', aliases: ['kubernetes', 'k8s'], evidence: 'Não consta experiência comprovada no perfil-base.'},
  {id: 'aws', label: 'AWS', group: 'Infraestrutura', level: 'gap', aliases: ['aws', 'amazon web services', 'codepipeline'], evidence: 'Não consta experiência comprovada no perfil-base.'},
  {id: 'performance', label: 'Performance / JMeter', group: 'Qualidade', level: 'strong', years: '3+ anos', aliases: ['jmeter', 'performance testing', 'load testing', 'stress testing', 'teste de performance', 'testes de carga'], evidence: 'Liderança de testes de performance em sistemas críticos de saúde e experiência com JMeter.'},
  {id: 'observability', label: 'Logs / Datadog / causa-raiz', group: 'Observabilidade', level: 'working', years: '1+ ano', aliases: ['datadog', 'logs', 'monitoring', 'apm', 'root cause analysis', 'observability', 'observabilidade', 'causa raiz'], evidence: 'Investigação de comportamento, logs e Datadog na NTT DATA, com análise de causa-raiz.'},
  {id: 'kibana', label: 'Kibana', group: 'Observabilidade', level: 'gap', aliases: ['kibana', 'elastic stack', 'elk'], evidence: 'Não consta experiência comprovada no perfil-base.'},
  {id: 'jira', label: 'Jira / rastreabilidade', group: 'Gestão', level: 'strong', years: '5+ anos', aliases: ['jira', 'traceability', 'test management', 'rastreabilidade'], evidence: 'Gestão de defeitos, requisitos e evidências vinculadas ao Jira.'},
  {id: 'testrail', label: 'TestRail', group: 'Gestão', level: 'gap', aliases: ['testrail'], evidence: 'Não consta experiência comprovada no perfil-base; possui experiência com ferramentas comparáveis e rastreabilidade no Jira.'},
  {id: 'agile', label: 'Agile / Scrum / Kanban', group: 'Gestão', level: 'expert', years: '10+ anos', aliases: ['agile', 'scrum', 'kanban', 'metodologias ágeis'], evidence: 'Atuação contínua com squads ágeis, definição de processos e colaboração multidisciplinar.'},
  {id: 'sql', label: 'SQL e validação de dados', group: 'Dados', level: 'working', years: 'Experiência prática', aliases: ['sql', 'database testing', 'data validation', 'validação de dados'], evidence: 'Análise de grandes volumes de dados e validação de integrações e persistência.'},
  {id: 'auth', label: 'Okta / SSO / tokens', group: 'Segurança', level: 'recent', years: '<1 ano · uso atual', aliases: ['okta', 'sso', 'bearer token', 'api key', 'authentication', 'oauth', 'autenticação'], evidence: 'Estados autenticados reutilizáveis, identidades técnicas, tokens e validação de autorização.'},
  {id: 'security', label: 'Segurança e dados sensíveis', group: 'Segurança', level: 'working', aliases: ['security testing', 'cybersecurity', 'pii', 'security validation', 'teste de segurança'], evidence: 'Redação de tokens/PII, safeguards fail-closed e apoio à redução de riscos de cibersegurança.'},
  {id: 'ai', label: 'Testes de IA, LLM, RAG e agentes', group: 'IA', level: 'recent', years: '<1 ano · uso atual', weight: 1.2, aliases: ['ai testing', 'llm testing', 'agentic ai', 'ai agent', 'ai agents', 'large language model', 'llm', 'rag', 'mcp', 'inteligência artificial'], evidence: 'Automação de Agent Hub com agentes, MCP, configuração de LLM, RAG, publicação, contratos e falhas seguras.'},
  {id: 'aicoding', label: 'Claude Code / ferramentas de IA', group: 'IA', level: 'recent', years: 'Uso atual', aliases: ['claude code', 'cursor', 'ai coding tools', 'github copilot'], evidence: 'Uso de ferramentas de IA no desenvolvimento e formação Claude Certified Developer — Foundations.'},
  {id: 'deepeval', label: 'DeepEval / RAGAS', group: 'IA', level: 'gap', aliases: ['deepeval', 'ragas', 'llm evaluation'], evidence: 'Não consta implementação comprovada dessas bibliotecas no perfil-base.'},
  {id: 'healthcare', label: 'Healthcare', group: 'Domínio', level: 'strong', years: '2+ anos', aliases: ['healthcare', 'health tech', 'medical', 'saúde'], evidence: 'Quality Assurance Test Lead no Hospital Israelita Albert Einstein em sistemas críticos.'},
  {id: 'insurance', label: 'Seguros', group: 'Domínio', level: 'gap', aliases: ['insurance', 'claims', 'seguro', 'sinistro'], evidence: 'Não consta experiência direta comprovada no domínio de seguros.'},
  {id: 'english', label: 'Inglês', group: 'Idiomas', level: 'b2', years: 'CEFR B2', weight: 1.3, aliases: ['english', 'inglês'], evidence: 'Inglês B2 (upper-intermediate), com proficiência profissional; não declarado como avançado ou fluente.'},
];

function normalize(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[‐‑‒–—]/g, '-');
}

function containsAlias(text, alias) {
  const term = normalize(alias).trim();
  if (!term) return false;
  if (/^[a-z0-9+#./-]{1,4}$/.test(term)) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`, 'i').test(text);
  }
  return text.includes(term);
}

function recommendationFor(score, count) {
  if (count < 3) return {tone: 'neutral', title: 'Informação insuficiente', text: 'Cole a descrição completa da vaga para uma análise útil.'};
  if (score >= 80) return {tone: 'success', title: 'Alta aderência — vale aplicar', text: 'Seu histórico cobre a maior parte dos requisitos detectados. Personalize o currículo com as evidências listadas.'};
  if (score >= 65) return {tone: 'accent', title: 'Boa aderência — aplique com currículo adaptado', text: 'Você tem uma base competitiva. Trate as lacunas com honestidade e destaque experiências transferíveis.'};
  if (score >= 50) return {tone: 'warning', title: 'Aderência parcial — avalie o contexto', text: 'A candidatura pode valer a pena, mas há lacunas relevantes. Não declare ferramentas sem experiência comprovada.'};
  return {tone: 'danger', title: 'Baixa aderência ao perfil atual', text: 'A vaga exige várias competências não comprovadas. Priorize oportunidades mais próximas ou um plano de capacitação.'};
}

export function analyzeJobDescription(description) {
  const normalized = normalize(description);
  const detected = SKILL_CATALOG.filter(skill => skill.aliases.some(alias => containsAlias(normalized, alias))).map(skill => {
    const level = LEVELS[skill.level];
    return {...skill, factor: level.factor, levelLabel: level.label, weight: skill.weight || 1};
  });

  const years = [...normalized.matchAll(/(?:^|[^0-9])(\d{1,2})\s*\+?\s*(?:years?|anos?)/g)].map(match => Number(match[1]));
  const requiredYears = years.length ? Math.max(...years.filter(value => value <= 15)) : null;
  if (requiredYears) {
    detected.unshift({
      id: 'seniority', label: `Senioridade (${requiredYears}+ anos)`, group: 'Experiência', level: requiredYears <= 10 ? 'expert' : 'working',
      factor: requiredYears <= 10 ? 1 : 0.75, levelLabel: requiredYears <= 10 ? 'Forte' : 'Prática', weight: 1.5,
      years: '10+ anos em QA', evidence: 'Carreira em QA iniciada em 2012, incluindo posições sênior, liderança e gestão.',
    });
  }

  const unique = [...new Map(detected.map(item => [item.id, item])).values()];
  const totalWeight = unique.reduce((sum, item) => sum + item.weight, 0);
  const earnedWeight = unique.reduce((sum, item) => sum + item.weight * item.factor, 0);
  const score = totalWeight ? Math.round(earnedWeight / totalWeight * 100) : 0;
  return {
    score,
    detectedCount: unique.length,
    matches: unique.filter(item => item.factor >= 0.75),
    partials: unique.filter(item => item.factor > 0 && item.factor < 0.75),
    gaps: unique.filter(item => item.factor === 0),
    recommendation: recommendationFor(score, unique.length),
  };
}

export function visibleSkillsByGroup() {
  const groups = new Map();
  for (const skill of SKILL_CATALOG.filter(item => item.level !== 'gap' && item.level !== 'exposure')) {
    const list = groups.get(skill.group) || [];
    list.push(skill);
    groups.set(skill.group, list);
  }
  return [...groups.entries()].map(([name, skills]) => ({name, skills}));
}
