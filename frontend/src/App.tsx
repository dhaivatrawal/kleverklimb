import { Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./AuthContext";
import { ThemeProvider } from "./ThemeContext";
import { WorkspaceProvider, useWorkspace } from "./WorkspaceContext";
import { lazy, Suspense } from "react";
import AppLayout from "./components/AppLayout";
import Login from "./pages/Login";
import Onboarding from "./pages/Onboarding";

// Public marketing pages are lazy-loaded (not needed inside the app).
const Landing = lazy(() => import("./pages/Landing"));
const Services = lazy(() => import("./pages/marketing/Services"));
const About = lazy(() => import("./pages/marketing/About"));
const Reviews = lazy(() => import("./pages/marketing/Reviews"));
const FAQs = lazy(() => import("./pages/marketing/FAQs"));
const Contact = lazy(() => import("./pages/marketing/Contact"));
const Pricing = lazy(() => import("./pages/marketing/Pricing"));
const Checkout = lazy(() => import("./pages/marketing/Checkout"));

function Marketing({ children }: { children: JSX.Element }) {
  return <Suspense fallback={<div className="center-screen">Loading…</div>}>{children}</Suspense>;
}
import Dashboard from "./pages/Dashboard";
import ListingList from "./pages/ListingList";
import ListingWizard from "./pages/ListingWizard";
import ListingDetail from "./pages/ListingDetail";
import CompetitorAnalysis from "./pages/CompetitorAnalysis";
import RdMetrics from "./pages/RdMetrics";
import WhatsWorking from "./pages/WhatsWorking";
import ComplianceRules from "./pages/ComplianceRules";

function Protected({ children }: { children: JSX.Element }) {
  const { user, loading: authLoading } = useAuth();
  const { workspace, loading } = useWorkspace();
  if (authLoading) return <div className="center-screen">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (loading) return <div className="center-screen">Loading workspace…</div>;
  if (!workspace) return <Navigate to="/onboarding" replace />;
  return <AppLayout>{children}</AppLayout>;
}

// Admin-only (R&D infrastructure).
function AdminProtected({ children }: { children: JSX.Element }) {
  const { user, loading: authLoading } = useAuth();
  const { workspace, loading } = useWorkspace();
  if (authLoading) return <div className="center-screen">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (!user.is_admin)
    return (
      <AppLayout>
        <div className="content">
          <div className="page-title">R&D Metrics</div>
          <div className="card">
            <p className="muted" style={{ margin: 0 }}>
              This area is restricted to R&D administrators. Your account does not
              have access.
            </p>
          </div>
        </div>
      </AppLayout>
    );
  if (loading) return <div className="center-screen">Loading workspace…</div>;
  if (!workspace) return <Navigate to="/onboarding" replace />;
  return <AppLayout>{children}</AppLayout>;
}

function Root() {
  const { user, loading } = useAuth();
  const { workspace } = useWorkspace();
  if (loading) return <div className="center-screen">Loading…</div>;
  // Logged-out visitors see the public landing page (benefits before login).
  if (!user) return (
    <Suspense fallback={<div className="center-screen">Loading…</div>}>
      <Landing />
    </Suspense>
  );
  return <Navigate to={workspace ? "/dashboard" : "/onboarding"} replace />;
}

function OnboardingGate() {
  const { user, loading } = useAuth();
  if (loading) return <div className="center-screen">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  return <Onboarding />;
}

export default function App() {
  return (
    <ThemeProvider>
    <AuthProvider>
      <WorkspaceProvider>
        <Routes>
          <Route path="/" element={<Root />} />
          <Route path="/services" element={<Marketing><Services /></Marketing>} />
          <Route path="/about" element={<Marketing><About /></Marketing>} />
          <Route path="/reviews" element={<Marketing><Reviews /></Marketing>} />
          <Route path="/faqs" element={<Marketing><FAQs /></Marketing>} />
          <Route path="/contact" element={<Marketing><Contact /></Marketing>} />
          <Route path="/pricing" element={<Marketing><Pricing /></Marketing>} />
          <Route path="/checkout" element={<Marketing><Checkout /></Marketing>} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Login />} />
          <Route path="/onboarding" element={<OnboardingGate />} />
          <Route path="/dashboard" element={<Protected><Dashboard /></Protected>} />
          <Route path="/listing" element={<Protected><ListingList /></Protected>} />
          <Route path="/listing/new" element={<Protected><ListingWizard /></Protected>} />
          <Route path="/listing/:id" element={<Protected><ListingDetail /></Protected>} />
          <Route path="/analysis" element={<Protected><CompetitorAnalysis /></Protected>} />
          <Route path="/rdmetrics" element={<AdminProtected><RdMetrics /></AdminProtected>} />
          <Route path="/whats-working" element={<Protected><WhatsWorking /></Protected>} />
          <Route path="/compliance-rules" element={<Protected><ComplianceRules /></Protected>} />
          {/* Any unknown path (e.g. /index.html after a hard refresh) falls back
              to Root, which routes the user to login / onboarding / dashboard. */}
          <Route path="*" element={<Root />} />
        </Routes>
      </WorkspaceProvider>
    </AuthProvider>
    </ThemeProvider>
  );
}
