/**
 * npm run ai:check — makes ONE tiny real request per configured model using your .env settings and
 * reports whether each model works for your API key. It prints the classified result, never the key.
 */
require('dotenv').config();
const { getGeminiConfig, getClient } = require('../src/config/gemini');
const { classifyError, messageFor, redact } = require('../src/services/geminiErrors');

(async () => {
  const cfg = getGeminiConfig();
  console.log(`API key set: ${cfg.apiKey ? 'yes' : 'NO'}`);
  console.log(`Primary model: ${cfg.model}`);
  console.log(`Fallback models: ${cfg.fallbackModels.join(', ') || '(none)'}`);
  if (!cfg.apiKey) { console.error('\nSet GEMINI_API_KEY in backend/.env'); process.exit(2); }

  const client = getClient(cfg);
  let anyOk = false;
  for (const model of [cfg.model, ...cfg.fallbackModels]) {
    const t0 = Date.now();
    try {
      const r = await client.models.generateContent({ model, contents: 'Reply with the single word OK.' });
      console.log(`  [OK]   ${model} (${Date.now() - t0} ms) -> "${String(r.text || '').trim().slice(0, 20)}"`);
      anyOk = true;
    } catch (err) {
      const c = classifyError(err);
      console.log(`  [FAIL] ${model}: ${c.code}${c.status ? ` (HTTP ${c.status})` : ''} - ${messageFor(c.code)}`);
      console.log(`         detail: ${redact(err && err.message)}`);
    }
  }
  process.exit(anyOk ? 0 : 1);
})();
