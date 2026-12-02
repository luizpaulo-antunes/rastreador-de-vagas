import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const schemaSql = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function policyBlock(name) {
  const match = schemaSql.match(new RegExp(`create policy ["']${escapeRegExp(name)}["'][\\s\\S]*?;`, 'i'));
  assert.ok(match, `Policy "${name}" não encontrada.`);
  return match[0];
}

test('schema cria exatamente um perfil-mestre por usuário com exclusão em cascata', () => {
  assert.match(schemaSql, /create table if not exists public\.user_profiles\s*\(/i);
  assert.match(schemaSql, /user_id uuid primary key references auth\.users\(id\) on delete cascade/i);
  assert.match(schemaSql, /profile_schema_version smallint not null/i);
  assert.match(schemaSql, /source_type text not null/i);
  assert.match(schemaSql, /source_metadata jsonb not null default '\{\}'::jsonb/i);
  assert.match(schemaSql, /profile_data jsonb not null/i);
  assert.match(schemaSql, /created_at timestamptz not null default now\(\)/i);
  assert.match(schemaSql, /updated_at timestamptz not null default now\(\)/i);
});

test('schema valida objeto, versão, catálogo, fonte e limites de tamanho', () => {
  assert.match(schemaSql, /user_profiles_profile_object[\s\S]*?jsonb_typeof\(profile_data\) = 'object'/i);
  assert.match(schemaSql, /user_profiles_profile_size[\s\S]*?octet_length\(profile_data::text\) <= 1048576/i);
  assert.match(schemaSql, /user_profiles_metadata_object[\s\S]*?jsonb_typeof\(source_metadata\) = 'object'/i);
  assert.match(schemaSql, /user_profiles_metadata_size[\s\S]*?octet_length\(source_metadata::text\) <= 32768/i);
  assert.match(schemaSql, /user_profiles_schema_matches_payload[\s\S]*?profile_data -> 'schemaVersion'/i);
  assert.match(schemaSql, /user_profiles_source_matches_payload[\s\S]*?profile_data ->> 'source' = source_type/i);
  assert.match(schemaSql, /user_profiles_skill_catalog_array[\s\S]*?jsonb_typeof\(profile_data -> 'skillCatalog'\) = 'array'/i);
  assert.match(schemaSql, /jsonb_array_length\(profile_data -> 'skillCatalog'\) <= 500/i);
});

test('RLS de perfis permite somente CRUD da própria conta autenticada', () => {
  assert.match(schemaSql, /alter table public\.user_profiles enable row level security;/i);
  assert.match(schemaSql, /revoke all on table public\.user_profiles from anon;/i);
  assert.match(schemaSql, /revoke all on table public\.user_profiles from authenticated;/i);

  const policies = [
    ['Users read own profile', 'select', 'using'],
    ['Users create own profile', 'insert', 'with check'],
    ['Users update own profile', 'update', 'using'],
    ['Users delete own profile', 'delete', 'using'],
  ];
  for (const [name, operation, guard] of policies) {
    const block = policyBlock(name);
    assert.match(block, new RegExp(`for ${operation} to authenticated`, 'i'));
    assert.match(block, new RegExp(escapeRegExp(guard), 'i'));
    assert.match(block, /auth\.uid\(\)/i);
    assert.match(block, /user_id/i);
  }
  assert.match(policyBlock('Users update own profile'), /with check\s*\([^;]*auth\.uid\(\)[^;]*user_id[^;]*\)/i);
});

test('grants não permitem alterar timestamps e trigger controla updated_at', () => {
  assert.match(schemaSql, /grant select, delete on table public\.user_profiles to authenticated;/i);
  assert.match(
    schemaSql,
    /grant insert \(user_id, profile_schema_version, source_type, source_metadata, profile_data\)\s+on public\.user_profiles to authenticated;/i
  );
  assert.match(
    schemaSql,
    /grant update \(user_id, profile_schema_version, source_type, source_metadata, profile_data\)\s+on public\.user_profiles to authenticated;/i
  );
  assert.match(schemaSql, /create or replace function public\.touch_user_profiles_updated_at\(\)[\s\S]*?new\.updated_at = pg_catalog\.now\(\)/i);
  assert.match(schemaSql, /create trigger touch_user_profiles_updated_at[\s\S]*?before update on public\.user_profiles/i);
});

test('schema não inclui perfil pessoal ou seed na tabela privada', () => {
  const profileSection = schemaSql.slice(schemaSql.indexOf('create table if not exists public.user_profiles'));
  assert.doesNotMatch(profileSection, /insert into public\.user_profiles/i);
  assert.doesNotMatch(profileSection, /@[a-z0-9.-]+\.[a-z]{2,}/i);
});
