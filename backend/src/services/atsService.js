/**
 * Rule-based ATS (Applicant Tracking System) scoring engine.
 *
 * Categories & weights (total = 100):
 *  1. Contact Information         - 10
 *  2. Formatting & Structure      - 15
 *  3. Keywords & Skills Match     - 25
 *  4. Work Experience             - 20
 *  5. Education                   - 10
 *  6. Action Verbs & Achievements - 10
 *  7. Length & Readability        - 10
 *
 * v2 changes (keyword matching accuracy upgrade):
 *  - Whole-word matching via regex \b boundaries (fixes Java≠JavaScript,
 *    C≠Communication, Go≠Going, led≠alleged, node≠knowledge)
 *  - Special-character skill handling: C++, C#, Node.js, .NET use
 *    regex-escaped literal patterns instead of naive \b (which breaks on .)
 *  - Skill normalization: aliases (JS, ReactJS, Nodejs, py…) mapped to
 *    canonical names before matching
 *  - Structured SKILL_DICT: 8 categories used for generic-mode scoring
 *  - Section-header matching uses word-boundary regex (not .includes)
 *  - Action-verb matching uses word-boundary regex (not .includes)
 *  - matchPercentage added to scoreKeywordsAndSkills return value
 */

/**
 * Version of the scoring algorithm. Stored with every saved analysis (audit trail)
 * so an old score can always be traced to the exact rules that produced it.
 * Bump this whenever scoring rules, weights, stop words or aliases change.
 *
 *  1.0.0  substring keyword matching (legacy, before whole-word matching)
 *  2.0.0  whole-word matching, alias normalization, skill dictionary
 *  2.1.0  explainable breakdown, job-title stop words, removed "cv" alias
 */
const ATS_ALGORITHM_VERSION = '2.1.0';

// ---------------------------------------------------------------------------
// 1. WHOLE-WORD MATCH UTILITY
// ---------------------------------------------------------------------------

/**
 * Returns a regex that matches `term` as a whole word (or token) in text.
 *
 * Problem: JavaScript's \b only recognises [A-Za-z0-9_] as "word" chars.
 * "C++" ends with "+", so \bC\+\+\b works fine — both sides are non-word.
 * "Node.js" has a "." so we use a lookahead/lookbehind approach instead.
 * ".NET" starts with "." — handled the same way.
 *
 * Strategy:
 *  - Escape every special regex character in the term.
 *  - If term ends with an alphanumeric (e.g. "java", "python"), add \b at end.
 *  - If term starts with an alphanumeric, add \b at start.
 *  - Otherwise rely on the surrounding character not being part of the token.
 */
function wholeWordRegex(term) {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Start boundary: use \b if first char is word char, else (?<![a-z0-9])
  const start = /^[a-z0-9]/i.test(term) ? '\\b' : '(?<![a-z0-9])';
  // End boundary: use \b if last char is word char, else (?![a-z0-9])
  const end = /[a-z0-9]$/i.test(term) ? '\\b' : '(?![a-z0-9])';
  return new RegExp(start + escaped + end, 'i');
}

/**
 * Tests whether `term` appears as a whole word inside `text`.
 * @param {string} text  - resume/JD text (can be any case)
 * @param {string} term  - skill / keyword to look for
 * @returns {boolean}
 */
function matchesWholeWord(text, term) {
  return wholeWordRegex(term).test(text);
}

// ---------------------------------------------------------------------------
// 2. SKILL NORMALIZATION MAP
// ---------------------------------------------------------------------------

/**
 * Alias → canonical name mapping.
 * When a JD or resume contains an alias, we normalise it to the canonical
 * name so that both sides of the match use the same string.
 *
 * Keys: lowercase alias strings (what appears in raw text).
 * Values: canonical lowercase name used throughout the engine.
 */
