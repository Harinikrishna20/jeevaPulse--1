import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import api from "../services/api.js";
import { FormMessage, getErrorMessage } from "../components/FormControls.jsx";
import { useAuth } from "../context/AuthContext.jsx";

const bloodGroups = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const components = [
  ["whole_blood", "Whole blood"],
  ["packed_red_blood_cells", "Packed red blood cells"],
  ["platelets", "Platelets"],
  ["plasma", "Plasma"],
];
const priorities = [
  ["standard", "Standard"],
  ["urgent", "Urgent"],
  ["emergency", "Emergency"],
];

function BloodRequestListPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const requestedBloodGroup = searchParams.get("bloodGroup");
  const initialBloodGroup = bloodGroups.includes(requestedBloodGroup) ? requestedBloodGroup : "";
  const [filterInputs, setFilterInputs] = useState(() => ({
    bloodGroup: initialBloodGroup,
    component: "",
    priority: "",
    city: "",
    hospitalName: "",
    status: "",
  }));
  const [filters, setFilters] = useState(() => ({
    bloodGroup: initialBloodGroup,
    component: "",
    priority: "",
    city: "",
    hospitalName: "",
    status: "",
  }));
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, totalItems: 0 });
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ page: String(page), limit: "20" });
    for (const [field, value] of Object.entries(filters)) {
      if (value) {
        params.set(field, value);
      }
    }
    try {
      const { data } = await api.get(`/blood-requests?${params.toString()}`);
      setItems(data.items);
      setPagination(data.pagination);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not load blood requests."));
    } finally {
      setLoading(false);
    }
  }, [page, filters]);

  useEffect(() => {
    const bloodGroup = bloodGroups.includes(requestedBloodGroup) ? requestedBloodGroup : "";
    setFilterInputs((current) => current.bloodGroup === bloodGroup ? current : { ...current, bloodGroup });
    setFilters((current) => current.bloodGroup === bloodGroup ? current : { ...current, bloodGroup });
    setPage((current) => current === 1 ? current : 1);
  }, [requestedBloodGroup]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  function applyFilters(event) {
    event.preventDefault();
    setPage(1);
    setFilters(filterInputs);
  }

  const canCreate = ["requester", "hospital"].includes(user.role);
  const canFilterStatus = ["requester", "hospital", "admin"].includes(user.role);

  return (
    <main className="workspace-page">
      <div className="workspace-heading">
        <div>
          <span className="section-kicker">
            {user.role === "donor" ? "FIND A REQUEST" : user.role === "volunteer" ? "VOLUNTEER SUPPORT" : "REQUEST TRACKING"}
          </span>
          <h1>{user.role === "donor" ? "Blood requests" : user.role === "volunteer" ? "Open requests" : "Your blood requests"}</h1>
          <p>
            {user.role === "donor"
              ? "Browse active requests. Group labels help you filter only; healthcare professionals confirm compatibility."
              : user.role === "volunteer"
                ? "Browse active requests and offer non-clinical coordination help. Volunteers are not dispatched and must not provide medical advice."
              : "Review request status and coordinate follow-up from your account."}
          </p>
        </div>
        {canCreate && <Link className="button button-primary" to="/requests/new">Create a request <span aria-hidden="true">+</span></Link>}
      </div>

      <form className="filter-panel" onSubmit={applyFilters}>
        <label className="form-field" htmlFor="filterBloodGroup">
          <span>Blood group</span>
          <select id="filterBloodGroup" value={filterInputs.bloodGroup} onChange={(event) => setFilterInputs({ ...filterInputs, bloodGroup: event.target.value })}>
            <option value="">All groups</option>
            {bloodGroups.map((group) => <option value={group} key={group}>{group}</option>)}
          </select>
        </label>
        <label className="form-field" htmlFor="filterComponent">
          <span>Component</span>
          <select id="filterComponent" value={filterInputs.component} onChange={(event) => setFilterInputs({ ...filterInputs, component: event.target.value })}>
            <option value="">All components</option>
            {components.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select>
        </label>
        <label className="form-field" htmlFor="filterPriority">
          <span>Priority</span>
          <select id="filterPriority" value={filterInputs.priority} onChange={(event) => setFilterInputs({ ...filterInputs, priority: event.target.value })}>
            <option value="">All priorities</option>
            {priorities.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select>
        </label>
        <label className="form-field" htmlFor="filterCity">
          <span>City</span>
          <input id="filterCity" value={filterInputs.city} onChange={(event) => setFilterInputs({ ...filterInputs, city: event.target.value })} maxLength={100} />
        </label>
        <label className="form-field" htmlFor="filterHospitalName">
          <span>Hospital / organization</span>
          <input id="filterHospitalName" value={filterInputs.hospitalName} onChange={(event) => setFilterInputs({ ...filterInputs, hospitalName: event.target.value })} maxLength={120} />
        </label>
        {canFilterStatus && (
          <label className="form-field" htmlFor="filterStatus">
            <span>Status</span>
            <select id="filterStatus" value={filterInputs.status} onChange={(event) => setFilterInputs({ ...filterInputs, status: event.target.value })}>
              <option value="">All statuses</option>
              <option value="open">Open</option>
              <option value="in_progress">In progress</option>
              <option value="fulfilled">Fulfilled</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </label>
        )}
        <button className="button button-secondary filter-submit" type="submit">Apply filters</button>
      </form>

      <FormMessage>{error}</FormMessage>
      {loading ? (
        <div className="empty-panel">Loading requests…</div>
      ) : items.length === 0 ? (
        <div className="empty-panel">
          <strong>No requests found</strong>
          <span>Try changing the filters or check again later.</span>
        </div>
      ) : (
        <div className="request-list">
          {items.map((item) => (
            <Link className="request-card" to={`/requests/${item.id}`} key={item.id}>
              <div className="request-card-group">
                <strong>{item.bloodGroup}</strong>
                <span>{item.quantity} unit{item.quantity === 1 ? "" : "s"}</span>
              </div>
              <div className="request-card-main">
                <strong>{item.hospitalName || "Hospital not specified"}</strong>
                {item.requesterName && <span>Requested by {item.requesterName}</span>}
                <span>{item.city} · {componentLabel(item.component)}</span>
                {item.isDemo && <span className="demo-record-badge">DEMO · Fictional request</span>}
              </div>
              <div className="request-card-meta">
                <span className={`priority-pill ${item.priority}`}>{item.priority}</span>
                <span className={`request-status ${item.status}`}>{formatStatus(item.status)}</span>
              </div>
              <span className="request-card-arrow" aria-hidden="true">→</span>
            </Link>
          ))}
        </div>
      )}

      {!loading && pagination.totalPages > 1 && (
        <div className="pagination">
          <button className="button button-secondary" type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</button>
          <span>Page {pagination.page} of {pagination.totalPages} · {pagination.totalItems} requests</span>
          <button className="button button-secondary" type="button" disabled={page >= pagination.totalPages} onClick={() => setPage((current) => current + 1)}>Next</button>
        </div>
      )}
    </main>
  );
}

function componentLabel(value) {
  return components.find(([key]) => key === value)?.[1] || value;
}

function formatStatus(value) {
  return value.replace("_", " ");
}

export default BloodRequestListPage;
