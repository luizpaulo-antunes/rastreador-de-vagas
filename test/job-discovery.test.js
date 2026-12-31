import assert from 'node:assert/strict';
import test from 'node:test';
import {existingPosting, googleJobSearch, isSylisionPosting, parsePostingLinks, postingKey, rankPostings, SEARCH_DEFAULTS, workMode} from '../job-discovery.js';
import {buildUserProfileFromResumeText} from '../user-profile.js';

const profile = buildUserProfileFromResumeText(
  'QA Automation Engineer for 10 years. Built Playwright and TypeScript test automation and REST API tests in GitLab CI.'
);
const now = Date.parse('2026-12-11T15:00:00Z');
const base = {
  title: 'Senior QA Automation Engineer',
  description: 'Requirements\n- Experience with Playwright\n- Strong TypeScript skills\n- REST API testing\n- GitLab CI',
  workplace: 'Remote', location: 'BR', postedAt: '2026-12-09', expiresAt: '2027-01-01',
};
const vacancy = (company, fields = {}) => ({...base, company, link: `https://jobs.example.com/${company}`, ...fields});

test('remove duplicatas de link da InHire independentemente do slug e origem', () => {
  const path = 'https://empresa.inhire.app/vagas/94cead63-6d05-4ea5-9142-64edb651b1a2';
  const inputs = parsePostingLinks(path + '/qa?utm_source=linkedin\n' + path + '/outro?source=indeed\nendereço inválido');
  assert.equal(inputs.length, 2);
  assert.equal(inputs[0].platform, 'InHire');
  assert.ok(inputs[1].error);
  assert.ok(existingPosting(inputs[0], [{jobLink: path + '/antigo'}]));
});

test('exigência de presença prevalece sobre campo remoto', () => {
  assert.equal(workMode({workplace: 'Remote', location: 'BR · 2x na semana - Paulista'}), 'onsite');
  assert.equal(workMode({workplace: 'Remote', description: 'Modelo de trabalho: híbrido'}), 'onsite');
});

test('reencontra vagas já registradas com nomes abreviados, traduções ou links de outro portal', () => {
  const saved = [
    {company: 'Framework Digital', role: 'QA com IA', status: 'Aplicada'},
    {company: 'Lighthouse IT', role: 'Analista de Qualidade de Software PL', status: 'Rejeitada'},
    {company: 'TXP', role: 'Senior QA Automation Engineer (Playwright)', jobLink: 'https://www.linkedin.com/jobs/view/123456789/', status: 'Aplicada'},
    {company: 'Cadmus', role: 'QA Júnior, Pleno e Sênior', sourceDetail: 'Anúncio oficial · https://jobs.quickin.io/cadmus/apply?job_id=6b1041addff1d500136d7152'},
  ];
  for (const [index, job] of [
    [0, vacancy('Framework', {title: 'QA with AI'})],
    [1, vacancy('Lighthouse', {title: 'QA Analyst – Pleno | 100% Remote'})],
    [2, vacancy('Vigil Global', {title: 'QA Automation Engineer Sr – Playwright | LATAM'})],
    [3, vacancy('Porto Bank', {title: 'QA Junior / Pleno / Senior', link: 'https://jobs.quickin.io/cadmus/jobs/6b1041addff1d500136d7152'})],
  ]) assert.equal(existingPosting(job, saved), saved[index]);
});

test('distingue duas requisições oficiais da mesma empresa com títulos iguais', () => {
  const record = {company: 'Empresa', role: 'QA Engineer Senior', jobLink: 'https://job-boards.greenhouse.io/empresa/jobs/777'};
  const same = vacancy('Empresa', {title: 'Senior QA Engineer', link: 'https://empresa.example/carreiras?gh_jid=777'});
  const other = {...same, link: 'https://job-boards.greenhouse.io/empresa/jobs/888'};
  assert.equal(existingPosting(same, [record]), record);
  assert.equal(existingPosting(other, [record]), undefined);
});

test('canonicaliza URLs de busca do LinkedIn e rotas de inscrição do Workable', () => {
  assert.equal(postingKey('https://br.linkedin.com/jobs/view/senior-qa-12345?trackingId=x'), postingKey('https://www.linkedin.com/jobs/search/?currentJobId=12345'));
  assert.equal(postingKey('https://apply.workable.com/azumo/j/63033CEE6D/apply/'), postingKey('https://apply.workable.com/j/63033CEE6D'));
});

test('atalho do Google usa o cargo, países e recência sem incluir texto do currículo', () => {
  const url = new URL(googleJobSearch(profile, {...SEARCH_DEFAULTS, keywords: 'Playwright', maxAge: 7}, '2026-12-11'));
  const query = url.searchParams.get('q');
  assert.equal(url.hostname, 'www.google.com');
  assert.match(query, /-site:sylision\.com -Sylision/);
  assert.match(query, /"hiring".*"Brazil".*"LATAM".*"Playwright"/);
  assert.match(query, /-site:gupy\.io.*after:2026-12-04/);
  assert.doesNotMatch(query, /TypeScript|GitLab/);
});

