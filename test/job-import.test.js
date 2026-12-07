import assert from 'node:assert/strict';
import test from 'node:test';
import {importJobFromLink, importJobFromScreenshots, normalizeJobLink, selectJobPosting} from '../job-import.js';

test('importa texto de um link público sem enviar credenciais e preserva o identificador da vaga', async () => {
  const link = 'https://careers.example.com/job?gh_jid=123&utm_source=linkedin#details';
  const result = await importJobFromLink(link, {
    async fetchPage(url, options) {
      assert.equal(url, 'https://r.jina.ai/https://careers.example.com/job?gh_jid=123');
      assert.equal(options.credentials, 'omit');
      assert.equal(options.headers['X-Respond-With'], 'html+content');
      return Response.json({data: {
        title: 'Senior QA Engineer - Careers at Example',
        content: '![Logo](https://example.com/logo.png)\n\nRequirements:\n- Develop test plans and maintain an automated regression suite.\n- Verify REST APIs using Postman.',
        metadata: {'og:site_name': 'Careers at Example'},
      }});
    },
  });
  assert.equal(result.title, 'Senior QA Engineer');
  assert.equal(result.company, 'Example');
  assert.equal(result.link, 'https://careers.example.com/job?gh_jid=123');
  assert.match(result.description, /^Requirements:\n- Develop/);
  assert.equal(normalizeJobLink('https://www.linkedin.com/jobs/search/?currentJobId=42&trk=feed'), 'https://www.linkedin.com/jobs/view/42/');
});

test('seleciona a vaga do endereço em blocos JSON-LD mistos, sem depender do domínio', () => {
  const first = {'@type': ['Thing', 'https://schema.org/JobPosting'], title: 'Test Lead', url: '/openings/42'};
  const second = {'@type': 'JobPosting', title: 'Designer', url: '/openings/99'};
  const blocks = ['{invalid', JSON.stringify({'@graph': [{'@type': 'WebSite'}, {mainEntity: [first, second]}]}), JSON.stringify(first)];
  assert.deepEqual(selectJobPosting(blocks, 'https://unknown.example/openings/42?source=board'), first);
  assert.throws(() => selectJobPosting(blocks, 'https://unknown.example/openings'), /várias vagas/);
  assert.equal(selectJobPosting(['{}'], 'https://unknown.example/openings/42'), undefined);
});

test('um desafio de acesso com status 200 não vira descrição de vaga', async () => {
  await assert.rejects(importJobFromLink('https://unknown.example/careers/42', {
    fetchPage: () => Response.json({data: {title: 'Careers', content: 'Please verify you are human before we can continue. This site checks the security of your connection.'}}),
  }), /Ler prints/);
});

test('bloqueio, login e links privados mantêm o caminho de importação por prints', async () => {
  const link = 'https://www.linkedin.com/jobs/view/42/';
  await assert.rejects(importJobFromLink(link, {
    fetchPage: async () => Response.json({data: {httpStatus: 403}}),
  }), /Ler prints/);
  await assert.rejects(importJobFromLink('https://localhost./job', {
    fetchPage: () => assert.fail('Um link local não deve chegar ao leitor externo.'),
  }), /link público/);
});

test('pede apenas a descrição da vaga pública do LinkedIn e extrai cargo e empresa', async () => {
  const link = 'https://br.linkedin.com/jobs/view/42/';
  const result = await importJobFromLink(link, {
    async fetchPage(_url, {headers}) {
      assert.equal(headers['X-Target-Selector'], '.show-more-less-html__markup');
      return Response.json({data: {
        title: 'Senior QA Engineer na empresa Example — Brasil | LinkedIn Jobs',
        content: 'Requirements:\n- Develop test plans and maintain an automated regression suite.\n- Verify REST APIs using Postman.',
      }});
    },
  });
  assert.equal(result.title, 'Senior QA Engineer');
  assert.equal(result.company, 'Example');
});

test('une prints na ordem informada e encerra o worker local', async () => {
  const screenshots = ['details.png', 'requirements.png'].map(name => new File(['png'], name, {type: 'image/png'}));
  const pages = ['Senior QA Engineer\nDesign test plans for\nweb applications.', 'Requirements:\n- SQL and regression testing.'];
  let terminated = false;
  const result = await importJobFromScreenshots(screenshots, {
    loadOcr: async () => ({
      async createWorker(languages) {
        assert.equal(languages, 'por+eng');
        return {
          async setParameters() {},
          async recognize(file) { return {data: {text: pages[screenshots.indexOf(file)]}}; },
          async terminate() { terminated = true; },
        };
      },
    }),
  });
  assert.equal(result.title, 'Senior QA Engineer');
  assert.match(result.description, /for web applications\.\n\nRequirements:/);
  assert.equal(terminated, true);
});
