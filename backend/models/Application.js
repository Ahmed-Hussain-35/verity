import mongoose from "mongoose";

const applicationSchema = new mongoose.Schema(
  {
    job: { type: mongoose.Schema.Types.ObjectId, ref: "Job", required: true },
    candidate: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    resumeText: { type: String, default: "" },
    resumeFile: {
      data: { type: Buffer, select: false },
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
    recruiterNote: { type: String, default: "" },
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