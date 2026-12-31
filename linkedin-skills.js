import {SKILL_CATALOG} from './profile-data.js?v=33';

const normalize = value => String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

export function linkedInSkillSource(rows, {seniorQa = false} = {}) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 300) throw new Error('Lista de competências inválida.');
  const catalog = new Map();
  const entries = [];
  for (const row of rows) {
    const label = String(row?.name || '').trim().slice(0, 160);
    if (!label) continue;
    const details = (row.expanded?.length ? row.expanded : row.info) || [];
    const references = [...new Set(details.filter(text => typeof text === 'string' &&
      !/recomendaç|recomendada por|exibir tod|notificaç|passou na avaliaç/i.test(text)).map(text => text.trim().slice(0,350)).filter(Boolean))];
    const work = references.filter(text => /da empresa|na empresa|\bat\b/i.test(text));
    const level = work.length ? 'working' : references.length ? 'exposure' : 'recent';
    const term = normalize(label);
    const base = SKILL_CATALOG.find(skill => [skill.label,...skill.aliases].some(alias => normalize(alias) === term));
    const id = base?.id || 'linkedin-' + term.replace(/[^a-z0-9]+/g, '-').slice(0,105);
    const skill = catalog.get(id) || {id, label: base?.label || label, group: base?.group || 'LinkedIn',
      aliases: [...(base?.aliases || [])], weight: base?.weight || 1, level, evidence: ''};
    skill.aliases = [...new Set([...skill.aliases,label])];
    if (work.length || (skill.level === 'exposure' && level === 'recent')) skill.level = level;
    const evidence = 'LinkedIn · ' + label + (references.length ? ' — ' + references.join(' · ') : ' (competência declarada)');
    skill.evidence = [skill.evidence,evidence].filter(Boolean).join(' | ');
    catalog.set(id,skill);
    const existing = entries.find(entry => normalize(entry.label) === term);
    if (existing) {
      existing.references = [...new Set([...existing.references, ...references])];
      existing.work = [...new Set([...existing.work, ...work])];
    } else entries.push({label, references, work});
  }
  if (!entries.length) throw new Error('Nenhuma competência identificada.');
  return {id:'curated:linkedin-skills',kind:'curated',title:'Competências do LinkedIn',updatedAt:new Date().toISOString(),
    profile:{source:'resume-text',schemaVersion:1,skillCatalog:[...catalog.values()],linkedInEntries:entries,
      ...(seniorQa ? {searchPreset:'senior-qa-br'} : {})}};
}

export function confirmedSkillSource(profile, {name, level, evidence}) {
  const label = String(name || '').trim().slice(0,120);
  const detail = String(evidence || '').trim().slice(0,300);
  if (!label || !detail || !['working','exposure'].includes(level)) throw new Error('Informe a competência e a experiência.');
  const id = 'curated:confirmed-skills';
  const prior = profile?.sources?.find(s => s.id === id)?.profile.confirmations || [];
  const confirmations = prior.filter(item => !(normalize(item.name) === normalize(label) && normalize(item.evidence) === normalize(detail)));
  confirmations.push({name:label,evidence:detail,level});
  const source = linkedInSkillSource(confirmations.map(item => ({name:item.name})));
  for (const skill of source.profile.skillCatalog) {
    const items = confirmations.filter(item => skill.aliases.some(alias => normalize(alias) === normalize(item.name)));
    skill.level = items.some(item => item.level === 'working') ? 'working' : 'exposure';
    skill.evidence = items.map(item => 'Confirmado no perfil · ' + item.name + ' — ' + item.evidence).join(' | ');
  }
  delete source.profile.linkedInEntries;
  source.profile.confirmations = confirmations;
  return {...source, id, title:'Competências confirmadas'};
}
