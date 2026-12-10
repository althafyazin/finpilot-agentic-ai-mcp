import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  CreditCard,
  ArrowDownLeft,
  PieChart,
  Repeat,
  Plug,
  LogOut,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const coreNavItems = [
  { name: 'Dashboard', path: '/', icon: LayoutDashboard },
  { name: 'Expenses', path: '/expenses', icon: CreditCard },
  { name: 'Incomes', path: '/incomes', icon: ArrowDownLeft },
  { name: 'Budgets', path: '/budgets', icon: PieChart },
  { name: 'Recurring', path: '/recurring', icon: Repeat },
];

const configNavItems = [{ name: 'Integrations', path: '/settings/integrations', icon: Plug }];

const allNavItems = [...coreNavItems, ...configNavItems];

const NavSection = ({ label, items, onNavigate }) => (
  <div className="space-y-1">
    {label && (
      <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
        {label}
      </p>
    )}
    {items.map((item) => {
      const Icon = item.icon;
      return (
        <NavLink
          key={item.path}
          to={item.path}
          onClick={onNavigate}
          end={item.path === '/'}
          className={({ isActive }) =>
            `group relative flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-all duration-150 ${
              isActive
                ? 'bg-indigo-50/90 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300 font-semibold shadow-[inset_0_0_0_1px_rgba(99,102,241,0.18)]'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
            }`
          }
        >
          {({ isActive }) => (
            <>
              {isActive && (
                <span className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-full bg-indigo-600 dark:bg-indigo-400" />
              )}
              <Icon
                className={`w-[18px] h-[18px] shrink-0 transition-colors ${
                  isActive
                    ? 'text-indigo-600 dark:text-indigo-400'
                    : 'text-slate-400 dark:text-slate-500 group-hover:text-slate-600 dark:group-hover:text-slate-300'
                }`}
              />
              <span>{item.name}</span>
            </>
          )}
        </NavLink>
      );
    })}
  </div>
);

const UserFooter = ({ user, onLogout }) => (
  <div className="p-3 border-t border-slate-200/80 dark:border-slate-800">
    <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800">
      <div className="flex items-center gap-2.5 overflow-hidden">
        <div className="relative w-8 h-8 rounded-lg bg-slate-900 dark:bg-indigo-600 text-white flex items-center justify-center font-semibold text-xs shrink-0">
          {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
          <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" />
        </div>
        <div className="truncate">
          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
            {user?.name || 'User'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{user?.email}</p>
        </div>
      </div>
      <button
        onClick={onLogout}
        title="Sign out"
        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors shrink-0"
      >
        <LogOut className="w-4 h-4" />
      </button>
    </div>
  </div>
);

const Sidebar = ({ onMobileMenuToggle, mobileOpen }) => {
  const { logout, user } = useAuth();

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="w-60 bg-white dark:bg-slate-900 border-r border-slate-200/80 dark:border-slate-800 flex-col justify-between hidden md:flex min-h-screen shrink-0 sticky top-0 h-screen">
        <div>
          {/* Brand Header */}
          <div className="h-16 flex items-center justify-between px-5 border-b border-slate-200/80 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-slate-900 dark:bg-indigo-600 rounded-lg text-white shadow-sm">
                <Wallet className="w-4 h-4" />
              </div>
              <div className="leading-tight">
                <span className="text-base font-bold text-slate-900 dark:text-white tracking-tight block">
                  FinanceFlow
                </span>
                <span className="text-[10px] font-mono uppercase tracking-widest text-slate-400 dark:text-slate-500 block">
                  Treasury OS
                </span>
              </div>
            </div>
          </div>

          {/* Nav Sections */}
          <nav className="p-3.5 space-y-5">
            <NavSection label="Workspace" items={coreNavItems} />
            <NavSection label="System" items={configNavItems} />
          </nav>
        </div>

        <UserFooter user={user} onLogout={logout} />
      </aside>

      {/* Mobile Drawer Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm z-40 md:hidden"
          onClick={onMobileMenuToggle}
        />
      )}

      {/* Mobile Drawer */}
      <div
        className={`fixed top-0 left-0 h-full w-68 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 z-50 flex flex-col justify-between shadow-2xl transform transition-transform duration-300 ease-in-out md:hidden ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="h-16 flex items-center justify-between px-5 border-b border-slate-200/80 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-slate-900 dark:bg-indigo-600 rounded-lg text-white">
                <Wallet className="w-4 h-4" />
              </div>
              <span className="text-base font-bold text-slate-900 dark:text-white">FinanceFlow</span>
            </div>
            <button
              onClick={onMobileMenuToggle}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="p-4 space-y-5">
            <NavSection label="Workspace" items={coreNavItems} onNavigate={onMobileMenuToggle} />
            <NavSection label="System" items={configNavItems} onNavigate={onMobileMenuToggle} />
          </nav>
        </div>

        <UserFooter user={user} onLogout={logout} />
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 md:hidden bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-around px-1 pb-safe">
        {allNavItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              className={({ isActive }) =>
                `flex flex-col items-center gap-0.5 py-2 px-2 rounded-lg text-[10px] font-medium transition-all duration-150 min-w-0 ${
                  isActive
                    ? 'text-indigo-600 dark:text-indigo-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`p-1.5 rounded-lg transition-all ${
                      isActive ? 'bg-indigo-50 dark:bg-indigo-500/15' : ''
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="truncate">{item.name}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>
    </>
  );
};

export default Sidebar;
