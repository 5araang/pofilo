import React, { useState, useEffect } from 'react';
import {
  Check,
  Send,
  Loader2,
  AlertCircle,
  Trash2,
  ArrowRight,
  ArrowLeft,
  Plug,
  RotateCcw
} from 'lucide-react';
import {
  fetchWorkspaceAI,
  saveWorkspaceAI,
  testWorkspaceAI
} from '../../lib/workspaceApi';

const MODELS = [
  {
    id: 'whape_lite',
    name: 'Whape Lite',
    rate: '₹0.10',
    unit: 'per reply',
    badge: 'Fast & Low-Cost',
    desc: 'Fast everyday replies with strong Malayalam, Hindi, Hinglish & English support.'
  },
  {
    id: 'whape_pro',
    name: 'Whape Pro',
    rate: '₹0.25',
    unit: 'per reply',
    badge: 'Polite & Detailed',
    desc: 'Clear, natural answers for detailed FAQs, policies, and customer support.'
  },
  {
    id: 'whape_max',
    name: 'Whape Max',
    rate: '₹0.35',
    unit: 'per reply',
    badge: 'Fastest & Most Powerful',
    flagship: true,
    desc: 'Our fastest and most powerful AI model for bookings, sales, and complex chats.'
  }
];

const BYOK_PROVIDERS = [
  { id: 'gemini', label: 'Google Gemini (Own Credits)', hint: 'AIza...' },
  { id: 'openai', label: 'OpenAI Key', hint: 'sk-...' },
  { id: 'deepseek', label: 'DeepSeek Key', hint: 'sk-...' }
];

function normalizeTier(raw) {
  const v = String(raw || '').toLowerCase();
  if (v === 'whape_max' || v === 'yc') return 'whape_max';
  if (v === 'whape_pro' || v === 'claude') return 'whape_pro';
  return 'whape_lite';
}

