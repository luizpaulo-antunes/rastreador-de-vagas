const PROFILE_FIELDS = 'user_id,profile_schema_version,source_type,source_metadata,profile_data,created_at,updated_at';
const MAX_PROFILE_BYTES = 1_048_576;
const MAX_SOURCE_METADATA_BYTES = 32_768;
const MAX_SKILLS = 500;
const MAX_PROFILE_SOURCES = 100;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function profileError(message, code, cause) {
  const error = new Error(message);
  error.code = code;
  if (cause) error.cause = cause;
  return error;
}

function requireUserId(userId) {
  const normalized = String(userId || '').trim();
  if (!UUID_PATTERN.test(normalized)) {
    throw profileError('A valid user id is required', 'profile_user_required');
  }
  return normalized;
}

function requireClient(getClient) {
  const client = getClient?.();
  if (!client) {
    throw profileError('Profile service unavailable', 'profile_service_unavailable');
  }
  return client;
}

function byteLength(value) {
  return new TextEncoder().encode(value).byteLength;
}

function jsonClone(value, invalidCode = 'profile_invalid') {
  try {
    const serialized = JSON.stringify(value);
    if (!serialized) throw new TypeError('Empty JSON value');
    return {serialized, value: JSON.parse(serialized)};
  } catch (cause) {
    throw profileError('Profile must be valid JSON', invalidCode, cause);
  }
}

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function validatedProfile(profile) {
  if (!isObject(profile)) {
    throw profileError('Profile must be an object', 'profile_invalid');
  }

  const cloned = jsonClone(profile);
  if (byteLength(cloned.serialized) > MAX_PROFILE_BYTES) {
    throw profileError('Profile exceeds the 1 MiB limit', 'profile_too_large');
  }

  const value = cloned.value;
  if (!Number.isInteger(value.schemaVersion)
    || value.schemaVersion < 1
    || value.schemaVersion > 100) {
    throw profileError('Profile schema version is invalid', 'profile_invalid');
  }

  if (typeof value.source !== 'string'
    || !value.source.trim()
    || value.source.trim().length > 64) {
    throw profileError('Profile source is invalid', 'profile_invalid');
  }
  value.source = value.source.trim();

  if (!Array.isArray(value.skillCatalog) || value.skillCatalog.length > MAX_SKILLS) {
    throw profileError('Profile skill catalog is invalid', 'profile_invalid');
  }
  for (const skill of value.skillCatalog) {
    if (!isObject(skill)
      || typeof skill.id !== 'string'
      || !skill.id.trim()
      || skill.id.length > 120) {
      throw profileError('Profile contains an invalid skill', 'profile_invalid');
    }
  }
  if (value.sources !== undefined) {
    if (!Array.isArray(value.sources) || value.sources.length > MAX_PROFILE_SOURCES) {
      throw profileError('Profile sources are invalid', 'profile_invalid');
    }
    for (const source of value.sources) {
      if (!isObject(source) || typeof source.id !== 'string' || !source.id.trim()) {
        throw profileError('Profile contains an invalid source', 'profile_invalid');
      }
    }
  }

  return value;
}

function sourceMetadata(profile) {
  const metadata = {source: profile.source};
  if (typeof profile.generatedAt === 'string' && !Number.isNaN(Date.parse(profile.generatedAt))) {
    metadata.generatedAt = profile.generatedAt;
  }
  if (isObject(profile.sourceResume)) {
    const resume = {};
    if (UUID_PATTERN.test(String(profile.sourceResume.id || ''))) resume.id = profile.sourceResume.id;
    const version = Number(profile.sourceResume.version);
    if (Number.isInteger(version) && version > 0) resume.version = version;
    for (const [key, limit] of [['title', 120], ['languageCode', 16], ['targetRole', 160]]) {
      const value = profile.sourceResume[key];
      if (typeof value === 'string' && value.trim()) resume[key] = value.trim().slice(0, limit);
    }
    if (Object.keys(resume).length) metadata.resume = resume;
  }
  if (Array.isArray(profile.sources)) {
    metadata.sourceCount = profile.sources.length;
    metadata.resumeCount = profile.sources.filter(source => source?.kind === 'resume').length;
  }

  const cloned = jsonClone(metadata, 'profile_source_invalid');
  if (byteLength(cloned.serialized) > MAX_SOURCE_METADATA_BYTES) {
    throw profileError('Profile source metadata exceeds the limit', 'profile_source_too_large');
  }
  return cloned.value;
}

function savedProfile(data) {
  if (!data || !isObject(data.profile_data)) {
    throw profileError('Profile was not saved', 'profile_not_saved');
  }
  return data.profile_data;
}

export function createProfileService({getClient}) {
  return {
    async load(userId) {
      const scopedUserId = requireUserId(userId);
      const client = requireClient(getClient);
      const {data, error} = await client
        .from('user_profiles')
        .select(PROFILE_FIELDS)
        .eq('user_id', scopedUserId)
        .maybeSingle();
      if (error) throw error;
      return data?.profile_data || null;
    },

    async save({userId, profile}) {
      const scopedUserId = requireUserId(userId);
      const normalizedProfile = validatedProfile(profile);
      const metadata = sourceMetadata(normalizedProfile);
      const client = requireClient(getClient);
      const {data, error} = await client
        .from('user_profiles')
        .upsert({
          user_id: scopedUserId,
          profile_schema_version: normalizedProfile.schemaVersion,
          source_type: normalizedProfile.source,
          source_metadata: metadata,
          profile_data: normalizedProfile,
        }, {onConflict: 'user_id'})
        .select(PROFILE_FIELDS)
        .single();
      if (error) throw error;
      return savedProfile(data);
    },

    async clear(userId) {
      const scopedUserId = requireUserId(userId);
      const client = requireClient(getClient);
      const {error} = await client
        .from('user_profiles')
        .delete()
        .eq('user_id', scopedUserId);
      if (error) throw error;
    },
  };
}
