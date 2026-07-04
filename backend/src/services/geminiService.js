const {
  ai,
  GEMINI_MODEL,
  GEMINI_TIMEOUT_MS,
  GEMINI_PROMPT_CHAR_LIMIT,
} = require('../config/gemini');

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    overallImpression: { type: 'string' },
    strengths: {
      type: 'array',
      items: { type: 'string' },
    },
    weaknesses: {
      type: 'array',
      items: { type: 'string' },
    },
    suggestions: {
      type: 'array',
      items: { type: 'string' },
    },
    recommendedRoles: {
      type: 'array',
      items: { type: 'string' },
    },
  },
  required: ['overallImpression', 'strengths', 'weaknesses', 'suggestions', 'recommendedRoles'],
};

function buildPrompt(resumeText, jobDescription) {
  const truncatedText = resumeText.slice(0, GEMINI_PROMPT_CHAR_LIMIT);

  let prompt = `You are an expert resume reviewer and career coach. Analyze the following resume text and provide structured, actionable feedback.

Resume text:
"""
${truncatedText}
"""
`;

  if (jobDescription && jobDescription.trim()) {
    prompt += `
Target job description:
"""
${jobDescription.slice(0, 3000)}
"""

Evaluate how well the resume aligns with this specific job description.
`;
  }

  prompt += `
Respond with a JSON object matching this shape:
{
  "overallImpression": string,
  "strengths": string[],
  "weaknesses": string[],
  "suggestions": string[],
  "recommendedRoles": string[]
}
Keep each array to at most 6 concise items.`;

  return prompt;
}

/**
 * Calls Gemini to generate structured resume feedback.
 * Fails gracefully: on any error (timeout, API failure, missing key,
 * malformed JSON) this resolves to { ai: null, aiError } rather than
 * throwing, so the ATS results are never blocked by an AI outage.
 */
async function analyzeResumeWithGemini(resumeText, jobDescription) {
  if (!process.env.GEMINI_API_KEY) {
    return { ai: null, aiError: 'Gemini API key is not configured' };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);

  try {
    const prompt = buildPrompt(resumeText, jobDescription);

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: RESPONSE_SCHEMA,
      },
      // AbortController signal is forwarded to the underlying HTTP request
      abortSignal: controller.signal,
    });

    const rawText =
      response?.text ??
      response?.candidates?.[0]?.content?.parts?.[0]?.text ??
      '';

    if (!rawText) {
      return { ai: null, aiError: 'Gemini returned an empty response' };
    }

    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (parseErr) {
      return { ai: null, aiError: 'Failed to parse Gemini response as JSON' };
    }

    return { ai: parsed, aiError: null };
  } catch (err) {
    const isAbort = err.name === 'AbortError';
    console.error('[geminiService] Gemini request failed:', err.message);
    return {
      ai: null,
      aiError: isAbort
        ? 'AI analysis timed out'
        : 'AI analysis is temporarily unavailable',
    };
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = {
  analyzeResumeWithGemini,
};
