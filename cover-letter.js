export const COVER_LETTER_LANGUAGES = [
  {code: 'pt-BR', label: 'Português (Brasil)'},
  {code: 'en', label: 'English'},
];

function normalizedLanguage(value) {
  return value === 'en' ? 'en' : 'pt-BR';
}

function cleanText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function shortEvidence(value) {
  const text = cleanText(value).replace(/^[-•▪◦]+\s*/, '');
  if (text.length <= 180) return text;
  return `${text.slice(0, 177).trimEnd()}…`;
}

function naturalList(items, language) {
  const values = items.filter(Boolean);
  if (!values.length) return '';
  if (values.length === 1) return values[0];
  const conjunction = language === 'en' ? 'and' : 'e';
  if (values.length === 2) return `${values[0]} ${conjunction} ${values[1]}`;
  return `${values.slice(0, -1).join(', ')} ${conjunction} ${values.at(-1)}`;
}

function relevantHighlights(analysis) {
  const seen = new Set();
  return (Array.isArray(analysis?.matches) ? analysis.matches : [])
    .filter(item => item?.id && item.id !== 'seniority' && item.label && item.factor >= 0.75)
    .sort((left, right) => (Number(right.weight) || 0) - (Number(left.weight) || 0))
    .filter(item => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    })
    .slice(0, 6)
    .map(item => ({
      id: item.id,
      label: cleanText(item.label),
      evidence: shortEvidence(item.evidence),
    }));
}

function profileFallbackSkills(profile) {
  return (Array.isArray(profile?.skillCatalog) ? profile.skillCatalog : [])
    .filter(item => item?.level && item.level !== 'gap' && item.level !== 'exposure' && item.label)
    .slice(0, 4)
    .map(item => ({id: item.id, label: cleanText(item.label), evidence: shortEvidence(item.evidence)}));
}

function experiencePhrase(profile, language) {
  const seniority = profile?.seniority || {};
  const years = Number(seniority.years);
  if (seniority.basis === 'explicit-duration' && Number.isFinite(years) && years > 0) {
    return language === 'en' ? `${years}+ years of experience` : `${years}+ anos de experiência`;
  }
  return language === 'en' ? 'a background in quality engineering and test automation' : 'uma trajetória em engenharia de qualidade e automação de testes';
}

function buildPortuguese({role, company, candidateName, profile, highlights}) {
  const greeting = company ? `Olá, equipe de recrutamento da ${company},` : 'Olá, equipe de recrutamento,';
  const skills = naturalList(highlights.map(item => item.label), 'pt-BR') || 'engenharia de qualidade e automação de testes';
  const evidenceParagraph = highlights.length
    ? `Meu currículo registra experiência prática com ${skills}.`
    : 'Tenho facilidade para transformar requisitos em cenários de teste, investigar problemas e colaborar com times de produto e engenharia.';
  const target = role || 'esta posição';
  return [
    greeting,
    '',
    `Tenho interesse na posição de ${target}. Tenho ${experiencePhrase(profile, 'pt-BR')} e foco em ${skills}.`,
    '',
    evidenceParagraph,
    'Acredito que posso contribuir com uma abordagem prática, orientada à qualidade e conectada aos objetivos do produto. Ficarei feliz em conversar sobre como meu perfil pode apoiar os desafios dessa posição.',
    '',
    'Obrigado pela consideração.',
    '',
    'Atenciosamente,',
    candidateName || '[Seu nome]',
  ].join('\n');
}

function buildEnglish({role, company, candidateName, profile, highlights}) {
  const greeting = company ? `Hello ${company} recruiting team,` : 'Hello recruiting team,';
  const skills = naturalList(highlights.map(item => item.label), 'en') || 'quality engineering and test automation';
  const evidenceParagraph = highlights.length
    ? `My resume reflects hands-on experience with ${skills}.`
    : 'I am comfortable translating requirements into test scenarios, investigating defects, and collaborating with product and engineering teams.';
  const target = role || 'this position';
  return [
    greeting,
    '',
    `I am interested in the ${target} position. I bring ${experiencePhrase(profile, 'en')}, with a focus on ${skills}.`,
    '',
    evidenceParagraph,
    'I would bring a practical, quality-minded approach connected to product outcomes, and I would welcome the opportunity to discuss how my experience can support the challenges of this role.',
    '',
    'Thank you for your consideration.',
    '',
    'Best regards,',
    candidateName || '[Your name]',
  ].join('\n');
}

export function buildCoverLetter({
  profile,
  analysis,
  jobTitle = '',
  company = '',
  candidateName = '',
  language = 'pt-BR',
} = {}) {
  const normalized = normalizedLanguage(language);
  const role = cleanText(jobTitle);
  const organization = cleanText(company);
  const name = cleanText(candidateName);
  const highlights = relevantHighlights(analysis);
  const fallback = highlights.length ? highlights : profileFallbackSkills(profile);
  const body = normalized === 'en'
    ? buildEnglish({role, company: organization, candidateName: name, profile, highlights: fallback})
    : buildPortuguese({role, company: organization, candidateName: name, profile, highlights: fallback});
  const subject = normalized === 'en'
    ? `Application for ${role || 'the position'}`
    : `Candidatura — ${role || 'a posição'}`;

  return {
    language: normalized,
    subject,
    body,
    highlights: fallback,
    generatedFrom: 'profile-evidence',
  };
}
