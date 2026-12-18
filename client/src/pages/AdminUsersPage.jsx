import { useCallback, useEffect, useState } from "react";
import { FormField, FormMessage, getErrorMessage } from "../components/FormControls.jsx";
import api from "../services/api.js";

function AdminUsersPage() {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [appliedFilters, setAppliedFilters] = useState({ query: "", status: "" });
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, totalItems: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ page: String(page), limit: "20" });
      if (appliedFilters.query) params.set("q", appliedFilters.query);
      if (appliedFilters.status) params.set("status", appliedFilters.status);
      const { data } = await api.get(`/admin/users?${params.toString()}`);
      setItems(data.items);
      setPagination(data.pagination);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not load user accounts."));
    } finally {
      setLoading(false);
    }
  }, [appliedFilters, page]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  function applyFilters(event) {
    event.preventDefault();
    setPage(1);
    setAppliedFilters({ query: query.trim(), status });
  }

  return (
    <main className="workspace-page admin-users-page">
      <div className="workspace-heading">
        <div>
          <span className="section-kicker">ADMINISTRATION</span>
          <h1>User accounts</h1>
          <p>View personal accounts without exposing authentication credentials.</p>
        </div>
      </div>
      <form className="filter-panel admin-users-filters" onSubmit={applyFilters}>
        <FormField id="userSearch" label="Search users">
          <input id="userSearch" value={query} onChange={(event) => setQuery(event.target.value)} maxLength={80} />
        </FormField>
        <FormField id="userStatus" label="Account status">
          <select id="userStatus" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">All accounts</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </FormField>
        <button className="button button-secondary filter-submit" type="submit">Apply filters</button>
      </form>
      <FormMessage>{error}</FormMessage>
      {loading ? (
        <div className="empty-panel">Loading user accounts…</div>
      ) : items.length === 0 ? (
        <div className="empty-panel"><strong>No users found</strong><span>Try changing the filters.</span></div>
      ) : (
        <div className="admin-organization-list">
          {items.map((user) => (
            <article className="admin-organization-card" key={user.id}>
              <div className="admin-organization-heading">
                <div>
                  <span className="section-kicker">USER ACCOUNT</span>
                  <h2>{user.fullName}</h2>
                </div>
                <span className={`request-status ${user.isActive ? "verified" : "rejected"}`}>
                  {user.isActive ? "active" : "inactive"}
                </span>
              </div>
              <dl className="admin-organization-facts">
                <div><dt>Email</dt><dd>{user.email}</dd></div>
                <div><dt>Account type</dt><dd>{user.role}</dd></div>
                <div><dt>Created</dt><dd>{new Date(user.createdAt).toLocaleDateString()}</dd></div>
                {user.isDemo && <div><dt>Data label</dt><dd>Fictional demo account</dd></div>}
              </dl>
            </article>
          ))}
        </div>
      )}
      {!loading && pagination.totalPages > 1 && (
        <div className="pagination">
          <button className="button button-secondary" type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</button>
          <span>Page {pagination.page} of {pagination.totalPages} · {pagination.totalItems} users</span>
          <button className="button button-secondary" type="button" disabled={page >= pagination.totalPages} onClick={() => setPage((current) => current + 1)}>Next</button>
        </div>
      )}
    </main>
  );
}

export default AdminUsersPage;
