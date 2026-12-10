import mongoose from "mongoose";

const questionSchema = new mongoose.Schema({
  text: { type: String, required: true },
  topic: { type: String, required: true },
  round: { type: String, enum: ["hr", "technical", "behavioral"], default: "technical" },
  difficulty: { type: Number, min: 1, max: 5, default: 3 },
  transcript: { type: String, default: "" },
  scores: {
    correctness: Number,
    clarity: Number,
    depth: Number,
  },
  analysis: {
    confidence: Number,
    confusion: { type: String, enum: ["none", "mild", "high"] },
    fillerWords: Number,
    wordCount: Number,
    note: String,
  },
  feedback: { type: String, default: "" },
});

const interviewSchema = new mongoose.Schema(
  {
    candidate: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    application: { type: mongoose.Schema.Types.ObjectId, ref: "Application" },
    job: { type: mongoose.Schema.Types.ObjectId, ref: "Job" },
    role: { type: String, required: true, trim: true },
    experience: { type: String, enum: ["fresher", "1-3", "3-5", "5+"], default: "fresher" },
    topics: [String],
    mode: { type: String, enum: ["fixed", "dynamic"], default: "fixed" },
    config: {
      hr: { type: Number, default: 0 },
      technical: { type: Number, default: 0 },
      behavioral: { type: Number, default: 0 },
    },
    status: { type: String, enum: ["created", "in_progress", "completed"], default: "created" },
    hiddenForCandidate: { type: Boolean, default: false },
    questions: [questionSchema],
  },
  { timestamps: true }
);

export default mongoose.model("Interview", interviewSchema);