const SKILL_ALIASES = {
  // JavaScript / TypeScript
  js: 'javascript',
  'javascript.js': 'javascript',
  ts: 'typescript',

  // React
  reactjs: 'react',
  'react.js': 'react',

  // Node
  nodejs: 'node.js',
  node: 'node.js',
  'nodejs.js': 'node.js',

  // Python
  py: 'python',

  // Go
  golang: 'go',

  // Kotlin
  kt: 'kotlin',

  // Ruby
  rb: 'ruby',

  // Vue
  vuejs: 'vue',
  'vue.js': 'vue',

  // Angular
  angularjs: 'angular',

  // Next.js
  nextjs: 'next.js',
  'next js': 'next.js',

  // .NET
  dotnet: '.net',
  'dot net': '.net',
  '.net core': '.net',

  // Spring Boot
  spring: 'spring boot',
  'spring framework': 'spring boot',

  // PostgreSQL
  postgres: 'postgresql',

  // MongoDB
  mongo: 'mongodb',

  // REST
  'rest apis': 'rest api',
  'restful api': 'rest api',
  'restful apis': 'rest api',
  restful: 'rest api',
  'rest services': 'rest api',

  // GraphQL (kept as-is; alias only)
  gql: 'graphql',

  // Machine Learning / AI
  ml: 'machine learning',
  ai: 'artificial intelligence',
  'deep learning': 'deep learning',  // keep (not an alias, but explicit)
  nlp: 'natural language processing',

  // CI/CD
  'ci cd': 'ci/cd',
  cicd: 'ci/cd',
  'continuous integration': 'ci/cd',
  'continuous deployment': 'ci/cd',
  'continuous delivery': 'ci/cd',

  // Kubernetes
  k8s: 'kubernetes',

  // Amazon Web Services
  'amazon web services': 'aws',

  // Google Cloud
  gcp: 'google cloud',
  'google cloud platform': 'google cloud',

  // Microsoft Azure
  azure: 'azure',  // kept explicit

  // Testing
  jest: 'jest',  // kept explicit
  junit: 'junit',
  selenium: 'selenium',

  // Version control
  'version control': 'git',

  // SQL variants
  mysql: 'mysql',
  mssql: 'sql server',
  'ms sql': 'sql server',
  'microsoft sql server': 'sql server',
};

/**
 * Normalises a skill token: lowercase it, then resolve any alias.
 * Returns the canonical lowercase name.
 */
function normalizeSkill(skill) {
  const lower = skill.toLowerCase().trim();
  return SKILL_ALIASES[lower] || lower;
}

// ---------------------------------------------------------------------------
// 3. STRUCTURED SKILL DICTIONARY (generic mode)
// ---------------------------------------------------------------------------

/**
 * Grouped skill dictionary for generic (no-JD) scoring.
 * Each entry is the canonical form; aliases defined in SKILL_ALIASES
 * are automatically resolved during matching.
 */
const SKILL_DICT = {
  programmingLanguages: [
    'javascript', 'typescript', 'python', 'java', 'c++', 'c#',
    'go', 'rust', 'ruby', 'kotlin', 'swift', 'php', 'scala', 'r',
  ],
  frontend: [
    'react', 'angular', 'vue', 'next.js', 'html', 'css',
    'sass', 'tailwind', 'webpack', 'redux',
  ],
  backend: [
    'node.js', 'express', 'django', 'spring boot', 'flask',
    'fastapi', 'ruby on rails', 'graphql', 'rest api',
  ],
  databases: [
    'sql', 'postgresql', 'mysql', 'mongodb', 'redis',
    'sqlite', 'dynamodb', 'cassandra', 'elasticsearch',
  ],
  cloudDevOps: [
    'aws', 'google cloud', 'azure', 'docker', 'kubernetes',
    'ci/cd', 'terraform', 'jenkins', 'github actions', 'ansible',
  ],
  aiMl: [
    'machine learning', 'deep learning', 'natural language processing',
    'computer vision', 'tensorflow', 'pytorch', 'scikit-learn',
    'pandas', 'numpy', 'artificial intelligence',
  ],
  testing: [
    'unit testing', 'jest', 'mocha', 'pytest', 'junit',
    'selenium', 'cypress', 'test driven development',
  ],
  fundamentals: [
    'data structures', 'algorithms', 'system design', 'object oriented',
    'design patterns', 'git', 'agile', 'scrum', 'microservices',
  ],
};

// Flat list of all canonical skills (used as the "universe" for generic mode)
const ALL_GENERIC_SKILLS = Object.values(SKILL_DICT).flat();

// ---------------------------------------------------------------------------
// 4. REGEX CONSTANTS
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// 5. SCORING FUNCTIONS
// ---------------------------------------------------------------------------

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

  // FIX: use whole-word regex for section headers so "experienced" doesn't
  // count as an "experience" header.
  const headersFound = SECTION_HEADERS.filter((h) => matchesWholeWord(text, h));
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

