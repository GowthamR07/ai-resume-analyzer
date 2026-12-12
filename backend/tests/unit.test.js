/** Unit tests (no database): skill gap tiers, version comparison, validation, extraction fixes. */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { analyzeSkillGap } = require('../src/services/skillGapService');
const { compareResumeVersions, lineDiff } = require('../src/services/versionCompareService');
const { extractJdKeywords, calculateAtsScore, normalizeSkill, ATS_ALGORITHM_VERSION } = require('../src/services/atsService');
const { normalizeEmail, validatePassword, isUuid, cleanText } = require('../src/utils/validate');

const JD = `Responsibilities:
- Use Git and GitHub for version control
- Build web applications using React and Express
Required Skills:
- Experience with object oriented programming and Java
- Understanding of REST API design and SQL
Good to Have:
- Knowledge of Docker and AWS
- Experience with CI/CD is a plus`;

describe('skill gap tiers', () => {
  const r = analyzeSkillGap('Java, SQL, React, Docker, Git. Built a REST API.', JD);
  test('required-section skills are essential', () => {
    assert.ok(r.tiers.essential.matched.includes('java'));
    assert.ok(r.tiers.essential.matched.includes('sql'));
    assert.ok(r.tiers.essential.matched.includes('rest api'));
    assert.ok(r.tiers.essential.missing.includes('object oriented'));
  });
  test('"Good to Have" and "is a plus" skills are preferred', () => {
    assert.ok(r.tiers.preferred.matched.includes('docker'));
    assert.ok(r.tiers.preferred.missing.includes('aws'));
    assert.ok(r.tiers.preferred.missing.includes('ci/cd'));
  });
  test('skills only under Responsibilities are optional', () => {
    assert.ok(r.tiers.optional.matched.includes('git'));
    assert.ok(r.tiers.optional.matched.includes('react'));
    assert.ok(r.tiers.optional.missing.includes('express'));
  });
  test('"version control" is one term: no stray "version" / "control" skills', () => {
    const all = Object.values(r.tiers).flatMap((t) => [...t.matched, ...t.missing]);
    assert.ok(!all.includes('version'));
    assert.ok(!all.includes('control'));
  });
  test('a skill in two sections gets the strongest tier', () => {
    const g = analyzeSkillGap('Java', 'About the role:\nWe use Java daily.\nRequired:\n- Java');
    assert.ok(g.tiers.essential.matched.includes('java'));
    assert.ok(!g.tiers.optional.matched.includes('java'));
  });
  test('inline cue overrides section: "Docker is a plus" under Required is preferred', () => {
    const g = analyzeSkillGap('', 'Required:\n- Java\n- Docker is a plus');
    assert.ok(g.tiers.preferred.missing.includes('docker'));
    assert.ok(g.tiers.essential.missing.includes('java'));
  });
  test('coverage percentages and weighted match are consistent', () => {
    const g = analyzeSkillGap('Java SQL', 'Required:\n- Java\n- SQL\nGood to have:\n- Docker\n- AWS');
    assert.equal(g.coverage.essential, 100);
    assert.equal(g.coverage.preferred, 0);
    assert.equal(g.coverage.weighted, Math.round(((3 * 2) / (3 * 2 + 2 * 2)) * 100));
  });
  test('alias in the JD is detected in the right tier ("k8s" -> kubernetes)', () => {
    const g = analyzeSkillGap('Kubernetes', 'Required:\n- k8s experience');
    assert.ok(g.tiers.essential.matched.includes('kubernetes'));
  });
  test('whole-word matching still applies: Java is not matched by JavaScript', () => {
    const g = analyzeSkillGap('JavaScript only', 'Required:\n- Java');
    assert.ok(g.tiers.essential.missing.includes('java'));
  });
  test('no JD -> null; priorityMissing lists essentials first', () => {
    assert.equal(analyzeSkillGap('x', ''), null);
    assert.equal(r.priorityMissing[0].tier, 'essential');
  });
});

