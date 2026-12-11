import {analyzeJobDescription} from './profile-data.js?v=33';
import {normalizeJobLink} from './job-import.js?v=34';

const DAY = 86_400_000;

export const SEARCH_DEFAULTS = {remoteOnly: true, excludeGupy: true, maxAge: 45, keywords: ''};

const ROLE_GROUPS = [
  {ids: ['qa'], title: /\b(qa|sqa|sdet|tester|quality assurance|quality engineering|quality engineer|test engineer|test automation|automation engineer|engineer in test|engenheir[oa] de testes|analista de (?:homologacao e )?testes|analista de qualidade|automacao de testes)\b/, terms: ['QA', 'SDET', 'Quality Assurance', 'Test Automation', 'Analista de Testes']},
  {ids: ['android', 'kotlin', 'compose'], title: /\b(android|kotlin|mobile)\b/, terms: ['Android', 'Kotlin']},
  {ids: ['rag', 'mcp', 'llm'], title: /\b(ai engineer|ml engineer|llm|engenheir[oa] de ia|machine learning engineer)\b/, terms: ['AI Engineer', 'LLM']},
];

export const normalizeSearchText = value => String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

export function postingPlatform(link) {
  try {
    const host = new URL(link).hostname;
    const platforms = {'gupy.io': 'Gupy', 'gupy.com.br': 'Gupy', 'inhire.app': 'InHire', 'quickin.io': 'Quickin', 'recrutei.com.br': 'Recrutei', 'solides.com.br': 'Sólides', 'breezy.hr': 'Breezy', 'greenhouse.io': 'Greenhouse', 'ashbyhq.com': 'Ashby', 'lever.co': 'Lever', 'applytojob.com': 'JazzHR', 'jobicy.com': 'Jobicy', 'linkedin.com': 'LinkedIn'};
    return Object.entries(platforms).find(([domain]) => host === domain || host.endsWith('.' + domain))?.[1] || host.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function postingKey(link) {
  try {
    const url = new URL(normalizeJobLink(link));
    if (url.hostname.endsWith('.inhire.app')) {
      const id = url.pathname.match(/\/vagas\/([\da-f-]{36})(?:\/|$)/i)?.[1];
      if (id) return url.hostname + ':' + id.toLowerCase();
    }
    if (url.hostname.endsWith('.greenhouse.io')) {
      const id = url.pathname.match(/\/(?:jobs|job)\/(\d+)/)?.[1] || url.searchParams.get('gh_jid');
      if (id) return 'greenhouse:' + id;
    }
    if (url.hostname === 'apply.workable.com' || url.hostname === 'jobs.lever.co') {
      url.pathname = url.pathname.replace(/\/apply\/?$/, '');
    }
    for (const key of [...url.searchParams.keys()]) {
      if (/^(?:source|src|gh_src|lever-source|jobBoardSource)$/i.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    return url.host.replace(/^www\./, '') + url.pathname.replace(/\/$/, '') + url.search;
  } catch {
    return '';
  }
}

function jobIdentity(job) {
  const title = (job.title || job.role || '').replace(/^\[(?:job-)?\d+\]\s*[-–]?\s*/i, '');
  return normalizeSearchText(job.company + ' ' + title).replace(/[^a-z0-9]+/g, ' ').trim();
}

export function existingPosting(job, records) {
  const key = postingKey(job.link);
  return records.find(record => (key && postingKey(record.jobLink) === key)
    || (job.company && job.title && record.company && record.role && jobIdentity(record) === jobIdentity(job)));
}

export function parsePostingLinks(input) {
  const lines = input.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const seen = new Set();
  return lines.map(line => {
    const candidate = line.match(/https?:\/\/[^\s<>"|]+/i)?.[0].replace(/[)\],.;]+$/, '') || line;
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

export function rankPostings(jobs, {profile, preferences = SEARCH_DEFAULTS, records = [], now = Date.now()} = {}) {
  const {matchesTitle} = roleSearch(profile, preferences.keywords || '');
  const cutoff = now - preferences.maxAge * DAY;
  const identities = new Set();
  const candidates = jobs.filter(job => {
    const age = Date.parse(job.postedAt);
    const expiry = Date.parse(job.expiresAt);
    const identity = jobIdentity(job);
    if (!job.title || !job.company || !job.description || !postingKey(job.link)
      || !matchesTitle(job.title) || !isBrazilEligible(job) || isClosedPosting(job)
      || /\b(banco de talentos|talent pool|talent community|future roles|future opportunities|candidatura espontanea)\b/.test(normalizeSearchText(job.title))
      || (preferences.remoteOnly && workMode(job) !== 'remote')
      || (preferences.excludeGupy && (postingPlatform(job.link) === 'Gupy' || job.applicationDestinationUnknown))
      || !Number.isFinite(age) || age < cutoff || age > now || (Number.isFinite(expiry) && expiry <= now)
      || existingPosting(job, records) || identities.has(identity)) return false;
    identities.add(identity);
    return true;
  });
  return candidates.map(job => ({
    ...job,
    analysis: analyzeJobDescription(job.description, {profile, title: job.title})
  })).filter(job => job.analysis.matches.length + job.analysis.partials.length > 0)
    .sort((a, b) => {
      const x = a.analysis;
      const y = b.analysis;
      return (y.overallScore ?? -1) - (x.overallScore ?? -1)
        || x.requiredGapCount - y.requiredGapCount
        || y.matches.length - x.matches.length
        || y.recognizedCoverage - x.recognizedCoverage
        || Date.parse(b.postedAt) - Date.parse(a.postedAt);
    }).slice(0, 10);
}
