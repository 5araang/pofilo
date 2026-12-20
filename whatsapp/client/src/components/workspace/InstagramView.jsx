import React, { useState, useEffect, useCallback } from 'react';
import {
  Instagram,
  Plus,
  Check,
  Copy,
  Trash2,
  Edit3,
  RefreshCw,
  LogOut,
  Loader2,
  AlertCircle,
  CheckCircle2,
  MessageCircle,
  Send,
  Image as ImageIcon,
  ShieldCheck,
  ExternalLink,
  KeyRound,
  Activity
} from 'lucide-react';
import {
  fetchWorkspaceInstagram,
  getInstagramAuthUrl,
  connectInstagramToken,
  disconnectInstagramAccount,
  fetchInstagramMediaList,
  saveInstagramRule,
  deleteInstagramRule
} from '../../lib/workspaceApi';

const EMPTY_RULE = {
  id: '',
  name: '',
  triggerType: 'comment',
  mediaId: 'all',
  mediaLabel: 'All Posts & Reels',
  keywordsText: 'LINK, PRICE',
  matchMode: 'contains',
  sendPublicReply: true,
  publicReplyText: 'Thanks! Just sent you the details in DM 👇',
  sendPrivateReply: true,
  privateReplyText: 'Hi! Here are the details you asked for:',
  replyLink: '',
  enabled: true
};

