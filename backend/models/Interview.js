import mongoose from "mongoose";

const questionSchema = new mongoose.Schema({
  text: { type: String, required: true },
  topic: { type: String, required: true },
  round: { type: String, enum: ["hr", "technical", "behavioral"], default: "technical" },
  difficulty: { type: Number, min: 1, max: 5, default: 3 },
  transcript: { type: String, default: "" },
  codeSnippet: { type: String, default: "" },
  scoringAt: Date,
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
    durationSec: Number,
    wpm: Number,
    pauses: Number,
    note: String,
  },
  feedback: { type: String, default: "" },
  idealAnswer: { type: String, default: "" },
  missedPoints: [String],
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
    isPractice: { type: Boolean, default: false },
    isTestMode: { type: Boolean, default: false },
    hiddenForCandidate: { type: Boolean, default: false },
    terminationReason: { type: String, default: "" },
    liveState: {
      active: { type: Boolean, default: false },
      lastHeartbeatAt: Date,
      currentQuestionIndex: { type: Number, default: 0 },
      totalQuestions: { type: Number, default: 0 },
      currentRound: { type: String, default: "" },
      cameraOk: { type: Boolean, default: false },
      fullscreenOk: { type: Boolean, default: false },
    },
    proctoring: {
      enabled: { type: Boolean, default: false },
      calibrated: { type: Boolean, default: false },
      riskScore: { type: Number, default: 0, min: 0, max: 100 },
      summary: {
        lookingAwayCount: { type: Number, default: 0 },
        lookingAwaySec: { type: Number, default: 0 },
        noFaceCount: { type: Number, default: 0 },
        multiFaceCount: { type: Number, default: 0 },
        tabSwitchCount: { type: Number, default: 0 },
        phoneCount: { type: Number, default: 0 },
        lockdownAttemptCount: { type: Number, default: 0 },
      },
      events: [
        {
          type: {
            type: String,
            enum: [
              "looking_away",
              "no_face",
              "multi_face",
              "tab_switch",
              "phone_detected",
              "camera_lost",
              "fullscreen_exit",
              "close_attempt",
              "shortcut_attempt",
            ],
            required: true,
          },
          at: { type: Date, default: Date.now },
          durationSec: { type: Number, default: 0 },
          confidence: { type: Number, default: 1 },
          detail: { type: String, default: "" },
          questionIndex: { type: Number, default: 0 },
          questionTopic: { type: String, default: "" },
        },
      ],
      snapshots: [
        {
          kind: { type: String, enum: ["baseline", "random", "flag"], default: "random" },
          at: { type: Date, default: Date.now },
          detail: { type: String, default: "" },
          questionIndex: { type: Number, default: 0 },
          questionTopic: { type: String, default: "" },
          image: { type: String, required: true },
        },
      ],
    },
    questions: [questionSchema],
  },
  { timestamps: true }
);

export default mongoose.model("Interview", interviewSchema);