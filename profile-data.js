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
  {id: 'qa', label: 'QA / Test Automation', group: 'Qualidade', weight: 2, aliases: ['qa automation', 'quality assurance', 'test automation', 'automation engineer', 'qa engineer', 'sdet', 'software testing', 'engenheiro de qualidade', 'analista de qualidade', 'analista de testes', 'testes de software', 'automação de testes']},
  {id: 'manual', label: 'Testes manuais, funcionais e exploratórios', group: 'Qualidade', weight: 1, aliases: ['manual testing', 'manual qa', 'exploratory testing', 'functional testing', 'usability testing', 'testes manuais', 'testes exploratórios', 'testes funcionais', 'testes de usabilidade', 'usabilidade']},
  {id: 'strategy', label: 'Estratégia, smoke, regressão e release', group: 'Qualidade', weight: 1, aliases: ['test strategy', 'test planning', 'regression strategy', 'regression testing', 'unit testing', 'smoke testing', 'release readiness', 'go / no-go', 'go/no-go', 'defect management', 'estratégia de testes', 'planejamento de testes', 'cenários de testes', 'ciclos de testes', 'testes unitários', 'testes de regressão', 'elaboração de testes', 'execução de testes', 'prontidão de release']},
  {id: 'leadership', label: 'Liderança de QA', group: 'Qualidade', weight: 1, aliases: ['qa lead', 'test lead', 'qa manager', 'technical leadership', 'lead quality', 'leadership', 'liderança']},
  {id: 'education', label: 'Formação superior em tecnologia', group: 'Formação', weight: 1, aliases: ['ensino superior', 'higher education', 'college degree', 'university degree', 'technology degree', 'ciência da computação', 'ciencia da computacao', 'engenharia de software', 'tecnologia da informação', 'tecnologia da informacao']},
  {id: 'playwright', label: 'Playwright', group: 'Automação', weight: 1.3, aliases: ['playwright']},
  {id: 'typescript', label: 'TypeScript', group: 'Automação', weight: 1, aliases: ['typescript']},
  {id: 'node', label: 'Node.js / npm', group: 'Automação', weight: 1, aliases: ['node.js', 'nodejs', 'node js', 'npm']},
  {id: 'selenium', label: 'Selenium WebDriver', group: 'Automação', weight: 1, aliases: ['selenium', 'webdriver']},
  {id: 'cucumber', label: 'Cucumber / Gherkin / BDD', group: 'Automação', weight: 1, aliases: ['cucumber', 'gherkin', 'bdd', 'behavior driven']},
  {id: 'appium', label: 'Appium / Mobile', group: 'Automação', weight: 1, aliases: ['appium', 'mobile testing', 'mobile automation', 'automação mobile', 'testes mobile', 'aplicações mobile', 'aplicacoes mobile', 'compatibilidade mobile', 'android e ios']},
  {id: 'testcomplete', label: 'TestComplete', group: 'Automação', weight: 1, aliases: ['testcomplete']},
  {id: 'robot', label: 'Robot Framework', group: 'Automação', weight: 1, aliases: ['robot framework']},
  {id: 'maestro', label: 'Maestro', group: 'Automação', weight: 1, aliases: ['maestro']},
  {id: 'arquillian', label: 'Arquillian', group: 'Automação', weight: 1, aliases: ['arquillian']},
  {id: 'espresso', label: 'Espresso (Android)', group: 'Automação', weight: 1, aliases: ['espresso']},
  {id: 'xcuitest', label: 'XCUITest', group: 'Automação', weight: 1, aliases: ['xcuitest', 'xcui test']},
  {id: 'detox', label: 'Detox', group: 'Automação', weight: 1, aliases: ['detox']},
  {id: 'java', label: 'Java', group: 'Linguagens', weight: 1, aliases: ['java']},
  {id: 'javascript', label: 'JavaScript', group: 'Linguagens', weight: 1, aliases: ['javascript', 'java script']},
  {id: 'python', label: 'Python', group: 'Linguagens', weight: 1, aliases: ['python']},
  {id: 'swift', label: 'Swift', group: 'Linguagens', weight: 1, aliases: ['swift']},
  {id: 'cobol', label: 'COBOL', group: 'Linguagens', weight: 1, aliases: ['cobol']},
  {id: 'junit', label: 'JUnit', group: 'Automação', weight: 1, aliases: ['junit']},
  {id: 'testng', label: 'TestNG', group: 'Automação', weight: 1, aliases: ['testng', 'test ng']},
  {id: 'mockito', label: 'Mockito', group: 'Automação', weight: 1, aliases: ['mockito']},
  {id: 'hamcrest', label: 'Hamcrest', group: 'Automação', weight: 1, aliases: ['hamcrest']},
  {id: 'maven', label: 'Maven', group: 'Entrega', weight: 1, aliases: ['maven']},
  {id: 'ruby', label: 'Ruby / HTTParty', group: 'Linguagens', weight: 1, aliases: ['ruby', 'httparty']},
  {id: 'kotlin', label: 'Kotlin / Android', group: 'Linguagens', weight: 1, aliases: ['kotlin', 'jetpack compose', 'android']},
  {id: 'api', label: 'APIs REST e integrações', group: 'API e contratos', weight: 1.5, aliases: ['api testing', 'api automation', 'rest api', 'restful', 'rest APIs', 'backend testing', 'integration testing', 'teste de api', 'testes de api', 'testes de integração', 'validar integrações', 'apis rest', 'integrações', 'sdks de terceiros', 'serviços externos']},
  {id: 'openapi', label: 'OpenAPI / Swagger', group: 'API e contratos', weight: 1, aliases: ['openapi', 'swagger']},
  {id: 'jsonschema', label: 'JSON Schema / Ajv / contratos', group: 'API e contratos', weight: 1, aliases: ['json schema', 'ajv', 'contract testing', 'contract tests', 'schema validation', 'validação de schema']},
  {id: 'jackson', label: 'Jackson', group: 'API e contratos', weight: 1, aliases: ['jackson']},
  {id: 'jsonpath', label: 'JsonPath', group: 'API e contratos', weight: 1, aliases: ['jsonpath', 'json path']},
  {id: 'soapui', label: 'SoapUI / SOAP', group: 'API e contratos', weight: 1, aliases: ['soapui', 'soap api', 'soap services']},
  {id: 'postman', label: 'Postman / Newman', group: 'API e contratos', weight: 1, aliases: ['postman', 'newman']},
  {id: 'restassured', label: 'REST Assured', group: 'API e contratos', weight: 1, aliases: ['rest assured', 'restassured']},
  {id: 'graphql', label: 'GraphQL', group: 'API e contratos', weight: 1, aliases: ['graphql']},
  {id: 'cicd', label: 'CI/CD e quality gates', group: 'Entrega', weight: 1.3, aliases: ['ci/cd', 'cicd', 'continuous integration', 'continuous delivery', 'quality gate', 'pipeline']},
  {id: 'gitlab', label: 'GitLab CI', group: 'Entrega', weight: 1, aliases: ['gitlab ci', 'gitlab pipeline']},
  {id: 'github', label: 'GitHub Actions', group: 'Entrega', weight: 1, aliases: ['github actions']},
  {id: 'git', label: 'Git / GitHub / GitLab', group: 'Entrega', weight: 1, aliases: ['git', 'github', 'gitlab', 'pull request', 'gitflow', 'controle de versionamento', 'estratégias de versionamento', 'processos de revisão']},
  {id: 'allure', label: 'Allure / JUnit XML', group: 'Entrega', weight: 1, aliases: ['allure', 'junit xml']},
  {id: 'extent', label: 'Extent Reports', group: 'Entrega', weight: 1, aliases: ['extent reports', 'extent report']},
  {id: 'shell', label: 'Shell scripting', group: 'Entrega', weight: 1, aliases: ['shell scripting', 'bash script', 'shell script']},
  {id: 'jenkins', label: 'Jenkins', group: 'Entrega', weight: 1, aliases: ['jenkins']},
  {id: 'docker', label: 'Docker', group: 'Infraestrutura', weight: 1, aliases: ['docker', 'containerization']},
  {id: 'kubernetes', label: 'Kubernetes', group: 'Infraestrutura', weight: 1, aliases: ['kubernetes', 'k8s']},
  {id: 'aws', label: 'AWS', group: 'Infraestrutura', weight: 1, aliases: ['aws', 'amazon web services', 'codepipeline']},
  {id: 'openshift', label: 'OpenShift', group: 'Infraestrutura', weight: 1, aliases: ['openshift', 'open shift']},
  {id: 'k6', label: 'K6', group: 'Qualidade', weight: 1, aliases: ['k6']},
  {id: 'performance', label: 'Performance / JMeter', group: 'Qualidade', weight: 1, aliases: ['jmeter', 'performance testing', 'load testing', 'stress testing', 'teste de performance', 'testes de carga']},
  {id: 'observability', label: 'Logs / Datadog / causa-raiz', group: 'Observabilidade', weight: 1, aliases: ['datadog', 'logs', 'monitoring', 'apm', 'root cause analysis', 'observability', 'observabilidade', 'causa raiz', 'debugging', 'análise de logs', 'analise de logs']},
  {id: 'mobileprofiling', label: 'Xcode Instruments / Android Profiler', group: 'Observabilidade', weight: 1, aliases: ['xcode instruments', 'android studio profiler', 'android profiler']},
  {id: 'kibana', label: 'Kibana', group: 'Observabilidade', weight: 1, aliases: ['kibana', 'elastic stack', 'elk']},
  {id: 'jira', label: 'Jira / rastreabilidade', group: 'Gestão', weight: 1, aliases: ['jira', 'traceability', 'test management', 'rastreabilidade']},
  {id: 'testrail', label: 'TestRail', group: 'Gestão', weight: 1, aliases: ['testrail']},
  {id: 'agile', label: 'Agile / Scrum / Kanban', group: 'Gestão', weight: 1, aliases: ['agile', 'scrum', 'kanban', 'metodologias ágeis', 'cerimônias ágeis', 'práticas de desenvolvimento', 'melhoria contínua']},
  {id: 'collaboration', label: 'Comunicação e colaboração', group: 'Gestão', weight: 1, aliases: ['boa comunicação', 'trabalhar em equipe', 'postura colaborativa', 'compartilhar conhecimento', 'communication skills', 'teamwork', 'collaboration']},
  {id: 'ownership', label: 'Autonomia, investigação e gestão de riscos', group: 'Qualidade', weight: 1, aliases: ['perfil analítico', 'perfil investigativo', 'autonomia', 'senso de responsabilidade', 'antecipar problemas', 'atenção aos detalhes', 'proativa', 'proativo', 'identify risks', 'problem solving']},
  {id: 'sql', label: 'SQL e validação de dados', group: 'Dados', weight: 1, aliases: ['sql', 'database testing', 'data validation', 'validação de dados']},
  {id: 'db2', label: 'DB2', group: 'Dados', weight: 1, aliases: ['db2']},
  {id: 'nosql', label: 'NoSQL', group: 'Dados', weight: 1, aliases: ['nosql', 'no sql']},
  {id: 'redis', label: 'Redis', group: 'Dados', weight: 1, aliases: ['redis']},
  {id: 'oracle', label: 'Oracle', group: 'Dados', weight: 1, aliases: ['oracle']},
  {id: 'auth', label: 'Okta / SSO / tokens', group: 'Segurança', weight: 1, aliases: ['okta', 'sso', 'bearer token', 'api key', 'authentication', 'oauth', 'autenticação']},
  {id: 'security', label: 'Segurança e dados sensíveis', group: 'Segurança', weight: 1, aliases: ['security testing', 'cybersecurity', 'pii', 'security validation', 'teste de segurança', 'testes de segurança', 'segurança', 'vulnerabilidades']},
  {id: 'mobilesecurity', label: 'OWASP Mobile / SAST / DAST', group: 'Segurança', weight: 1, aliases: ['owasp mobile', 'mobile top 10', 'sast', 'dast']},
  {id: 'accessibility', label: 'Acessibilidade / WCAG', group: 'Qualidade', weight: 1, aliases: ['accessibility testing', 'acessibilidade', 'wcag']},
  {id: 'ai', label: 'Testes de IA, LLM, RAG e agentes', group: 'IA', weight: 1.2, aliases: ['ai testing', 'llm testing', 'agentic ai', 'ai agent', 'ai agents', 'large language model', 'llm', 'rag', 'mcp', 'inteligência artificial']},
  {id: 'aicoding', label: 'Claude Code / ferramentas de IA', group: 'IA', weight: 1, aliases: ['claude code', 'cursor', 'ai coding tools', 'github copilot']},
  {id: 'deepeval', label: 'DeepEval / RAGAS', group: 'IA', weight: 1, aliases: ['deepeval', 'ragas', 'llm evaluation']},
  {id: 'healthcare', label: 'Healthcare', group: 'Domínio', weight: 1, aliases: ['healthcare', 'health tech', 'medical', 'saúde']},
  {id: 'insurance', label: 'Seguros', group: 'Domínio', weight: 1, aliases: ['insurance', 'claims', 'seguro', 'sinistro']},
  {id: 'english', label: 'Inglês', group: 'Idiomas', weight: 1.3, aliases: ['english', 'inglês']},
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

