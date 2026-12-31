import {normalizeSearchText, roleSearch, workMode} from './job-discovery.js?v=65';
import {importJobFromLink, normalizeJobLink} from './job-import.js?v=64';

const INHIRE_API = 'https://api.inhire.app/job-posts/public/pages';
const INHIRE_BOARDS = [
  'mjv', 'frameworkdigital', 'grupomoovenfornax', 'lighthouseit', 'ascsolutions', 'riachuelo',
  'zallpy', 'ecomit', 'brivia', 'pitang', 'loglabdigital', 'ntconsult', 'radix',
  'i4pro', 'venturus', 'brq', 'objective',
];
const GREENHOUSE_BOARDS = ['arenaim', 'capco', 'caylent', 'clara', 'encora10', 'lifted', 'thrivecart',
  'coderoad', 'airbnb', 'vtex', 'gympass', 'brex', 'quintoandar', 'sumup', 'c6bank', 'canonical', 'stripe',
  'mobiauto', 'stone', 'ebanx', 'wildlifestudios'];
const ASHBY_BOARDS = ['truelogic', 'dualentry', 'puzzle-consulting-services', 'tessera-labs'];
const LEVER_BOARDS = ['ciandt', 'oowlish', 'fanatee', 'loadsmart'];
const QUICKIN_API = 'https://api.quickin.io/public';
const QUICKIN_BOARDS = [
  {slug: 'avanttibr', name: 'Avantti', id: '6862f4bd43a73700127359bd'},
  {slug: 'beltis', name: 'Beltis', id: '60b64e1c7f297b0019841901'},
  {slug: 'addvisor', name: 'Addvisor', id: '6089b061cf317900194618c4'},
  {slug: 'globalti', name: 'Global TI', id: '692a0e88fa9dcb00134dc379'},
  {slug: 'cadmus', name: 'Cadmus', id: '658586df08e05a00131d734d'},
  {slug: 'domvsit', name: 'DOMVS iT', id: '68cb009a84bae80013dbca01'},
  {slug: 'aevium', name: 'Aevium', id: '6a3a9016476e6b00128aaa55'},
  {slug: 'indt', name: 'INDT', id: '6867fa2daecb1e0013b51339'},
  {slug: 'sinqia', name: 'Evertec Brasil', id: '5f1876ba7bb3b20012ab21c9'},
];
const SMARTRECRUITERS_API = 'https://api.smartrecruiters.com/v1/companies';
const SMARTRECRUITERS_BOARDS = ['Experian', 'BoschGroup', 'SigmaSoftware2', 'Endava', 'Talan'];
const WORKABLE_BOARDS = ['azumo', 'zipdev', 'lawnstarter', 'minderacraft', 'ordermesh', 'pavago', 'sideinc'];

// Human-facing career portals for the same boards queried by searchCatalogs.
const BOARD_NAMES = {
  mobiauto: 'Mobiauto', stone: 'Stone', ebanx: 'EBANX', wildlifestudios: 'Wildlife Studios',
  oowlish: 'Oowlish', fanatee: 'Fanatee', loadsmart: 'Loadsmart',
  brivia: 'Brivia', loglabdigital: 'Log Lab', ntconsult: 'NTConsult', radix: 'Radix',
  mjv: 'MJV', frameworkdigital: 'Framework Digital', grupomoovenfornax: 'Mooven/Fornax',
  lighthouseit: 'Lighthouse IT', ascsolutions: 'ASC Solutions', ecomit: 'EcomIT',
  i4pro: 'I4PRO', brq: 'BRQ', coderoad: 'CodeRoad', truelogic: 'Truelogic',
  arenaim: 'Arena', encora10: 'Encora', gympass: 'Wellhub', quintoandar: 'QuintoAndar',
  sumup: 'SumUp', c6bank: 'C6 Bank', dualentry: 'DualEntry', lawnstarter: 'LawnStarter', vtex: 'VTEX', thrivecart: 'ThriveCart', ciandt: 'CI&T',
  'puzzle-consulting-services': 'Puzzle Consulting Services', 'tessera-labs': 'Tessera Labs',
  minderacraft: 'Mindera', ordermesh: 'OrderMesh', pavago: 'Pavago', sideinc: 'Side',
  SigmaSoftware2: 'Sigma Software', BoschGroup: 'Bosch', zipdev: 'Zipdev',
};

const QA_BOARDS = new Set([
  'Avantti', 'Beltis', 'Addvisor', 'mobiauto', 'stone', 'oowlish', 'fanatee',
  'brivia', 'loglabdigital', 'ntconsult', 'radix', 'mjv', 'frameworkdigital', 'grupomoovenfornax',
  'lighthouseit', 'ascsolutions', 'riachuelo', 'ecomit', 'capco', 'caylent', 'clara', 'encora10',
  'arenaim', 'lifted', 'coderoad', 'c6bank', 'airbnb', 'truelogic', 'Cadmus', 'DOMVS iT',
  'Evertec Brasil', 'azumo', 'lawnstarter', 'ciandt', 'minderacraft', 'ordermesh', 'pavago', 'sideinc',
]);

