import React, { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  X,
  Send,
  Sparkles,
  Loader2,
  Bot,
  User,
  Wrench,
  Brain,
  ThumbsUp,
  ThumbsDown,
  Maximize2,
  Minimize2,
  Calendar,
  HardDrive,
  ExternalLink,
  Plug,
} from 'lucide-react';
import aiApi from '../api/aiApi';
import ActionProposalCard from './ActionProposalCard';
import PreferencesModal from './PreferencesModal';

/**
 * AI Chat Panel — Floating chat assistant for FinanceFlow.
 *
 * Features:
 * - Collapsible floating panel anchored to bottom-right
 * - Persistent financial memory settings modal
 * - Interactive HITL Action Proposal cards
 * - Thumbs-up / thumbs-down response feedback loop
 * - Analysis chain milestones and data source badges
 */

const SUGGESTED_PROMPTS = [
  'How much did I spend this month?',
  'Compare this month to last month',
  'What are my top expense categories?',
  'Schedule my monthly financial review',
  'Propose setting a $400 Dining Out budget',
];

/**
 * Lightweight, safe React markdown renderer for [links](url), URLs, **bold**, *italic*, `code`, and lists.
 */
const renderInlineTokens = (text) => {
  const tokenRegex = /(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>()]+|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  const parts = String(text).split(tokenRegex);
  return parts.map((part, idx) => {
    const mdLinkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
    if (mdLinkMatch) {
      return (
        <a
          key={idx}
          href={mdLinkMatch[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-0.5 font-medium text-indigo-600 dark:text-indigo-400 underline underline-offset-2 hover:text-indigo-500"
        >
          <span>{mdLinkMatch[1]}</span>
          <ExternalLink className="w-3 h-3 inline shrink-0" />
        </a>
      );
    }
    if (/^https?:\/\//.test(part)) {
      const trailingPunct = part.match(/[.,;!?]+$/)?.[0] || '';
      const cleanUrl = trailingPunct ? part.slice(0, -trailingPunct.length) : part;
      return (
        <React.Fragment key={idx}>
          <a
            href={cleanUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-0.5 font-medium text-indigo-600 dark:text-indigo-400 underline underline-offset-2 hover:text-indigo-500 break-all"
          >
            <span>{cleanUrl}</span>
            <ExternalLink className="w-3 h-3 inline shrink-0" />
          </a>
          {trailingPunct}
        </React.Fragment>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic opacity-90">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 font-mono text-[12px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
};

const FormattedMessage = ({ content }) => {
  const lines = String(content || '').split('\n');
  const blocks = [];
  let listItems = [];

  const flushList = (keyPrefix) => {
    if (listItems.length > 0) {
      blocks.push(
        <ul key={`ul-${keyPrefix}`} className="list-disc pl-4 space-y-1 my-1.5">
          {listItems.map((item, i) => (
            <li key={i}>{renderInlineTokens(item)}</li>
          ))}
        </ul>
      );
      listItems = [];
    }
  };

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      listItems.push(bulletMatch[1]);
      return;
    }

    flushList(idx);
    if (!trimmed) {
      blocks.push(<div key={`sp-${idx}`} className="h-1.5" />);
    } else {
      blocks.push(
        <p key={`p-${idx}`} className="leading-relaxed">
          {renderInlineTokens(rawLine)}
        </p>
      );
    }
  });
  flushList('end');

  return <div className="space-y-1 break-words">{blocks}</div>;
};

const AIChat = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [isPrefsOpen, setIsPrefsOpen] = useState(false);
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content:
        "Hi! I'm **FinanceFlow AI**, your personal finance assistant. Ask me anything about your spending, income, budgets, or savings!",
      toolsUsed: [],
    },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !isFullScreen || isPrefsOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setIsFullScreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isFullScreen, isPrefsOpen]);

  const sendMessage = async (messageText) => {
    const trimmed = (messageText || input).trim();
    if (!trimmed || isLoading) return;

    const history = messages
      .filter(
        (m) =>
          !m.isError &&
          (m.role === 'user' || (m.role === 'assistant' && m.messageId)) &&
          typeof m.content === 'string' &&
          m.content.trim().length > 0
      )
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content }));

    const userMessage = { role: 'user', content: trimmed };
    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);

    try {
      const response = await aiApi.chat(trimmed, history);
      const payload = response.data?.data || response.data || {};
      const aiResponse = {
        role: 'assistant',
        messageId: payload.messageId || `msg_${Date.now()}`,
        userPrompt: trimmed,
        content: payload.response || response.response || 'I could not generate a response.',
        toolsUsed: payload.toolsUsed || response.toolsUsed || [],
        stepsTaken: payload.stepsTaken || [],
        evidence: payload.evidence || response.evidence || {},
        feedbackSubmitted: null,
      };
      setMessages((prev) => [...prev, aiResponse]);
    } catch (error) {
      const errorMessage = {
        role: 'assistant',
        content: `Sorry, I encountered an error: ${error.response?.data?.message || error.message || 'Something went wrong'}. Please try again.`,
        toolsUsed: [],
        isError: true,
      };
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleFeedback = async (msgIndex, rating) => {
    const targetMsg = messages[msgIndex];
    if (!targetMsg || !targetMsg.messageId || targetMsg.feedbackSubmitted) return;

    setMessages((prev) =>
      prev.map((m, idx) => (idx === msgIndex ? { ...m, feedbackSubmitted: rating } : m))
    );

    try {
      await aiApi.submitFeedback({
        messageId: targetMsg.messageId,
        rating,
        userPrompt: targetMsg.userPrompt || '',
        aiResponse: targetMsg.content || '',
        toolsUsed: targetMsg.toolsUsed || [],
      });
    } catch {
      // Keep non-blocking UX
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const toolDisplayNames = {
    get_expenses: 'Expense Records',
    get_income: 'Income Records',
    get_financial_summary: 'Financial Summary',
    get_budget_status: 'Budget Status',
    get_category_breakdown: 'Category Breakdown',
    get_recurring_transactions: 'Recurring Templates',
    compare_periods: 'Period Comparison',
    simulate_budget_change: 'Budget Simulation',
    schedule_financial_review: 'Google Calendar',
    export_report_to_drive: 'Google Drive',
    propose_budget_limit: 'Budget Proposal',
    propose_budget_deletion: 'Budget Deletion',
    propose_category_creation: 'Category Proposal',
    propose_category_deletion: 'Category Deletion',
    propose_expense_creation: 'Expense Proposal',
    propose_expense_update: 'Expense Update',
    propose_expense_deletion: 'Expense Deletion',
    propose_income_creation: 'Income Proposal',
    propose_income_update: 'Income Update',
    propose_income_deletion: 'Income Deletion',
    propose_recurring_creation: 'Recurring Proposal',
    propose_recurring_deletion: 'Recurring Deletion',
    propose_preferences_update: 'Preferences Proposal',
  };

  const extractProposals = (evidence) => {
    if (!evidence || typeof evidence !== 'object') return [];
    const seen = new Set();
    const list = [];
    const candidates = [
      ...(Array.isArray(evidence.proposals) ? evidence.proposals : []),
      ...Object.values(evidence),
    ];
    for (const item of candidates) {
      if (item && item.status === 'proposal_created' && item.proposalId && !seen.has(item.proposalId)) {
        seen.add(item.proposalId);
        list.push(item);
      }
    }
    return list;
  };

  return (
    <>
      {/* ─── Floating Toggle Button ────────────────────────────────── */}
      {!isOpen && (
        <button
          id="ai-chat-toggle"
          onClick={() => setIsOpen(true)}
          className="fixed bottom-6 right-6 z-50 p-4 bg-gradient-to-br from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white rounded-2xl shadow-lg shadow-indigo-500/30 transition-all duration-300 hover:scale-105 hover:shadow-xl hover:shadow-indigo-500/40 group"
          title="Open AI Assistant"
        >
          <Sparkles className="w-6 h-6 group-hover:rotate-12 transition-transform" />
          <span className="absolute -top-1 -right-1 w-3 h-3 bg-emerald-400 rounded-full animate-pulse" />
        </button>
      )}

      {/* ─── Chat Panel ────────────────────────────────────────────── */}
      {isOpen && (
        <div
          className={`fixed z-50 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 flex flex-col overflow-hidden animate-fade-in transition-all duration-200 ${
            isFullScreen
              ? 'inset-0 w-screen h-screen rounded-none border-0 shadow-none'
              : 'bottom-6 right-6 w-[400px] max-w-[calc(100vw-2rem)] h-[600px] max-h-[calc(100vh-6rem)] rounded-2xl shadow-2xl shadow-slate-900/20 dark:shadow-black/40 border'
          }`}
        >
          {/* ─── Header ─────────────────────────────────────────── */}
          <div className="flex items-center justify-between px-5 py-4 bg-gradient-to-r from-indigo-600 to-violet-600 text-white shrink-0">
            <div className="flex items-center gap-3">
              <div className="p-1.5 bg-white/20 rounded-lg backdrop-blur-sm">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-semibold text-sm">FinanceFlow AI</h3>
                <p className="text-xs text-indigo-200">Memory-aware & guarded assistant</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setIsPrefsOpen(true)}
                className="p-1.5 hover:bg-white/20 rounded-lg transition-colors"
                title="Financial Memory & Preferences"
              >
                <Brain className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setIsFullScreen((prev) => !prev)}
                className="p-1.5 hover:bg-white/20 rounded-lg transition-colors"
                title={isFullScreen ? 'Exit Full Screen' : 'Full Screen'}
              >
                {isFullScreen ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  setIsFullScreen(false);
                }}
                className="p-1.5 hover:bg-white/20 rounded-lg transition-colors"
                title="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* ─── Messages Area ──────────────────────────────────── */}
          <div className="flex-1 overflow-y-auto px-4 py-4 scroll-smooth">
            <div className={`space-y-4 ${isFullScreen ? 'max-w-4xl mx-auto' : ''}`}>
            {messages.map((msg, idx) => (
              <div key={idx} className={`flex gap-2.5 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
                {/* Avatar */}
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                    msg.role === 'user'
                      ? 'bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400'
                      : 'bg-violet-100 dark:bg-violet-900/50 text-violet-600 dark:text-violet-400'
                  }`}
                >
                  {msg.role === 'user' ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
                </div>

                {/* Message Bubble */}
                <div
                  className={`max-w-[80%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-indigo-600 text-white rounded-tr-md'
                      : msg.isError
                      ? 'bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-800 rounded-tl-md'
                      : 'bg-slate-100 dark:bg-slate-700/60 text-slate-800 dark:text-slate-200 rounded-tl-md'
                  }`}
                >
                  <div className="text-[13px] leading-relaxed">
                    <FormattedMessage content={msg.content} />
                  </div>

                  {/* Steps Taken Milestones */}
                  {msg.stepsTaken && msg.stepsTaken.length > 0 && (
                    <div className="mt-2.5 pt-2.5 border-t border-slate-200/60 dark:border-slate-600/60">
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mb-1.5">
                        <Sparkles className="w-3 h-3 text-violet-500" />
                        <span className="font-medium">Analysis chain:</span>
                      </div>
                      <div className="space-y-1">
                        {msg.stepsTaken.map((step, sIdx) => (
                          <div
                            key={sIdx}
                            className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-violet-400 shrink-0" />
                            <span>{step}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Action Proposal Cards (Human-in-the-Loop) */}
                  {extractProposals(msg.evidence).map((proposal) => (
                    <ActionProposalCard key={proposal.proposalId} proposal={proposal} />
                  ))}

                  {/* Direct One-Click External Action Buttons (Calendar / Drive / Integrations) */}
                  {(msg.evidence?.schedule_financial_review?.htmlLink ||
                    msg.evidence?.export_report_to_drive?.webViewLink ||
                    msg.evidence?.schedule_financial_review?.status === 'unconnected' ||
                    msg.evidence?.export_report_to_drive?.status === 'unconnected') && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {msg.evidence?.schedule_financial_review?.htmlLink && (
                        <a
                          href={msg.evidence.schedule_financial_review.htmlLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm transition-colors"
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          <span>Open in Google Calendar</span>
                          <ExternalLink className="w-3 h-3 opacity-80" />
                        </a>
                      )}

                      {msg.evidence?.export_report_to_drive?.webViewLink && (
                        <a
                          href={msg.evidence.export_report_to_drive.webViewLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition-colors"
                        >
                          <HardDrive className="w-3.5 h-3.5" />
                          <span>
                            Open{' '}
                            {msg.evidence.export_report_to_drive.fileName
                              ? `"${msg.evidence.export_report_to_drive.fileName}"`
                              : 'CSV'}{' '}
                            in Drive
                          </span>
                          <ExternalLink className="w-3 h-3 opacity-80" />
                        </a>
                      )}

                      {(msg.evidence?.schedule_financial_review?.status === 'unconnected' ||
                        msg.evidence?.export_report_to_drive?.status === 'unconnected') && (
                        <Link
                          to="/settings/integrations"
                          onClick={() => {
                            setIsOpen(false);
                            setIsFullScreen(false);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white shadow-sm transition-colors"
                        >
                          <Plug className="w-3.5 h-3.5" />
                          <span>Connect Google Account</span>
                        </Link>
                      )}
                    </div>
                  )}

                  {/* Tools Used Badge */}
                  {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                    <div className="mt-2.5 pt-2.5 border-t border-slate-200/60 dark:border-slate-600/60">
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mb-1.5">
                        <Wrench className="w-3 h-3" />
                        <span className="font-medium">Data sources used:</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {msg.toolsUsed.map((tool, tIdx) => (
                          <span
                            key={tIdx}
                            className="inline-flex items-center gap-1 px-2 py-0.5 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 rounded-md text-[10px] font-medium border border-indigo-100 dark:border-indigo-800/50"
                          >
                            {toolDisplayNames[tool] || tool}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Feedback Buttons (Phase 17) */}
                  {msg.role === 'assistant' && !msg.isError && msg.messageId && (
                    <div className="mt-2 pt-1.5 border-t border-slate-200/40 dark:border-slate-600/40 flex items-center justify-between text-[11px] text-slate-400">
                      <span>Was this helpful?</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleFeedback(idx, 'up')}
                          disabled={Boolean(msg.feedbackSubmitted)}
                          className={`p-1 rounded-md transition-colors ${
                            msg.feedbackSubmitted === 'up'
                              ? 'text-emerald-500 bg-emerald-500/10'
                              : 'hover:text-emerald-500 hover:bg-slate-200/50 dark:hover:bg-slate-600/50'
                          }`}
                          title="Helpful response"
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleFeedback(idx, 'down')}
                          disabled={Boolean(msg.feedbackSubmitted)}
                          className={`p-1 rounded-md transition-colors ${
                            msg.feedbackSubmitted === 'down'
                              ? 'text-rose-500 bg-rose-500/10'
                              : 'hover:text-rose-500 hover:bg-slate-200/50 dark:hover:bg-slate-600/50'
                          }`}
                          title="Needs improvement"
                        >
                          <ThumbsDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}

            {isLoading && (
              <div className="flex gap-2.5">
                <div className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 bg-violet-100 dark:bg-violet-900/50 text-violet-600 dark:text-violet-400">
                  <Bot className="w-4 h-4" />
                </div>
                <div className="bg-slate-100 dark:bg-slate-700/60 rounded-2xl rounded-tl-md px-4 py-3">
                  <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Analyzing your data...</span>
                  </div>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
            </div>
          </div>

          {/* ─── Suggested Prompts (shown when few messages) ──── */}
          {messages.length <= 1 && !isLoading && (
            <div className={`px-4 pb-3 shrink-0 w-full ${isFullScreen ? 'max-w-4xl mx-auto' : ''}`}>
              <p className="text-[11px] text-slate-400 dark:text-slate-500 mb-2 font-medium uppercase tracking-wider">
                Try asking
              </p>
              <div className={`grid gap-1.5 ${isFullScreen ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2'}`}>
                {SUGGESTED_PROMPTS.map((prompt, idx) => (
                  <button
                    key={idx}
                    onClick={() => sendMessage(prompt)}
                    className="text-left px-3 py-2 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-700/40 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 hover:text-indigo-600 dark:hover:text-indigo-400 rounded-xl border border-slate-200 dark:border-slate-700 transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ─── Input Area ─────────────────────────────────────── */}
          <div className="px-4 pb-4 pt-2 border-t border-slate-200 dark:border-slate-700 shrink-0">
            <div className={`flex items-end gap-2 ${isFullScreen ? 'max-w-4xl mx-auto' : ''}`}>
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask about your finances..."
                rows={1}
                disabled={isLoading}
                className="flex-1 resize-none rounded-xl border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-700/50 text-slate-800 dark:text-slate-200 text-sm px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 placeholder:text-slate-400 dark:placeholder:text-slate-500 disabled:opacity-50 transition-colors"
                style={{ maxHeight: '100px' }}
              />
              <button
                onClick={() => sendMessage()}
                disabled={!input.trim() || isLoading}
                className="p-3 bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-300 dark:disabled:bg-slate-600 text-white rounded-xl transition-all duration-200 disabled:cursor-not-allowed shrink-0"
                title="Send message"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-2 text-center">
              AI responses are based on your actual financial data. Always verify important figures.
            </p>
          </div>
        </div>
      )}

      {/* Persistent Memory Modal */}
      <PreferencesModal isOpen={isPrefsOpen} onClose={() => setIsPrefsOpen(false)} />
    </>
  );
};

export default AIChat;
