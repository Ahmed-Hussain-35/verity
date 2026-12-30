// Lightweight HTTPS email sender (supports Brevo free tier or Resend; zero npm deps).
export function isEmailConfigured() {
  return Boolean(process.env.BREVO_API_KEY || process.env.RESEND_API_KEY);
}

export async function sendEmail({ to, subject, text, html }) {
  const recipient = String(to || "").trim();
  if (!recipient) return { sent: false, configured: isEmailConfigured(), reason: "Missing recipient" };

  const senderEmail = process.env.EMAIL_FROM || "noreply@verity-app.local";
  const senderName = process.env.EMAIL_FROM_NAME || "Verity Hiring";

  if (process.env.BREVO_API_KEY) {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-key": process.env.BREVO_API_KEY,
      },
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: recipient }],
        subject: String(subject || "Update from Verity"),
        textContent: String(text || ""),
        ...(html ? { htmlContent: html } : {}),
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error(`Brevo email error ${res.status}:`, detail.slice(0, 300));
      throw new Error("Email provider rejected the delivery request");
    }
    return { sent: true, provider: "brevo" };
  }

  if (process.env.RESEND_API_KEY) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      },
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify({
        from: `${senderName} <${senderEmail}>`,
        to: [recipient],
        subject: String(subject || "Update from Verity"),
        text: String(text || ""),
        ...(html ? { html } : {}),
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error(`Resend email error ${res.status}:`, detail.slice(0, 300));
      throw new Error("Email provider rejected the delivery request");
    }
    return { sent: true, provider: "resend" };
  }

  return { sent: false, configured: false, reason: "Email provider not configured" };
}
