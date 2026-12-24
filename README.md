# Verity — AI Hiring & Proctored Interview Platform

Verity is a full-stack AI interviewing and job portal designed as an automated first or middle hiring round for engineering teams, built on **100% free-tier infrastructure**.

## Architecture

```mermaid
flowchart LR
  U["Candidate / Recruiter Browser (React + Vite)"] -->|"HTTPS JSON / Multipart"| API["Node + Express 5 API (Render Free)"]
  U -->|"WebGL / WASM (No Video Uploaded)"| MP["MediaPipe FaceLandmarker + ObjectDetector + MLP Gaze"]
  U -->|"SpeechSynthesis + MediaRecorder"| API
  API -->|"Mongoose"| DB[("MongoDB Atlas M0")]
  API -->|"OpenAI-Compatible LLM + Whisper"| GROQ["Groq API (gpt-oss-120b & whisper-large-v3)"]
  API -.->|"Optional HTTPS Email (Brevo / Resend)"| MAIL["Email Provider"]
  API -.->|"Optional /health"| AI["Python FastAPI (ai-service)"]
```

## Key Features

### Recruiter Portal
- **AI JD Auto-Fill & Job Settings:** Upload a PDF or `.docx` job description to prefill title, company, skills, experience, and minimum CGPA; configure resume match cutoff, rounds (`HR`, `Technical`, `Behavioral`), fixed/dynamic mode, recruiter-only report visibility, salary, openings, and deadline.
- **Shareable Links & Join Codes:** Every job generates a unique `VRT-XXXX` join code and public `/jobs/:idOrCode` link.
- **Ranked Applicants & Scorecard:** Applicants ranked by interview score then resume match; inspect resume gaps, **Resume-vs-Interview Skill Cross-Check**, original PDF/DOCX preview modal, recruiter-only **Ideal Answer & Missed Points**, **Integrity & Proctoring Report**, private notes, custom candidate email (with `mailto:` fallback), formula-safe CSV export, and printable PDF scorecards.

### Candidate Portal
- **Instant ATS Resume Check:** Upload PDF/DOCX (or apply in 1 click using a saved profile resume); extracts skills, CGPA, and contact details with anti-injection hardening and literal skill verification.
- **Voice AI Interview Room:** Browser TTS reads questions aloud, persistent mic stream captures answers (`16kHz` Opus), silence auto-advance submits to Groq `whisper-large-v3` (with typing fallback and local draft auto-save).
- **Browser-Side Integrity Monitoring:** MediaPipe FaceLandmarker (478 landmarks + iris & ARKit eye-look blendshapes), blink-gated lightweight MLP gaze classifier, repeated lap-glance pattern detection, multiple-face/no-face detection, phone detection, and tab/window switch logging — **zero raw video uploaded**.
- **Practice Studio & Profile:** Solo practice interviews with custom role/JD/round selection and full feedback, clickable history, password change/reset, and full cascade account deletion.

## Tech Stack (Free Tier)
- **Frontend:** React 19, Vite 8, React Router, `@mediapipe/tasks-vision` (hosted on Vercel)
- **Backend:** Node.js 24, Express 5, Mongoose, JWT, `bcryptjs`, `google-auth-library`, `multer`, `unpdf`, `mammoth` (hosted on Render Free)
- **Database & AI:** MongoDB Atlas M0, Groq Free API (`openai/gpt-oss-120b`, `whisper-large-v3`)
- **ML Training (`ai-service/`):** `train_gaze.py` / `train_gaze.mjs` lightweight 2-layer MLP (`10 -> 12 -> 3`) + in-browser `/proctor-lab` calibration & CSV exporter (Colab-ready)

## Environment Variables

### `backend/.env`
- `MONGO_URI`, `JWT_SECRET`, `GROQ_API_KEY`, `FRONTEND_URL`, `GOOGLE_CLIENT_ID`, `AI_URL`
- Optional: `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`, `WHISPER_MODEL`, `BREVO_API_KEY` (or `RESEND_API_KEY`), `EMAIL_FROM`, `EMAIL_FROM_NAME`

### `frontend/.env`
- `VITE_API_URL` (no trailing slash), `VITE_GOOGLE_CLIENT_ID`

## Local Development

```powershell
# 1. Backend
cd backend
npm ci
npm start

# 2. Frontend (separate terminal)
cd frontend
npm ci
npm run dev
```

## Training the Proctoring Gaze Model (Google Colab)
1. Open **Calibrate** (`/proctor-lab`) in Verity, record labeled webcam frames (`on_screen`, `off_screen_side`, `looking_down_lap`), and click **Export CSV for `train_gaze.py`**.
2. Upload `gaze_samples.csv` and `ai-service/train_gaze.py` to Google Colab and run `python train_gaze.py gaze_samples.csv`.
3. Drop the generated `gaze_model.json` into `frontend/src/utils/gaze_model.json`.
