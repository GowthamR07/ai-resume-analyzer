# Lumina AI — Backend

## Setup

```bash
npm install
cp .env.example .env
# fill in GEMINI_API_KEY in .env
npm run dev
```

Server runs on `http://localhost:5000` by default.

## Endpoint

`POST /api/resume/analyze`
- multipart/form-data
- field `resume`: PDF file (required)
- field `jobDescription`: string (optional)

Response:
```json
{
  "ats": { "totalScore": 0, "maxScore": 100, "categories": {}, "matchedSkills": [], "missingSkills": [] },
  "ai": { "overallImpression": "", "strengths": [], "weaknesses": [], "suggestions": [], "recommendedRoles": [] },
  "aiError": null
}
```
