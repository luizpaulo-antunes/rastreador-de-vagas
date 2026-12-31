import {evaluateSeniorQa, usesSeniorQaCriteria} from './eligibility.js?v=1';
import {analyzeJobDescription} from './profile-data.js?v=33';
import {normalizeJobLink} from './job-import.js?v=64';
import {addDays, localToday} from './job-dates.js?v=23';

const DAY = 86_400_000;

export const SEARCH_DEFAULTS = {remoteOnly: true, excludeGupy: true, maxAge: 45, keywords: ''};
export const SYLISION_EXCLUSION = 'Vagas da Sylision estão excluídas.';

const ROLE_GROUPS = [
  {ids: ['qa'], title: /\b(qa|sqa|sdet|tester|quality assurance|quality engineering|quality engineer|quality analyst|qa engineer|software testing|software test engineer|test analyst|test automation engineer|automation tester|test engineer|test automation|automation engineer|engineer in test|engenheir[oa] de (?:testes|qualidade)|analista de (?:homologacao e )?testes|analista de qualidade|automacao de testes)\b/, terms: ['QA', 'SDET', 'Quality Assurance', 'Test Automation', 'Analista de Testes']},
  {ids: ['android', 'kotlin', 'compose'], title: /\b(android|kotlin|mobile)\b/, terms: ['Android', 'Kotlin']},
  {ids: ['rag', 'mcp', 'llm'], title: /\b(ai engineer|ml engineer|llm|engenheir[oa] de ia|machine learning engineer)\b/, terms: ['AI Engineer', 'LLM']},
];

export const normalizeSearchText = value => String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

