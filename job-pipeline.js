const DAY_IN_MS = 86_400_000;

export const PIPELINE_GROUPS = Object.freeze([
  Object.freeze({
    id: 'attention',
    title: 'Precisa da sua atenção',
    description: 'Follow-ups atrasados que ainda aguardam uma resposta.',
    tone: 'danger'
  }),
  Object.freeze({
    id: 'process',
    title: 'Em processo seletivo',
    description: 'Vagas que já avançaram para uma etapa ativa do processo.',
    tone: 'purple'
  }),
  Object.freeze({
    id: 'waiting',
    title: 'Aguardando retorno',
    description: 'Candidaturas enviadas que ainda dependem de uma resposta.',
    tone: 'accent'
  }),
  Object.freeze({
    id: 'prepare',
    title: 'Para preparar',
    description: 'Vagas salvas, em avaliação ou prontas para aplicar.',
    tone: 'warning'
  }),
  Object.freeze({
    id: 'closed',
    title: 'Encerradas',
    description: 'Processos concluídos, rejeitados, retirados ou descartados.',
    tone: 'neutral'
  }),
  Object.freeze({
    id: 'other',
    title: 'Outras',
    description: 'Vagas com um status que ainda não foi categorizado.',
    tone: 'muted'
  })
]);

const STATUS_GROUPS = new Map([
  ...['Triagem', 'Entrevista RH', 'Entrevista técnica', 'Desafio técnico', 'Entrevista final', 'Oferta recebida']
    .map(status => [normalizeText(status), 'process']),
  ...['Aplicada', 'Confirmação recebida', 'Sem resposta']
    .map(status => [normalizeText(status), 'waiting']),
  ...['Vaga salva', 'Avaliando', 'Para aplicar']
    .map(status => [normalizeText(status), 'prepare']),
  ...['Contratada', 'Rejeitada', 'Retirada', 'Descartada']
    .map(status => [normalizeText(status), 'closed'])
]);

const TERMINAL_STATUSES = new Set(
  ['Contratada', 'Rejeitada', 'Retirada', 'Descartada'].map(normalizeText)
);

function normalizeText(value) {
  return String(value ?? '').trim().toLocaleLowerCase('pt-BR');
}

function dateParts(value) {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return {
      year: value.getFullYear(),
      month: value.getMonth() + 1,
      day: value.getDate()
    };
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? '').trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const timestamp = Date.UTC(year, month - 1, day);
  const date = new Date(timestamp);

  if (
    date.getUTCFullYear() !== year
    || date.getUTCMonth() + 1 !== month
    || date.getUTCDate() !== day
  ) return null;

  return {year, month, day};
}

function dateStamp(value) {
  const parts = dateParts(value);
  return parts ? Date.UTC(parts.year, parts.month - 1, parts.day) : null;
}

function localToday() {
  const date = new Date();
  return {year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate()};
}

function todayStamp(today) {
  const explicit = dateStamp(today);
  if (explicit !== null) return explicit;
  const fallback = localToday();
  return Date.UTC(fallback.year, fallback.month - 1, fallback.day);
}

/**
 * Descreve quando o próximo follow-up acontece em relação ao dia informado.
 * Datas persistidas pelo app usam o formato ISO YYYY-MM-DD.
 */
export function followupTiming(record, today) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    return {label: 'Sem follow-up', state: 'none'};
  }

  const followupStamp = dateStamp(record.followupDate);
  if (followupStamp === null) return {label: 'Sem follow-up', state: 'none'};

  const difference = Math.round((followupStamp - todayStamp(today)) / DAY_IN_MS);
  if (difference < 0) {
    const days = Math.abs(difference);
    return {
      label: `Atrasado há ${days} ${days === 1 ? 'dia' : 'dias'}`,
      state: 'overdue'
    };
  }
  if (difference === 0) return {label: 'Hoje', state: 'today'};
  if (difference === 1) return {label: 'Amanhã', state: 'upcoming'};
  return {label: `Em ${difference} dias`, state: 'upcoming'};
}

function isOverdueAwaitingFollowup(record, today) {
  return normalizeText(record.response) === normalizeText('Aguardando')
    && !TERMINAL_STATUSES.has(normalizeText(record.status))
    && followupTiming(record, today).state === 'overdue';
}

/**
 * Organiza vagas nas seções visuais do pipeline. Cada registro válido aparece
 * em exatamente um grupo, sem alterar a ordem em que foi recebido.
 */
export function groupPipelineRecords(records, options = {}) {
  if (!Array.isArray(records)) return [];
  const today = options && typeof options === 'object' ? options.today : undefined;
  const buckets = new Map(PIPELINE_GROUPS.map(group => [group.id, []]));

  for (const record of records) {
    if (!record || typeof record !== 'object' || Array.isArray(record)) continue;
    const groupId = isOverdueAwaitingFollowup(record, today)
      ? 'attention'
      : (STATUS_GROUPS.get(normalizeText(record.status)) || 'other');
    buckets.get(groupId).push(record);
  }

  return PIPELINE_GROUPS
    .filter(group => buckets.get(group.id).length > 0)
    .map(group => ({...group, records: buckets.get(group.id)}));
}
