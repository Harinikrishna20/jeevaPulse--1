import { useEffect, useState } from "react";
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { FormMessage, FormPage } from "./components/FormControls.jsx";
import { useAuth } from "./context/AuthContext.jsx";
import api from "./services/api.js";
import AdminDemandForecastPage from "./pages/AdminDemandForecastPage.jsx";
import AdminAuditLogPage from "./pages/AdminAuditLogPage.jsx";
import AdminDemoDataPage from "./pages/AdminDemoDataPage.jsx";
import AdminAnalyticsPage from "./pages/AdminAnalyticsPage.jsx";
import AdminOrganizationsPage from "./pages/AdminOrganizationsPage.jsx";
import DashboardPage from "./pages/DashboardPage.jsx";
import DonationCertificatePage from "./pages/DonationCertificatePage.jsx";
import DonationsPage from "./pages/DonationsPage.jsx";
import ForgotPasswordPage from "./pages/ForgotPasswordPage.jsx";
import InventoryPage from "./pages/InventoryPage.jsx";
import NotificationsPage from "./pages/NotificationsPage.jsx";
import TransfersPage from "./pages/TransfersPage.jsx";
import VerifyEmailNotificationsPage from "./pages/VerifyEmailNotificationsPage.jsx";
import VolunteerOffersPage from "./pages/VolunteerOffersPage.jsx";
import BloodRequestCreatePage from "./pages/BloodRequestCreatePage.jsx";
import BloodRequestDetailPage from "./pages/BloodRequestDetailPage.jsx";
import BloodRequestListPage from "./pages/BloodRequestListPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import DonorProfilePage from "./pages/DonorProfilePage.jsx";
import MyResponsesPage from "./pages/MyResponsesPage.jsx";
import ProfilePage from "./pages/ProfilePage.jsx";
import RegisterPage from "./pages/RegisterPage.jsx";
import ResetPasswordPage from "./pages/ResetPasswordPage.jsx";

