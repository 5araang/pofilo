import React, { useState, useEffect } from 'react';
import {
  Plus,
  Copy,
  Check,
  Trash2,
  Edit3,
  X,
  Key,
  ShieldCheck,
  CheckCircle2,
  Smartphone,
  Server,
  AlertTriangle
} from 'lucide-react';
import { SkeletonCard } from './SkeletonLoader';

export default function ApiKeysManager({
  keys,
  loading,
  onCreateKey,
  onRevokeKey,
  onUpdateKey,
  hasOwnDevice = false,
  metaConnected = false
}) {
  const [keyName, setKeyName] = useState('');
  const [allowedDomains, setAllowedDomains] = useState('*');
  const [createdKey, setCreatedKey] = useState(null);
  const [copiedNewKey, setCopiedNewKey] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [editingKeyId, setEditingKeyId] = useState(null);
  const [editingOriginValue, setEditingOriginValue] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Security hygiene: immediately purge any legacy plaintext key cache from localStorage
  useEffect(() => {
    try {
      localStorage.removeItem('wh_key_cache');
    } catch { }
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const result = await onCreateKey(keyName.trim() || 'Production Key', allowedDomains.trim() || '*');
      if (result && result.apiKey) {
        setCreatedKey(result.apiKey);
        setKeyName('');
        setAllowedDomains('*');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStartEditOrigin = (k) => {
    setEditingKeyId(k.id);
    setEditingOriginValue(k.allowed_origins || '*');
  };

  const handleSaveEditOrigin = async (id) => {
    if (!onUpdateKey) return;
    setIsSavingEdit(true);
    try {
      await onUpdateKey(id, { allowed_origins: editingOriginValue.trim() || '*' });
      setEditingKeyId(null);
    } finally {
      setIsSavingEdit(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Create New Key Bar */}
      <div className="border border-[#EAE8E1] rounded-2xl p-5 bg-white space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-semibold text-[#171614]">Create Secret API Key</h3>
            <span className={`inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold px-2.5 py-0.5 rounded-full border ${
              hasOwnDevice
                ? 'bg-[#EDF9F2] text-[#128C4A] border-[#CBEFD9]'
                : 'bg-[#FAF9F6] text-[#66635B] border-[#EAE8E1]'
            }`}>
              {hasOwnDevice ? <Smartphone className="w-3 h-3" /> : <Server className="w-3 h-3" />}
              {metaConnected
                ? 'Routes via Meta Verified Cloud API'
                : hasOwnDevice
                  ? 'Routes via Your Connected WhatsApp'
                  : 'Connect WhatsApp first to dispatch'}
            </span>
          </div>
          <span className="text-[11px] font-mono text-[#7D7A72]">
            {keys.length} / 25 keys active
          </span>
        </div>

        <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <input
            type="text"
            placeholder="Key label (e.g. Production Backend)"
            value={keyName}
            onChange={(e) => setKeyName(e.target.value)}
            className="sm:col-span-5 px-3.5 py-2.5 bg-[#FAF9F6] focus:bg-white border border-[#DEDCD4] rounded-xl text-xs text-[#171614] outline-none focus:border-[#171614] transition-all"
          />
          <input
            type="text"
            placeholder="Allowed domains (* for server-to-server)"
            value={allowedDomains}
            onChange={(e) => setAllowedDomains(e.target.value)}
            className="sm:col-span-4 px-3.5 py-2.5 bg-[#FAF9F6] focus:bg-white border border-[#DEDCD4] rounded-xl font-mono text-xs text-[#171614] outline-none focus:border-[#171614] transition-all"
          />
          <button
            type="submit"
            disabled={isSubmitting}
            className="sm:col-span-3 px-4 py-2.5 rounded-xl bg-[#171614] hover:bg-[#2B2A27] disabled:opacity-50 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isSubmitting ? 'Creating...' : 'Create API Key'}</span>
          </button>
        </form>

        {/* Show-Once Secret Key Banner */}
        {createdKey && (
          <div className="p-4 rounded-xl bg-[#EDF9F2] border border-[#25D366]/45 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#128C4A] shrink-0" />
                <span className="text-xs font-semibold text-[#128C4A]">
                  Secret Key Generated — Copy it now (shown only once for security)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setCreatedKey(null)}
                className="text-xs text-[#128C4A] hover:text-[#171614] font-medium cursor-pointer"
              >
                Done
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={createdKey}
                className="w-full px-3 py-2 rounded-lg bg-white border border-[#25D366]/40 font-mono text-xs text-[#171614] select-all outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(createdKey);
                  setCopiedNewKey(true);
                  setTimeout(() => setCopiedNewKey(false), 2000);
                }}
                className="px-4 py-2 rounded-lg bg-[#171614] hover:bg-[#2B2A27] text-white font-medium text-xs flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                {copiedNewKey ? <Check className="w-3.5 h-3.5 text-[#25D366]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedNewKey ? 'Copied!' : 'Copy Secret'}</span>
              </button>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-[#0F763E]">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>For your security, we only store a SHA-256 hash on our server. You will not be able to view this full secret again after closing.</span>
            </div>
          </div>
        )}
      </div>

      {/* API Key Cards List */}
      {loading && keys.length === 0 ? (
        <div className="grid grid-cols-1 gap-3">
          <SkeletonCard />
        </div>
      ) : keys.length === 0 ? (
        <div className="border border-dashed border-[#D8D5CC] rounded-2xl py-10 px-6 text-center bg-white">
          <Key className="w-6 h-6 text-[#9A968C] mx-auto mb-2" />
          <p className="text-sm font-semibold text-[#171614]">No API keys yet</p>
          <p className="text-xs text-[#7D7A72] mt-1">Create a key above to send WhatsApp messages from any backend.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {keys.map((k) => {
            const isEditing = editingKeyId === k.id;
            return (
              <div
                key={k.id}
                className="border border-[#EAE8E1] hover:border-[#CFCBC0] rounded-2xl p-4 sm:p-5 bg-white transition-all space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-[#FAF9F6] border border-[#EAE8E1] flex items-center justify-center text-[#171614]">
                      <Key className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-[#171614]">{k.name}</div>
                      <div className="text-[11px] font-mono text-[#7D7A72]">
                        Created {new Date(k.created_at).toLocaleDateString()} · Last used {k.last_used_at ? new Date(k.last_used_at).toLocaleDateString() : 'Never'}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onRevokeKey(k.id)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#7D7A72] hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                    title="Revoke Key"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Revoke</span>
                  </button>
                </div>

                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-2.5 border-t border-[#F4F2EC]">
                  <div className="flex items-center gap-2 flex-wrap">
                    <code className="font-mono text-xs text-[#171614] bg-[#FAF9F6] px-3 py-1.5 rounded-lg border border-[#EAE8E1]">
                      {k.key_prefix}••••••••••••
                    </code>
                    <span className="text-[10.5px] text-[#9A968C]">
                      Hashed on server
                    </span>
                  </div>

                  {/* Allowed Origins Inline Editor */}
                  <div className="flex items-center gap-2 text-xs">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#128C4A] shrink-0" />
                    <span className="text-[#7D7A72]">Allowed domains:</span>
                    {isEditing ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={editingOriginValue}
                          onChange={(e) => setEditingOriginValue(e.target.value)}
                          placeholder="*, myapp.com"
                          className="px-2 py-1 rounded-md border border-[#171614] font-mono text-[11px] text-[#171614] outline-none w-44"
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSaveEditOrigin(k.id);
                            if (e.key === 'Escape') setEditingKeyId(null);
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveEditOrigin(k.id)}
                          disabled={isSavingEdit}
                          className="p-1 rounded bg-[#171614] text-white cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingKeyId(null)}
                          className="p-1 rounded bg-[#F0EFEA] text-[#66635B] cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] bg-[#FAF9F6] text-[#171614] px-2 py-0.5 rounded border border-[#EAE8E1]">
                          {k.allowed_origins || '*'}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleStartEditOrigin(k)}
                          className="p-1 text-[#7D7A72] hover:text-[#171614] rounded cursor-pointer"
                          title="Edit Allowed Domains"
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
