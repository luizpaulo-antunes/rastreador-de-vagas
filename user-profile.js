import {SKILL_CATALOG} from './profile-data.js?v=14';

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

const PROFILE_LEVEL_RANK = {
  gap: 0,
  exposure: 1,
  recent: 2,
  b2: 2,
  working: 3,
  strong: 4,
  expert: 5,
};

const SENIORITY_LEVEL_RANK = {unknown: 0, junior: 1, mid: 2, senior: 3};
const CONFIDENCE_RANK = {low: 1, medium: 2, high: 3};

function validGeneratedProfile(profile) {
  return Boolean(profile)
    && profile.source === 'resume-text'
    && Number(profile.schemaVersion) >= 1
    && Array.isArray(profile.skillCatalog);
}

function sourceProfileEntry(source) {
  const profile = source?.profile;
  if (!source?.id || !validGeneratedProfile(profile)) return null;
  return {
    id: String(source.id),
    kind: source.kind === 'curated' ? 'curated' : 'resume',
    ...(source.resumeId ? {resumeId: String(source.resumeId)} : {}),
    ...(Number.isFinite(Number(source.resumeVersion)) ? {resumeVersion: Number(source.resumeVersion)} : {}),
    title: String(source.title || 'Currículo').slice(0, 120),
    languageCode: String(source.languageCode || 'other').slice(0, 16),
    targetRole: String(source.targetRole || '').slice(0, 160),
    updatedAt: source.updatedAt || new Date().toISOString(),
    profile,
  };
}

function yearsValue(value) {
  const match = String(value || '').match(/\d{1,2}/);
  return match ? Number(match[0]) : -1;
}

function strongerSkill(left, right) {
  if (!left) return right;
  if (!right) return left;
  const leftRank = PROFILE_LEVEL_RANK[left.level] ?? 0;
  const rightRank = PROFILE_LEVEL_RANK[right.level] ?? 0;
  if (rightRank !== leftRank) return rightRank > leftRank ? right : left;
  return yearsValue(right.years) > yearsValue(left.years) ? right : left;
}

function mergedSkill(skillId, sources) {
  const candidates = sources
    .map(source => source.profile.skillCatalog.find(skill => skill.id === skillId))
    .filter(Boolean);
  const strongest = candidates.reduce(strongerSkill, null);
  if (!strongest) return null;
  const evidence = [...new Set(candidates
    .filter(candidate => (PROFILE_LEVEL_RANK[candidate.level] ?? 0) > 0)
    .map(candidate => String(candidate.evidence || '').trim())
    .filter(Boolean))]
    .slice(0, 3)
    .join(' | ');
  return {
    ...strongest,
    ...(evidence ? {evidence} : {}),
  };
}

function mergedSeniority(sources) {
  const candidates = sources.map(source => source.profile.seniority).filter(Boolean);
  if (!candidates.length) return null;
  return candidates.reduce((best, candidate) => {
    if (!best) return candidate;
    const bestYears = Number(best.years);
    const candidateYears = Number(candidate.years);
    const bestHasYears = Number.isFinite(bestYears);
    const candidateHasYears = Number.isFinite(candidateYears);
    if (candidateHasYears !== bestHasYears) return candidateHasYears ? candidate : best;
    if (candidateHasYears && candidateYears !== bestYears) return candidateYears > bestYears ? candidate : best;
    const levelDifference = (SENIORITY_LEVEL_RANK[candidate.level] ?? 0) - (SENIORITY_LEVEL_RANK[best.level] ?? 0);
    if (levelDifference) return levelDifference > 0 ? candidate : best;
    return (CONFIDENCE_RANK[candidate.confidence] ?? 0) > (CONFIDENCE_RANK[best.confidence] ?? 0) ? candidate : best;
  }, null);
}

/**
 * Rebuilds the private canonical profile from independent evidence sources.
 * A PDF being marked as primary only controls which document is offered by
 * default; it never changes or erases the accumulated fit profile.
 */
export function buildMasterProfile(rawSources, options = {}) {
  const sources = (Array.isArray(rawSources) ? rawSources : []).map(sourceProfileEntry).filter(Boolean);
  if (!sources.length) return null;
  const taxonomy = Array.isArray(options.skillCatalog) ? options.skillCatalog : SKILL_CATALOG;
  const skillCatalog = taxonomy.map(skill => mergedSkill(skill.id, sources) || personalizedSkill(skill, null));
  const detectedSkillCount = skillCatalog.filter(skill => skill.level !== 'gap').length;
  const presentationSource = sources.find(source => source.kind === 'curated')?.profile
    || sources.map(source => source.profile).find(profile => profile.name)
    || {};
  return {
    schemaVersion: 2,
    source: 'resume-library',
    generatedAt: new Date().toISOString(),
    sources,
    seniority: mergedSeniority(sources),
    skillCatalog,
    stats: {
      taxonomySize: skillCatalog.length,
      detectedSkillCount,
      gapCount: skillCatalog.length - detectedSkillCount,
      sourceCount: sources.length,
      resumeCount: sources.filter(source => source.kind === 'resume').length,
    },
    ...Object.fromEntries(['name', 'headline', 'summary', 'facts', 'experience']
      .filter(key => presentationSource[key] !== undefined)
      .map(key => [key, presentationSource[key]])),
  };
}

