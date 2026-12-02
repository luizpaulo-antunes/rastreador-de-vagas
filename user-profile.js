import {SKILL_CATALOG} from './profile-data.js?v=11';

const ACTION_TERMS = [
  'built', 'created', 'developed', 'designed', 'implemented', 'maintained', 'automated', 'tested', 'validated', 'used', 'worked with',
  'construi', 'criei', 'desenvolvi', 'projetei', 'implementei', 'mantive', 'automatizei', 'testei', 'validei', 'utilizei', 'trabalhei com',
  'experiencia com', 'experience with', 'responsible for', 'responsavel por',
];

const STRONG_TERMS = [
  'advanced', 'expert', 'extensive experience', 'deep experience', 'led', 'owned', 'architected',
  'avancado', 'especialista', 'solida experiencia', 'ampla experiencia', 'liderei', 'responsavel tecnico',
];

const EXPOSURE_TERMS = [
  'basic', 'beginner', 'familiarity', 'familiar with', 'knowledge of', 'learning', 'course', 'certification',
  'basico', 'iniciante', 'familiaridade', 'conhecimento de', 'estudando', 'curso', 'certificacao',
];

const SENIOR_TITLES = /\b(?:senior|sr\.?|lead|leader|principal|staff|manager|gerente|lider|especialista)\b/i;
const MID_TITLES = /\b(?:mid(?:dle)?|pleno)\b/i;
const JUNIOR_TITLES = /\b(?:junior|jr\.?)\b/i;
const EDUCATION_TERMS = /\b(?:education|university|college|degree|graduation|formacao|universidade|faculdade|graduacao)\b/i;

function normalize(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\u2010-\u2015]/g, '-');
}

