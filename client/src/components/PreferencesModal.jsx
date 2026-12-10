import React, { useState, useEffect } from 'react';
import { X, Brain, Save, RotateCcw, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import preferenceApi from '../api/preferenceApi';

const PreferencesModal = ({ isOpen, onClose }) => {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [form, setForm] = useState({
    monthlySavingsGoal: 0,
    primaryCurrency: 'USD',
    riskTolerance: 'moderate',
    customFinancialNotes: '',
    budgetWarningThreshold: 80,
    weeklyDigest: true,
  });

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setLoading(true);
    setErrorMsg('');
    setStatusMsg('');

    preferenceApi
      .getPreferences()
      .then((res) => {
        if (!active) return;
        const prefs = res.data?.data || res.data || {};
        setForm({
          monthlySavingsGoal: prefs.monthlySavingsGoal ?? 0,
          primaryCurrency: prefs.primaryCurrency || 'USD',
          riskTolerance: prefs.riskTolerance || 'moderate',
          customFinancialNotes: prefs.customFinancialNotes || '',
          budgetWarningThreshold: prefs.alertPreferences?.budgetWarningThreshold ?? 80,
          weeklyDigest: prefs.alertPreferences?.weeklyDigest ?? true,
        });
      })
      .catch((err) => {
        if (active) setErrorMsg(err.response?.data?.message || 'Unable to load preferences.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg('');
    setErrorMsg('');

    try {
      await preferenceApi.updatePreferences({
        monthlySavingsGoal: Number(form.monthlySavingsGoal) || 0,
        primaryCurrency: form.primaryCurrency,
        riskTolerance: form.riskTolerance,
        customFinancialNotes: form.customFinancialNotes,
        alertPreferences: {
          budgetWarningThreshold: Number(form.budgetWarningThreshold) || 80,
          weeklyDigest: Boolean(form.weeklyDigest),
        },
      });
      setStatusMsg('Financial preferences saved to AI memory.');
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Failed to update preferences.');
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setSaving(true);
    setStatusMsg('');
    setErrorMsg('');

    try {
      await preferenceApi.clearPreferences();
      setForm({
        monthlySavingsGoal: 0,
        primaryCurrency: 'USD',
        riskTolerance: 'moderate',
        customFinancialNotes: '',
        budgetWarningThreshold: 80,
        weeklyDigest: true,
      });
      setStatusMsg('Stored preferences reset to defaults.');
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Failed to clear preferences.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="w-full max-w-md bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 bg-gradient-to-r from-indigo-600 to-violet-600 text-white">
          <div className="flex items-center gap-2.5">
            <Brain className="w-5 h-5" />
            <div>
              <h3 className="text-sm font-semibold">Financial Memory & Preferences</h3>
              <p className="text-[11px] text-indigo-100">Tailors AI insights to your personal goals</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
            aria-label="Close Preferences"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSave} className="p-5 space-y-4 text-sm">
          {loading ? (
            <div className="py-8 flex items-center justify-center gap-2 text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Loading preferences...</span>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Monthly Savings Goal
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={form.monthlySavingsGoal}
                    onChange={(e) => setForm({ ...form, monthlySavingsGoal: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Primary Currency
                  </label>
                  <select
                    value={form.primaryCurrency}
                    onChange={(e) => setForm({ ...form, primaryCurrency: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="GBP">GBP (£)</option>
                    <option value="INR">INR (₹)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Risk Tolerance
                  </label>
                  <select
                    value={form.riskTolerance}
                    onChange={(e) => setForm({ ...form, riskTolerance: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="conservative">Conservative</option>
                    <option value="moderate">Moderate</option>
                    <option value="aggressive">Aggressive</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Alert Threshold (%)
                  </label>
                  <input
                    type="number"
                    min="10"
                    max="100"
                    value={form.budgetWarningThreshold}
                    onChange={(e) => setForm({ ...form, budgetWarningThreshold: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Personal Financial Goals / Notes
                </label>
                <textarea
                  rows="3"
                  maxLength={500}
                  value={form.customFinancialNotes}
                  onChange={(e) => setForm({ ...form, customFinancialNotes: e.target.value })}
                  placeholder="e.g., Saving for a 6-month emergency fund and reducing takeout expenses."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              {statusMsg && (
                <div className="flex items-center gap-2 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{statusMsg}</span>
                </div>
              )}

              {errorMsg && (
                <div className="flex items-center gap-2 p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={handleClear}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 transition-colors shadow-sm"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  Save Memory
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
};

export default PreferencesModal;
