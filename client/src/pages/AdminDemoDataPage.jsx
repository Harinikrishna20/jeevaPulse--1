import { useCallback, useEffect, useState } from "react";
import api from "../services/api.js";
import { FormMessage, getErrorMessage } from "../components/FormControls.jsx";

const countLabels = [
  ["demoDonors", "Fictional donors"],
  ["demoHospitals", "Fictional hospitals"],
  ["demoBloodBanks", "Fictional blood banks"],
  ["demoVolunteers", "Fictional volunteers"],
  ["donorProfiles", "Donor profiles"],
  ["bloodRequests", "Blood requests"],
  ["donorResponses", "Donor responses"],
  ["volunteerResponses", "Volunteer activities"],
  ["donationRecords", "Demo donation records"],
  ["bloodInventory", "Demo inventory batches"],
  ["inventoryTransactions", "Inventory updates"],
  ["notifications", "Demo notifications"],
  ["inventoryTransfers", "Inventory transfers"],
  ["adminAuditEvents", "Admin audit events"],
];

function AdminDemoDataPage() {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [managementEnabled, setManagementEnabled] = useState(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/admin/demo-data");
      setSummary(data);
      setManagementEnabled(true);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not load demo data status."));
      setManagementEnabled(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  async function generateDemoData() {
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const { data } = await api.post("/admin/demo-data/generate");
      setNotice("Fictional demo records are ready. Existing demo records were preserved.");
      setSummary((current) => current ? { ...current, counts: data.records } : current);
      await loadSummary();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not generate demo records."));
    } finally {
      setWorking(false);
    }
  }

  async function clearDemoData() {
    if (!window.confirm("Remove only records explicitly marked isDemo=true? Genuine records will not be deleted.")) {
      return;
    }
    setWorking(true);
    setError("");
    setNotice("");
    try {
      await api.delete("/admin/demo-data");
      setNotice("Only fictional demo records were removed.");
      await loadSummary();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not remove demo records."));
    } finally {
      setWorking(false);
    }
  }

  const totalDemoRecords = summary
    ? Object.entries(summary.counts)
      .filter(([key]) => !key.startsWith("demo"))
      .reduce((total, [_key, count]) => total + count, 0)
    : 0;

  return (
    <main className="workspace-page">
      <div className="workspace-heading">
        <div>
          <span className="section-kicker">ADMINISTRATION · DEMONSTRATION</span>
          <h1>Demo data management</h1>
          <p>Generate linked fictional accounts and activity for interface demonstrations. This never represents actual people, donations, emergencies, or available blood.</p>
        </div>
      </div>

      <div className="verification-note">
        <strong>Demo Data – Fictional Records</strong>
        <p>All seeded records are tagged `isDemo: true`, use reserved example.com email addresses and obviously fictional phone numbers, and cover a rolling seven-day period. Demo donation records are not proof of real donations. Demo inventory is not real stock.</p>
      </div>
      <FormMessage>{error}</FormMessage>
      <FormMessage success>{notice}</FormMessage>

      <section className="admin-organization-card">
        <div className="admin-organization-heading">
          <div>
            <span className="section-kicker">DATABASE-BACKED RECORDS</span>
            <h2>{loading ? "Loading demo records…" : `${totalDemoRecords} tagged demo records`}</h2>
          </div>
        </div>
        {summary && (
          <>
            <dl className="admin-organization-facts">
              {countLabels.map(([key, label]) => (
                <div key={key}><dt>{label}</dt><dd>{summary.counts[key] || 0}</dd></div>
              ))}
            </dl>
            <p className="form-hint">
              Account creation range: {summary.dateRange
                ? `${new Date(summary.dateRange.start).toLocaleString()} – ${new Date(summary.dateRange.end).toLocaleString()}`
                : "No demo accounts currently exist"}
            </p>
          </>
        )}
        <div className="admin-organization-actions">
          <button className="button button-primary" type="button" disabled={working || loading || managementEnabled === false} onClick={generateDemoData}>
            {working ? "Working…" : "Generate demo records"}
          </button>
          <button className="button button-secondary" type="button" disabled={working || loading || managementEnabled === false || totalDemoRecords === 0} onClick={clearDemoData}>
            Clear demo records
          </button>
          <button className="button button-secondary" type="button" disabled={working || loading} onClick={loadSummary}>
            Refresh counts
          </button>
        </div>
        <p className="form-hint">Generation requires `DEMO_DATA_ENABLED=true`, an exact `DEMO_DATABASE_NAME` match, and `DEMO_ACCOUNT_PASSWORD` configured outside production. Re-running generation is idempotent. Clear removes only records explicitly marked as demo.</p>
      </section>
    </main>
  );
}

export default AdminDemoDataPage;
