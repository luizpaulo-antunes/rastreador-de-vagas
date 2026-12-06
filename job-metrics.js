const APPLICATION_STATUSES = new Set([
  'Aplicada',
  'Confirmação recebida',
  'Triagem',
  'Entrevista RH',
  'Entrevista técnica',
  'Desafio técnico',
  'Entrevista final',
  'Oferta recebida',
  'Contratada',
  'Rejeitada',
  'Vaga cancelada ou suspensa',
  'Oferta recusada',
  'Sem resposta',
  'Retirada'
]);

export function hasApplicationStatus(status) {
  return APPLICATION_STATUSES.has(String(status || '').trim());
}

export function isApplication(record) {
  return Boolean(String(record?.dateApplied || '').trim()) || hasApplicationStatus(record?.status);
}

export function applicationRecords(records = []) {
  return records.filter(isApplication);
}

export function trackedRecords(records = []) {
  return records.filter(record => record && typeof record === 'object');
}

export function ensureApplicationDate(record, today) {
  if (!record || String(record.dateApplied || '').trim() || !hasApplicationStatus(record.status)) return record;
  return {...record, dateApplied: today};
}

export function applicationFormDefaults(today, followupDate) {
  return {
    status: 'Aplicada',
    response: 'Aguardando',
    dateApplied: today,
    lastInteraction: today,
    followupDate,
    nextAction: 'Acompanhar retorno e fazer follow-up'
  };
}

export function savedJobFormDefaults() {
  return {
    status: 'Para aplicar',
    response: 'Não se aplica',
    dateApplied: '',
    lastInteraction: '',
    followupDate: '',
    nextAction: 'Preparar e enviar candidatura'
  };
}

export function applicationFormRecord(record, previous, {today, followupDate}) {
  const preparing = ['Vaga salva', 'Avaliando', 'Para aplicar', 'Descartada'].includes(record.status);
  if (preparing) {
    const saved = {
      ...record,
      ...savedJobFormDefaults(),
      responseDate: '',
      status: record.status,
      nextAction: record.nextAction
    };
    delete saved.processBaseline;
    if (!saved.nextAction || saved.nextAction === 'Acompanhar retorno e fazer follow-up') {
      saved.nextAction = saved.status === 'Descartada' ? '' : 'Preparar e enviar candidatura';
    }
    return saved;
  }
  const applied = {...ensureApplicationDate(record, today)};
  if (applied.dateApplied && (!applied.response || applied.response === 'Não se aplica')) applied.response = 'Aguardando';
  if (applied.dateApplied && !applied.lastInteraction) applied.lastInteraction = applied.dateApplied;
  if (applied.dateApplied && applied.response === 'Aguardando' && !applied.followupDate && !isApplication(previous)) {
    applied.followupDate = followupDate;
  }
  return applied;
}
