/**
 * Rule-based ATS (Applicant Tracking System) scoring engine.
 *
 * Categories & weights (total = 100):
 *  1. Contact Information       - 10
 *  2. Formatting & Structure    - 15
 *  3. Keywords & Skills Match   - 25
 *  4. Work Experience           - 20
 *  5. Education                 - 10
 *  6. Action Verbs & Achievements - 10
 *  7. Length & Readability      - 10
 */

const SECTION_HEADERS = [
  'experience',
  'work experience',
  'employment history',
  'education',
  'skills',
  'projects',
  'certifications',
  'summary',
  'objective',
  'contact',
];

const ACTION_VERBS = [
  'achieved', 'built', 'created', 'delivered', 'designed', 'developed',
  'drove', 'engineered', 'executed', 'improved', 'increased', 'launched',
  'led', 'managed', 'optimized', 'reduced', 'resolved', 'spearheaded',
  'streamlined', 'transformed', 'implemented', 'automated', 'analyzed',
  'architected', 'championed', 'coordinated', 'directed', 'established',
  'generated', 'initiated', 'mentored', 'negotiated', 'orchestrated',
  'pioneered', 'reengineered', 'scaled', 'supervised',
];

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
const PHONE_REGEX = /(\+?\d{1,3}[-.\s]?)?\(?\d{3,4}\)?[-.\s]?\d{3,4}[-.\s]?\d{3,4}/;
const LINKEDIN_REGEX = /linkedin\.com\/in\/[a-zA-Z0-9-]+/i;
const URL_REGEX = /(https?:\/\/[^\s]+)|(www\.[^\s]+)/i;
const DATE_RANGE_REGEX = /\b(19|20)\d{2}\b\s*(-|–|to)\s*(\b(19|20)\d{2}\b|present|current)/i;
const BULLET_REGEX = /(^|\n)\s*[•\-*▪●]/g;
const DEGREE_REGEX = /(bachelor|master|b\.?tech|m\.?tech|b\.?sc|m\.?sc|b\.?a\.?|m\.?a\.?|phd|doctorate|associate degree|diploma)/i;

function scoreContactInformation(text) {
  let score = 0;
  const details = [];
  const max = 10;

  if (EMAIL_REGEX.test(text)) {
    score += 4;
    details.push('Email address found');
  } else {
    details.push('Missing email address');
  }

  if (PHONE_REGEX.test(text)) {
    score += 3;
    details.push('Phone number found');
  } else {
    details.push('Missing phone number');
  }

  if (LINKEDIN_REGEX.test(text) || URL_REGEX.test(text)) {
    score += 3;
    details.push('LinkedIn / portfolio link found');
  } else {
    details.push('No LinkedIn or portfolio link found');
  }

  return { score: Math.min(score, max), max, details };
}

function scoreFormattingAndStructure(text) {
  let score = 0;
  const details = [];
  const max = 15;
  const lowerText = text.toLowerCase();

  const headersFound = SECTION_HEADERS.filter((h) => lowerText.includes(h));
  const headerScore = Math.min(headersFound.length * 1.5, 6);
  score += headerScore;
  details.push(`${headersFound.length} standard section headers detected`);

  const bulletMatches = text.match(BULLET_REGEX) || [];
  if (bulletMatches.length >= 5) {
    score += 5;
    details.push('Good use of bullet points');
  } else if (bulletMatches.length > 0) {
    score += 2.5;
    details.push('Limited use of bullet points');
  } else {
    details.push('No bullet points detected');
  }

  const lines = text.split('\n').filter((l) => l.trim().length > 0);
  const avgLineLength =
    lines.reduce((sum, l) => sum + l.length, 0) / (lines.length || 1);
  if (avgLineLength < 120) {
    score += 4;
    details.push('Line lengths are ATS-friendly');
  } else {
    score += 1;
    details.push('Some lines may be too long for clean ATS parsing');
  }

  return { score: Math.round(Math.min(score, max) * 10) / 10, max, details };
}

