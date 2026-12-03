import {RESUME_BUCKET} from './resume-utils.js?v=17';

const RESUME_FIELDS = 'id,user_id,title,original_file_name,language_code,target_role,storage_path,mime_type,size_bytes,version,is_primary,is_ready,uploaded_at,created_at,updated_at';

function requireClient(getClient) {
  const client = getClient?.();
  if (!client) {
    const error = new Error('Resume service unavailable');
    error.code = 'resume_service_unavailable';
    throw error;
  }
  return client;
}

async function deleteMetadata(client, userId, resumeId) {
  const {error} = await client.from('user_resumes').delete().eq('id', resumeId).eq('user_id', userId);
  if (error) throw error;
}

function cleanupRequired(originalError, cleanupError) {
  const wrapped = new Error('Resume cleanup required');
  wrapped.code = 'resume_cleanup_required';
  wrapped.cause = originalError;
  wrapped.cleanupCause = cleanupError;
  return wrapped;
}

function isMissingStorageObject(error) {
  const status = Number(error?.status || error?.statusCode || 0);
  const code = String(error?.code || '').toLowerCase();
  const message = String(error?.message || '').toLowerCase();
  return status === 404 || code === 'not_found' || message.includes('object not found');
}

async function setPrimaryResume(client, resumeId) {
  const {data, error} = await client.rpc('set_primary_resume', {p_resume_id: resumeId});
  if (error) throw error;
  const resume = Array.isArray(data) ? data[0] : data;
  if (!resume) {
    const missing = new Error('Resume not found');
    missing.code = 'resume_not_found';
    throw missing;
  }
  return resume;
}

export function createResumeService({getClient}) {
  return {
    async list(userId) {
      const client = requireClient(getClient);
      const {data, error} = await client
        .from('user_resumes')
        .select(RESUME_FIELDS)
        .eq('user_id', userId)
        .order('is_primary', {ascending: false})
        .order('updated_at', {ascending: false});
      if (error) throw error;
      return data || [];
    },

    async create({userId, file, title, languageCode, targetRole, isPrimary = false}) {
      const client = requireClient(getClient);
      const {data: metadata, error: metadataError} = await client
        .from('user_resumes')
        .insert({
          user_id: userId,
          title,
          original_file_name: file.name,
          language_code: languageCode,
          target_role: targetRole || null,
          mime_type: 'application/pdf',
          size_bytes: file.size
        })
        .select(RESUME_FIELDS)
        .single();
      if (metadataError) throw metadataError;

      let uploaded = false;
      try {
        const {error: uploadError} = await client.storage
          .from(RESUME_BUCKET)
          .upload(metadata.storage_path, file, {contentType: 'application/pdf', cacheControl: '0', upsert: false});
        if (uploadError) throw uploadError;
        uploaded = true;
        const now = new Date().toISOString();
        const {data: ready, error: readyError} = await client
          .from('user_resumes')
          .update({is_ready: true, uploaded_at: now})
          .eq('id', metadata.id)
          .eq('user_id', userId)
          .select(RESUME_FIELDS)
          .single();
        if (readyError) throw readyError;
        return isPrimary ? await setPrimaryResume(client, ready.id) : ready;
      } catch (error) {
        if (uploaded) {
          const {error: cleanupError} = await client.storage.from(RESUME_BUCKET).remove([metadata.storage_path]);
          if (cleanupError) throw cleanupRequired(error, cleanupError);
        }
        try {
          await deleteMetadata(client, userId, metadata.id);
        } catch (cleanupError) {
          throw cleanupRequired(error, cleanupError);
        }
        throw error;
      }
    },

    async replace({userId, resume, file}) {
      const client = requireClient(getClient);
      const {error: uploadError} = await client.storage
        .from(RESUME_BUCKET)
        .update(resume.storage_path, file, {contentType: 'application/pdf', cacheControl: '0'});
      if (uploadError) throw uploadError;
      const now = new Date().toISOString();
      const {data, error} = await client
        .from('user_resumes')
        .update({
          original_file_name: file.name,
          size_bytes: file.size,
          version: Number(resume.version || 1) + 1,
          uploaded_at: now
        })
        .eq('id', resume.id)
        .eq('user_id', userId)
        .select(RESUME_FIELDS)
        .single();
      if (error) {
        const wrapped = new Error('Resume metadata update failed');
        wrapped.code = 'resume_metadata_out_of_sync';
        wrapped.cause = error;
        throw wrapped;
      }
      return data;
    },

    async download(resume) {
      const client = requireClient(getClient);
      const {data, error} = await client.storage.from(RESUME_BUCKET).download(resume.storage_path);
      if (error) throw error;
      return data;
    },

    async remove({userId, resume}) {
      const client = requireClient(getClient);
      const {error: storageError} = await client.storage.from(RESUME_BUCKET).remove([resume.storage_path]);
      if (storageError && !isMissingStorageObject(storageError)) throw storageError;
      const {error: metadataError} = await client
        .from('user_resumes')
        .delete()
        .eq('id', resume.id)
        .eq('user_id', userId);
      if (metadataError) throw metadataError;
    },

    async setPrimary({userId, resumeId}) {
      const client = requireClient(getClient);
      if (!userId) throw new TypeError('Usuário obrigatório.');
      return setPrimaryResume(client, resumeId);
    }
  };
}
