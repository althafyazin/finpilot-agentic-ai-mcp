import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Clock,
  ArrowRight,
  Loader2,
  DollarSign,
  Tag,
} from 'lucide-react';
import actionApi from '../api/actionApi';

const ActionProposalCard = ({ proposal, onExecuted, onRejected }) => {
  const [status, setStatus] = useState(proposal.status || 'pending');
  const [errorMessage, setErrorMessage] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(() => {
    if (!proposal.expiresAt) return 300;
    const diff = Math.floor((new Date(proposal.expiresAt).getTime() - Date.now()) / 1000);
    return Math.max(0, diff);
  });

  // Countdown timer for 5-minute TTL
  useEffect(() => {
    if (status !== 'pending' || secondsLeft <= 0) return;

    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setStatus('expired');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [status, secondsLeft]);

  const formatTime = (secs) => {
    const mins = Math.floor(secs / 60);
    const remSecs = secs % 60;
    return `${mins}:${remSecs < 10 ? '0' : ''}${remSecs}`;
  };

  const handleApprove = async () => {
    if (status !== 'pending') return;
    setStatus('executing');
    setErrorMessage('');

    try {
      const response = await actionApi.executeAction(proposal.proposalId, proposal.token);
      setStatus('executed');
      if (onExecuted) onExecuted(response.data?.data || response.data);
    } catch (err) {
      setStatus('pending');
      const msg = err.response?.data?.message || err.message || 'Execution failed';
      setErrorMessage(msg);
      if (msg.includes('expired')) {
        setStatus('expired');
      }
    }
  };

  const handleReject = async () => {
    if (status !== 'pending') return;
    setStatus('rejecting');
    setErrorMessage('');

    try {
      const response = await actionApi.rejectAction(
        proposal.proposalId,
        proposal.token,
        'Rejected by user from chat'
      );
      setStatus('rejected');
      if (onRejected) onRejected(response.data?.data || response.data);
    } catch (err) {
      setStatus('pending');
      setErrorMessage(err.response?.data?.message || err.message || 'Rejection failed');
    }
  };

  const isBudget =
    proposal.actionType === 'CREATE_BUDGET' || proposal.actionType === 'UPDATE_BUDGET_LIMIT';

  return (
    <div className="mt-3 p-3.5 rounded-xl border border-primary-500/30 bg-primary-950/20 dark:bg-primary-950/40 backdrop-blur-sm shadow-sm space-y-3 text-xs">
      {/* Header Badge & Timer */}
      <div className="flex items-center justify-between gap-2 border-b border-primary-500/20 pb-2">
        <div className="flex items-center gap-1.5 font-medium text-primary-400 dark:text-primary-300">
          <ShieldCheck className="w-4 h-4 text-primary-400" />
          <span className="uppercase tracking-wider font-semibold text-[10px]">
            {isBudget ? 'Budget Action Proposal' : 'Category Creation Proposal'}
          </span>
        </div>

        {status === 'pending' && (
          <div
            className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-medium ${
              secondsLeft < 60
                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30 animate-pulse'
                : 'bg-primary-500/10 text-primary-300 border border-primary-500/20'
            }`}
          >
            <Clock className="w-3 h-3" />
            <span>Expires in {formatTime(secondsLeft)}</span>
          </div>
        )}

        {status === 'executed' && (
          <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
            <CheckCircle2 className="w-3 h-3" /> Approved & Executed
          </span>
        )}

        {status === 'rejected' && (
          <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-500/20 text-slate-400 border border-slate-500/30">
            <XCircle className="w-3 h-3" /> Rejected
          </span>
        )}

        {status === 'expired' && (
          <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-500/20 text-amber-400 border border-amber-500/30">
            <AlertCircle className="w-3 h-3" /> Proposal Expired
          </span>
        )}
      </div>

      {/* Title & Description */}
      <div>
        <h4 className="font-semibold text-slate-800 dark:text-slate-100 text-sm">
          {proposal.title}
        </h4>
        <p className="text-slate-600 dark:text-slate-400 text-xs mt-0.5 leading-relaxed">
          {proposal.description}
        </p>
      </div>

      {/* Visual Diff Box */}
      {proposal.diff && (
        <div className="bg-slate-900/40 border border-slate-700/50 rounded-lg p-2.5 flex items-center justify-between gap-3 text-slate-300">
          <div className="flex-1">
            <span className="block text-[10px] uppercase tracking-wider text-slate-400 font-medium">
              Current
            </span>
            <span className="font-semibold text-slate-300 text-xs mt-0.5 block">
              {isBudget
                ? proposal.diff.before?.exists
                  ? `$${Number(proposal.diff.before.amountLimit).toFixed(2)}/mo`
                  : 'No limit set'
                : 'Does not exist'}
            </span>
          </div>

          <ArrowRight className="w-4 h-4 text-primary-400 shrink-0" />

          <div className="flex-1 text-right">
            <span className="block text-[10px] uppercase tracking-wider text-primary-400 font-medium">
              Proposed
            </span>
            <span className="font-semibold text-primary-300 text-xs mt-0.5 block">
              {isBudget
                ? `$${Number(proposal.diff.after?.amountLimit).toFixed(2)}/mo`
                : `${proposal.diff.after?.name || 'Category'} (${proposal.diff.after?.type || 'expense'})`}
            </span>
          </div>
        </div>
      )}

      {/* Financial Impact Pill */}
      {proposal.financialImpact && (
        <div className="flex items-center gap-1.5 text-xs text-primary-300 bg-primary-950/30 px-2.5 py-1 rounded-md border border-primary-500/20">
          <DollarSign className="w-3.5 h-3.5 text-primary-400 shrink-0" />
          <span>
            <strong>Impact:</strong> {proposal.financialImpact}
          </span>
        </div>
      )}

      {/* Error Message Alert */}
      {errorMessage && (
        <div className="flex items-center gap-1.5 p-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Action Buttons for Pending State */}
      {status === 'pending' && (
        <div className="flex items-center gap-2 pt-1">
          <button
            onClick={handleApprove}
            disabled={status !== 'pending'}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg font-medium text-xs text-white bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 transition shadow-sm disabled:opacity-50"
          >
            {status === 'executing' ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Applying Changes...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Approve & Apply</span>
              </>
            )}
          </button>

          <button
            onClick={handleReject}
            disabled={status !== 'pending'}
            className="px-3 py-1.5 rounded-lg font-medium text-xs text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 active:bg-slate-900 border border-slate-700 transition disabled:opacity-50"
          >
            {status === 'rejecting' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              'Reject'
            )}
          </button>
        </div>
      )}

      {/* Success Message Banner */}
      {status === 'executed' && (
        <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Change successfully committed to your live financial records.</span>
        </div>
      )}
    </div>
  );
};

export default ActionProposalCard;

