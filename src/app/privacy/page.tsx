import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/LegalPage";
import { CONSENT_VERSIONS } from "@/modules/consent/schemas";

export const metadata: Metadata = { title: "Privacy Policy | InterVR" };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" version={CONSENT_VERSIONS.terms}>
      <p>
        InterVR (&quot;we&quot;, &quot;us&quot;) is operated by [Company legal name], [registered address]. This policy explains what
        personal data we collect when you practise interviews on InterVR, why, who else handles it, how long we keep it and how you can
        access, export or delete it. We follow India&apos;s Digital Personal Data Protection Act, 2023 (DPDP Act) and design for the GDPR.
      </p>

      <h2>1. What we collect</h2>
      <ul>
        <li><strong>Account:</strong> name and email address, held by our sign-in provider (Amazon Cognito) and copied to our database.</li>
        <li><strong>Profile:</strong> institution, year of study, CGPA, country, state/region and target role, which you enter during onboarding.</li>
        <li><strong>Resume:</strong> the PDF you upload and the structured summary (skills, projects, education) the AI extracts from it.</li>
        <li><strong>Interview content:</strong> the topics, difficulty and optional job description you choose; the questions asked; your answers (as text transcribed from your voice, or typed); code you submit; and the AI&apos;s scores and feedback.</li>
        <li><strong>Integrity indicators:</strong> counts and times of tab switches, window blur, pastes and &quot;looked away&quot; flags, and the trust score computed from them. Camera video is analysed in your browser and is <strong>not</strong> uploaded or stored.</li>
        <li><strong>Voice:</strong> when you answer by voice, the audio clip is sent to our transcription provider and discarded after transcription. We do not keep recordings.</li>
        <li><strong>Usage and technical data:</strong> interview counts and estimated cost per request, request logs without personal content, error reports and, if analytics are enabled, anonymous product events (see section 5).</li>
        <li><strong>Consents:</strong> which notices you accepted, which version, and when.</li>
      </ul>

      <h2>2. Why we use it</h2>
      <ul>
        <li>To run the service you asked for: generate questions, grade answers, produce your report and show your progress (performance of a contract / your consent).</li>
        <li>To keep the service safe and fair: rate limits, abuse prevention and integrity indicators shown to you as evidence, never as an automatic fail (legitimate use).</li>
        <li>To fix problems and understand which steps of the product people get stuck on (legitimate use).</li>
        <li>To email you when a report is ready (service message).</li>
      </ul>
      <p>We do not sell personal data and we do not use your answers or resume to train AI models.</p>

      <h2>3. Who handles it</h2>
      <p>We use these service providers (&quot;processors&quot;), each only for the purpose shown:</p>
      <table>
        <thead><tr><th>Provider</th><th>Purpose</th><th>Data</th></tr></thead>
        <tbody>
          <tr><td>Amazon Cognito (AWS, Mumbai)</td><td>Sign-in and accounts</td><td>Name, email address, password (stored hashed by Cognito)</td></tr>
          <tr><td>MongoDB Atlas (AWS, Mumbai)</td><td>Database</td><td>All data in section 1</td></tr>
          <tr><td>Amazon Web Services (ap-south-1)</td><td>File storage, background jobs, email, hosting</td><td>Resume PDF, report email</td></tr>
          <tr><td>Google (Gemini)</td><td>Question generation, grading, resume parsing, reports</td><td>Resume, answers, code, job description</td></tr>
          <tr><td>AssemblyAI</td><td>Speech-to-text</td><td>Voice answer audio</td></tr>
          <tr><td>Unreal Speech</td><td>Interviewer voice</td><td>Question text</td></tr>
          <tr><td>Upstash</td><td>Rate limiting</td><td>Your user ID and request counts</td></tr>
          <tr><td>Sentry</td><td>Error monitoring</td><td>Error details, your user ID; no answers or resume text</td></tr>
          <tr><td>PostHog</td><td>Product analytics</td><td>Your user ID and four funnel events; no name, email or answers</td></tr>
        </tbody>
      </table>
      <p>
        Some providers process data outside India. Where required we rely on the provider&apos;s contractual safeguards. [Confirm the
        data-processing terms and locations for each provider before launch.]
      </p>

      <h2>4. How long we keep it</h2>
      <ul>
        <li>Profile, resume, interview sessions, reports and consents: until you delete your account.</li>
        <li>Integrity events: 180 days, then deleted automatically.</li>
        <li>Voice audio: not kept after transcription.</li>
        <li>Logs and error reports: [30] days.</li>
        <li>Backups: removed on the provider&apos;s normal cycle, up to [35] days after deletion.</li>
      </ul>

      <h2>5. Cookies and analytics</h2>
      <p>
        We use cookies that our sign-in provider needs to keep you signed in. Our product analytics do not use cookies or local storage:
        they identify you only by your internal user ID, record four events (signed up, started an interview, finished an interview,
        viewed a report) and do not record page contents, answers or session replays.
      </p>

      <h2>6. Your rights</h2>
      <p>Under the DPDP Act (and the GDPR where it applies) you can:</p>
      <ul>
        <li><strong>Access and export</strong> your data: Profile page, &quot;Download my data&quot;.</li>
        <li><strong>Correct</strong> your profile: Profile page.</li>
        <li><strong>Erase</strong> your account and all data we hold, including your resume file: Profile page, &quot;Delete account&quot;. This cannot be undone.</li>
        <li><strong>Withdraw consent</strong> to camera and microphone use by not starting interviews that use them, or by deleting your account.</li>
        <li><strong>Complain</strong> to our grievance officer (below) and, if unresolved, to the Data Protection Board of India or your local authority.</li>
        <li><strong>Nominate</strong> another person to exercise your rights if you die or become unable to (DPDP Act, section 14).</li>
      </ul>

      <h2>7. Security</h2>
      <p>
        Data is encrypted in transit and at rest, the database and file storage are reachable only from our servers, access is limited by
        user, and secrets are kept in a managed secret store. No system is perfectly secure; we will notify you and the authorities of a
        breach as the law requires.
      </p>

      <h2>8. Children</h2>
      <p>InterVR is for people aged 18 and over. We do not knowingly collect data from children. [Confirm the minimum age with counsel.]</p>

      <h2>9. Changes</h2>
      <p>If we change this policy in a way that matters, we will update the version above and ask you to accept it again.</p>

      <h2>10. Contact and grievance officer</h2>
      <p>
        [Grievance officer name], [contact email], [postal address]. We aim to reply within [7] days. See also our{" "}
        <Link href="/terms">Terms of Service</Link>.
      </p>
    </LegalPage>
  );
}
