import { useCallback, useEffect, useState } from "react";
import api from "../services/api.js";
import { FormMessage, getErrorMessage } from "../components/FormControls.jsx";

function AdminOrganizationsPage() {
  const [status, setStatus] = useState("pending");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 0, totalItems: 0 });
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [warning, setWarning] = useState("");

  const loadOrganizations = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get(`/admin/organizations?status=${status}&page=${page}&limit=20`);
      setItems(data.items);
      setPagination(data.pagination);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not load organization accounts."));
    } finally {
      setLoading(false);
    }
  }, [page, status]);

  useEffect(() => {
    loadOrganizations();
  }, [loadOrganizations]);

  async function updateVerification(organization, verificationStatus) {
    const confirmation = verificationStatus === "verified"
      ? `Verify ${organization.organizationName}? Confirm the organization's identity and credentials using trusted sources outside JeevaPulse.`
      : `Reject ${organization.organizationName}'s verification request?`;
    if (!window.confirm(confirmation)) {
      return;
    }

    setError("");
    setMessage("");
    setWarning("");
    setWorking(organization.id);
    try {
      const { data } = await api.patch(`/admin/organizations/${organization.id}/verification`, {
        verificationStatus,
      });
      const responseWarnings = [data.notificationWarning, data.auditWarning].filter(Boolean);
      if (responseWarnings.length > 0) {
        setWarning(responseWarnings.join(" "));
      } else {
        setMessage(`${organization.organizationName} was marked ${verificationStatus}.`);
      }
      await loadOrganizations();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not update organization verification."));
    } finally {
      setWorking("");
    }
  }

  function changeStatus(event) {
    setStatus(event.target.value);
    setPage(1);
    setMessage("");
    setWarning("");
  }

  return (
    <main className="workspace-page">
      <div className="workspace-heading">
        <div>
          <span className="section-kicker">ADMINISTRATION</span>
          <h1>Organization review</h1>
          <p>Review hospital and blood-bank accounts. Verify identity and credentials using trusted sources before granting access.</p>
        </div>
      </div>

      <FormMessage>{error}</FormMessage>
      <FormMessage success>{message}</FormMessage>
      <FormMessage>{warning}</FormMessage>

      <div className="filter-panel admin-organization-filters">
        <label className="form-field" htmlFor="organizationStatus">
          <span>Verification status</span>
          <select id="organizationStatus" value={status} onChange={changeStatus}>
            <option value="pending">Pending</option>
            <option value="verified">Verified</option>
            <option value="rejected">Rejected</option>
          </select>
        </label>
      </div>

      {loading ? (
        <div className="empty-panel">Loading organizations…</div>
      ) : items.length === 0 ? (
        <div className="empty-panel">
          <strong>No {status} organization accounts</strong>
          <span>{status === "pending" ? "New hospital and blood-bank applications will appear here." : "No organization accounts match this status."}</span>
        </div>
      ) : (
        <div className="admin-organization-list">
          {items.map((organization) => (
            <article className="admin-organization-card" key={organization.id}>
              <div className="admin-organization-heading">
                <div>
                  <span className="section-kicker">{organization.role.replace("_", " ")}</span>
                  {organization.isDemo && <span className="demo-record-badge">DEMO · FICTIONAL ORGANIZATION</span>}
                  <h2>{organization.organizationName}</h2>
                </div>
                <span className={`request-status ${organization.verificationStatus}`}>
                  {organization.verificationStatus}
                </span>
              </div>
              <dl className="admin-organization-facts">
                <div><dt>Email</dt><dd>{organization.email}</dd></div>
                <div><dt>Phone</dt><dd>{organization.phone || "Not provided"}</dd></div>
                <div><dt>City</dt><dd>{organization.city || "Not provided"}</dd></div>
                <div><dt>Account created</dt><dd>{new Date(organization.createdAt).toLocaleDateString()}</dd></div>
                <div><dt>Account state</dt><dd>{organization.isActive ? "Active" : "Inactive"}</dd></div>
              </dl>
              {organization.verificationStatus === "pending" && (
                <div className="admin-organization-actions">
                  <button
                    className="button button-primary"
                    type="button"
                    disabled={Boolean(working)}
                    onClick={() => updateVerification(organization, "verified")}
                  >
                    {working === organization.id ? "Saving…" : "Verify organization"}
                  </button>
                  <button
                    className="button button-secondary"
                    type="button"
                    disabled={Boolean(working)}
                    onClick={() => updateVerification(organization, "rejected")}
                  >
                    Reject
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {!loading && pagination.totalPages > 1 && (
        <div className="pagination">
          <button className="button button-secondary" type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</button>
          <span>Page {pagination.page} of {pagination.totalPages} · {pagination.totalItems} organizations</span>
          <button className="button button-secondary" type="button" disabled={page >= pagination.totalPages} onClick={() => setPage((current) => current + 1)}>Next</button>
        </div>
      )}
    </main>
  );
}

export default AdminOrganizationsPage;
