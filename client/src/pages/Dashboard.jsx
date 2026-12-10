import React, { useState, useEffect } from 'react';
import { Wallet, ArrowDownLeft, CreditCard, PiggyBank, ArrowUpRight, Download } from 'lucide-react';
import dashboardApi from '../api/dashboardApi';
import { insightApi } from '../api/insightApi';
import { exportApi } from '../api/exportApi';
import { recurringApi } from '../api/recurringApi';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatShortDate } from '../utils/formatters';
import StatCard from '../components/common/StatCard';
import CategoryPieChart from '../components/charts/CategoryPieChart';
import MonthlyTrendChart from '../components/charts/MonthlyTrendChart';
import LoadingSpinner from '../components/common/LoadingSpinner';
import AIInsightsCard from '../components/AIInsightsCard';

const Dashboard = () => {
  const { user } = useAuth();
  const currency = user?.currency || 'USD';

  const [summary, setSummary] = useState(null);
  const [charts, setCharts] = useState(null);
  const [recent, setRecent] = useState([]);
  const [insights, setInsights] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        await recurringApi.processDue().catch(() => {});
        const [sumRes, chartRes, recentRes, insightRes] = await Promise.allSettled([
          dashboardApi.getSummary(),
          dashboardApi.getCharts('6months'),
          dashboardApi.getRecent(5),
          insightApi.getInsights(),
        ]);

        if (sumRes.status === 'fulfilled') setSummary(sumRes.value.data);
        if (chartRes.status === 'fulfilled') setCharts(chartRes.value.data);
        if (recentRes.status === 'fulfilled') setRecent(recentRes.value.data.transactions || []);
        if (insightRes.status === 'fulfilled') setInsights(insightRes.value);
      } catch (err) {
        console.error('Failed to load dashboard data:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchDashboardData();
  }, []);

  const handleExportCsv = async () => {
    try {
      setExporting(true);
      await exportApi.downloadCsv();
    } catch (err) {
      console.error('Export failed:', err);
    } finally {
      setExporting(false);
    }
  };

  if (loading) {
    return (
      <div className="h-96 flex items-center justify-center">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  const { lifetime, growthMoM } = summary || {};

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-slate-800">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Dashboard Overview
          </h1>
          <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Consolidated cashflow, budget discipline, and real-time analytics.
          </p>
        </div>

        <button
          onClick={handleExportCsv}
          disabled={exporting}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-medium text-xs md:text-sm rounded-lg transition-colors shadow-sm disabled:opacity-50"
        >
          <Download className="w-4 h-4" />
          {exporting ? 'Exporting CSV...' : 'Export CSV Report'}
        </button>
      </div>

      {/* Top Financial KPI Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Total Lifetime Income"
          amount={lifetime?.totalIncome}
          currency={currency}
          icon={ArrowDownLeft}
          color="emerald"
          trend={growthMoM?.incomeGrowthPercentage}
          trendLabel="MoM"
        />
        <StatCard
          title="Total Lifetime Expenses"
          amount={lifetime?.totalExpense}
          currency={currency}
          icon={CreditCard}
          color="rose"
          trend={growthMoM?.expenseGrowthPercentage}
          trendLabel="MoM"
        />
        <StatCard
          title="Net Savings"
          amount={lifetime?.netSavings}
          currency={currency}
          icon={Wallet}
          color="indigo"
        />
        <StatCard
          title="Savings Rate"
          amount={
            lifetime?.savingsRate !== undefined && lifetime?.savingsRate !== null
              ? `${lifetime.savingsRate}%`
              : '0%'
          }
          currency={currency}
          icon={PiggyBank}
          color="amber"
        />
      </div>

      {/* AI Financial Health Insights Widget */}
      <AIInsightsCard data={insights} loading={loading} />

      {/* Visual Analytics Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm md:text-base font-semibold text-slate-900 dark:text-white">
                Financial Trends
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Income vs Expenses over last 6 months
              </p>
            </div>
          </div>
          <MonthlyTrendChart data={charts?.monthlyTrends || []} currency={currency} />
        </div>

        <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm md:text-base font-semibold text-slate-900 dark:text-white">
                Category Breakdown
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Spending proportion by category
              </p>
            </div>
          </div>
          <CategoryPieChart data={charts?.categoryBreakdown || []} currency={currency} />
        </div>
      </div>

      {/* Recent Transactions Ledger */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-sm md:text-base font-semibold text-slate-900 dark:text-white">
              Recent Ledger Activity
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Latest 5 posted transactions</p>
          </div>
        </div>
        {recent.length === 0 ? (
          <p className="text-xs text-slate-400 dark:text-slate-500 text-center py-10">
            No recent transactions recorded
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {recent.map((tx) => (
              <div
                key={tx.id}
                className="px-6 py-3.5 flex items-center justify-between hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className={`p-2 rounded-lg ring-1 shrink-0 ${
                      tx.type === 'income'
                        ? 'bg-emerald-50 text-emerald-600 ring-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-400 dark:ring-emerald-500/20'
                        : 'bg-rose-50 text-rose-600 ring-rose-100 dark:bg-rose-500/10 dark:text-rose-400 dark:ring-rose-500/20'
                    }`}
                  >
                    {tx.type === 'income' ? (
                      <ArrowDownLeft className="w-4 h-4" />
                    ) : (
                      <ArrowUpRight className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {tx.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {tx.category?.name || 'Uncategorized'} · {formatShortDate(tx.date)}
                    </p>
                  </div>
                </div>
                <span
                  className={`text-sm font-semibold tabular-nums font-mono shrink-0 ml-4 ${
                    tx.type === 'income'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {tx.type === 'income' ? '+' : '-'}
                  {formatCurrency(tx.amount, currency)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default Dashboard;
