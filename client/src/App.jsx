import { useEffect, useState } from "react";
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { FormMessage, FormPage } from "./components/FormControls.jsx";
import { useAuth } from "./context/AuthContext.jsx";
import api from "./services/api.js";
import HomePage from "./pages/HomePage.jsx";
import HospitalStaffPage from "./pages/HospitalStaffPage.jsx";
import AdminDemandForecastPage from "./pages/AdminDemandForecastPage.jsx";
import AdminAuditLogPage from "./pages/AdminAuditLogPage.jsx";
import AdminDemoDataPage from "./pages/AdminDemoDataPage.jsx";
import AdminAnalyticsPage from "./pages/AdminAnalyticsPage.jsx";
import AdminOrganizationsPage from "./pages/AdminOrganizationsPage.jsx";
import AdminHospitalsPage from "./pages/AdminHospitalsPage.jsx";
import AdminAIIntelligencePage from "./pages/AdminAIIntelligencePage.jsx";
import AdminDashboardPage from "./pages/AdminDashboardPage.jsx";
import AdminUsersPage from "./pages/AdminUsersPage.jsx";
import DashboardPage from "./pages/DashboardPage.jsx";
import CompleteProfilePage from "./pages/CompleteProfilePage.jsx";
import DonationCertificatePage from "./pages/DonationCertificatePage.jsx";
import DonationsPage from "./pages/DonationsPage.jsx";
import ForgotPasswordPage from "./pages/ForgotPasswordPage.jsx";
import InventoryPage from "./pages/InventoryPage.jsx";
import { HospitalDetailsPage, HospitalsDirectoryPage } from "./pages/HospitalsPage.jsx";
import NotificationsPage from "./pages/NotificationsPage.jsx";
import TransfersPage from "./pages/TransfersPage.jsx";
import VerifyEmailNotificationsPage from "./pages/VerifyEmailNotificationsPage.jsx";
import VolunteerOffersPage from "./pages/VolunteerOffersPage.jsx";
import BloodRequestCreatePage from "./pages/BloodRequestCreatePage.jsx";
import GuestBloodRequestPage from "./pages/GuestBloodRequestPage.jsx";
import GuestRequestTrackingPage from "./pages/GuestRequestTrackingPage.jsx";
import BloodRequestDetailPage from "./pages/BloodRequestDetailPage.jsx";
import BloodRequestListPage from "./pages/BloodRequestListPage.jsx";
import DonorSearchPage from "./pages/DonorSearchPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import DonorProfilePage from "./pages/DonorProfilePage.jsx";
import MyResponsesPage from "./pages/MyResponsesPage.jsx";
import ProfilePage from "./pages/ProfilePage.jsx";
import RegisterPage from "./pages/RegisterPage.jsx";
import ResetPasswordPage from "./pages/ResetPasswordPage.jsx";

