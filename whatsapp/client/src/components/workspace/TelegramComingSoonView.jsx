import React from 'react';
import { Send, Check } from 'lucide-react';

const FEATURES = [
  'Connect your Telegram bot token via BotFather in 1 click',
  'Auto-reply to /commands and keywords with inline keyboard buttons',
  'Broadcast announcements to opted-in channel & bot subscribers',
  'Welcome new group members and route support replies cleanly'
];

export default function TelegramComingSoonView() {
  return (
    <div className="w-full space-y-5 pb-8">
      <div className="bg-white border border-[#DEDCD4] rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFECE4] pb-5">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#EDF9F2] border border-[#CBEFD9] text-[#128C4A] flex items-center justify-center shrink-0">
              <Send className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold text-[#171614] tracking-tight">Telegram Automation</h2>
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#EDF9F2] text-[#128C4A] border border-[#CBEFD9]">
                  Coming soon
                </span>
              </div>
              <p className="text-xs text-[#66635B] mt-0.5">
                Build Telegram bot flows, inline button menus, and channel broadcasts right inside Whape.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-3">
            <h3 className="text-sm font-semibold text-[#171614]">What’s included at launch</h3>
            <ul className="space-y-2.5">
              {FEATURES.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-sm text-[#4A4842]">
                  <span className="w-5 h-5 rounded-full bg-[#EDF9F2] text-[#128C4A] flex items-center justify-center shrink-0 mt-0.5">
                    <Check className="w-3 h-3" />
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-5 rounded-2xl bg-[#FAF9F6] border border-[#EAE8E1] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#171614]">Bot Flow Preview</span>
              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-white border border-[#EAE8E1] text-[#7D7A72]">
                Sample data
              </span>
            </div>
            <div className="space-y-2 text-xs">
              <div className="px-3 py-2 rounded-xl bg-white border border-[#EAE8E1] text-[#171614] w-fit">
                /price
              </div>
              <div className="p-3 rounded-xl bg-[#EDF9F2] border border-[#CBEFD9] text-[#171614] space-y-2">
                <p>Here is our latest catalog and pricing. Tap any button below:</p>
                <div className="grid grid-cols-2 gap-1.5">
                  <span className="px-2.5 py-1.5 rounded-lg bg-white border border-[#CBEFD9] text-center font-medium text-[#128C4A]">
                    Catalog
                  </span>
                  <span className="px-2.5 py-1.5 rounded-lg bg-white border border-[#CBEFD9] text-center font-medium text-[#128C4A]">
                    Talk to Team
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