function containsAlias(text, alias) {
  const term = normalize(alias).trim();
  if (!term) return false;
  if (/^[a-z0-9+#./-]{1,4}$/.test(term)) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`, 'i').test(text);
  }
  return text.includes(term);
}

function cleanSegment(value) {
  return String(value || '')
    .replace(/^\s*(?:[-*\u2022\u25aa\u25e6\u2023\u2713\u2714\u2705\u2611]+|\d{1,2}[.)])\s*/u, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function textSegments(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .split(/\n+|(?<=[.!?;])\s+(?=[A-Z\u00c0-\u00dc0-9])/u)
    .map(cleanSegment)
    .filter(segment => segment.length >= 2);
}

function hasTerm(text, terms) {
  return terms.some(term => {
    const normalizedTerm = normalize(term).trim();
    const escaped = normalizedTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`, 'i').test(text);
  });
}

function isNegatedEvidence(normalizedSegment, aliases) {
  return aliases.some(alias => {
    const term = normalize(alias).trim();
    if (!term || !normalizedSegment.includes(term)) return false;
    const index = normalizedSegment.indexOf(term);
    const before = normalizedSegment.slice(Math.max(0, index - 100), index);
    const after = normalizedSegment.slice(index + term.length, index + term.length + 70);
    const absenceBefore = /(?:^|\b)(?:no|without|sem)\b[^.;:]{0,90}$/i.test(before)
      && !/(?:not only|nao apenas)\s*$/i.test(before);
    const absenceAfter = /^\s*(?::|-)?\s*(?:no|without|sem)\b[^.;]{0,50}(?:experience|experiencia|knowledge|conhecimento)?/i.test(after);
    return absenceBefore || absenceAfter;
  });
}

function evidenceScore(segment, aliases) {
  const normalized = normalize(segment);
  let score = Math.min(12, segment.length / 35);
  if (hasTerm(normalized, ACTION_TERMS)) score += 6;
  if (hasTerm(normalized, STRONG_TERMS)) score += 5;
  if (/\b\d{1,2}\s*\+?\s*(?:years?|anos?)\b/.test(normalized)) score += 4;
  if (hasTerm(normalized, EXPOSURE_TERMS)) score -= 2;
  score += aliases.filter(alias => containsAlias(normalized, alias)).length;
  return score;
}

function evidenceForSkill(segments, skill) {
  const aliases = Array.isArray(skill.aliases) ? skill.aliases : [];
  return segments
    .filter(segment => {
      const normalized = normalize(segment);
      return aliases.some(alias => containsAlias(normalized, alias)) && !isNegatedEvidence(normalized, aliases);
    })
    .sort((left, right) => evidenceScore(right, aliases) - evidenceScore(left, aliases) || left.localeCompare(right))[0] || null;
}

function yearsFromEvidence(evidence, aliases) {
  const normalized = normalize(evidence);
  const values = (aliases || []).flatMap(alias => {
    const term = normalize(alias).trim();
    if (!term) return [];
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const before = new RegExp(`(\\d{1,2})\\s*\\+?\\s*(?:years?|anos?)(?:\\s+(?:of|de)\\s+experience|\\s+de\\s+experiencia)?[^.;]{0,60}\\b${escaped}\\b`, 'gi');
    const after = new RegExp(`\\b${escaped}\\b[^.;]{0,60}?(\\d{1,2})\\s*\\+?\\s*(?:years?|anos?)`, 'gi');
    return [...normalized.matchAll(before), ...normalized.matchAll(after)].map(match => Number(match[1]));
  }).filter(value => Number.isFinite(value) && value > 0 && value <= 40);
  return values.length ? Math.max(...values) : null;
}

function inferredSkillLevel(evidence, aliases) {
  const normalized = normalize(evidence);
  const years = yearsFromEvidence(evidence, aliases);
  if ((years !== null && years >= 5) || hasTerm(normalized, STRONG_TERMS)) return 'strong';
  if ((years !== null && years >= 1) || hasTerm(normalized, ACTION_TERMS)) return 'working';
  if (hasTerm(normalized, EXPOSURE_TERMS)) return 'exposure';
  return 'recent';
}

function personalizedSkill(skill, evidence) {
  const taxonomy = {
    id: skill.id,
    label: skill.label,
    group: skill.group,
    aliases: Array.isArray(skill.aliases) ? [...skill.aliases] : [],
    ...(Number.isFinite(skill.weight) ? {weight: skill.weight} : {}),
  };
  if (!evidence) {
    return {
      ...taxonomy,
      level: 'gap',
      evidence: 'Competência não identificada no currículo enviado.',
    };
  }
  const years = yearsFromEvidence(evidence, taxonomy.aliases);
  return {
    ...taxonomy,
    level: inferredSkillLevel(evidence, taxonomy.aliases),
    ...(years !== null ? {years: `${years}+ anos mencionados no currículo`} : {}),
    evidence,
  };
}

function explicitCareerYears(segments) {
  const durationPatterns = [
    /(?:more than|over)?\s*(\d{1,2})\s*\+?\s*years?\s+(?:of\s+)?(?:professional\s+)?experience\b/i,
    /(?:more than|over)?\s*(\d{1,2})\s*\+?\s*years?\s+in\s+(?:qa|quality assurance|quality engineering|software testing|software quality)\b/i,
    /(?:mais de|acima de)?\s*(\d{1,2})\s*\+?\s*anos?\s+(?:de\s+experiencia|em\s+(?:qa|qualidade de software|testes de software|tecnologia da informacao|ti))\b/i,
  ];
  const candidates = segments.flatMap(segment => {
    const normalized = normalize(segment);
    const match = durationPatterns.map(pattern => normalized.match(pattern)).find(Boolean);
    if (!match) return [];
    const years = Number(match[1]);
    return Number.isFinite(years) && years > 0 && years <= 40 ? [{years, evidence: segment}] : [];
  });
  return candidates.sort((left, right) => right.years - left.years)[0] || null;
}

function careerRanges(segments, referenceYear) {
  const month = '(?:(?:[a-z]{3,10}|\\d{1,2})[/.\\s-]+)?';
  const rangePattern = new RegExp(`\\b${month}((?:19|20)\\d{2})\\s*(?:-|to|a|ate)\\s*${month}((?:19|20)\\d{2}|present|current|now|atual|hoje)\\b`, 'gi');
  const ranges = [];
  for (const segment of segments) {
    const normalized = normalize(segment);
    if (EDUCATION_TERMS.test(normalized)) continue;
    for (const match of normalized.matchAll(rangePattern)) {
      const start = Number(match[1]);
      const explicitEnd = Number(match[2]);
      const end = Number.isFinite(explicitEnd) ? explicitEnd : referenceYear;
      if (!Number.isFinite(start) || !Number.isFinite(end) || end < start || end - start > 45) continue;
      ranges.push({start, end, evidence: segment});
    }
  }
  if (!ranges.length) return null;
  const ordered = [...ranges].sort((left, right) => left.start - right.start || left.end - right.end);
  const merged = [];
  for (const range of ordered) {
    const previous = merged.at(-1);
    if (previous && range.start <= previous.end) {
      previous.end = Math.max(previous.end, range.end);
      previous.evidence.push(range.evidence);
    } else {
      merged.push({start: range.start, end: range.end, evidence: [range.evidence]});
    }
  }
  const years = Math.floor(merged.reduce((sum, range) => sum + range.end - range.start, 0));
  if (years <= 0) return null;
  return {
    years,
    evidence: [...new Set(merged.flatMap(range => range.evidence))].slice(0, 3).join(' | '),
  };
}

function seniorityLevelForYears(years) {
  if (years >= 5) return 'senior';
  if (years >= 3) return 'mid';
  return 'junior';
}

function seniorityLabel(level) {
  return {senior: 'Sênior', mid: 'Pleno', junior: 'Júnior', unknown: 'Não determinada'}[level] || 'Não determinada';
}

function inferSeniority(segments, referenceYear) {
  const explicit = explicitCareerYears(segments);
  if (explicit) {
    const level = seniorityLevelForYears(explicit.years);
    return {
      level,
      label: seniorityLabel(level),
      years: explicit.years,
      yearsLabel: `${explicit.years}+ anos informados no currículo`,
      confidence: 'high',
      basis: 'explicit-duration',
      evidence: explicit.evidence,
    };
  }

  const ranges = careerRanges(segments, referenceYear);
  if (ranges) {
    const level = seniorityLevelForYears(ranges.years);
    return {
      level,
      label: seniorityLabel(level),
      years: ranges.years,
      yearsLabel: `Aproximadamente ${ranges.years} anos identificados nos períodos do currículo`,
      confidence: 'medium',
      basis: 'employment-periods',
      evidence: ranges.evidence,
    };
  }

  const title = segments.find(segment => SENIOR_TITLES.test(normalize(segment)))
    || segments.find(segment => MID_TITLES.test(normalize(segment)))
    || segments.find(segment => JUNIOR_TITLES.test(normalize(segment)));
  if (title) {
    const normalized = normalize(title);
    const level = SENIOR_TITLES.test(normalized) ? 'senior' : MID_TITLES.test(normalized) ? 'mid' : 'junior';
    return {
      level,
      label: seniorityLabel(level),
      years: null,
      yearsLabel: `${seniorityLabel(level)} por cargo informado; tempo não comprovado`,
      confidence: 'low',
      basis: 'role-title',
      evidence: title,
    };
  }

  return {
    level: 'unknown',
    label: seniorityLabel('unknown'),
    years: null,
    yearsLabel: 'Tempo de experiência não comprovado',
    confidence: 'low',
    basis: 'insufficient-evidence',
    evidence: 'O currículo enviado não apresenta evidência suficiente para inferir senioridade.',
  };
}

function resolvedReferenceYear(segments, configuredYear) {
  const value = Number(configuredYear);
  if (Number.isInteger(value) && value >= 1900 && value <= 2200) return value;
  const years = segments.flatMap(segment => [...segment.matchAll(/\b((?:19|20)\d{2})\b/g)].map(match => Number(match[1])));
  return years.length ? Math.max(...years) : null;
}

export function buildUserProfileFromResumeText(resumeText, options = {}) {
  const text = String(resumeText || '').trim();
  const taxonomy = Array.isArray(options.skillCatalog) ? options.skillCatalog : SKILL_CATALOG;
  const segments = textSegments(text);
  const referenceYear = resolvedReferenceYear(segments, options.referenceYear);
  const skillCatalog = taxonomy.map(skill => personalizedSkill(skill, evidenceForSkill(segments, skill)));
  const detectedSkills = skillCatalog.filter(skill => skill.level !== 'gap');

  return {
    schemaVersion: 1,
    source: 'resume-text',
    seniority: inferSeniority(segments, referenceYear),
    skillCatalog,
    stats: {
      taxonomySize: skillCatalog.length,
      detectedSkillCount: detectedSkills.length,
      gapCount: skillCatalog.length - detectedSkills.length,
      evidenceSegmentCount: segments.length,
    },
  };
}

export const createUserProfileFromResumeText = buildUserProfileFromResumeText;