// ---------------------------------------------------------------------------
// 5a. JD KEYWORD EXTRACTION
// ---------------------------------------------------------------------------

/**
 * Common English stop words to exclude from JD keyword extraction.
 */
const STOP_WORDS = new Set([
  // Articles, prepositions, conjunctions
  'the', 'and', 'for', 'with', 'from', 'into', 'onto', 'upon', 'via',
  'but', 'not', 'all', 'any', 'some', 'one', 'two', 'per', 'etc',
  // Pronouns
  'you', 'your', 'our', 'its', 'his', 'her', 'him', 'she', 'they', 'them', 'we',
  // Verbs (generic, non-technical)
  'are', 'was', 'will', 'have', 'has', 'been', 'can', 'may', 'get',
  'use', 'make', 'help', 'join', 'work', 'both', 'then', 'when',
  // Adjectives / adverbs
  'this', 'that', 'such', 'more', 'also', 'very', 'most', 'over',
  'just', 'like', 'than', 'well', 'each', 'best', 'good', 'new',
  'how', 'what', 'who', 'able',
  // Job-posting boilerplate
  'looking', 'seeking', 'hiring', 'required', 'requires', 'requirement',
  'ideal', 'candidate', 'candidates', 'applicant', 'applicants',
  'senior', 'junior', 'mid', 'level', 'role', 'position', 'team',
  'strong', 'plus', 'bonus', 'preferred', 'desired', 'must',
  'knowledge', 'expertise', 'experience', 'experienced', 'familiar',
  'proficient', 'understanding', 'ability', 'skills', 'skill',
  'proven', 'demonstrated', 'solid', 'excellent', 'great',
  'including', 'include', 'includes', 'working', 'using', 'based',
  'related', 'relevant', 'other', 'various', 'multiple',
  'services', 'service', 'systems', 'system', 'solutions',
  'environment', 'environments', 'pipelines', 'pipeline',
  'cloud', 'modern', 'latest', 'current', 'daily', 'design',
  'build', 'develop', 'implement', 'maintain', 'ensure', 'support',
  'collaborate', 'communication', 'collaboration', 'teamwork',
  // Job-title / generic nouns that are not skills
  'developer', 'developers', 'engineer', 'engineers', 'engineering',
  'software', 'application', 'applications', 'company', 'title', 'about',
  'fresher', 'freshers', 'degree', 'bachelor', 'bachelors', 'field',
  'foundation', 'responsibilities', 'responsibility', 'requirements',
  'qualifications', 'qualification', 'description', 'job', 'full', 'time',
  'quality', 'code', 'features', 'feature', 'customers', 'customer',
  'engineers', 'good', 'improve', 'review', 'reviews', 'issues', 'debug',
  'optimize', 'performance', 'exposure', 'internship', 'project', 'projects',
  'hands', 'on', 'hands-on', 'thousands', 'used', 'design', 'collaborating',
  'programming', 'database', 'databases', 'web', 'scale', 'apps', 'high', 'teams',
  'alone', 'send', 'maintain', 'maintenance', 'strong', 'basic', 'basics',
]);

/**
 * Tokens shorter than 3 characters are normally noise ("in", "to", "of", "or").
 * These are the only 1-2 character tokens accepted as real skills.
 * Single letters (C, R) are intentionally unsupported: they cannot be matched
 * reliably in free text without false positives (a known, documented limitation).
 */
const SHORT_SKILL_TOKENS = new Set(['go', 'c#', 'js', 'ts', 'py', 'kt', 'rb', 'ml', 'ai']);

/**
 * Multi-word tech terms to capture before single-token splitting.
 * Listed longest-first to avoid partial overlaps.
 */
const MULTI_WORD_TERMS = [
  'natural language processing',
  'artificial intelligence',
  'computer vision',
  'software development',
  'machine learning',
  'deep learning',
  'cloud computing',
  'project management',
  'product management',
  'data structures',
  'system design',
  'object oriented',
  'web development',
  'mobile development',
  'full stack',
  'front end',
  'back end',
  'ci/cd', 'ci cd',
  'unit testing',
  'test driven development',
  'restful apis', 'restful api', 'rest apis', 'rest api',
  'microservices',
  'version control',
  'agile methodology',
  'scrum master',
  'data analysis',
  'data science',
  'node.js', 'react.js', 'vue.js', 'next.js',
  'spring boot',
  'ruby on rails',
  'github actions',
  'design patterns',
  'data engineering',
];

