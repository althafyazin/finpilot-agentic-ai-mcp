import React, { useState, useEffect } from 'react';
import {
  Plus,
  Trash2,
  Edit2,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  PieChart,
} from 'lucide-react';
import budgetApi from '../api/budgetApi';
import categoryApi from '../api/categoryApi';
import { useAuth } from '../context/AuthContext';
import { formatCurrency } from '../utils/formatters';
import Modal from '../components/common/Modal';
import LoadingSpinner from '../components/common/LoadingSpinner';

const inputClass =
  'w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 disabled:opacity-60 transition-colors';

const labelClass =
  'block text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5';

const Budgets = () => {
  const { user } = useAuth();
  const currency = user?.currency || 'USD';

  const [budgets, setBudgets] = useState([]);
  const [summary, setSummary] = useState({
    totalBudgeted: 0,
    totalSpentInBudgets: 0,
    overallPercentageUsed: 0,
  });
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);

  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState(null);
  const [modalError, setModalError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    category: '',
    amountLimit: '',
    month: now.getMonth() + 1,
    year: now.getFullYear(),
  });

  const fetchBudgets = async () => {
    setLoading(true);
    try {
      const res = await budgetApi.getBudgets({ month, year });
      setBudgets(res.data.budgets);
      setSummary(res.data.summary);
    } catch (err) {
      console.error('Failed to fetch budgets:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchCategories = async () => {
    try {
      const res = await categoryApi.getCategories('expense');
      setCategories(res.data.categories);
    } catch (err) {
      console.error('Failed to fetch categories:', err);
    }
  };

  useEffect(() => {
    fetchCategories();
  }, []);

  useEffect(() => {
    fetchBudgets();
  }, [month, year]);

  const handleOpenModal = (budget = null) => {
    setModalError('');
    if (budget) {
      setEditingBudget(budget);
      setFormData({
        category: budget.category?._id || '',
        amountLimit: budget.amountLimit,
        month: budget.month,
        year: budget.year,
      });
    } else {
      setEditingBudget(null);
      setFormData({
        category: categories[0]?._id || '',
        amountLimit: '',
        month,
        year,
      });
    }
    setIsModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setModalError('');
    setSubmitting(true);
    try {
      if (editingBudget) {
        await budgetApi.updateBudget(editingBudget._id, {
          amountLimit: parseFloat(formData.amountLimit),
        });
      } else {
        await budgetApi.createOrUpdateBudget({
          ...formData,
          amountLimit: parseFloat(formData.amountLimit),
        });
      }
      setIsModalOpen(false);
      fetchBudgets();
    } catch (err) {
      setModalError(err.message || 'Failed to save budget');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this budget target?')) return;
    try {
      await budgetApi.deleteBudget(id);
      fetchBudgets();
    } catch (err) {
      console.error('Failed to delete budget:', err);
    }
  };

  const getStatusBadge = (status, percentage) => {
    if (status === 'exceeded') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold tabular-nums bg-rose-50 text-rose-700 border border-rose-200/70 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20">
          <AlertCircle className="w-3 h-3" /> Exceeded ({percentage}%)
        </span>
      );
    }
    if (status === 'warning') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold tabular-nums bg-amber-50 text-amber-700 border border-amber-200/70 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20">
          <AlertTriangle className="w-3 h-3" /> Warning ({percentage}%)
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold tabular-nums bg-emerald-50 text-emerald-700 border border-emerald-200/70 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20">
        <CheckCircle2 className="w-3 h-3" /> On Track ({percentage}%)
      </span>
    );
  };

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-slate-800">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Monthly Budgets
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            Overall utilization:{' '}
            <span className="font-semibold font-mono text-indigo-600 dark:text-indigo-400">
              {formatCurrency(summary.totalSpentInBudgets, currency)}
            </span>{' '}
            / {formatCurrency(summary.totalBudgeted, currency)} ({summary.overallPercentageUsed}%)
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <select
            value={month}
            onChange={(e) => setMonth(parseInt(e.target.value, 10))}
            className="py-2 px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          >
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {new Date(0, i).toLocaleString('en', { month: 'long' })}
              </option>
            ))}
          </select>
          <select
            value={year}
            onChange={(e) => setYear(parseInt(e.target.value, 10))}
            className="py-2 px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          >
            {[2024, 2025, 2026, 2027].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <button
            onClick={() => handleOpenModal()}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-medium rounded-lg shadow-sm flex items-center gap-2 transition-colors text-xs"
          >
            <Plus className="w-4 h-4" /> Set Budget
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-14 flex justify-center">
          <LoadingSpinner size="md" />
        </div>
      ) : budgets.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 p-12 text-center">
          <PieChart className="w-9 h-9 text-slate-300 dark:text-slate-700 mx-auto mb-2.5" />
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
            No budgets configured for this month
          </p>
          <button
            onClick={() => handleOpenModal()}
            className="mt-4 px-4 py-2 text-xs font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200/70 dark:border-indigo-500/20 rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-500/20 transition-colors"
          >
            Set a Category Budget
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {budgets.map((b) => (
            <div
              key={b._id}
              className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-9 h-9 rounded-lg flex items-center justify-center font-bold text-white text-xs shrink-0"
                    style={{ backgroundColor: b.category?.color || '#6366F1' }}
                  >
                    {b.category?.name?.charAt(0) || 'C'}
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {b.category?.name}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      Limit: {formatCurrency(b.amountLimit, currency)}
                    </p>
                  </div>
                </div>
                {getStatusBadge(b.status, b.percentageUsed)}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-medium tabular-nums">
                  <span className="text-slate-600 dark:text-slate-300 font-mono">
                    Spent: {formatCurrency(b.spentAmount, currency)}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 font-mono">
                    Remaining: {formatCurrency(b.remainingAmount, currency)}
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      b.status === 'exceeded'
                        ? 'bg-rose-500'
                        : b.status === 'warning'
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(100, b.percentageUsed)}%` }}
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-1 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  onClick={() => handleOpenModal(b)}
                  className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 rounded-lg transition-colors"
                  title="Edit budget limit"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => handleDelete(b._id)}
                  className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-lg transition-colors"
                  title="Delete budget"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingBudget ? 'Edit Budget Limit' : 'Set Category Budget'}
        subtitle="Track monthly spending caps per expense category."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {modalError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{modalError}</span>
            </div>
          )}

          <div>
            <label className={labelClass}>Category</label>
            <select
              required
              disabled={!!editingBudget}
              value={formData.category}
              onChange={(e) => setFormData({ ...formData, category: e.target.value })}
              className={inputClass}
            >
              <option value="">Select Expense Category</option>
              {categories.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelClass}>Monthly Limit ({currency})</label>
            <input
              type="number"
              step="1"
              required
              min="1"
              value={formData.amountLimit}
              onChange={(e) => setFormData({ ...formData, amountLimit: e.target.value })}
              placeholder="e.g. 500"
              className={`${inputClass} tabular-nums font-mono`}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Month</label>
              <select
                disabled={!!editingBudget}
                value={formData.month}
                onChange={(e) => setFormData({ ...formData, month: parseInt(e.target.value, 10) })}
                className={inputClass}
              >
                {Array.from({ length: 12 }, (_, i) => (
                  <option key={i + 1} value={i + 1}>
                    {new Date(0, i).toLocaleString('en', { month: 'long' })}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Year</label>
              <select
                disabled={!!editingBudget}
                value={formData.year}
                onChange={(e) => setFormData({ ...formData, year: parseInt(e.target.value, 10) })}
                className={inputClass}
              >
                {[2024, 2025, 2026, 2027].map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white rounded-lg font-medium transition-colors disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save Budget Target'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default Budgets;
