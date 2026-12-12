/**
 * Skill gap analysis: splits the skills a job description asks for into
 * ESSENTIAL / PREFERRED / OPTIONAL tiers and reports which the resume has.
 *
 * How a tier is decided (deterministic and rule-based, not AI):
 *  1. The JD is read line by line. A heading such as "Required Skills:" or
 *     "Good to Have:" sets the current section; later lines inherit it.
 *  2. Cue words on the line itself override the section
 *     ("... is a plus" -> preferred, "... required" / "must have" -> essential).
 *  3. A skill mentioned under no priority signal (e.g. only in "Responsibilities")
 *     is OPTIONAL.
 *  4. A skill mentioned several times gets the strongest tier it appears in.
 *
 * Matching the resume reuses the same whole-word matcher as the ATS score, so
 * "Java" never matches "JavaScript".
 */
const {
  extractJdKeywords,
  matchesWholeWord,
  SKILL_ALIASES,
} = require('./atsService');

const TIERS = ['essential', 'preferred', 'optional'];
const RANK = { essential: 3, preferred: 2, optional: 1 };
const WEIGHTS = { essential: 3, preferred: 2, optional: 1 };

const PREFERRED_CUES = /\b(nice[- ]to[- ]have|good[- ]to[- ]have|preferred|preferably|bonus|a plus|is a plus|are a plus|desirable|added advantage|an advantage|optional)\b/i;
const ESSENTIAL_CUES = /\b(required|requires|must[- ]have|must|mandatory|essential|minimum)\b/i;

const ESSENTIAL_HEADING = /^(required|requirements?|must[- ]have|mandatory|essential|minimum qualifications?|basic qualifications?|qualifications?|skills required|required skills|key skills|what you('|’)ll need|what we('|’)re looking for)\b/i;
const PREFERRED_HEADING = /^(preferred|nice[- ]to[- ]have|good[- ]to[- ]have|bonus|desirable|a plus|plus points?|added advantage|preferred (skills|qualifications))\b/i;
const NEUTRAL_HEADING = /^(responsibilities|responsibility|about( the)?( role| us| job)?|role|overview|summary|benefits|we offer|what you('|’)ll do|duties|job description|description|perks)\b/i;

function stripBullet(line) {
  return line.replace(/^\s*(?:[-*•▪●·]|\d+[.)])\s*/, '').trim();
}

/** Returns 'essential' | 'preferred' | 'optional' for a heading line, or null if it is not one. */
function headingTier(head) {
  const h = head.trim();
  if (!h || h.length > 60) return null;
  if (PREFERRED_HEADING.test(h)) return 'preferred';
  if (ESSENTIAL_HEADING.test(h)) return 'essential';
  if (NEUTRAL_HEADING.test(h)) return 'optional';
  return null;
}

/** Splits JD text into [{ text, tier }] where tier is the strongest signal for that line. */
function classifyLines(jobDescription) {
  const out = [];
  let section = 'optional';

  for (const raw of String(jobDescription).split(/\r?\n/)) {
    const line = stripBullet(raw);
    if (!line) continue;

    let lineTier = null;
    const colon = line.indexOf(':');
    if (colon > 0 && colon <= 60) {
      const tier = headingTier(line.slice(0, colon));
      if (tier) {
        section = tier;           // heading (with or without inline content)
        lineTier = tier;
      }
    } else if (line.length <= 40 && !/[.,;]$/.test(line)) {
      const tier = headingTier(line);  // bare heading line, e.g. "Requirements"
      if (tier) {
        section = tier;
        continue;
      }
    }

    // Cue words in the sentence itself win over the section.
    if (PREFERRED_CUES.test(line)) lineTier = 'preferred';
    else if (ESSENTIAL_CUES.test(line)) lineTier = 'essential';

    out.push({ text: line, tier: lineTier || section });
  }
  return out;
}

/** Surface forms to look for: the canonical skill plus any alias that maps to it. */
function surfaceForms(keyword) {
  const forms = new Set([keyword]);
  for (const [alias, canonical] of Object.entries(SKILL_ALIASES)) {
    if (canonical === keyword) forms.add(alias);
  }
  return [...forms];
}

function pct(part, total) {
  return total ? Math.round((part / total) * 100) : null;
}

/**
 * @param {string} resumeText
 * @param {string} jobDescription
 * @returns {object|null} null when there is no JD (nothing to compare against)
 */
function analyzeSkillGap(resumeText, jobDescription) {
  if (!jobDescription || !jobDescription.trim()) return null;

  const keywords = extractJdKeywords(jobDescription);
  const lines = classifyLines(jobDescription);

  const tiers = {
    essential: { matched: [], missing: [] },
    preferred: { matched: [], missing: [] },
    optional: { matched: [], missing: [] },
  };

  for (const kw of keywords) {
    const forms = surfaceForms(kw);
    let best = null;
    for (const { text, tier } of lines) {
      if (forms.some((f) => matchesWholeWord(text, f))) {
        if (!best || RANK[tier] > RANK[best]) best = tier;
      }
    }
    const tier = best || 'optional';
    const has = matchesWholeWord(resumeText, kw);
    tiers[tier][has ? 'matched' : 'missing'].push(kw);
  }

  const coverage = {};
  let weightedHit = 0;
  let weightedTotal = 0;
  for (const t of TIERS) {
    const m = tiers[t].matched.length;
    const total = m + tiers[t].missing.length;
    coverage[t] = pct(m, total);
    weightedHit += WEIGHTS[t] * m;
    weightedTotal += WEIGHTS[t] * total;
  }

  return {
    tiers,
    coverage: { ...coverage, weighted: pct(weightedHit, weightedTotal) },
    weights: WEIGHTS,
    // What to fix first: missing essentials, then preferred, then optional.
    priorityMissing: TIERS.flatMap((t) => tiers[t].missing.map((skill) => ({ skill, tier: t }))),
    method:
      'Rule-based: tiers come from JD headings and cue words (e.g. "Required", "Good to have", "is a plus"). Skills with no priority signal are optional.',
  };
}

module.exports = { analyzeSkillGap, classifyLines, TIERS };
