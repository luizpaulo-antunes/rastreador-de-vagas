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