function existingSources(profile) {
  if (profile?.source === 'resume-library' && Array.isArray(profile.sources)) return profile.sources;
  if (validGeneratedProfile(profile) && profile.sourceResume?.id) {
    return [{
      id: `resume:${profile.sourceResume.id}`,
      kind: 'resume',
      resumeId: profile.sourceResume.id,
      resumeVersion: Number(profile.sourceResume.version || 1),
      title: profile.sourceResume.title,
      languageCode: profile.sourceResume.languageCode,
      targetRole: profile.sourceResume.targetRole,
      updatedAt: profile.generatedAt,
      profile,
    }];
  }
  return [];
}

export function upsertMasterProfileSource(masterProfile, rawSource, options = {}) {
  const source = sourceProfileEntry(rawSource);
  if (!source) throw new TypeError('A fonte do perfil é inválida.');
  const sources = existingSources(masterProfile).filter(item => String(item.id) !== source.id);
  sources.push(source);
  return buildMasterProfile(sources, options);
}

export function mergeMasterProfiles(firstProfile, secondProfile, options = {}) {
  const byId = new Map();
  for (const source of [...existingSources(firstProfile), ...existingSources(secondProfile)]) {
    const normalized = sourceProfileEntry(source);
    if (!normalized) continue;
    const previous = byId.get(normalized.id);
    if (!previous) {
      byId.set(normalized.id, normalized);
      continue;
    }
    const previousVersion = Number(previous.resumeVersion || 0);
    const nextVersion = Number(normalized.resumeVersion || 0);
    const previousTime = new Date(previous.updatedAt || 0).getTime();
    const nextTime = new Date(normalized.updatedAt || 0).getTime();
    if (nextVersion > previousVersion || (nextVersion === previousVersion && nextTime >= previousTime)) {
      byId.set(normalized.id, normalized);
    }
  }
  return buildMasterProfile([...byId.values()], options);
}

/**
 * Merges local/cloud snapshots and then applies the authenticated resume list
 * as the authority. This prevents a stale device or cloud snapshot from
 * restoring evidence derived from a PDF that was deleted or replaced.
 */
export function mergeMasterProfilesForResumes(firstProfile, secondProfile, resumes, options = {}) {
  const merged = mergeMasterProfiles(firstProfile, secondProfile, options);
  return reconcileMasterProfileResumes(merged, resumes, options);
}

export function upsertResumeProfile(masterProfile, {resume, profile}, options = {}) {
  if (!resume?.id) throw new TypeError('O currículo da fonte é obrigatório.');
  return upsertMasterProfileSource(masterProfile, {
    id: `resume:${resume.id}`,
    kind: 'resume',
    resumeId: resume.id,
    resumeVersion: Number(resume.version || 1),
    title: resume.title,
    languageCode: resume.language_code,
    targetRole: resume.target_role || '',
    updatedAt: resume.updated_at || resume.uploaded_at || new Date().toISOString(),
    profile,
  }, options);
}

export function reconcileMasterProfileResumes(masterProfile, resumes, options = {}) {
  const readyById = new Map((Array.isArray(resumes) ? resumes : [])
    .filter(resume => resume?.id && resume.is_ready !== false)
    .map(resume => [String(resume.id), Number(resume.version || 1)]));
  if (validGeneratedProfile(masterProfile) && masterProfile.sourceResume?.id) {
    const version = readyById.get(String(masterProfile.sourceResume.id));
    return version !== undefined && version === Number(masterProfile.sourceResume.version || 1)
      ? masterProfile
      : null;
  }
  if (masterProfile?.source !== 'resume-library') return masterProfile || null;
  const sources = existingSources(masterProfile).filter(source => {
    if (source.kind !== 'resume') return true;
    const version = readyById.get(String(source.resumeId));
    return version !== undefined && version === Number(source.resumeVersion || 1);
  });
  if (sources.length === existingSources(masterProfile).length) return masterProfile;
  return buildMasterProfile(sources, options);
}

export function masterProfileHasResume(masterProfile, resume) {
  if (!resume?.id) return false;
  if (masterProfile?.source !== 'resume-library') return profileMatchesResumeVersion(masterProfile, resume);
  return masterProfile.sources?.some(source => source.kind === 'resume'
    && String(source.resumeId) === String(resume.id)
    && Number(source.resumeVersion || 1) === Number(resume.version || 1));
}

function profileMatchesResumeVersion(profile, resume) {
  return validGeneratedProfile(profile)
    && String(profile.sourceResume?.id || '') === String(resume.id)
    && Number(profile.sourceResume?.version || 1) === Number(resume.version || 1);
}
