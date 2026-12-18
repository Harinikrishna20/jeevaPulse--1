import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FormMessage, getErrorMessage } from "../components/FormControls.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import api from "../services/api.js";

const adminSections = [
  {
    to: "/admin/ai",
    title: "AI Intelligence",
    description: "Review hospital documents, request signals, risk alerts, and evidence-based platform insights.",
    label: "Open AI Intelligence",
  },
  {
    to: "/admin/users",
    title: "User accounts",
    description: "View active and inactive personal accounts.",
    label: "View users",
  },
  {
    to: "/admin/hospitals",
    title: "Hospitals",
    description: "Register hospital accounts, manage access, and review directory listings.",
    label: "Manage hospitals",
  },
  {
    to: "/admin/organizations",
    title: "Organization review",
    description: "Review existing hospital and blood-bank organization accounts.",
    label: "Review organizations",
  },
  {
    to: "/requests",
    title: "Blood requests",
    description: "Review requests and their donor responses.",
    label: "View requests",
  },
  {
    to: "/admin/audit-log",
    title: "System activity",
    description: "Review recorded administrative actions.",
    label: "View audit history",
  },
  {
    to: "/admin/analytics",
    title: "Analytics",
    description: "View platform activity and operational summaries.",
    label: "View analytics",
  },
  {
    to: "/admin/demand-forecast",
    title: "Demand outlook",
    description: "Review the statistical blood-request demand baseline.",
    label: "View outlook",
  },
];

const requiredMetricKeys = [
  "registeredUsers",
  "registeredHospitals",
  "pendingHospitals",
  "bloodRequests",
  "activeDonorProfiles",
  "pendingRequests",
  "inventoryBatches",
];

function AdminDashboardPage() {
  const { user } = useAuth();
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadOverview = useCallback(async () => {
    setError("");
    try {
      const { data } = await api.get("/admin/ai/overview");
      if (!data?.metrics || requiredMetricKeys.some((key) => !Number.isFinite(data.metrics[key]))) {
        setOverview(null);
        setError("The running API is out of date and did not return all live database counts. Restart the backend, then refresh.");
        return;
      }
      setOverview(data);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not load live dashboard statistics."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
    const refreshInterval = window.setInterval(loadOverview, 30000);
    return () => window.clearInterval(refreshInterval);
  }, [loadOverview]);

  const metrics = overview?.metrics || {};
  const metricCards = [
    ["Registered users", metrics.registeredUsers],
    ["Registered hospitals", metrics.registeredHospitals],
    ["Pending hospital verification", metrics.pendingHospitals],
    ["Blood requests", metrics.bloodRequests],
    ["Active donor profiles", metrics.activeDonorProfiles],
    ["Pending requests", metrics.pendingRequests],
    ["Actual inventory batches", metrics.inventoryBatches],
  ];

  return (
    <main className="workspace-page admin-dashboard-page">
      <div className="workspace-heading">
        <div>
          <span className="section-kicker">ADMINISTRATION</span>
          <h1>{user?.fullName ? `Welcome, ${user.fullName}` : "Admin dashboard"}</h1>
          <p>Manage accounts, hospitals, requests, and system activity using live MongoDB records.</p>
        </div>
        <button className="button button-secondary" type="button" onClick={loadOverview} disabled={loading}>
          {loading ? "Loading…" : "Refresh statistics"}
        </button>
      </div>
      <FormMessage>{error}</FormMessage>
      <section className="admin-dashboard-metrics" aria-label="Live platform statistics">
        {metricCards.map(([label, value]) => (
          <article className="admin-dashboard-metric" key={label}>
            <span>{label}</span>
            <strong>{value === undefined ? "—" : value.toLocaleString()}</strong>
          </article>
        ))}
      </section>
      <div className="admin-dashboard-grid">
        {adminSections.map((section) => (
          <article className="admin-dashboard-card" key={section.to}>
            <div>
              <span className="section-kicker">ADMIN TOOL</span>
              <h2>{section.title}</h2>
              <p>{section.description}</p>
            </div>
            <Link to={section.to}>{section.label}<span aria-hidden="true"> →</span></Link>
          </article>
        ))}
      </div>
    </main>
  );
}

export default AdminDashboardPage;
