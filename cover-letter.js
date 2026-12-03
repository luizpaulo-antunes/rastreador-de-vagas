export const COVER_LETTER_LANGUAGES = [
  {code: 'pt-BR', label: 'Português (Brasil)'},
  {code: 'en', label: 'English'},
];

const GENERIC_SKILLS = new Set(['english', 'education', 'collaboration', 'agile', 'ownership']);

const LETTER_LABELS = {
  en: {
    qa: 'quality engineering and test automation',
    manual: 'manual, functional, and exploratory testing',
    strategy: 'test strategy, smoke, regression, and release readiness',
    leadership: 'QA leadership',
    playwright: 'Playwright',
    typescript: 'TypeScript',
    node: 'Node.js and npm',
    selenium: 'Selenium WebDriver',
    cucumber: 'Cucumber, Gherkin, and BDD',
    appium: 'Appium and mobile testing',
    testcomplete: 'TestComplete',
    robot: 'Robot Framework',
    maestro: 'Maestro',
    detox: 'Detox',
    java: 'Java',
    javascript: 'JavaScript',
    python: 'Python',
    api: 'REST APIs and integrations',
    openapi: 'OpenAPI and Swagger',
    jsonschema: 'JSON Schema and contract validation',
    soapui: 'SoapUI and SOAP services',
    postman: 'Postman and API testing',
    restassured: 'REST Assured',
    graphql: 'GraphQL',
    cicd: 'CI/CD and quality gates',
    gitlab: 'GitLab CI',
    github: 'GitHub Actions',
    git: 'Git and code review workflows',
    allure: 'Allure and JUnit reporting',
    shell: 'shell scripting',
    jenkins: 'Jenkins',
    docker: 'Docker',
    kubernetes: 'Kubernetes',
    aws: 'AWS',
    performance: 'performance testing',
    observability: 'logs, monitoring, and root-cause analysis',
    jira: 'Jira and defect traceability',
    testrail: 'TestRail',
    sql: 'SQL and data validation',
    nosql: 'NoSQL databases',
    auth: 'authentication and authorization testing',
    security: 'security testing',
    accessibility: 'accessibility testing',
    ai: 'AI-agent and LLM quality',
    aicoding: 'AI-assisted development workflows',
    deepeval: 'LLM evaluation pipelines',
    healthcare: 'healthcare systems',
  },
  'pt-BR': {
    qa: 'engenharia de qualidade e automação de testes',
    manual: 'testes manuais, funcionais e exploratórios',
    strategy: 'estratégia de testes, smoke, regressão e readiness de releases',
    leadership: 'liderança técnica de QA',
    playwright: 'Playwright',
    typescript: 'TypeScript',
    node: 'Node.js e npm',
    selenium: 'Selenium WebDriver',
    cucumber: 'Cucumber, Gherkin e BDD',
    appium: 'Appium e testes mobile',
    testcomplete: 'TestComplete',
    robot: 'Robot Framework',
    maestro: 'Maestro',
    detox: 'Detox',
    java: 'Java',
    javascript: 'JavaScript',
    python: 'Python',
    api: 'APIs REST e integrações',
    openapi: 'OpenAPI e Swagger',
    jsonschema: 'JSON Schema e validação de contratos',
    soapui: 'SoapUI e serviços SOAP',
    postman: 'Postman e testes de API',
    restassured: 'REST Assured',
    graphql: 'GraphQL',
    cicd: 'CI/CD e gates de qualidade',
    gitlab: 'GitLab CI',
    github: 'GitHub Actions',
    git: 'Git e workflows de revisão de código',
    allure: 'relatórios Allure e JUnit',
    shell: 'scripts de shell',
    jenkins: 'Jenkins',
    docker: 'Docker',
    kubernetes: 'Kubernetes',
    aws: 'AWS',
    performance: 'testes de performance',
    observability: 'logs, monitoramento e análise de causa raiz',
    jira: 'Jira e rastreabilidade de defeitos',
    testrail: 'TestRail',
    sql: 'SQL e validação de dados',
    nosql: 'bancos NoSQL',
    auth: 'testes de autenticação e autorização',
    security: 'testes de segurança',
    accessibility: 'testes de acessibilidade',
    ai: 'qualidade de agentes de IA e LLMs',
    aicoding: 'fluxos de desenvolvimento assistido por IA',
    deepeval: 'pipelines de avaliação de LLMs',
    healthcare: 'sistemas de saúde',
  },
};

function normalizedLanguage(value) {
  return value === 'en' ? 'en' : 'pt-BR';
}

