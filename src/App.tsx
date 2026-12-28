import * as React from "react";
import { Suspense, lazy } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { ThemeProvider } from "@/components/theme-provider";
import { Layout } from "@/components/layout";
import { Loader2 } from "lucide-react";
import { useAuthStore } from "@/store/auth-store";
import { getToken, isTokenValid, msUntilExpiry, parseJwtIdentity, parseJwtRoles } from "@/lib/token";
import { hasAdminPanelRole } from "@/lib/admin-roles";
import { useEffect } from "react";
import { useLocation } from "react-router-dom";

// Lazy-loaded pages for code splitting & bundle size optimization
const Dashboard = lazy(() => import("@/pages/Dashboard"));
const Products = lazy(() => import("@/pages/Products"));
const Reviews = lazy(() => import("@/pages/Reviews"));
const Orders = lazy(() => import("@/pages/Orders"));
const Analytics = lazy(() => import("@/pages/Analytics"));
const BehaviorAnalytics = lazy(() => import("@/pages/BehaviorAnalytics"));
const Promotions = lazy(() => import("@/pages/Promotions"));
const Settings = lazy(() => import("@/pages/Settings"));
const Profile = lazy(() => import("@/pages/Profile"));
const NotFound = lazy(() => import("@/pages/NotFound"));
const Login = lazy(() => import("@/pages/Login"));
const Brands = lazy(() => import("@/pages/Brands"));
const Categories = lazy(() => import("@/pages/Categories"));
const Users = lazy(() => import("@/pages/Users"));
const RoleGrants = lazy(() => import("@/pages/RoleGrants"));
const Banners = lazy(() => import("@/pages/Banners"));
const Tags = lazy(() => import("@/pages/Tags"));
const Inventory = lazy(() => import("@/pages/Inventory"));
const InventoryStorage = lazy(() => import("@/pages/inventory/InventoryStorage"));
const InventoryInputs = lazy(() => import("@/pages/inventory/InventoryInputs"));
const ReturnedOrders = lazy(() => import("@/pages/orders/ReturnedOrders"));
const OrdersAnalytics = lazy(() => import("@/pages/orders/OrdersAnalytics"));
const Notifications = lazy(() => import("@/pages/notifications/Notifications"));
const Messages = lazy(() => import("@/pages/notifications/Messages"));
const NotificationSettings = lazy(() => import("@/pages/notifications/NotificationSettings"));
const Suppliers = lazy(() => import("@/pages/Suppliers"));
const SupplierDetails = lazy(() => import("@/pages/SupplierDetails"));
const FinanceOverview = lazy(() => import("@/pages/finance/FinanceOverview"));
const FinanceTransactions = lazy(() => import("@/pages/finance/FinanceTransactions"));
const FinanceBills = lazy(() => import("@/pages/finance/FinanceBills"));
const FinancePayroll = lazy(() => import("@/pages/finance/FinancePayroll"));
const FinanceBranches = lazy(() => import("@/pages/finance/FinanceBranches"));
const FinancePosRegisters = lazy(() => import("@/pages/finance/FinancePosRegisters"));
const FinanceReceivables = lazy(() => import("@/pages/finance/FinanceReceivables"));
const FinancePayables = lazy(() => import("@/pages/finance/FinancePayables"));
const FinanceReports = lazy(() => import("@/pages/finance/FinanceReports"));
const FinanceApprovals = lazy(() => import("@/pages/finance/FinanceApprovals"));
const FinanceLedger = lazy(() => import("@/pages/finance/FinanceLedger"));

// Elegant loading fallback
function PageLoadingFallback() {
  return (
    <div className="flex h-[60vh] w-full flex-col items-center justify-center gap-3" dir="rtl">
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
      <span className="text-sm text-muted-foreground animate-pulse">در حال بارگذاری صفحه...</span>
    </div>
  );
}

// Create a client — skip retries on deterministic client/auth errors (401, 403, 404)
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 10 * 60_000,
      retry: (failureCount, error) => {
        const status = (error as { response?: { status?: number } })?.response?.status;
        if (status === 401 || status === 403 || status === 404) return false;
        return failureCount < 1;
      },
      refetchOnWindowFocus: false,
    },
  },
});

