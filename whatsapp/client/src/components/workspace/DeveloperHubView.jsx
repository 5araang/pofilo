import React, { useState } from 'react';
import {
  Key,
  BookOpen,
  Package,
  Clock,
  ShieldCheck,
  Radio,
  RefreshCw,
  Copy,
  Check,
  Lock,
  Smartphone,
  Terminal
} from 'lucide-react';
import ApiKeysManager from '../ApiKeysManager';
import NpmSdkSection from '../NpmSdkSection';
import ApiDocs from '../ApiDocs';
import MessageLogs from '../MessageLogs';

export default function DeveloperHubView({
  keys,
  loadingKeys,
  logs,
  loadingLogs,
  hasOwnDevice,
  metaConnected = false,
  sseConnected = false,
  activeKey,
  onCreateKey,
  onRevokeKey,
  onUpdateKey,
  onOpenGenerateKey,
  onRefreshLogs,
  onNavigate,
  showToast
}) {
  const [devTab, setDevTab] = useState('keys'); // 'keys' | 'logs' | 'realtime' | 'npm' | 'docs'
  const [copiedId, setCopiedId] = useState('');

  const copySnippet = (text, id) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(''), 1800);
    if (showToast) showToast('Copied to clipboard');
  };

  const buttonApiSnippet = `curl -X POST https://wapi.5araang.in/api/v1/send \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: wh_live_YOUR_SECRET_KEY" \\
  -d '{
    "phone": "+919876543210",
    "type": "buttons",
    "header": "Order Update",
    "message": "Your order #4821 is ready. Choose an action:",
    "buttons": [
      { "id": "confirm", "title": "Confirm" },
      { "id": "reschedule", "title": "Reschedule" },
      { "id": "support", "title": "Talk to Team" }
    ]
  }'`;

  const textApiSnippet = `curl -X POST https://wapi.5araang.in/api/v1/send \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: wh_live_YOUR_SECRET_KEY" \\
  -d '{"phone": "+919876543210", "message": "Your OTP is 847291."}'`;

  return (
    <div className="space-y-5">
      {/* Compact Security & Routing Status Bar */}
      <div className="rounded-2xl bg-white border border-[#EAE8E1] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-lg font-semibold tracking-tight text-[#171614]">
              Developer API Keys
            </h2>
            <span className="inline-flex items-center gap-1 text-[10.5px] font-mono font-semibold px-2.5 py-0.5 rounded-full bg-[#EDF9F2] border border-[#CBEFD9] text-[#128C4A]">
              <ShieldCheck className="w-3 h-3" />
              <span>SHA-256 · Show-Once · Rate Limited</span>
            </span>
            <span className={`inline-flex items-center gap-1.5 text-[10.5px] font-mono px-2.5 py-0.5 rounded-full border ${
              sseConnected
                ? 'bg-[#EDF9F2] border-[#CBEFD9] text-[#128C4A]'
                : 'bg-[#FAF9F6] border-[#EAE8E1] text-[#66635B]'
            }`}>
              <span className={`w-1.5 h-1.5 rounded-full ${sseConnected ? 'bg-[#25D366]' : 'bg-[#B0AEA8]'}`} />
              <span>{sseConnected ? 'SSE Live Push' : 'On-Demand Sync'}</span>
            </span>
          </div>
          <p className="text-xs text-[#66635B]">
            Full developer freedom — send text, OTPs, or native Meta interactive buttons directly from your own backend.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <button
            type="button"
            onClick={() => onNavigate && onNavigate('device')}
            className={`px-3 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              hasOwnDevice || metaConnected
                ? 'bg-[#EDF9F2] border-[#CBEFD9] text-[#128C4A]'
                : 'bg-[#FAF9F6] border-[#EAE8E1] text-[#171614]'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>
              {metaConnected
                ? 'Meta Verified Cloud API'
                : hasOwnDevice
                  ? 'QR WhatsApp Live'
                  : 'Connect WhatsApp'}
            </span>
          </button>
        </div>
      </div>

      {/* Sub Navigation Pills (NO Convert to API tab!) */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {[
          { id: 'keys', label: `API Keys (${keys.length})`, icon: Key },
          { id: 'realtime', label: 'Webhooks & Buttons API', icon: Radio },
          { id: 'logs', label: `Dispatch Logs (${logs.length})`, icon: Clock },
          { id: 'npm', label: 'SDKs', icon: Package },
          { id: 'docs', label: 'REST Docs', icon: BookOpen }
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setDevTab(t.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer border ${
                devTab === t.id
                  ? 'bg-[#171614] text-white border-[#171614]'
                  : 'bg-white text-[#66635B] hover:text-[#171614] border-[#EAE8E1]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: HARDENED API KEYS MANAGER */}
      {devTab === 'keys' && (
        <div className="space-y-5">
          <ApiKeysManager
            keys={keys}
            loading={loadingKeys}
            onCreateKey={onCreateKey}
            onRevokeKey={onRevokeKey}
            onUpdateKey={onUpdateKey}
            hasOwnDevice={hasOwnDevice || metaConnected}
            metaConnected={metaConnected}
          />

          {/* Security Hardening Checklist */}
          <div className="rounded-2xl bg-white border border-[#EAE8E1] p-5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#171614]">
              <Lock className="w-4 h-4 text-[#128C4A]" />
              <span>Active API Security Protections</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-[11.5px] text-[#55524B]">
              <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#F0EFEA]">
                <div className="font-semibold text-[#171614]">Zero Plaintext Storage</div>
                <p className="mt-0.5 text-[#7D7A72]">Keys are SHA-256 hashed on the server and never cached in browser localStorage.</p>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#F0EFEA]">
                <div className="font-semibold text-[#171614]">Strict Origin Lock</div>
                <p className="mt-0.5 text-[#7D7A72]">Domain-locked keys reject spoofed or empty-Origin requests automatically.</p>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#F0EFEA]">
                <div className="font-semibold text-[#171614]">Brute-Force Rate Limits</div>
                <p className="mt-0.5 text-[#7D7A72]">Per-IP (60/min), per-key (120/min), 32 KB payload cap, and 25-key limit.</p>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#F0EFEA]">
                <div className="font-semibold text-[#171614]">JWT-Only Management</div>
                <p className="mt-0.5 text-[#7D7A72]">Key CRUD strictly validates signed JWT identity with zero header spoofing.</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: WEBHOOKS, REAL-TIME SSE & INTERACTIVE BUTTONS API */}
      {devTab === 'realtime' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-[#171614] text-white p-5 space-y-3 border border-[#2A2926]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Terminal className="w-4 h-4 text-[#25D366]" />
                <span>Send Plain Text / OTP (QR or Meta Cloud)</span>
              </div>
              <button
                type="button"
                onClick={() => copySnippet(textApiSnippet, 'txt')}
                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedId === 'txt' ? <Check className="w-3 h-3 text-[#25D366]" /> : <Copy className="w-3 h-3" />}
                <span>{copiedId === 'txt' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="text-[11.5px] font-mono text-white/85 overflow-x-auto leading-relaxed">
              <code>{textApiSnippet}</code>
            </pre>
          </div>

          <div className="rounded-2xl bg-[#171614] text-white p-5 space-y-3 border border-[#2A2926]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <ShieldCheck className="w-4 h-4 text-[#25D366]" />
                <span>Send Native Clickable Buttons (Meta Verified API)</span>
              </div>
              <button
                type="button"
                onClick={() => copySnippet(buttonApiSnippet, 'btn')}
                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedId === 'btn' ? <Check className="w-3 h-3 text-[#25D366]" /> : <Copy className="w-3 h-3" />}
                <span>{copiedId === 'btn' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="text-[11.5px] font-mono text-white/85 overflow-x-auto leading-relaxed">
              <code>{buttonApiSnippet}</code>
            </pre>
          </div>
        </div>
      )}

      {/* TAB 3: LIVE LOGS (NO AUTO-REFRESH FLICKER) */}
      {devTab === 'logs' && (
        <div className="border border-[#EAE8E1] rounded-2xl p-6 bg-white">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h4 className="text-[15px] font-semibold text-[#171614]">Dispatch History</h4>
              <p className="text-xs text-[#7D7A72]">
                Updates automatically via live server push — click refresh anytime to pull history.
              </p>
            </div>
            <button
              type="button"
              onClick={onRefreshLogs}
              className="px-3 py-1.5 border border-[#EAE8E1] rounded-xl hover:border-[#171614] text-xs font-medium text-[#171614] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
          </div>
          <MessageLogs logs={logs} loading={loadingLogs} onRefresh={onRefreshLogs} />
        </div>
      )}

      {devTab === 'npm' && (
        <NpmSdkSection
          activeKey={activeKey}
          onOpenGenerateKey={onOpenGenerateKey}
        />
      )}

      {devTab === 'docs' && <ApiDocs />}
    </div>
  );
}
