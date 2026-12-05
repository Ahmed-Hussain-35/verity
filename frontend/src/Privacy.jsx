export default function Privacy() {
  const contact = "ahmedhussain.mohd05@gmail.com"; // put your real email here
  return (
    <div style={{ maxWidth: 760, margin: "40px auto", padding: "0 20px", lineHeight: 1.7, fontFamily: "system-ui, sans-serif" }}>
      <h1>Verity Privacy Policy</h1>
      <p><em>Last updated: December 2026</em></p>

      <p>Verity is an AI interview practice and proctoring platform built as a student project. This page explains what data we collect and how it is used.</p>

      <h2>Information we collect</h2>
      <ul>
        <li><b>Account details:</b> your name and email address. If you sign in with Google, we also receive your Google profile picture. We never receive your Google password.</li>
        <li><b>Password:</b> if you register with email, your password is stored only as a secure hash.</li>
        <li><b>Interview data:</b> the questions you are asked, your typed or spoken answers, scores, and feedback.</li>
        <li><b>Proctoring data:</b> if you start a proctored session, camera, microphone, and browser activity (such as tab switches) are analyzed to produce an integrity report. This only happens with your permission in the browser.</li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>To sign you in and keep your account secure.</li>
        <li>To generate interview questions, score your answers, and produce your performance and integrity reports.</li>
        <li>We do not sell your data and do not use it for advertising.</li>
      </ul>

      <h2>Services that process your data</h2>
      <p>Verity uses Google Sign-In, Vercel (hosting), Render (servers), MongoDB Atlas (database), and Groq (AI model that generates questions and scores answers). Your interview answers may be sent to the AI provider only to produce scores and feedback.</p>

      <h2>Sharing</h2>
      <p>Your reports are visible to you. If a recruiter or examiner invites you to a session, they can see that session's reports. We do not share your data with anyone else except as required by law.</p>

      <h2>Retention and deletion</h2>
      <p>We keep your data until you ask us to delete it. To delete your account and all related data, email <a href={`mailto:${contact}`}>{contact}</a> and we will remove it.</p>

      <h2>Contact</h2>
      <p>Questions about this policy: <a href={`mailto:${contact}`}>{contact}</a></p>
    </div>
  );
}