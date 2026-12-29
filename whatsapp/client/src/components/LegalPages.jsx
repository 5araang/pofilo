import React from 'react';
import { ShieldCheck, FileText, ArrowLeft, Lock, Mail, Trash2, CheckCircle2 } from 'lucide-react';

export function PrivacyPolicyPage({ onNavigate }) {
  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#1A1916] py-12 px-4 sm:px-6 font-sans">
      <div className="max-w-3xl mx-auto">
        <button
          onClick={() => onNavigate?.('home')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B6860] hover:text-[#1A1916] mb-6 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Whape
        </button>

        <div className="bg-white border border-[#EAE8E1] rounded-2xl p-6 sm:p-10 shadow-xs space-y-8">
          <div className="border-b border-[#EAE8E1] pb-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#128C4A]/10 text-[#128C4A] text-xs font-semibold mb-3">
              <ShieldCheck className="w-3.5 h-3.5" />
              Privacy Policy &amp; Google API Limited Use Disclosure
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1A1916]">
              Whape Privacy Policy
            </h1>
            <p className="text-sm text-[#6B6860] mt-2">
              Effective Date: December 29, 2026 · Domain: <span className="font-mono text-[#1A1916]">https://whape.5araang.in</span>
            </p>
          </div>

          <section className="space-y-3 text-sm leading-relaxed text-[#42403B]">
            <h2 className="text-base font-semibold text-[#1A1916]">1. Who We Are</h2>
            <p>
              <strong>Whape</strong> (operated by 5araang.in) provides a WhatsApp automation, CRM, and developer messaging platform.
              This Privacy Policy explains what information we collect, how we use and safeguard it, and how our optional
              Google Sheets connector handles Google user data.
            </p>
          </section>

          <section className="space-y-3 text-sm leading-relaxed text-[#42403B]">
            <h2 className="text-base font-semibold text-[#1A1916]">2. Information We Collect</h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Account Information:</strong> Your email address, display name, workspace profile, and subscription plan status.
              </li>
              <li>
                <strong>Messaging &amp; Automation Configuration:</strong> Workflows, templates, product catalog items, and CRM lead records that you configure inside your Whape workspace.
              </li>
              <li>
                <strong>Optional Google Account Data (Only When You Connect Google Sheets):</strong> Your Google email address and OAuth 2.0 refresh/access tokens solely to create and append rows to the Whape tracker spreadsheet you authorize.
              </li>
              <li>
                <strong>Optional Meta Cloud API Credentials:</strong> Phone Number ID, Business Account ID, and access token if you choose to connect the Meta Verified WhatsApp Cloud API.
              </li>
            </ul>
          </section>

          <section className="rounded-xl bg-[#F4FBF7] border border-[#128C4A]/20 p-5 space-y-3 text-sm leading-relaxed text-[#2C3A32]">
            <div className="flex items-center gap-2 font-semibold text-[#128C4A]">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              3. Google API Services User Data &amp; Limited Use Policy
            </div>
            <p>
              Whape&apos;s use and transfer to any other app of information received from Google APIs will adhere to the{' '}
              <a
                href="https://developers.google.com/terms/api-services-user-data-policy"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-medium text-[#128C4A]"
              >
                Google API Services User Data Policy
              </a>
              , including the <strong>Limited Use</strong> requirements.
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Exact Scopes Requested:</strong>
                <ul className="list-disc pl-5 mt-1 space-y-1 font-mono text-xs">
                  <li>https://www.googleapis.com/auth/userinfo.email — displays which Google account is connected in Connectors.</li>
                  <li>https://www.googleapis.com/auth/drive.file — grants access ONLY to the specific spreadsheet file created by Whape (never your other Google Drive files).</li>
                  <li>https://www.googleapis.com/auth/spreadsheets — creates the 4-tab Whape tracker and appends new bookings, answers, and leads you enable.</li>
                </ul>
              </li>
              <li>
                <strong>Zero Unauthorized Use:</strong> We do <strong>not</strong> sell Google user data, do <strong>not</strong> use it for advertising or marketing, do <strong>not</strong> share it with third-party data brokers, and do <strong>not</strong> use Google Workspace data to train generalized AI/ML models.
              </li>
              <li>
                <strong>Human Access:</strong> Humans do not read your Google Sheets data unless you explicitly request technical support and grant permission, or as required by law.
              </li>
            </ul>
          </section>

          <section className="space-y-3 text-sm leading-relaxed text-[#42403B]">
            <h2 className="text-base font-semibold text-[#1A1916] flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#128C4A]" />
              4. Data Security &amp; Storage
            </h2>
            <p>
              All traffic between your browser, Whape servers (<span className="font-mono">wapi.5araang.in</span>), Google APIs, and Meta APIs is encrypted in transit using HTTPS/TLS. OAuth refresh tokens and API credentials are stored strictly server-side with restricted file permissions (<span className="font-mono">0600</span>) and are never exposed in plaintext to the browser or third parties.
            </p>
          </section>

          <section className="space-y-3 text-sm leading-relaxed text-[#42403B]">
            <h2 className="text-base font-semibold text-[#1A1916] flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-[#128C4A]" />
              5. Revoking Access &amp; Data Deletion
            </h2>
            <p>
              You can disconnect Google Sheets at any time inside <strong>Workspace → Connectors → Disconnect Google</strong>, which immediately deletes your stored Google OAuth tokens from Whape servers (your spreadsheet remains safely in your own Google Drive). You can also revoke access anytime from{' '}
              <a
                href="https://myaccount.google.com/permissions"
                target="_blank"
                rel="noopener noreferrer"
                className="underline text-[#1A1916] font-medium"
              >
                Google Account Permissions
              </a>.
            </p>
            <p>
              To request complete deletion of your Whape account and workspace data, email{' '}
              <a href="mailto:wallesarang7@gmail.com" className="underline font-medium text-[#1A1916]">
                wallesarang7@gmail.com
              </a>{' '}
              from your registered email address. We fulfill deletion requests within 7 business days.
            </p>
          </section>

          <section className="border-t border-[#EAE8E1] pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-[#6B6860]">
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#128C4A]" />
              <span>Privacy Support: <strong className="text-[#1A1916]">wallesarang7@gmail.com</strong></span>
            </div>
            <button
              onClick={() => onNavigate?.('terms')}
              className="text-[#1A1916] font-medium hover:underline cursor-pointer text-left sm:text-right"
            >
              Read Terms of Service →
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}

export function TermsOfServicePage({ onNavigate }) {
  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#1A1916] py-12 px-4 sm:px-6 font-sans">
      <div className="max-w-3xl mx-auto">
        <button
          onClick={() => onNavigate?.('home')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B6860] hover:text-[#1A1916] mb-6 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Whape
        </button>

        <div className="bg-white border border-[#EAE8E1] rounded-2xl p-6 sm:p-10 shadow-xs space-y-8">
          <div className="border-b border-[#EAE8E1] pb-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#1A1916]/5 text-[#1A1916] text-xs font-semibold mb-3">
              <FileText className="w-3.5 h-3.5" />
              Terms of Service
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1A1916]">
              Whape Terms of Service
            </h1>
            <p className="text-sm text-[#6B6860] mt-2">
              Effective Date: December 29, 2026 · Service: <span className="font-mono text-[#1A1916]">https://whape.5araang.in</span>
            </p>
          </div>

          <section className="space-y-3 text-sm leading-relaxed text-[#42403B]">
            <h2 className="text-base font-semibold text-[#1A1916]">1. Acceptance of Terms</h2>
            <p>
              By creating an account or using Whape, you agree to these Terms of Service and our{' '}
              <button
                onClick={() => onNavigate?.('privacy')}
                className="underline font-medium text-[#1A1916] cursor-pointer"
              >
                Privacy Policy
              </button>. If you do not agree, do not use the service.
            </p>
          </section>

          <section className="space-y-3 text-sm leading-relaxed text-[#42403B]">
            <h2 className="text-base font-semibold text-[#1A1916]">2. Description of Service</h2>
            <p>
              Whape provides business messaging automation tools, including WhatsApp QR and Meta Verified WhatsApp Cloud API integrations, visual workflow builders, optional AI-assisted replies, developer API keys, and optional Google Sheets syncing.
            </p>
          </section>

          <section className="space-y-3 text-sm leading-relaxed text-[#42403B]">
            <h2 className="text-base font-semibold text-[#1A1916]">3. Acceptable Use &amp; Messaging Compliance</h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>You must only message recipients who have consented or initiated contact with your business.</li>
              <li>Spam, phishing, unsolicited bulk messaging, impersonation, or illegal content is strictly prohibited and may result in immediate account suspension.</li>
              <li>You are responsible for complying with Meta / WhatsApp Business Messaging Policies and applicable local laws.</li>
            </ul>
          </section>

          <section className="space-y-3 text-sm leading-relaxed text-[#42403B]">
            <h2 className="text-base font-semibold text-[#1A1916]">4. Third-Party Services (Google &amp; Meta)</h2>
            <p>
              Optional connectors such as Google Sheets and Meta WhatsApp Cloud API operate under your explicit OAuth or API authorization. You may disconnect these integrations at any time from your Whape workspace. Whape is not affiliated with or endorsed by Google LLC or Meta Platforms, Inc.
            </p>
          </section>

          <section className="space-y-3 text-sm leading-relaxed text-[#42403B]">
            <h2 className="text-base font-semibold text-[#1A1916]">5. Plans, Usage &amp; API Keys</h2>
            <p>
              Free and paid plan limits apply as shown on our pricing page. You are responsible for safeguarding your account credentials, API keys, and third-party access tokens. Paid subscriptions can be cancelled anytime before the next billing cycle.
            </p>
          </section>

          <section className="space-y-3 text-sm leading-relaxed text-[#42403B]">
            <h2 className="text-base font-semibold text-[#1A1916]">6. Limitation of Liability</h2>
            <p>
              Whape is provided &ldquo;as is&rdquo; without warranties of uninterrupted availability. To the maximum extent permitted by law, Whape and 5araang.in are not liable for indirect, incidental, or consequential damages resulting from messaging outages, third-party API limits, or misconfigured automations.
            </p>
          </section>

          <section className="border-t border-[#EAE8E1] pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-[#6B6860]">
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#128C4A]" />
              <span>Support: <strong className="text-[#1A1916]">wallesarang7@gmail.com</strong></span>
            </div>
            <button
              onClick={() => onNavigate?.('privacy')}
              className="text-[#1A1916] font-medium hover:underline cursor-pointer text-left sm:text-right"
            >
              Read Privacy Policy →
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
