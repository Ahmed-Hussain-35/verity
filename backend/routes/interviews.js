import { Router } from "express";
import Interview from "../models/Interview.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { generateQuestions, generateExtraQuestion, scoreAnswer } from "../services/llm.js";

const router = Router();
router.use(requireAuth);

const EXPERIENCES = ["fresher", "1-3", "3-5", "5+"];
const ROUNDS = ["hr", "technical", "behavioral"];

// fixed mode: this many questions per round
const FIXED_COUNTS = { hr: 3, technical: 6, behavioral: 3 };
// dynamic mode: start with min, the server may add more up to max
const DYNAMIC = {
  hr: { min: 2, max: 5 },
  technical: { min: 5, max: 12 },
  behavioral: { min: 2, max: 5 },
};

function parseRounds(input, mode) {
  const picked = Array.isArray(input) ? input : ROUNDS;
  const out = {};
  for (const r of ROUNDS) {
    out[r] = picked.includes(r) ? (mode === "dynamic" ? DYNAMIC[r].min : FIXED_COUNTS[r]) : 0;
  }
  return out;
}

// questions this candidate was already asked, per round (newest first, max 40 each)
async function loadAvoid(userId) {
  const past = await Interview.find({ candidate: userId })
    .sort({ createdAt: -1 })
    .limit(10)
    .select("questions.text questions.round");
  const avoid = { hr: [], technical: [], behavioral: [] };
  for (const interview of past) {
    for (const q of interview.questions) {
      if (avoid[q.round] && avoid[q.round].length < 40) avoid[q.round].push(q.text);
    }
  }
  return avoid;
}

const answerScore = (q) => (q.scores.correctness + q.scores.clarity + q.scores.depth) / 3;
const mean = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);

function summarizeRound(roundQs) {
  const answered = roundQs.filter((x) => x.scores?.correctness);
  return {
    questions: roundQs.length,
    avgScore: +mean(answered.map(answerScore)).toFixed(2),
    avgConfidence: +mean(answered.map((x) => x.analysis?.confidence || 0)).toFixed(2),
    confusedOn: answered
      .filter((x) => x.analysis?.confusion && x.analysis.confusion !== "none")
      .map((x) => x.topic),
    weakTopics: answered.filter((x) => answerScore(x) < 3).map((x) => x.topic),
  };
}

// dynamic mode: should this round get another question?
function decideNext(roundQs, max) {
  if (roundQs.length >= max) return { more: false };

  const avg = mean(roundQs.map(answerScore));
  const last = roundQs[roundQs.length - 1];
  const lastScore = answerScore(last);
  const shaky = roundQs
    .slice(-2)
    .some((x) => (x.analysis?.confusion && x.analysis.confusion !== "none") || (x.analysis?.confidence || 5) <= 2);
  const uncertain = avg >= 2.5 && avg <= 3.7;

  // clearly strong or clearly weak with steady confidence: enough evidence, end the round
  if (!uncertain && !shaky) return { more: false };

  const probe = last.analysis?.confusion === "high" || lastScore < 2.5;
  const difficulty = Math.min(5, Math.max(1, Math.round((last.difficulty || 3) + (lastScore >= 4 ? 1 : lastScore < 2.5 ? -1 : 0))));
  const weakest = roundQs.reduce((w, x) => (answerScore(x) < answerScore(w) ? x : w), roundQs[0]);

  return { more: true, probe, difficulty, focusTopic: weakest.topic };
}

function extraHint(round, d) {
  if (round === "technical") {
    return d.probe
      ? `Target difficulty ${d.difficulty}. The candidate struggled with "${d.focusTopic}". Ask a simpler, more guided question on the same topic to find out what they actually know.`
      : `Target difficulty ${d.difficulty}. Ask a new question on "${d.focusTopic}" or a closely related topic to clarify the candidate's level.`;
  }
  return d.probe
    ? "Ask a gentler, more concrete question on a theme not covered yet, so the candidate can show real experience."
    : "Ask a question on a theme not covered yet.";
}

