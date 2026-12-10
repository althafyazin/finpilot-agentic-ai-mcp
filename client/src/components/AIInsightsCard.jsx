import React from 'react';
import {
  Sparkles,
  ShieldAlert,
  CheckCircle,
  AlertTriangle,
  Info,
  TrendingUp,
  Wallet,
} from 'lucide-react';

const AIInsightsCard = ({ data, loading }) => {
  if (loading) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl p-6 border border-slate-200/80 dark:border-slate-800 animate-pulse">
        <div className="h-5 w-44 bg-slate-200 dark:bg-slate-800 rounded mb-5" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="h-28 bg-slate-100 dark:bg-slate-800/70 rounded-xl" />
          <div className="h-28 bg-slate-100 dark:bg-slate-800/70 rounded-xl" />
          <div className="h-28 bg-slate-100 dark:bg-slate-800/70 rounded-xl" />
        </div>
      </div>
    );
  }

  if (!data) return null;

  const { healthScore, statusLabel, statusColor, metrics, insights } = data;

  const getColorClasses = (color) => {
    switch (color) {
      case 'emerald':
        return {
          bg: 'bg-emerald-50/70 dark:bg-emerald-500/10',
          text: 'text-emerald-700 dark:text-emerald-400',
          border: 'border-emerald-200/80 dark:border-emerald-500/20',
          badge:
            'bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/25',
          gauge: 'stroke-emerald-500',
        };
      case 'blue':
        return {
          bg: 'bg-indigo-50/70 dark:bg-indigo-500/10',
          text: 'text-indigo-700 dark:text-indigo-400',
          border: 'border-indigo-200/80 dark:border-indigo-500/20',
          badge:
            'bg-indigo-50 text-indigo-700 border border-indigo-200/80 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/25',
          gauge: 'stroke-indigo-500',
        };
      case 'red':
        return {
          bg: 'bg-rose-50/70 dark:bg-rose-500/10',
          text: 'text-rose-700 dark:text-rose-400',
          border: 'border-rose-200/80 dark:border-rose-500/20',
          badge:
            'bg-rose-50 text-rose-700 border border-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/25',
          gauge: 'stroke-rose-500',
        };
      default:
        return {
          bg: 'bg-amber-50/70 dark:bg-amber-500/10',
          text: 'text-amber-700 dark:text-amber-400',
          border: 'border-amber-200/80 dark:border-amber-500/20',
          badge:
            'bg-amber-50 text-amber-700 border border-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/25',
          gauge: 'stroke-amber-500',
        };
    }
  };

  const activeColor = getColorClasses(statusColor);

  const getInsightStyle = (type) => {
    switch (type) {
      case 'danger':
        return {
          icon: <ShieldAlert className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />,
          border: 'border-l-rose-500',
        };
      case 'warning':
        return {
          icon: <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />,
          border: 'border-l-amber-500',
        };
      case 'success':
        return {
          icon: <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />,
          border: 'border-l-emerald-500',
        };
      default:
        return {
          icon: <Info className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />,
          border: 'border-l-indigo-500',
        };
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl p-6 border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 mb-5 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 rounded-lg ring-1 ring-indigo-100 dark:ring-indigo-500/20">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-white text-sm md:text-base">
              AI Financial Health Diagnostics
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Real-time telemetry &amp; automated risk checks
            </p>
          </div>
        </div>

        <span className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${activeColor.badge}`}>
          {statusLabel} Health
        </span>
      </div>

      {/* Main Score Card & Metric Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Health Score Gauge Box */}
        <div
          className={`p-4 rounded-xl border ${activeColor.bg} ${activeColor.border} flex items-center justify-center gap-5`}
        >
          <div className="relative w-20 h-20 flex items-center justify-center shrink-0">
            <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
              <path
                className="text-slate-200/80 dark:text-slate-800"
                strokeWidth="3.2"
                stroke="currentColor"
                fill="none"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              />
              <path
                className={`${activeColor.gauge} transition-all duration-1000 ease-out`}
                strokeDasharray={`${healthScore}, 100`}
                strokeWidth="3.2"
                strokeLinecap="round"
                stroke="currentColor"
                fill="none"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              />
            </svg>
            <div className="absolute flex flex-col items-center">
              <span className={`text-xl font-bold tabular-nums ${activeColor.text}`}>
                {healthScore}
              </span>
              <span className="text-[9px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
                Index
              </span>
            </div>
          </div>
          <div className="text-left">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Composite Score
            </p>
            <p className={`text-sm font-bold mt-0.5 ${activeColor.text}`}>{statusLabel}</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Out of 100 benchmark points
            </p>
          </div>
        </div>

        {/* Quick Metrics */}
        <div className="p-4 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 flex flex-col justify-center space-y-3.5">
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-slate-600 dark:text-slate-400 flex items-center gap-1.5 font-medium">
                <TrendingUp className="w-3.5 h-3.5 text-indigo-500" /> Savings Rate
              </span>
              <span className="font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {metrics.savingsRate}%
              </span>
            </div>
            <div className="w-full bg-slate-200 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
              <div
                className="bg-indigo-600 dark:bg-indigo-500 h-full rounded-full transition-all duration-500"
                style={{ width: `${Math.max(0, Math.min(100, metrics.savingsRate))}%` }}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-slate-600 dark:text-slate-400 flex items-center gap-1.5 font-medium">
                <Wallet className="w-3.5 h-3.5 text-emerald-500" /> Budget Discipline
              </span>
              <span className="font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {metrics.budgetComplianceRate}%
              </span>
            </div>
            <div className="w-full bg-slate-200 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
              <div
                className="bg-emerald-500 h-full rounded-full transition-all duration-500"
                style={{ width: `${metrics.budgetComplianceRate}%` }}
              />
            </div>
          </div>
        </div>

        {/* Insights Summary List */}
        <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
          {insights.map((item, idx) => {
            const style = getInsightStyle(item.type);
            return (
              <div
                key={idx}
                className={`p-3 rounded-lg bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 border-l-2 ${style.border} flex items-start gap-2.5`}
              >
                {style.icon}
                <div className="min-w-0">
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {item.title}
                  </h4>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug mt-0.5">
                    {item.message}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default AIInsightsCard;
