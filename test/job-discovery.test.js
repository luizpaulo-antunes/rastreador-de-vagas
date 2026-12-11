import assert from 'node:assert/strict';
import test from 'node:test';
import {existingPosting, parsePostingLinks, rankPostings, SEARCH_DEFAULTS, workMode} from '../job-discovery.js';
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