router.post("/", requireRole("candidate"), async (req, res) => {
  try {
    const { role, experience } = req.body;
    if (!role?.trim()) return res.status(400).json({ error: "Role is required" });
    const exp = EXPERIENCES.includes(experience) ? experience : "fresher";
    const mode = req.body.mode === "dynamic" ? "dynamic" : "fixed";

    const rounds = parseRounds(req.body.rounds, mode);
    if (!rounds.hr && !rounds.technical && !rounds.behavioral)
      return res.status(400).json({ error: "Select at least one round" });

    let topics = req.body.topics || [];
    if (typeof topics === "string") topics = topics.split(",");
    topics = topics.map((t) => String(t).trim()).filter(Boolean).slice(0, 6);

    const avoid = await loadAvoid(req.user.id);
    const questions = await generateQuestions({
      role: role.trim(),
      experience: exp,
      topics,
      rounds,
      avoid,
    });
    if (!questions.length)
      return res.status(502).json({ error: "Could not generate questions, try again" });

    const interview = await Interview.create({
      candidate: req.user.id,
      role: role.trim(),
      experience: exp,
      topics,
      mode,
      config: rounds,
      questions,
    });
    res.json(interview);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get("/", async (req, res) => {
  const list = await Interview.find({ candidate: req.user.id })
    .select("role experience mode status config createdAt")
    .sort({ createdAt: -1 });
  res.json(list);
});

router.get("/:id", async (req, res) => {
  try {
    const interview = await Interview.findOne({ _id: req.params.id, candidate: req.user.id });
    if (!interview) return res.status(404).json({ error: "Not found" });
    res.json(interview);
  } catch {
    res.status(400).json({ error: "Invalid id" });
  }
});

router.post("/:id/answer", requireRole("candidate"), async (req, res) => {
  try {
    const { questionId, answer } = req.body;
    if (!questionId || !answer?.trim())
      return res.status(400).json({ error: "questionId and answer are required" });

    const interview = await Interview.findOne({ _id: req.params.id, candidate: req.user.id });
    if (!interview) return res.status(404).json({ error: "Not found" });

    const q = interview.questions.id(questionId);
    if (!q) return res.status(404).json({ error: "Question not found" });

    const result = await scoreAnswer({
      question: q.text,
      topic: q.topic,
      round: q.round,
      answer,
    });
    q.transcript = answer;
    q.scores = result.scores;
    q.analysis = result.analysis;
    q.feedback = result.feedback;

    // has the candidate finished every question this round has so far?
    const roundQs = interview.questions.filter((x) => x.round === q.round);
    const roundDone = roundQs.every((x) => x.scores?.correctness);
    let extraAdded = false;

    if (roundDone && interview.mode === "dynamic") {
      const decision = decideNext(roundQs, DYNAMIC[q.round].max);
      if (decision.more) {
        try {
          const avoid = await loadAvoid(req.user.id);
          const extra = await generateExtraQuestion({
            round: q.round,
            role: interview.role,
            experience: interview.experience,
            topics: interview.topics,
            avoid: avoid[q.round],
            hint: extraHint(q.round, decision),
            difficulty: q.round === "technical" ? decision.difficulty : undefined,
          });
          if (extra) {
            const lastIdx = interview.questions.map((x) => x.round).lastIndexOf(q.round);
            interview.questions.splice(lastIdx + 1, 0, extra);
            extraAdded = true;
          }
        } catch {
          // if generating an extra question fails, simply end the round
        }
      }
    }

    const roundComplete = roundDone && !extraAdded;
    interview.status = interview.questions.every((x) => x.scores?.correctness)
      ? "completed"
      : "in_progress";
    await interview.save();

    res.json({
      question: q,
      status: interview.status,
      roundComplete,
      extraAdded,
      summary: roundComplete ? summarizeRound(roundQs) : null,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});
router.post("/:id/finish", requireRole("candidate"), async (req, res) => {
  try {
    const interview = await Interview.findOne({ _id: req.params.id, candidate: req.user.id });
    if (!interview) return res.status(404).json({ error: "Not found" });
    interview.status = "completed";
    await interview.save();
    res.json({ status: interview.status });
  } catch {
    res.status(400).json({ error: "Invalid id" });
  }
});

export default router;