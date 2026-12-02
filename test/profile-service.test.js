import assert from 'node:assert/strict';
import test from 'node:test';

import {createProfileService} from '../profile-service.js';

function createSupabaseMock(responses = []) {
  const queue = [...responses];
  const calls = [];

  function from(table) {
    if (!queue.length) throw new Error(`Resposta ausente para ${table}.`);
    const response = queue.shift();
    const call = {table, steps: []};
    calls.push(call);
    const builder = {
      select(...args) { call.steps.push({method: 'select', args}); return builder; },
      upsert(...args) { call.steps.push({method: 'upsert', args}); return builder; },
      delete(...args) { call.steps.push({method: 'delete', args}); return builder; },
      eq(...args) { call.steps.push({method: 'eq', args}); return builder; },
      maybeSingle() { call.steps.push({method: 'maybeSingle', args: []}); return Promise.resolve(response); },
      single() { call.steps.push({method: 'single', args: []}); return Promise.resolve(response); },
      then(onFulfilled, onRejected) { return Promise.resolve(response).then(onFulfilled, onRejected); },
    };
    return builder;
  }

  return {client: {from}, calls};
}

function step(call, method) {
  return call.steps.find(item => item.method === method);
}

const userId = '11111111-1111-4111-8111-111111111111';
const resumeId = '22222222-2222-4222-8222-222222222222';
const profile = {
  schemaVersion: 1,
  source: 'resume-text',
  generatedAt: '2026-12-02T12:00:00.000Z',
  sourceResume: {
    id: resumeId,
    version: 3,
    title: 'Master QA Profile',
    languageCode: 'en',
    targetRole: 'Senior QA Automation Engineer',
  },
  seniority: {level: 'senior'},
  skillCatalog: [{id: 'playwright', level: 'working'}],
};

test('load consulta somente o perfil do usuário autenticado informado', async () => {
  const {client, calls} = createSupabaseMock([{data: {profile_data: profile}, error: null}]);
  const service = createProfileService({getClient: () => client});

  assert.deepEqual(await service.load(userId), profile);
  assert.equal(calls[0].table, 'user_profiles');
  assert.deepEqual(step(calls[0], 'eq').args, ['user_id', userId]);
  assert.ok(step(calls[0], 'maybeSingle'));
});

test('load retorna null quando a conta ainda não possui perfil-mestre', async () => {
  const {client} = createSupabaseMock([{data: null, error: null}]);
  const service = createProfileService({getClient: () => client});

  assert.equal(await service.load(userId), null);
});

test('save faz upsert de um único perfil por conta e persiste metadados da fonte', async () => {
  const saved = structuredClone(profile);
  const {client, calls} = createSupabaseMock([{data: {profile_data: saved}, error: null}]);
  const service = createProfileService({getClient: () => client});

  assert.deepEqual(await service.save({userId, profile}), saved);
  const [payload, options] = step(calls[0], 'upsert').args;
  assert.equal(calls[0].table, 'user_profiles');
  assert.deepEqual(options, {onConflict: 'user_id'});
  assert.equal(payload.user_id, userId);
  assert.equal(payload.profile_schema_version, 1);
  assert.equal(payload.source_type, 'resume-text');
  assert.deepEqual(payload.source_metadata, {
    source: 'resume-text',
    generatedAt: '2026-12-02T12:00:00.000Z',
    resume: {
      id: resumeId,
      version: 3,
      title: 'Master QA Profile',
      languageCode: 'en',
      targetRole: 'Senior QA Automation Engineer',
    },
  });
  assert.deepEqual(payload.profile_data, profile);
  assert.notEqual(payload.profile_data, profile, 'o serviço deve salvar uma cópia JSON segura');
  assert.ok(step(calls[0], 'single'));
});

