import React, { useState, useRef, useEffect } from 'react';
import {
  Sparkles,
  X,
  Send,
  Loader2,
  CheckCircle2,
  ArrowUpRight,
  RotateCcw,
  Brain,
  Trash2
} from 'lucide-react';
import {
  runWorkspaceCopilot,
  fetchWorkspaceAIMemory,
  clearWorkspaceAIMemory
} from '../../lib/workspaceApi';

const QUICK_PROMPTS = [
  'Build a complete tattoo shop booking bot on Telegram with date & slot availability check',
  'Build a dress shop order bot on Telegram with blouse stitching (+₹500) & pre-pleating logic',
  'Create a clinic appointment booking flow on WhatsApp with doctor & slot picker',
  'Create an Instagram Reel comment-to-DM rule for LINK and PRICE'
];

const KIND_LABELS = {
  whatsapp: 'WhatsApp',
  telegram: 'Telegram',
  instagram: 'Instagram',
  product: 'Catalog',
  ai: 'AI Assistant'
};

const INITIAL_MSG = {
  role: 'assistant',
  content:
    'Hi! Tell me what automation you want in plain words — I can build unlimited WhatsApp flows, Telegram Bot rules & buttons, Instagram Comment-to-DM rules, or Catalog items for you in seconds.',
  created: []
};

