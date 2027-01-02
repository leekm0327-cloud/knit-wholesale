import { PartnerLists } from "@/components/PartnerLists";
import "./pages/partner-editorial.css";
import {AppUpdateNotice} from '@/components/AppUpdateNotice';
import { lazy, Suspense, useEffect, useLayoutEffect } from "react";
import { Switch, Route, Router, useLocation, Redirect } from "wouter";
import { useHashLocation } from "wouter/use-hash-location";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/lib/theme";
import { AuthProvider, useAuth } from "@/lib/auth";
import { CartProvider } from "@/lib/cart";
import { Loader2 } from "lucide-react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { movedTo, site } from "@/lib/site";

import Login from "@/pages/Login";
import { PopupNoticeLayer } from "@/components/PopupNotice";

// Load each workflow on demand so public visitors do not download the ERP.
const CompanySites = lazy(() => import("@/pages/admin/CompanySites"));
const OwnerMoney = lazy(() => import("@/pages/admin/OwnerMoney"));
const AdminSites = lazy(() => import("@/pages/admin/AdminSites"));
const RoasteryShipping = lazy(() => import("@/pages/RoasteryShipping"));
const AdminReviewAlerts = lazy(() => import("@/pages/admin/AdminReviewAlerts"));
const AdminSmartstoreOrders = lazy(() => import("@/pages/admin/AdminSmartstoreOrders"));
const AdminTeaCatalog = lazy(() => import("@/pages/admin/AdminTeaCatalog"));
const AdminShopCare = lazy(() => import("@/pages/admin/AdminShopCare"));
const AdminCafe24Orders = lazy(() => import("@/pages/admin/AdminCafe24Orders"));
const AdminSettlementReview = lazy(() => import("@/pages/admin/AdminSettlementReview"));
const TaxInvoices = lazy(() => import("@/pages/admin/TaxInvoices"));
const BankReview = lazy(() => import("@/pages/admin/BankReview"));
const CustomerOverview = lazy(() => import("@/pages/workspace/CustomerOverview"));
const Register = lazy(() => import("@/pages/Register"));
const Inquiry = lazy(() => import("@/pages/Inquiry"));
const Privacy = lazy(() => import("@/pages/Privacy"));
const Espresso = lazy(() => import("@/pages/Espresso"));
const VisitSetup = lazy(() => import("@/pages/VisitSetup"));
const ForgotPassword = lazy(() => import("@/pages/ForgotPassword"));
const ResetPassword = lazy(() => import("@/pages/ResetPassword"));
const Catalog = lazy(() => import("@/pages/Catalog"));
const ProductDetail = lazy(() => import("@/pages/ProductDetail"));
const Board = lazy(() => import("@/pages/Board"));
const News = lazy(() => import("@/pages/News"));
const NewsDetail = lazy(() => import("@/pages/NewsDetail"));
const Cart = lazy(() => import("@/pages/Cart"));
const SampleRequest = lazy(() => import("@/pages/SampleRequest"));
const Orders = lazy(() => import("@/pages/Orders"));
const OrderDetail = lazy(() => import("@/pages/OrderDetail"));
const Account = lazy(() => import("@/pages/Account"));
const InvoicePage = lazy(() => import("@/pages/InvoicePage"));
const Chat = lazy(() => import("@/pages/Chat"));
const QuoteView = lazy(() => import("@/pages/QuoteView"));
const Help = lazy(() => import("@/pages/Help"));
const Statement = lazy(() => import("@/pages/Statement"));
const AdminLogin = lazy(() => import("@/pages/admin/AdminLogin"));
const OwnerOverview = lazy(() => import("@/pages/admin/OwnerOverview"));
const OwnerSources = lazy(() => import("@/pages/admin/OwnerSources"));
const OrderHub = lazy(() => import("@/pages/admin/OrderHub"));
const OnlineInbox = lazy(() => import("@/pages/admin/OnlineInbox"));
const OnlineSales = lazy(() => import("@/pages/admin/OnlineSales"));
const AutoLedger = lazy(() => import("@/pages/admin/AutoLedger"));
const WholesaleProfit = lazy(() => import("@/pages/admin/WholesaleProfit"));
const CostSides = lazy(() => import("@/pages/admin/CostSides"));
const OperationsHome = lazy(() => import("@/pages/admin/OperationsHome"));
const AdminWorkspace = lazy(() => import("@/pages/admin/AdminWorkspace"));
const Dashboard = lazy(() => import("@/pages/admin/Dashboard"));
const AdminOrders = lazy(() => import("@/pages/admin/AdminOrders"));
const AdminOrderNew = lazy(() => import("@/pages/admin/AdminOrderNew"));
const AdminProducts = lazy(() => import("@/pages/admin/AdminProducts"));
const AdminOfferList = lazy(() => import("@/pages/admin/AdminOfferList"));
const AdminCustomers = lazy(() => import("@/pages/admin/AdminCustomers"));
const AdminBalances = lazy(() => import("@/pages/admin/AdminBalances"));
const AdminCustomerLedger = lazy(() => import("@/pages/admin/AdminCustomerLedger"));
const AdminOrderDetail = lazy(() => import("@/pages/admin/AdminOrderDetail"));
const AdminBoard = lazy(() => import("@/pages/admin/AdminBoard"));
const AdminNews = lazy(() => import("@/pages/admin/AdminNews"));
const AdminBackup = lazy(() => import("@/pages/admin/AdminBackup"));
const AdminAutomation = lazy(() => import("@/pages/admin/AdminAutomation"));
const AdminAlimtalk = lazy(() => import("@/pages/admin/AdminAlimtalk"));
const AdminManagers = lazy(() => import("@/pages/admin/AdminManagers"));
const AdminActivityLogs = lazy(() => import("@/pages/admin/AdminActivityLogs"));
const AdminTransactions = lazy(() => import("@/pages/admin/AdminTransactions"));
const AdminChat = lazy(() => import("@/pages/admin/AdminChat"));
const AdminQuotes = lazy(() => import("@/pages/admin/AdminQuotes"));
const AdminSuppliers = lazy(() => import("@/pages/admin/AdminSuppliers"));
const AdminPurchases = lazy(() => import("@/pages/admin/AdminPurchases"));
const AdminSupplierPayments = lazy(() => import("@/pages/admin/AdminSupplierPayments"));
const AdminSupplierBalances = lazy(() => import("@/pages/admin/AdminSupplierBalances"));
const AdminSupplierLedger = lazy(() => import("@/pages/admin/AdminSupplierLedger"));
const AdminDashboardPnl = lazy(() => import("@/pages/admin/AdminDashboardPnl"));
const AdminStoreSales = lazy(() => import("@/pages/admin/AdminStoreSales"));
const AdminFixedCostItems = lazy(() => import("@/pages/admin/AdminFixedCostItems"));
const AdminProductCategories = lazy(() => import("@/pages/admin/AdminProductCategories"));
const AdminMoneyEntry = lazy(() => import("@/pages/admin/AdminMoneyEntry"));
const AdminFinancials = lazy(() => import("@/pages/admin/AdminFinancials"));
const AdminPosSales = lazy(() => import("@/pages/admin/AdminPosSales"));
const AdminExpenseCleanup = lazy(() => import("@/pages/admin/AdminExpenseCleanup"));
const AdminExpenseDuplicates = lazy(() => import("@/pages/admin/AdminExpenseDuplicates"));
const AdminExpenseImport = lazy(() => import("@/pages/admin/AdminExpenseImport"));
const AdminEspresso = lazy(() => import("@/pages/admin/AdminEspresso"));
const AdminKakao = lazy(() => import("@/pages/admin/AdminKakao"));
const AdminInquiries = lazy(() => import("@/pages/admin/AdminInquiries"));
const AdminVisitSetups = lazy(() => import("@/pages/admin/AdminVisitSetups"));
const AdminStaff = lazy(() => import("@/pages/admin/AdminStaff"));
const AdminStaffAttendance = lazy(() => import("@/pages/admin/AdminStaffAttendance"));
const AdminStaffSchedule = lazy(() => import("@/pages/admin/AdminStaffSchedule"));
const AdminStaffNotices = lazy(() => import("@/pages/admin/AdminStaffNotices"));
const AdminStaffLogs = lazy(() => import("@/pages/admin/AdminStaffLogs"));
const AdminDessertItems = lazy(() => import("@/pages/admin/AdminDessertItems"));
const StaffLogin = lazy(() => import("@/pages/staff/StaffLogin"));
const StaffHome = lazy(() => import("@/pages/staff/StaffHome"));
const StaffEspresso = lazy(() => import("@/pages/staff/StaffEspresso"));
const StaffDessert = lazy(() => import("@/pages/staff/StaffDessert"));
const StaffSchedule = lazy(() => import("@/pages/staff/StaffSchedule"));
const StaffNotices = lazy(() => import("@/pages/staff/StaffNotices"));
const StaffProfile = lazy(() => import("@/pages/staff/StaffProfile"));
const StaffLeave = lazy(() => import("@/pages/staff/StaffLeave"));
const StaffHandover = lazy(() => import("@/pages/staff/StaffHandover"));
const StaffSupply = lazy(() => import("@/pages/staff/StaffSupply"));
const StaffProductNew = lazy(() => import("@/pages/staff/StaffProductNew"));
const AdminStaffHandover = lazy(() => import("@/pages/admin/AdminStaffHandover"));
const AdminPopupNotices = lazy(() => import("@/pages/admin/AdminPopupNotices"));
const AdminStaffSupply = lazy(() => import("@/pages/admin/AdminStaffSupply"));
const AdminCustomerActivity = lazy(() => import("@/pages/admin/AdminCustomerActivity"));
const AdminStaffLeave = lazy(() => import("@/pages/admin/AdminStaffLeave"));
const AdminWebAnalytics = lazy(() => import("@/pages/admin/AdminWebAnalytics"));
const NotFound = lazy(() => import("@/pages/not-found"));
const Manuals = lazy(() => import("@/pages/workspace/Manuals"));
const StaffManuals = lazy(() => import("@/pages/workspace/Manuals").then(m => ({ default: m.StaffManuals })));
const OperationsCalendar = lazy(() => import("@/pages/workspace/OperationsCalendar"));
const StaffOperationsCalendar = lazy(() => import("@/pages/workspace/OperationsCalendar").then(m => ({ default: m.StaffOperationsCalendar })));
const StorePerformance = lazy(() => import("@/pages/workspace/StorePerformance"));
const StaffStorePerformance = lazy(() => import("@/pages/workspace/StorePerformance").then(m => ({ default: m.StaffStorePerformance })));