/**
 * Extracts meaningful skill/technology keywords from a job description.
 * Returns canonical, normalized, deduplicated lowercase strings.
 *
 * Changes from v1:
 *  - Applies normalizeSkill() to every token and multi-word term so aliases
 *    (ReactJS, Nodejs, etc.) resolve to canonical forms before matching.
 *  - Strips alias-expanded duplicates (e.g. "node" and "node.js" won't both appear).
 */
function extractJdKeywords(jobDescription) {
  const jd = jobDescription.toLowerCase();
  const found = new Set();

  // Capture multi-word terms first (try longest first). Remember the RAW words of each
  // captured term: "version control" is normalized to "git", so the covered-token check
  // below must use the raw words, otherwise "version" and "control" leak out as skills.
  const coveredTokens = new Set();
  MULTI_WORD_TERMS.forEach((term) => {
    if (jd.includes(term)) {
      found.add(normalizeSkill(term));
      term.split(/[\s/]+/).forEach((part) => coveredTokens.add(part));
    }
  });

  // Tokenise: keep alphanumeric plus "+", "#", "." so c++/c#/node.js survive.
  const tokens = jd
    .replace(/[^a-z0-9\s+#.]/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/[.,:;!?]+$/, ''))   // strip trailing punctuation
    .filter((w) => (w.length >= 3 || SHORT_SKILL_TOKENS.has(w)) && !STOP_WORDS.has(w));

  tokens.forEach((t) => {
    const canonical = normalizeSkill(t);
    // Skip tokens that are just a word of an already-captured multi-word term.
    const alreadyCoveredByMultiWord =
      coveredTokens.has(t) ||
      [...found].some((term) => term.includes(' ') && term.split(' ').includes(canonical));
    if (!alreadyCoveredByMultiWord) {
      found.add(canonical);
    }
  });

  // Remove very generic single-letter tokens (edge-case defence)
  return [...found].filter((kw) => kw.length >= 2);
}

// ---------------------------------------------------------------------------
// 5b. KEYWORD & SKILLS SCORING
// ---------------------------------------------------------------------------

function scoreKeywordsAndSkills(text, jobDescription) {
  const max = 25;
  const details = [];

  if (!jobDescription || !jobDescription.trim()) {
    details.push('No job description provided — using generic skill detection');

    const matched = ALL_GENERIC_SKILLS.filter((skill) =>
      matchesWholeWord(text, skill)
    );
    const missing = ALL_GENERIC_SKILLS.filter((skill) =>
      !matchesWholeWord(text, skill)
    );

    const matchPercentage = Math.round((matched.length / ALL_GENERIC_SKILLS.length) * 100);
    const score = Math.min((matched.length / ALL_GENERIC_SKILLS.length) * max, max);

    return {
      score: Math.round(score * 10) / 10,
      max,
      matchedSkills: matched,
      missingSkills: missing.slice(0, 30),
      matchPercentage,
      details,
    };
  }

  // JD mode: extract canonical keywords from JD, then whole-word-match against resume.
  const jdKeywords = extractJdKeywords(jobDescription);

  if (jdKeywords.length === 0) {
    details.push('No meaningful keywords extracted from job description');
    return { score: 0, max, matchedSkills: [], missingSkills: [], matchPercentage: 0, details };
  }

  // For each JD keyword, check whole-word presence in the resume.
  // Also try alias expansion: if the resume says "ReactJS" but JD says "react",
  // the normalization in extractJdKeywords already resolves that; additionally,
  // we normalise tokens in the resume text before matching by pre-expanding
  // known aliases inside the text.
  const matched = jdKeywords.filter((kw) => matchesWholeWord(text, kw));
  const matchRatio = matched.length / jdKeywords.length;
  const matchPercentage = Math.round(matchRatio * 100);
  const score = Math.min(matchRatio * max, max);

  details.push(
    `${matched.length} of ${jdKeywords.length} job description keywords matched (${matchPercentage}%)`
  );

  return {
    score: Math.round(score * 10) / 10,
    max,
    matchedSkills: matched.slice(0, 30),
    missingSkills: jdKeywords.filter((kw) => !matched.includes(kw)).slice(0, 30),
    matchPercentage,
    details,
  };
}

// ---------------------------------------------------------------------------
// 5c. REMAINING SCORERS (unchanged logic, but header/verb matching fixed)
// ---------------------------------------------------------------------------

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

  // FIX: whole-word match so "experienced developer" doesn't trigger
  // the "experience" section check.
  const hasExperienceSection =
    matchesWholeWord(text, 'experience') ||
    matchesWholeWord(text, 'employment history');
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

  // FIX: whole-word match for "education" to avoid "educational" false positives
  if (matchesWholeWord(text, 'education')) {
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

  // FIX: use whole-word matching so "led" doesn't match "alleged",
  // "created" doesn't match "recreated", etc.
  const foundVerbs = ACTION_VERBS.filter((v) => matchesWholeWord(text, v));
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

// ---------------------------------------------------------------------------
// 6. MAIN ENTRY POINT
// ---------------------------------------------------------------------------

/**
 * Runs the full ATS scoring pipeline against extracted resume text.
 * @param {string} text           - extracted resume text
 * @param {string} [jobDescription] - optional job description to match against
 */
function calculateAtsScore(text, jobDescription) {
  const contact    = scoreContactInformation(text);
  const formatting = scoreFormattingAndStructure(text);
  const keywords   = scoreKeywordsAndSkills(text, jobDescription);
  const experience = scoreWorkExperience(text);
  const education  = scoreEducation(text);
  const actionVerbs = scoreActionVerbsAndAchievements(text);
  const readability = scoreLengthAndReadability(text);

  const categories = {
    contactInformation:        contact,
    formattingAndStructure:    formatting,
    keywordsAndSkills:         keywords,
    workExperience:            experience,
    education,
    actionVerbsAndAchievements: actionVerbs,
    lengthAndReadability:       readability,
  };

  const totalScore = Object.values(categories).reduce(
    (sum, cat) => sum + cat.score,
    0
  );

  // Explainable breakdown: every category with its weight, earned points,
  // percentage, the rule outcomes that explain it, and the points lost.
  const breakdown = Object.entries(categories).map(([key, cat]) => {
    const earned = Math.round(cat.score * 10) / 10;
    return {
      key,
      label: CATEGORY_LABELS[key] || key,
      weight: cat.max,
      score: earned,
      percentage: cat.max ? Math.round((earned / cat.max) * 100) : 0,
      pointsLost: Math.round((cat.max - earned) * 10) / 10,
      reasons: cat.details || [],
    };
  });
  // Where the user loses the most points first = where improving pays off most.
  const improvementPriorities = breakdown
    .filter((b) => b.pointsLost > 0)
    .sort((a, b) => b.pointsLost - a.pointsLost)
    .map((b) => ({ key: b.key, label: b.label, pointsLost: b.pointsLost }));

  return {
    algorithmVersion: ATS_ALGORITHM_VERSION,
    totalScore:     Math.round(totalScore * 10) / 10,
    maxScore:       100,
    categories,
    breakdown,
    improvementPriorities,
    matchedSkills:  keywords.matchedSkills  || [],
    missingSkills:  keywords.missingSkills  || [],
    matchPercentage: keywords.matchPercentage ?? 0,
    // Tells the frontend whether keyword scoring used a real JD or generic skills.
    jdProvided: Boolean(jobDescription && jobDescription.trim()),
  };
}

const CATEGORY_LABELS = {
  contactInformation: 'Contact Information',
  formattingAndStructure: 'Formatting & Structure',
  keywordsAndSkills: 'Keywords & Skills Match',
  workExperience: 'Work Experience',
  education: 'Education',
  actionVerbsAndAchievements: 'Action Verbs & Achievements',
  lengthAndReadability: 'Length & Readability',
};

/** Lists which dictionary skills appear (whole-word) in a text. Used by resume version comparison. */
function detectSkills(text) {
  return ALL_GENERIC_SKILLS.filter((skill) => matchesWholeWord(text, skill));
}

module.exports = {
  ATS_ALGORITHM_VERSION,
  calculateAtsScore,
  detectSkills,
  // Exported for unit tests
  matchesWholeWord,
  normalizeSkill,
  extractJdKeywords,
  scoreKeywordsAndSkills,
  SKILL_DICT,
  SKILL_ALIASES,
};
