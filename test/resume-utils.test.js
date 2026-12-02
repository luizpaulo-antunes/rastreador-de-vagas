import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MAX_RESUME_BATCH_FILES,
  MAX_RESUME_BYTES,
  applyResumeFallbackLanguage,
  buildResumePath,
  createResumeMetadataEntries,
  deriveResumeViewState,
  formatResumeSize,
  hasExplicitResumeLanguage,
  inferResumeLanguage,
  inferResumeMetadata,
  resumeErrorInfo,
  safeResumeFilename,
  shouldMarkUploadAsPrimary,
  sortResumes,
  titleFromFilename,
  updateResumeMetadataEntry,
  validateResumeFile
} from '../resume-utils.js';

function file({name = 'resume.pdf', size = 100, type = 'application/pdf', bytes = [0x25, 0x50, 0x44, 0x46, 0x2d] } = {}) {
  return {
    name,
    size,
    type,
    slice: () => ({arrayBuffer: async () => Uint8Array.from(bytes).buffer})
  };
}

test('aceita PDF real por extensão, MIME e assinatura, inclusive MIME vazio do iOS', async () => {
  assert.equal((await validateResumeFile(file())).isValid, true);
  assert.equal((await validateResumeFile(file({name: 'CV.PDF', type: ''}))).isValid, true);
});

test('rejeita extensão, MIME, arquivo vazio, tamanho e assinatura inválidos', async () => {
  assert.match((await validateResumeFile(file({name: 'resume.pdf.exe'}))).error, /extensão/);
  assert.match((await validateResumeFile(file({type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}))).error, /reconhecido como PDF/);
  assert.match((await validateResumeFile(file({size: 0}))).error, /vazio/);
  assert.match((await validateResumeFile(file({size: MAX_RESUME_BYTES + 1}))).error, /máximo/);
  assert.match((await validateResumeFile(file({bytes: [1, 2, 3, 4, 5]}))).error, /PDF válido/);
});

test('gera título e nome de download seguros sem caminhos', () => {
  assert.equal(titleFromFilename('../../Luiz_Paulo-CV.pdf'), 'Luiz Paulo CV');
  assert.equal(safeResumeFilename('../../CV <final>.PDF'), 'CV -final-.PDF');
  assert.equal(safeResumeFilename(''), 'curriculo.pdf');
});

test('infere idioma e título de cada versão pelo nome do arquivo', () => {
  assert.equal(MAX_RESUME_BATCH_FILES, 5);
  assert.deepEqual(inferResumeMetadata('Luiz_CV_PTBR.pdf', {fallbackLanguage: 'en'}), {
    title: 'Luiz CV PTBR',
    languageCode: 'pt-BR'
  });
  assert.equal(inferResumeLanguage('Resume English.pdf', 'pt-BR'), 'en');
  assert.equal(inferResumeLanguage('Senior_QA_EN.pdf', 'pt-BR'), 'en');
  assert.equal(inferResumeLanguage('Curriculo PT.pdf', 'en'), 'pt-BR');
  assert.equal(inferResumeLanguage('CV Español.pdf', 'en'), 'es');
  assert.equal(inferResumeLanguage('CV ES.pdf', 'pt-BR'), 'es');
});

test('usa idioma selecionado como fallback e o último marcador explícito vence', () => {
  assert.equal(inferResumeLanguage('Senior QA.pdf', 'en'), 'en');
  assert.equal(inferResumeLanguage('Senior QA.pdf', 'es'), 'es');
  assert.equal(inferResumeLanguage('Senior QA.pdf', 'invalid'), 'other');
  assert.equal(inferResumeLanguage('CV PTBR EN.pdf', 'es'), 'en');
  assert.equal(hasExplicitResumeLanguage('CV PTBR EN.pdf'), true);
  assert.equal(hasExplicitResumeLanguage('Senior QA.pdf'), false);
});