test('ranking retorna até dez posições recentes com evidências e respeita exclusões', () => {
  const jobs = [
    vacancy('hibrida', {location: 'BR · 2x na semana'}),
    vacancy('outro-pais', {location: 'Remote, Canada', description: base.description + '\nCompany also has offices in Brazil.'}),
    vacancy('gupy', {link: 'https://empresa.gupy.io/jobs/215'}),
    vacancy('intermediario', {applicationDestinationUnknown: true}),
    vacancy('encerrada', {expiresAt: '2026-12-10'}),
    vacancy('antiga', {postedAt: '2026-08-11'}),
    vacancy('banco', {title: 'QA Sênior – Banco de Talentos'}),
    vacancy('ja-salva'),
    vacancy('stack-distante', {description: 'Requirements\n- Expert Java\n- Proficiency in Go\n- Strong experience with Selenium'}),
    ...Array.from({length: 12}, (_, index) => vacancy('empresa-' + index)),
  ];
  const result = rankPostings(jobs, {
    profile, preferences: SEARCH_DEFAULTS, now, records: [{jobLink: 'https://jobs.example.com/ja-salva'}]
  });
  assert.equal(result.length, 10);
  assert.ok(result.every(job => job.company.startsWith('empresa-') && job.analysis.matches.length >= 3));
});

test('exclui vagas da Sylision pelo domínio e pela origem em outros portais', () => {
  const blocked = [
    vacancy('Cliente confidencial', {link: 'https://www.sylision.com/vagas/1768'}),
    vacancy('Outro cliente', {alternateLinks: ['https://carreiras.sylision.com/qa']}),
    vacancy('Confidencial', {sourceDetail: 'Seleção via Sylision'}),
    vacancy('SYLISION Intelligence', {link: 'https://www.linkedin.com/jobs/view/123456789/'}),
  ];
  const eligible = vacancy('Empresa independente', {link: 'https://sylision.com.example.org/qa'});
  for (const job of blocked) assert.equal(isSylisionPosting(job), true);
  assert.equal(isSylisionPosting({jobLink: 'https://sylision.com/vagas/1768'}), true);
  assert.equal(isSylisionPosting(eligible), false);
  assert.deepEqual(rankPostings([...blocked, eligible], {profile, now}).map(job => job.company), [eligible.company]);
});

test('recomenda cargos equivalentes de QA remotos no Brasil e exclui a vaga cadastrada', () => {
  const jobs = [
    vacancy('Empresa A', {title: 'Senior Quality Analyst'}),
    vacancy('Empresa B', {title: 'Software Test Engineer'}),
    vacancy('Empresa C', {title: 'Engenheira de Qualidade'}),
    vacancy('Empresa D', {title: 'QA Sênior'}),
    vacancy('Empresa E', {title: 'Quality Analyst', location: 'Portugal'}),
  ];
  const result = rankPostings(jobs, {profile, now, records: [{jobLink: jobs[3].link}], limit: 3});
  assert.deepEqual(result.map(job => job.company).sort(), ['Empresa A', 'Empresa B', 'Empresa C']);
});

test('o perfil de QA envia coincidências por título para confirmação e oculta apenas o mesmo anúncio', () => {
  const strictProfile = {...profile, sources: [{kind:'curated', profile:{searchPreset:'senior-qa-br'}}]};
  const historical = {company:'Example', role:base.title, status:'Rejeitada'};
  const first = vacancy('Example', {link:'https://apply.workable.com/j/123ABC', contract:'PJ'});
  const second = {...first, link:'https://apply.workable.com/j/456DEF'};
  const rank = records => rankPostings([first, second], {profile:strictProfile, now, records, includeReview:true});
  const pending = rank([historical]);
  assert.equal(pending.length, 2);
  assert.ok(pending.every(j => j.eligibility.state === 'review' && j.eligibility.criteria.some(c =>
    c.label === 'Requisição distinta' && c.state === 'review' && c.evidence.includes('Rejeitada'))));
  const linked = {...historical, jobLink:first.link};
  const [remaining] = rank([linked]);
  assert.deepEqual(rank([linked]).map(j => j.link), [second.link]);
  assert.equal(remaining.eligibility.state,'eligible');
  assert.equal(rank([historical, linked, {...linked, jobLink:second.link}]).length,0);
});

test('Workable reúne localidades da mesma requisição e separa outros IDs de mesmo título', async t => {
  const {searchCatalogs} = await import('../job-catalogs.js');
  const positions = [
    ['ABC123','Mexico'], ['ABC123','Brazil'], ['DEF456','Colombia']
  ].map(([shortcode,country]) => ({
    shortcode, title:'Senior QA Engineer', country, locations:[{country}],
    telecommuting:true, description:'QA automation with Playwright',
    published_on:new Date().toISOString(), shortlink:'https://apply.workable.com/j/'+shortcode
  }));
  t.mock.method(globalThis, 'fetch', async () => Response.json({name:'Empresa',jobs:positions}));
  const found = await searchCatalogs(profile,{...SEARCH_DEFAULTS,boards:['lawnstarter']});
  assert.equal(found.succeeded,1);
  assert.deepEqual(found.jobs.map(j=>j.location),['Mexico · Brazil','Colombia']);
  assert.notEqual(postingKey(found.jobs[0].link),postingKey(found.jobs[1].link));
});
