import {analyzeJobDescription} from './profile-data.js?v=33';

export function rankResumes(resumes, profile, description, language) {
  const sources = profile?.sources || [];
  return resumes.filter(r => r.title && r.is_ready !== false).map(resume => {
    const source = sources.find(s => s.kind === 'resume' && s.resumeId === resume.id && Number(s.resumeVersion) === Number(resume.version || 1));
    const analysis = source && analyzeJobDescription(description, {profile:source.profile});
    const matches = analysis?.matches || [];
    return {resume, matches, partials:analysis?.partials || [], score:analysis?.overallScore,
      language:resume.language_code === language};
  }).sort((a,b)=>Number(b.language)-Number(a.language) || (b.score ?? -1)-(a.score ?? -1)
    || b.matches.length-a.matches.length || b.partials.length-a.partials.length || Number(!!b.resume.is_primary)-Number(!!a.resume.is_primary));
}

export function resumeDraft(text, choice) {
  const english = choice.resume.language_code === 'en';
  const labels = choice.matches.filter(m=>m.id !== 'seniority').slice(0,6)
    .map(m=>m.aliases?.find(alias=>text.toLowerCase().includes(alias.toLowerCase())) || m.label);
  // Preserve the source wording, employers and chronology. Highlight only terms actually present in this PDF.
  const terms = [...new Set(labels.filter(label=>text.toLowerCase().includes(label.toLowerCase())))];
  const lines = text.trim().split('\n');
  const moved = [];
  // Only move whole, dated blocks when both section boundaries and every heading are unambiguous.
  const start = lines.findIndex(line => /^(experiências? profissionais?|experiência profissional|professional experience|work experience|employment history)\s*:?$/i.test(line.trim()));
  const end = lines.findIndex((line,i) => i > start && /^(educação|formação( acadêmica)?|education|skills|competências|idiomas|languages|certifica(ções|tions)|projects|projetos)\s*:?$/i.test(line.trim()));
  if (start >= 0 && end > start && terms.length) {
    const section = lines.slice(start + 1,end);
    const dateRange = /(?:19|20)\d{2}\s*(?:[-–—]|até|to|a)\s*(?:(?:[\p{L}\d]+[ ./,-]+){0,2}(?:19|20)\d{2}|present|current|atual|hoje)/iu;
    const heads = section.flatMap((line,i) => dateRange.test(line) && /^[\p{L}]/u.test(line.trim()) && /[|—–]/.test(line) ? [i] : []);
    if (heads.length > 1 && section.slice(0, heads[0]).every(line => !line.trim()) &&
        section.filter(line => dateRange.test(line)).length === heads.length) {
      const blocks = heads.map((head,i) => {
        const body = section.slice(head,heads[i+1] ?? section.length);
        const block = body.join('\n').toLowerCase();
        return {body, index:i, relevance:terms.filter(term => block.includes(term.toLowerCase())).length};
      }).sort((a,b) => b.relevance - a.relevance || a.index-b.index);
      blocks.forEach((block,i) => { if (block.index !== i) moved.push(block.body[0]); });
      if (moved.length) lines.splice(start+1,end-start-1,...blocks.flatMap(block => block.body));
    }
  }
  if (terms.length) lines.splice(1,0,'',english ? 'Relevant skills' : 'Competências em destaque',terms.join(' · '),'');
  return {text:lines.join('\n'),terms,moved};
}
