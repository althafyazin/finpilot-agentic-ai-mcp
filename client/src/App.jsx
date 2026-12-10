import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, Outlet } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import ProtectedRoute from './components/ProtectedRoute';
import Sidebar from './components/common/Sidebar';
import Navbar from './components/common/Navbar';

// Route-level & heavy assistant code-splitting (Phase 19 optimization)
const AIChat = lazy(() => import('./components/AIChat'));
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Expenses = lazy(() => import('./pages/Expenses'));
const Incomes = lazy(() => import('./pages/Incomes'));
const Budgets = lazy(() => import('./pages/Budgets'));
const Recurring = lazy(() => import('./pages/Recurring'));
const Integrations = lazy(() => import('./pages/Integrations'));

const PageLoader = () => (
  <div className="flex items-center justify-center min-h-[50vh]">
    <div className="w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
  </div>
);

const AppLayout = () => {
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const getPageTitle = (path) => {
    switch (path) {
      case '/':
        return 'Dashboard Overview';
      case '/expenses':
        return 'Expense Management';
      case '/incomes':
        return 'Income Management';
      case '/budgets':
        return 'Budget Limits & Goals';
      case '/recurring':
        return 'Recurring Transactions';
      case '/settings/integrations':
      case '/settings/integrations/google/callback':
        return 'Settings & Integrations';
      default:
        return 'FinanceFlow';
    }
  };

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Sidebar mobileOpen={mobileOpen} onMobileMenuToggle={() => setMobileOpen((o) => !o)} />
      <div className="flex-1 flex flex-col min-w-0">
        <Navbar pageTitle={getPageTitle(location.pathname)} onMenuToggle={() => setMobileOpen((o) => !o)} />
        {/* pb-16 md:pb-0 -> leaves room for the mobile bottom tab bar */}
        <main className="flex-1 px-4 py-6 md:px-8 md:py-7 pb-20 md:pb-10 overflow-y-auto">
          <div className="max-w-7xl mx-auto">
            <Suspense fallback={<PageLoader />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
      <Suspense fallback={null}>
        <AIChat />
      </Suspense>
    </div>
  );
};

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              {/* Public Auth Routes */}
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />

              {/* Protected Private Routes */}
              <Route element={<ProtectedRoute />}>
                <Route element={<AppLayout />}>
                  <Route path="/" element={<Dashboard />} />
                  <Route path="/expenses" element={<Expenses />} />
                  <Route path="/incomes" element={<Incomes />} />
                  <Route path="/budgets" element={<Budgets />} />
                  <Route path="/recurring" element={<Recurring />} />
                  <Route path="/settings/integrations" element={<Integrations />} />
                  <Route path="/settings/integrations/google/callback" element={<Integrations />} />
                </Route>
              </Route>

              {/* Fallback 404 Redirect */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
