import assert from 'node:assert/strict';
import test from 'node:test';

import {createUserStorage, userStorageKeys} from '../user-storage.js';

class MemoryStorage {
  constructor(entries = {}) { this.values = new Map(Object.entries(entries)); }
  getItem(key) { return this.values.has(key) ? this.values.get(key) : null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
}

const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';

test('migra dados v2 para o espaço anônimo e os transfere no primeiro login', () => {
  const storage = new MemoryStorage({
    'minhasVagas.records.v2': JSON.stringify([{id: 'job-1', company: 'A'}]),
    'minhasVagas.outbox.v2': JSON.stringify([{id: 'job-1', op: 'upsert'}])
  });
  const manager = createUserStorage({storage});
  assert.equal(manager.snapshot().records[0].company, 'A');
  const signedIn = manager.switchUser(userA);
  assert.equal(signedIn.records.length, 1);
  assert.equal(signedIn.outbox.length, 1);
  manager.switchUser(null);
  assert.deepEqual(manager.snapshot(), {records: [], outbox: [], analysisDraft: {}});
  assert.equal(storage.getItem('minhasVagas.records.v2'), null);
});

test('mantém vagas e fila isoladas entre duas contas no mesmo navegador', () => {
  const storage = new MemoryStorage();
  const manager = createUserStorage({storage});
  manager.switchUser(userA);
  manager.saveRecords([{id: 'a', company: 'Conta A'}]);
  manager.saveOutbox([{id: 'a', op: 'upsert'}]);
  manager.switchUser(null);
  manager.switchUser(userB);
  assert.deepEqual(manager.snapshot(), {records: [], outbox: [], analysisDraft: {}});
  manager.saveRecords([{id: 'b', company: 'Conta B'}]);
  manager.switchUser(userA);
  assert.deepEqual(manager.snapshot().records.map(item => item.company), ['Conta A']);
  assert.deepEqual(manager.snapshot().outbox.map(item => item.id), ['a']);
});

test('dados criados no modo local são assumidos somente pela conta que entrar', () => {
  const storage = new MemoryStorage();
  const manager = createUserStorage({storage});
  manager.saveRecords([{id: 'local', company: 'Local', updatedAt: '2026-12-01T00:00:00Z'}]);
  assert.equal(manager.switchUser(userA).records[0].company, 'Local');
  manager.switchUser(null);
  manager.switchUser(userB);
  assert.equal(manager.snapshot().records.length, 0);
});

test('rascunho da análise também fica isolado por conta', () => {
  const storage = new MemoryStorage();
  const manager = createUserStorage({storage});
  manager.saveAnalysisDraft({title: 'Vaga A', description: 'Privado A'});
  assert.equal(manager.switchUser(userA).analysisDraft.description, 'Privado A');
  manager.saveAnalysisDraft({title: 'Vaga A2', description: 'Atualizado A'});
  manager.switchUser(null);
  manager.switchUser(userB);
  assert.deepEqual(manager.snapshot().analysisDraft, {});
  manager.switchUser(userA);
  assert.equal(manager.snapshot().analysisDraft.description, 'Atualizado A');
});

test('usa chaves previsíveis sem compartilhar o namespace', () => {
  assert.deepEqual(userStorageKeys(null), {
    records: 'minhasVagas.records.v3.anonymous',
    outbox: 'minhasVagas.outbox.v3.anonymous',
    analysisDraft: 'minhasVagas.analysisDraft.v2.anonymous'
  });
  assert.notEqual(userStorageKeys(userA).records, userStorageKeys(userB).records);
});
