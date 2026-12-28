import React from 'react';
import {
  Instagram,
  Send,
  MessageCircle,
  Image as ImageIcon,
  ShieldCheck,
  Check,
  ArrowRight,
  ExternalLink
} from 'lucide-react';

const IG_FEATURES = [
  {
    icon: MessageCircle,
    title: 'Public Comment Replies',
    desc: 'Reply automatically underneath comments on your Instagram Posts and Reels whenever someone writes your keyword.'
  },
  {
    icon: Send,
    title: 'Instant Comment-to-DM',
    desc: 'Send a private DM with product details, booking links, or pricing straight to the commenter using Meta’s official API.'
  },
  {
    icon: ImageIcon,
    title: 'Post & Reel Picker',
    desc: 'Connect your Instagram Business or Creator account and run rules on all posts or pick one specific Reel.'
  }
];

const TELEGRAM_UPCOMING = [
  'Connect your Telegram bot token in seconds',
  'Keyword & /command auto-replies with inline buttons',
  'Broadcast updates to opted-in channel & bot subscribers',
  'Group welcome messages and instant order notifications'
];

export default function ReviewLanding({ user, onOpenWorkspace, onOpenAuth }) {
  return (
    <div className="bg-white text-[#1A1916]">
      {/* HERO */}
      <section id="instagram" className="border-b border-[#E5E5E5] py-20 sm:py-28 px-4 sm:px-6">
        <div className="max-w-5xl mx-auto text-center space-y-6">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#EDF9F2] border border-[#CBEFD9] text-[#128C4A] text-xs font-semibold">
            <Instagram className="w-3.5 h-3.5" />
            <span>Official Meta Instagram API · Unified Login</span>
          </div>

          <h1 className="text-4xl sm:text-6xl font-bold tracking-tight text-[#1A1916] leading-[1.08]">
            Instagram comment &amp; DM automation,{' '}
            <span className="text-[#8E8B82] italic font-normal">made simple.</span>
          </h1>

          <p className="text-base sm:text-lg text-[#6B6860] max-w-2xl mx-auto leading-relaxed">
            Connect your Instagram Business or Creator account, set a keyword like <code className="font-mono text-sm bg-[#F5F5F5] px-1.5 py-0.5 rounded border border-[#E5E5E5]">LINK</code>, and automatically reply publicly under the comment and deliver details in DM.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              onClick={() => (user ? onOpenWorkspace() : onOpenAuth('login'))}
              className="px-6 py-3 rounded-xl bg-[#1A1916] hover:bg-[#2C2B27] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <span>{user ? 'Open Instagram Workspace' : 'Get Started Free'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <a
              href="https://wapi.5araang.in/api/instagram/data-deletion"
              target="_blank"
              rel="noopener noreferrer"
              className="px-5 py-3 rounded-xl bg-white hover:bg-[#FAFAFA] border border-[#E5E5E5] text-[#1A1916] text-sm font-medium inline-flex items-center gap-2 transition-colors"
            >
              <ShieldCheck className="w-4 h-4 text-[#128C4A]" />
              <span>Privacy &amp; Data Deletion</span>
            </a>
          </div>
        </div>
      </section>

      {/* INSTAGRAM FEATURES */}
      <section className="border-b border-[#E5E5E5] py-20 px-4 sm:px-6 bg-[#FAFAFA]">
        <div className="max-w-5xl mx-auto space-y-10">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#EDF9F2] text-[#128C4A] text-[11px] font-semibold">
              Live Now
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1A1916]">
              Instagram Automation{' '}
              <span className="text-[#8E8B82] italic font-normal">for creators &amp; businesses</span>
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {IG_FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <div key={f.title} className="p-6 rounded-2xl bg-white border border-[#E5E5E5] space-y-3">
                  <div className="w-10 h-10 rounded-xl bg-[#EDF9F2] border border-[#CBEFD9] text-[#128C4A] flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-base font-semibold text-[#1A1916]">{f.title}</h3>
                  <p className="text-sm text-[#6B6860] leading-relaxed">{f.desc}</p>
                </div>
              );
            })}
          </div>

          {/* 3-Step Flow */}
          <div className="rounded-2xl bg-white border border-[#E5E5E5] p-6 sm:p-8 grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="space-y-1.5">
              <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#1A1916] text-white text-xs font-semibold">1</span>
              <h4 className="text-sm font-semibold text-[#1A1916]">Connect Instagram</h4>
              <p className="text-xs text-[#6B6860] leading-relaxed">
                Sign in securely via Meta’s official OAuth flow with your Business or Creator account.
              </p>
            </div>
            <div className="space-y-1.5">
              <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#1A1916] text-white text-xs font-semibold">2</span>
              <h4 className="text-sm font-semibold text-[#1A1916]">Create a Keyword Rule</h4>
              <p className="text-xs text-[#6B6860] leading-relaxed">
                Pick a Post or Reel, set your keyword (e.g. LINK), and write your public comment reply and private DM.
              </p>
            </div>
            <div className="space-y-1.5">
              <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#1A1916] text-white text-xs font-semibold">3</span>
              <h4 className="text-sm font-semibold text-[#1A1916]">Disconnect Anytime</h4>
              <p className="text-xs text-[#6B6860] leading-relaxed">
                Full control over your account — disconnect and delete stored tokens, rules, and logs in 1 click.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* TELEGRAM COMING SOON */}
      <section id="upcoming" className="border-b border-[#E5E5E5] py-20 px-4 sm:px-6 bg-white">
        <div className="max-w-5xl mx-auto space-y-8">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EDF9F2] border border-[#CBEFD9] text-[#128C4A] text-xs font-semibold">
              Coming soon
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1A1916]">
              Telegram Automation{' '}
              <span className="text-[#8E8B82] italic font-normal">next on the roadmap</span>
            </h2>
            <p className="text-sm text-[#6B6860] max-w-2xl">
              Automate Telegram bots, channels, and customer groups from the same clean Whape workspace.
            </p>
          </div>

          <div className="rounded-2xl border border-[#E5E5E5] bg-[#FAFAFA] p-6 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
            <div className="md:col-span-7 space-y-3">
              <h3 className="text-base font-semibold text-[#1A1916]">Telegram Bot &amp; Channel Suite</h3>
              <ul className="space-y-2.5">
                {TELEGRAM_UPCOMING.map((point) => (
                  <li key={point} className="flex items-start gap-2.5 text-sm text-[#4A4842]">
                    <span className="w-5 h-5 rounded-full bg-[#EDF9F2] text-[#128C4A] flex items-center justify-center shrink-0 mt-0.5">
                      <Check className="w-3 h-3" />
                    </span>
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="md:col-span-5 rounded-xl bg-white border border-[#E5E5E5] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#1A1916]">Telegram Bot Preview</span>
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-[#F5F5F5] text-[#8E8B82]">
                  Sample data
                </span>
              </div>
              <div className="space-y-2 text-xs">
                <div className="p-2.5 rounded-xl bg-[#F5F5F5] text-[#1A1916] w-fit">/start</div>
                <div className="p-3 rounded-xl bg-[#EDF9F2] border border-[#CBEFD9] text-[#1A1916] space-y-2">
                  <p>Welcome! Choose an option below to get instant help:</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    <span className="px-2 py-1 rounded-lg bg-white border border-[#CBEFD9] text-center font-medium text-[#128C4A]">View Catalog</span>
                    <span className="px-2 py-1 rounded-lg bg-white border border-[#CBEFD9] text-center font-medium text-[#128C4A]">Track Order</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 text-xs text-[#6B6860]">
            <span>All Instagram integrations use Meta’s official Graph API with encrypted token storage.</span>
            <a
              href="https://wapi.5araang.in/api/instagram/data-deletion"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#128C4A] font-semibold hover:underline inline-flex items-center gap-1"
            >
              <span>Data Deletion Policy</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
