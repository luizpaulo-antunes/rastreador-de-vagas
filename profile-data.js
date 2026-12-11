import {careerDuration, skillDuration, yearMentions} from './experience-years.js?v=27';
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
  {id: 'qa', label: 'QA / Test Automation', group: 'Qualidade', weight: 2, aliases: ['qa automation', 'quality assurance', 'test automation', 'automation engineer', 'qa engineer', 'sdet', 'software engineer in test', 'software development engineer in test', 'test engineer', 'end to end testing', 'e2e testing', 'e2e automation', 'software testing', 'engenheiro de qualidade', 'analista de qualidade', 'analista de testes', 'testes de software', 'automação de testes']},
  {id: 'manual', label: 'Testes manuais, funcionais e exploratórios', group: 'Qualidade', weight: 1, aliases: ['manual testing', 'manual qa', 'manual quality assurance', 'exploratory testing', 'functional testing', 'usability testing', 'testes manuais', 'testes exploratórios', 'testes funcionais', 'testes de usabilidade', 'usabilidade']},
  {id: 'strategy', label: 'Estratégia, smoke, regressão e release', group: 'Qualidade', weight: 1, aliases: ['test strategy', 'test planning', 'test plans', 'test cases', 'test design techniques', 'stlc', 'regression strategy', 'regression testing', 'unit testing', 'smoke testing', 'release readiness', 'go / no-go', 'go/no-go', 'defect management', 'flaky test', 'flaky tests', 'test reliability', 'self healing automation', 'estratégia de testes', 'planejamento de testes', 'cenários de testes', 'ciclos de testes', 'testes unitários', 'testes de regressão', 'elaboração de testes', 'execução de testes', 'prontidão de release']},
  {id: 'leadership', label: 'Liderança de QA', group: 'Qualidade', weight: 1, aliases: ['qa lead', 'test lead', 'qa manager', 'technical leadership', 'lead quality', 'leadership', 'lead a qa team', 'leading a qa team', 'mentor', 'mentoring', 'mentor teammates', 'liderança', 'mentoria']},
  {id: 'education', label: 'Formação superior em tecnologia', group: 'Formação', weight: 1, aliases: ['ensino superior', 'higher education', 'college degree', 'university degree', 'technology degree', 'ciência da computação', 'ciencia da computacao', 'engenharia de software', 'tecnologia da informação', 'tecnologia da informacao']},
  {id: 'playwright', label: 'Playwright', group: 'Automação', weight: 1.3, aliases: ['playwright']},
  {id: 'typescript', label: 'TypeScript', group: 'Automação', weight: 1, aliases: ['typescript']},
  {id: 'node', label: 'Node.js / npm', group: 'Automação', weight: 1, aliases: ['node.js', 'nodejs', 'node js', 'npm']},
  {id: 'selenium', label: 'Selenium WebDriver', group: 'Automação', weight: 1, aliases: ['selenium', 'webdriver']},
  {id: 'cucumber', label: 'Cucumber / Gherkin / BDD', group: 'Automação', weight: 1, aliases: ['cucumber', 'gherkin', 'bdd', 'behavior driven']},
  {id: 'appium', label: 'Appium / Mobile', group: 'Automação', weight: 1, aliases: ['appium', 'mobile testing', 'mobile automation', 'mobile applications', 'automação mobile', 'testes mobile', 'aplicações mobile', 'aplicacoes mobile', 'compatibilidade mobile', 'android e ios']},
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
  {id: 'api', label: 'APIs REST e integrações', group: 'API e contratos', weight: 1.5, aliases: ['api testing', 'api automation', 'validate api', 'validate apis', 'api requests', 'application programming interface', 'rest api', 'restful', 'rest APIs', 'backend testing', 'integration testing', 'teste de api', 'testes de api', 'testes de integração', 'validar integrações', 'apis rest', 'integrações', 'sdks de terceiros', 'serviços externos']},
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
  {id: 'observability', label: 'Logs / Datadog / causa-raiz', group: 'Observabilidade', weight: 1, aliases: ['datadog', 'logs', 'monitoring', 'apm', 'root cause analysis', 'root causes', 'flaky test investigation', 'environment configuration', 'observability', 'observabilidade', 'causa raiz', 'debugging', 'debug', 'análise de logs', 'analise de logs']},
  {id: 'mobileprofiling', label: 'Xcode Instruments / Android Profiler', group: 'Observabilidade', weight: 1, aliases: ['xcode instruments', 'android studio profiler', 'android profiler']},
  {id: 'kibana', label: 'Kibana', group: 'Observabilidade', weight: 1, aliases: ['kibana', 'elastic stack', 'elk']},
  {id: 'jira', label: 'Jira / bug tracking e rastreabilidade', group: 'Gestão', weight: 1, aliases: ['jira', 'linear', 'youtrack', 'azure devops', 'github issues', 'bugzilla', 'redmine', 'issue tracking', 'issue tracker', 'bug tracking', 'bug tracker', 'bugtracker', 'defect tracking', 'defect management', 'defect lifecycle management', 'track defects', 'bug reports', 'ticket management', 'ticketing system', 'traceability', 'test management', 'rastreabilidade']},
  {id: 'testrail', label: 'TestRail', group: 'Gestão', weight: 1, aliases: ['testrail']},
  {id: 'agile', label: 'Agile / Scrum / Kanban', group: 'Gestão', weight: 1, aliases: ['agile', 'scrum', 'kanban', 'sprint ceremonies', 'metodologias ágeis', 'cerimônias ágeis', 'práticas de desenvolvimento', 'melhoria contínua']},
  {id: 'collaboration', label: 'Comunicação e colaboração', group: 'Gestão', weight: 1, aliases: ['boa comunicação', 'trabalhar em equipe', 'postura colaborativa', 'compartilhar conhecimento', 'communication skills', 'written communication', 'verbal communication', 'written and verbal communication', 'teamwork', 'collaboration', 'collaborate', 'collaborated', 'collaborating']},
  {id: 'ownership', label: 'Autonomia, investigação e gestão de riscos', group: 'Qualidade', weight: 1, aliases: ['perfil analítico', 'perfil investigativo', 'autonomia', 'autonomous', 'autonomously', 'analytical mindset', 'attention to detail', 'independently', 'independent', 'senso de responsabilidade', 'antecipar problemas', 'atenção aos detalhes', 'proativa', 'proativo', 'identify risks', 'problem solving', 'problem solving skills']},
  {id: 'sql', label: 'SQL e validação de dados', group: 'Dados', weight: 1, aliases: ['sql', 'database testing', 'data validation', 'verify data accuracy', 'validação de dados']},
  {id: 'db2', label: 'DB2', group: 'Dados', weight: 1, aliases: ['db2']},
  {id: 'nosql', label: 'NoSQL', group: 'Dados', weight: 1, aliases: ['nosql', 'no sql']},
  {id: 'redis', label: 'Redis', group: 'Dados', weight: 1, aliases: ['redis']},
  {id: 'oracle', label: 'Oracle', group: 'Dados', weight: 1, aliases: ['oracle']},
  {id: 'auth', label: 'Okta / SSO / tokens', group: 'Segurança', weight: 1, aliases: ['okta', 'sso', 'bearer token', 'api key', 'authentication', 'oauth', 'autenticação']},
  {id: 'security', label: 'Segurança e dados sensíveis', group: 'Segurança', weight: 1, aliases: ['security testing', 'security vulnerability', 'security vulnerabilities', 'cybersecurity', 'pii', 'security validation', 'teste de segurança', 'testes de segurança', 'segurança', 'vulnerabilidades']},
  {id: 'mobilesecurity', label: 'OWASP Mobile / SAST / DAST', group: 'Segurança', weight: 1, aliases: ['owasp mobile', 'mobile top 10', 'sast', 'dast']},
  {id: 'accessibility', label: 'Acessibilidade / WCAG', group: 'Qualidade', weight: 1, aliases: ['accessibility testing', 'acessibilidade', 'wcag']},
  {id: 'ai', label: 'Testes de IA, LLM, RAG e agentes', group: 'IA', weight: 1.2, aliases: ['ai testing', 'llm testing', 'agentic ai', 'agentic testing', 'agentic workflow', 'agentic workflows', 'ai agent', 'ai agents', 'autonomous agent', 'autonomous agents', 'qa agent', 'qa agents', 'self healing automation', 'ai first testing', 'ai powered applications', 'llm outputs', 'agent behavior', 'non deterministic workflows', 'large language model', 'llm', 'rag', 'mcp', 'inteligência artificial']},
  {id: 'aicoding', label: 'Claude Code / ferramentas de IA', group: 'IA', weight: 1, aliases: ['claude code', 'cursor', 'cursor agents', 'agentic coding', 'ai coding tools', 'github copilot']},
  {id: 'deepeval', label: 'DeepEval / RAGAS', group: 'IA', weight: 1, aliases: ['deepeval', 'ragas', 'llm evaluation', 'llm evaluation pipeline', 'llm evaluation pipelines', 'evaluation pipeline']},
  {id: 'healthcare', label: 'Healthcare', group: 'Domínio', weight: 1, aliases: ['healthcare', 'health tech', 'medical', 'saúde']},
  {id: 'insurance', label: 'Seguros', group: 'Domínio', weight: 1, aliases: ['insurance', 'claims', 'seguro', 'sinistro']},
  {id: 'english', label: 'Inglês', group: 'Idiomas', weight: 1.3, aliases: ['english', 'inglês']},
];

