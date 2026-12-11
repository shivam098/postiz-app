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

export const openaiClient = () => {
  const { apiKey, baseURL } = aiSettings();
  return new OpenAI({ apiKey, baseURL });
};