function App() {
  const { user, logout } = useAuth();
  const [logoutMessage, setLogoutMessage] = useState("");

  async function handleLogout() {
    setLogoutMessage("");
    try {
      await logout();
    } catch {
      setLogoutMessage("Signed out on this device. The server could not revoke the token; it expires within 12 hours.");
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <Link className="brand" to="/" aria-label="JeevaPulse home">
          <BrandMark />
          <span>Jeeva<span className="brand-accent">Pulse</span></span>
        </Link>
        <nav className="top-nav" aria-label="Main navigation">
          <Link to="/">Home</Link>
          {user ? (
            <>
              <Link to="/dashboard">Workspace</Link>
              <NotificationNavLink />
              {(user.role === "donor"
                || (["hospital", "blood_bank"].includes(user.role) && user.verificationStatus === "verified"))
                && <Link to="/donations">Donations</Link>}
              {(["donor", "volunteer", "requester", "admin"].includes(user.role)
                || (user.role === "hospital" && user.verificationStatus === "verified"))
                && <Link to="/requests">Requests</Link>}
              {user.role === "volunteer" && <Link to="/volunteer-offers">My offers</Link>}
              {user.role === "admin" && <Link to="/admin/organizations">Organization review</Link>}
              {user.role === "admin" && <Link to="/admin/demand-forecast">Demand outlook</Link>}
              {user.role === "admin" && <Link to="/admin/audit-log">Audit history</Link>}
              {user.role === "admin" && <Link to="/admin/analytics">Analytics</Link>}
              {user.role === "admin" && <Link to="/admin/demo-data">Demo data</Link>}
              {(["admin"].includes(user.role)
                || (["hospital", "blood_bank"].includes(user.role) && user.verificationStatus === "verified"))
                && <Link to="/inventory">Inventory</Link>}
              {(["hospital", "blood_bank"].includes(user.role) && user.verificationStatus === "verified")
                && <Link to="/transfers">Transfers</Link>}
              {user.role === "donor" && <Link to="/donor-profile">Availability</Link>}
              <Link to="/profile">Profile</Link>
              <button className="nav-logout" type="button" onClick={handleLogout}>Sign out</button>
            </>
          ) : (
            <>
              <Link to="/login">Sign in</Link>
              <Link className="nav-cta" to="/register">Create account <span aria-hidden="true">↗</span></Link>
            </>
          )}
        </nav>
      </header>
      {logoutMessage && <div className="logout-notice" role="status">{logoutMessage}</div>}

      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/verify-email-notifications" element={<VerifyEmailNotificationsPage />} />
        <Route path="/dashboard" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
        <Route path="/admin/organizations" element={<ProtectedRoute roles={["admin"]}><AdminOrganizationsPage /></ProtectedRoute>} />
        <Route path="/admin/demand-forecast" element={<ProtectedRoute roles={["admin"]}><AdminDemandForecastPage /></ProtectedRoute>} />
        <Route path="/admin/audit-log" element={<ProtectedRoute roles={["admin"]}><AdminAuditLogPage /></ProtectedRoute>} />
        <Route path="/admin/demo-data" element={<ProtectedRoute roles={["admin"]}><AdminDemoDataPage /></ProtectedRoute>} />
        <Route path="/admin/analytics" element={<ProtectedRoute roles={["admin"]}><AdminAnalyticsPage /></ProtectedRoute>} />
        <Route path="/donations" element={<ProtectedRoute roles={["donor", "hospital", "blood_bank"]}><DonationsPage /></ProtectedRoute>} />
        <Route path="/donations/:id/certificate" element={<ProtectedRoute roles={["donor"]}><DonationCertificatePage /></ProtectedRoute>} />
        <Route path="/notifications" element={<ProtectedRoute><NotificationsPage /></ProtectedRoute>} />
        <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
        <Route path="/requests" element={<ProtectedRoute roles={["donor", "volunteer", "requester", "hospital", "admin"]}><BloodRequestListPage /></ProtectedRoute>} />
        <Route path="/requests/new" element={<ProtectedRoute roles={["requester", "hospital"]}><BloodRequestCreatePage /></ProtectedRoute>} />
        <Route path="/requests/:id" element={<ProtectedRoute roles={["donor", "volunteer", "requester", "hospital", "admin"]}><BloodRequestDetailPage /></ProtectedRoute>} />
        <Route path="/volunteer-offers" element={<ProtectedRoute roles={["volunteer"]}><VolunteerOffersPage /></ProtectedRoute>} />
        <Route path="/donor-profile" element={<ProtectedRoute roles={["donor"]}><DonorProfilePage /></ProtectedRoute>} />
        <Route path="/my-responses" element={<ProtectedRoute roles={["donor"]}><MyResponsesPage /></ProtectedRoute>} />
        <Route path="/inventory" element={<ProtectedRoute roles={["hospital", "blood_bank", "admin"]}><InventoryPage /></ProtectedRoute>} />
        <Route path="/transfers" element={<ProtectedRoute roles={["hospital", "blood_bank"]}><TransfersPage /></ProtectedRoute>} />
        <Route path="*" element={<FormPage eyebrow="NOT FOUND" title="This page isn't here" description="The link may be incorrect or the page may have moved." footer={<Link to="/">Return home</Link>} />} />
      </Routes>

      <footer className="footer">
        <Link className="brand footer-brand" to="/">
          <BrandMark />
          <span>Jeeva<span className="brand-accent">Pulse</span></span>
        </Link>
        <p>Built around care, trust and community.</p>
        <span className="footer-legal">Healthcare professionals make all clinical decisions.</span>
      </footer>
    </div>
  );
}

function NotificationNavLink() {
  const [unreadCount, setUnreadCount] = useState(null);
  const [countError, setCountError] = useState(false);

  useEffect(() => {
    let active = true;
    async function refreshCount() {
      try {
        const { data } = await api.get("/notifications/unread-count");
        if (active) {
          setUnreadCount(data.unreadCount);
          setCountError(false);
        }
      } catch {
        if (active) {
          setCountError(true);
        }
      }
    }

    refreshCount();
    const intervalId = setInterval(refreshCount, 60000);
    window.addEventListener("jeevapulse:notifications-updated", refreshCount);
    return () => {
      active = false;
      clearInterval(intervalId);
      window.removeEventListener("jeevapulse:notifications-updated", refreshCount);
    };
  }, []);

  return (
    <Link
      to="/notifications"
      aria-label={countError
        ? "Notifications, unread count unavailable"
        : `Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`}
      title={countError ? "Unread notification count unavailable" : undefined}
    >
      Notifications
      {unreadCount > 0 && <span className="notification-badge">{unreadCount > 99 ? "99+" : unreadCount}</span>}
      {countError && <span className="notification-error-indicator" aria-hidden="true">!</span>}
    </Link>
  );
}

function ProtectedRoute({ children, roles }) {
  const { loading, user, token, authError, refreshUser } = useAuth();
  const location = useLocation();
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState("");

  async function retrySession() {
    setRetrying(true);
    setRetryError("");
    try {
      await refreshUser();
    } catch (error) {
      setRetryError(error.response?.data?.error || "Could not verify your session.");
    } finally {
      setRetrying(false);
    }
  }

  if (loading) {
    return <FormPage eyebrow="SECURE WORKSPACE" title="Checking your session…" description="Please wait while JeevaPulse verifies your account." />;
  }
  if (!user && token) {
    return (
      <FormPage eyebrow="SESSION CHECK" title="Could not verify this session" description="Your saved session remains on this device until it can be checked.">
        <FormMessage>{retryError || authError}</FormMessage>
        <button className="button button-primary form-submit" type="button" onClick={retrySession} disabled={retrying}>
          {retrying ? "Checking…" : "Try again"}
        </button>
        <p className="account-card-footer"><Link to="/login">Sign in with another account</Link></p>
      </FormPage>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  const roleDenied = roles && !roles.includes(user.role);
  const verificationRequired = roles
    && ["hospital", "blood_bank"].includes(user.role)
    && roles.includes(user.role)
    && user.verificationStatus !== "verified";
  if (roleDenied || verificationRequired) {
    return (
      <FormPage
        eyebrow="ACCESS RESTRICTED"
        title="This area isn't available to your account"
        description={verificationRequired
          ? "Hospital and blood-bank features are available after administrator verification."
          : "Your account role does not have permission to access this page."}
        footer={<Link to="/dashboard">Return to your workspace</Link>}
      />
    );
  }
  return children;
}

function HomePage() {
  const [serviceStatus, setServiceStatus] = useState({
    loading: true,
    api: null,
    database: null,
  });

  useEffect(() => {
    let active = true;
    api.get("/health")
      .then(({ data }) => {
        if (active) {
          setServiceStatus({
            loading: false,
            api: data.status,
            database: data.database.status,
          });
        }
      })
      .catch(() => {
        if (active) {
          setServiceStatus({ loading: false, api: "unreachable", database: "unknown" });
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const databaseMessage = {
    connected: "MongoDB connected",
    disconnected: "MongoDB not connected",
    unknown: "Database status unavailable",
  }[serviceStatus.database];

  return (
    <main>
      <section className="hero" id="mission">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-dot" /> COORDINATION THAT CONNECTS</div>
          <h1>When every moment matters, <span>connection saves lives.</span></h1>
          <p className="hero-description">
            JeevaPulse is being built to bring donors, hospitals and blood banks
            together—so communities can coordinate blood availability with clarity
            and care.
          </p>
          <div className="hero-actions">
            <Link className="button button-primary" to="/register">Join the community <span aria-hidden="true">↗</span></Link>
            <a className="button button-secondary" href="#setup">View live system status</a>
          </div>
          <div className="trust-note">
            <span className="shield-icon" aria-hidden="true">✓</span>
            Designed with privacy and professional oversight in mind
          </div>
        </div>

        <div className="hero-visual" aria-label="Illustration of connected care">
          <div className="orbit orbit-outer" />
          <div className="orbit orbit-inner" />
          <div className="visual-glow" />
          <div className="pulse-ring pulse-ring-one" />
          <div className="pulse-ring pulse-ring-two" />
          <div className="heart-card">
            <svg viewBox="0 0 128 128" role="presentation" aria-hidden="true">
              <path d="M64 108S19 81 19 47c0-15 11-27 26-27 9 0 16 5 19 13 4-8 11-13 20-13 15 0 26 12 26 27 0 34-46 61-46 61Z" />
              <path className="heart-pulse" d="M31 62h21l8-16 12 34 9-18h17" />
            </svg>
          </div>
          <div className="floating-label label-donor"><span className="label-icon">+</span><span><b>People first</b><small>Community powered</small></span></div>
          <div className="floating-label label-care"><span className="care-dot" /><span><b>Care, coordinated</b><small>Built for collaboration</small></span></div>
          <div className="visual-caption">ONE COMMUNITY. <strong>CONNECTED CARE.</strong></div>
        </div>
      </section>

      <section className="mission-strip" id="platform">
        <div className="mission-heading">
          <span className="section-kicker">THE VISION</span>
          <h2>Making the right connection, at the right time.</h2>
        </div>
        <p>
          A shared starting point for responsible blood coordination. The platform
          is being developed in stages, with verified information and qualified
          healthcare professionals at the center of every clinical decision.
        </p>
        <div className="mission-stamp" aria-hidden="true">
          <span>CARE</span><span className="stamp-heart">♥</span><span>TOGETHER</span>
        </div>
      </section>

      <section className="status-section" id="setup">
        <div>
          <span className="section-kicker">DEVELOPMENT FOUNDATION</span>
          <h2>Live project status</h2>
          <p>The indicators below come from the running API. They are not sample operational data.</p>
        </div>
        <div className="status-cards" aria-live="polite">
          <StatusCard
            label="Express API"
            value={serviceStatus.loading ? "Checking…" : serviceStatus.api === "ok" ? "Online" : "Unavailable"}
            state={serviceStatus.loading ? "loading" : serviceStatus.api === "ok" ? "online" : "offline"}
          />
          <StatusCard
            label="MongoDB"
            value={serviceStatus.loading ? "Checking…" : databaseMessage}
            state={serviceStatus.loading ? "loading" : serviceStatus.database === "connected" ? "online" : "offline"}
          />
        </div>
      </section>
    </main>
  );
}

function StatusCard({ label, value, state }) {
  return (
    <article className="status-card">
      <span className={`status-indicator ${state}`} aria-hidden="true" />
      <div>
        <span className="status-label">{label}</span>
        <strong>{value}</strong>
      </div>
    </article>
  );
}

function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <svg viewBox="0 0 36 36" role="presentation">
        <path d="M18 31s-11-6.7-11-15.1A6.2 6.2 0 0 1 18 12a6.2 6.2 0 0 1 11 3.9C29 24.3 18 31 18 31Z" />
        <path d="M8.5 19h6l2.2-4.2 3.1 8 2.2-4h5.5" />
      </svg>
    </span>
  );
}

export default App;
