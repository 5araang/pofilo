import React, { useState, useEffect, useCallback } from 'react';
import {
  FileSpreadsheet,
  Bell,
  Check,
  Send,
  Download,
  ExternalLink,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Plus,
  LogOut,
  ChevronDown,
  ChevronUp,
  Table2
} from 'lucide-react';
import {
  fetchWorkspaceConnectors,
  saveWorkspaceConnectors,
  testGoogleSheetConnector,
  getGoogleSheetsAuthUrl,
  createOrganizedGoogleSheet,
  disconnectGoogleSheets
} from '../../lib/workspaceApi';

function GoogleLogo({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
      <path fill="#34A853" d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z" />
      <path fill="#FBBC05" d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z" />
      <path fill="#EA4335" d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
    </svg>
  );
}

const ORGANIZED_TABS = [
  { name: 'Summary', desc: 'Live totals with automatic formulas', dot: 'bg-[#128C4A]' },
  { name: 'Bookings', desc: 'Slots, appointments & confirmed orders', dot: 'bg-[#25D366]' },
  { name: 'Customer Answers', desc: 'Replies collected from questions', dot: 'bg-blue-500' },
  { name: 'Leads', desc: 'Every new WhatsApp inquiry & phone', dot: 'bg-amber-500' }
];

export default function ConnectorsView({ workspace, showToast }) {
  const [loading, setLoading] = useState(true);
  const [googleOAuthConfigured, setGoogleOAuthConfigured] = useState(true);
  const [googleRedirectUri, setGoogleRedirectUri] = useState('');
  const [connectingGoogle, setConnectingGoogle] = useState(false);
  const [creatingSheet, setCreatingSheet] = useState(false);
  const [disconnectingGoogle, setDisconnectingGoogle] = useState(false);
  const [savingSheet, setSavingSheet] = useState(false);
  const [testingSheet, setTestingSheet] = useState(false);
  const [showAdvancedWebhook, setShowAdvancedWebhook] = useState(false);
  const [sheetError, setSheetError] = useState(null);
  const [sheetSuccess, setSheetSuccess] = useState(null);

  const defaultSheetTitle = workspace?.profile?.businessName && workspace.profile.businessName !== 'My Business'
    ? `${workspace.profile.businessName} — Whape Tracker`
    : 'Whape Business Tracker';

  const [newSheetTitle, setNewSheetTitle] = useState(defaultSheetTitle);

  const [connectors, setConnectors] = useState({
    googleSheet: {
      connected: false,
      googleConnected: false,
      googleEmail: '',
      spreadsheetId: '',
      spreadsheetUrl: '',
      sheetName: defaultSheetTitle,
      sheetUrl: '',
      webhookUrl: '',
      syncBookings: true,
      syncQuestions: true,
      syncNewLeads: true,
      rowsSynced: 0,
      lastSyncedAt: '',
      lastSyncError: ''
    },
    whatsappAlert: {
      enabled: false,
      ownerPhone: '',
      notifyBookings: true,
      notifyQuestions: true,
      notifyHandover: true
    }
  });

  const loadConnectors = useCallback(async () => {
    const cRes = await fetchWorkspaceConnectors();
    if (cRes.success && cRes.connectors) {
      setConnectors(cRes.connectors);
      setGoogleOAuthConfigured(Boolean(cRes.googleOAuthConfigured));
      if (cRes.googleRedirectUri) setGoogleRedirectUri(cRes.googleRedirectUri);
      if (cRes.connectors.googleSheet?.sheetName) {
        setNewSheetTitle(cRes.connectors.googleSheet.sheetName);
      }
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadConnectors();
  }, [loadConnectors]);

  // Listen for Google OAuth popup completion
  useEffect(() => {
    const onMessage = (event) => {
      const data = event?.data;
      if (!data || data.type !== 'whape_google_oauth') return;
      setConnectingGoogle(false);
      if (data.success) {
        setSheetError(null);
        setSheetSuccess(`Google account linked${data.email ? ` (${data.email})` : ''}! Click "Create Organized Google Sheet" below.`);
        loadConnectors();
        if (showToast) showToast('Google account connected!');
      } else {
        setSheetError(data.error || 'Could not link Google account.');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [loadConnectors, showToast]);

  // Check URL query param if redirected back in same tab
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const g = params.get('google');
      if (g === 'connected') {
        setSheetSuccess('Google account connected! Click "Create Organized Google Sheet" below to generate your tracker.');
        if (showToast) showToast('Google account connected!');
        loadConnectors();
        window.history.replaceState({}, '', window.location.pathname);
      } else if (g === 'error') {
        setSheetError('Google sign-in was cancelled or failed. Please try again.');
        window.history.replaceState({}, '', window.location.pathname);
      }
    } catch { }
  }, [loadConnectors, showToast]);

  const handleContinueWithGoogle = async () => {
    setConnectingGoogle(true);
    setSheetError(null);
    setSheetSuccess(null);
    const res = await getGoogleSheetsAuthUrl();
    if (!res.success || !res.authUrl) {
      setConnectingGoogle(false);
      setSheetError(res.error || 'Could not start Google sign-in.');
      return;
    }

    const w = 520;
    const h = 640;
    const left = Math.max(0, (window.screen.width - w) / 2);
    const top = Math.max(0, (window.screen.height - h) / 2);
    const popup = window.open(
      res.authUrl,
      'whape_google_oauth',
      `width=${w},height=${h},left=${left},top=${top},noopener=no`
    );

    if (!popup) {
      // Popup blocked — redirect cleanly in same tab
      window.location.href = res.authUrl;
      return;
    }

    const timer = setInterval(() => {
      if (popup.closed) {
        clearInterval(timer);
        setConnectingGoogle(false);
        loadConnectors();
      }
    }, 800);
  };

  const handleCreateOrganizedSheet = async () => {
    setCreatingSheet(true);
    setSheetError(null);
    setSheetSuccess(null);
    const res = await createOrganizedGoogleSheet(newSheetTitle.trim());
    setCreatingSheet(false);
    if (res.success && res.connectors) {
      setConnectors(res.connectors);
      setSheetSuccess('Organized 4-tab Google Sheet created and linked! Bookings, Answers, and Leads will now sync automatically.');
      if (showToast) showToast('Organized Google Sheet created!');
    } else {
      setSheetError(res.error || 'Could not create Google Sheet.');
    }
  };

  const handleDisconnectGoogle = async () => {
    if (!confirm('Disconnect your Google account from Whape? Existing rows in your Google Sheet will stay safe.')) return;
    setDisconnectingGoogle(true);
    setSheetError(null);
    setSheetSuccess(null);
    const res = await disconnectGoogleSheets();
    setDisconnectingGoogle(false);
    if (res.success && res.connectors) {
      setConnectors(res.connectors);
      if (showToast) showToast('Google account disconnected');
    } else {
      setSheetError(res.error || 'Could not disconnect Google account.');
    }
  };

  const handleSaveConnectors = async (e) => {
    if (e) e.preventDefault();
    setSavingSheet(true);
    setSheetError(null);
    const res = await saveWorkspaceConnectors(connectors);
    setSavingSheet(false);
    if (res.success && res.connectors) {
      setConnectors(res.connectors);
      if (showToast) showToast('Settings saved');
    } else {
      setSheetError(res.error || 'Could not save settings.');
    }
  };

  const handleTestSheet = async () => {
    setTestingSheet(true);
    setSheetError(null);
    setSheetSuccess(null);
    const res = await testGoogleSheetConnector();
    setTestingSheet(false);
    if (res.success) {
      if (res.connectors) setConnectors(res.connectors);
      setSheetSuccess('Test row added to the "Bookings" tab in your Google Sheet!');
      if (showToast) showToast('Test row added to Google Sheet!');
    } else {
      setSheetError(res.error || 'Could not add test row to Google Sheet.');
    }
  };

  const handleExportExcelCsv = () => {
    const contacts = workspace?.crm?.contacts || [];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [
      ['Name', 'Phone', 'Tag', 'Opted In', 'Recorded Bookings & Notes', 'Last Message', 'Last Updated'].map(esc).join(',')
    ];
    contacts.forEach((c) => {
      rows.push([
        c.name || '',
        c.phone || '',
        c.tag || '',
        c.optedIn && !c.unsubscribed ? 'Yes' : 'No',
        (c.notes || '').replace(/\r?\n/g, ' | '),
        c.lastMessage || '',
        c.lastAt || ''
      ].map(esc).join(','));
    });
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `whape-bookings-leads-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    if (showToast) showToast(`Exported ${contacts.length} contact(s) to Excel CSV`);
  };

  if (loading) {
    return (
      <div className="w-full py-16 text-center text-xs text-[#66635B]">
        Loading Connectors...
      </div>
    );
  }

  const gs = connectors.googleSheet;
  const hasSpreadsheet = Boolean(gs.googleConnected && gs.spreadsheetId);

  return (
    <div className="w-full space-y-5 pb-8">
      {/* Header */}
      <div className="bg-white border border-[#DEDCD4] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[#171614] tracking-tight">Connectors</h2>
          <p className="text-xs text-[#66635B] mt-0.5">
            Link Google Sheets in 1 click with your Google account, auto-create an organized tracker, export to Excel, and get WhatsApp alerts.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportExcelCsv}
          className="px-4 py-2.5 rounded-xl bg-[#F6F5F0] hover:bg-[#EAE8E1] border border-[#DEDCD4] text-xs font-semibold text-[#171614] inline-flex items-center gap-2 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-[#128C4A]" />
          <span>Download Excel (.csv)</span>
        </button>
      </div>

      {/* 1. GOOGLE SHEETS (1-CLICK CONTINUE WITH GOOGLE + ORGANIZED SHEET CREATOR) */}
      <div className="bg-white border border-[#DEDCD4] rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFECE4] pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#EDF9F2] border border-[#CBEFD9] text-[#128C4A] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-semibold text-[#171614]">Google Sheets</h3>
                {hasSpreadsheet ? (
                  <span className="text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full bg-[#EDF9F2] text-[#128C4A] border border-[#CBEFD9]">
                    Live Sync · {gs.rowsSynced || 0} rows
                  </span>
                ) : gs.googleConnected ? (
                  <span className="text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                    Google Linked · Create Sheet
                  </span>
                ) : (
                  <span className="text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full bg-[#F3F2EE] text-[#7D7A72]">
                    Not connected
                  </span>
                )}
              </div>
              <p className="text-xs text-[#66635B] mt-0.5">
                Sign in with Google and create a pre-organized 4-tab spreadsheet in 1 click — every booking, answer, and lead lands in its own tab automatically.
              </p>
            </div>
          </div>

          {gs.googleConnected && (
            <div className="flex items-center gap-2">
              {gs.googleEmail && (
                <span className="text-xs font-medium text-[#171614] px-3 py-1.5 rounded-lg bg-[#F6F5F0] border border-[#DEDCD4]">
                  {gs.googleEmail}
                </span>
              )}
              <button
                type="button"
                disabled={disconnectingGoogle}
                onClick={handleDisconnectGoogle}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-red-600 hover:bg-red-50 border border-transparent hover:border-red-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Disconnect</span>
              </button>
            </div>
          )}
        </div>

        {/* STEP 1: CONTINUE WITH GOOGLE (Not yet signed in) */}
        {!gs.googleConnected && (
          <div className="p-5 rounded-xl bg-[#FAF9F6] border border-[#EAE8E1] flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="text-sm font-semibold text-[#171614]">
                Link your Google account in 1 click
              </div>
              <p className="text-xs text-[#66635B] max-w-2xl leading-relaxed">
                Whape only accesses the spreadsheet it creates for you — never your other private Google Drive files.
              </p>
              {!googleOAuthConfigured && (
                <p className="text-[11.5px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-2">
                  Server setup pending: add <code className="font-mono">GOOGLE_OAUTH_CLIENT_ID</code> &amp; <code className="font-mono">GOOGLE_OAUTH_CLIENT_SECRET</code> to VPS <code className="font-mono">.env</code> with redirect URI <code className="font-mono">{googleRedirectUri || 'https://wapi.5araang.in/api/workspace/connectors/google/callback'}</code>.
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={connectingGoogle}
              onClick={handleContinueWithGoogle}
              className="px-5 py-3 rounded-xl bg-white hover:bg-[#F5F5F5] border border-[#D4D1C8] text-[#171614] text-sm font-semibold shadow-2xs inline-flex items-center justify-center gap-2.5 shrink-0 transition-colors cursor-pointer disabled:opacity-60"
            >
              {connectingGoogle ? <Loader2 className="w-4 h-4 animate-spin" /> : <GoogleLogo className="w-4 h-4" />}
              <span>{connectingGoogle ? 'Opening Google...' : 'Continue with Google'}</span>
            </button>
          </div>
        )}

        {/* STEP 2: ONE-CLICK ORGANIZED GOOGLE SHEET CREATOR (Signed in with Google) */}
        {gs.googleConnected && (
          <div className="space-y-4">
            {hasSpreadsheet ? (
              <div className="p-4 sm:p-5 rounded-xl bg-[#EDF9F2] border border-[#CBEFD9] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <CheckCircle2 className="w-4 h-4 text-[#128C4A] shrink-0" />
                    <span className="text-sm font-semibold text-[#171614]">{gs.sheetName}</span>
                    <span className="text-[11px] font-mono text-[#128C4A] bg-white px-2 py-0.5 rounded border border-[#CBEFD9]">
                      {gs.rowsSynced || 0} synced
                    </span>
                  </div>
                  <p className="text-xs text-[#0F763E]">
                    Organized with 4 auto-formatted tabs: <strong>Summary</strong>, <strong>Bookings</strong>, <strong>Customer Answers</strong>, and <strong>Leads</strong>.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {gs.spreadsheetUrl && (
                    <a
                      href={gs.spreadsheetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2 rounded-xl bg-[#128C4A] hover:bg-[#0F763E] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <span>Open Google Sheet</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={testingSheet}
                    onClick={handleTestSheet}
                    className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#FAF9F6] border border-[#CBEFD9] text-[#128C4A] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {testingSheet ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    <span>{testingSheet ? 'Sending...' : 'Send Test Row'}</span>
                  </button>
                </div>
              </div>
            ) : null}

            {/* 1-Click Creator Box */}
            <div className="p-4 sm:p-5 rounded-xl bg-[#FAF9F6] border border-[#EAE8E1] space-y-4">
              <div className="flex items-center gap-2">
                <Table2 className="w-4 h-4 text-[#128C4A]" />
                <span className="text-sm font-semibold text-[#171614]">
                  {hasSpreadsheet ? 'Create a new organized Google Sheet' : 'One-Click Organized Google Sheet Creator'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {ORGANIZED_TABS.map((t) => (
                  <div key={t.name} className="p-3 rounded-xl bg-white border border-[#EAE8E1]">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#171614]">
                      <span className={`w-2 h-2 rounded-full ${t.dot}`} />
                      <span>{t.name}</span>
                    </div>
                    <p className="text-[11px] text-[#7D7A72] mt-1">{t.desc}</p>
                  </div>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  value={newSheetTitle}
                  onChange={(e) => setNewSheetTitle(e.target.value)}
                  placeholder="Sheet name (e.g. My Boutique — Whape Tracker)"
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-white border border-[#D4D1C8] focus:border-[#171614] text-xs outline-none"
                />
                <button
                  type="button"
                  disabled={creatingSheet}
                  onClick={handleCreateOrganizedSheet}
                  className="px-5 py-2.5 rounded-xl bg-[#171614] hover:bg-[#2B2A27] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                >
                  {creatingSheet ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  <span>{creatingSheet ? 'Creating 4-tab sheet...' : 'Create Organized Google Sheet (1-Click)'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Auto-Sync Tab Preferences */}
        <form onSubmit={handleSaveConnectors} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {[
              { key: 'syncBookings', label: 'Auto-sync Bookings → Bookings tab' },
              { key: 'syncQuestions', label: 'Auto-sync Answers → Customer Answers tab' },
              { key: 'syncNewLeads', label: 'Auto-sync New Leads → Leads tab' }
            ].map((opt) => (
              <label
                key={opt.key}
                className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#DEDCD4] cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={Boolean(gs[opt.key])}
                  onChange={(e) =>
                    setConnectors({
                      ...connectors,
                      googleSheet: { ...gs, [opt.key]: e.target.checked }
                    })
                  }
                  className="accent-[#128C4A] w-4 h-4"
                />
                <span className="text-xs font-medium text-[#171614]">{opt.label}</span>
              </label>
            ))}
          </div>

          {sheetSuccess && (
            <div className="p-3 rounded-xl bg-[#EDF9F2] border border-[#CBEFD9] text-xs text-[#128C4A] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{sheetSuccess}</span>
            </div>
          )}

          {(sheetError || gs.lastSyncError) && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{sheetError || gs.lastSyncError}</span>
            </div>
          )}

          {/* Optional Advanced Webhook Fallback */}
          <div className="pt-2 border-t border-[#EFECE4] flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setShowAdvancedWebhook((v) => !v)}
              className="text-xs font-medium text-[#66635B] hover:text-[#171614] inline-flex items-center gap-1 cursor-pointer"
            >
              {showAdvancedWebhook ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              <span>Advanced: Manual Apps Script URL</span>
            </button>

            <button
              type="submit"
              disabled={savingSheet}
              className="px-4 py-2 rounded-xl bg-[#171614] hover:bg-[#2B2A27] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {savingSheet ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>{savingSheet ? 'Saving...' : 'Save Sync Preferences'}</span>
            </button>
          </div>

          {showAdvancedWebhook && (
            <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#EAE8E1] space-y-2.5">
              <label className="block text-xs font-medium text-[#171614]">
                Custom Apps Script Web App URL (optional fallback)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  value={gs.webhookUrl || ''}
                  onChange={(e) =>
                    setConnectors({ ...connectors, googleSheet: { ...gs, webhookUrl: e.target.value } })
                  }
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="flex-1 px-3.5 py-2 rounded-xl bg-white border border-[#D4D1C8] text-xs font-mono outline-none"
                />
                {gs.webhookUrl && !hasSpreadsheet && (
                  <button
                    type="button"
                    disabled={testingSheet}
                    onClick={handleTestSheet}
                    className="px-3.5 py-2 rounded-xl bg-[#EDF9F2] border border-[#CBEFD9] text-[#128C4A] text-xs font-semibold cursor-pointer"
                  >
                    Test URL
                  </button>
                )}
              </div>
            </div>
          )}
        </form>
      </div>

      {/* 2. WHATSAPP OWNER NOTIFICATIONS */}
      <form onSubmit={handleSaveConnectors} className="bg-white border border-[#DEDCD4] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3 border-b border-[#EFECE4] pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#EDF9F2] border border-[#CBEFD9] text-[#128C4A] flex items-center justify-center shrink-0">
                <Bell className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-[#171614]">WhatsApp Notifications</h3>
                <p className="text-xs text-[#66635B] mt-0.5">
                  Get instant alerts on your own WhatsApp whenever a booking or lead arrives.
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={connectors.whatsappAlert.enabled}
              onClick={() =>
                setConnectors({
                  ...connectors,
                  whatsappAlert: { ...connectors.whatsappAlert, enabled: !connectors.whatsappAlert.enabled }
                })
              }
              className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                connectors.whatsappAlert.enabled ? 'bg-[#128C4A]' : 'bg-[#CFCBC0]'
              }`}
            >
              <span className={`block w-5 h-5 rounded-full bg-white transition-transform ${connectors.whatsappAlert.enabled ? 'translate-x-5' : 'translate-x-0'}`} />
            </button>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#171614] mb-1.5">
              Owner WhatsApp Number (for alerts)
            </label>
            <input
              type="tel"
              value={connectors.whatsappAlert.ownerPhone}
              onChange={(e) =>
                setConnectors({
                  ...connectors,
                  whatsappAlert: { ...connectors.whatsappAlert, ownerPhone: e.target.value }
                })
              }
              placeholder="+91 98765 43210"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F5F0] border border-[#D4D1C8] focus:border-[#171614] focus:bg-white text-xs font-mono outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-4">
            {[
              { key: 'notifyBookings', label: 'Bookings' },
              { key: 'notifyQuestions', label: 'Customer answers' },
              { key: 'notifyHandover', label: 'Human handover' }
            ].map((opt) => (
              <label key={opt.key} className="inline-flex items-center gap-2 text-xs text-[#171614] cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(connectors.whatsappAlert[opt.key])}
                  onChange={(e) =>
                    setConnectors({
                      ...connectors,
                      whatsappAlert: { ...connectors.whatsappAlert, [opt.key]: e.target.checked }
                    })
                  }
                  className="accent-[#128C4A] w-4 h-4"
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="pt-3 border-t border-[#EFECE4] flex items-center justify-end">
          <button
            type="submit"
            disabled={savingSheet}
            className="px-5 py-2.5 rounded-xl bg-[#171614] hover:bg-[#2B2A27] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Save Alerts</span>
          </button>
        </div>
      </form>
    </div>
  );
}