function normalize(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[‐‑‒–—]/g, '-');
}

function matchText(value) {
  return normalize(value)
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9+#]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function singularToken(value) {
  if (value.length > 4 && value.endsWith('ies')) return `${value.slice(0, -3)}y`;
  if (value.length > 4 && value.endsWith('s') && !value.endsWith('ss')) return value.slice(0, -1);
  return value;
}

function containsAlias(text, alias) {
  const sourceTokens = matchText(text).split(' ').filter(Boolean).map(singularToken);
  const termTokens = matchText(alias).split(' ').filter(Boolean).map(singularToken);
  if (!termTokens.length || termTokens.length > sourceTokens.length) return false;
  return sourceTokens.some((_, index) => termTokens.every((token, offset) => sourceTokens[index + offset] === token));
}

const MIN_DISTINCT_CRITERIA = 3;
const MIN_RECOGNIZED_COVERAGE = 45;

function recommendationFor(score, insufficientCoverage, evaluatedCount, totalCount) {
  if (insufficientCoverage) {
    return {tone: 'neutral', title: 'Cobertura insuficiente para calcular a aderência', text: 'Revise os itens sem comparação automática antes de decidir.'};
  }
  if (score === null && totalCount) return evaluatedCount
    ? {tone: 'neutral', title: 'Comparação disponível por competência', text: 'As evidências aparecem abaixo. Há poucas competências distintas para resumir a vaga em uma nota.'}
    : {tone: 'neutral', title: 'Nenhum critério comparável', text: 'A análise leu a descrição e não reconheceu competências que consiga comparar com o perfil.'};
  if (score === null) return {tone: 'neutral', title: 'Descrição sem critérios', text: 'Inclua as atividades ou os requisitos da vaga para compará-los com o perfil.'};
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
  {section: 'preferred', labels: ['requisitos desejaveis', 'diferenciais', 'qualificacoes desejaveis', 'nice to have', 'nice to have qualifications', 'preferred nice to have qualifications', 'preferred qualifications', 'preferred experience', 'preferred skills']},
  {section: 'required', labels: ['requisitos obrigatorios', 'requisitos', 'qualificacoes obrigatorias', 'qualifications and job requirements', 'qualifications and requirements', 'qualifications and experience', 'job requirements', 'qualifications', 'minimum qualifications', 'must have', 'requirements', 'required qualifications', 'required qualifications and experience', 'required qualifications experience', 'required experience', 'required skills', 'what we are looking for']},
  {section: 'responsibilities', labels: ['responsabilidades', 'principais responsabilidades', 'atividades', 'atribuicoes', 'key responsibilities', 'responsibilities', "what you'll do", 'what you will do']},
  {section: 'skills', labels: ['habilidades', 'competencias', 'perfil comportamental', 'soft skills', 'behavioral skills']},
  {section: 'general', labels: ['about you', 'about the role', 'job description', 'job overview', 'role overview', 'sobre a vaga', 'sobre o cargo', 'descricao da vaga']},
  {section: 'ignore', labels: ['what we offer', 'we offer', 'benefits', 'beneficios', 'o que oferecemos', 'perks', 'why youll like working here', 'why you will like working here', 'why join us', 'our benefits', 'compensation and benefits', 'about the company', 'about us', 'sobre a empresa', 'sobre nos', 'easy apply', 'privacy overview', 'privacy policy', 'note to applicants', 'notes to applicants', 'note for applicants', 'application instructions', 'how to apply', 'instrucoes de candidatura', 'orientacoes para candidatura', 'como se candidatar', 'conheça nossa sede', 'processo seletivo', 'etapas do processo seletivo']},
];

