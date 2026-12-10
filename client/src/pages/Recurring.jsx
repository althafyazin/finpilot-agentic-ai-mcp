import React, { useState, useEffect } from 'react';
import {
  Repeat,
  Plus,
  Trash2,
  Calendar,
  RefreshCw,
  CheckCircle2,
  Clock,
  Tag,
  AlertCircle,
} from 'lucide-react';
import { recurringApi } from '../api/recurringApi';
import categoryApi from '../api/categoryApi';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatShortDate } from '../utils/formatters';
import LoadingSpinner from '../components/common/LoadingSpinner';
import Modal from '../components/common/Modal';

const inputClass =
  'w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 transition-colors';

const labelClass =
  'block text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5';

const Recurring = () => {
  const { user } = useAuth();
  const currency = user?.currency || 'USD';

  const [recurringList, setRecurringList] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [processResult, setProcessResult] = useState(null);
  const [modalError, setModalError] = useState('');

  const [formData, setFormData] = useState({
    title: '',
    amount: '',
    type: 'expense',
    category: '',
    frequency: 'monthly',
    nextDueDate: new Date().toISOString().split('T')[0],
    description: '',
  });

  const fetchCategories = async () => {
    try {
      const catRes = await categoryApi.getCategories();
      const catList =
        catRes?.data?.categories ||
        catRes?.categories ||
        catRes?.data ||
        (Array.isArray(catRes) ? catRes : []);
      setCategories(Array.isArray(catList) ? catList : []);
    } catch (err) {
      console.error('Failed to load categories:', err);
    }
  };

  const fetchRecurring = async () => {
    try {
      const recData = await recurringApi.getRecurring();
      setRecurringList(recData || []);
    } catch (err) {
      console.error('Failed to load recurring list:', err);
    }
  };

  const loadData = async () => {
    setLoading(true);
    try {
      await recurringApi.processDue();
    } catch (err) {
      console.error('Auto-processing recurring items failed:', err);
    }
    await Promise.all([fetchRecurring(), fetchCategories()]);
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredCategories = categories.filter((c) => c.type === formData.type);

  useEffect(() => {
    if (isModalOpen) {
      const available = filteredCategories.length > 0 ? filteredCategories : categories;
      if (available.length > 0) {
        const firstCatId = available[0]._id || available[0].id;
        if (!formData.category || !available.some((c) => (c._id || c.id) === formData.category)) {
          setFormData((prev) => ({ ...prev, category: firstCatId }));
        }
      }
    }
  }, [isModalOpen, formData.type, categories]);

  const handleOpenModal = () => {
    setModalError('');
    const available = filteredCategories.length > 0 ? filteredCategories : categories;
    const initialCatId = available.length > 0 ? available[0]._id || available[0].id : '';
    setFormData({
      title: '',
      amount: '',
      type: 'expense',
      category: initialCatId,
      frequency: 'monthly',
      nextDueDate: new Date().toISOString().split('T')[0],
      description: '',
    });
    setIsModalOpen(true);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setModalError('');

    if (!formData.category) {
      setModalError('Please select a valid category');
      return;
    }

    try {
      setSubmitting(true);
      await recurringApi.createRecurring({
        ...formData,
        amount: parseFloat(formData.amount),
      });
      setIsModalOpen(false);
      await recurringApi.processDue();
      fetchRecurring();
    } catch (err) {
      console.error('Failed to create recurring transaction:', err);
      setModalError(err.message || 'Failed to create recurring transaction template');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this recurring template?')) return;
    try {
      await recurringApi.deleteRecurring(id);
      fetchRecurring();
    } catch (err) {
      console.error('Failed to delete recurring item:', err);
    }
  };

  const handleProcessDue = async () => {
    try {
      setProcessing(true);
      const result = await recurringApi.processDue();
      setProcessResult(result);
      await fetchRecurring();
    } catch (err) {
      console.error('Failed to process due recurring items:', err);
    } finally {
      setProcessing(false);
    }
  };

  if (loading) {
    return (
      <div className="h-96 flex items-center justify-center">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            Recurring Schedules
          </h1>
          <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Automate recurring subscriptions, bills, and predictable income streams.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={handleProcessDue}
            disabled={processing}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium text-xs rounded-lg transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${processing ? 'animate-spin' : ''}`} />
            {processing ? 'Processing...' : 'Process Due'}
          </button>

          <button
            onClick={handleOpenModal}
            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-medium text-xs rounded-lg transition-colors shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Add Template
          </button>
        </div>
      </div>

      {processResult && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-500/20 text-emerald-800 dark:text-emerald-300 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>
              {processResult.processedCount > 0
                ? `Generated ${processResult.processedCount} scheduled transaction record(s).`
                : 'All recurring schedules are up to date.'}
            </span>
          </div>
          <button
            onClick={() => setProcessResult(null)}
            className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {recurringList.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl p-12 text-center border border-slate-200/80 dark:border-slate-800">
          <Repeat className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            No Recurring Templates Configured
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1 mb-5">
            Add recurring subscriptions, rent, or salary templates to automate ledger entries.
          </p>
          <button
            onClick={handleOpenModal}
            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-medium text-xs rounded-lg transition-colors"
          >
            <Plus className="w-4 h-4" /> Create First Template
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {recurringList.map((item) => (
            <div
              key={item._id}
              className="bg-white dark:bg-slate-900 rounded-xl p-5 border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-slate-300 dark:hover:border-slate-700 transition-all flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between mb-3">
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider border ${
                      item.type === 'income'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200/70 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20'
                        : 'bg-rose-50 text-rose-700 border-rose-200/70 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20'
                    }`}
                  >
                    {item.type} · {item.frequency}
                  </span>
                  <button
                    onClick={() => handleDelete(item._id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
                    title="Delete template"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <h3 className="font-semibold text-slate-900 dark:text-white text-base">
                  {item.title}
                </h3>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 my-2">
                  {formatCurrency(item.amount, currency)}
                </p>

                <div className="space-y-1.5 text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <Tag className="w-3.5 h-3.5 text-slate-400" />
                    <span>{item.category?.name || 'Uncategorized'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Calendar className="w-3.5 h-3.5 text-indigo-500" />
                    <span className="tabular-nums">Next Due: {formatShortDate(item.nextDueDate)}</span>
                  </div>
                  {item.lastProcessedDate && (
                    <div className="flex items-center gap-2 text-[11px]">
                      <Clock className="w-3 h-3 text-slate-400" />
                      <span className="tabular-nums">
                        Last posted: {formatShortDate(item.lastProcessedDate)}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Add Recurring Template"
        subtitle="Automatically generate transactions on your chosen schedule."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {modalError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{modalError}</span>
            </div>
          )}

          <div>
            <label className={labelClass}>Type</label>
            <select
              value={formData.type}
              onChange={(e) => setFormData({ ...formData, type: e.target.value, category: '' })}
              className={inputClass}
            >
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </select>
          </div>

          <div>
            <label className={labelClass}>Title</label>
            <input
              type="text"
              required
              placeholder="e.g. Netflix Subscription, Apartment Rent"
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Amount ({currency})</label>
              <input
                type="number"
                step="0.01"
                required
                placeholder="0.00"
                value={formData.amount}
                onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                className={`${inputClass} tabular-nums font-mono`}
              />
            </div>
            <div>
              <label className={labelClass}>Frequency</label>
              <select
                value={formData.frequency}
                onChange={(e) => setFormData({ ...formData, frequency: e.target.value })}
                className={inputClass}
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
          </div>

          <div>
            <label className={labelClass}>Category</label>
            <select
              required
              value={formData.category}
              onChange={(e) => setFormData({ ...formData, category: e.target.value })}
              className={inputClass}
            >
              {(filteredCategories.length > 0 ? filteredCategories : categories).map((c) => (
                <option key={c._id || c.id} value={c._id || c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelClass}>Next Due Date</label>
            <input
              type="date"
              required
              value={formData.nextDueDate}
              onChange={(e) => setFormData({ ...formData, nextDueDate: e.target.value })}
              className={inputClass}
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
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
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg transition-colors disabled:opacity-50"
            >
              {submitting ? 'Creating...' : 'Create Template'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default Recurring;
