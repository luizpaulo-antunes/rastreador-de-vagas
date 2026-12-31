import {isProcessClosed} from './job-results.js?v=63';
import {isPreparingStatus, isApplication} from './job-metrics.js?v=63';
import {dayDiff, localToday, validDate} from './job-dates.js?v=23';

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
  Object.freeze({id: 'review', title: 'A confirmar', description: 'Vagas com critérios pendentes de confirmação.', tone: 'warning'}),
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
  ['a confirmar', 'review'],
  ...['Triagem', 'Entrevista RH', 'Entrevista técnica', 'Desafio técnico', 'Entrevista final', 'Oferta recebida']
    .map(status => [normalizeText(status), 'process']),
  ...['Aplicada', 'Confirmação recebida', 'Sem resposta']
    .map(status => [normalizeText(status), 'waiting']),
  ...['Vaga salva', 'Avaliando', 'Para aplicar']
    .map(status => [normalizeText(status), 'prepare']),
  ...['Contratada', 'Rejeitada', 'Vaga cancelada ou suspensa', 'Oferta recusada', 'Retirada', 'Vaga encerrada', 'Descartada']
    .map(status => [normalizeText(status), 'closed'])
]);

function normalizeText(value) {
  return String(value ?? '').trim().toLocaleLowerCase('pt-BR');
}

/**
 * Descreve quando o próximo follow-up acontece em relação ao dia informado.
 * Datas persistidas pelo app usam o formato ISO YYYY-MM-DD.
 */
export function followupTiming(record, today) {
  const reference = today instanceof Date ? localToday(today) : validDate(today);
  const difference = dayDiff(reference || localToday(), record?.followupDate || '');
  if (difference === null) return {label: 'Sem follow-up', state: 'none'};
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

export function hasPendingFollowup(record) {
  return Boolean(validDate(record.followupDate))
    && normalizeText(record.response) === 'aguardando'
    && !isProcessClosed(record.status)
    && (!isPreparingStatus(record.status) || isApplication(record));
}

export function isOverdueAwaitingFollowup(record, today) {
  return hasPendingFollowup(record) && followupTiming(record, today).state === 'overdue';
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
