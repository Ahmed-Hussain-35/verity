import mongoose from "mongoose";

const questionSchema = new mongoose.Schema({
  text: { type: String, required: true },
  topic: { type: String, required: true },
  difficulty: { type: Number, min: 1, max: 5, default: 3 },
  transcript: { type: String, default: "" },
  scores: {
    correctness: Number,
    clarity: Number,
    depth: Number,
  },
  feedback: { type: String, default: "" },
});

const interviewSchema = new mongoose.Schema(
  {
    candidate: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    role: { type: String, required: true, trim: true },
    level: { type: String, enum: ["fresher", "junior", "mid", "senior"], default: "fresher" },
    status: { type: String, enum: ["created", "in_progress", "completed"], default: "created" },
    questions: [questionSchema],
  },
  { timestamps: true }
);

export default mongoose.model("Interview", interviewSchema);