test('save registra contagens das fontes do perfil-mestre sem depender de um currículo principal', async () => {
  const masterProfile = {
    schemaVersion: 2,
    source: 'resume-library',
    generatedAt: '2026-12-02T13:00:00.000Z',
    sources: [
      {id: 'curated:base', kind: 'curated', profile: {source: 'resume-text'}},
      {id: `resume:${resumeId}`, kind: 'resume', resumeId, resumeVersion: 1, profile: {source: 'resume-text'}},
      {id: 'resume:english', kind: 'resume', resumeId: 'english', resumeVersion: 2, profile: {source: 'resume-text'}},
    ],
    seniority: {level: 'senior'},
    skillCatalog: [{id: 'qa', level: 'strong'}],
    stats: {sourceCount: 3, resumeCount: 2},
  };
  const {client, calls} = createSupabaseMock([{data: {profile_data: masterProfile}, error: null}]);
  const service = createProfileService({getClient: () => client});

  assert.deepEqual(await service.save({userId, profile: masterProfile}), masterProfile);
  const [payload] = step(calls[0], 'upsert').args;
  assert.equal(payload.profile_schema_version, 2);
  assert.equal(payload.source_type, 'resume-library');
  assert.deepEqual(payload.source_metadata, {
    source: 'resume-library',
    generatedAt: '2026-12-02T13:00:00.000Z',
    sourceCount: 3,
    resumeCount: 2,
  });
});

test('clear remove somente a linha pertencente ao usuário informado', async () => {
  const {client, calls} = createSupabaseMock([{data: null, error: null}]);
  const service = createProfileService({getClient: () => client});

  assert.equal(await service.clear(userId), undefined);
  assert.ok(step(calls[0], 'delete'));
  assert.deepEqual(step(calls[0], 'eq').args, ['user_id', userId]);
});

test('operações recusam identificador ausente ou inválido antes de consultar a nuvem', async () => {
  let clientReads = 0;
  const service = createProfileService({getClient: () => { clientReads += 1; return {}; }});

  await assert.rejects(service.load(''), error => error.code === 'profile_user_required');
  await assert.rejects(service.clear('not-a-uuid'), error => error.code === 'profile_user_required');
  await assert.rejects(
    service.save({userId: '11111111-1111-1111-1111-111111111111', profile}),
    error => error.code === 'profile_user_required'
  );
  assert.equal(clientReads, 0);
});

test('save valida schema, catálogo e JSON antes de acessar o Supabase', async () => {
  let clientReads = 0;
  const service = createProfileService({getClient: () => { clientReads += 1; return {}; }});
  const cyclic = {...profile};
  cyclic.loop = cyclic;

  for (const invalid of [
    null,
    {...profile, schemaVersion: 0},
    {...profile, schemaVersion: 1.5},
    {...profile, source: ''},
    {...profile, skillCatalog: {}},
    {...profile, skillCatalog: [{id: ''}]},
    {...profile, sources: {}},
    {...profile, sources: [{id: ''}]},
    cyclic,
  ]) {
    await assert.rejects(
      service.save({userId, profile: invalid}),
      error => error.code === 'profile_invalid'
    );
  }
  assert.equal(clientReads, 0);
});

test('save rejeita payload maior que 1 MiB antes de acessar o Supabase', async () => {
  let clientReads = 0;
  const service = createProfileService({getClient: () => { clientReads += 1; return {}; }});
  const oversized = {...profile, notes: 'x'.repeat(1_048_576)};

  await assert.rejects(
    service.save({userId, profile: oversized}),
    error => error.code === 'profile_too_large'
  );
  assert.equal(clientReads, 0);
});

test('erros do Supabase são preservados e serviço ausente produz erro estável', async () => {
  const databaseError = Object.assign(new Error('permission denied'), {code: '42501'});
  const {client} = createSupabaseMock([{data: null, error: databaseError}]);
  const service = createProfileService({getClient: () => client});

  await assert.rejects(service.load(userId), error => error === databaseError);
  await assert.rejects(
    createProfileService({getClient: () => null}).load(userId),
    error => error.code === 'profile_service_unavailable'
  );
});