const SECTION_WEIGHTS = {
  general: 1,
  responsibilities: 0.9,
  required: 1.5,
  preferred: 0.7,
  skills: 0.55,
};

const SECTION_HEADINGS = [
  {section: 'preferred', labels: ['requisitos desejaveis', 'diferenciais', 'qualificacoes desejaveis', 'nice to have', 'preferred qualifications', 'preferred skills']},
  {section: 'required', labels: ['requisitos obrigatorios', 'requisitos', 'qualificacoes obrigatorias', 'must have', 'requirements', 'required qualifications', 'required skills', 'what we are looking for']},
  {section: 'responsibilities', labels: ['responsabilidades', 'principais responsabilidades', 'atividades', 'atribuicoes', 'key responsibilities', 'responsibilities', "what you'll do", 'what you will do']},
  {section: 'skills', labels: ['habilidades', 'competencias', 'perfil comportamental', 'soft skills', 'behavioral skills']},
];

function cleanRequirementLine(value) {
  return String(value || '')
    .trim()
    .replace(/^\s*(?:>+|#{1,6})\s*/, '')
    .replace(/^\s*(?:[-*•▪◦‣✓✔✅☑🔹🔸]+|\d{1,2}[.)])\s*/u, '')
    .replaceAll('**', '')
    .replace(/^\s*[_`]+|[_`]+\s*$/g, '')
    .trim();
}

function sectionHeadingFor(line) {
  const separator = line.search(/[:：]/u);
  const candidate = normalize(separator >= 0 ? line.slice(0, separator) : line).replace(/\s+/g, ' ').trim();
  const heading = SECTION_HEADINGS.find(item => item.labels.includes(candidate));
  if (!heading) return null;
  return {
    section: heading.section,
    remainder: separator >= 0 ? cleanRequirementLine(line.slice(separator + 1)) : '',
  };
}

function splitRequirementSentences(line) {
  return line
    .replace(/([.!?;])\s+/g, '$1\n')
    .split('\n')
    .map(cleanRequirementLine)
    .filter(part => part.length >= 3);
}

function parseRequirementUnits(description) {
  const units = [];
  let section = 'general';
  const lines = String(description || '').replace(/\r\n?/g, '\n').split(/\n+/);

  for (const rawLine of lines) {
    const line = cleanRequirementLine(rawLine);
    if (!line) continue;
    const heading = sectionHeadingFor(line);
    if (heading) {
      section = heading.section;
      if (!heading.remainder) continue;
      for (const text of splitRequirementSentences(heading.remainder)) units.push({text, section});
      continue;
    }
    for (const text of splitRequirementSentences(line)) units.push({text, section});
  }
  return units;
}

function normalizedProfileSeniority(profile) {
  const seniority = profile?.seniority;
  if (!seniority || typeof seniority !== 'object') {
    return {
      years: null,
      level: 'unknown',
      yearsLabel: 'Tempo não comprovado',
      evidence: 'O currículo enviado não informa senioridade.',
    };
  }
  const hasYears = seniority.years !== null && seniority.years !== undefined && seniority.years !== '';
  const years = hasYears ? Number(seniority.years) : NaN;
  return {
    years: Number.isFinite(years) && years >= 0 ? years : null,
    level: String(seniority.level || 'unknown').toLowerCase(),
    yearsLabel: seniority.yearsLabel || (Number.isFinite(years) ? `${years} anos comprovados no currículo` : 'Tempo não comprovado'),
    evidence: seniority.evidence || 'O currículo enviado não informa tempo suficiente para confirmar este requisito.',
  };
}

function seniorityFactor(requiredYears, candidate) {
  if (candidate.years !== null) {
    if (candidate.years >= requiredYears) return 1;
    if (candidate.years >= requiredYears * 0.7) return 0.75;
    return 0;
  }
  if (candidate.level === 'senior' && requiredYears <= 5) return 0.75;
  if (candidate.level === 'mid' && requiredYears <= 3) return 0.75;
  if (candidate.level === 'junior' && requiredYears <= 1) return 0.75;
  return 0;
}

function senioritySignalFor(text, profile) {
  if (!profile) return null;
  const years = [...text.matchAll(/(?:^|[^0-9])(\d{1,2})\s*\+?\s*(?:years?|anos?)/g)]
    .map(match => Number(match[1]))
    .filter(value => Number.isFinite(value) && value > 0 && value <= 40);
  if (!years.length) return null;
  const requiredYears = Math.max(...years);
  const candidate = normalizedProfileSeniority(profile);
  const factor = seniorityFactor(requiredYears, candidate);
  const levelLabel = factor >= 0.75 ? (factor === 1 ? 'Forte' : 'Prática') : 'Lacuna';
  return {
    id: 'seniority',
    label: `Senioridade (${requiredYears}+ anos)`,
    group: 'Experiência',
    level: factor === 1 ? 'expert' : factor > 0 ? 'working' : 'gap',
    factor,
    levelLabel,
    weight: 1.5,
    years: candidate.yearsLabel,
    evidence: candidate.evidence,
  };
}

function displayItemsFrom(signals) {
  return [...new Map(signals.map(item => [item.id, item])).values()];
}

function analysisContextFrom(options) {
  const profile = options?.profile;
  if (['resume-text', 'resume-library'].includes(profile?.source)
    && Number(profile.schemaVersion) >= 1
    && Array.isArray(profile.skillCatalog)) {
    return {skillCatalog: profile.skillCatalog, profile};
  }
  return {skillCatalog: [], profile: null};
}

function evaluatedSkill(skill) {
  const configured = LEVELS[skill.level];
  const factor = Number.isFinite(skill.factor)
    ? Math.max(0, Math.min(1, skill.factor))
    : configured?.factor ?? 0;
  return {
    ...skill,
    factor,
    levelLabel: skill.levelLabel || configured?.label || (factor > 0 ? 'Prática' : 'Lacuna'),
    weight: skill.weight || 1,
  };
}

export function analyzeJobDescription(description, options = {}) {
  const {skillCatalog, profile} = analysisContextFrom(options);
  const requirementUnits = parseRequirementUnits(description);
  const evaluatedUnits = [];
  const allSignals = [];

  for (const unit of requirementUnits) {
    const normalized = normalize(unit.text);
    const signals = skillCatalog
      .filter(skill => Array.isArray(skill.aliases) && skill.aliases.some(alias => containsAlias(normalized, alias)))
      .map(evaluatedSkill);
    const seniority = senioritySignalFor(normalized, profile);
    if (seniority) signals.unshift(seniority);
    const uniqueSignals = displayItemsFrom(signals);
    if (!uniqueSignals.length) continue;

    const signalWeight = uniqueSignals.reduce((sum, item) => sum + item.weight, 0);
    const earnedSignalWeight = uniqueSignals.reduce((sum, item) => sum + item.weight * item.factor, 0);
    const unitFactor = signalWeight ? earnedSignalWeight / signalWeight : 0;
    const unitWeight = SECTION_WEIGHTS[unit.section] * Math.min(3, Math.max(1, signalWeight));
    evaluatedUnits.push({...unit, factor: unitFactor, weight: unitWeight, signalCount: uniqueSignals.length});
    allSignals.push(...uniqueSignals);
  }

  const totalWeight = evaluatedUnits.reduce((sum, unit) => sum + unit.weight, 0);
  const earnedWeight = evaluatedUnits.reduce((sum, unit) => sum + unit.weight * unit.factor, 0);
  const rawScore = totalWeight ? earnedWeight / totalWeight * 100 : 0;
  const score = Math.max(0, Math.min(100, Math.round(Number.isFinite(rawScore) ? rawScore : 0)));
  const unique = displayItemsFrom(allSignals);
  const evaluatedRequirementCount = evaluatedUnits.length;
  const totalRequirementCount = requirementUnits.length;
  const unmappedRequirementCount = Math.max(0, totalRequirementCount - evaluatedRequirementCount);
  return {
    score,
    detectedCount: evaluatedRequirementCount,
    evaluatedRequirementCount,
    totalRequirementCount,
    unmappedRequirementCount,
    scoredSignalCount: allSignals.length,
    matches: unique.filter(item => item.factor >= 0.75),
    partials: unique.filter(item => item.factor > 0 && item.factor < 0.75),
    gaps: unique.filter(item => item.factor === 0),
    recommendation: recommendationFor(score, evaluatedRequirementCount),
  };
}

export function visibleSkillsByGroup(catalog = []) {
  const skillsToGroup = Array.isArray(catalog) ? catalog : [];
  const groups = new Map();
  for (const skill of skillsToGroup.filter(item => item.level && item.level !== 'gap' && item.level !== 'exposure')) {
    const list = groups.get(skill.group) || [];
    list.push(skill);
    groups.set(skill.group, list);
  }
  return [...groups.entries()].map(([name, skills]) => ({name, skills}));
}
