/**
 * Minimal Groq client for the staff AI assistant.
 *
 * Groq exposes an OpenAI-compatible chat completions endpoint, so no SDK is
 * needed — Node 22+ ships `fetch`. The API key stays on the server and is read
 * from GROQ_API_KEY (never sent to the browser).
 */

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const DEFAULT_MODEL = 'openai/gpt-oss-120b';
const DEFAULT_TIMEOUT_MS = 25_000;

export function hasGroqKey() {
  return Boolean(process.env.GROQ_API_KEY?.trim());
}

export async function groqChat(
  messages,
  { model = process.env.GROQ_MODEL?.trim() || DEFAULT_MODEL, timeoutMs = DEFAULT_TIMEOUT_MS } = {}
) {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) throw new Error('GROQ_API_KEY is not configured.');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const body = {
      model,
      messages,
      temperature: 0.4,
      max_tokens: 800,
    };

    // gpt-oss models spend part of the token budget on reasoning. "low" keeps
    // replies fast and leaves room for the visible answer.
    if (model.includes('gpt-oss')) body.reasoning_effort = 'low';

    const response = await fetch(GROQ_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(
        `Groq returned HTTP ${response.status}${detail ? `: ${detail.slice(0, 300)}` : ''}`
      );
    }

    const payload = await response.json();
    const reply = payload?.choices?.[0]?.message?.content;

    if (typeof reply !== 'string' || !reply.trim()) {
      throw new Error('Groq returned an empty reply.');
    }

    return reply.trim();
  } finally {
    clearTimeout(timer);
  }
}
