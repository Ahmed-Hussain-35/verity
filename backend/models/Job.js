import mongoose from "mongoose";

const jobSchema = new mongoose.Schema(
  {
    recruiter: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    collaborators: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    title: { type: String, required: true, trim: true },
    company: { type: String, required: true, trim: true },
    companyVerified: { type: Boolean, default: false },
    companyDomain: { type: String, default: "", trim: true },
    companyWebsite: { type: String, default: "", trim: true },
    location: { type: String, default: "Remote", trim: true },
    jobType: {
      type: String,
      enum: ["full-time", "internship", "part-time", "contract"],
      default: "full-time",
    },
    description: { type: String, required: true },
    requirements: { type: String, default: "" },
    responsibilities: { type: String, default: "" },
    salary: { type: String, default: "", trim: true },
    openings: { type: Number, min: 1, max: 500, default: 1 },
    deadline: { type: Date },
    joinCode: { type: String, unique: true, sparse: true, uppercase: true, trim: true },
    skills: [String],
    minCgpa: { type: Number, min: 0, max: 10 },
    experience: { type: String, enum: ["fresher", "1-3", "3-5", "5+"], default: "fresher" },
    interview: {
      rounds: { type: [String], default: ["hr", "technical", "behavioral"] },
      mode: { type: String, enum: ["fixed", "dynamic"], default: "dynamic" },
    },
    atsCutoff: { type: Number, min: 0, max: 100, default: 50 },
    showCandidateReport: { type: Boolean, default: false },
    sebRequired: { type: Boolean, default: false },
    sebConfigSalt: { type: String, select: false },
    sebConfigKeyHash: { type: String, select: false },
    status: { type: String, enum: ["open", "closed"], default: "open" },
  },
  { timestamps: true }
);

export default mongoose.model("Job", jobSchema);