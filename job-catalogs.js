import {normalizeSearchText, roleSearch, workMode} from './job-discovery.js?v=35';
import {importJobFromLink} from './job-import.js?v=34';

const INHIRE_API = 'https://api.inhire.app/job-posts/public/pages';
const INHIRE_BOARDS = [
  'mjv', 'frameworkdigital', 'grupomoovenfornax', 'lighthouseit', 'ascsolutions', 'riachuelo',
  'vhsys', 'smarthis', 'zallpy', 'azion', 'grupoboticario', 'ecomit',
];
const GREENHOUSE_BOARDS = ['arenaim', 'capco', 'caylent', 'clara', 'encora10', 'lifted', 'thrivecart'];
const ASHBY_BOARDS = ['kestra', 'puzzle-consulting-services', 'siftstack', 'skydropx', 'tessera-labs'];
const LEVER_BOARDS = ['ciandt'];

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

export async function readPosting(link, {signal} = {}) {
  const url = new URL(link);
  const tenant = url.hostname.match(/^([a-z0-9-]+)\.inhire\.app$/)?.[1];
  const id = url.pathname.match(/\/vagas\/([\da-f-]{36})(?:\/|$)/i)?.[1];
  if (tenant && id) return inhireDetail(tenant, id, signal);
  return importJobFromLink(link, {signal});
}

export async function searchCatalogs(profile, preferences, {signal} = {}) {
  const role = roleSearch(profile, preferences.keywords);
  const checkTitle = title => Boolean(title) && role.matchesTitle(title);
  const sources = [
    ...INHIRE_BOARDS.map(tenant => ({platform: 'InHire', board: tenant, load: async () => {
      const data = await publicJson(INHIRE_API, {signal, headers: {'X-Tenant': tenant}});
      if (!Array.isArray(data.jobsPage)) throw new Error('Lista da InHire indisponível.');
      return {inhire: data.jobsPage.filter(item => item.status === 'published' && checkTitle(item.displayName)
        && (!preferences.remoteOnly || workMode({workplace: item.workplaceType}) === 'remote'))
        .map(item => ({tenant, id: item.jobId}))};
    }})),
    ...GREENHOUSE_BOARDS.map(board => ({platform: 'Greenhouse', board, load: async () => {
      const data = await publicJson(`https://boards-api.greenhouse.io/v1/boards/${board}/jobs?content=true`, {signal});
      return {jobs: data.jobs.filter(job => checkTitle(job.title)).map(job => ({
        title: job.title, company: job.company_name || board, location: job.location?.name,
        description: plainDescription(job.content), postedAt: job.first_published, link: job.absolute_url,
        verification: 'published', platform: 'Greenhouse'
      }))};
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
        title: job.text, company: board === 'ciandt' ? 'CI&T' : board, location: job.categories?.location || job.country,
        workplace: job.workplaceType, postedAt: new Date(job.createdAt || 0).toISOString(),
        description: [job.descriptionPlain, ...(job.lists || []).map(list => list.text + '\n' + plainDescription(list.content)), job.additionalPlain].filter(Boolean).join('\n'),
        link: job.hostedUrl, verification: 'published', platform: 'Lever'
      }))};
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

  const catalogs = await mapLimited(sources, 8, source => {
    signal?.throwIfAborted();
    return source.load();
  });
  signal?.throwIfAborted();
  const succeeded = catalogs.filter(result => result.value).map(result => result.value);
  const details = await mapLimited(succeeded.flatMap(result => result.inhire || []).slice(0, 150), 8,
    ({tenant, id}) => { signal?.throwIfAborted(); return inhireDetail(tenant, id, signal); });
  signal?.throwIfAborted();
  return {
    jobs: [...succeeded.flatMap(result => result.jobs || []), ...details.flatMap(result => result.value ? [result.value] : [])],
    succeeded: succeeded.length,
    failed: sources.length - succeeded.length,
    incomplete: details.filter(result => result.error).length,
    sources: sources.map(({platform, board}, index) => ({platform, board, available: Boolean(catalogs[index].value)}))
  };
}