// 로그인한 거래처만 접근 가능
function RequireCustomer({ children }: { children: React.ReactNode }) {
  const { user, isLoading, authUnknown } = useAuth();
  // 통신이 안 되는 것과 로그인이 풀린 것은 다르다. 전자를 후자로 처리하면 멀쩡한 세션이 튕긴다.
  if (isLoading || authUnknown) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (!user) return <Redirect to="/login" />;
  return <>{children}</>;
}

function AppRouter() {
  const [path, navigate] = useLocation();
  const { user, isLoading } = useAuth();

  // Include portaled dialogs. Keep partner shipping and standalone print views independent.
  const section = path.split(/[/?]/)[1];
  const surface = user?.role === "roastery" || path.startsWith("/admin/next") || ["roastery", "invoice", "quote"].includes(section)
    ? null : section === "admin" || section === "staff" ? section : "partner";
  useLayoutEffect(() => {
    if (!surface) return;
    document.body.dataset.knitSurface = surface;
    return () => { delete document.body.dataset.knitSurface; };
  }, [surface]);

  // 본사와 도매로 나눈 뒤, 옛 즐겨찾기나 알림 링크로 들어와도 화면이 있는 사이트로 이어 준다.
  const moved = movedTo(path);
  useEffect(() => { if (moved) window.location.replace(moved); }, [moved]);

  // 루트 진입 시 적절한 페이지로 분기
  useEffect(() => {
    if (isLoading) return;
    const hash = window.location.hash.replace(/^#/, "");
    if (hash === "/" || hash === "") {
      if (site === "hq") { navigate("/admin/login", { replace: true }); return; }
      navigate(user?.role === "roastery" ? "/roastery/shipping" : user ? "/catalog" : "/login");
    }
  }, [isLoading, user, navigate, path]);

  if (moved || (site === "hq" && path === "/")) return null;
  if (user?.role === "roastery") return <RoasteryShipping />;
  return (
    <Switch>
      <Route path="/roastery/shipping"><RoasteryShipping /></Route>
      <Route path={/^\/admin\/roastery-shipping(?:\/(?:manage|missing|partial|complete|review|notice|all))?\/?$/}><RoasteryShipping admin /></Route>
      <Route path="/" component={Login} />
      <Route path="/login" component={Login} />
      <Route path="/register" component={Register} />
      <Route path="/forgot-password" component={ForgotPassword} />
      <Route path="/reset-password/:token" component={ResetPassword} />
      <Route path="/inquiry" component={Inquiry} />
      <Route path="/privacy" component={Privacy} />
      <Route path="/espresso" component={Espresso} />
      <Route path="/quote/:token" component={QuoteView} />

      <Route path="/catalog">
        <RequireCustomer><Catalog /></RequireCustomer>
      </Route>
      <Route path="/products/:id">
        <RequireCustomer><ProductDetail key={user?.id} /></RequireCustomer>
      </Route>
      <Route path="/board">
        <RequireCustomer><Board /></RequireCustomer>
      </Route>
      <Route path="/statement">
        <RequireCustomer><Statement /></RequireCustomer>
      </Route>
      <Route path="/news">
        <RequireCustomer><News /></RequireCustomer>
      </Route>
      <Route path="/news/:id">
        <RequireCustomer><NewsDetail /></RequireCustomer>
      </Route>
      <Route path="/cart">
        <RequireCustomer><Cart /></RequireCustomer>
      </Route>
      <Route path="/sample">
        <RequireCustomer><SampleRequest /></RequireCustomer>
      </Route>
      <Route path="/visit-setup">
        <RequireCustomer><VisitSetup /></RequireCustomer>
      </Route>
      <Route path="/orders">
        <RequireCustomer><Orders key={user?.id} /></RequireCustomer>
      </Route>
      <Route path="/orders/:id">
        <RequireCustomer><OrderDetail /></RequireCustomer>
      </Route>
      <Route path="/account">
        <RequireCustomer><Account /></RequireCustomer>
      </Route>
      <Route path="/chat">
        <RequireCustomer><Chat /></RequireCustomer>
      </Route>
      <Route path="/invoice/:id">
        <RequireCustomer><InvoicePage /></RequireCustomer>
      </Route>
      <Route path="/help">
        <RequireCustomer><Help /></RequireCustomer>
      </Route>

      {/* 관리자 */}
      <Route path="/admin/login" component={AdminLogin} />
      <Route path="/admin" component={OperationsHome} />
      <Route path="/admin/overview/:part?" component={OwnerOverview} />
      <Route path="/admin/sources/:area?" component={OwnerSources} />
      <Route path="/admin/personal" component={OwnerMoney} />
      <Route path="/admin/company-sites" component={CompanySites} />
      <Route path="/admin/sites" component={AdminSites} />
      <Route path="/admin/manuals"><Manuals /></Route>
      <Route path="/admin/operations-calendar"><OperationsCalendar /></Route>
      <Route path="/admin/store-performance"><StorePerformance /></Route>
      <Route path="/admin/customers/:id/overview" component={CustomerOverview} />
      <Route path="/staff/manuals"><StaffManuals /></Route>
      <Route path="/staff/operations-calendar"><StaffOperationsCalendar /></Route>
      <Route path="/staff/store-performance"><StaffStorePerformance /></Route>
      <Route path="/admin/bank-review" component={BankReview} />
      <Route path="/admin/tax-invoices" component={TaxInvoices} />
      <Route path="/admin/workspace/:group" component={AdminWorkspace} />
      <Route path="/admin/order-summary" component={Dashboard} />
      <Route path="/admin/review-alerts" component={AdminReviewAlerts} />
      <Route path="/admin/tea-catalog" component={AdminTeaCatalog} />
      <Route path="/admin/shop-care" component={AdminShopCare} />
      <Route path="/admin/cafe24-orders" component={AdminCafe24Orders} />
      <Route path="/admin/smartstore-orders" component={AdminSmartstoreOrders} />
      <Route path="/admin/orders" component={AdminOrders} />
      <Route path="/admin/orders/new" component={AdminOrderNew} />
      <Route path="/admin/products" component={AdminProducts} />
      <Route path="/admin/offer-list" component={AdminOfferList} />
      <Route path="/admin/product-categories" component={AdminProductCategories} />
      <Route path="/admin/customers" component={AdminCustomers} />
      <Route path="/admin/customers/:id/ledger" component={AdminCustomerLedger} />
      <Route path="/admin/balances" component={AdminBalances} />
      <Route path="/admin/orders/:id" component={AdminOrderDetail} />


      <Route path="/admin/board" component={AdminBoard} />
      <Route path="/admin/news" component={AdminNews} />
      <Route path="/admin/backup" component={AdminBackup} />
      <Route path="/admin/automation" component={AdminAutomation} />
      <Route path="/admin/alimtalk" component={AdminAlimtalk} />
      <Route path="/admin/managers" component={AdminManagers} />
      <Route path="/admin/activity-logs" component={AdminActivityLogs} />
      <Route path="/admin/transactions" component={AdminTransactions} />
      <Route path="/admin/chat" component={AdminChat} />
      <Route path="/admin/chat/:customerId" component={AdminChat} />
      <Route path="/admin/quotes" component={AdminQuotes} />
      <Route path="/admin/suppliers/:id/ledger" component={AdminSupplierLedger} />
      <Route path="/admin/suppliers" component={AdminSuppliers} />
      <Route path="/admin/purchases" component={AdminPurchases} />
      <Route path="/admin/settlement-review" component={AdminSettlementReview} />
      <Route path="/admin/supplier-payments" component={AdminSupplierPayments} />
      <Route path="/admin/supplier-balances" component={AdminSupplierBalances} />
      <Route path="/admin/dashboard-pnl" component={AdminDashboardPnl} />
      <Route path="/admin/financials" component={AdminFinancials} />
      <Route path="/admin/pos-sales" component={AdminPosSales} />
      <Route path="/admin/expense-cleanup" component={AdminExpenseCleanup} />
      <Route path="/admin/expense-duplicates" component={AdminExpenseDuplicates} />
      <Route path="/admin/expense-import" component={AdminExpenseImport} />
      <Route path="/admin/espresso" component={AdminEspresso} />
      <Route path="/admin/store-sales" component={AdminStoreSales} />
      <Route path="/admin/next/:view?" component={OrderHub} />
      <Route path="/admin/online-inbox" component={OnlineInbox} />
      <Route path="/admin/online-sales" component={OnlineSales} />
      <Route path="/admin/auto-ledger" component={AutoLedger} />
      <Route path="/admin/wholesale-profit" component={WholesaleProfit} />
      <Route path="/admin/cost-sides" component={CostSides} />
      <Route path="/admin/money" component={AdminMoneyEntry} />
      {/* 통합 이전 경로 — 북마크 호환을 위해 통합 페이지로 연결 */}
      <Route path="/admin/expenses" component={AdminMoneyEntry} />
      <Route path="/admin/personal-ledger" component={AdminMoneyEntry} />
      <Route path="/admin/fixed-cost-items" component={AdminFixedCostItems} />
      <Route path="/admin/kakao" component={AdminKakao} />
      <Route path="/admin/inquiries" component={AdminInquiries} />
      <Route path="/admin/visit-setups" component={AdminVisitSetups} />

      {/* 직원 내부 관리 — 관리자 화면 */}
      <Route path="/admin/staff" component={AdminStaff} />
      <Route path="/admin/staff/attendance" component={AdminStaffAttendance} />
      <Route path="/admin/staff/schedule" component={AdminStaffSchedule} />
      <Route path="/admin/staff/notices" component={AdminStaffNotices} />
      <Route path="/admin/staff/logs" component={AdminStaffLogs} />
      <Route path="/admin/dessert-items" component={AdminDessertItems} />
      <Route path="/admin/staff/leave" component={AdminStaffLeave} />
      <Route path="/admin/staff/handover" component={AdminStaffHandover} />
      <Route path="/admin/staff/supply" component={AdminStaffSupply} />
      <Route path="/admin/customer-activity" component={AdminCustomerActivity} />
      <Route path="/admin/popup-notices" component={AdminPopupNotices} />

      {/* 직원 내부 관리 — 직원 화면 (자체 인증) */}
      <Route path="/staff/login" component={StaffLogin} />
      <Route path="/staff" component={StaffHome} />
      <Route path="/staff/attendance" component={StaffHome} />
      <Route path="/staff/espresso" component={StaffEspresso} />
      <Route path="/staff/dessert" component={StaffDessert} />
      <Route path="/staff/schedule" component={StaffSchedule} />
      <Route path="/staff/notices" component={StaffNotices} />
      <Route path="/staff/me" component={StaffProfile} />
      <Route path="/staff/leave" component={StaffLeave} />
      <Route path="/staff/handover" component={StaffHandover} />
      <Route path="/staff/supply" component={StaffSupply} />
      <Route path="/staff/products/new" component={StaffProductNew} />
      <Route path="/staff/supply/:section" component={StaffSupply} />
      <Route path="/admin/web-analytics" component={AdminWebAnalytics} />

      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <CartProvider>
            <TooltipProvider>
              <Toaster />
              <AppUpdateNotice />
              <Router hook={useHashLocation}>
                <ErrorBoundary>
                  <Suspense fallback={<div className="grid min-h-[42vh] place-content-center gap-3 text-center text-sm text-muted-foreground" role="status"><Loader2 className="mx-auto h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />화면을 불러오는 중…</div>}>
                    <PartnerLists><AppRouter /></PartnerLists>
                  </Suspense>
                  <PopupNoticeLayer />
                </ErrorBoundary>
              </Router>
            </TooltipProvider>
          </CartProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
