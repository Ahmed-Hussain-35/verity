const BASE_URL = process.env.LLM_BASE_URL || "https://api.groq.com/openai/v1";
const API_KEY = process.env.LLM_API_KEY || process.env.GROQ_API_KEY;
const MODEL = process.env.LLM_MODEL || "openai/gpt-oss-120b";

const EXPERIENCE_TEXT = {
  fresher: "fresher (0 years, recent graduate or student)",
  "1-3": "1 to 3 years of experience",
  "3-5": "3 to 5 years of experience",
  "5+": "more than 5 years of experience",
};

const ROUND_ORDER = { hr: 0, technical: 1, behavioral: 2 };
const FILLER_REGEX = /\b(um+|uh+|erm+|you know|i guess|sort of|kind of)\b/gi;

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

const clamp = (n, lo = 1, hi = 5) => Math.min(hi, Math.max(lo, Number(n) || lo));

export async function generateQuestions({ role, experience, topics = [] }) {
  const parsed = await chatJSON({
    temperature: 0.7,
    system:
      'You are a professional interviewer running a complete interview. Reply only with JSON: {"questions":[{"text":"...","topic":"...","round":"hr|technical|behavioral","difficulty":1-5}]}. Questions must be answerable by speaking (no code writing). Order: exactly 2 "hr" questions first (self introduction, motivation or strengths), then exactly 5 "technical" questions tailored to the role, experience and focus topics with rising difficulty, then exactly 2 "behavioral" situational questions (teamwork, conflict, pressure, failure). Total exactly 9.',
    user: `Role: ${role}\nExperience: ${EXPERIENCE_TEXT[experience] || EXPERIENCE_TEXT.fresher}\nFocus topics: ${
      topics.length ? topics.join(", ") : "none given, choose the core topics for this role"
    }\nGenerate the 9 questions.`,
  });

  return parsed.questions
    .slice(0, 9)
    .map((q) => {
      const round = ["hr", "technical", "behavioral"].includes(q.round) ? q.round : "technical";
      return {
        text: String(q.text),
        topic: String(q.topic || (round === "hr" ? "HR" : "General")),
        round,
        difficulty: clamp(q.difficulty, 1, 5),
      };
    })
    .sort((a, b) => ROUND_ORDER[a.round] - ROUND_ORDER[b.round]);
}

export async function scoreAnswer({ question, topic, round, answer }) {
  const rubric =
    round === "technical"
      ? "correctness = technical accuracy, clarity = how well it is explained, depth = detail and examples."
      : "correctness = relevance and honesty of the content, clarity = structure and communication, depth = specific examples and self-awareness.";

  const p = await chatJSON({
    temperature: 0,
    system: `You are a strict, fair interviewer evaluating a spoken answer (transcript). Score 1 to 5 (1 = very poor, 3 = acceptable, 5 = excellent). ${rubric} Also judge the candidate's state: confidence 1-5 (hedging, "maybe/I think" everywhere, trailing off, self-corrections lower it), confusion "none" | "mild" | "high" (high = clearly does not understand the question, rambles, contradicts themselves or answers something else). Reply only with JSON: {"correctness":n,"clarity":n,"depth":n,"confidence":n,"confusion":"none|mild|high","note":"one short sentence about the candidate's confidence and confusion on this question","feedback":"2-3 sentences: what was good, what was missing, how to improve"}.`,
    user: `Round: ${round}\nTopic: ${topic}\nQuestion: ${question}\nCandidate answer: ${answer}`,
  });

  const confusion = ["none", "mild", "high"].includes(p.confusion) ? p.confusion : "none";
  return {
    scores: {
      correctness: clamp(p.correctness),
      clarity: clamp(p.clarity),
      depth: clamp(p.depth),
    },
    analysis: {
      confidence: clamp(p.confidence),
      confusion,
      fillerWords: (answer.match(FILLER_REGEX) || []).length,
      wordCount: answer.trim().split(/\s+/).length,
      note: String(p.note || ""),
    },
    feedback: String(p.feedback || ""),
  };
}