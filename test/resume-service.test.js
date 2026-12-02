import assert from 'node:assert/strict';
import test from 'node:test';

import {createResumeService} from '../resume-service.js';

function createSupabaseMock({
  database = [],
  rpc = [],
  upload = [],
  updateFile = [],
  download = [],
  remove = []
} = {}) {
  const queues = {
    database: [...database],
    rpc: [...rpc],
    upload: [...upload],
    updateFile: [...updateFile],
    download: [...download],
    remove: [...remove]
  };
  const calls = {database: [], rpc: [], storage: []};

  function next(queueName, operation) {
    if (!queues[queueName].length) throw new Error(`Resposta ausente para ${operation}.`);
    return queues[queueName].shift();
  }

  function query(table) {
    const response = next('database', `consulta em ${table}`);
    const call = {table, steps: []};
    calls.database.push(call);

    const builder = {
      select(...args) { call.steps.push({method: 'select', args}); return builder; },
      insert(...args) { call.steps.push({method: 'insert', args}); return builder; },
      update(...args) { call.steps.push({method: 'update', args}); return builder; },
      delete(...args) { call.steps.push({method: 'delete', args}); return builder; },
      eq(...args) { call.steps.push({method: 'eq', args}); return builder; },
      order(...args) { call.steps.push({method: 'order', args}); return builder; },
      single() { call.steps.push({method: 'single', args: []}); return Promise.resolve(response); },
      then(onFulfilled, onRejected) { return Promise.resolve(response).then(onFulfilled, onRejected); }
    };
    return builder;
  }

  function storageMethod(bucket, method, queueName, args) {
    calls.storage.push({bucket, method, args});
    return Promise.resolve(next(queueName, `storage.${method}`));
  }

  const client = {
    from: query,
    rpc(name, params) {
      calls.rpc.push({name, params});
      return Promise.resolve(next('rpc', `rpc ${name}`));
    },
    storage: {
      from(bucket) {
        return {
          upload: (...args) => storageMethod(bucket, 'upload', 'upload', args),
          update: (...args) => storageMethod(bucket, 'update', 'updateFile', args),
          download: (...args) => storageMethod(bucket, 'download', 'download', args),
          remove: (...args) => storageMethod(bucket, 'remove', 'remove', args)
        };
      }
    }
  };

  return {client, calls};
}

function step(call, method) {
  return call.steps.find(item => item.method === method);
}

const userId = '11111111-1111-4111-8111-111111111111';
const resumeId = '22222222-2222-4222-8222-222222222222';
const storagePath = `${userId}/${resumeId}.pdf`;
const file = {name: 'Luiz QA Resume.pdf', size: 48_000, type: 'application/pdf'};

test('create reserva metadado sem principal, envia sem cache, marca ready e usa RPC para principal', async () => {
  const metadata = {
    id: resumeId,
    user_id: userId,
    storage_path: storagePath,
    is_primary: false,
    is_ready: false,
    version: 1
  };
  const ready = {...metadata, is_ready: true};
  const primary = {...ready, is_primary: true};
  const {client, calls} = createSupabaseMock({
    database: [
      {data: metadata, error: null},
      {data: ready, error: null}
    ],
    upload: [{data: {path: storagePath}, error: null}],
    rpc: [{data: [primary], error: null}]
  });
  const service = createResumeService({getClient: () => client});

  const result = await service.create({
    userId,
    file,
    title: 'Senior QA',
    languageCode: 'en',
    targetRole: 'Senior QA Automation Engineer',
    isPrimary: true
  });

  assert.deepEqual(result, primary);
  const inserted = step(calls.database[0], 'insert').args[0];
  assert.equal(inserted.user_id, userId);
  assert.equal(Object.hasOwn(inserted, 'is_primary'), false);
  assert.equal(Object.hasOwn(inserted, 'is_ready'), false);

  const uploadCall = calls.storage.find(call => call.method === 'upload');
  assert.equal(uploadCall.bucket, 'user-resumes');
  assert.equal(uploadCall.args[0], storagePath);
  assert.equal(uploadCall.args[1], file);
  assert.deepEqual(uploadCall.args[2], {
    contentType: 'application/pdf',
    cacheControl: '0',
    upsert: false
  });

  const markedReady = step(calls.database[1], 'update').args[0];
  assert.equal(markedReady.is_ready, true);
  assert.equal(Number.isNaN(Date.parse(markedReady.uploaded_at)), false);
  assert.deepEqual(calls.rpc, [{name: 'set_primary_resume', params: {p_resume_id: resumeId}}]);
});

test('create remove o metadado reservado quando o upload falha', async () => {
  const metadata = {
    id: resumeId,
    user_id: userId,
    storage_path: storagePath,
    is_primary: false,
    is_ready: false
  };
  const uploadError = Object.assign(new Error('upload failed'), {code: 'storage_failure'});
  const {client, calls} = createSupabaseMock({
    database: [
      {data: metadata, error: null},
      {data: null, error: null}
    ],
    upload: [{data: null, error: uploadError}]
  });
  const service = createResumeService({getClient: () => client});

  await assert.rejects(
    service.create({userId, file, title: 'Senior QA', languageCode: 'en', isPrimary: true}),
    error => error === uploadError
  );

  assert.equal(calls.database.length, 2);
  assert.ok(step(calls.database[1], 'delete'));
  assert.deepEqual(
    calls.database[1].steps.filter(item => item.method === 'eq').map(item => item.args),
    [['id', resumeId], ['user_id', userId]]
  );
  assert.equal(calls.storage.some(call => call.method === 'remove'), false);
  assert.equal(calls.rpc.length, 0);
});

