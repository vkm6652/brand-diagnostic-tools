'use strict';

function aiEnabled() {
  return Boolean(process.env.OPENAI_API_KEY);
}

function primaryModel() {
  return process.env.OPENAI_MODEL || 'gpt-4o-mini';
}

// The second grading pass should use a different model where possible, so that the two
// passes do not share the same blind spots.
function secondModel() {
  return process.env.OPENAI_MODEL_2 || primaryModel();
}

async function chatJson({ model, system, user, temperature = 0 }) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;
  const base = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const response = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: model || primaryModel(),
      temperature,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: typeof user === 'string' ? user : JSON.stringify(user) }
      ]
    })
  });
  if (!response.ok) {
    throw new Error(`AI service returned ${response.status}`);
  }
  const data = await response.json();
  const content = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  return JSON.parse(content || '{}');
}

module.exports = {
  aiEnabled,
  primaryModel,
  secondModel,
  chatJson
};
