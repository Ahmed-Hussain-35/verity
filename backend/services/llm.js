const BASE_URL = process.env.LLM_BASE_URL || "https://api.groq.com/openai/v1";
const API_KEY = process.env.LLM_API_KEY || process.env.GROQ_API_KEY;
const MODEL = process.env.LLM_MODEL || "openai/gpt-oss-120b";

async function chatJSON({ system, user, temperature }) {
  const res = await fetch(`${BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${API_KEY}`,
    },
    body: JSON.stringify({
      model: MODEL,
      temperature,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });
  if (!res.ok) throw new Error(`LLM ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return JSON.parse(data.choices[0].message.content);
}

export async function generateQuestions({ role, level, count = 5 }) {
  const parsed = await chatJSON({
    temperature: 0.7,
    system:
      'You are a professional technical interviewer. Reply only with JSON: {"questions":[{"text":"...","topic":"...","difficulty":1-5}]}. Questions must be spoken-answer friendly (no code writing), cover different topics, and increase in difficulty.',
    user: `Generate ${count} interview questions for a ${level} ${role}.`,
  });
  return parsed.questions.slice(0, count).map((q) => ({
    text: String(q.text),
    topic: String(q.topic),
    difficulty: Math.min(5, Math.max(1, Number(q.difficulty) || 3)),
  }));
}

export async function scoreAnswer({ question, topic, answer }) {
  const p = await chatJSON({
    temperature: 0,
    system:
      'You are a strict, fair technical interviewer. Score the candidate answer from 1 to 5 on correctness, clarity and depth (1 = very poor, 3 = acceptable, 5 = excellent). Reply only with JSON: {"correctness":n,"clarity":n,"depth":n,"feedback":"2-3 sentences: what was good, what was missing, how to improve"}.',
    user: `Topic: ${topic}\nQuestion: ${question}\nCandidate answer: ${answer}`,
  });
  const clamp = (n) => Math.min(5, Math.max(1, Number(n) || 1));
  return {
    scores: {
      correctness: clamp(p.correctness),
      clarity: clamp(p.clarity),
      depth: clamp(p.depth),
    },
    feedback: String(p.feedback || ""),
  };
}