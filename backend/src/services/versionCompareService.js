/**
 * Compares two versions of the same resume.
 * Pure function: both texts are scored with the CURRENT algorithm and the same JD
 * (or generic mode), so the difference reflects the resume change, not a rule change.
 */
const { calculateAtsScore, detectSkills, ATS_ALGORITHM_VERSION } = require('./atsService');

const MAX_DIFF_LINES = 25;

function normalizeLines(text) {
  return String(text)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

/** Multiset line diff: lines present in `a` but not `b` (removed) and vice versa (added). */
function lineDiff(fromText, toText) {
  const counts = new Map();
  for (const l of normalizeLines(fromText)) counts.set(l, (counts.get(l) || 0) + 1);

  const added = [];
  for (const l of normalizeLines(toText)) {
    const c = counts.get(l) || 0;
    if (c > 0) counts.set(l, c - 1);
    else added.push(l);
  }
  const removed = [];
  for (const [l, c] of counts) for (let i = 0; i < c; i++) removed.push(l);

  return {
    addedCount: added.length,
    removedCount: removed.length,
    added: added.slice(0, MAX_DIFF_LINES),
    removed: removed.slice(0, MAX_DIFF_LINES),
  };
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

/**
 * @param {string} fromText  older / baseline version text
 * @param {string} toText    newer version text
 * @param {string} [jobDescription]
 */
function compareResumeVersions(fromText, toText, jobDescription = '') {
  const from = calculateAtsScore(fromText, jobDescription);
  const to = calculateAtsScore(toText, jobDescription);

  const categories = to.breakdown.map((b, i) => {
    const before = from.breakdown[i];
    return {
      key: b.key,
      label: b.label,
      weight: b.weight,
      before: before.score,
      after: b.score,
      delta: round1(b.score - before.score),
    };
  });

  const fromSkills = new Set(detectSkills(fromText));
  const toSkills = new Set(detectSkills(toText));
  const skillsAdded = [...toSkills].filter((s) => !fromSkills.has(s));
  const skillsRemoved = [...fromSkills].filter((s) => !toSkills.has(s));

  const fromMatched = new Set(from.matchedSkills);
  const toMatched = new Set(to.matchedSkills);

  const totalDelta = round1(to.totalScore - from.totalScore);
  const verdict = totalDelta > 0 ? 'improved' : totalDelta < 0 ? 'declined' : 'unchanged';

  return {
    algorithmVersion: ATS_ALGORITHM_VERSION,
    jdProvided: Boolean(jobDescription && jobDescription.trim()),
    totalScore: { before: from.totalScore, after: to.totalScore, delta: totalDelta },
    verdict,
    categories,
    skills: { added: skillsAdded, removed: skillsRemoved },
    jdKeywords: {
      gained: [...toMatched].filter((k) => !fromMatched.has(k)),
      lost: [...fromMatched].filter((k) => !toMatched.has(k)),
    },
    wordCount: {
      before: fromText.split(/\s+/).filter(Boolean).length,
      after: toText.split(/\s+/).filter(Boolean).length,
    },
    textChanges: lineDiff(fromText, toText),
  };
}

module.exports = { compareResumeVersions, lineDiff };