export default function AiCopilotWidget({ onNavigate, onWorkspaceMutated, showToast }) {
  const [open, setOpen] = useState(false);
  const [showMemory, setShowMemory] = useState(false);
  const [memory, setMemory] = useState(null);
  const [messages, setMessages] = useState([INITIAL_MSG]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef(null);

  const loadMemory = () => {
    fetchWorkspaceAIMemory().then((res) => {
      if (res.success && res.memory) setMemory(res.memory);
    });
  };

  useEffect(() => {
    if (open) {
      loadMemory();
      if (endRef.current) {
        endRef.current.scrollIntoView({ behavior: 'smooth' });
      }
    }
  }, [messages, open]);

  const sendPrompt = async (rawText) => {
    const text = (rawText ?? input).trim();
    if (!text || sending) return;

    const history = messages
      .filter((m) => m !== INITIAL_MSG)
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, { role: 'user', content: text }]);
    setInput('');
    setSending(true);

    const res = await runWorkspaceCopilot(text, history);
    setSending(false);

    if (res.success && res.copilot) {
      const created = res.copilot.created || [];
      const agents = res.copilot.agents || [];
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.copilot.reply,
          agents,
          created
        }
      ]);
      loadMemory();
      if (onWorkspaceMutated) onWorkspaceMutated();
      if (created.length > 0 && showToast) {
        showToast(`AI created ${created.length} item(s) · ₹0.10 billed`);
      }
    } else {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.error || 'Something went wrong. Please try again.',
          isError: true,
          created: []
        }
      ]);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    sendPrompt();
  };

  return (
    <>
      {/* CHAT PANEL */}
      {open && (
        <div className="fixed bottom-24 right-4 sm:right-6 z-50 w-[calc(100vw-2rem)] sm:w-[400px] h-[540px] max-h-[78vh] bg-white border border-[#DEDCD4] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
          {/* Header */}
          <div className="px-4 py-3.5 bg-[#171614] text-white flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-[#128C4A] flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4 text-white" />
              </div>
              <div>
                <div className="text-sm font-semibold leading-tight">Whape AI Builder</div>
                <div className="text-[11px] text-white/65">Describe any automation · ₹0.10 / AI reply</div>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="AI Builder Memory (max 1 MB)"
                onClick={() => setShowMemory((v) => !v)}
                className={`px-2 py-1 rounded-lg text-[10.5px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                  showMemory ? 'bg-[#128C4A] text-white' : 'text-white/75 hover:text-white hover:bg-white/10'
                }`}
              >
                <Brain className="w-3.5 h-3.5" />
                <span>{memory?.entries?.length || 0}</span>
              </button>
              <button
                type="button"
                title="New chat"
                onClick={() => { setShowMemory(false); setMessages([INITIAL_MSG]); }}
                className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Close"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Persistent 1 MB Memory Drawer (toggleable) */}
          {showMemory && (
            <div className="p-3.5 bg-[#FAF9F6] border-b border-[#EAE8E1] max-h-56 overflow-y-auto space-y-2.5 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-semibold text-[#171614] flex items-center gap-1.5">
                  <Brain className="w-3.5 h-3.5 text-[#128C4A]" />
                  <span>Saved Build Memory</span>
                  <span className="font-mono text-[10px] text-[#7D7A72]">
                    ({((memory?.usedBytes || 0) / 1024).toFixed(1)} KB / 1 MB)
                  </span>
                </div>
                {(memory?.entries?.length || 0) > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (!confirm('Clear saved AI Builder memory?')) return;
                      const res = await clearWorkspaceAIMemory();
                      if (res.success && res.memory) {
                        setMemory(res.memory);
                        if (showToast) showToast('AI memory cleared');
                      }
                    }}
                    className="text-[10.5px] text-red-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear</span>
                  </button>
                )}
              </div>

              {(memory?.entries?.length || 0) === 0 ? (
                <p className="text-[11px] text-[#7D7A72]">
                  Nothing saved yet. Every automation I build for you is automatically remembered here (up to 1 MB) for future chats.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {memory.entries.map((entry) => (
                    <div key={entry.id} className="p-2 rounded-lg bg-white border border-[#EAE8E1] text-[11px] space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#171614] truncate">{entry.userPrompt}</span>
                        <span className="text-[9.5px] font-mono uppercase px-1.5 py-0.5 rounded bg-[#EDF9F2] text-[#128C4A] shrink-0">
                          {entry.platform}
                        </span>
                      </div>
                      <div className="text-[#66635B]">{entry.summary}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#FAF9F6]">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-[#171614] text-white rounded-br-sm'
                      : m.isError
                        ? 'bg-red-50 border border-red-200 text-red-700 rounded-bl-sm'
                        : 'bg-white border border-[#EAE8E1] text-[#171614] rounded-bl-sm'
                  }`}
                >
                  {m.content}
                </div>

                {/* Multi-Agent Execution Trace */}
                {Array.isArray(m.agents) && m.agents.length > 0 && (
                  <div className="mt-2 w-full max-w-[92%] rounded-xl bg-white border border-[#EAE8E1] p-2.5 space-y-1.5">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-[#7D7A72]">
                      Sub-Agent Pipeline
                    </div>
                    {m.agents.map((ag, ai) => (
                      <div key={ai} className="flex items-start gap-2 text-[11px]">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#128C4A] mt-1.5 shrink-0" />
                        <div className="min-w-0">
                          <span className="font-semibold text-[#171614]">{ag.agent}:</span>{' '}
                          <span className="text-[#66635B]">{ag.detail}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Created Automations Cards */}
                {Array.isArray(m.created) && m.created.length > 0 && (
                  <div className="mt-2 w-full max-w-[92%] space-y-1.5">
                    {m.created.map((item, ci) => (
                      <div
                        key={ci}
                        className="p-2.5 rounded-xl bg-[#EDF9F2] border border-[#CBEFD9] flex items-center justify-between gap-2"
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <CheckCircle2 className="w-4 h-4 text-[#128C4A] shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-white text-[#128C4A] border border-[#CBEFD9] font-semibold">
                                {KIND_LABELS[item.kind] || item.kind}
                              </span>
                              <span className="text-xs font-semibold text-[#171614] truncate">
                                {item.title}
                              </span>
                            </div>
                            {item.detail && (
                              <div className="text-[11px] text-[#0F763E] truncate mt-0.5">
                                {item.detail}
                              </div>
                            )}
                          </div>
                        </div>
                        {item.tab && onNavigate && (
                          <button
                            type="button"
                            onClick={() => {
                              onNavigate(item.tab);
                              setOpen(false);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-white hover:bg-[#F5F5F5] border border-[#CBEFD9] text-[11px] font-semibold text-[#128C4A] inline-flex items-center gap-0.5 shrink-0 cursor-pointer"
                          >
                            <span>Open</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {sending && (
              <div className="flex items-center gap-2 text-xs text-[#66635B] bg-white border border-[#EAE8E1] rounded-2xl px-3.5 py-2.5 w-fit">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#128C4A]" />
                <span>Sub-agents planning &amp; building logic flows...</span>
              </div>
            )}

            {/* Quick starters on first open */}
            {messages.length === 1 && !sending && (
              <div className="pt-1 space-y-1.5">
                <div className="text-[10.5px] font-mono uppercase text-[#9A968C]">Try asking</div>
                <div className="flex flex-col gap-1.5">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendPrompt(q)}
                      className="text-left text-[11.5px] px-3 py-2 rounded-xl bg-white hover:bg-[#EDF9F2] border border-[#EAE8E1] hover:border-[#CBEFD9] text-[#4A4842] hover:text-[#128C4A] transition-colors cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div ref={endRef} />
          </div>

          {/* Input */}
          <form onSubmit={handleSubmit} className="p-3 bg-white border-t border-[#EAE8E1] flex items-center gap-2 shrink-0">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="e.g. Create a booking flow for my clinic..."
              disabled={sending}
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#FAF9F6] border border-[#DEDCD4] focus:border-[#171614] focus:bg-white text-xs outline-none"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="w-10 h-10 rounded-xl bg-[#128C4A] hover:bg-[#0F763E] disabled:opacity-50 text-white flex items-center justify-center shrink-0 cursor-pointer"
              title="Send"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </form>
        </div>
      )}

      {/* FLOATING CIRCLE BUTTON */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Open Whape AI Builder"
        title="Whape AI Builder — Create automations by chatting"
        className="fixed bottom-5 right-4 sm:right-6 z-50 w-14 h-14 rounded-full bg-[#171614] hover:bg-[#2B2A27] text-white shadow-xl border border-white/15 flex items-center justify-center transition-transform hover:scale-105 active:scale-95 cursor-pointer"
      >
        {open ? (
          <X className="w-6 h-6" />
        ) : (
          <div className="relative flex items-center justify-center">
            <Sparkles className="w-6 h-6 text-white" />
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#25D366] ring-2 ring-[#171614]" />
          </div>
        )}
      </button>
    </>
  );
}