function App() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const isHome = location.pathname === "/";
  const donorActionPath = getDonorActionPath(user);
  const canUseCommonWorkflows = user && ["user", "donor", "requester", "volunteer"].includes(user.role);
  const [logoutMessage, setLogoutMessage] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname, location.search]);

  async function handleLogout() {
    setLogoutMessage("");
    try {
      await logout();
    } catch {
      setLogoutMessage("Signed out on this device. The server could not revoke the token; it expires within 12 hours.");
    }
  }

  return (
    <div className={`app-shell${isHome ? " jp-app-shell" : ""}`}>
      <header className={`topbar${isHome ? " jp-site-header" : ""}`}>
        <Link className="brand" to="/" aria-label="JeevaPulse home">
          <BrandMark />
          <span>Jeeva<span className="brand-accent">Pulse</span></span>
        </Link>
        <button
          className={isHome ? "jp-menu-toggle" : "ui-menu-toggle"}
          type="button"
          aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={mobileMenuOpen}
          aria-controls="main-navigation"
          onClick={() => setMobileMenuOpen((open) => !open)}
        >
          <span />
          <span />
          <span />
        </button>
        <nav
          className={`top-nav${isHome ? " jp-site-nav" : " ui-mobile-nav"}${mobileMenuOpen ? " is-open" : ""}`}
          id="main-navigation"
          aria-label="Main navigation"
        >
          <Link to="/">Home</Link>
          {isHome && !user && (
            <>
              <Link to={user ? "/donor-profile" : "/register"}>Donate blood</Link>
              <Link to={canUseCommonWorkflows ? "/requests/new" : donorActionPath}>Find donors</Link>
              <Link to="/requests">Blood requests</Link>
              <Link to="/hospitals">Hospitals</Link>
              <Link to="/#about">About us</Link>
            </>
          )}
          {user ? (
            <>
              {canUseCommonWorkflows && <Link to="/dashboard">Dashboard</Link>}
              {user.role === "admin" && <Link to="/admin/dashboard">Admin dashboard</Link>}
              {canUseCommonWorkflows && (
                <>
                  <Link to="/donor-profile">Donate blood</Link>
                  <Link to="/requests/new">Request blood</Link>
                  <Link to="/requests">Find blood requests</Link>
                  <Link to="/dashboard#activities">My activities</Link>
                </>
              )}
              {canUseCommonWorkflows && <Link to="/hospitals">Hospital directory</Link>}
              {user.hospitalStaff && <Link to="/hospital-staff">Hospital portal</Link>}
              <NotificationNavLink />
              {(canUseCommonWorkflows
                || (["hospital", "blood_bank"].includes(user.role) && user.verificationStatus === "verified"))
                && <Link to="/donations">{canUseCommonWorkflows ? "My donations" : "Donations"}</Link>}
              {((!canUseCommonWorkflows && ["user", "donor", "volunteer", "requester", "admin"].includes(user.role))
                || (user.role === "hospital" && user.verificationStatus === "verified"))
                && <Link to="/requests">Requests</Link>}
              {user.role === "volunteer" && <Link to="/volunteer-offers">My offers</Link>}
              {user.role === "admin" && <Link to="/admin/organizations">Organization review</Link>}
              {user.role === "admin" && <Link to="/admin/hospitals">Hospital review</Link>}
              {user.role === "admin" && <Link to="/admin/ai">AI Intelligence</Link>}
              {user.role === "admin" && <Link to="/admin/users">User accounts</Link>}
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
              {typeof user.fullName === "string" && user.fullName.trim() && (
                <span className="nav-account-name">{user.fullName}</span>
              )}
              <Link to="/profile">My profile</Link>
              <button className="nav-logout" type="button" onClick={handleLogout}>Log out</button>
            </>
          ) : (
            <>
              <Link className={isHome ? "jp-nav-login" : ""} to="/login">Sign in</Link>
              <Link className="nav-cta" to="/register">
                Create account <span aria-hidden="true">↗</span>
              </Link>
            </>
          )}
          <Link className={isHome ? "jp-nav-emergency" : "nav-cta"} to="/requests/quick">
            Emergency request <span aria-hidden="true">↗</span>
          </Link>
        </nav>
      </header>
      {logoutMessage && <div className="logout-notice" role="status">{logoutMessage}</div>}

      <Routes>
        <Route path="/" element={<HomePage requestDestination={donorActionPath} userRole={user?.role} />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/complete-profile" element={<ProtectedRoute roles={["user", "donor", "requester", "volunteer"]}><CompleteProfilePage /></ProtectedRoute>} />
        <Route path="/requests/quick" element={<GuestBloodRequestPage />} />
        <Route path="/requests/track" element={<GuestRequestTrackingPage />} />
        <Route path="/hospitals" element={<HospitalsDirectoryPage />} />
        <Route path="/hospitals/:id" element={<HospitalDetailsPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/verify-email-notifications" element={<VerifyEmailNotificationsPage />} />
        <Route
          path="/dashboard"
          element={<ProtectedRoute roles={["user", "donor", "requester", "volunteer"]}><DashboardPage /></ProtectedRoute>}
        />
        <Route path="/hospital-staff" element={<ProtectedRoute roles={["hospital", "blood_bank"]}><HospitalStaffPage /></ProtectedRoute>} />
        <Route path="/admin/dashboard" element={<ProtectedRoute roles={["admin"]}><AdminDashboardPage /></ProtectedRoute>} />
        <Route path="/admin/users" element={<ProtectedRoute roles={["admin"]}><AdminUsersPage /></ProtectedRoute>} />
        <Route path="/admin/hospitals" element={<ProtectedRoute roles={["admin"]}><AdminHospitalsPage /></ProtectedRoute>} />
        <Route path="/admin/ai" element={<ProtectedRoute roles={["admin"]}><AdminAIIntelligencePage /></ProtectedRoute>} />
        <Route path="/admin/organizations" element={<ProtectedRoute roles={["admin"]}><AdminOrganizationsPage /></ProtectedRoute>} />
        <Route path="/admin/demand-forecast" element={<ProtectedRoute roles={["admin"]}><AdminDemandForecastPage /></ProtectedRoute>} />
        <Route path="/admin/audit-log" element={<ProtectedRoute roles={["admin"]}><AdminAuditLogPage /></ProtectedRoute>} />
        <Route path="/admin/demo-data" element={<ProtectedRoute roles={["admin"]}><AdminDemoDataPage /></ProtectedRoute>} />
        <Route path="/admin/analytics" element={<ProtectedRoute roles={["admin"]}><AdminAnalyticsPage /></ProtectedRoute>} />
        <Route path="/donations" element={<ProtectedRoute roles={["user", "donor", "hospital", "blood_bank"]}><DonationsPage /></ProtectedRoute>} />
        <Route path="/donations/:id/certificate" element={<ProtectedRoute roles={["user", "donor"]}><DonationCertificatePage /></ProtectedRoute>} />
        <Route path="/notifications" element={<ProtectedRoute><NotificationsPage /></ProtectedRoute>} />
        <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
        <Route path="/requests" element={<ProtectedRoute roles={["user", "donor", "volunteer", "requester", "hospital", "admin"]}><BloodRequestListPage /></ProtectedRoute>} />
        <Route path="/requests/new" element={<ProtectedRoute roles={["user", "requester", "hospital"]}><BloodRequestCreatePage /></ProtectedRoute>} />
        <Route path="/requests/:id/donors" element={<ProtectedRoute roles={["user", "donor", "requester"]}><DonorSearchPage /></ProtectedRoute>} />
        <Route path="/requests/:id" element={<ProtectedRoute roles={["user", "donor", "volunteer", "requester", "hospital", "admin"]}><BloodRequestDetailPage /></ProtectedRoute>} />
        <Route path="/volunteer-offers" element={<ProtectedRoute roles={["volunteer"]}><VolunteerOffersPage /></ProtectedRoute>} />
        <Route path="/donor-profile" element={<ProtectedRoute roles={["user", "donor"]}><DonorProfilePage /></ProtectedRoute>} />
        <Route path="/my-responses" element={<ProtectedRoute roles={["user", "donor"]}><MyResponsesPage /></ProtectedRoute>} />
        <Route path="/inventory" element={<ProtectedRoute roles={["hospital", "blood_bank", "admin"]}><InventoryPage /></ProtectedRoute>} />
        <Route path="/transfers" element={<ProtectedRoute roles={["hospital", "blood_bank"]}><TransfersPage /></ProtectedRoute>} />
        <Route path="*" element={<FormPage eyebrow="NOT FOUND" title="This page isn't here" description="The link may be incorrect or the page may have moved." footer={<Link to="/">Return home</Link>} />} />
      </Routes>

      {isHome ? (
        <footer className="jp-home-footer">
          <div className="jp-footer-main">
            <div className="jp-footer-brand-block">
              <Link className="brand footer-brand" to="/">
                <BrandMark />
                <span>Jeeva<span className="brand-accent">Pulse</span></span>
              </Link>
              <p>A shared space for responsible blood coordination—built around care, trust, and community.</p>
            </div>
            <div className="jp-footer-column">
              <h2>Explore</h2>
              <Link to="/#mission">Our mission</Link>
              <Link to="/#donor-network">Donor network</Link>
              <Link to="/hospitals">Hospital directory</Link>
              <Link to="/#about">How it works</Link>
            </div>
            <div className="jp-footer-column">
              <h2>Get involved</h2>
              <Link to="/register">Create an account</Link>
              <Link to="/requests">Blood requests</Link>
              <Link to="/requests/quick">Request blood</Link>
              <Link to="/login">Sign in</Link>
            </div>
            <p className="jp-footer-disclaimer">
              JeevaPulse supports coordination only. Healthcare professionals make all clinical decisions.
            </p>
          </div>
          <div className="jp-footer-bottom">
            <span>Made with care. Driven by humanity. Powered by JeevaPulse.</span>
            <span>One Donation. One Connection. One More Life.</span>
          </div>
        </footer>
      ) : (
        <footer className="footer">
          <Link className="brand footer-brand" to="/">
            <BrandMark />
            <span>Jeeva<span className="brand-accent">Pulse</span></span>
          </Link>
          <p>Built around care, trust and community.</p>
          <span className="footer-legal">Healthcare professionals make all clinical decisions.</span>
        </footer>
      )}
    </div>
  );
}

function getDonorActionPath(user) {
  if (!user) {
    return "/requests/quick";
  }
  if (["user", "donor", "requester", "volunteer"].includes(user.role)
    || (user.role === "hospital" && user.verificationStatus === "verified")) {
    return "/requests/new";
  }
  if (user.role === "admin") {
    return "/requests";
  }
  return "/dashboard";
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
  if (user.role === "user" && !user.dateOfBirth && location.pathname !== "/complete-profile") {
    return <Navigate to="/complete-profile" replace state={{ returnTo: location }} />;
  }
  const roleDenied = roles && !roles.includes(user.role);
  const commonUserAccess = ["user", "donor", "requester", "volunteer"].includes(user.role)
    && roles?.some((role) => ["user", "donor", "requester"].includes(role));
  const verificationRequired = roles
    && ["hospital", "blood_bank"].includes(user.role)
    && roles.includes(user.role)
    && user.verificationStatus !== "verified";
  if ((roleDenied && !commonUserAccess) || verificationRequired) {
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