export const techCareerSites = [
  ...INHIRE_BOARDS.map(board => [board, `https://${board}.inhire.app/`]),
  ...GREENHOUSE_BOARDS.map(board => [board, `https://job-boards.greenhouse.io/${board}`]),
  ...ASHBY_BOARDS.map(board => [board, `https://jobs.ashbyhq.com/${board}`]),
  ...LEVER_BOARDS.map(board => [board, `https://jobs.lever.co/${board}`]),
  ...QUICKIN_BOARDS.map(board => [board.name, `https://jobs.quickin.io/${board.slug}/jobs`]),
  ...SMARTRECRUITERS_BOARDS.map(board => [board, `https://careers.smartrecruiters.com/${board}`]),
  ...WORKABLE_BOARDS.map(board => [board, `https://apply.workable.com/${board}/`]),
].map(([board, url]) => ({board, name: BOARD_NAMES[board] || board[0].toUpperCase() + board.slice(1), url, qa: QA_BOARDS.has(board)}))
  .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

export async function mapLimited(items, limit, mapper) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({length: Math.min(limit, items.length)}, async () => {
    while (next < items.length) {
      const index = next++;
      try { results[index] = {value: await mapper(items[index], index)}; }
      catch (error) { results[index] = {error}; }
    }
  }));
  return results;
}

async function publicJson(url, {signal, headers} = {}) {
  const timeout = AbortSignal.timeout(10000);
  const response = await fetch(url, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers, credentials: 'omit', referrerPolicy: 'no-referrer'
  });
  if (!response.ok) throw new Error('Catálogo indisponível.');
  return response.json();
}

function plainDescription(html) {
  const raw = String(html || '');
  if (!/[<&]/.test(raw)) return raw.trim().slice(0, 30000);
  const template = document.createElement('template');
  template.innerHTML = raw;
  const innerHtml = template.content.textContent;
  if (!template.content.querySelector('*') && /<\/?[a-z][^>]*>/i.test(innerHtml)) template.innerHTML = innerHtml;
  template.content.querySelectorAll('script,style,iframe,template,[hidden]').forEach(el => el.remove());
  template.content.querySelectorAll('br,p,li,div,h1,h2,h3,h4').forEach(el => el.after('\n'));
  return template.content.textContent.replace(/\n{3,}/g, '\n\n').trim().slice(0, 30000);
}

function inhirePosting(tenant, page) {
  const title = String(page.displayName || '').trim();
  const slug = normalizeSearchText(title).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!/^[\da-f-]{36}$/i.test(page.jobId) || !title) throw new Error('A InHire não retornou os dados desta vaga.');
  const location = [page.location, page.locationComplement].filter(Boolean).join(' · ');
  return {
    company: page.tenantName || tenant, title, link: `https://${tenant}.inhire.app/vagas/${page.jobId}/${slug}`,
    description: plainDescription(page.description), postedAt: page.publishedAt || page.createdAt,
    workplace: page.workplaceType, location, closed: page.status !== 'published',
    contract: ({CLT: 'CLT', PJ: 'PJ', LegalEntity: 'PJ'})[page.contractType] || '',
    platform: 'InHire', verification: 'published'
  };
}

async function inhireDetail(tenant, id, signal) {
  return inhirePosting(tenant, await publicJson(INHIRE_API + '/' + id, {signal, headers: {'X-Tenant': tenant}}));
}

function quickinPosting(board, job) {
  const description = plainDescription(job.description);
  const requirements = plainDescription(job.requirements);
  const contract = job.contract_id?.name;
  return {
    company: board.name, title: job.title, link: job.career_url || `https://jobs.quickin.io/${board.slug}/jobs/${job._id}`,
    description: [description, requirements && !description.includes(requirements) ? 'Requisitos\n' + requirements : ''].filter(Boolean).join('\n\n'),
    postedAt: job.created_at, workplace: job.workplace_type, location: [job.country, job.city, job.region].filter(Boolean).join(' · '),
    closed: job.publicate !== 'published', contract: ['CLT', 'PJ'].includes(contract) ? contract : '',
    platform: 'Quickin', verification: 'published'
  };
}