test('create preserva o metadado reparável quando a limpeza do arquivo falha', async () => {
  const metadata = {
    id: resumeId,
    user_id: userId,
    storage_path: storagePath,
    is_primary: false,
    is_ready: false
  };
  const readyError = Object.assign(new Error('ready update failed'), {code: 'database_failure'});
  const cleanupError = Object.assign(new Error('remove failed'), {code: 'storage_failure'});
  const {client, calls} = createSupabaseMock({
    database: [
      {data: metadata, error: null},
      {data: null, error: readyError}
    ],
    upload: [{data: {path: storagePath}, error: null}],
    remove: [{data: null, error: cleanupError}]
  });
  const service = createResumeService({getClient: () => client});

  await assert.rejects(
    service.create({userId, file, title: 'Senior QA', languageCode: 'en'}),
    error => error.code === 'resume_cleanup_required'
      && error.cause === readyError
      && error.cleanupCause === cleanupError
  );

  assert.equal(calls.database.length, 2);
  assert.equal(calls.database.some(call => step(call, 'delete')), false);
  assert.deepEqual(calls.storage.map(call => call.method), ['upload', 'remove']);
});

test('list mantém uploads incompletos visíveis para permitir reparo', async () => {
  const pending = {id: resumeId, user_id: userId, is_ready: false};
  const {client, calls} = createSupabaseMock({database: [{data: [pending], error: null}]});
  const service = createResumeService({getClient: () => client});

  assert.deepEqual(await service.list(userId), [pending]);
  const readyFilter = calls.database[0].steps.find(item => item.method === 'eq' && item.args[0] === 'is_ready');
  assert.equal(readyFilter, undefined);
});

test('replace desativa cache e incrementa a versão nos metadados', async () => {
  const resume = {id: resumeId, storage_path: storagePath, version: 4};
  const updated = {
    ...resume,
    user_id: userId,
    original_file_name: file.name,
    size_bytes: file.size,
    version: 5
  };
  const {client, calls} = createSupabaseMock({
    database: [{data: updated, error: null}],
    updateFile: [{data: {path: storagePath}, error: null}]
  });
  const service = createResumeService({getClient: () => client});

  const result = await service.replace({userId, resume, file});

  assert.deepEqual(result, updated);
  const storageUpdate = calls.storage.find(call => call.method === 'update');
  assert.deepEqual(storageUpdate.args, [
    storagePath,
    file,
    {contentType: 'application/pdf', cacheControl: '0'}
  ]);
  const metadataUpdate = step(calls.database[0], 'update').args[0];
  assert.equal(metadataUpdate.version, 5);
  assert.equal(metadataUpdate.original_file_name, file.name);
  assert.equal(metadataUpdate.size_bytes, file.size);
});

test('setPrimary delega a troca atômica somente ao RPC', async () => {
  const primary = {id: resumeId, user_id: userId, is_primary: true};
  const {client, calls} = createSupabaseMock({
    rpc: [{data: [primary], error: null}]
  });
  const service = createResumeService({getClient: () => client});

  const result = await service.setPrimary({userId, resumeId});

  assert.deepEqual(result, primary);
  assert.deepEqual(calls.rpc, [{name: 'set_primary_resume', params: {p_resume_id: resumeId}}]);
  assert.equal(calls.database.length, 0);
  assert.equal(calls.storage.length, 0);
});

test('download retorna o blob privado e remove apaga arquivo antes dos metadados', async () => {
  const blob = {kind: 'private-pdf'};
  const resume = {id: resumeId, storage_path: storagePath};
  const {client, calls} = createSupabaseMock({
    database: [{data: null, error: null}],
    download: [{data: blob, error: null}],
    remove: [{data: [{name: storagePath}], error: null}]
  });
  const service = createResumeService({getClient: () => client});

  assert.equal(await service.download(resume), blob);
  await service.remove({userId, resume});

  assert.deepEqual(
    calls.storage.map(call => ({bucket: call.bucket, method: call.method, args: call.args})),
    [
      {bucket: 'user-resumes', method: 'download', args: [storagePath]},
      {bucket: 'user-resumes', method: 'remove', args: [[storagePath]]}
    ]
  );
  assert.ok(step(calls.database[0], 'delete'));
  assert.deepEqual(
    calls.database[0].steps.filter(item => item.method === 'eq').map(item => item.args),
    [['id', resumeId], ['user_id', userId]]
  );
});

test('remove conclui a limpeza dos metadados quando o PDF já não existe no Storage', async () => {
  const resume = {id: resumeId, storage_path: storagePath};
  const missingFile = Object.assign(new Error('Object not found'), {status: 404, code: 'not_found'});
  const {client, calls} = createSupabaseMock({
    database: [{data: null, error: null}],
    remove: [{data: null, error: missingFile}]
  });
  const service = createResumeService({getClient: () => client});

  await service.remove({userId, resume});

  assert.ok(step(calls.database[0], 'delete'));
  assert.deepEqual(
    calls.database[0].steps.filter(item => item.method === 'eq').map(item => item.args),
    [['id', resumeId], ['user_id', userId]]
  );
});
