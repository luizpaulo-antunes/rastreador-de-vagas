import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const readProjectFile = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

const indexHtml = readProjectFile('index.html');
const appSource = readProjectFile('app.js');
const resumeLibrarySource = readProjectFile('resume-library.js');
const serviceWorkerSource = readProjectFile('sw.js');
const schemaSql = readProjectFile('schema.sql');

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function openingTag(source, id) {
  const match = source.match(new RegExp(`<[^>]*\\bid=["']${escapeRegExp(id)}["'][^>]*>`, 'i'));
  assert.ok(match, `Elemento #${id} não encontrado`);
  return match[0];
}

function attributeValue(tag, attribute) {
  const match = tag.match(new RegExp(`\\b${escapeRegExp(attribute)}=["']([^"']*)["']`, 'i'));
  return match?.[1] ?? null;
}

function assertAttribute(tag, attribute, expected) {
  assert.equal(attributeValue(tag, attribute), expected, `${attribute} deveria ser "${expected}" em ${tag}`);
}

function policyBlock(name) {
  const match = schemaSql.match(new RegExp(`create policy ["']${escapeRegExp(name)}["'][\\s\\S]*?;`, 'i'));
  assert.ok(match, `Policy "${name}" não encontrada`);
  return match[0];
}

test('biblioteca de currículos expõe estados, controles e semântica acessível', () => {
  const requiredIds = [
    'resumeDialog',
    'resumeDialogTitle',
    'resumeOnboardingIntro',
    'resumeOnboardingAccountBtn',
    'resumeStatus',
    'resumeSignedOutState',
    'resumeSignInBtn',
    'resumeLoadingState',
    'resumeErrorState',
    'resumeErrorMessage',
    'resumeRetryBtn',
    'resumeLibraryState',
    'resumeOfflineNotice',
    'addResumeBtn',
    'resumeUploadForm',
    'resumeUploadFile',
    'resumeSelectedFile',
    'resumeSelectedFiles',
    'resumeFileError',
    'resumeTitle',
    'resumeLanguage',
    'resumeTargetRole',
    'resumeCancelUploadBtn',
    'resumeUploadSubmit',
    'resumeUploadProgress',
    'resumeActionError',
    'resumeEmptyState',
    'personalResumeList',
    'resumeReplaceFile'
  ];

  for (const id of requiredIds) openingTag(indexHtml, id);

  assertAttribute(openingTag(indexHtml, 'resumeDialog'), 'aria-labelledby', 'resumeDialogTitle');

  const status = openingTag(indexHtml, 'resumeStatus');
  assertAttribute(status, 'role', 'status');
  assertAttribute(status, 'aria-live', 'polite');
  assertAttribute(status, 'aria-atomic', 'true');

  const loading = openingTag(indexHtml, 'resumeLoadingState');
  assertAttribute(loading, 'role', 'status');
  assertAttribute(loading, 'aria-live', 'polite');

  const library = openingTag(indexHtml, 'resumeLibraryState');
  assertAttribute(library, 'aria-busy', 'false');

  const actionError = openingTag(indexHtml, 'resumeActionError');
  assertAttribute(actionError, 'role', 'alert');
  assertAttribute(actionError, 'aria-live', 'assertive');
  assertAttribute(actionError, 'aria-atomic', 'true');

  const uploadProgress = openingTag(indexHtml, 'resumeUploadProgress');
  assertAttribute(uploadProgress, 'role', 'status');
  assertAttribute(uploadProgress, 'aria-live', 'polite');
  assertAttribute(uploadProgress, 'aria-atomic', 'true');

  const selectedFiles = openingTag(indexHtml, 'resumeSelectedFiles');
  assertAttribute(selectedFiles, 'aria-label', 'Arquivos selecionados');
});

test('seletores de arquivo aceitam somente PDF e relacionam ajuda e erro', () => {
  for (const id of ['resumeUploadFile', 'resumeReplaceFile']) {
    const input = openingTag(indexHtml, id);
    assertAttribute(input, 'type', 'file');
    const acceptedTypes = new Set((attributeValue(input, 'accept') || '').split(',').map(value => value.trim()));
    assert.deepEqual(acceptedTypes, new Set(['application/pdf', '.pdf']));
  }

  assertAttribute(
    openingTag(indexHtml, 'resumeUploadFile'),
    'aria-describedby',
    'resumeSelectedFile resumeSelectedFiles resumeFileError'
  );
  assert.equal(/\bmultiple\b/i.test(openingTag(indexHtml, 'resumeUploadFile')), true, 'upload deve aceitar PT e EN juntos');
  assert.match(openingTag(indexHtml, 'resumeUploadFile'), /\bmultiple(?:\s|>|=)/i);
  assert.doesNotMatch(openingTag(indexHtml, 'resumeReplaceFile'), /\bmultiple(?:\s|>|=)/i);
});