function workablePostings(data, board, accept) {
  const groups = new Map();
  for (const job of data.jobs.filter(accept)) {
    const key = job.shortcode || job.shortlink || job.url;
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, {job, locations: new Set(), links: new Set()});
    const group = groups.get(key);
    const visible = (job.locations || []).filter(location => !location.hidden);
    const places = visible.map(location => [location.country, location.region].filter(Boolean).join(' · '));
    for (const place of (places.length ? places : [[job.country, job.state].filter(Boolean).join(' · ')])) {
      if (place) group.locations.add(place);
    }
    for (const link of [job.shortlink, job.url, job.application_url]) {
      if (link) group.links.add(link);
    }
  }
  return Array.from(groups.values(), ({job, locations, links}) => ({
    title: job.title, company: data.name || board, description: [job.description, job.requirements].filter(Boolean).map(plainDescription).join('\n\n'),
    link: job.url || job.shortlink, alternateLinks: [...links], location: [...locations].join(' · '),
    workplace: job.telecommuting === true ? 'remote' : '', postedAt: job.published_on,
    platform: 'Workable', verification: 'published'
  }));
}

async function smartRecruitersDetail(board, id, signal) {
  const job = await publicJson(`${SMARTRECRUITERS_API}/${board}/postings/${id}`, {signal});
  const sections = job.jobAd?.sections || {};
  const description = [sections.jobDescription, sections.qualifications].filter(Boolean)
    .map(section => (section.title || 'Requisitos') + '\n' + plainDescription(section.text)).join('\n\n');
  return {
    title: job.name, company: job.company?.name || board, description,
    link: job.postingUrl, alternateLinks: [job.applyUrl], postedAt: job.releasedDate,
    location: [job.location?.country, job.location?.fullLocation].filter(Boolean).join(' · '),
    workplace: job.location?.hybrid ? 'hybrid' : job.location?.remote ? 'remote' : '',
    platform: 'SmartRecruiters', verification: 'published'
  };
}

export async function readPosting(link, {signal} = {}) {
  link = normalizeJobLink(link);
  const url = new URL(link);
  const tenant = url.hostname.match(/^([a-z0-9-]+)\.inhire\.app$/)?.[1];
  const id = url.pathname.match(/\/vagas\/([\da-f-]{36})(?:\/|$)/i)?.[1];
  if (tenant && id) return inhireDetail(tenant, id, signal);
  if (url.hostname === 'jobs.quickin.io') {
    const [, slug, jobId] = url.pathname.match(/^\/([a-z0-9-]+)\/jobs\/([\da-f]{24})\/?$/i) || [];
    const board = QUICKIN_BOARDS.find(item => item.slug === slug);
    if (board) return quickinPosting(board, await publicJson(`${QUICKIN_API}/${board.id}/jobs/${jobId}`, {signal}));
  }
  return importJobFromLink(link, {signal});
}

