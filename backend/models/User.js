import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, select: false },
    googleId: { type: String },
    githubId: { type: String },
    linkedinId: { type: String },
    tokenVersion: { type: Number, default: 0 },
    emailVerified: { type: Boolean, default: false },
    verifyOtpHash: { type: String, select: false },
    verifyOtpExpires: { type: Date, select: false },
    verifyOtpAttempts: { type: Number, default: 0, select: false },
    aiUsage: {
      day: { type: String, default: "" },
      llmCount: { type: Number, default: 0 },
      audioCount: { type: Number, default: 0 },
    },
    resetTokenHash: { type: String, select: false },
    resetExpires: { type: Date, select: false },
    role: { type: String, enum: ["candidate", "recruiter"], default: "candidate" },
    profile: {
      headline: { type: String, default: "", trim: true },
      bio: { type: String, default: "", trim: true },
      location: { type: String, default: "", trim: true },
      phone: { type: String, default: "", trim: true },
      company: { type: String, default: "", trim: true },
      education: { type: String, default: "", trim: true },
      experienceYears: { type: Number, min: 0, max: 50 },
      skills: [String],
      links: {
        github: { type: String, default: "", trim: true },
        linkedin: { type: String, default: "", trim: true },
        leetcode: { type: String, default: "", trim: true },
        x: { type: String, default: "", trim: true },
        portfolio: { type: String, default: "", trim: true },
      },
      verifiedLinks: {
        github: { type: Boolean, default: false },
        linkedin: { type: Boolean, default: false },
      },
      verifiedNames: {
        github: { type: String, default: "", trim: true },
        linkedin: { type: String, default: "", trim: true },
      },
      savedResume: {
        data: { type: Buffer, select: false },
        mime: String,
        name: String,
        updatedAt: Date,
      },
    },
  },
  { timestamps: true }
);

export default mongoose.model("User", userSchema);