function cleanText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function normalize(value) {
  return cleanText(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function shortEvidence(value) {
  const text = cleanText(value).replace(/^[-•▪◦]+\s*/, '');
  if (text.length <= 220) return text;
  return `${text.slice(0, 217).trimEnd()}…`;
}

function naturalList(items, language) {
  const values = items.filter(Boolean);
  if (!values.length) return '';
  if (values.length === 1) return values[0];
  const conjunction = language === 'en' ? 'and' : 'e';
  if (values.length === 2) return `${values[0]} ${conjunction} ${values[1]}`;
  return `${values.slice(0, -1).join(', ')} ${conjunction} ${values.at(-1)}`;
}

function labelFor(item, language) {
  return LETTER_LABELS[language]?.[item.id] || cleanText(item.label);
}

function relevanceScore(item, description) {
  const id = String(item.id || '');
  const genericPenalty = GENERIC_SKILLS.has(id) ? -20 : 0;
  const coreBonus = ['qa', 'playwright', 'typescript', 'api', 'cicd', 'gitlab', 'ai', 'manual', 'strategy'].includes(id) ? 8 : 0;
  const normalizedDescription = normalize(description);
  const aliasBonus = Array.isArray(item.aliases) && item.aliases.some(alias => {
    const normalizedAlias = normalize(alias);
    return normalizedAlias.length > 2 && normalizedDescription.includes(normalizedAlias);
  }) ? 4 : 0;
  return (Number(item.weight) || 1) * 10 + genericPenalty + coreBonus + aliasBonus;
}

function relevantHighlights(analysis, description, language) {
  const seen = new Set();
  return (Array.isArray(analysis?.matches) ? analysis.matches : [])
    .filter(item => item?.id && item.id !== 'seniority' && item.label && item.factor >= 0.75)
    .sort((left, right) => relevanceScore(right, description) - relevanceScore(left, description))
    .filter(item => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    })
    .slice(0, 5)
    .map(item => ({
      id: item.id,
      label: labelFor(item, language),
      evidence: shortEvidence(item.evidence),
      factor: item.factor,
    }));
}

function profileFallbackSkills(profile, language) {
  return (Array.isArray(profile?.skillCatalog) ? profile.skillCatalog : [])
    .filter(item => item?.level && item.level !== 'gap' && item.level !== 'exposure' && item.label && !GENERIC_SKILLS.has(item.id))
    .sort((left, right) => (Number(right.weight) || 1) - (Number(left.weight) || 1))
    .slice(0, 5)
    .map(item => ({
      id: item.id,
      label: labelFor(item, language),
      evidence: shortEvidence(item.evidence),
      factor: 1,
    }));
}

function profileEvidence(profile, id) {
  const skill = (Array.isArray(profile?.skillCatalog) ? profile.skillCatalog : []).find(item => item.id === id);
  if (!skill || skill.level === 'gap' || skill.level === 'exposure') return '';
  const evidence = cleanText(skill.evidence);
  return evidence && !/^Competência não identificada/i.test(evidence) ? evidence : '';
}

function hasSkill(highlights, profile, ids) {
  return ids.some(id => highlights.some(item => item.id === id))
    && ids.some(id => profileEvidence(profile, id));
}

function metricSentence(profile, language) {
  const evidence = (Array.isArray(profile?.skillCatalog) ? profile.skillCatalog : [])
    .map(item => cleanText(item.evidence))
    .filter(Boolean)
    .join(' | ');
  const facts = [
    {
      test: /248\s+(?:spec files|specs)\b/i,
      en: 'In recent work, I maintained 248 Playwright spec files and more than 1,300 test declarations covering over 100 traceable product requirements.',
      pt: 'Em um projeto recente, mantive 248 specs Playwright e mais de 1.300 declarações de testes cobrindo mais de 100 requisitos rastreáveis de produto.',
    },
    {
      test: /(?:nine-person|9-person|equipe de nove)/i,
      en: 'Earlier in my career, I trained a nine-person QA team and managed functional, regression, performance, vendor, audit, and compliance testing.',
      pt: 'Em uma experiência anterior, capacitei uma equipe de nove profissionais de QA e gerenciei testes funcionais, regressivos, de performance, fornecedores, auditorias e conformidade.',
    },
    {
      test: /90\+\s+(?:junit tests|testes junit)/i,
      en: 'I also built GitHub Actions quality gates that run more than 90 JUnit tests on every main-branch change.',
      pt: 'Também criei quality gates no GitHub Actions que executam mais de 90 testes JUnit a cada alteração na branch principal.',
    },
  ];
  const fact = facts.find(item => item.test.test(evidence));
  return fact ? (language === 'en' ? fact.en : fact.pt) : '';
}

function vacancyFocus(description, highlights, language) {
  const text = normalize(description);
  const themes = [];
  if (/(?:crypto|stablecoin|blockchain|payment|fintech|pagamento|cripto|criptomoeda)/.test(text)) {
    themes.push(language === 'en' ? 'reliable, client-facing payment flows' : 'fluxos de pagamento confiáveis voltados ao cliente');
  }
  if (/(?:agentic|ai agent|llm|rag|mcp|guardrail|artificial intelligence|inteligencia artificial)/.test(text)) {
    themes.push(language === 'en' ? 'AI-agent and LLM quality' : 'qualidade de agentes de IA e LLMs');
  }
  if (/(?:exploratory|acceptance testing|manual testing|testes exploratorios|testes de aceitacao)/.test(text)) {
    themes.push(language === 'en' ? 'risk-based exploratory and acceptance testing' : 'testes exploratórios e de aceitação orientados a risco');
  }
  if (/(?:api|microservice|backend|rest\b|integra)/.test(text)) {
    themes.push(language === 'en' ? 'API and integration quality' : 'qualidade de APIs e integrações');
  }
  if (/(?:lead|mentor|strategy|test strategy|lider|mentoria|estrategia)/.test(text)) {
    themes.push(language === 'en' ? 'quality strategy and technical ownership' : 'estratégia de qualidade e liderança técnica');
  }
  if (themes.length) return naturalList(themes.slice(0, 2), language);
  return naturalList(highlights.slice(0, 3).map(item => item.label), language) || (language === 'en' ? 'quality engineering' : 'engenharia de qualidade');
}

function experiencePhrase(profile, language) {
  const seniority = profile?.seniority || {};
  const years = Number(seniority.years);
  if (seniority.basis === 'explicit-duration' && Number.isFinite(years) && years > 0) {
    return language === 'en' ? `${years}+ years of experience` : `${years}+ anos de experiência`;
  }
  return language === 'en' ? 'a background in quality engineering and test automation' : 'uma trajetória em engenharia de qualidade e automação de testes';
}

function evidenceClaims({profile, highlights, language}) {
  const position = new Map(highlights.map((item, index) => [item.id, index]));
  const claims = [
    {
      ids: ['playwright', 'typescript'],
      english: 'I build and maintain Playwright and TypeScript automation with reusable framework components.',
      portuguese: 'Construo e mantenho automação com Playwright e TypeScript, usando componentes reutilizáveis de framework.',
    },
    {
      ids: ['api', 'openapi', 'jsonschema', 'postman'],
      english: 'I design REST API and contract checks covering payloads, authorization, error behavior, and service integrations.',
      portuguese: 'Desenvolvo testes de APIs REST e contratos cobrindo payloads, autorização, comportamento de erros e integrações entre serviços.',
    },
    {
      ids: ['cicd', 'gitlab', 'github'],
      english: 'I integrate automation into CI/CD through smoke, regression, scheduled, and parameterized workflows.',
      portuguese: 'Integro a automação ao CI/CD por meio de workflows smoke, regressão, agendados e parametrizados.',
    },
    {
      ids: ['ai', 'aicoding', 'deepeval'],
      english: 'I validate AI-agent behavior across RAG, MCP, tool selection, factual preservation, guardrails, and safe-failure scenarios.',
      portuguese: 'Valido o comportamento de agentes de IA em cenários de RAG, MCP, seleção de ferramentas, fidelidade factual, guardrails e falhas seguras.',
    },
    {
      ids: ['manual', 'strategy'],
      english: 'I combine automation with exploratory, acceptance, regression, and release-readiness testing.',
      portuguese: 'Combino automação com testes exploratórios, de aceitação, regressão e readiness de releases.',
    },
    {
      ids: ['observability', 'jira'],
      english: 'I investigate defects through logs and monitoring, document evidence, and support root-cause analysis.',
      portuguese: 'Investigo defeitos por meio de logs e monitoramento, documento evidências e apoio a análise de causa raiz.',
    },
  ].filter(item => hasSkill(highlights, profile, item.ids))
    .sort((left, right) => Math.min(...left.ids.map(id => position.get(id) ?? 99)) - Math.min(...right.ids.map(id => position.get(id) ?? 99)));
  return claims.map(item => language === 'en' ? item.english : item.portuguese);
}

function domainSentence(description, language) {
  const text = normalize(description);
  if (/(?:crypto|stablecoin|blockchain|payment|fintech|pagamento|cripto|criptomoeda)/.test(text)) {
    return language === 'en'
      ? 'I am especially interested in applying this approach to payment flows, where data integrity and release confidence directly affect customer trust.'
      : 'Tenho especial interesse em aplicar essa abordagem a fluxos de pagamento, nos quais a integridade dos dados e a confiança nos releases afetam diretamente a confiança do cliente.';
  }
  if (/(?:agentic|ai agent|llm|rag|mcp|guardrail|artificial intelligence|inteligencia artificial)/.test(text)) {
    return language === 'en'
      ? 'The opportunity to improve quality for AI-powered workflows is particularly aligned with my recent experience.'
      : 'A oportunidade de melhorar a qualidade de fluxos baseados em IA está especialmente alinhada à minha experiência recente.';
  }
  if (/(?:healthcare|health tech|medical|saude|saúde)/.test(text)) {
    return language === 'en'
      ? 'I value the care required in systems where reliability, traceability, and data integrity are essential.'
      : 'Valorizo o cuidado necessário em sistemas nos quais confiabilidade, rastreabilidade e integridade dos dados são essenciais.';
  }
  return '';
}

function buildPortuguese({role, company, candidateName, profile, highlights, description}) {
  const greeting = company ? `Olá, equipe de recrutamento da ${company},` : 'Olá, equipe de recrutamento,';
  const focus = vacancyFocus(description, highlights, 'pt-BR');
  const skills = highlights.slice(0, 3).map(item => item.label).join(', ');
  const claims = evidenceClaims({profile, highlights, language: 'pt-BR'});
  const metric = metricSentence(profile, 'pt-BR');
  const domain = domainSentence(description, 'pt-BR');
  const target = role || 'esta posição';
  const paragraphs = [
    greeting,
    `Tenho interesse na posição de ${target}. O foco da vaga em ${focus} se conecta diretamente à minha experiência${skills ? ` em ${skills}` : ' em engenharia de qualidade e automação de testes'}.`,
  ];
  if (domain) paragraphs.push(domain);
  const proof = [metric, ...claims].filter(Boolean).slice(0, metric ? 4 : 3);
  if (proof.length) paragraphs.push(proof.join(' '));
  paragraphs.push('Posso contribuir com automação prática, testes orientados a risco e comunicação clara de problemas, trabalhando em parceria com produto e engenharia para tornar os riscos visíveis antes do release.');
  paragraphs.push('Obrigado pela consideração.', `Atenciosamente,\n${candidateName || '[Seu nome]'}`);
  return paragraphs.join('\n\n');
}

function buildEnglish({role, company, candidateName, profile, highlights, description}) {
  const greeting = company ? `Hello ${company} recruiting team,` : 'Hello recruiting team,';
  const focus = vacancyFocus(description, highlights, 'en');
  const skills = highlights.slice(0, 3).map(item => item.label).join(', ');
  const claims = evidenceClaims({profile, highlights, language: 'en'});
  const metric = metricSentence(profile, 'en');
  const domain = domainSentence(description, 'en');
  const target = role || 'this position';
  const paragraphs = [
    greeting,
    `I am applying for the ${target} position. The role's focus on ${focus} aligns directly with my experience${skills ? ` in ${skills}` : ' in quality engineering and test automation'}.`,
  ];
  if (domain) paragraphs.push(domain);
  const proof = [metric, ...claims].filter(Boolean).slice(0, metric ? 4 : 3);
  if (proof.length) paragraphs.push(proof.join(' '));
  paragraphs.push('I would bring hands-on automation, risk-based testing, and clear release communication, partnering closely with product and engineering to make quality risks visible early.');
  paragraphs.push('Thank you for your consideration.', `Best regards,\n${candidateName || '[Your name]'}`);
  return paragraphs.join('\n\n');
}

export function buildCoverLetter({
  profile,
  analysis,
  jobTitle = '',
  jobDescription = '',
  company = '',
  candidateName = '',
  language = 'pt-BR',
} = {}) {
  const normalized = normalizedLanguage(language);
  const role = cleanText(jobTitle);
  const description = cleanText(jobDescription || analysis?.description);
  const organization = cleanText(company);
  const name = cleanText(candidateName);
  const highlights = relevantHighlights(analysis, description, normalized);
  const fallback = highlights.length ? highlights : profileFallbackSkills(profile, normalized);
  const body = normalized === 'en'
    ? buildEnglish({role, company: organization, candidateName: name, profile, highlights: fallback, description})
    : buildPortuguese({role, company: organization, candidateName: name, profile, highlights: fallback, description});
  const subject = normalized === 'en'
    ? `Application for ${role || 'the position'}`
    : `Candidatura — ${role || 'a posição'}`;

  return {
    language: normalized,
    subject,
    body,
    highlights: fallback,
    generatedFrom: 'profile-evidence-and-job-context',
  };
}
