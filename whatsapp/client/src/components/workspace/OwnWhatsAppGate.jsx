import React from 'react';
import { Smartphone, Key, ArrowRight, CheckCircle2, ShieldCheck } from 'lucide-react';

export default function OwnWhatsAppGate({ feature = 'Workspace Tools', onNavigate }) {
  return (
    <div className="w-full rounded-2xl bg-white border border-[#EAE8E1] p-6 sm:p-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-7 space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#EDF9F2] border border-[#CBEFD9] text-[#128C4A] text-xs font-semibold">
            <Smartphone className="w-3.5 h-3.5" />
            <span>Personal WhatsApp or WhatsApp Business Required</span>
          </div>

          <div className="space-y-2">
            <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#171614]">
              Connect your WhatsApp to use {feature}
            </h2>
            <p className="text-sm text-[#66635B] leading-relaxed">
              <strong>Automations, AI Assistant, CRM Chats, Broadcast, Team, and Community</strong> only work on your own <strong>Personal WhatsApp</strong> or <strong>WhatsApp Business</strong> account.
              Whape Shared WhatsApp supports <strong>API Key</strong> requests only.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="p-3.5 rounded-xl bg-[#FAF9F6] border border-[#EAE8E1] space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#171614]">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#128C4A]" />
                <span>Personal / Business WhatsApp</span>
              </div>
              <p className="text-[12px] text-[#66635B] leading-relaxed">
                Runs Automations, AI, CRM Chats, Broadcast, Team &amp; Community directly from your number — <strong>does not use your 1,000 API quota</strong>.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-[#FAF9F6] border border-[#EAE8E1] space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#171614]">
                <Key className="w-3.5 h-3.5 text-[#66635B]" />
                <span>Whape Shared WhatsApp</span>
              </div>
              <p className="text-[12px] text-[#66635B] leading-relaxed">
                Supports <strong>API Key only</strong> (<code className="text-[11px] font-mono">POST /api/v1/send</code>). Daily quota applies to API Key calls only.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              onClick={() => onNavigate && onNavigate('device')}
              className="px-5 py-2.5 rounded-xl bg-[#128C4A] hover:bg-[#0F763E] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Smartphone className="w-4 h-4" />
              <span>Connect Personal / Business WhatsApp</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              onClick={() => onNavigate && onNavigate('api')}
              className="px-4 py-2.5 rounded-xl bg-white hover:bg-[#FAF9F6] border border-[#EAE8E1] text-[#171614] text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Key className="w-4 h-4 text-[#66635B]" />
              <span>Go to API Key</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl bg-[#FAF9F6] border border-[#EAE8E1] p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#66635B]">
            <ShieldCheck className="w-4 h-4 text-[#128C4A]" />
            <span>Quick 15-Second Setup</span>
          </div>
          <ol className="text-xs text-[#66635B] space-y-2.5 list-decimal list-inside leading-relaxed">
            <li>Click <strong>Connect Personal / Business WhatsApp</strong>.</li>
            <li>Open <strong>WhatsApp</strong> or <strong>WhatsApp Business</strong> on your phone.</li>
            <li>Go to <strong>Linked Devices → Link a Device</strong> and scan the QR code.</li>
            <li>All workspace tools unlock immediately — with your own number and zero API quota deduction.</li>
          </ol>
        </div>
      </div>
    </div>
  );
}
