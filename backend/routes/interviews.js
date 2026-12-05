import { Router } from "express";
import Interview from "../models/Interview.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { generateQuestions, scoreAnswer } from "../services/llm.js";

const router = Router();
router.use(requireAuth);

const EXPERIENCES = ["fresher", "1-3", "3-5", "5+"];

router.post("/", requireRole("candidate"), async (req, res) => {
  try {
    const { role, experience } = req.body;
    if (!role?.trim()) return res.status(400).json({ error: "Role is required" });
    const exp = EXPERIENCES.includes(experience) ? experience : "fresher";

    let topics = req.body.topics || [];
    if (typeof topics === "string") topics = topics.split(",");
    topics = topics.map((t) => String(t).trim()).filter(Boolean).slice(0, 6);

    const questions = await generateQuestions({ role: role.trim(), experience: exp, topics });
    const interview = await Interview.create({
      candidate: req.user.id,
      role: role.trim(),
      experience: exp,
      topics,
      questions,
    });
    res.json(interview);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get("/", async (req, res) => {
  const list = await Interview.find({ candidate: req.user.id })
    .select("role experience status createdAt")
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
    interview.status = interview.questions.every((x) => x.scores?.correctness)
      ? "completed"
      : "in_progress";
    await interview.save();

    res.json({ question: q, status: interview.status });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

export default router;