const REQUIRED_CUES = ['required', 'mandatory', 'must have', 'essential', 'obrigatorio', 'obrigatoria', 'necessario', 'necessaria'];
const PREFERRED_CUES = ['preferred', 'nice to have', 'bonus', 'plus', 'desejavel', 'diferencial'];
const HEADING_SECTIONS = new Map(SECTION_HEADINGS.flatMap(({section, labels}) => labels.map(label => [matchText(label), section])));
const APPLICANT_CUE = /\b(?:you (?:will|must|have|bring|are)|you['’]ll|your (?:experience|role)|voc[eê] (?:vai|tem|deve)|candidat[oa]|precisa|dever[aá]|experi[eê]ncia (?:em|com)|experience (?:in|with)|required|must|necess[aá]ri[oa]|obrigat[oó]ri[oa])\b/i;
const DUTY_VERB = /^(?:build|implement|develop|design|create|maintain|validate|lead|deliver|own|support|plan|manage|test|construir|desenvolver|implementar|executar|testar|validar|gerenciar|planejar|liderar)\b/i;

function cleanRequirementLine(value) {
  return String(value || '')
    .trim()
    .replace(/^\s*(?:>+|#{1,6})\s*/, '')
    .replace(/^\s*(?:[-*•●▪◦‣✓✔✅☑🔹🔸]+|\d{1,2}[.)](?!\d))\s*/u, '')
    .replaceAll('**', '')
    .replace(/^\s*[_`]+|[_`]+\s*$/g, '')
    .trim();
}

function sectionHeadingFor(line, marked = false) {
  const separator = line.search(/[:：]/u);
  const candidate = matchText((separator >= 0 ? line.slice(0, separator) : line).replaceAll('&', ' and '));
  let section = HEADING_SECTIONS.get(candidate);
  // Publishers combine labels in either order (e.g. "Skills and requirements").
  // Restrict patterns to short heading phrases so a duty mentioning requirements stays a duty.
  if (!section && candidate.split(' ').length <= 9 && (marked || separator >= 0 || !/[.!?;]$/.test(line))) {
    if (/^(?:(?:requisitos?|qualifica\w*|skills?) )?(?:diferencia\w*|desejav\w*|preferred|optional|good to have|nice to have)\b/.test(candidate)) section = 'preferred';
    else if (/^(?:(?:main|key|core|principais) )?(?:responsibilit\w*|responsabilidade\w*|atribuico\w*|duties|what youll (?:do|be doing))\b/.test(candidate)) section = 'responsibilities';
    else if (/^(?:(?:minimum|basic|essential|technical|core|principais|outros) )?(?:requirements?|qualifications?|requisitos?|qualificacoes|what you(?:ll)? bring|formacao exigida)\b/.test(candidate)
      || /^(?:skills?|experience) (?:and|e) (?:qualifications?|requirements?)\b/.test(candidate)) section = 'required';
    else if (/^(?:beneficios|benefits|perks|additional information|informacoes adicionais|process stages|etapas do processo|application process|privacy|politica de privacidade|quem somos|about (?:our|the) company)\b/.test(candidate)) section = 'ignore';
  }
  if (!section) return null;
  return {
    section,
    remainder: separator >= 0 ? cleanRequirementLine(line.slice(separator + 1)) : '',
  };
}

function inferredSectionFor(line, currentSection) {
  if (currentSection !== 'general') return currentSection;
  const candidate = matchText(line);
  if (REQUIRED_CUES.some(cue => containsAlias(candidate, cue))) return 'required';
  if (PREFERRED_CUES.some(cue => containsAlias(candidate, cue))) return 'preferred';
  return currentSection;
}

function splitRequirementParts(line) {
  return line
    .replace(/([.!?;])\s+/g, '$1\n')
    .replace(/,\s*(?:including|incluindo)\s+(?=\d{1,2}(?:[.,]\d+)?\s*\+?\s*(?:years?|anos?)\b)/gi, '\n')
    .split('\n')
    .map(cleanRequirementLine)
    .filter(part => part.length >= 3);
}

function requirementLines(description) {
  const lines = [];
  const rawLines = String(description || '').replace(/\r\n?|[\u2028\u2029]/g, '\n').split(/\n+|(?=[•●▪◦‣])/u);
  for (const rawLine of rawLines) {
    const line = rawLine.trim();
    if (!line) continue;
    const previous = lines.at(-1);
    if (previous && /^(?:(?:[-*]|\d{1,2}[.)])\s|[•●▪◦‣])/u.test(previous)
      && !/[.!?;:]$/.test(previous) && /^\p{Ll}/u.test(line) && !sectionHeadingFor(line)) {
      lines[lines.length - 1] = `${previous} ${line}`;
    } else {
      lines.push(line);
    }
  }
  return lines;
}

function parseRequirementUnits(description) {
  const blocks = [];
  const parents = [];
  let block = {section: 'general', lines: [], heading: ''};
  blocks.push(block);
  for (const rawLine of requirementLines(description)) {
    const line = cleanRequirementLine(rawLine);
    if (/^(?:a comunicação ao longo do processo seletivo|para não perder nenhuma atualização)\b/iu.test(line)) continue;
    if (!line) continue;
    const depth = rawLine.match(/^\s*(#{1,6})\s+/)?.[1].length;
    const bullet = /^\s*(?:[-*]\s|[•●▪◦‣]|\d+[.)]\s)/u.test(rawLine);
    const heading = !bullet && sectionHeadingFor(line, Boolean(depth));
    if (depth || heading) {
      const level = depth || 6;
      while (parents.length && parents.at(-1).level >= level) parents.pop();
      block = {section: heading?.section || parents.at(-1)?.section || 'general', lines: [], heading: line};
      parents.push({level, section: block.section});
      blocks.push(block);
      if (heading?.remainder) block.lines.push({text: heading.remainder, bullet});
    } else {
      block.lines.push({text: line, bullet});
    }
  }
  const unique = new Map();
  const hasCriteriaSections = blocks.some(({section, lines}) => !['general', 'ignore'].includes(section) && lines.length);
  let afterAdministrativeSection = false;
  for (const {section, lines, heading} of blocks) {
    if (section === 'ignore') {
      afterAdministrativeSection = true;
      continue;
    }
    if (section !== 'general') afterAdministrativeSection = false;
    const criteriaList = !afterAdministrativeSection || lines.some(({text}) => APPLICANT_CUE.test(text) || DUTY_VERB.test(text));
    for (const {text, bullet} of lines) {
      // With explicit criteria, introductory company prose is context. Keep lists and
      // candidate-directed requirements outside those sections, independent of the skill catalog.
      if (hasCriteriaSections && section === 'general' && !(bullet && criteriaList)
        && !APPLICANT_CUE.test(text) && !DUTY_VERB.test(text) && !/^about you$/i.test(heading)) continue;
      const lineSection = inferredSectionFor(text, section);
      for (const part of splitRequirementParts(text)) {
        const key = normalize(part).replace(/[.!?;]+$/, '').trim();
        const prior = unique.get(key);
        if (!prior || SECTION_WEIGHTS[lineSection] > SECTION_WEIGHTS[prior.section]) unique.set(key, {text: part, section: lineSection});
      }
    }
  }
  return [...unique.values()];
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

function senioritySignalFor(mentions, profile) {
  if (!profile) return null;
  const years = mentions.filter(careerDuration).map(item => item.years);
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

function senioritySignalForTitle(title, profile) {
  const normalizedTitle = normalize(title);
  if (!profile || !normalizedTitle) return null;
  const requiredLevel = /\b(?:principal|staff|lead|manager|gerente|lider|senior|sênior|sr)\b/i.test(normalizedTitle)
    ? 'senior'
    : /\b(?:mid|middle|pleno)\b/i.test(normalizedTitle)
      ? 'mid'
      : /\b(?:junior|jr)\b/i.test(normalizedTitle)
        ? 'junior'
        : null;
  if (!requiredLevel) return null;

  const candidate = normalizedProfileSeniority(profile);
  const requiredRank = {junior: 1, mid: 2, senior: 3}[requiredLevel];
  const candidateRank = {unknown: 0, junior: 1, mid: 2, senior: 3}[candidate.level] || 0;
  const factor = candidateRank >= requiredRank
    ? candidate.years === null ? 0.75 : 1
    : candidateRank === requiredRank - 1 ? 0.35 : 0;
  return {
    id: 'seniority',
    label: `Senioridade do cargo (${requiredLevel})`,
    group: 'Experiência',
    level: factor === 1 ? 'expert' : factor > 0 ? 'working' : 'gap',
    factor,
    levelLabel: factor === 1 ? 'Forte' : factor > 0 ? 'Prática' : 'Lacuna',
    weight: 1.5,
    years: candidate.yearsLabel,
    evidence: candidate.evidence,
  };
}

function displayItemsFrom(signals) {
  const items = new Map();
  for (const item of signals) {
    const previous = items.get(item.id);
    if (!previous || item.factor < previous.factor) items.set(item.id, item);
  }
  return [...items.values()];
}

function analysisContextFrom(options) {
  const profile = options?.profile;
  if (['resume-text', 'resume-library'].includes(profile?.source)
    && Number(profile.schemaVersion) >= 1
    && Array.isArray(profile.skillCatalog)) {
    const currentAliases = new Map(SKILL_CATALOG.map(skill => [skill.id, skill.aliases]));
    const skillCatalog = profile.skillCatalog.map(skill => ({
      ...skill,
      aliases: [...new Set([...(Array.isArray(skill.aliases) ? skill.aliases : []), ...(currentAliases.get(skill.id) || [])])],
    }));
    return {skillCatalog, profile};
  }
  return {skillCatalog: [], profile: null};
}

function evaluatedSkill(skill, mentions) {
  const configured = LEVELS[skill.level];
  const factor = Number.isFinite(skill.factor)
    ? Math.max(0, Math.min(1, skill.factor))
    : configured?.factor ?? 0;
  const result = {...skill, factor, levelLabel: skill.levelLabel || configured?.label || (factor > 0 ? 'Prática' : 'Lacuna'), weight: skill.weight || 1};
  const required = skillDuration(mentions, skill.aliases);
  if (required === null || skill.id === 'qa') return result;

  const documented = yearMentions(normalize(skill.years))[0]?.years;
  result.label = `${skill.label} (${required}+ anos)`;
  if (documented === undefined || documented < required) {
    result.factor = Math.min(factor, 0.6, (documented ?? required) / required);
    result.levelLabel = result.factor > 0 ? 'Parcial' : 'Lacuna';
  }
  return result;
}

export function analyzeJobDescription(description, options = {}) {
  const {skillCatalog, profile} = analysisContextFrom(options);
  const requirementUnits = parseRequirementUnits(description);
  let evaluatedRequirementCount = 0;
  let unmappedRequiredCount = 0;
  const unmappedItems = [];
  const allSignals = [];
  const scoringCriteria = [];

  for (const unit of requirementUnits) {
    const normalized = normalize(unit.text);
    const mentions = yearMentions(normalized);
    const signals = skillCatalog
      .filter(skill => Array.isArray(skill.aliases) && skill.aliases.some(alias => containsAlias(normalized, alias)))
      .map(skill => evaluatedSkill(skill, mentions));
    const seniority = senioritySignalFor(mentions, profile);
    if (seniority) signals.unshift(seniority);
    const uniqueSignals = displayItemsFrom(signals);
    if (!uniqueSignals.length) {
      unmappedItems.push(unit.text);
      if (unit.section === 'required') unmappedRequiredCount++;
      continue;
    }

    evaluatedRequirementCount++;
    allSignals.push(...uniqueSignals);
    const skillWeight = uniqueSignals.reduce((sum, item) => sum + item.weight, 0);
    const earned = uniqueSignals.reduce((sum, item) => sum + item.factor * item.weight, 0);
    scoringCriteria.push({
      section: unit.section,
      factor: earned / skillWeight,
      met: uniqueSignals.every(item => item.factor >= 0.75),
      hasGap: uniqueSignals.some(item => item.factor === 0),
      weight: SECTION_WEIGHTS[unit.section] * skillWeight,
    });
  }

  const bodyCriterionCount = new Set(allSignals.map(item => item.id)).size;
  const hasDescriptionSeniority = allSignals.some(item => item.id === 'seniority');
  const titleSeniority = !hasDescriptionSeniority ? senioritySignalForTitle(options.title, profile) : null;
  if (titleSeniority && evaluatedRequirementCount > 0) {
    allSignals.push(titleSeniority);
  }

  const totalWeight = scoringCriteria.reduce((sum, criterion) => sum + criterion.weight, 0);
  const earnedWeight = scoringCriteria.reduce((sum, criterion) => sum + criterion.weight * criterion.factor, 0);
  const rawScore = totalWeight ? earnedWeight / totalWeight * 100 : 0;
  const score = Math.max(0, Math.min(100, Math.round(Number.isFinite(rawScore) ? rawScore : 0)));
  const unique = displayItemsFrom(allSignals);
  const totalRequirementCount = requirementUnits.length;
  const unmappedRequirementCount = Math.max(0, totalRequirementCount - evaluatedRequirementCount);
  const scoreBreakdown = ['required', 'general', 'responsibilities', 'preferred', 'skills']
    .map(section => {
      const criteria = scoringCriteria.filter(item => item.section === section);
      const weight = criteria.reduce((sum, item) => sum + item.weight, 0);
      const earned = criteria.reduce((sum, item) => sum + item.weight * item.factor, 0);
      return {
        section,
        score: weight ? Math.round(earned / weight * 100) : null,
        matchedCount: criteria.filter(item => item.met).length,
        partialCount: criteria.filter(item => item.factor > 0 && !item.met).length,
        gapCount: criteria.filter(item => item.factor === 0).length,
        criterionCount: criteria.length,
      };
    })
    .filter(item => item.criterionCount > 0);
  const coverage = totalRequirementCount ? evaluatedRequirementCount / totalRequirementCount * 100 : 0;
  const recognizedCoverage = Math.floor(coverage);
  const coverageLabel = coverage >= 75 ? 'alta' : coverage >= MIN_RECOGNIZED_COVERAGE ? 'média' : 'baixa';
  const enoughCriteria = bodyCriterionCount >= MIN_DISTINCT_CRITERIA;
  const overallScore = enoughCriteria && coverage >= MIN_RECOGNIZED_COVERAGE ? score : null;
  const insufficientCoverage = evaluatedRequirementCount > 0 && coverage < MIN_RECOGNIZED_COVERAGE;
  return {
    score: overallScore,
    overallScore,
    partialScore: null,
    detectedCount: evaluatedRequirementCount,
    evaluatedRequirementCount,
    totalRequirementCount,
    unmappedRequirementCount,
    unmappedRequiredCount,
    unmappedItems,
    scoredSignalCount: allSignals.length,
    matches: unique.filter(item => item.factor >= 0.75),
    partials: unique.filter(item => item.factor > 0 && item.factor < 0.75),
    gaps: unique.filter(item => item.factor === 0),
    scoreBreakdown,
    recognizedCoverage,
    coverageLabel,
    requiredGapCount: scoringCriteria.filter(item => item.section === 'required' && item.hasGap).length,
    recommendation: recommendationFor(overallScore, insufficientCoverage, evaluatedRequirementCount, totalRequirementCount),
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
