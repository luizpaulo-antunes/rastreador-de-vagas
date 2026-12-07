// Extract the minimum stated duration, including ranges such as “3–5 years”.
export function yearMentions(text) {
  const pattern = /(?<![\d.,])(\d{1,2}(?:[.,]\d+)?)(?:\s*(?:-|to|a|até|ate)\s*\d{1,2}(?:[.,]\d+)?)?\s*\+?\s*(?:years?|anos?)\b/gi;
  return [...text.matchAll(pattern)].map(match => ({
    years: Number(match[1].replace(',', '.')),
    before: text.slice(0, match.index),
    after: text.slice(match.index + match[0].length)
  })).filter(item => item.years > 0);
}

export function careerDuration({before, after}) {
  if (/\b(?:(?:commercial|professional|relevant|total)\s+experience|experiencia\s+(?:profissional|comercial))\s*\(\s*$/.test(before)
    && /^\s*\)/.test(after)) return true;
  const experience = /^\s*(?:(?:of\s+)?(?:professional\s+)?experience|de\s+experiencia(?:\s+profissional)?)\b/.exec(after);
  const field = after.slice(experience?.[0].length ?? 0).trimStart();
  if (/^(?:(?:in|as|as an?|em|como|de)\s+)?(?:qa|quality assurance|quality engineering|software qa|software testing|software quality|qualidade de software|testes de software|analista de (?:testes|qualidade)|tecnologia da informacao|ti)\b/.test(field)) return true;
  return Boolean(experience) && /^(?:$|[.;,])/.test(field) && !/[:(]\s*$/.test(before);
}

// Only attach a duration to a named skill or an explicit list governed by that duration.
export function skillDuration(mentions, aliases) {
  if (!mentions.length) return null;
  let longest = null;
  for (const alias of aliases) {
    const term = alias.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!term) continue;
    const listedSkill = new RegExp(`^(?:[a-z][a-z0-9.#/+_-]*\\s*(?:,\\s*|(?:and|e|&)\\s+))*${term}(?![a-z0-9])`);
    const precedingSkill = new RegExp(`(?:^|[^a-z0-9])${term}\\s*(?:[:(–-]\\s*|(?:for|por|ha)\\s+)$`);
    for (const {years, before, after} of mentions) {
      const list = after.replace(/^\s*(?:(?:of\s+)?experience\s+|de\s+experiencia\s+)?(?:(?:using|with|in|of|com|em|de|usando|utilizando)\s+)?/, '');
      if (listedSkill.test(list) || precedingSkill.test(before)) longest = Math.max(longest ?? 0, years);
    }
  }
  return longest;
}