export function postingPlatform(link) {
  try {
    const host = new URL(link).hostname.replace(/\.$/, '');
    const platforms = {'vagas.jobii.com.br': 'Jobii', 'gupy.io': 'Gupy', 'gupy.com.br': 'Gupy', 'inhire.app': 'InHire', 'quickin.io': 'Quickin', 'recrutei.com.br': 'Recrutei', 'solides.com.br': 'Sólides', 'breezy.hr': 'Breezy', 'greenhouse.io': 'Greenhouse', 'ashbyhq.com': 'Ashby', 'lever.co': 'Lever', 'applytojob.com': 'JazzHR', 'jobicy.com': 'Jobicy', 'linkedin.com': 'LinkedIn', 'indeed.com': 'Indeed', 'smartrecruiters.com': 'SmartRecruiters', 'workable.com': 'Workable', 'sylision.com': 'Sylision'};
    return Object.entries(platforms).find(([domain]) => host === domain || host.endsWith('.' + domain))?.[1] || host.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function postingKey(link) {
  try {
    const url = new URL(normalizeJobLink(link));
    const platform = postingPlatform(url.href);
    const path = url.pathname;
    const parameter = name => url.searchParams.get(name) || '';
    const match = pattern => path.match(pattern)?.[1] || '';
    const id = ({
      'InHire': () => match(/\/vagas\/([\da-f-]{36})(?:\/|$)/i),
      'Greenhouse': () => match(/\/(?:jobs|job)\/(\d+)/) || parameter('gh_jid'),
      'Quickin': () => match(/\/jobs\/([\da-f]{24})(?:\/|$)/i) || parameter('job_id'),
      'LinkedIn': () => match(/\/jobs\/view\/(?:[^/]+-)?(\d+)\/?$/) || parameter('currentJobId'),
      'Indeed': () => parameter('jk') || parameter('vjk'),
      'Recrutei': () => match(/\/\w+\/(\d+)(?:-|\/|$)/) || match(/\/(\d+)(?:-|\/|$)/),
      'Sólides': () => match(/\/vaga\/(\d+)(?:-|\/|$)/),
      'Gupy': () => match(/\/jobs\/(\d+)(?:\/|$)/),
      'Breezy': () => match(/\/p\/([\da-f]+)(?:-|\/|$)/i),
      'Ashby': () => match(/\/([\da-f-]{36})(?:\/|$)/i),
      'Lever': () => match(/\/([\da-f-]{36})(?:\/|$)/i),
      'Workable': () => match(/\/j\/([\da-z]+)(?:\/|$)/i),
      'SmartRecruiters': () => match(/\/(\d{8,})(?:-|\/|$)/)
    })[platform]?.() || (/^\d+$/.test(parameter('gh_jid')) ? parameter('gh_jid') : '');
    if (id) return `${parameter('gh_jid') === id ? 'Greenhouse' : platform}:${id.toLowerCase()}`;
    for (const key of [...url.searchParams.keys()]) {
      if (/^(?:source|src|gh_src|lever-source|jobBoardSource)$/i.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    return url.host.replace(/^www\./, '') + url.pathname.replace(/\/$/, '') + url.search;
  } catch {
    return '';
  }
}

const COMPANY_ALIASES = new Map([
  ['framework', 'framework digital'], ['frameworkdigital', 'framework digital'],
  ['mjv innovation', 'mjv'], ['mjv technology innovation', 'mjv'],
  ['mjv technology and innovation', 'mjv'], ['lighthouse', 'lighthouse it'],
  ['grupo mooven fornax', 'mooven fornax'], ['grupo mooven', 'mooven fornax'],
  ['vigil', 'txp'], ['vigil global', 'txp'], ['sinqia', 'evertec brasil'],
  ['evertec', 'evertec brasil'],
]);

const words = value => normalizeSearchText(value).replace(/[^a-z0-9]+/g, ' ').trim();

function companyKey(company) {
  const name = words(company).replace(/\b(?:ltda|limitada|incorporated|inc|llc|ltd|s a)$/, '').trim();
  return COMPANY_ALIASES.get(name) || name;
}

function roleKey(role) {
  const title = normalizeSearchText(role)
    .replace(/^\s*(?:\[(?:job[\s-]*)?\d+\]|(?:job[\s-]*)?\d+\s*[-–—|])\s*[-–—|]?\s*/i, '')
    .replace(/\b(?:quality assurance|garantia da qualidade|qualidade de software)\b/g, 'qa')
    .replace(/\b(?:analista de (?:homologacao e )?testes|analista (?:de )?qa|analista de qualidade)\b/g, 'qa analyst')
    .replace(/\bengenheir[oa] de automacao de testes\b/g, 'qa automation engineer')
    .replace(/\b(?:engenheir[oa] de testes|engenheir[oa] (?:de )?qa)\b/g, 'qa engineer')
    .replace(/\b(?:automacao de testes|test automation|automacao|automatizador[ae]?|automatizad[oa])\b/g, 'automation')
    .replace(/\b(?:senior|sr)\b/g, 'senior').replace(/\b(?:pleno|plena|pl|mid level)\b/g, 'pleno')
    .replace(/\b(?:junior|jr)\b/g, 'junior')
    .replace(/\b(?:ia|ai)\b/g, 'ai')
    .replace(/\b(?:100\s*%\s*)?(?:fully remote|remote first|home ?office|remot[oa]|remote)\b|\b(?:brazil|brasil|latin america|america latina|latam|pj|clt)\b/g, ' ');
  return [...new Set(words(title).split(' ').filter(word => word && !['pessoa', 'de', 'da', 'em', 'com', 'for', 'in', 'with'].includes(word)))].sort().join(' ');
}

function jobIdentity(job) {
  const company = companyKey(job.company);
  const role = roleKey(job.title || job.role);
  return company && role ? company + ':' + role : '';
}

function postingLinks(job) {
  const aliases = Array.isArray(job.alternateLinks) ? job.alternateLinks : [];
  const sourceLinks = String(job.sourceDetail || '').match(/https?:\/\/[^\s<>"|]+/g) || [];
  return [job.link || job.jobLink, ...aliases, ...sourceLinks].map(value =>
    typeof value === 'string' ? value.trim().replace(/[)\],.;]+$/, '') : value);
}

export function isSylisionPosting(job) {
  return [job.company, job.platform, job.postingPlatform, job.source, job.sourceDetail]
    .some(value => /\bsylision\b/.test(normalizeSearchText(value)))
    || postingLinks(job).some(link => postingPlatform(link) === 'Sylision');
}

function postingKeys(job) {
  return postingLinks(job).map(postingKey).filter(Boolean);
}

function conflicts(first, second) {
  return first.some(a => {
    const platform = a.split(':')[0];
    return a.includes(':') && !a.includes('/') && !['LinkedIn', 'Indeed'].includes(platform)
      && second.some(b => b.startsWith(platform + ':') && b !== a);
  });
}

export function createPostingMatcher(records) {
  const links = new Map();
  const identities = new Map();
  for (const record of records) {
    const keys = postingKeys(record);
    for (const key of keys) if (!links.has(key)) links.set(key, record);
    const identity = jobIdentity(record);
    if (!identity) continue;
    if (!identities.has(identity)) identities.set(identity, []);
    identities.get(identity).push({record, keys});
  }
  return (job, {linkOnly = false} = {}) => {
    const keys = postingKeys(job);
    for (const key of keys) if (links.has(key)) return links.get(key);
    if (linkOnly) return undefined;
    return identities.get(jobIdentity(job))?.find(item => !conflicts(keys, item.keys))?.record;
  };
}

export function existingPosting(job, records, options) {
  return createPostingMatcher(records)(job, options);
}

// The same title can belong to several requisitions. Keep an unverified
// historical match in review until the user can establish a separate opening.
export function discoveryEligibility(job, match) {
  const decision = evaluateSeniorQa(job, workMode(job));
  const historical = match(job);
  if (!historical || decision.state === 'excluded' || match(job, {linkOnly: true})) return decision;
  const evidence = [historical.company, historical.role, historical.status, historical.jobLink]
    .filter(Boolean).join(' · ');
  return {state: 'review', criteria: [...decision.criteria,
    {label: 'Requisição distinta', state: 'review', evidence: 'Mesmo cargo e empresa no histórico. Conferir se é outra vaga: ' + evidence}]};
}

export function parsePostingLinks(input) {
  const lines = input.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const seen = new Set();
  return lines.map(line => {
    const candidate = line.startsWith('[') && postingKey(line) ? line : line.match(/https?:\/\/[^\s<>"|]+/i)?.[0].replace(/[)\],.;]+$/, '') || line;
    const key = postingKey(candidate);
    if (!key) return {title: line.slice(0, 180), error: 'Informe um link público da vaga.'};
    if (seen.has(key)) return null;
    seen.add(key);
    const link = normalizeJobLink(candidate);
    return {link, platform: postingPlatform(link)};
  }).filter(Boolean);
}

const REMOTE = /\b(100\s*%\s*(?:remote|remot[oa])|fully remote|remote only|remote first|remote|remot[oa]|home\s*office|work from home|teletrabalho)\b/;
const ONSITE = /\b(hybrid|hibrid[oa]|on[- ]?site|presencial)\b/;
const REQUIRED_OFFICE = /\b(days? (?:a|per) week in (?:the )?office|dias por semana (?:no escritorio|presenciais)|office attendance (?:is )?required|presenca obrigatoria|\d+\s*x\s+(?:na|por) semana)\b/;
const BRAZIL = /\b(brazil|brasil|br|latam|latin america|america latina|worldwide|anywhere|global remote|south america|america do sul)\b/;

export function workMode(job) {
  const declared = normalizeSearchText([job.workplace, job.location, job.title].filter(Boolean).join(' '));
  const description = normalizeSearchText(job.description);
  if (ONSITE.test(declared) || REQUIRED_OFFICE.test(declared + ' ' + description)) return 'onsite';
  const modeLine = description.split('\n').find(line => /^(?:modelo de (?:atuacao|trabalho)|modalidade|work (?:mode|model|location)|location|local de trabalho|job location)\s*[:–-]/.test(line.trim()));
  if (modeLine && ONSITE.test(modeLine)) return 'onsite';
  if (REMOTE.test(declared)) return 'remote';
  if ((modeLine && REMOTE.test(modeLine)) || /\b(?:100\s*%\s*(?:remote|remot[oa])|fully remote|this (?:role|position|job) is remote|trabalho (?:e )?remoto)\b/.test(description)) return 'remote';
  return 'unknown';
}

function isBrazilEligible(job) {
  const location = normalizeSearchText(job.location);
  const description = normalizeSearchText(job.description);
  if (BRAZIL.test(location)) return !/\b(excluding|except|excluindo|exceto)\s+(?:brazil|brasil)\b/.test(location + ' ' + description);
  return !location.replace(REMOTE, '').trim()
    && /\b(?:based in|located in|candidates (?:in|from)|residir no|localizacao:|location:)\s+(?:brazil|brasil|latin america|latam)\b/.test(description);
}

export const isClosedPosting = job => Boolean(job.closed) || /\b(vaga (?:encerrada|expirada)|no longer accepting applications|applications (?:are )?closed)\b/i.test(job.title || '');

export function roleSearch(profile, keywords) {
  const manual = String(keywords || '').split(',').map(term => term.trim()).filter(Boolean);
  const matchTerms = terms => title => terms.some(term => normalizeSearchText(title).includes(normalizeSearchText(term)));
  if (manual.length) return {terms: manual, matchesTitle: matchTerms(manual)};
  const skills = Array.isArray(profile?.skillCatalog) ? profile.skillCatalog.filter(skill => skill.level && skill.level !== 'gap') : [];
  const inferredTitles = [profile?.headline, ...(profile?.sources || []).map(source => source.targetRole)].filter(Boolean);
  const group = ROLE_GROUPS.find(item => inferredTitles.some(title => item.title.test(normalizeSearchText(title))))
    || ROLE_GROUPS.find(item => skills.some(skill => item.ids.includes(skill.id)));
  if (group) return {terms: group.terms, matchesTitle: title => group.title.test(normalizeSearchText(title))};
  return {terms: inferredTitles.slice(0, 4), matchesTitle: () => true};
}

export function googleJobSearch(profile, preferences, today = localToday(), site = '') {
  const manual = String(preferences.keywords || '').trim();
  const inferred = roleSearch(profile, '').terms.find(term => ROLE_GROUPS.some(group => group.terms.includes(term)));
  const term = (manual.split(',')[0] || inferred || '').replace(/["\r\n]/g, '').trim();
  const period = Math.min(30, preferences.maxAge || 30);
  const parts = ['("hiring" OR "vaga")', '("Brazil" OR "Brasil" OR "LATAM")'];
  if (term) parts.push('"' + term + '"');
  if (preferences.remoteOnly) parts.push('("remote" OR "remoto")');
  parts.push('-site:sylision.com', '-Sylision');
  if (preferences.excludeGupy) parts.push('-site:gupy.io', '-site:gupy.com.br');
  if (site) parts.push('site:' + site);
  parts.push('after:' + addDays(today, -period));
  return 'https://www.google.com/search?' + new URLSearchParams({q: parts.join(' ')});
}

export function rankPostings(jobs, {profile, preferences = SEARCH_DEFAULTS, records = [], now = Date.now(), limit = 10, includeReview = false} = {}) {
  const {matchesTitle} = roleSearch(profile, preferences.keywords || '');
  const strict = usesSeniorQaCriteria(profile);
  const cutoff = now - preferences.maxAge * DAY;
  const identities = new Map();
  const keys = new Set();
  const alreadySaved = createPostingMatcher(records);
  const candidates = jobs.filter(job => {
    const age = Date.parse(job.postedAt);
    const expiry = Date.parse(job.expiresAt);
    const identity = jobIdentity(job);
    if (!job.title || !job.company || !job.description || isSylisionPosting(job) || !postingKey(job.link)
      || !matchesTitle(job.title) || (!strict && !isBrazilEligible(job)) || isClosedPosting(job)
      || /\b(banco de talentos|banco de curriculos|talent pool|talent community|future roles|future opportunities|candidatura espontanea)\b/.test(normalizeSearchText(job.title))
      || (preferences.remoteOnly && !strict && workMode(job) !== 'remote')
      || (preferences.excludeGupy && (postingPlatform(job.link) === 'Gupy' || job.applicationDestinationUnknown))
      || !Number.isFinite(age) || age < cutoff || age > now || (Number.isFinite(expiry) && expiry <= now)
      || alreadySaved(job, {linkOnly: strict})) return false;
    const postingIds = postingKeys(job);
    const sameTitle = identities.get(identity) || [];
    if (postingIds.some(key => keys.has(key)) || (!strict && sameTitle.some(other => !conflicts(postingIds, other)))) return false;
    identities.set(identity, [...sameTitle, postingIds]);
    for (const key of postingIds) keys.add(key);
    return true;
  });
  return candidates.map(job => ({
    ...job,
    eligibility: strict ? discoveryEligibility(job, alreadySaved) : null,
    analysis: analyzeJobDescription(job.description, {profile, title: job.title})
  })).filter(job => !job.eligibility || job.eligibility.state === 'eligible' || (includeReview && job.eligibility.state === 'review'))
    .filter(job => job.analysis.matches.length + job.analysis.partials.length > 0)
    .sort((a, b) => {
      const x = a.analysis;
      const y = b.analysis;
      return Number(a.eligibility?.state === 'review') - Number(b.eligibility?.state === 'review')
        || (y.overallScore ?? -1) - (x.overallScore ?? -1)
        || x.requiredGapCount - y.requiredGapCount
        || y.matches.length - x.matches.length
        || y.recognizedCoverage - x.recognizedCoverage
        || Date.parse(b.postedAt) - Date.parse(a.postedAt);
    }).slice(0, limit);
}
