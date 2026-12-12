const { scoreKeywordsAndSkills } = require('./src/services/atsService');

const resume = 'Skills: JavaScript, React, Node.js. Good communication, going forward with SQL.';
const jd = 'Looking for a Java developer with C, Go and SQL skills.';

const r = scoreKeywordsAndSkills(resume, jd);
console.log('Matched:', r.matchedSkills);
console.log('Missing:', r.missingSkills);
console.log('Match %:', r.matchPercentage);