export async function searchCatalogs(profile, preferences, {signal} = {}) {
  const role = roleSearch(profile, preferences.keywords);
  const checkTitle = title => Boolean(title) && role.matchesTitle(title);
  const recent = date => Date.parse(date) >= Date.now() - preferences.maxAge * 86_400_000;
  const sources = [
    ...INHIRE_BOARDS.map(tenant => ({platform: 'InHire', board: tenant, load: async () => {
      const data = await publicJson(INHIRE_API, {signal, headers: {'X-Tenant': tenant}});
      if (!Array.isArray(data.jobsPage)) throw new Error('Lista da InHire indisponível.');
      return {inhire: data.jobsPage.filter(item => item.status === 'published' && checkTitle(item.displayName)
        && (!preferences.remoteOnly || workMode({workplace: item.workplaceType, title: item.displayName}) !== 'onsite'))
        .map(item => ({tenant, id: item.jobId}))};
    }})),
    ...GREENHOUSE_BOARDS.map(board => ({platform: 'Greenhouse', board, load: async () => {
      const boardUrl = `https://boards-api.greenhouse.io/v1/boards/${board}/jobs`;
      const data = await publicJson(boardUrl, {signal});
      return {details: data.jobs.filter(job => checkTitle(job.title) && recent(job.first_published))
        .map(listing => async () => {
          const job = await publicJson(`${boardUrl}/${listing.id}`, {signal});
          return {
            title: job.title, company: job.company_name || BOARD_NAMES[board] || board,
            location: job.location?.name, description: plainDescription(job.content),
            postedAt: listing.first_published, link: job.absolute_url,
            verification: 'published', platform: 'Greenhouse'
          };
        })};
    }})),
    ...ASHBY_BOARDS.map(board => ({platform: 'Ashby', board, load: async () => {
      const data = await publicJson(`https://api.ashbyhq.com/posting-api/job-board/${board}`, {signal});
      return {jobs: data.jobs.filter(job => job.isListed !== false && checkTitle(job.title)).map(job => ({
        title: job.title, company: data.organizationName || board,
        location: [job.location, job.address?.postalAddress?.addressCountry, ...(job.secondaryLocations || []).map(item => item.location)].filter(Boolean).join(' · '),
        workplace: job.workplaceType || (job.isRemote ? 'remote' : ''), description: job.descriptionPlain || plainDescription(job.descriptionHtml),
        postedAt: job.publishedAt, link: job.jobUrl, verification: 'published', platform: 'Ashby'
      }))};
    }})),
    ...LEVER_BOARDS.map(board => ({platform: 'Lever', board, load: async () => {
      const data = await publicJson(`https://api.lever.co/v0/postings/${board}?mode=json`, {signal});
      return {jobs: data.filter(job => checkTitle(job.text)).map(job => ({
        title: job.text, company: BOARD_NAMES[board] || board, location: [...new Set([job.categories?.location, ...(job.categories?.allLocations || []), job.country].filter(Boolean))].join(' · '),
        workplace: job.workplaceType, postedAt: new Date(job.createdAt || 0).toISOString(),
        description: [job.descriptionPlain, ...(job.lists || []).map(list => list.text + '\n' + plainDescription(list.content)), job.additionalPlain].filter(Boolean).join('\n'),
        link: job.hostedUrl, alternateLinks: [job.applyUrl], verification: 'published', platform: 'Lever'
      }))};
    }})),
    ...QUICKIN_BOARDS.map(board => ({platform: 'Quickin', board: board.name, load: async () => {
      const url = `${QUICKIN_API}/${board.id}/jobs?sort=-created_at&limit=100`;
      const data = await publicJson(url, {signal});
      return {jobs: data.docs.filter(job => job.publicate === 'published' && checkTitle(job.title))
        .map(job => quickinPosting(board, job))};
    }})),
    ...SMARTRECRUITERS_BOARDS.map(board => ({platform: 'SmartRecruiters', board, load: async () => {
      const params = new URLSearchParams({country: 'br', limit: '100'});
      const data = await publicJson(`${SMARTRECRUITERS_API}/${board}/postings?${params}`, {signal});
      return {details: data.content
        .filter(job => checkTitle(job.name) && recent(job.releasedDate) && /^\d+$/.test(job.id)
          && (!preferences.remoteOnly || !job.location?.hybrid))
        .map(job => () => smartRecruitersDetail(board, job.id, signal))};
    }})),
    ...WORKABLE_BOARDS.map(board => ({platform: 'Workable', board, load: async () => {
      const data = await publicJson(`https://apply.workable.com/api/v1/widget/accounts/${board}?details=true`, {signal});
      return {jobs: workablePostings(data, board, job => checkTitle(job.title) && recent(job.published_on))};
    }})),
  ];
  if (!preferences.excludeGupy && role.terms.length) sources.push({platform: 'Jobicy', board: 'Catálogo público', load: async () => {
    const params = new URLSearchParams({count: '100', geo: 'brazil,latam,anywhere', tag: role.terms.join(',').slice(0, 140)});
    const data = await publicJson(`https://jobicy.com/api/jobs?${params}`, {signal});
    return {jobs: data.jobs.filter(job => checkTitle(job.jobTitle)).map(job => ({
      title: job.jobTitle, company: job.companyName, location: job.jobGeo, workplace: 'remote',
      description: plainDescription(job.jobDescription), postedAt: job.pubDate, expiresAt: job.expiryDate,
      link: job.url, verification: 'published', platform: 'Jobicy', applicationDestinationUnknown: true
    }))};
  }});

  const selected = preferences.boards?.length ? sources.filter(s => preferences.boards.includes(s.board)) : sources;
  const catalogs = await mapLimited(selected, 8, source => {
    signal?.throwIfAborted();
    return source.load();
  });
  signal?.throwIfAborted();
  const statuses = selected.map(({platform, board}, i) => ({
    key: platform + '/' + board, platform, board, available: Boolean(catalogs[i].value),
    incomplete: 0, checkedAt: new Date().toISOString()
  }));
  const jobs = [];
  const lookups = [];
  for (const [i, {value}] of catalogs.entries()) {
    if (!value) continue;
    const status = statuses[i];
    const annotate = job => ({...job, catalogKey: status.key});
    jobs.push(...(value.jobs || []).map(annotate));
    const loaders = value.details || (value.inhire || []).map(({tenant, id}) => () => inhireDetail(tenant, id, signal));
    for (const load of loaders) {
      if (lookups.length >= 150) { status.incomplete++; continue; }
      lookups.push({load, status, annotate});
    }
  }
  const details = await mapLimited(lookups, 8, ({load}) => load());
  signal?.throwIfAborted();
  details.forEach(({value}, i) => {
    if (value) jobs.push(lookups[i].annotate(value));
    else lookups[i].status.incomplete++;
  });
  return {
    jobs, sources: statuses, succeeded: statuses.filter(s => s.available).length,
    failed: statuses.filter(s => !s.available).length,
    incomplete: statuses.reduce((sum,s) => sum + s.incomplete, 0)
  };
}
