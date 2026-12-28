import React, { useState, useEffect, useCallback } from 'react';
import {
  Instagram,
  Plus,
  Check,
  Trash2,
  Edit3,
  LogOut,
  Loader2,
  AlertCircle,
  CheckCircle2,
  MessageCircle,
  Send,
  Image as ImageIcon,
  ShieldCheck
} from 'lucide-react';
import {
  fetchWorkspaceInstagram,
  getInstagramAuthUrl,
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
  const [ig, setIg] = useState({
    connected: false,
    igAccountId: '',
    username: '',
    accountName: '',
    profilePictureUrl: '',
    webhookSubscribed: false,
    rules: [],
    totalPublicSent: 0,
    totalDmSent: 0
  });

  const [connectingOAuth, setConnectingOAuth] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [statusError, setStatusError] = useState(null);
  const [statusSuccess, setStatusSuccess] = useState(null);

  const [showRuleForm, setShowRuleForm] = useState(false);
  const [ruleForm, setRuleForm] = useState(EMPTY_RULE);
  const [savingRule, setSavingRule] = useState(false);
  const [mediaItems, setMediaItems] = useState([]);
  const [loadingMedia, setLoadingMedia] = useState(false);

  const loadInstagram = useCallback(async () => {
    const res = await fetchWorkspaceInstagram();
    if (res.success && res.instagram) {
      setIg(res.instagram);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadInstagram();
  }, [loadInstagram]);

  // Listen for Instagram OAuth popup completion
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
      setStatusError(res.error || 'Could not start Instagram login.');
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

  const handleDisconnect = async () => {
    if (!confirm('Disconnect Instagram and remove your connected account data?')) return;
    setDisconnecting(true);
    setStatusError(null);
    setStatusSuccess(null);
    const res = await disconnectInstagramAccount(true);
    setDisconnecting(false);
    if (res.success && res.instagram) {
      setIg(res.instagram);
      setMediaItems([]);
      setShowRuleForm(false);
      if (showToast) showToast('Instagram disconnected');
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
                  Connected
                </span>
              ) : (
                <span className="text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full bg-[#EDF9F2] text-[#128C4A] border border-[#CBEFD9]">
                  Beta
                </span>
              )}
            </div>
            <p className="text-xs text-[#66635B] mt-0.5">
              {ig.connected
                ? `${ig.totalPublicSent || 0} public replies · ${ig.totalDmSent || 0} DMs sent`
                : 'Auto-reply to Reel & Post comments publicly and send instant Comment-to-DM links.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {ig.connected && (
            <>
              <button
                type="button"
                onClick={openNewRule}
                className="px-4 py-2 rounded-xl bg-[#171614] hover:bg-[#2B2A27] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>New Rule</span>
              </button>
              <button
                type="button"
                disabled={disconnecting}
                onClick={handleDisconnect}
                className="px-3.5 py-2 rounded-xl bg-white hover:bg-red-50 border border-[#DEDCD4] hover:border-red-200 text-xs font-medium text-red-600 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{disconnecting ? 'Removing...' : 'Disconnect'}</span>
              </button>
            </>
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

      {/* CLEAN SINGLE CONNECT CARD (When not connected) */}
      {!ig.connected && (
        <div className="bg-white border border-[#DEDCD4] rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#EDF9F2] border border-[#CBEFD9] text-[#128C4A] text-[11px] font-semibold">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Official Instagram Integration</span>
            </div>
            <h3 className="text-xl font-semibold text-[#171614] tracking-tight">
              Connect your Instagram Business or Creator account
            </h3>
            <p className="text-sm text-[#66635B] leading-relaxed">
              Automatically reply publicly to comments on your Posts &amp; Reels and send instant private DMs with links, prices, or booking details.
            </p>
            <ul className="text-xs text-[#66635B] space-y-1.5 pt-1">
              <li>• Works with public Instagram Business and Creator accounts</li>
              <li>• Pick specific Posts/Reels or run across all posts</li>
              <li>• Disconnect and delete your data anytime in 1 click</li>
            </ul>
          </div>

          <button
            type="button"
            disabled={connectingOAuth}
            onClick={handleContinueWithInstagram}
            className="px-6 py-3.5 rounded-xl bg-[#171614] hover:bg-[#2B2A27] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2.5 shrink-0 cursor-pointer"
          >
            {connectingOAuth ? <Loader2 className="w-4 h-4 animate-spin" /> : <Instagram className="w-4 h-4" />}
            <span>{connectingOAuth ? 'Opening Instagram Login...' : 'Continue with Instagram'}</span>
          </button>
        </div>
      )}

      {/* AUTOMATION RULES (When Connected) */}
      {ig.connected && (
        <div className="space-y-5">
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

              {/* Post / Reel Picker */}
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
                    <span>{ruleForm.triggerType === 'dm' ? 'Auto DM Reply' : '2. Private Reply (Comment-to-DM)'}</span>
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
    </div>
  );
}