describe('resume version comparison', () => {
  const v1 = 'Jane\nSkills: Java, SQL\nBuilt apps';
  const v2 = 'Jane\nSkills: Java, SQL, Docker, PostgreSQL\nBuilt apps\nDeployed with Docker, cutting time by 60%';
  test('reports skills added/removed and line changes', () => {
    const c = compareResumeVersions(v1, v2);
    assert.ok(c.skills.added.includes('docker'));
    assert.ok(c.skills.added.includes('postgresql'));
    assert.deepEqual(c.skills.removed, []);
    assert.equal(c.categories.length, 7);
    assert.equal(c.algorithmVersion, ATS_ALGORITHM_VERSION);
  });
  test('reversing the comparison flips the sign of the delta', () => {
    const f = compareResumeVersions(v1, v2).totalScore.delta;
    const b = compareResumeVersions(v2, v1).totalScore.delta;
    assert.equal(f, -b);
  });
  test('identical texts are "unchanged" with zero deltas', () => {
    const c = compareResumeVersions(v1, v1);
    assert.equal(c.verdict, 'unchanged');
    assert.equal(c.totalScore.delta, 0);
    assert.ok(c.categories.every((x) => x.delta === 0));
  });
  test('line diff counts added and removed lines (multiset)', () => {
    const d = lineDiff('a\nb\nb\nc', 'a\nb\nd');
    assert.equal(d.addedCount, 1);
    assert.deepEqual(d.added, ['d']);
    assert.equal(d.removedCount, 2);
    assert.deepEqual(d.removed.sort(), ['b', 'c']);
  });
  test('with a JD, gained keywords are reported', () => {
    const c = compareResumeVersions('Java', 'Java and Docker', 'Required: Java and Docker');
    assert.deepEqual(c.jdKeywords.gained, ['docker']);
  });
});

describe('keyword extraction fixes', () => {
  test('filler words of 1-2 letters are not keywords ("in", "to", "of", "or", "is", "at")', () => {
    const kws = extractJdKeywords('Experience in Java to build apps of quality. Must be able to work or learn. It is at scale.');
    for (const w of ['in', 'to', 'of', 'or', 'is', 'at', 'be', 'it']) assert.ok(!kws.includes(w), `"${w}" leaked`);
    assert.ok(kws.includes('java'));
  });
  test('real short skills still work: Go, C#, AI', () => {
    const kws = extractJdKeywords('We use Go and C# and AI');
    assert.ok(kws.includes('go'));
    assert.ok(kws.includes('c#'));
    assert.ok(kws.includes('artificial intelligence'));
  });
  test('"developer" and "engineer" are not skills', () => {
    const kws = extractJdKeywords('Java developer and QA engineer needed');
    assert.ok(!kws.includes('developer'));
    assert.ok(!kws.includes('engineer'));
  });
  test('"CV" in a JD does not become "computer vision"', () => {
    assert.equal(normalizeSkill('cv'), 'cv');
    assert.ok(!extractJdKeywords('Please send your CV to apply').includes('computer vision'));
  });
  test('"version control" does not leak "version" / "control"', () => {
    const kws = extractJdKeywords('Use version control daily');
    assert.ok(!kws.includes('version'));
    assert.ok(!kws.includes('control'));
  });
});

describe('explainable ATS result', () => {
  const r = calculateAtsScore('Jane\njane@x.com\nExperience\nBuilt Java apps 2022-2024\nEducation B.Tech 2024', 'Required: Java and Docker');
  test('carries the algorithm version', () => assert.equal(r.algorithmVersion, ATS_ALGORITHM_VERSION));
  test('breakdown weights sum to 100 and points lost = weight - score', () => {
    assert.equal(r.breakdown.reduce((s, b) => s + b.weight, 0), 100);
    for (const b of r.breakdown) assert.equal(b.pointsLost, Math.round((b.weight - b.score) * 10) / 10);
  });
  test('improvement priorities are sorted by points lost, descending', () => {
    const lost = r.improvementPriorities.map((p) => p.pointsLost);
    assert.deepEqual([...lost].sort((a, b) => b - a), lost);
  });
});

describe('input validation', () => {
  test('email normalization and rejection', () => {
    assert.equal(normalizeEmail('  Jane@Example.COM '), 'jane@example.com');
    for (const bad of ['', 'abc', 'a@b', 'a b@c.com', null, undefined, 42]) assert.throws(() => normalizeEmail(bad), /valid email/);
  });
  test('password length rules, including the 72-byte bcrypt limit', () => {
    assert.throws(() => validatePassword('short'), /at least 8/);
    assert.throws(() => validatePassword('x'.repeat(73)), /72 bytes/);
    assert.equal(validatePassword('x'.repeat(72)), 'x'.repeat(72));
  });
  test('uuid check and cleanText bounds', () => {
    assert.ok(isUuid('00000000-0000-4000-8000-000000000000'));
    assert.ok(!isUuid("1'; DROP TABLE users;--"));
    assert.throws(() => cleanText('  ', { field: 'Title', min: 1, max: 5 }), /Title/);
    assert.equal(cleanText(' ok ', { field: 'T', min: 1, max: 5 }), 'ok');
  });
});
