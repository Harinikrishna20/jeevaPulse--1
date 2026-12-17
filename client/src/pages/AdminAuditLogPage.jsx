import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../services/api.js";
import { FormMessage, getErrorMessage } from "../components/FormControls.jsx";

const actionOptions = [
  ["organization_verification", "Organization verification"],
  ["request_status_change", "Request status change"],
  ["request_priority_escalation", "Request priority escalation"],
];

const actionLabels = Object.fromEntries(actionOptions);

function AdminAuditLogPage() {
  const [action, setAction] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, totalItems: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ page: String(page), limit: "20" });
    if (action) {
      params.set("action", action);
    }

    try {
      const { data } = await api.get(`/admin/audit-log?${params.toString()}`);
      setItems(data.items);
      setPagination(data.pagination);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not load the administrator audit history."));
    } finally {
      setLoading(false);
    }
  }, [action, page]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  function changeAction(event) {
    setAction(event.target.value);
    setPage(1);
  }

  return (
    <main className="workspace-page">
      <div className="workspace-heading">
        <div>
          <span className="section-kicker">ADMINISTRATION · AUDIT</span>
          <h1>Administrator audit history</h1>
          <p>Review organization verification decisions and administrator changes to request status or priority.</p>
        </div>
      </div>

      <p className="forecast-method-note">
        Events are recorded after a change succeeds. Entries contain change values and resource IDs only, not patient references, escalation reasons, or free-form notes. This history begins when audit logging is deployed.
      </p>
      <FormMessage>{error}</FormMessage>

      <div className="filter-panel admin-organization-filters">
        <label className="form-field" htmlFor="auditAction">
          <span>Action</span>
          <select id="auditAction" value={action} onChange={changeAction}>
            <option value="">All actions</option>
            {actionOptions.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select>
        </label>
      </div>

      {loading ? (
        <div className="empty-panel">Loading audit history…</div>
      ) : items.length === 0 ? (
        <div className="empty-panel">
          <strong>No audit events found</strong>
          <span>Administrator actions will appear here after a logged change is made.</span>
        </div>
      ) : (
        <div className="admin-organization-list">
          {items.map((event) => (
            <article className="admin-organization-card" key={event.id}>
              <div className="admin-organization-heading">
                <div>
                  <span className="section-kicker">{actionLabels[event.action] || event.action}</span>
                  <h2>{changeDescription(event)}</h2>
                </div>
              </div>
              <dl className="admin-organization-facts">
                <div><dt>Administrator</dt><dd>{event.actor?.name || "Account unavailable"}</dd></div>
                <div><dt>Resource</dt><dd>{event.resourceType.replace("_", " ")} · {event.resourceId}</dd></div>
                <div><dt>Recorded</dt><dd>{new Date(event.createdAt).toLocaleString()}</dd></div>
                {event.resourceType === "blood_request" && (
                  <div><dt>Request</dt><dd><Link to={`/requests/${event.resourceId}`}>Open request</Link></dd></div>
                )}
              </dl>
            </article>
          ))}
        </div>
      )}

      {!loading && pagination.totalPages > 1 && (
        <div className="pagination">
          <button className="button button-secondary" type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</button>
          <span>Page {pagination.page} of {pagination.totalPages} · {pagination.totalItems} events</span>
          <button className="button button-secondary" type="button" disabled={page >= pagination.totalPages} onClick={() => setPage((current) => current + 1)}>Next</button>
        </div>
      )}
    </main>
  );
}

function changeDescription(event) {
  const from = event.fromValue || "unknown";
  if (event.action === "organization_verification") {
    return `Organization verification: ${from} → ${event.toValue}`;
  }
  if (event.action === "request_status_change") {
    return `Request status: ${from.replace("_", " ")} → ${event.toValue.replace("_", " ")}`;
  }
  return `Request priority: ${from} → ${event.toValue}`;
}

export default AdminAuditLogPage;
