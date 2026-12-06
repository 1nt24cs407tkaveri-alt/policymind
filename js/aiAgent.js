/* =============================================
   js/aiAgent.js  —  LLM calls (Dify → Llama on Groq)
   =============================================
   Shared by the Epidemic Simulator report and the General Policy Agent.

   NOTE: This calls Dify directly from the browser, so the API key is
   visible in client-side code. That is fine for local development or a
   class demo, but do NOT deploy this publicly or commit the key to a
   public repo. For a real deployment, move the fetch into a small backend
   proxy. If this key has been shared anywhere, rotate it in Dify.
*/

const DIFY_API_URL = 'https://api.dify.ai/v1'; // change if self-hosting Dify
const DIFY_API_KEY = 'app-UZeCH6QX4PDJEsAjnXefMwbM';

/* The model sometimes answers with "which epidemic do you mean?" when it
   thinks it has too little context. These rules stop that: the model is
   told never to ask, and we detect + retry if it does anyway. */
const NO_QUESTIONS_RULE =
  'IMPORTANT: Write the complete answer immediately. Never ask the user questions, never ask for more information, and never reply with an offer to help. ' +
  'If a detail is missing, state a reasonable assumption in one short phrase and continue.';

const CLARIFY_PATTERN = new RegExp(
  [
    'could you (please )?(let me know|tell me|share|clarify|provide)',
    'can you (please )?(tell|share|clarify|provide|let me know)',
    "i(’|')?ll need to know",
    'i need to know',
    "i(’|')?m happy to (draft|write|help|create)",
    'which (epidemic|disease|condition|problem|topic)',
    'what (disease|epidemic|condition|problem|topic)',
    'once you (tell|let|share|provide)',
    'with that information, i can',
  ].join('|'),
  'i'
);

/** True when the reply is a question back to the user instead of an answer. */
function looksLikeClarification(text) {
  const t = (text || '').trim();
  if (!t) return true;
  return t.length < 1200 && CLARIFY_PATTERN.test(t);
}

<<<<<<< HEAD
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Dify wraps Groq's 429 inside a 400, so check the body as well as the status. */
function isRateLimited(status, body) {
  return status === 429 || /rate.?limit|rate_limit_exceeded|\b429\b/i.test(body || '');
}

/** Reads Groq's "try again in 810ms / 2.5s" hint; falls back to exponential backoff. */
function retryDelayMs(body, attempt) {
  const m = /try again in\s+([\d.]+)\s*(ms|s)\b/i.exec(body || '');
  if (m) {
    const ms = m[2].toLowerCase() === 's' ? parseFloat(m[1]) * 1000 : parseFloat(m[1]);
    return Math.ceil(ms) + 500; // small safety margin
  }
  return 2000 * 2 ** attempt;
}

/** One call to the Dify completion endpoint. Retries automatically on rate limits. */
async function callDify({ systemPrompt, userContent, userId }, maxRetries = 4) {
=======
/** One call to the Dify completion endpoint. Returns the answer text. */
async function callDify({ systemPrompt, userContent, userId }) {
>>>>>>> d3ef2dba9e9086d6338ed97553415576ce794487
  if (DIFY_API_KEY === 'REPLACE_WITH_YOUR_DIFY_APP_KEY') {
    throw new Error('Set DIFY_API_KEY in js/aiAgent.js before generating a report.');
  }

<<<<<<< HEAD
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(`${DIFY_API_URL}/completion-messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${DIFY_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        inputs: { system_prompt: systemPrompt, user_content: userContent },
        response_mode: 'blocking',
        user: userId || 'policymind-user',
      }),
    });

    if (response.ok) {
      const data = await response.json();
      return (data.answer || '').trim();
    }

    const errBody = await response.text();

    if (isRateLimited(response.status, errBody)) {
      if (attempt < maxRetries) {
        await sleep(retryDelayMs(errBody, attempt));
        continue;
      }
      throw new Error('The model provider is rate limiting requests (Groq free-tier token limit). Wait a minute and try again, or upgrade the Groq tier.');
=======
  const response = await fetch(`${DIFY_API_URL}/completion-messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${DIFY_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      inputs: { system_prompt: systemPrompt, user_content: userContent },
      response_mode: 'blocking',
      user: userId || 'policymind-user',
    }),
  });

  if (!response.ok) {
    const errBody = await response.text();
    if (response.status === 429) {
      throw new Error('The model provider is rate limiting requests. Wait a few seconds and try again.');
>>>>>>> d3ef2dba9e9086d6338ed97553415576ce794487
    }
    if (response.status === 401) {
      throw new Error('The Dify API key was rejected. Check DIFY_API_KEY in js/aiAgent.js.');
    }
    throw new Error(`AI request failed (${response.status}): ${errBody}`);
  }
<<<<<<< HEAD
=======

  const data = await response.json();
  return (data.answer || '').trim();
>>>>>>> d3ef2dba9e9086d6338ed97553415576ce794487
}

/** Simulation facts the model needs. Always included, even with a custom prompt. */
function buildSimContext(r, policies) {
  return `SIMULATION DATA:
- Model: ${r.model}
- Population (N): ${r.N.toLocaleString()}
- Basic reproduction number (R0): ${r.R0}
- Peak infections: ${r.peakI.toLocaleString()} on day ${r.peakDay} (${((r.peakI / r.N) * 100).toFixed(1)}% of population)
- Final attack rate: ${((r.finalR / r.N) * 100).toFixed(1)}% of population affected
- Simulation length: ${r.ts.length} days

CANDIDATE POLICIES ALREADY IDENTIFIED:
${policies.map((p) => `- ${p.title}: ${p.body}`).join('\n')}`;
}

function buildDefaultPrompt(r, policies) {
  return `You are an epidemic policy advisor. Based on the simulation data below, write a complete, well-structured policy report for a city health department. Use clear section headings, plain language, and be specific with numbers where given.

${buildSimContext(r, policies)}

Write the report with these sections:
1. Executive Summary (2-3 sentences)
2. Risk Assessment (interpret R0 and peak numbers)
3. Recommended Interventions (rank the candidate policies above by priority, and justify each)
4. Herd Immunity & Vaccination Targets (compute from R0)
5. Confidence & Caveats (note this is a simulation, not a real-world forecast)

Keep the whole report under 500 words.

${NO_QUESTIONS_RULE}`;
}

/**
 * Generates the written report for a simulation run.
 * A custom prompt only adds focus: the simulation data is always attached,
 * so the model never has to ask which epidemic is meant.
 */
async function generateAIReport(simResult, policies, customPrompt) {
  const custom = (customPrompt || '').trim();
  const userContent = custom
    ? `${custom}\n\n${buildSimContext(simResult, policies)}\n\n${NO_QUESTIONS_RULE}`
    : buildDefaultPrompt(simResult, policies);

  const systemPrompt =
    'You are an epidemic policy advisor. Write a complete, well-structured, plain-language policy report from the data provided. ' +
    NO_QUESTIONS_RULE;

  let answer = await callDify({ systemPrompt, userContent, userId: 'policymind-simulator' });

  if (looksLikeClarification(answer)) {
    // Retry once with the default prompt, which always contains every number.
    answer = await callDify({
      systemPrompt,
      userContent:
        buildDefaultPrompt(simResult, policies) +
        '\n\nThe data above is complete. Do not ask which epidemic is meant. Begin the report now with the heading "Executive Summary".',
      userId: 'policymind-simulator',
    });
  }

  if (!answer || looksLikeClarification(answer)) {
    throw new Error('The model did not return a report. Select Generate again.');
  }
  return answer;
}
