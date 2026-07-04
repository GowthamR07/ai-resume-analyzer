const { GoogleGenAI } = require('@google/genai');

if (!process.env.GEMINI_API_KEY) {
  console.warn(
    '[config/gemini] GEMINI_API_KEY is not set. AI-powered analysis will be unavailable.'
  );
}

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const GEMINI_TIMEOUT_MS = parseInt(process.env.GEMINI_TIMEOUT_MS, 10) || 20000;
const GEMINI_PROMPT_CHAR_LIMIT =
  parseInt(process.env.GEMINI_PROMPT_CHAR_LIMIT, 10) || 12000;

module.exports = {
  ai,
  GEMINI_MODEL,
  GEMINI_TIMEOUT_MS,
  GEMINI_PROMPT_CHAR_LIMIT,
};