function scoreKeywordsAndSkills(text, jobDescription) {
  const max = 25;
  const details = [];

  if (!jobDescription || !jobDescription.trim()) {
    details.push('No job description provided — using generic skill detection');
    const genericSkills = [
      'javascript', 'python', 'java', 'react', 'node', 'sql', 'aws',
      'communication', 'leadership', 'project management', 'agile',
      'docker', 'kubernetes', 'git', 'typescript', 'html', 'css',
    ];
    const lowerText = text.toLowerCase();
    const matched = genericSkills.filter((s) => lowerText.includes(s));
    const score = Math.min((matched.length / genericSkills.length) * max, max);
    return {
      score: Math.round(score * 10) / 10,
      max,
      matchedSkills: matched,
      missingSkills: genericSkills.filter((s) => !matched.includes(s)),
      details,
    };
  }

  const lowerText = text.toLowerCase();
  const jdWords = jobDescription
    .toLowerCase()
    .replace(/[^a-z0-9\s+#.]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2);

  const uniqueJdWords = [...new Set(jdWords)];
  const matched = uniqueJdWords.filter((w) => lowerText.includes(w));
  const matchRatio = matched.length / (uniqueJdWords.length || 1);
  const score = Math.min(matchRatio * max, max);

  details.push(`${matched.length} of ${uniqueJdWords.length} job description keywords matched`);

  return {
    score: Math.round(score * 10) / 10,
    max,
    matchedSkills: matched.slice(0, 30),
    missingSkills: uniqueJdWords.filter((w) => !matched.includes(w)).slice(0, 30),
    details,
  };
}

function scoreWorkExperience(text) {
  const max = 20;
  const details = [];
  let score = 0;

  const dateRanges = text.match(new RegExp(DATE_RANGE_REGEX, 'gi')) || [];
  if (dateRanges.length >= 2) {
    score += 10;
    details.push('Multiple work experience date ranges detected');
  } else if (dateRanges.length === 1) {
    score += 5;
    details.push('One work experience date range detected');
  } else {
    details.push('No clear employment date ranges detected');
  }

  const lowerText = text.toLowerCase();
  const hasExperienceSection =
    lowerText.includes('experience') || lowerText.includes('employment history');
  if (hasExperienceSection) {
    score += 5;
    details.push('Experience section header found');
  } else {
    details.push('No explicit experience section header found');
  }

  const quantified = (text.match(/\d+%|\$\d+|\d+\+|\d+x\b/gi) || []).length;
  if (quantified >= 3) {
    score += 5;
    details.push('Quantified achievements found');
  } else if (quantified > 0) {
    score += 2.5;
    details.push('Some quantified achievements found');
  } else {
    details.push('No quantified achievements detected');
  }

  return { score: Math.round(Math.min(score, max) * 10) / 10, max, details };
}

function scoreEducation(text) {
  const max = 10;
  const details = [];
  let score = 0;
  const lowerText = text.toLowerCase();

  if (lowerText.includes('education')) {
    score += 4;
    details.push('Education section header found');
  } else {
    details.push('No education section header found');
  }

  if (DEGREE_REGEX.test(text)) {
    score += 4;
    details.push('Recognized degree title found');
  } else {
    details.push('No recognized degree title found');
  }

  if (/\b(19|20)\d{2}\b/.test(text)) {
    score += 2;
    details.push('Graduation year detected');
  } else {
    details.push('No graduation year detected');
  }

  return { score: Math.min(score, max), max, details };
}

function scoreActionVerbsAndAchievements(text) {
  const max = 10;
  const details = [];
  const lowerText = text.toLowerCase();

  const foundVerbs = ACTION_VERBS.filter((v) => lowerText.includes(v));
  const ratio = foundVerbs.length / 10; // 10+ distinct verbs = full score
  const score = Math.min(ratio * max, max);

  details.push(`${foundVerbs.length} distinct strong action verbs detected`);

  return {
    score: Math.round(score * 10) / 10,
    max,
    matchedVerbs: foundVerbs,
    details,
  };
}

function scoreLengthAndReadability(text) {
  const max = 10;
  const details = [];
  let score = 0;

  const wordCount = text.split(/\s+/).filter(Boolean).length;

  if (wordCount >= 350 && wordCount <= 900) {
    score += 6;
    details.push(`Resume length (${wordCount} words) is within the ideal range`);
  } else if (wordCount < 350) {
    score += 3;
    details.push(`Resume may be too short (${wordCount} words)`);
  } else {
    score += 3;
    details.push(`Resume may be too long (${wordCount} words)`);
  }

  const sentences = text.split(/[.!?]+/).filter((s) => s.trim().length > 0);
  const avgWordsPerSentence = wordCount / (sentences.length || 1);
  if (avgWordsPerSentence <= 25) {
    score += 4;
    details.push('Sentence length supports good readability');
  } else {
    score += 1;
    details.push('Sentences may be too long for optimal readability');
  }

  return { score: Math.round(Math.min(score, max) * 10) / 10, max, details };
}

/**
 * Runs the full ATS scoring pipeline against extracted resume text.
 * @param {string} text - extracted resume text
 * @param {string} [jobDescription] - optional job description to match keywords against
 */
function calculateAtsScore(text, jobDescription) {
  const contact = scoreContactInformation(text);
  const formatting = scoreFormattingAndStructure(text);
  const keywords = scoreKeywordsAndSkills(text, jobDescription);
  const experience = scoreWorkExperience(text);
  const education = scoreEducation(text);
  const actionVerbs = scoreActionVerbsAndAchievements(text);
  const readability = scoreLengthAndReadability(text);

  const categories = {
    contactInformation: contact,
    formattingAndStructure: formatting,
    keywordsAndSkills: keywords,
    workExperience: experience,
    education,
    actionVerbsAndAchievements: actionVerbs,
    lengthAndReadability: readability,
  };

  const totalScore = Object.values(categories).reduce(
    (sum, cat) => sum + cat.score,
    0
  );

  return {
    totalScore: Math.round(totalScore * 10) / 10,
    maxScore: 100,
    categories,
    matchedSkills: keywords.matchedSkills || [],
    missingSkills: keywords.missingSkills || [],
  };
}

module.exports = {
  calculateAtsScore,
};