test('metadados do batch podem ser corrigidos por arquivo sem perder overrides manuais', () => {
  const files = [
    file({name: 'Curriculo final.pdf'}),
    file({name: 'Resume EN.pdf'})
  ];
  let entries = createResumeMetadataEntries(files, {fallbackLanguage: 'pt-BR'});
  assert.deepEqual(entries.map(({title, languageCode, languageOrigin}) => ({title, languageCode, languageOrigin})), [
    {title: 'Curriculo final', languageCode: 'pt-BR', languageOrigin: 'fallback'},
    {title: 'Resume EN', languageCode: 'en', languageOrigin: 'filename'}
  ]);

  entries = updateResumeMetadataEntry(entries, 0, {title: 'QA Brasil', languageCode: 'en'});
  entries = updateResumeMetadataEntry(entries, 1, {title: 'QA Global', languageCode: 'pt-BR'});
  entries = applyResumeFallbackLanguage(entries, 'es');
  assert.deepEqual(entries.map(({title, languageCode, languageOrigin}) => ({title, languageCode, languageOrigin})), [
    {title: 'QA Brasil', languageCode: 'en', languageOrigin: 'manual'},
    {title: 'QA Global', languageCode: 'pt-BR', languageOrigin: 'manual'}
  ]);
});

test('idioma padrão atualiza somente entradas sem marcador e sem override', () => {
  const entries = applyResumeFallbackLanguage(createResumeMetadataEntries([
    file({name: 'CV final.pdf'}),
    file({name: 'CV EN.pdf'})
  ], {fallbackLanguage: 'pt-BR'}), 'es');
  assert.deepEqual(entries.map(entry => entry.languageCode), ['es', 'en']);
});

test('primeiro upload bem-sucedido vira principal mesmo após falhas anteriores', () => {
  assert.equal(shouldMarkUploadAsPrimary({hasReadyResume: false, successfulUploadCount: 0}), true);
  assert.equal(shouldMarkUploadAsPrimary({hasReadyResume: false, successfulUploadCount: 1}), false);
  assert.equal(shouldMarkUploadAsPrimary({hasReadyResume: true, successfulUploadCount: 0}), false);
});

test('caminho privado usa apenas usuário e currículo', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const resumeId = '22222222-2222-4222-8222-222222222222';
  assert.equal(buildResumePath(userId, resumeId), `${userId}/${resumeId}.pdf`);
  assert.throws(() => buildResumePath('Luiz Paulo', resumeId), /inválidos/);
});

test('formata tamanhos e ordena principal antes das versões recentes', () => {
  assert.equal(formatResumeSize(1024), '1 KB');
  assert.equal(formatResumeSize(1572864), '1,5 MB');
  const sorted = sortResumes([
    {id: 'old', updated_at: '2026-01-01T00:00:00Z'},
    {id: 'new', updated_at: '2026-12-01T00:00:00Z'},
    {id: 'primary', is_primary: true, updated_at: '2025-01-01T00:00:00Z'}
  ]);
  assert.deepEqual(sorted.map(item => item.id), ['primary', 'new', 'old']);
});

test('deriva todos os estados visuais da biblioteca', () => {
  assert.equal(deriveResumeViewState({session: null}), 'signed-out');
  assert.equal(deriveResumeViewState({session: {}, loading: true}), 'loading');
  assert.equal(deriveResumeViewState({session: {}, error: 'falhou', online: false}), 'offline');
  assert.equal(deriveResumeViewState({session: {}, error: 'falhou'}), 'error');
  assert.equal(deriveResumeViewState({session: {}, resumes: []}), 'empty');
  assert.equal(deriveResumeViewState({session: {}, resumes: [{}]}), 'content');
});

test('traduz erros técnicos sem expor mensagens internas', () => {
  assert.equal(resumeErrorInfo({code: 'PGRST205', message: 'internal'}).code, 'setup');
  assert.equal(resumeErrorInfo({code: 'resume_cleanup_required'}).code, 'resume_cleanup_required');
  assert.equal(resumeErrorInfo(new TypeError('Failed to fetch')).code, 'network');
  assert.equal(resumeErrorInfo({status: 403, message: 'secret details'}).code, 'auth');
  assert.equal(resumeErrorInfo({message: 'sensitive internals'}).message, 'Não foi possível concluir a ação com o currículo. Tente novamente.');
});
