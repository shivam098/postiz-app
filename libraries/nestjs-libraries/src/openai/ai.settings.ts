import OpenAI from 'openai';

// The app talks to any OpenAI-compatible server: OpenAI by default, a model
// running on the same computer (Ollama), or GitHub Models with a GitHub
// token. Read on every call, so a change made while the app runs applies to
// the next request without a restart
export const aiSettings = () => {
  const baseURL = process.env.OPENAI_BASE_URL?.trim() || undefined;
  return {
    apiKey: process.env.OPENAI_API_KEY || 'sk-proj-',
    baseURL,
    model: process.env.OPENAI_MODEL?.trim() || 'gpt-6.2-sol',
    // the Responses API, reasoning_effort and the image models are OpenAI's
    // own, other servers only speak Chat Completions
    isOpenAI: !baseURL || new URL(baseURL).hostname === 'api.openai.com',
  };
};

// Thinking models (like the ones Ollama runs) can reason for a minute before
// every answer. OPENAI_REASONING_EFFORT, when set, is added to every Chat
// Completions request that doesn't choose its own, whichever library sends
// it ('none' turns thinking off)
export const aiFetch: typeof fetch = (input, init) => {
  const effort = process.env.OPENAI_REASONING_EFFORT?.trim();
  const url =
    typeof input === 'string'
      ? input
      : input instanceof URL
      ? input.href
      : input.url;
  if (
    effort &&
    typeof init?.body === 'string' &&
    url.split('?')[0].endsWith('/chat/completions')
  ) {
    const body = JSON.parse(init.body);
    if (body.reasoning_effort === undefined) {
      body.reasoning_effort = effort;
      init = { ...init, body: JSON.stringify(body) };
    }
  }
  return fetch(input, init);
};

export const openaiClient = () => {
  const { apiKey, baseURL } = aiSettings();
  return new OpenAI({ apiKey, baseURL, fetch: aiFetch });
};