export default function InstagramView({ showToast }) {
  const [loading, setLoading] = useState(true);
  const [subTab, setSubTab] = useState('rules'); // 'rules' | 'logs' | 'setup'
  const [ig, setIg] = useState({
    connected: false,
    igAccountId: '',
    username: '',
    accountName: '',
    profilePictureUrl: '',
    webhookSubscribed: false,
    rules: [],
    logs: [],
    totalPublicSent: 0,
    totalDmSent: 0
  });
  const [metaInfo, setMetaInfo] = useState({
    metaConfigured: false,
    metaAppId: '',
    metaRedirectUri: 'https://wapi.5araang.in/api/workspace/instagram/callback',
    webhookCallbackUrl: 'https://wapi.5araang.in/api/webhooks/instagram',
    dataDeletionUrl: 'https://wapi.5araang.in/api/instagram/data-deletion',
    webhookVerifyConfigured: false
  });

  // Connect states
  const [connectingOAuth, setConnectingOAuth] = useState(false);
  const [tokenInput, setTokenInput] = useState('');
  const [igIdInput, setIgIdInput] = useState('');
  const [connectingToken, setConnectingToken] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [statusError, setStatusError] = useState(null);
  const [statusSuccess, setStatusSuccess] = useState(null);

  // Rule form & media picker
  const [showRuleForm, setShowRuleForm] = useState(false);
  const [ruleForm, setRuleForm] = useState(EMPTY_RULE);
  const [savingRule, setSavingRule] = useState(false);
  const [mediaItems, setMediaItems] = useState([]);
  const [loadingMedia, setLoadingMedia] = useState(false);
  const [copiedField, setCopiedField] = useState('');

  const loadInstagram = useCallback(async () => {
    const res = await fetchWorkspaceInstagram();
    if (res.success && res.instagram) {
      setIg(res.instagram);
      setMetaInfo({
        metaConfigured: res.metaConfigured,
        metaAppId: res.metaAppId,
        metaRedirectUri: res.metaRedirectUri || 'https://wapi.5araang.in/api/workspace/instagram/callback',
        webhookCallbackUrl: res.webhookCallbackUrl || 'https://wapi.5araang.in/api/webhooks/instagram',
        dataDeletionUrl: res.dataDeletionUrl || 'https://wapi.5araang.in/api/instagram/data-deletion',
        webhookVerifyConfigured: res.webhookVerifyConfigured
      });
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadInstagram();
  }, [loadInstagram]);

  // Listen for Meta OAuth popup callback
  useEffect(() => {
    const onMessage = (event) => {
      const data = event?.data;
      if (!data || data.type !== 'whape_ig_oauth') return;
      setConnectingOAuth(false);
      if (data.success) {
        setStatusError(null);
        setStatusSuccess(`Connected Instagram account @${data.username || 'account'}!`);
        loadInstagram();
        if (showToast) showToast('Instagram connected!');
      } else {
        setStatusError(data.error || 'Instagram connection failed.');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [loadInstagram, showToast]);

  // Check URL query param after same-tab redirect
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const status = params.get('ig');
      if (status === 'connected') {
        setStatusSuccess('Instagram account connected!');
        if (showToast) showToast('Instagram connected!');
        window.history.replaceState({}, '', window.location.pathname);
      } else if (status === 'error') {
        setStatusError('Instagram login was cancelled or failed.');
        window.history.replaceState({}, '', window.location.pathname);
      }
    } catch { }
  }, [showToast]);

  const handleContinueWithInstagram = async () => {
    setConnectingOAuth(true);
    setStatusError(null);
    setStatusSuccess(null);
    const res = await getInstagramAuthUrl();
    if (!res.success || !res.authUrl) {
      setConnectingOAuth(false);
      setStatusError(res.error || 'Could not start Meta Unified Login.');
      return;
    }

    const w = 560;
    const h = 680;
    const left = Math.max(0, (window.screen.width - w) / 2);
    const top = Math.max(0, (window.screen.height - h) / 2);
    const popup = window.open(
      res.authUrl,
      'whape_ig_oauth',
      `width=${w},height=${h},left=${left},top=${top},noopener=no`
    );
    if (!popup) {
      window.location.href = res.authUrl;
      return;
    }
    const timer = setInterval(() => {
      if (popup.closed) {
        clearInterval(timer);
        setConnectingOAuth(false);
        loadInstagram();
      }
    }, 800);
  };

  const handleConnectToken = async (e) => {
    e.preventDefault();
    if (!tokenInput.trim()) return;
    setConnectingToken(true);
    setStatusError(null);
    setStatusSuccess(null);
    const res = await connectInstagramToken(tokenInput.trim(), igIdInput.trim());
    setConnectingToken(false);
    if (res.success && res.instagram) {
      setIg(res.instagram);
      setTokenInput('');
      setIgIdInput('');
      setStatusSuccess(`Connected @${res.instagram.username || res.instagram.igAccountId}! Comment-to-DM automation is ready.`);
      if (showToast) showToast('Instagram connected!');
    } else {
      setStatusError(res.error || 'Could not verify token.');
    }
  };

  const handleDisconnect = async () => {
    if (!confirm('Disconnect Instagram and permanently delete your stored Instagram token, rules, and activity logs?')) return;
    setDisconnecting(true);
    setStatusError(null);
    setStatusSuccess(null);
    const res = await disconnectInstagramAccount(true);
    setDisconnecting(false);
    if (res.success && res.instagram) {
      setIg(res.instagram);
      setMediaItems([]);
      setShowRuleForm(false);
      if (showToast) showToast('Instagram disconnected & data deleted');
    } else {
      setStatusError(res.error || 'Could not disconnect Instagram.');
    }
  };

  const handleLoadMedia = async () => {
    setLoadingMedia(true);
    setStatusError(null);
    const res = await fetchInstagramMediaList();
    setLoadingMedia(false);
    if (res.success) {
      setMediaItems(res.media || []);
      if ((res.media || []).length === 0 && showToast) {
        showToast('No posts or reels found on this account yet');
      }
    } else {
      setStatusError(res.error || 'Could not fetch posts & reels.');
    }
  };

  const openNewRule = () => {
    setRuleForm(EMPTY_RULE);
    setShowRuleForm(true);
  };

  const openEditRule = (rule) => {
    setRuleForm({
      id: rule.id,
      name: rule.name || '',
      triggerType: rule.triggerType || 'comment',
      mediaId: rule.mediaId || 'all',
      mediaLabel: rule.mediaLabel || 'All Posts & Reels',
      keywordsText: (rule.keywords || []).join(', '),
      matchMode: rule.matchMode || 'contains',
      sendPublicReply: Boolean(rule.sendPublicReply),
      publicReplyText: rule.publicReplyText || '',
      sendPrivateReply: Boolean(rule.sendPrivateReply),
      privateReplyText: rule.privateReplyText || '',
      replyLink: rule.replyLink || '',
      enabled: Boolean(rule.enabled)
    });
    setShowRuleForm(true);
  };

  const handleSaveRule = async (e) => {
    e.preventDefault();
    setSavingRule(true);
    setStatusError(null);
    const keywords = ruleForm.keywordsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const payload = {
      id: ruleForm.id || '',
      name: ruleForm.name.trim() || (ruleForm.triggerType === 'dm' ? 'DM Auto Reply' : 'Comment-to-DM Rule'),
      triggerType: ruleForm.triggerType,
      mediaId: ruleForm.triggerType === 'comment' ? (ruleForm.mediaId || 'all') : '',
      mediaLabel: ruleForm.triggerType === 'comment' ? (ruleForm.mediaLabel || 'All Posts & Reels') : '',
      keywords: keywords.length ? keywords : ['LINK'],
      matchMode: ruleForm.matchMode,
      sendPublicReply: ruleForm.triggerType === 'comment' ? ruleForm.sendPublicReply : false,
      publicReplyText: ruleForm.publicReplyText.trim(),
      sendPrivateReply: ruleForm.triggerType === 'dm' ? true : ruleForm.sendPrivateReply,
      privateReplyText: ruleForm.privateReplyText.trim(),
      replyLink: ruleForm.replyLink.trim(),
      enabled: ruleForm.enabled
    };
    const res = await saveInstagramRule(payload);
    setSavingRule(false);
    if (res.success && res.instagram) {
      setIg(res.instagram);
      setShowRuleForm(false);
      setRuleForm(EMPTY_RULE);
      if (showToast) showToast(ruleForm.id ? 'Rule updated' : 'Instagram rule created');
    } else {
      setStatusError(res.error || 'Could not save rule.');
    }
  };

  const handleToggleRule = async (rule) => {
    const res = await saveInstagramRule({ ...rule, enabled: !rule.enabled });
    if (res.success && res.instagram) {
      setIg(res.instagram);
      if (showToast) showToast(`${rule.name} ${!rule.enabled ? 'activated' : 'paused'}`);
    }
  };

  const handleDeleteRule = async (id) => {
    if (!confirm('Delete this Instagram automation rule?')) return;
    const res = await deleteInstagramRule(id);
    if (res.success && res.instagram) {
      setIg(res.instagram);
      if (showToast) showToast('Rule deleted');
    }
  };

  const copyText = (key, val) => {
    navigator.clipboard.writeText(val);
    setCopiedField(key);
    setTimeout(() => setCopiedField(''), 1800);
    if (showToast) showToast('Copied to clipboard');
  };

  if (loading) {
    return (
      <div className="w-full py-16 text-center text-xs text-[#66635B]">
        Loading Instagram Automation...
      </div>
    );
  }

  return (
    <div className="w-full space-y-5 pb-8">
      {/* TOP BAR */}
      <div className="bg-white border border-[#DEDCD4] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          {ig.connected && ig.profilePictureUrl ? (
            <img
              src={ig.profilePictureUrl}
              alt={ig.username}
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-xl object-cover border border-[#EAE8E1]"
            />
          ) : (
            <div className="w-11 h-11 rounded-xl bg-[#FAF9F6] border border-[#EAE8E1] text-[#171614] flex items-center justify-center shrink-0">
              <Instagram className="w-5 h-5" />
            </div>
          )}

          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-semibold text-[#171614] tracking-tight">
                {ig.connected ? `@${ig.username || ig.igAccountId}` : 'Instagram Automation'}
              </h2>
              {ig.connected ? (
                <span className="text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full bg-[#EDF9F2] text-[#128C4A] border border-[#CBEFD9]">
                  {ig.webhookSubscribed ? 'Connected · Webhooks Active' : 'Connected'}
                </span>
              ) : (
                <span className="text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full bg-[#F3F2EE] text-[#7D7A72]">
                  Official Meta API
                </span>
              )}
            </div>
            <p className="text-xs text-[#66635B] mt-0.5">
              {ig.connected
                ? `Account ID: ${ig.igAccountId} · ${ig.totalPublicSent || 0} public replies · ${ig.totalDmSent || 0} DMs sent`
                : 'Auto-reply to Reel/Post comments publicly and send instant Comment-to-DM links using Meta’s official Instagram API.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-xl bg-[#F6F5F0] border border-[#DEDCD4]">
            {[
              { id: 'rules', label: 'Automations' },
              { id: 'logs', label: `Logs (${(ig.logs || []).length})` },
              { id: 'setup', label: 'Meta Setup' }
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  subTab === t.id ? 'bg-white text-[#171614] shadow-2xs font-semibold' : 'text-[#66635B] hover:text-[#171614]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {ig.connected && (
            <button
              type="button"
              disabled={disconnecting}
              onClick={handleDisconnect}
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-red-50 border border-[#DEDCD4] hover:border-red-200 text-xs font-medium text-red-600 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{disconnecting ? 'Removing...' : 'Disconnect & Delete Data'}</span>
            </button>
          )}
        </div>
      </div>

      {statusSuccess && (
        <div className="p-3.5 rounded-xl bg-[#EDF9F2] border border-[#CBEFD9] text-xs text-[#128C4A] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusSuccess}</span>
        </div>
      )}

      {statusError && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{statusError}</span>
        </div>
      )}

      {/* CONNECT PANEL (When not connected and not on Setup tab) */}
      {!ig.connected && subTab !== 'setup' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Option 1: Official Meta Unified Login */}
          <div className="bg-white border border-[#DEDCD4] rounded-2xl p-6 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#EDF9F2] border border-[#CBEFD9] text-[#128C4A] text-[11px] font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Recommended · Official Unified Login</span>
              </div>
              <h3 className="text-base font-semibold text-[#171614]">
                Continue with Instagram (Meta OAuth)
              </h3>
              <p className="text-xs text-[#66635B] leading-relaxed">
                Connect your public <strong>Instagram Business or Creator</strong> account in 1 click. Requests only the 3 permissions needed: <code className="font-mono text-[11px]">instagram_basic</code>, <code className="font-mono text-[11px]">instagram_manage_comments</code>, and <code className="font-mono text-[11px]">instagram_manage_messages</code>.
              </p>
              <ul className="text-xs text-[#66635B] space-y-1.5 pt-1">
                <li>• Automatically subscribes to comment &amp; DM webhooks</li>
                <li>• Tokens encrypted at rest with AES-256-GCM</li>
                <li>• Make sure <strong>Allow access to messages</strong> is enabled in Instagram settings</li>
              </ul>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-[#EFECE4]">
              <button
                type="button"
                disabled={connectingOAuth}
                onClick={handleContinueWithInstagram}
                className="w-full py-3 px-4 rounded-xl bg-[#171614] hover:bg-[#2B2A27] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {connectingOAuth ? <Loader2 className="w-4 h-4 animate-spin" /> : <Instagram className="w-4 h-4" />}
                <span>{connectingOAuth ? 'Opening Meta Login...' : 'Continue with Instagram'}</span>
              </button>
              {!metaInfo.metaConfigured && (
                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  Add <code className="font-mono">META_APP_ID</code> &amp; <code className="font-mono">META_APP_SECRET</code> on VPS to activate 1-click OAuth, or use the Tester Token box on the right right now.
                </p>
              )}
            </div>
          </div>

          {/* Option 2: Direct Tester / System-User Access Token */}
          <form onSubmit={handleConnectToken} className="bg-white border border-[#DEDCD4] rounded-2xl p-6 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F6F5F0] border border-[#DEDCD4] text-[#66635B] text-[11px] font-semibold">
                <KeyRound className="w-3.5 h-3.5" />
                <span>Instant Standard Access Testing</span>
              </div>
              <h3 className="text-base font-semibold text-[#171614]">
                Connect with Meta Tester Access Token
              </h3>
              <p className="text-xs text-[#66635B] leading-relaxed">
                Paste the access token generated in Step 2 of your Meta Developer Dashboard to test Comment-to-DM on your own account immediately.
              </p>

              <div className="space-y-3 pt-1">
                <div>
                  <label className="block text-xs font-medium text-[#171614] mb-1">
                    Instagram / Meta Access Token
                  </label>
                  <input
                    type="password"
                    required
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder="EAA... or IGQ..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#D4D1C8] focus:border-[#171614] focus:bg-white text-xs font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#171614] mb-1">
                    Instagram Account ID <span className="text-[#7D7A72] font-normal">(optional — auto-detected if blank)</span>
                  </label>
                  <input
                    type="text"
                    value={igIdInput}
                    onChange={(e) => setIgIdInput(e.target.value)}
                    placeholder="e.g. 17841400000000000"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#D4D1C8] focus:border-[#171614] focus:bg-white text-xs font-mono outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-[#EFECE4] flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setSubTab('setup')}
                className="text-xs font-medium text-[#128C4A] hover:underline cursor-pointer"
              >
                View Webhook &amp; Redirect URLs →
              </button>
              <button
                type="submit"
                disabled={connectingToken || !tokenInput.trim()}
                className="px-5 py-2.5 rounded-xl bg-[#128C4A] hover:bg-[#0F763E] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {connectingToken ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>{connectingToken ? 'Verifying...' : 'Verify & Connect'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 1: AUTOMATION RULES (When Connected) */}
      {ig.connected && subTab === 'rules' && (
        <div className="space-y-5">
          {/* Action strip */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-[#171614]">Comment-to-DM &amp; DM Rules</h3>
              <p className="text-xs text-[#66635B]">
                When someone comments your keyword on a Post or Reel, Whape posts a public reply and sends a private DM automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={openNewRule}
              className="px-4 py-2.5 rounded-xl bg-[#171614] hover:bg-[#2B2A27] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>New Instagram Rule</span>
            </button>
          </div>

          {/* RULE BUILDER FORM */}
          {showRuleForm && (
            <form onSubmit={handleSaveRule} className="bg-white border border-[#171614] rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-[#EFECE4] pb-3">
                <h4 className="text-sm font-semibold text-[#171614]">
                  {ruleForm.id ? 'Edit Automation Rule' : 'Create Comment-to-DM / DM Rule'}
                </h4>
                <button
                  type="button"
                  onClick={() => setShowRuleForm(false)}
                  className="text-xs text-[#66635B] hover:text-[#171614] cursor-pointer"
                >
                  Cancel
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#171614] mb-1.5">Rule Name</label>
                  <input
                    type="text"
                    required
                    value={ruleForm.name}
                    onChange={(e) => setRuleForm({ ...ruleForm, name: e.target.value })}
                    placeholder="e.g. Reel Link Drop"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#D4D1C8] focus:border-[#171614] focus:bg-white text-xs outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#171614] mb-1.5">Trigger</label>
                  <select
                    value={ruleForm.triggerType}
                    onChange={(e) => setRuleForm({ ...ruleForm, triggerType: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#D4D1C8] focus:border-[#171614] focus:bg-white text-xs outline-none"
                  >
                    <option value="comment">Comment on Post / Reel → Public Reply + DM</option>
                    <option value="dm">Incoming Instagram DM Keyword</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#171614] mb-1.5">Keyword Match</label>
                  <select
                    value={ruleForm.matchMode}
                    onChange={(e) => setRuleForm({ ...ruleForm, matchMode: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#D4D1C8] focus:border-[#171614] focus:bg-white text-xs outline-none"
                  >
                    <option value="contains">Comment contains keyword</option>
                    <option value="exact">Exact keyword match</option>
                    <option value="any">Any comment / message</option>
                  </select>
                </div>
              </div>

              {ruleForm.matchMode !== 'any' && (
                <div>
                  <label className="block text-xs font-medium text-[#171614] mb-1.5">
                    Keywords <span className="text-[#7D7A72] font-normal">(comma-separated, e.g. LINK, PRICE, INFO)</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={ruleForm.keywordsText}
                    onChange={(e) => setRuleForm({ ...ruleForm, keywordsText: e.target.value })}
                    placeholder="LINK, PRICE, DETAILS"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#D4D1C8] focus:border-[#171614] focus:bg-white text-xs font-mono outline-none"
                  />
                </div>
              )}

              {/* Post / Reel Picker (for comment rules) */}
              {ruleForm.triggerType === 'comment' && (
                <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#EAE8E1] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-[#171614]">Target Post or Reel</div>
                      <div className="text-[11px] text-[#66635B]">
                        Selected: <strong>{ruleForm.mediaLabel || 'All Posts & Reels'}</strong>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setRuleForm({ ...ruleForm, mediaId: 'all', mediaLabel: 'All Posts & Reels' })}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                          ruleForm.mediaId === 'all'
                            ? 'bg-[#171614] text-white border-[#171614]'
                            : 'bg-white text-[#171614] border-[#DEDCD4]'
                        }`}
                      >
                        All Posts &amp; Reels
                      </button>
                      <button
                        type="button"
                        disabled={loadingMedia}
                        onClick={handleLoadMedia}
                        className="px-3 py-1.5 rounded-lg bg-white hover:bg-[#F3F2EE] border border-[#DEDCD4] text-xs font-medium text-[#171614] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {loadingMedia ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImageIcon className="w-3.5 h-3.5 text-[#128C4A]" />}
                        <span>{loadingMedia ? 'Loading...' : 'Pick Specific Post / Reel'}</span>
                      </button>
                    </div>
                  </div>

                  {mediaItems.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 pt-2">
                      {mediaItems.map((m) => {
                        const selected = ruleForm.mediaId === m.id;
                        const imgSrc = m.thumbnailUrl || m.mediaUrl;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() =>
                              setRuleForm({
                                ...ruleForm,
                                mediaId: m.id,
                                mediaLabel: m.caption ? m.caption.slice(0, 42) : `${m.mediaType} (${m.id.slice(-6)})`
                              })
                            }
                            className={`text-left rounded-xl overflow-hidden border-2 transition-all cursor-pointer bg-white ${
                              selected ? 'border-[#128C4A] ring-2 ring-[#128C4A]/20' : 'border-[#EAE8E1] hover:border-[#BDB9AE]'
                            }`}
                          >
                            <div className="aspect-square bg-[#F3F2EE] flex items-center justify-center overflow-hidden">
                              {imgSrc ? (
                                <img src={imgSrc} alt={m.caption || m.mediaType} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                              ) : (
                                <ImageIcon className="w-5 h-5 text-[#A8A59C]" />
                              )}
                            </div>
                            <div className="p-2">
                              <div className="text-[10px] font-mono uppercase text-[#7D7A72]">{m.mediaType}</div>
                              <div className="text-[11px] text-[#171614] truncate">{m.caption || 'No caption'}</div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Replies */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {ruleForm.triggerType === 'comment' && (
                  <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#EAE8E1] space-y-2.5">
                    <label className="flex items-center gap-2 text-xs font-semibold text-[#171614] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ruleForm.sendPublicReply}
                        onChange={(e) => setRuleForm({ ...ruleForm, sendPublicReply: e.target.checked })}
                        className="accent-[#128C4A] w-4 h-4"
                      />
                      <MessageCircle className="w-3.5 h-3.5 text-[#128C4A]" />
                      <span>1. Public Reply under comment</span>
                    </label>
                    <textarea
                      rows={3}
                      disabled={!ruleForm.sendPublicReply}
                      value={ruleForm.publicReplyText}
                      onChange={(e) => setRuleForm({ ...ruleForm, publicReplyText: e.target.value })}
                      placeholder="Thanks! Just sent you the link in DM 👇"
                      className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#D4D1C8] text-xs outline-none resize-none disabled:opacity-50"
                    />
                  </div>
                )}

                <div className={`p-4 rounded-xl bg-[#FAF9F6] border border-[#EAE8E1] space-y-2.5 ${ruleForm.triggerType === 'dm' ? 'lg:col-span-2' : ''}`}>
                  <label className="flex items-center gap-2 text-xs font-semibold text-[#171614] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ruleForm.triggerType === 'dm' ? true : ruleForm.sendPrivateReply}
                      disabled={ruleForm.triggerType === 'dm'}
                      onChange={(e) => setRuleForm({ ...ruleForm, sendPrivateReply: e.target.checked })}
                      className="accent-[#128C4A] w-4 h-4"
                    />
                    <Send className="w-3.5 h-3.5 text-[#128C4A]" />
                    <span>{ruleForm.triggerType === 'dm' ? 'Auto DM Reply (24h window)' : '2. Private Reply (Comment-to-DM)'}</span>
                  </label>
                  <textarea
                    rows={3}
                    disabled={ruleForm.triggerType === 'comment' && !ruleForm.sendPrivateReply}
                    value={ruleForm.privateReplyText}
                    onChange={(e) => setRuleForm({ ...ruleForm, privateReplyText: e.target.value })}
                    placeholder="Hi! Here is the link and pricing you asked for:"
                    className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#D4D1C8] text-xs outline-none resize-none disabled:opacity-50"
                  />
                  <input
                    type="url"
                    value={ruleForm.replyLink}
                    onChange={(e) => setRuleForm({ ...ruleForm, replyLink: e.target.value })}
                    placeholder="Optional link to append (https://...)"
                    className="w-full px-3 py-2 rounded-xl bg-white border border-[#D4D1C8] text-xs font-mono outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EFECE4]">
                <button
                  type="button"
                  onClick={() => setShowRuleForm(false)}
                  className="px-4 py-2 rounded-xl bg-white border border-[#DEDCD4] text-xs font-medium text-[#66635B] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRule}
                  className="px-5 py-2 rounded-xl bg-[#128C4A] hover:bg-[#0F763E] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {savingRule ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  <span>{savingRule ? 'Saving...' : 'Save Rule'}</span>
                </button>
              </div>
            </form>
          )}

          {/* RULES GRID */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {(ig.rules || []).map((r) => (
              <div key={r.id} className="bg-white border border-[#DEDCD4] rounded-2xl p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-sm font-semibold text-[#171614]">{r.name}</h4>
                        <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-[#F6F5F0] border border-[#EAE8E1] text-[#66635B]">
                          {r.triggerType === 'dm' ? 'DM Trigger' : 'Comment → DM'}
                        </span>
                      </div>
                      {r.triggerType === 'comment' && (
                        <div className="text-[11px] text-[#7D7A72] mt-0.5">
                          Target: {r.mediaLabel || 'All Posts & Reels'}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={r.enabled}
                      onClick={() => handleToggleRule(r)}
                      className={`w-10 h-5.5 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                        r.enabled ? 'bg-[#128C4A]' : 'bg-[#CFCBC0]'
                      }`}
                    >
                      <span className={`block w-4.5 h-4.5 rounded-full bg-white transition-transform ${r.enabled ? 'translate-x-4.5' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  {/* Keywords */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] text-[#7D7A72]">Keywords:</span>
                    {r.matchMode === 'any' ? (
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#EDF9F2] text-[#128C4A] border border-[#CBEFD9]">
                        Any comment
                      </span>
                    ) : (
                      (r.keywords || []).map((kw) => (
                        <span key={kw} className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#FAF9F6] border border-[#EAE8E1] text-[#171614]">
                          {kw}
                        </span>
                      ))
                    )}
                  </div>

                  {/* Reply previews */}
                  <div className="space-y-2 text-xs">
                    {r.sendPublicReply && r.publicReplyText && (
                      <div className="p-2.5 rounded-xl bg-[#FAF9F6] border border-[#EAE8E1]">
                        <div className="text-[10px] font-semibold uppercase text-[#7D7A72] mb-0.5">Public Reply</div>
                        <div className="text-[#171614]">{r.publicReplyText}</div>
                      </div>
                    )}
                    {r.sendPrivateReply && r.privateReplyText && (
                      <div className="p-2.5 rounded-xl bg-[#EDF9F2]/60 border border-[#CBEFD9]">
                        <div className="text-[10px] font-semibold uppercase text-[#128C4A] mb-0.5">Private DM</div>
                        <div className="text-[#171614] whitespace-pre-wrap">
                          {r.privateReplyText}
                          {r.replyLink ? `\n${r.replyLink}` : ''}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-[#EFECE4] flex items-center justify-between text-[11px] text-[#7D7A72]">
                  <span className="font-mono">
                    {r.hitCount || 0} matched · {r.publicSentCount || 0} public · {r.dmSentCount || 0} DMs
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditRule(r)}
                      className="p-1.5 rounded-lg hover:bg-[#FAF9F6] text-[#66635B] hover:text-[#171614] cursor-pointer"
                      title="Edit rule"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteRule(r.id)}
                      className="p-1.5 rounded-lg hover:bg-red-50 text-[#66635B] hover:text-red-600 cursor-pointer"
                      title="Delete rule"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: ACTIVITY LOGS */}
      {subTab === 'logs' && (
        <div className="bg-white border border-[#DEDCD4] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#128C4A]" />
              <h3 className="text-sm font-semibold text-[#171614]">Recent Instagram Webhook Activity</h3>
            </div>
            <button
              type="button"
              onClick={loadInstagram}
              className="px-3 py-1.5 rounded-lg bg-[#F6F5F0] hover:bg-[#EAE8E1] border border-[#DEDCD4] text-xs font-medium text-[#171614] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
          </div>

          {(ig.logs || []).length === 0 ? (
            <div className="py-12 text-center text-xs text-[#7D7A72]">
              No matched comments or DMs yet. Comment your keyword (e.g. <code className="font-mono">LINK</code>) on a post or reel to test!
            </div>
          ) : (
            <div className="divide-y divide-[#EFECE4]">
              {(ig.logs || []).map((log) => (
                <div key={log.id} className="py-3 flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-[#171614]">@{log.username || 'user'}</span>
                      <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-[#F6F5F0] text-[#66635B]">
                        {log.eventType}
                      </span>
                      {log.ruleName && (
                        <span className="text-[11px] text-[#7D7A72]">Rule: {log.ruleName}</span>
                      )}
                    </div>
                    <p className="text-xs text-[#66635B]">“{log.text}”</p>
                    {log.error && (
                      <p className="text-[11px] text-red-600 font-mono">{log.error}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    {log.publicReplied && (
                      <span className="px-2 py-0.5 rounded-full bg-[#EDF9F2] text-[#128C4A] border border-[#CBEFD9] font-medium">
                        Public Reply ✓
                      </span>
                    )}
                    {log.dmReplied && (
                      <span className="px-2 py-0.5 rounded-full bg-[#EDF9F2] text-[#128C4A] border border-[#CBEFD9] font-medium">
                        DM Sent ✓
                      </span>
                    )}
                    <span className="text-[#9A968C] font-mono">
                      {log.timestamp ? new Date(log.timestamp).toLocaleTimeString() : ''}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: META SETUP & APP REVIEW URLS */}
      {subTab === 'setup' && (
        <div className="bg-white border border-[#DEDCD4] rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="border-b border-[#EFECE4] pb-4">
            <h3 className="text-base font-semibold text-[#171614]">Meta Developer Dashboard Setup &amp; App Review URLs</h3>
            <p className="text-xs text-[#66635B] mt-0.5">
              Copy these exact HTTPS URLs into your Meta App Dashboard (Instagram API with Unified Login).
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { key: 'redirect', label: '1. OAuth Redirect URL (Production)', val: metaInfo.metaRedirectUri },
              { key: 'redirectLocal', label: '1b. OAuth Redirect URL (Localhost Testing)', val: 'http://localhost:3100/api/workspace/instagram/callback' },
              { key: 'webhook', label: '2. Webhook Callback URL (Production HTTPS)', val: metaInfo.webhookCallbackUrl },
              { key: 'deletion', label: '3. Data Deletion URL (App Review Required)', val: metaInfo.dataDeletionUrl },
              { key: 'deauth', label: '4. Deauthorize Callback URL', val: 'https://wapi.5araang.in/api/instagram/deauthorize' },
              { key: 'localOrigin', label: '5. Localhost Frontend Origin (CORS Enabled)', val: 'http://localhost:5173' }
            ].map((item) => (
              <div key={item.key} className="p-3.5 rounded-xl bg-[#FAF9F6] border border-[#EAE8E1] space-y-1.5">
                <div className="text-xs font-semibold text-[#171614]">{item.label}</div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 text-[11px] font-mono text-[#171614] bg-white px-2.5 py-1.5 rounded-lg border border-[#EAE8E1] truncate">
                    {item.val}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText(item.key, item.val)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#171614] text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    {copiedField === item.key ? <Check className="w-3.5 h-3.5 text-[#25D366]" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedField === item.key ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
            <div className="p-4 rounded-xl bg-[#EDF9F2] border border-[#CBEFD9] space-y-2">
              <div className="text-xs font-semibold text-[#128C4A]">Minimal Permissions (Trim before App Review)</div>
              <p className="text-xs text-[#0F763E] leading-relaxed">
                Keep ONLY these 3 permissions in your Unified Login config — remove <code className="font-mono">instagram_content_publish</code>, <code className="font-mono">ads_management</code>, and <code className="font-mono">ads_read</code>:
              </p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {['instagram_basic', 'instagram_manage_comments', 'instagram_manage_messages'].map((p) => (
                  <span key={p} className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-white border border-[#CBEFD9] text-[#128C4A] font-semibold">
                    {p}
                  </span>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#EAE8E1] space-y-2">
              <div className="text-xs font-semibold text-[#171614]">Webhook Fields to Subscribe</div>
              <p className="text-xs text-[#66635B] leading-relaxed">
                After saving the Callback URL and your <code className="font-mono">META_WEBHOOK_VERIFY_TOKEN</code> on VPS, subscribe to:
              </p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {['comments', 'messages', 'messaging_postbacks'].map((f) => (
                  <span key={f} className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-white border border-[#DEDCD4] text-[#171614] font-semibold">
                    {f}
                  </span>
                ))}
              </div>
              <a
                href={metaInfo.dataDeletionUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#128C4A] hover:underline pt-1"
              >
                <span>Preview public Data Deletion page</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