test('batch permite revisar título e idioma por arquivo e preserva escolha manual', () => {
  assert.match(resumeLibrarySource, /data(?:set)?\.resumeMetadataField\s*=\s*['"]title['"]/);
  assert.match(resumeLibrarySource, /data(?:set)?\.resumeMetadataField\s*=\s*['"]languageCode['"]/);
  assert.match(resumeLibrarySource, /updateResumeMetadataEntry\(uploadMetadataEntries/);
  assert.match(resumeLibrarySource, /handleDefaultLanguageChange/);
  assert.doesNotMatch(resumeLibrarySource, /resumeLanguage['"]?\)\.addEventListener\(['"]change['"],\s*renderSelectedFiles/);
  assert.match(indexHtml, /revise o nome e o idioma de cada versão/i);
});

test('primeiro upload concluído é promovido com base nos sucessos, não na posição do arquivo', () => {
  assert.match(resumeLibrarySource, /shouldMarkUploadAsPrimary\(\{[\s\S]*?successfulUploadCount:\s*uploaded\.length[\s\S]*?\}\)/);
  assert.doesNotMatch(resumeLibrarySource, /isPrimary:\s*!hasReadyResume\s*&&\s*index\s*===\s*0/);
});

test('substituição atualiza o perfil antes de publicar o novo inventário', () => {
  const block = resumeLibrarySource.match(/async function replaceResume[\s\S]*?async function downloadResume/)?.[0] || '';
  const profileReadyIndex = block.indexOf('await onProfileReady');
  const notifyIndex = block.indexOf('notifyResumeOptions()');
  assert.ok(profileReadyIndex >= 0, 'replace deve atualizar o perfil');
  assert.ok(notifyIndex > profileReadyIndex, 'replace só deve notificar a biblioteca após atualizar o perfil');
});

test('HTML e service worker não publicam nem armazenam currículos pessoais estáticos', () => {
  for (const [name, source] of [['index.html', indexHtml], ['sw.js', serviceWorkerSource]]) {
    assert.doesNotMatch(source, /Luiz_Paulo_Antunes/i, `${name} ainda referencia um currículo pessoal`);
    assert.doesNotMatch(source, /(?:^|["'`])(?:\.\/)?resumes\//im, `${name} ainda referencia a pasta pública resumes/`);
  }
  assert.doesNotMatch(indexHtml, /\b(?:href|src)=["'][^"']*\.pdf(?:[?#][^"']*)?["']/i, 'index.html ainda publica um PDF estático');
  assert.doesNotMatch(serviceWorkerSource, /["'`]\.?\/?[^"'`]*\.pdf(?:[?#][^"'`]*)?["'`]/i, 'sw.js ainda armazena um PDF estático');
});

test('cada conta usa somente o perfil criado do próprio currículo', () => {
  openingTag(indexHtml, 'profileUnavailableState');
  openingTag(indexHtml, 'profileUnavailableMessage');
  openingTag(indexHtml, 'profileSignInBtn');
  assert.match(indexHtml, /data-profile-content/i);
  assert.doesNotMatch(appSource, /function canUseLegacyProfile\(\)/);
  assert.doesNotMatch(appSource, /legacyProfileSnapshot/);
  assert.match(appSource, /function activeProfile\(\) \{[\s\S]*?return userProfile;/);
  assert.match(appSource, /analyzeJobDescription\(description, \{profile, title\}\)/);
  assert.match(appSource, /buildUserProfileFromResumeText/);
  assert.match(appSource, /upsertResumeProfile\(userProfile/);
  assert.match(appSource, /profileService\.save\(\{userId, profile:/);
  assert.doesNotMatch(appSource, /resume\?\.is_primary[\s\S]{0,100}return false/);
  assert.doesNotMatch(appSource, /currentPrimaryResume/);
  assert.match(appSource, /profileCloudStatus === 'loading'/);
});

test('app shell offline inclui os recursos versionados usados pelo app e pelo balanço', () => {
  assert.match(serviceWorkerSource, /const CACHE_NAME = ["']minhas-vagas-v20["'];/);

  for (const asset of [
    './styles.css?v=20',
    './app.js?v=20',
    './profile-data.js?v=18',
    './auth-utils.js?v=18',
    './job-metrics.js?v=20',
    './job-email.js?v=20',
    './job-pipeline.js?v=19',
    './job-results.js?v=19',
    './resume-utils.js?v=18',
    './resume-service.js?v=18',
    './resume-library.js?v=18',
    './profile-service.js?v=18',
    './user-storage.js?v=18',
    './resume-pdf.js?v=18',
    './user-profile.js?v=18',
    './account-isolation.js?v=18',
    './cover-letter.js?v=18'
  ]) {
    assert.ok(serviceWorkerSource.includes(`'${asset}'`), `${asset} não está no app shell`);
  }

  for (const modulePath of [
    './profile-data.js?v=18',
    './auth-utils.js?v=18',
    './job-metrics.js?v=20',
    './job-email.js?v=20',
    './job-pipeline.js?v=19',
    './job-results.js?v=19',
    './resume-service.js?v=18',
    './resume-library.js?v=18',
    './profile-service.js?v=18',
    './user-storage.js?v=18',
    './resume-pdf.js?v=18',
    './user-profile.js?v=18',
    './account-isolation.js?v=18',
    './cover-letter.js?v=18'
  ]) {
    assert.ok(appSource.includes(`from '${modulePath}'`), `${modulePath} não está importado pelo app`);
  }

  assert.ok(indexHtml.includes('styles.css?v=20'));
  assert.ok(indexHtml.includes('app.js?v=20'));
  assert.doesNotMatch(`${indexHtml}\n${appSource}\n${serviceWorkerSource}`, /\?v=[0-9]\b/);
});

test('schema cria tabela privada de currículos com RLS por usuário', () => {
  assert.match(schemaSql, /create table if not exists public\.user_resumes\s*\(/i);
  assert.match(schemaSql, /user_id uuid not null references auth\.users\(id\) on delete cascade/i);
  assert.match(schemaSql, /storage_path text generated always as \(user_id::text \|\| '\/' \|\| id::text \|\| '\.pdf'\) stored/i);
  assert.match(schemaSql, /alter table public\.user_resumes enable row level security;/i);
  assert.match(schemaSql, /revoke all on table public\.user_resumes from anon;/i);
  assert.match(schemaSql, /grant select, delete on table public\.user_resumes to authenticated;/i);
  assert.match(schemaSql, /grant insert \(user_id, title, original_file_name,[\s\S]*?\)\s+on public\.user_resumes to authenticated;/i);
  assert.match(schemaSql, /grant update \(title, original_file_name,[\s\S]*?\)\s+on public\.user_resumes to authenticated;/i);
  assert.match(schemaSql, /user_resumes_primary_is_ready check \(not is_primary or is_ready\)/i);
  assert.match(schemaSql, /create or replace function public\.set_primary_resume\(p_resume_id uuid\)[\s\S]*?security definer/i);

  const policies = [
    ['Users read own resumes', 'select', 'using'],
    ['Users create own resumes', 'insert', 'with check'],
    ['Users update own resumes', 'update', 'using'],
    ['Users delete own resumes', 'delete', 'using']
  ];

  for (const [name, operation, guard] of policies) {
    const block = policyBlock(name);
    assert.match(block, new RegExp(`for ${operation} to authenticated`, 'i'));
    assert.match(block, new RegExp(escapeRegExp(guard), 'i'));
    assert.match(block, /auth\.uid\(\)/i);
    assert.match(block, /user_id/i);
  }

  assert.match(policyBlock('Users update own resumes'), /with check\s*\([^;]*auth\.uid\(\)[^;]*user_id[^;]*\)/i);
});

test('schema cria bucket PDF privado e policies de Storage isoladas por pasta do usuário', () => {
  assert.match(
    schemaSql,
    /insert into storage\.buckets\s*\(id, name, public, file_size_limit, allowed_mime_types\)\s*values\s*\('user-resumes', 'user-resumes', false, 5242880, array\['application\/pdf'\]::text\[\]\)/i
  );
  assert.match(schemaSql, /on conflict \(id\) do update set\s+public = false,/i);

  const policies = [
    ['Users upload own resume PDFs', 'insert', 'with check'],
    ['Users download own resume PDFs', 'select', 'using'],
    ['Users replace own resume PDFs', 'update', 'using'],
    ['Users delete own resume PDFs', 'delete', 'using']
  ];

  for (const [name, operation, guard] of policies) {
    const block = policyBlock(name);
    assert.match(block, new RegExp(`for ${operation} to authenticated`, 'i'));
    assert.match(block, new RegExp(escapeRegExp(guard), 'i'));
    assert.match(block, /bucket_id = 'user-resumes'/i);
    assert.match(block, /storage\.foldername\(name\)\)\[1\] = \(select auth\.uid\(\)::text\)/i);
  }

  for (const name of ['Users upload own resume PDFs', 'Users download own resume PDFs']) {
    const block = policyBlock(name);
    assert.match(block, /public\.user_resumes/i);
    assert.match(block, /resume\.user_id = \(select auth\.uid\(\)\)/i);
    assert.match(block, /resume\.storage_path = name/i);
  }

  assert.match(policyBlock('Users replace own resume PDFs'), /with check[\s\S]*public\.user_resumes/i);
  assert.match(policyBlock('Users replace own resume PDFs'), /lower\(storage\.extension\(name\)\) = 'pdf'/i);
  assert.match(policyBlock('Users delete own resume PDFs'), /owner_id = \(select auth\.uid\(\)::text\)/i);
  assert.match(schemaSql, /create or replace function public\.user_resume_storage_quota_available\(\)[\s\S]*?from storage\.objects[\s\S]*?owner_id = \(select auth\.uid\(\)::text\)/i);
  assert.match(policyBlock('Users upload own resume PDFs'), /public\.user_resume_storage_quota_available\(\)/i);
});
