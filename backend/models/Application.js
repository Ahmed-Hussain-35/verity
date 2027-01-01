import mongoose from "mongoose";

const applicationSchema = new mongoose.Schema(
  {
    job: { type: mongoose.Schema.Types.ObjectId, ref: "Job", required: true },
    candidate: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    resumeText: { type: String, default: "" },
    resumeFile: {
      data: { type: Buffer, select: false },
      storageKey: String,
      mime: String,
      name: String,
    },
    extracted: {
      skills: [String],
      cgpa: Number,
      email: String,
      phone: String,
      experienceYears: Number,
      summary: String,
    },
    match: {
      score: Number,
      matchedSkills: [String],
      missingSkills: [String],
      cgpaOk: Boolean,
      remark: String,
    },
    status: {
      type: String,
      enum: ["resume_rejected", "eligible", "interviewed", "shortlisted", "rejected"],
      default: "eligible",
    },
    interview: { type: mongoose.Schema.Types.ObjectId, ref: "Interview" },
    retakeCount: { type: Number, default: 0, min: 0, max: 3 },
    previousInterviews: [
      {
        interview: { type: mongoose.Schema.Types.ObjectId, ref: "Interview" },
        reason: { type: String, default: "" },
        answeredCount: { type: Number, default: 0 },
        totalCount: { type: Number, default: 0 },
        archivedAt: { type: Date, default: Date.now },
      },
    ],
    retakeRequest: {
      pending: { type: Boolean, default: false },
      reason: { type: String, default: "", trim: true },
      requestedAt: Date,
      declinedReason: { type: String, default: "", trim: true },
    },
    recruiterNote: { type: String, default: "" },
    teamFeedback: [
      {
        authorId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        authorName: { type: String, default: "", trim: true },
        authorEmail: { type: String, default: "", trim: true },
        rating: { type: Number, min: 1, max: 5, default: 3 },
        comment: { type: String, default: "", trim: true },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    decision: {
      decidedAt: Date,
      notifiedAt: Date,
      candidateMessage: { type: String, default: "", trim: true },
      contactEmail: { type: String, default: "", trim: true },
      seenByCandidate: { type: Boolean, default: true },
      history: [
        {
          status: String,
          note: { type: String, default: "" },
          at: { type: Date, default: Date.now },
        },
      ],
    },
  },
  { timestamps: true }
);
applicationSchema.index({ job: 1, candidate: 1 }, { unique: true });

export default mongoose.model("Application", applicationSchema);