export default function AiSettingsView({ onNavigate, showToast }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [configured, setConfigured] = useState(false);
  const [wizardStep, setWizardStep] = useState(1); // 1 -> 2 -> 3 -> 4 (shown when configured === false)

  const [enabled, setEnabled] = useState(true);
  const [billingMode, setBillingMode] = useState('managed'); // 'managed' | 'byok'
  const [selectedModel, setSelectedModel] = useState('whape_lite');
  const [byokProvider, setByokProvider] = useState('gemini');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [hasCustomKey, setHasCustomKey] = useState(false);
  const [keyMask, setKeyMask] = useState('');

  const [systemPrompt, setSystemPrompt] = useState('');
  const [faqs, setFaqs] = useState('');
  const [includeCatalog, setIncludeCatalog] = useState(true);
  const [handoverText, setHandoverText] = useState('human, agent, call me, manager');
  const [handoverMessage, setHandoverMessage] = useState('');
  const [maxDailyReplies, setMaxDailyReplies] = useState(200);
  const [usedToday, setUsedToday] = useState(0);

  // Test box
  const [testInput, setTestInput] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [testError, setTestError] = useState(null);

  const applyServerConfig = (ai) => {
    setConfigured(Boolean(ai.configured));
    setEnabled(Boolean(ai.enabled));
    const mode = ai.billingMode === 'byok' ? 'byok' : 'managed';
    setBillingMode(mode);
    if (mode === 'managed') {
      setSelectedModel(normalizeTier(ai.provider));
    } else {
      setByokProvider(BYOK_PROVIDERS.some((p) => p.id === ai.provider) ? ai.provider : 'gemini');
    }
    setHasCustomKey(Boolean(ai.hasCustomKey));
    setKeyMask(ai.keyMask || '');
    setSystemPrompt(ai.systemPrompt || '');
    setFaqs(ai.faqs || '');
    setIncludeCatalog(ai.includeCatalog !== false);
    setHandoverText((ai.handoverKeywords || []).join(', '));
    setHandoverMessage(ai.handoverMessage || '');
    setMaxDailyReplies(ai.maxDailyReplies || 200);
    setUsedToday(ai.usedToday || 0);
  };

  useEffect(() => {
    let active = true;
    fetchWorkspaceAI().then((res) => {
      if (!active) return;
      if (res.success && res.ai) applyServerConfig(res.ai);
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const activeModelObj = MODELS.find((m) => m.id === selectedModel) || MODELS[0];
  const activeByokObj = BYOK_PROVIDERS.find((p) => p.id === byokProvider) || BYOK_PROVIDERS[0];

  const handleSave = async (e, { clearKey = false, markConfigured = true } = {}) => {
    if (e) e.preventDefault();
    setSaving(true);
    const handoverKeywords = handoverText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const providerToSave = billingMode === 'managed' ? selectedModel : byokProvider;
    const res = await saveWorkspaceAI({
      configured: markConfigured,
      enabled,
      billingMode,
      provider: providerToSave,
      model: billingMode === 'managed' ? selectedModel : '',
      apiKey: clearKey ? '' : apiKeyInput.trim(),
      clearKey,
      systemPrompt,
      faqs,
      includeCatalog,
      handoverKeywords,
      handoverMessage,
      maxDailyReplies: Number(maxDailyReplies) || 200
    });
    setSaving(false);

    if (res.success && res.ai) {
      applyServerConfig(res.ai);
      setApiKeyInput('');
      if (showToast) showToast(clearKey ? 'Key removed' : 'WhatsApp Assistant saved');
    } else if (showToast) {
      showToast(res.error || 'Could not save settings');
    }
  };

  const handleTest = async (e) => {
    e.preventDefault();
    if (!testInput.trim() || testing) return;
    setTesting(true);
    setTestError(null);
    setTestResult(null);
    const res = await testWorkspaceAI(testInput.trim());
    setTesting(false);
    if (res.success && res.result) {
      setTestResult(res.result);
    } else {
      setTestError(res.error || 'Could not generate a reply.');
    }
  };

  if (loading) {
    return (
      <div className="w-full py-16 text-center text-xs text-[#66635B]">
        Loading WhatsApp Assistant...
      </div>
    );
  }

  // =========================================================================
  // GUIDED 1-BY-1 FIRST-TIME SETUP WIZARD (Runs until configured === true)
  // =========================================================================
  if (!configured) {
    const totalSteps = billingMode === 'managed' ? 4 : 3;
    const displayStep = billingMode === 'byok' && wizardStep >= 3 ? wizardStep - 1 : wizardStep;

    const goNext = () => {
      if (wizardStep === 1 && billingMode === 'byok') {
        setWizardStep(3); // Skip managed model selector when using own key
      } else {
        setWizardStep((s) => Math.min(4, s + 1));
      }
    };

    const goBack = () => {
      if (wizardStep === 3 && billingMode === 'byok') {
        setWizardStep(1);
      } else {
        setWizardStep((s) => Math.max(1, s - 1));
      }
    };

    return (
      <div className="w-full space-y-5">
        {/* Top Wizard Progress Strip */}
        <div className="bg-white border border-[#DEDCD4] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#128C4A] font-semibold">
              Step {displayStep} of {totalSteps}
            </div>
            <h2 className="text-lg font-semibold text-[#171614] mt-0.5">
              {wizardStep === 1 && 'How do you want to run WhatsApp Assistant?'}
              {wizardStep === 2 && 'Choose your AI model'}
              {wizardStep === 3 && 'Teach your AI about your business'}
              {wizardStep === 4 && 'Human handover & finish setup'}
            </h2>
          </div>

          <div className="flex items-center gap-1.5">
            {Array.from({ length: totalSteps }).map((_, i) => (
              <span
                key={i}
                className={`h-2 rounded-full transition-all ${
                  i + 1 <= displayStep ? 'w-10 bg-[#128C4A]' : 'w-6 bg-[#E2E0D8]'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Step Content Card (Full Width) */}
        <div className="bg-white border border-[#DEDCD4] rounded-2xl p-6 space-y-6">
          {/* WIZARD STEP 1 */}
          {wizardStep === 1 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label
                  className={`flex items-start gap-3.5 p-5 rounded-xl border-2 cursor-pointer transition-colors ${
                    billingMode === 'managed'
                      ? 'border-[#128C4A] bg-[#EDF9F2]'
                      : 'border-[#E5E3DC] bg-[#F8F7F4] hover:border-[#C9C6BE]'
                  }`}
                >
                  <input
                    type="radio"
                    name="wizMode"
                    checked={billingMode === 'managed'}
                    onChange={() => setBillingMode('managed')}
                    className="mt-1 accent-[#128C4A] w-4 h-4 shrink-0"
                  />
                  <div>
                    <div className="text-base font-semibold text-[#171614]">WhatsApp Assistant</div>
                    <p className="text-xs text-[#55524B] mt-1 leading-relaxed">
                      No API key needed. Choose Whape Lite (₹0.10), Whape Pro (₹0.25), or Whape Max (₹0.35) per AI reply.
                    </p>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-3.5 p-5 rounded-xl border-2 cursor-pointer transition-colors ${
                    billingMode === 'byok'
                      ? 'border-[#171614] bg-[#F4F3EE]'
                      : 'border-[#E5E3DC] bg-[#F8F7F4] hover:border-[#C9C6BE]'
                  }`}
                >
                  <input
                    type="radio"
                    name="wizMode"
                    checked={billingMode === 'byok'}
                    onChange={() => setBillingMode('byok')}
                    className="mt-1 accent-[#171614] w-4 h-4 shrink-0"
                  />
                  <div>
                    <div className="text-base font-semibold text-[#171614]">Connect Own Google Gemini / Key</div>
                    <p className="text-xs text-[#55524B] mt-1 leading-relaxed">
                      Use your own Google Gemini credits or API key. ₹0 Whape AI fee.
                    </p>
                  </div>
                </label>
              </div>

              {billingMode === 'byok' && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                  <div>
                    <label className="block text-xs font-medium text-[#171614] mb-1.5">Provider</label>
                    <select
                      value={byokProvider}
                      onChange={(e) => setByokProvider(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#D4D1C8] text-xs outline-none"
                    >
                      {BYOK_PROVIDERS.map((p) => (
                        <option key={p.id} value={p.id}>{p.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-[#171614] mb-1.5">API Key</label>
                    <input
                      type="password"
                      value={apiKeyInput}
                      onChange={(e) => setApiKeyInput(e.target.value)}
                      placeholder={hasCustomKey ? `Saved (${keyMask})` : `Paste key (${activeByokObj.hint})`}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#D4D1C8] text-xs font-mono outline-none focus:border-[#171614] focus:bg-white"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* WIZARD STEP 2 */}
          {wizardStep === 2 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {MODELS.map((m) => {
                const isSelected = selectedModel === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedModel(m.id)}
                    className={`flex flex-col justify-between p-5 rounded-xl border-2 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-[#128C4A] bg-[#EDF9F2]'
                        : 'border-[#E5E3DC] bg-[#F8F7F4] hover:border-[#C9C6BE]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-base font-bold text-[#171614]">{m.name}</span>
                        <span
                          className={`w-5 h-5 rounded-full flex items-center justify-center border ${
                            isSelected ? 'bg-[#128C4A] border-[#128C4A] text-white' : 'bg-white border-[#CFCBC0] text-transparent'
                          }`}
                        >
                          <Check className="w-3 h-3" />
                        </span>
                      </div>
                      <span className={`inline-block mt-2 text-[10.5px] font-semibold px-2 py-0.5 rounded-md ${
                        m.flagship ? 'bg-[#171614] text-white' : 'bg-white border border-[#E2E0D8] text-[#55524B]'
                      }`}>
                        {m.badge}
                      </span>
                      <p className="text-xs text-[#55524B] mt-3 leading-relaxed">{m.desc}</p>
                    </div>
                    <div className="mt-5 pt-3 border-t border-black/8 flex items-baseline gap-1">
                      <span className="text-lg font-bold font-mono text-[#171614]">{m.rate}</span>
                      <span className="text-xs text-[#66635B]">{m.unit}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* WIZARD STEP 3 */}
          {wizardStep === 3 && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#171614] mb-1.5">
                  How should AI reply to customers?
                </label>
                <textarea
                  rows={3}
                  value={systemPrompt}
                  onChange={(e) => setSystemPrompt(e.target.value)}
                  placeholder="Reply politely in 1-2 short sentences. Match the customer's language."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#D4D1C8] focus:border-[#171614] focus:bg-white text-sm outline-none resize-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#171614] mb-1.5">
                  Your business FAQs, shop timings &amp; policies
                </label>
                <textarea
                  rows={4}
                  value={faqs}
                  onChange={(e) => setFaqs(e.target.value)}
                  placeholder="Open Mon-Sat 10 AM to 8 PM. Free delivery above ₹999. Bookings accepted via WhatsApp."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#D4D1C8] focus:border-[#171614] focus:bg-white text-sm outline-none resize-none"
                />
              </div>
              <label className="inline-flex items-center gap-2.5 text-xs font-medium text-[#171614] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeCatalog}
                  onChange={(e) => setIncludeCatalog(e.target.checked)}
                  className="accent-[#128C4A] w-4 h-4"
                />
                <span>Include my CRM Product Catalog prices &amp; stock automatically</span>
              </label>
            </div>
          )}

          {/* WIZARD STEP 4 */}
          {wizardStep === 4 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#171614] mb-1.5">
                    Hand over to human if customer says
                  </label>
                  <input
                    type="text"
                    value={handoverText}
                    onChange={(e) => setHandoverText(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#D4D1C8] text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#171614] mb-1.5">
                    Handover reply message
                  </label>
                  <input
                    type="text"
                    value={handoverMessage}
                    onChange={(e) => setHandoverMessage(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#D4D1C8] text-xs outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center pt-1">
                <div>
                  <label className="block text-xs font-medium text-[#171614] mb-1.5">Daily AI reply limit</label>
                  <input
                    type="number"
                    min={10}
                    max={5000}
                    value={maxDailyReplies}
                    onChange={(e) => setMaxDailyReplies(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#D4D1C8] text-xs font-mono outline-none"
                  />
                </div>
                <label className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-[#EDF9F2] border border-[#CBEFD9] cursor-pointer mt-5">
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) => setEnabled(e.target.checked)}
                    className="accent-[#128C4A] w-4 h-4"
                  />
                  <span className="text-xs font-semibold text-[#128C4A]">
                    Turn on WhatsApp Assistant right after setup
                  </span>
                </label>
              </div>
            </div>
          )}

          {/* Wizard Navigation Footer */}
          <div className="pt-4 border-t border-[#EFECE4] flex items-center justify-between gap-3">
            {wizardStep > 1 ? (
              <button
                type="button"
                onClick={goBack}
                className="px-4 py-2.5 rounded-xl bg-[#F6F5F0] hover:bg-[#EAE8E1] border border-[#DEDCD4] text-xs font-medium text-[#171614] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            ) : (
              <span className="text-xs text-[#7D7A72]">You can edit any setting later.</span>
            )}

            {wizardStep < 4 ? (
              <button
                type="button"
                onClick={goNext}
                className="px-5 py-2.5 rounded-xl bg-[#171614] hover:bg-[#2B2A27] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Next</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave(null, { markConfigured: true })}
                className="px-6 py-2.5 rounded-xl bg-[#128C4A] hover:bg-[#0F763E] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>{saving ? 'Saving...' : 'Finish Setup'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // CONFIGURED STATE: FULL-WIDTH EDITABLE SETTINGS FORM + TEST BOX
  // =========================================================================
  return (
    <div className="w-full space-y-5 pb-8">
      {/* FULL-WIDTH HEADER BAR */}
      <div className="bg-white border border-[#DEDCD4] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-lg font-semibold text-[#171614] tracking-tight">
              WhatsApp Assistant
            </h2>
            <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-[#EDF9F2] text-[#128C4A] border border-[#CBEFD9]">
              Configured
            </span>
          </div>
          <p className="text-xs text-[#66635B] mt-0.5">
            {billingMode === 'managed'
              ? `${activeModelObj.name} · ${activeModelObj.rate} ${activeModelObj.unit} · ${usedToday}/${maxDailyReplies} used today`
              : `Own API Key (${activeByokObj.label}) · ₹0 Whape fee · ${usedToday}/${maxDailyReplies} used today`}
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('connectors')}
              className="px-3.5 py-2 rounded-xl bg-[#F6F5F0] hover:bg-[#EAE8E1] border border-[#DEDCD4] text-xs font-medium text-[#171614] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plug className="w-3.5 h-3.5 text-[#128C4A]" />
              <span>Connectors (Google Sheets)</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setConfigured(false);
              setWizardStep(1);
            }}
            className="px-3 py-2 rounded-xl bg-[#F6F5F0] hover:bg-[#EAE8E1] border border-[#DEDCD4] text-xs font-medium text-[#66635B] inline-flex items-center gap-1.5 cursor-pointer"
            title="Run step-by-step setup wizard again"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Wizard</span>
          </button>

          <div className="flex items-center gap-2 pl-2 border-l border-[#EFECE4]">
            <span className={`text-xs font-semibold ${enabled ? 'text-[#128C4A]' : 'text-[#7D7A72]'}`}>
              {enabled ? 'Active' : 'Off'}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              onClick={() => setEnabled((v) => !v)}
              className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
                enabled ? 'bg-[#128C4A]' : 'bg-[#CFCBC0]'
              }`}
            >
              <span className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${enabled ? 'translate-x-5' : 'translate-x-0'}`} />
            </button>
          </div>
        </div>
      </div>

      {/* FULL-WIDTH EDITABLE FORM */}
      <form onSubmit={(e) => handleSave(e, { markConfigured: true })} className="space-y-5">
        {/* ROW 1: HOW TO RUN AI + MODEL CARDS */}
        <div className="bg-white border border-[#DEDCD4] rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <label
              className={`flex items-start gap-3 p-4 rounded-xl border-2 cursor-pointer transition-colors ${
                billingMode === 'managed'
                  ? 'border-[#128C4A] bg-[#EDF9F2]'
                  : 'border-[#E5E3DC] bg-[#F8F7F4] hover:border-[#C9C6BE]'
              }`}
            >
              <input
                type="radio"
                name="billingMode"
                checked={billingMode === 'managed'}
                onChange={() => setBillingMode('managed')}
                className="mt-0.5 accent-[#128C4A] w-4 h-4 shrink-0"
              />
              <div>
                <div className="text-sm font-semibold text-[#171614]">WhatsApp Assistant</div>
                <p className="text-xs text-[#55524B] mt-0.5">No API key needed. Pay per AI reply based on model.</p>
              </div>
            </label>

            <label
              className={`flex items-start gap-3 p-4 rounded-xl border-2 cursor-pointer transition-colors ${
                billingMode === 'byok'
                  ? 'border-[#171614] bg-[#F4F3EE]'
                  : 'border-[#E5E3DC] bg-[#F8F7F4] hover:border-[#C9C6BE]'
              }`}
            >
              <input
                type="radio"
                name="billingMode"
                checked={billingMode === 'byok'}
                onChange={() => setBillingMode('byok')}
                className="mt-0.5 accent-[#171614] w-4 h-4 shrink-0"
              />
              <div>
                <div className="text-sm font-semibold text-[#171614]">Use Own Google Gemini / Key</div>
                <p className="text-xs text-[#55524B] mt-0.5">Use your own credits. ₹0 Whape AI fee.</p>
              </div>
            </label>
          </div>

          {billingMode === 'managed' ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {MODELS.map((m) => {
                const isSelected = selectedModel === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedModel(m.id)}
                    className={`flex flex-col justify-between p-4 rounded-xl border-2 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-[#128C4A] bg-[#EDF9F2]'
                        : 'border-[#E5E3DC] bg-[#F8F7F4] hover:border-[#C9C6BE]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-base font-bold text-[#171614]">{m.name}</span>
                        <span className={`w-5 h-5 rounded-full flex items-center justify-center border ${
                          isSelected ? 'bg-[#128C4A] border-[#128C4A] text-white' : 'bg-white border-[#CFCBC0] text-transparent'
                        }`}>
                          <Check className="w-3 h-3" />
                        </span>
                      </div>
                      <span className={`inline-block mt-2 text-[10.5px] font-semibold px-2 py-0.5 rounded-md ${
                        m.flagship ? 'bg-[#171614] text-white' : 'bg-white border border-[#E2E0D8] text-[#55524B]'
                      }`}>
                        {m.badge}
                      </span>
                      <p className="text-xs text-[#55524B] mt-2 leading-relaxed">{m.desc}</p>
                    </div>
                    <div className="mt-4 pt-3 border-t border-black/8 flex items-baseline gap-1">
                      <span className="text-base font-bold font-mono text-[#171614]">{m.rate}</span>
                      <span className="text-[11px] text-[#66635B]">{m.unit}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-[#171614] mb-1.5">Connected Key Type</label>
                <select
                  value={byokProvider}
                  onChange={(e) => setByokProvider(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#D4D1C8] text-xs outline-none focus:border-[#171614] focus:bg-white"
                >
                  {BYOK_PROVIDERS.map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-[#171614]">Your API Key</label>
                  {hasCustomKey && (
                    <button
                      type="button"
                      onClick={() => handleSave(null, { clearKey: true, markConfigured: true })}
                      className="text-[11px] text-red-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Remove
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder={hasCustomKey ? `Saved (${keyMask}) — paste new key to replace` : `Paste key (${activeByokObj.hint})`}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#D4D1C8] text-xs font-mono outline-none focus:border-[#171614] focus:bg-white"
                />
              </div>
            </div>
          )}
        </div>

        {/* ROW 2: TEACH YOUR AI (2-COLUMN FULL-WIDTH ALIGNED FORM) */}
        <div className="bg-white border border-[#DEDCD4] rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="border-b border-[#EFECE4] pb-3">
            <h3 className="text-sm font-semibold text-[#171614]">Teach your AI</h3>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#171614] mb-1.5">
                How should AI reply?
              </label>
              <textarea
                rows={4}
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#D4D1C8] focus:border-[#171614] focus:bg-white text-sm outline-none resize-none leading-relaxed"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#171614] mb-1.5">
                Business FAQs, timings &amp; rules
              </label>
              <textarea
                rows={4}
                value={faqs}
                onChange={(e) => setFaqs(e.target.value)}
                placeholder="Open Mon-Sat 10 AM to 8 PM. Free delivery above ₹999."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#D4D1C8] focus:border-[#171614] focus:bg-white text-sm outline-none resize-none leading-relaxed"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end pt-1">
            <label className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#D4D1C8] cursor-pointer h-[42px]">
              <input
                type="checkbox"
                checked={includeCatalog}
                onChange={(e) => setIncludeCatalog(e.target.checked)}
                className="accent-[#128C4A] w-4 h-4 shrink-0"
              />
              <span className="text-xs font-medium text-[#171614] truncate">Use CRM Catalog</span>
            </label>

            <div>
              <label className="block text-xs font-medium text-[#171614] mb-1.5">Daily AI limit</label>
              <input
                type="number"
                min={10}
                max={5000}
                value={maxDailyReplies}
                onChange={(e) => setMaxDailyReplies(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#D4D1C8] text-xs font-mono outline-none h-[42px]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#171614] mb-1.5">Human handover words</label>
              <input
                type="text"
                value={handoverText}
                onChange={(e) => setHandoverText(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#D4D1C8] text-xs outline-none h-[42px]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#171614] mb-1.5">Handover message</label>
              <input
                type="text"
                value={handoverMessage}
                onChange={(e) => setHandoverMessage(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#D4D1C8] text-xs outline-none h-[42px]"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-[#EFECE4] flex items-center justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 rounded-xl bg-[#171614] hover:bg-[#2B2A27] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>{saving ? 'Saving...' : 'Save Settings'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* ROW 3: TEST YOUR AI */}
      <div className="bg-white border border-[#DEDCD4] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="border-b border-[#EFECE4] pb-3">
          <h3 className="text-sm font-semibold text-[#171614]">Test your AI</h3>
        </div>

        <form onSubmit={handleTest} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={testInput}
            onChange={(e) => setTestInput(e.target.value)}
            placeholder="Type a sample customer question..."
            className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#D4D1C8] focus:border-[#171614] focus:bg-white text-sm outline-none"
          />
          <button
            type="submit"
            disabled={testing || !testInput.trim()}
            className="px-5 py-2.5 rounded-xl bg-[#128C4A] hover:bg-[#0F763E] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
          >
            {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            <span>{testing ? 'Testing...' : 'Test'}</span>
          </button>
        </form>

        {testError && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{testError}</span>
          </div>
        )}

        {testResult && (
          <div className="p-4 rounded-xl bg-[#EDF9F2] border border-[#CBEFD9] space-y-2">
            <div className="flex items-center justify-between text-[11px] font-mono text-[#128C4A]">
              <span>{testResult.handover ? 'Human Handover' : `Model: ${testResult.model}`}</span>
              <span>
                {testResult.durationMs}ms · {testResult.billingMode === 'byok' ? '₹0 (Own Key)' : `₹${(testResult.chargeINR || 0.10).toFixed(2)}`}
              </span>
            </div>
            <p className="text-sm text-[#171614] whitespace-pre-wrap leading-relaxed">
              {testResult.reply}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
