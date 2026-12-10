import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams, useNavigate, useLocation } from 'react-router-dom';
import {
  Calendar,
  HardDrive,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Loader2,
  RefreshCw,
  Unplug,
  AlertCircle,
  ShieldCheck,
} from 'lucide-react';
import integrationApi from '../api/integrationApi';
import LoadingSpinner from '../components/common/LoadingSpinner';

const Integrations = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const callbackHandledRef = useRef(false);

  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [banner, setBanner] = useState(null); // { type: 'success' | 'error', text: string }

  const fetchStatus = async () => {
    try {
      const res = await integrationApi.getGoogleStatus();
      setStatus(res.data || res);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err.message || 'Failed to load integration status.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const isCallback = location.pathname.includes('/google/callback');
    const code = searchParams.get('code');
    const oauthError = searchParams.get('error');

    if (isCallback && !callbackHandledRef.current) {
      callbackHandledRef.current = true;

      if (oauthError) {
        setBanner({
          type: 'error',
          text: `Google authorization was cancelled or denied (${oauthError}).`,
        });
        navigate('/settings/integrations', { replace: true });
        fetchStatus();
        return;
      }

      if (code) {
        (async () => {
          setLoading(true);
          try {
            const res = await integrationApi.handleGoogleCallback(code);
            const payload = res.data || res;
            setBanner({
              type: 'success',
              text: payload.accountEmail
                ? `Connected Google account (${payload.accountEmail}) successfully.`
                : 'Google account connected successfully.',
            });
          } catch (err) {
            setBanner({
              type: 'error',
              text: err.message || 'Failed to complete Google OAuth connection.',
            });
          } finally {
            navigate('/settings/integrations', { replace: true });
            await fetchStatus();
          }
        })();
        return;
      }
    }

    fetchStatus();
  }, [location.pathname, searchParams, navigate]);

  const handleConnect = async () => {
    setActionLoading(true);
    setBanner(null);
    try {
      const res = await integrationApi.getGoogleAuthUrl();
      const authUrl = res.data?.authUrl || res.authUrl;
      if (!authUrl) {
        throw new Error('Could not generate Google authorization URL.');
      }
      window.location.href = authUrl;
    } catch (err) {
      setBanner({
        type: 'error',
        text: err.message || 'Failed to start Google connection.',
      });
      setActionLoading(false);
    }
  };

  const handleDisconnect = async () => {
    setActionLoading(true);
    setBanner(null);
    try {
      await integrationApi.disconnectGoogle();
      setBanner({
        type: 'success',
        text: 'Google integration disconnected and stored tokens revoked.',
      });
      await fetchStatus();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err.message || 'Failed to disconnect Google account.',
      });
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[45vh] gap-3">
        <LoadingSpinner />
        <p className="text-sm text-gray-500 dark:text-slate-400">
          {location.pathname.includes('/google/callback')
            ? 'Completing Google account connection...'
            : 'Loading integrations...'}
        </p>
      </div>
    );
  }

  const isConnected = Boolean(status?.isConnected);
  const isConfigured = Boolean(status?.isConfigured);

  return (
    <div className="max-w-4xl mx-auto space-y-5 animate-fade-in">
      <div className="pb-4 border-b border-slate-200/80 dark:border-slate-800">
        <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
          Connected Integrations
        </h2>
        <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Link your Google account to let FinanceFlow AI schedule financial reviews on Google
          Calendar and export monthly CSV reports to Google Drive.
        </p>
      </div>

      {banner && (
        <div
          className={`flex items-start gap-3 p-4 rounded-2xl border text-sm ${
            banner.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
          }`}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Google Workspace Card */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-5">
          <div className="flex items-start gap-4">
            <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 ring-1 ring-indigo-100 dark:ring-indigo-500/20 shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                  Google Calendar &amp; Google Drive
                </h3>
                {isConnected ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Connected
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 dark:bg-slate-700 text-gray-600 dark:text-slate-300">
                    <XCircle className="w-3.5 h-3.5" />
                    Not Connected
                  </span>
                )}
              </div>
              <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">
                {isConnected && status?.accountEmail
                  ? `Signed in as ${status.accountEmail}`
                  : 'Connect via OAuth 2.0 with encrypted token storage.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={fetchStatus}
              disabled={actionLoading}
              className="p-2.5 rounded-xl border border-gray-200 dark:border-slate-700 text-gray-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors"
              title="Refresh status"
            >
              <RefreshCw className="w-4 h-4" />
            </button>

            {isConnected ? (
              <button
                type="button"
                onClick={handleDisconnect}
                disabled={actionLoading}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/60 border border-rose-200 dark:border-rose-800 transition-colors disabled:opacity-50"
              >
                {actionLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Unplug className="w-4 h-4" />
                )}
                <span>Disconnect</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleConnect}
                disabled={actionLoading || !isConfigured}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 disabled:bg-gray-300 dark:disabled:bg-slate-700 transition-colors shadow-sm disabled:cursor-not-allowed"
              >
                {actionLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ExternalLink className="w-4 h-4" />
                )}
                <span>Connect Google Account</span>
              </button>
            )}
          </div>
        </div>

        {!isConfigured && (
          <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs">
            Server OAuth credentials (<code>GOOGLE_CLIENT_ID</code> /{' '}
            <code>GOOGLE_CLIENT_SECRET</code>) are not configured yet. Add them to{' '}
            <code>server/.env</code> and restart the backend server.
          </div>
        )}

        {/* Feature Details */}
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl bg-slate-50/80 dark:bg-slate-950/50 border border-slate-200/70 dark:border-slate-800 flex items-start gap-3">
            <Calendar className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                Google Calendar
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Ask FinanceFlow AI to schedule monthly financial review reminders directly on your
                primary calendar.
              </p>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50/80 dark:bg-slate-950/50 border border-slate-200/70 dark:border-slate-800 flex items-start gap-3">
            <HardDrive className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                Google Drive
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Ask FinanceFlow AI to generate and upload monthly CSV financial summary reports to
                your Drive.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Integrations;