// Protected route — validates token and admin role on every navigation and on a timer
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, user, checkAuth, logout } = useAuthStore();
  const location = useLocation();

  // Re-check on every route change
  const valid = isTokenValid();
  const currentToken = getToken() || '';
  const jwtRoles = parseJwtRoles(currentToken);
  const jwtIdentity = parseJwtIdentity(currentToken);
  const roleAllowed =
    valid &&
    hasAdminPanelRole(
      jwtRoles.length > 0 ? jwtRoles : user?.roles,
      jwtRoles.length > 0 ? undefined : user?.role,
      user?.isAdmin ?? jwtIdentity.isAdmin,
    );

  useEffect(() => {
    if (valid && !roleAllowed) {
      logout({ silent: true });
      return;
    }
    checkAuth();
  }, [location.pathname, valid, roleAllowed, checkAuth, logout]);

  // Schedule auto-logout exactly when token expires
  useEffect(() => {
    if (!valid || !roleAllowed) return;
    const ms = msUntilExpiry();
    if (ms <= 0) return;
    const timer = window.setTimeout(() => {
      logout({ expired: true });
      window.location.href = '/login?expired=1';
    }, ms);
    const interval = window.setInterval(() => {
      if (!isTokenValid()) {
        logout({ expired: true });
        window.location.href = '/login?expired=1';
      }
    }, 60_000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, [valid, roleAllowed, logout]);

  if (!valid && !isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  if (!valid) {
    return <Navigate to="/login?expired=1" replace />;
  }
  if (!roleAllowed) {
    return <Navigate to="/login?unauthorized=1" replace />;
  }

  return <>{children}</>;
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
  resetKey?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("[ErrorBoundary]", error, info);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[50vh] items-center justify-center p-6" dir="rtl">
          <div className="w-full max-w-md space-y-4 rounded-xl border border-destructive/30 bg-card p-6 text-center shadow-sm">
            <h2 className="text-lg font-bold text-destructive">
              خطایی در نمایش این بخش رخ داد
            </h2>
            <p className="text-sm leading-6 text-muted-foreground">
              متأسفانه بارگذاری این صفحه با مشکل مواجه شد. می‌توانید صفحه را مجدداً بارگذاری کنید یا از منوی کناری به بخش دیگری بروید.
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
              >
                تلاش مجدد
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

function AdminShell({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  return (
    <ProtectedRoute>
      <Layout>
        <ErrorBoundary resetKey={location.pathname}>
          <Suspense fallback={<PageLoadingFallback />}>{children}</Suspense>
        </ErrorBoundary>
      </Layout>
    </ProtectedRoute>
  );
}


const App = () => {
  return (
    <React.StrictMode>
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <Toaster />
          <Sonner />
          <BrowserRouter>
            <Suspense fallback={<PageLoadingFallback />}>
              <Routes>
                <Route path="/login" element={<Login />} />

                <Route path="/" element={<AdminShell><Dashboard /></AdminShell>} />

                <Route path="/categories" element={<AdminShell><Categories /></AdminShell>} />

                <Route path="/brands" element={<AdminShell><Brands /></AdminShell>} />

                <Route path="/products" element={<AdminShell><Products /></AdminShell>} />

                <Route path="/reviews" element={<AdminShell><Reviews /></AdminShell>} />

                <Route path="/orders" element={<AdminShell><Orders /></AdminShell>} />

                <Route path="/orders/returned" element={<AdminShell><ReturnedOrders /></AdminShell>} />

                <Route path="/orders/analytics" element={<AdminShell><OrdersAnalytics /></AdminShell>} />

                {/* Redirect /customers to /users */}
                <Route path="/customers" element={<Navigate to="/users" replace />} />

                <Route path="/users" element={<AdminShell><Users /></AdminShell>} />

                <Route path="/role-grants" element={<AdminShell><RoleGrants /></AdminShell>} />

                <Route path="/analytics" element={<AdminShell><Analytics /></AdminShell>} />

                <Route path="/analytics/behavior" element={<AdminShell><BehaviorAnalytics /></AdminShell>} />

                <Route path="/promotions" element={<AdminShell><Promotions /></AdminShell>} />

                <Route path="/settings" element={<AdminShell><Settings /></AdminShell>} />

                <Route path="/profile" element={<AdminShell><Profile /></AdminShell>} />

                <Route path="/banners" element={<AdminShell><Banners /></AdminShell>} />

                <Route path="/tags" element={<AdminShell><Tags /></AdminShell>} />

                {/* Inventory Routes */}
                <Route path="/inventory" element={<AdminShell><Inventory /></AdminShell>} />

                <Route path="/inventory/storage" element={<AdminShell><InventoryStorage /></AdminShell>} />

                <Route path="/inventory/locations" element={<AdminShell><InventoryStorage /></AdminShell>} />

                <Route path="/inventory/inputs" element={<AdminShell><InventoryInputs /></AdminShell>} />

                {/* Notifications & Messages Routes */}
                <Route path="/notifications" element={<AdminShell><Notifications /></AdminShell>} />

                <Route path="/messages" element={<AdminShell><Messages /></AdminShell>} />

                <Route path="/notification-settings" element={<AdminShell><NotificationSettings /></AdminShell>} />

                {/* Suppliers Routes */}
                <Route path="/suppliers" element={<AdminShell><Suppliers /></AdminShell>} />

                <Route path="/suppliers/:id" element={<AdminShell><SupplierDetails /></AdminShell>} />

                {/* Finance Routes */}
                <Route path="/finance" element={<AdminShell><FinanceOverview /></AdminShell>} />
                <Route path="/finance/transactions" element={<AdminShell><FinanceTransactions /></AdminShell>} />
                <Route path="/finance/approvals" element={<AdminShell><FinanceApprovals /></AdminShell>} />
                <Route path="/finance/bills" element={<AdminShell><FinanceBills /></AdminShell>} />
                <Route path="/finance/payroll" element={<AdminShell><FinancePayroll /></AdminShell>} />
                <Route path="/finance/branches" element={<AdminShell><FinanceBranches /></AdminShell>} />
                <Route path="/finance/pos" element={<AdminShell><FinancePosRegisters /></AdminShell>} />
                <Route path="/finance/receivables" element={<AdminShell><FinanceReceivables /></AdminShell>} />
                <Route path="/finance/payables" element={<AdminShell><FinancePayables /></AdminShell>} />
                <Route path="/finance/reports" element={<AdminShell><FinanceReports /></AdminShell>} />
                <Route path="/finance/ledger" element={<AdminShell><FinanceLedger /></AdminShell>} />

                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </QueryClientProvider>
      </ThemeProvider>
    </React.StrictMode>
  );
};

export default App;
