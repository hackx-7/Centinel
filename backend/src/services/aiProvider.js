const OpenAI = require('openai');
const { GoogleGenerativeAI } = require('@google/generative-ai');

const PROVIDER_ORDER = ['groq', 'deepseek', 'gemini'];

const PROVIDER_CONFIG = {
  groq: {
    baseURL: 'https://api.groq.com/openai/v1',
    envKey: 'GROQ_API_KEY',
    defaultModel: 'llama-3.3-70b-versatile',
  },
  deepseek: {
    baseURL: 'https://api.deepseek.com/v1',
    envKey: 'DEEPSEEK_API_KEY',
    defaultModel: 'deepseek-chat',
  },
  gemini: {
    envKey: 'GEMINI_API_KEY',
    defaultModel: 'gemini-2.5-flash',
  },
};

const clients = {};

const providerState = {};
for (const p of PROVIDER_ORDER) {
  providerState[p] = { skipUntil: 0, reason: null };
}

function getClient(provider) {
  if (clients[provider]) return clients[provider];

  const config = PROVIDER_CONFIG[provider];

  if (provider === 'gemini') {
    clients[provider] = new GoogleGenerativeAI(process.env[config.envKey] || 'dummy_key');
  } else {
    clients[provider] = new OpenAI({
      baseURL: config.baseURL,
      apiKey: process.env[config.envKey],
    });
  }

  return clients[provider];
}

function getModel(provider) {
  const config = PROVIDER_CONFIG[provider];
  return process.env[`AI_${provider.toUpperCase()}_MODEL`] || config.defaultModel;
}

function cleanResponse(text) {
  return text.replace(/```json/g, '').replace(/```/g, '').trim();
}

function raceWithTimeout(promise, ms) {
  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(() => reject(new Error('AI Timeout')), ms)
  );
  return Promise.race([promise, timeoutPromise]);
}

async function callProvider(provider, prompt, timeout, structured = false) {
  const client = getClient(provider);

  if (provider === 'gemini') {
    const genConfig = structured ? { responseMimeType: 'application/json' } : {};
    const model = client.getGenerativeModel({ model: getModel('gemini'), generationConfig: genConfig });
    const result = await raceWithTimeout(model.generateContent(prompt), timeout);
    return cleanResponse(result.response.text());
  }

  const extraParams = structured ? { response_format: { type: 'json_object' } } : {};
  const result = await raceWithTimeout(
    client.chat.completions.create({
      model: getModel(provider),
      messages: [{ role: 'user', content: prompt }],
      ...extraParams,
    }),
    timeout
  );
  return cleanResponse(result.choices[0].message.content);
}

function markProviderFailure(provider, error) {
  const msg = error.message || '';
  const state = providerState[provider];

  if (msg.includes('402') || msg.includes('Insufficient Balance')) {
    state.skipUntil = Infinity;
    state.reason = 'out of credits';
    console.warn(`[AI] ${provider} exhausted (${state.reason}) — not retrying this session`);
  } else if (msg === 'AI Timeout') {
    state.skipUntil = Date.now() + 30000;
    state.reason = 'timeout';
    console.warn(`[AI] ${provider} timed out — skipping for 30s`);
  } else {
    state.skipUntil = Date.now() + 10000;
    state.reason = msg.slice(0, 50);
    console.warn(`[AI] ${provider} failed (${state.reason}) — skipping for 10s`);
  }
}

function markProviderSuccess(provider) {
  const state = providerState[provider];
  if (state.skipUntil !== 0) {
    state.skipUntil = 0;
    state.reason = null;
    console.log(`[AI] ${provider} recovered — will be retried on next call`);
  }
}

async function generateContent(prompt, { timeout = 5000, purpose = 'general' } = {}) {
  let lastError;

  for (const provider of PROVIDER_ORDER) {
    const config = PROVIDER_CONFIG[provider];
    if (!process.env[config.envKey]) {
      continue;
    }

    const state = providerState[provider];
    if (Date.now() < state.skipUntil) {
      console.log(`[AI/${purpose}] ${provider} skipped (${state.reason || 'cooldown'})`);
      continue;
    }

    try {
      const text = await callProvider(provider, prompt, timeout, false);
      markProviderSuccess(provider);
      return { text, provider };
    } catch (error) {
      markProviderFailure(provider, error);
      lastError = error;
    }
  }

  throw new Error(`All AI providers failed. Last error: ${lastError?.message || 'Unknown'}`);
}

async function generateStructuredContent(prompt, { timeout = 5000, purpose = 'command' } = {}) {
  let lastError;

  for (const provider of PROVIDER_ORDER) {
    const config = PROVIDER_CONFIG[provider];
    if (!process.env[config.envKey]) {
      continue;
    }

    const state = providerState[provider];
    if (Date.now() < state.skipUntil) {
      console.log(`[AI/${purpose}] ${provider} skipped (${state.reason || 'cooldown'})`);
      continue;
    }

    try {
      const text = await callProvider(provider, prompt, timeout, true);
      markProviderSuccess(provider);
      // Validate the returned text is parseable JSON
      const parsed = JSON.parse(text);
      return { parsed, provider };
    } catch (error) {
      markProviderFailure(provider, error);
      lastError = error;
    }
  }

  throw new Error(`All AI providers failed. Last error: ${lastError?.message || 'Unknown'}`);
}

module.exports = { generateContent, generateStructuredContent };
