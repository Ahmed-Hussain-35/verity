const BASE_URL = process.env.LLM_BASE_URL || "https://api.groq.com/openai/v1";
const API_KEY = process.env.LLM_API_KEY || process.env.GROQ_API_KEY;
const MODEL = process.env.LLM_MODEL || "openai/gpt-oss-120b";

const EXPERIENCE_TEXT = {
  fresher: "fresher (0 years, recent graduate or student)",
  "1-3": "1 to 3 years of experience",
  "3-5": "3 to 5 years of experience",
  "5+": "more than 5 years of experience",
};

const DIFFICULTY_RANGE = { fresher: [1, 3], "1-3": [2, 4], "3-5": [3, 5], "5+": [4, 5] };

const ROUND_ORDER = ["hr", "technical", "behavioral"];
const FILLER_REGEX = /\b(um+|uh+|erm+|you know|i guess|sort of|kind of)\b/gi;

const HR_THEMES = [
  "self introduction and background",
  "why this role and this field",
  "career goals in the next 3 to 5 years",
  "key strengths",
  "weaknesses and how they work on them",
  "ideal work environment and team style",
  "willingness to relocate or work flexible hours",
  "what they know about the industry and company types they target",
  "how they keep learning new things",
  "salary expectations and negotiation",
  "interests and activities outside work or studies",
  "what motivates them day to day",
];

const BEHAVIORAL_THEMES = [
  "a conflict with a teammate",
  "a failure and what they learned",
  "working under a tight deadline or pressure",
  "taking initiative or leadership",
  "receiving critical feedback",
  "disagreeing with a senior or manager",
  "handling an unclear or ambiguous task",
  "helping a struggling colleague",
  "going beyond what was expected",
  "making a decision with incomplete information",
  "juggling multiple priorities",
  "adapting to a sudden change",
];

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
const shuffle = (arr) => [...arr].sort(() => Math.random() - 0.5);

function wordSet(text) {
  return new Set(
    String(text)
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 3)
  );
}

function similarity(a, b) {
  const A = wordSet(a);
  const B = wordSet(b);
  if (!A.size || !B.size) return 0;
  let common = 0;
  A.forEach((w) => {
    if (B.has(w)) common++;
  });
  return common / (A.size + B.size - common);
}

const tooSimilar = (text, list) => list.some((old) => similarity(text, old) >= 0.5);

function buildPrompt(round, { role, experience, topics, ask, themes, avoid, hint, difficulty }) {
  const exp = EXPERIENCE_TEXT[experience] || EXPERIENCE_TEXT.fresher;
  const avoidText = avoid.length
    ? `Never repeat or rephrase any of these earlier questions:\n- ${avoid.slice(-40).join("\n- ")}`
    : "There are no earlier questions to avoid.";
  const hintText = hint ? `\nExtra instruction: ${hint}` : "";

  if (round === "hr") {
    return {
      system: `You are an HR interviewer. Write exactly ${ask} HR round questions. Each question must cover a DIFFERENT theme from this list, in this order: ${themes.join("; ")}. Questions must be natural, specific and answerable by speaking. No technical or situational questions. Reply only with JSON: {"questions":[{"text":"...","topic":"short theme label"}]}.`,
      user: `Candidate: ${exp}, applying for ${role}.\n${avoidText}${hintText}`,
    };
  }

  if (round === "behavioral") {
    return {
      system: `You are an interviewer running a behavioral round. Write exactly ${ask} situational questions ("Tell me about a time..." or "What would you do if..."). Each question must cover a DIFFERENT theme from this list, in this order: ${themes.join("; ")}. Reply only with JSON: {"questions":[{"text":"...","topic":"short theme label"}]}.`,
      user: `Candidate: ${exp}, applying for ${role}.\n${avoidText}${hintText}`,
    };
  }

  const [lo, hi] = difficulty
    ? [difficulty, difficulty]
    : DIFFICULTY_RANGE[experience] || DIFFICULTY_RANGE.fresher;
  return {
    system: `You are a technical interviewer. Write exactly ${ask} technical questions for the role, answerable by speaking (no code writing). Each question must cover a DIFFERENT sub-topic unless told otherwise. Difficulty is on a 1-5 scale and must go from ${lo} to ${hi} across the questions. Reply only with JSON: {"questions":[{"text":"...","topic":"...","difficulty":1-5}]}.`,
    user: `Role: ${role}\nExperience: ${exp}\nFocus topics: ${
      topics.length ? `spread the questions across: ${topics.join(", ")}` : "none given, choose the core topics for this role"
    }\n${avoidText}${hintText}`,
  };
}

async function generateRound(round, { role, experience, topics, count, avoid, hint, difficulty }) {
  const collected = [];

  for (let attempt = 0; attempt < 2 && collected.length < count; attempt++) {
    const ask = count - collected.length + 2;
    const themes =
      round === "technical"
        ? []
        : shuffle(round === "hr" ? HR_THEMES : BEHAVIORAL_THEMES).slice(0, ask);
    const { system, user } = buildPrompt(round, {
      role,
      experience,
      topics,
      ask,
      themes,
      avoid: [...avoid, ...collected.map((q) => q.text)],
      hint,
      difficulty,
    });

    const parsed = await chatJSON({
      system,
      user,
      temperature: round === "technical" ? 0.8 : 0.95,
    });

    for (const q of parsed.questions || []) {
      const text = String(q.text || "").trim();
      if (!text) continue;
      if (tooSimilar(text, [...avoid, ...collected.map((c) => c.text)])) continue;
      collected.push({
        text,
        topic: String(q.topic || (round === "technical" ? "General" : round)),
        round,
        difficulty:
          round === "technical" ? difficulty || clamp(q.difficulty, 1, 5) : round === "hr" ? 2 : 3,
      });
      if (collected.length === count) break;
    }
  }
  return collected;
}

export async function generateQuestions({ role, experience, topics = [], rounds, avoid = {} }) {
  const active = ROUND_ORDER.filter((r) => rounds[r] > 0);
  const results = await Promise.all(
    active.map((r) =>
      generateRound(r, { role, experience, topics, count: rounds[r], avoid: avoid[r] || [] })
    )
  );
  return results.flat();
}

// one extra question for dynamic mode
export async function generateExtraQuestion({
  round,
  role,
  experience,
  topics = [],
  avoid = [],
  hint,
  difficulty,
}) {
  const [q] = await generateRound(round, {
    role,
    experience,
    topics,
    count: 1,
    avoid,
    hint,
    difficulty,
  });
  return q || null;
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