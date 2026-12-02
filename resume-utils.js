export const RESUME_BUCKET = 'user-resumes';
export const MAX_RESUME_BYTES = 5 * 1024 * 1024;
export const MAX_RESUME_BATCH_FILES = 5;

const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d];

function normalizedFileName(value) {
  return String(value || '')
    .split(/[\\/]/)
    .pop()
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim();
}

export function titleFromFilename(value) {
  const title = normalizedFileName(value)
    .replace(/\.pdf$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (title || 'Currículo').slice(0, 120);
}

const SUPPORTED_RESUME_LANGUAGES = new Set(['pt-BR', 'en', 'es', 'other']);

const RESUME_LANGUAGE_PATTERNS = [
  {code: 'pt-BR', expression: /\b(?:pt\s*br|ptbr|pt|portugues|portuguese)\b/g},
  {code: 'en', expression: /\b(?:en|english|ingles)\b/g},
  {code: 'es', expression: /\b(?:es|espanol|spanish)\b/g}
];

function normalizedLanguageFallback(value) {
  return SUPPORTED_RESUME_LANGUAGES.has(value) ? value : 'other';
}

/**
 * Detects an explicit language marker in a filename. The last marker wins so
 * names such as "CV PTBR EN.pdf" correctly describe an English adaptation.
 */
export function inferResumeLanguage(value, fallback = 'pt-BR') {
  const searchable = titleFromFilename(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  const matches = [];
  for (const {code, expression} of RESUME_LANGUAGE_PATTERNS) {
    expression.lastIndex = 0;
    for (const match of searchable.matchAll(expression)) matches.push({code, index: match.index ?? -1});
  }
  matches.sort((a, b) => a.index - b.index);
  return matches.at(-1)?.code || normalizedLanguageFallback(fallback);
}

export function hasExplicitResumeLanguage(value) {
  const fallback = '__no_language_marker__';
  return inferResumeLanguage(value, fallback) !== 'other';
}

export function inferResumeMetadata(value, {fallbackLanguage = 'pt-BR'} = {}) {
  return {
    title: titleFromFilename(value),
    languageCode: inferResumeLanguage(value, fallbackLanguage)
  };
}

export function createResumeMetadataEntries(files, {fallbackLanguage = 'pt-BR'} = {}) {
  const normalizedFallback = normalizedLanguageFallback(fallbackLanguage);
  return Array.from(files || []).map((file, index) => {
    const explicitLanguage = hasExplicitResumeLanguage(file?.name);
    const metadata = inferResumeMetadata(file?.name, {fallbackLanguage: normalizedFallback});
    return {
      index,
      file,
      title: metadata.title,
      languageCode: metadata.languageCode,
      languageOrigin: explicitLanguage ? 'filename' : 'fallback'
    };
  });
}

export function updateResumeMetadataEntry(entries, index, changes = {}) {
  const normalizedIndex = Number(index);
  return (Array.isArray(entries) ? entries : []).map(entry => {
    if (entry.index !== normalizedIndex) return entry;
    const next = {...entry};
    if (Object.hasOwn(changes, 'title')) next.title = String(changes.title ?? '');
    if (Object.hasOwn(changes, 'languageCode')) {
      next.languageCode = normalizedLanguageFallback(changes.languageCode);
      next.languageOrigin = 'manual';
    }
    return next;
  });
}

export function applyResumeFallbackLanguage(entries, fallbackLanguage) {
  const languageCode = normalizedLanguageFallback(fallbackLanguage);
  return (Array.isArray(entries) ? entries : []).map(entry => entry.languageOrigin === 'fallback'
    ? {...entry, languageCode}
    : entry);
}

export function shouldMarkUploadAsPrimary({hasReadyResume = false, successfulUploadCount = 0} = {}) {
  return !hasReadyResume && Number(successfulUploadCount) === 0;
}

export function safeResumeFilename(value) {
  const base = normalizedFileName(value)
    .replace(/[^\p{L}\p{N} ._()-]+/gu, '-')
    .replace(/\s+/g, ' ')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 240) || 'curriculo.pdf';
  return /\.pdf$/i.test(base) ? base : `${base}.pdf`;
}

export function buildResumePath(userId, resumeId) {
  const uuid = /^[0-9a-f-]{36}$/i;
  if (!uuid.test(String(userId || '')) || !uuid.test(String(resumeId || ''))) {
    throw new TypeError('Identificadores inválidos para o currículo.');
  }
  return `${userId}/${resumeId}.pdf`;
}

export function formatResumeSize(bytes) {
  const size = Number(bytes);
  if (!Number.isFinite(size) || size <= 0) return '0 KB';
  if (size < 1024) return `${Math.round(size)} B`;
  if (size < 1024 * 1024) return `${new Intl.NumberFormat('pt-BR', {maximumFractionDigits: 1}).format(size / 1024)} KB`;
  return `${new Intl.NumberFormat('pt-BR', {maximumFractionDigits: 1}).format(size / (1024 * 1024))} MB`;
}

export function formatResumeDate(value) {
  const date = new Date(value || 0);
  if (Number.isNaN(date.getTime())) return 'data não informada';
  return new Intl.DateTimeFormat('pt-BR', {day: '2-digit', month: 'short', year: 'numeric'}).format(date);
}

export function resumeLanguageLabel(code) {
  return ({'pt-BR': 'Português', en: 'English', es: 'Español', other: 'Outro idioma'})[code] || 'Idioma não informado';
}

async function readPdfSignature(file) {
  const part = typeof file?.slice === 'function' ? file.slice(0, PDF_SIGNATURE.length) : file;
  if (!part || typeof part.arrayBuffer !== 'function') return false;
  const bytes = new Uint8Array(await part.arrayBuffer()).slice(0, PDF_SIGNATURE.length);
  return PDF_SIGNATURE.every((value, index) => bytes[index] === value);
}

export async function validateResumeFile(file, {maxBytes = MAX_RESUME_BYTES} = {}) {
  if (!file) return {isValid: false, error: 'Escolha um arquivo PDF.'};
  const name = normalizedFileName(file.name);
  const size = Number(file.size);
  const type = String(file.type || '').toLowerCase();
  if (!/\.pdf$/i.test(name)) return {isValid: false, error: 'Envie um arquivo com extensão .pdf.'};
  if (type && type !== 'application/pdf') return {isValid: false, error: 'Este arquivo não foi reconhecido como PDF.'};
  if (!Number.isFinite(size) || size <= 0) return {isValid: false, error: 'O PDF está vazio.'};
  if (size > maxBytes) return {isValid: false, error: `O PDF deve ter no máximo ${formatResumeSize(maxBytes)}.`};
  try {
    if (!await readPdfSignature(file)) return {isValid: false, error: 'O conteúdo do arquivo não parece ser um PDF válido.'};
  } catch {
    return {isValid: false, error: 'Não foi possível ler este PDF. Escolha o arquivo novamente.'};
  }
  return {isValid: true, file: {name, size, type: 'application/pdf'}};
}

export function sortResumes(resumes) {
  return [...(Array.isArray(resumes) ? resumes : [])].sort((a, b) => {
    if (Boolean(a.is_primary) !== Boolean(b.is_primary)) return a.is_primary ? -1 : 1;
    return new Date(b.updated_at || b.created_at || 0) - new Date(a.updated_at || a.created_at || 0);
  });
}

export function deriveResumeViewState({session, loading = false, error = '', resumes = [], online = true}) {
  if (!session) return 'signed-out';
  if (loading) return 'loading';
  if (error) return online ? 'error' : 'offline';
  return resumes.length ? 'content' : 'empty';
}

export function resumeErrorInfo(error) {
  const code = String(error?.code || '').toLowerCase();
  const message = String(error?.message || '').toLowerCase();
  const status = Number(error?.status || error?.statusCode || 0);
  if (code === 'offline') return {code: 'offline', message: 'Conecte-se à internet para gerenciar seus currículos.'};
  if (code === 'resume_text_unreadable') {
    return {code, message: 'Não consegui ler o texto deste PDF. Envie uma versão com texto selecionável, não uma imagem digitalizada.'};
  }
  if (code === 'profile_storage_failed') {
    return {code, message: 'O currículo foi lido, mas o perfil não pôde ser salvo neste aparelho. Libere espaço no navegador e tente novamente.'};
  }
  if (status === 413 || code.includes('too_large') || message.includes('maximum allowed size')) {
    return {code: 'too-large', message: `O PDF deve ter no máximo ${formatResumeSize(MAX_RESUME_BYTES)}.`};
  }
  if (status === 401 || status === 403 || code === '42501' || code.includes('jwt') || message.includes('row-level security')) {
    return {code: 'auth', message: 'Sua sessão não permite esta ação. Entre novamente e tente de novo.'};
  }
  if (['pgrst205', '42p01'].includes(code) || message.includes('bucket not found')) {
    return {code: 'setup', message: 'A biblioteca de currículos ainda não foi ativada neste projeto.'};
  }
  if (code === 'p0001' && message.includes('resume_quota_exceeded')) {
    return {code: 'quota', message: 'Você atingiu o limite de 20 currículos. Exclua uma versão antes de enviar outra.'};
  }
  if (status === 404 || code.includes('not_found') || message.includes('not found')) {
    return {code: 'not-found', message: 'Este currículo não está mais disponível. Atualize a lista.'};
  }
  if (error?.name === 'TypeError' || message.includes('failed to fetch') || message.includes('network')) {
    return {code: 'network', message: 'Não foi possível acessar seus currículos. Verifique a internet e tente novamente.'};
  }
  if (code === 'resume_metadata_out_of_sync') {
    return {code, message: 'O PDF foi substituído, mas os detalhes da versão não foram atualizados. Atualize a lista e tente novamente.'};
  }
  if (code === 'resume_cleanup_required') {
    return {code, message: 'O envio não terminou e a limpeza automática falhou. Exclua a versão marcada como incompleta antes de tentar novamente.'};
  }
  return {code: 'unknown', message: 'Não foi possível concluir a ação com o currículo. Tente novamente.'};
}
