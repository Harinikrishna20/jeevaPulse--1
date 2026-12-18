import { useCallback, useEffect, useState } from "react";
import api from "../services/api.js";
import { FormField, FormMessage, getErrorMessage } from "../components/FormControls.jsx";
import { useAuth } from "../context/AuthContext.jsx";

const bloodGroups = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const components = [
  ["whole_blood", "Whole blood"],
  ["packed_red_blood_cells", "Packed red blood cells"],
  ["platelets", "Platelets"],
  ["plasma", "Plasma"],
];

function InventoryPage() {
  const { user } = useAuth();
  const canManage = ["hospital", "blood_bank"].includes(user.role);
  const [filterInputs, setFilterInputs] = useState({ bloodGroup: "", component: "" });
  const [filters, setFilters] = useState({ bloodGroup: "", component: "" });
  const [items, setItems] = useState([]);
  const [alerts, setAlerts] = useState(null);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, totalItems: 0 });
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [importCsvText, setImportCsvText] = useState("");
  const [importFileName, setImportFileName] = useState("");
  const [importPreview, setImportPreview] = useState(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importInputKey, setImportInputKey] = useState(0);

  const loadInventory = useCallback(async (showLoading = true) => {
    if (showLoading) {
      setLoading(true);
    }
    setError("");
    const params = new URLSearchParams({ page: String(page), limit: "25" });
    for (const [field, value] of Object.entries(filters)) {
      if (value) {
        params.set(field, value);
      }
    }

    try {
      const [inventoryResponse, alertsResponse] = await Promise.all([
        api.get(`/inventory?${params.toString()}`),
        api.get(`/inventory/alerts?${params.toString()}`),
      ]);
      setItems(inventoryResponse.data.items);
      setPagination(inventoryResponse.data.pagination);
      setAlerts(alertsResponse.data);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not load blood inventory."));
    } finally {
      if (showLoading) {
        setLoading(false);
      }
    }
  }, [page, filters]);

  useEffect(() => {
    loadInventory();
  }, [loadInventory]);

  function applyFilters(event) {
    event.preventDefault();
    setPage(1);
    setFilters(filterInputs);
  }

  async function downloadInventoryCsv() {
    setError("");
    setNotice("");
    setDownloading(true);
    const params = new URLSearchParams(filters);
    try {
      const { data } = await api.get(`/inventory/export?${params.toString()}`);
      const downloadUrl = window.URL.createObjectURL(new Blob([data], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = "jeevapulse-inventory.csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(downloadUrl);
      setNotice("Filtered inventory CSV downloaded.");
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not export inventory."));
    } finally {
      setDownloading(false);
    }
  }

  async function previewInventoryImport(event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) {
      return;
    }
    input.value = "";

    setError("");
    setNotice("");
    setImportPreview(null);
    setImportCsvText("");
    if (file.size > 256 * 1024) {
      setError("CSV file must be no larger than 256 KB.");
      return;
    }

    setImportBusy(true);
    try {
      const csvText = await file.text();
      const { data } = await api.post("/inventory/import/preview", csvText, {
        headers: { "Content-Type": "text/csv" },
      });
      setImportCsvText(csvText);
      setImportFileName(file.name);
      setImportPreview(data);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not preview this inventory CSV."));
    } finally {
      setImportBusy(false);
    }
  }

  async function importPreviewedInventory() {
    if (!importPreview || importPreview.errors.length > 0 || importPreview.batches.length === 0) {
      return;
    }
    setError("");
    setNotice("");
    setImportBusy(true);
    try {
      const { data } = await api.post("/inventory/import", importCsvText, {
        headers: { "Content-Type": "text/csv" },
      });
      setNotice(`Imported ${data.createdCount} inventory batch${data.createdCount === 1 ? "" : "es"}.`);
      setImportPreview(null);
      setImportCsvText("");
      setImportFileName("");
      setImportInputKey((current) => current + 1);
      await loadInventory(false);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not import inventory batches."));
    } finally {
      setImportBusy(false);
    }
  }

  function downloadImportTemplate() {
    const template = "Batch ID,Blood group,Component,Collection date,Expiry date,Units received\r\n";
    const downloadUrl = window.URL.createObjectURL(new Blob([template], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = "jeevapulse-inventory-import-template.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(downloadUrl);
  }

  async function addBatch(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setError("");
    setNotice("");
    const form = new FormData(event.currentTarget);
    const data = {
      batchId: form.get("batchId").trim(),
      bloodGroup: form.get("bloodGroup"),
      component: form.get("component"),
      collectionDate: `${form.get("collectionDate")}T00:00:00.000Z`,
      expiryDate: `${form.get("expiryDate")}T00:00:00.000Z`,
      quantity: Number(form.get("quantity")),
    };

    try {
      await api.post("/inventory", data);
      formElement.reset();
      setNotice("Inventory batch recorded.");
      await loadInventory(false);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not add this inventory batch."));
    }
  }

  return (
    <main className="workspace-page">
      <div className="workspace-heading">
        <div>
          <span className="section-kicker">VERIFIED ORGANIZATION INVENTORY</span>
          <h1>Blood inventory</h1>
          <p>
            {canManage
              ? "Manage batches and movements for your organization. Expired stock cannot be reserved or issued."
              : "Read-only inventory overview based on records entered by verified organizations."}
          </p>
        </div>
        <button className="button button-secondary" type="button" disabled={downloading} onClick={downloadInventoryCsv}>
          {downloading ? "Preparing CSV…" : "Download CSV"}
        </button>
      </div>

      <FormMessage>{error}</FormMessage>
      <FormMessage success>{notice}</FormMessage>

      {canManage && (
        <details className="inventory-add-panel">
          <summary>Add inventory batch</summary>
          <form className="inventory-add-form" onSubmit={addBatch}>
            <FormField id="batchId" label="Batch identifier" required>
              <input id="batchId" name="batchId" type="text" minLength="2" maxLength="80" required />
            </FormField>
            <FormField id="batchBloodGroup" label="Blood group" required>
              <select id="batchBloodGroup" name="bloodGroup" defaultValue="" required>
                <option value="" disabled>Select group</option>
                {bloodGroups.map((group) => <option value={group} key={group}>{group}</option>)}
              </select>
            </FormField>
            <FormField id="batchComponent" label="Component" required>
              <select id="batchComponent" name="component" defaultValue="" required>
                <option value="" disabled>Select component</option>
                {components.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
              </select>
            </FormField>
            <FormField id="collectionDate" label="Collection date" required>
              <input id="collectionDate" name="collectionDate" type="date" max={new Date().toISOString().slice(0, 10)} required />
            </FormField>
            <FormField id="expiryDate" label="Expiry date" required>
              <input id="expiryDate" name="expiryDate" type="date" min={new Date(Date.now() + 86400000).toISOString().slice(0, 10)} required />
            </FormField>
            <FormField id="batchQuantity" label="Units received" type="number" required>
              <input id="batchQuantity" name="quantity" type="number" min="1" max="10000" step="1" required />
            </FormField>
            <p className="form-hint inventory-form-note">Only record verified stock. Batch dates and identifiers should match your organization's source records.</p>
            <button className="button button-primary" type="submit">Record batch</button>
          </form>
        </details>
      )}

      {canManage && (
        <details className="inventory-add-panel">
          <summary>Import inventory from CSV</summary>
          <div className="inventory-add-form">
            <p className="form-hint inventory-form-note">
              Use the six-column template below; inventory report exports are not import templates. Preview checks each row and duplicate batch IDs before saving. Confirmation imports all rows together or saves none, with a 100-batch limit.
            </p>
            <button className="button button-secondary" type="button" onClick={downloadImportTemplate}>
              Download import template
            </button>
            <label className="form-field" htmlFor="inventoryCsvFile">
              <span>CSV file</span>
              <input
                key={importInputKey}
                id="inventoryCsvFile"
                type="file"
                accept=".csv,text/csv"
                disabled={importBusy}
                onChange={previewInventoryImport}
              />
            </label>
            {importBusy && <p className="form-hint">Checking inventory CSV…</p>}
            {importPreview && (
              <section className="inventory-import-preview" aria-label="Inventory import preview">
                <strong>{importFileName}: {importPreview.batches.length} valid batch row(s)</strong>
                {importPreview.errors.length > 0 && (
                  <div className="alert-items" role="alert">
                    {importPreview.errors.map((item, index) => (
                      <p className="alert-item" key={`${item.row}-${index}`}>Row {item.row}: {item.message}</p>
                    ))}
                  </div>
                )}
                {importPreview.batches.length > 0 && (
                  <div className="alert-items">
                    {importPreview.batches.slice(0, 5).map((batch) => (
                      <p className="alert-item" key={`${batch.row}-${batch.batchId}`}>
                        Row {batch.row}: {batch.batchId} · {batch.bloodGroup} {componentLabel(batch.component)} · {batch.quantity} units · collected {new Date(batch.collectionDate).toLocaleDateString()} · expires {new Date(batch.expiryDate).toLocaleDateString()}
                      </p>
                    ))}
                    {importPreview.batches.length > 5 && (
                      <p className="form-hint">Showing 5 of {importPreview.batches.length} valid rows.</p>
                    )}
                  </div>
                )}
                {importPreview.errors.length === 0 && (
                  <button
                    className="button button-primary"
                    type="button"
                    disabled={importBusy}
                    onClick={importPreviewedInventory}
                  >
                    {importBusy ? "Importing…" : `Import ${importPreview.batches.length} batch${importPreview.batches.length === 1 ? "" : "es"}`}
                  </button>
                )}
              </section>
            )}
          </div>
        </details>
      )}

      {alerts && (
        <section className="inventory-alerts" aria-label="Inventory alerts">
          <div className="inventory-alert-heading">
            <div>
              <span className="section-kicker">INVENTORY ALERTS</span>
              <p>Near-expiry window: {alerts.thresholds.expiryAlertDays} days · Low stock threshold: {alerts.thresholds.lowStockUnits} units</p>
            </div>
          </div>
          <div className="alert-count-grid">
            <AlertCount label="Near expiry" count={alerts.nearExpiry.length} tone="warning" />
            <AlertCount label="Expired stock" count={alerts.expired.length} tone="danger" />
            <AlertCount label="Low group/component totals" count={alerts.lowStock.length} tone="neutral" />
          </div>
          {(alerts.expired.length > 0 || alerts.nearExpiry.length > 0) && (
            <div className="alert-items">
              {[...alerts.expired, ...alerts.nearExpiry].slice(0, 10).map((item) => (
                <div className={`alert-item ${item.state}`} key={item.id}>
                  <strong>{item.state === "expired" ? "Expired" : "Near expiry"} · {item.batchId} {item.isDemo && <span className="demo-record-badge">DEMO · NOT REAL STOCK</span>}</strong>
                  <span>{item.bloodGroup} {componentLabel(item.component)} · {item.availableUnits} available, {item.reservedUnits} reserved · expires {new Date(item.expiryDate).toLocaleDateString()}</span>
                </div>
              ))}
            </div>
          )}
          {alerts.lowStock.length > 0 && (
            <div className="low-stock-list">
              {alerts.lowStock.slice(0, 8).map((item) => (
                <span key={`${item.bloodGroup}-${item.component}`}>{item.bloodGroup} {componentLabel(item.component)}: {item.availableUnits} units</span>
              ))}
            </div>
          )}
        </section>
      )}

      <form className="filter-panel inventory-filters" onSubmit={applyFilters}>
        <label className="form-field" htmlFor="inventoryGroup">
          <span>Blood group</span>
          <select id="inventoryGroup" value={filterInputs.bloodGroup} onChange={(event) => setFilterInputs({ ...filterInputs, bloodGroup: event.target.value })}>
            <option value="">All groups</option>
            {bloodGroups.map((group) => <option value={group} key={group}>{group}</option>)}
          </select>
        </label>
        <label className="form-field" htmlFor="inventoryComponent">
          <span>Component</span>
          <select id="inventoryComponent" value={filterInputs.component} onChange={(event) => setFilterInputs({ ...filterInputs, component: event.target.value })}>
            <option value="">All components</option>
            {components.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select>
        </label>
        <button className="button button-secondary filter-submit" type="submit">Apply filters</button>
      </form>

      {loading ? (
        <div className="empty-panel">Loading inventory records…</div>
      ) : items.length === 0 ? (
        <div className="empty-panel"><strong>No inventory records</strong><span>Inventory appears here after an authorized organization records a batch.</span></div>
      ) : (
        <div className="inventory-list">
          {items.map((item) => (
            <InventoryCard key={item.id} item={item} canManage={canManage} onChanged={loadInventory} />
          ))}
        </div>
      )}

      {!loading && pagination.totalPages > 1 && (
        <div className="pagination">
          <button className="button button-secondary" type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</button>
          <span>Page {pagination.page} of {pagination.totalPages} · {pagination.totalItems} batches</span>
          <button className="button button-secondary" type="button" disabled={page >= pagination.totalPages} onClick={() => setPage((current) => current + 1)}>Next</button>
        </div>
      )}
    </main>
  );
}

function AlertCount({ label, count, tone }) {
  return (
    <article className={`alert-count ${tone}`}>
      <span>{label}</span>
      <strong>{count}</strong>
    </article>
  );
}

function InventoryCard({ item, canManage, onChanged }) {
  const [error, setError] = useState("");
  const [transactions, setTransactions] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(false);

  useEffect(() => {
    setTransactions(null);
  }, [item.updatedAt]);

  async function toggleHistory() {
    if (transactions) {
      setTransactions(null);
      return;
    }
    setHistoryLoading(true);
    setError("");
    try {
      const { data } = await api.get(`/inventory/${item.id}/transactions`);
      setTransactions(data.items);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not load batch history."));
    } finally {
      setHistoryLoading(false);
    }
  }

  return (
    <article className="inventory-card">
      <div className="inventory-card-heading">
        <div>
          <span className="inventory-batch-id">{item.batchId}</span>
          {item.isDemo && <span className="demo-record-badge">DEMO · NOT REAL STOCK</span>}
          <h2>{item.bloodGroup} · {componentLabel(item.component)}</h2>
          {typeof item.organization === "object" && item.organization?.name && (
            <span className="inventory-org-name">{item.organization.name} · {item.organization.role?.replace("_", " ")}</span>
          )}
        </div>
        <span className={`inventory-state ${item.state}`}>{item.state.replace("_", " ")}</span>
      </div>
      <div className="stock-levels">
        <StockValue label="Available" value={item.availableUnits} />
        <StockValue label="Reserved" value={item.reservedUnits} />
        <StockValue label="Issued" value={item.issuedUnits} />
        <StockValue label="Transferred" value={item.transferredUnits} />
        <StockValue label="Disposed" value={item.disposedUnits} />
        <StockValue label="Original units" value={item.totalUnits} />
      </div>
      <div className="inventory-dates">
        <span>Collected {new Date(item.collectionDate).toLocaleDateString()}</span>
        <span>Expires {new Date(item.expiryDate).toLocaleDateString()}</span>
      </div>
      <FormMessage>{error}</FormMessage>
      {canManage && <InventoryTransactionForm item={item} onChanged={onChanged} />}
      <button className="history-toggle" type="button" onClick={toggleHistory} disabled={historyLoading}>
        {historyLoading ? "Loading history…" : transactions ? "Hide transaction history" : "View transaction history"}
      </button>
      {transactions && (
        <div className="transaction-history">
          {transactions.length === 0 ? <span>No transactions yet.</span> : transactions.map((transaction) => (
            <div key={transaction.id}>
              <strong>{transaction.type.replaceAll("_", " ")} · {transaction.quantity} units</strong>
              <span>{transaction.actor?.name ? `${transaction.actor.name} · ` : ""}{new Date(transaction.createdAt).toLocaleString()}</span>
              {transaction.requestId && <small>Request: {transaction.requestId}</small>}
              {transaction.transferId && <small>Transfer: {transaction.transferId}</small>}
              {transaction.reference && <small>Reference: {transaction.reference}</small>}
              {transaction.reason && <small>Reason: {transaction.reason}</small>}
              {transaction.isDemo && <small className="demo-record-badge">DEMO · FICTIONAL STOCK MOVEMENT</small>}
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

function InventoryTransactionForm({ item, onChanged }) {
  const [type, setType] = useState("reserve");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const needsReference = ["reserve", "release", "issue"].includes(type);

  async function submit(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setError("");
    setSaving(true);
    const form = new FormData(event.currentTarget);
    const data = {
      type: form.get("type"),
      quantity: Number(form.get("quantity")),
    };
    const requestId = form.get("requestId")?.trim();
    const reason = form.get("reason")?.trim();
    if (requestId) {
      data.requestId = requestId;
    }
    if (reason) {
      data.reason = reason;
    }

    try {
      await api.post(`/inventory/${item.id}/transactions`, data, {
        headers: { "Idempotency-Key": idempotencyKey },
      });
      setIdempotencyKey(crypto.randomUUID());
      formElement.reset();
      setType("reserve");
      await onChanged();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not record this inventory action."));
    } finally {
      setSaving(false);
    }
  }

  function updateKey() {
    setIdempotencyKey(crypto.randomUUID());
  }

  return (
    <form className="inventory-action-form" onSubmit={submit} onChange={updateKey}>
      <label className="form-field">
        <span>Stock action</span>
        <select name="type" value={type} onChange={(event) => { setType(event.target.value); updateKey(); }}>
          <option value="reserve">Reserve</option>
          <option value="release">Release reservation</option>
          <option value="issue">Issue reserved units</option>
          <option value="dispose">Dispose units</option>
        </select>
      </label>
      <label className="form-field">
        <span>Units</span>
        <input name="quantity" type="number" min="1" max="10000" step="1" defaultValue="1" required />
      </label>
      {needsReference && (
        <label className="form-field">
          <span>Blood request ID</span>
          <input name="requestId" type="text" minLength="24" maxLength="24" required />
        </label>
      )}
      {type === "dispose" && (
        <label className="form-field">
          <span>Disposal reason</span>
          <input name="reason" type="text" minLength="5" maxLength="300" required />
        </label>
      )}
      <p className="form-hint inventory-form-note">
        Reserve and issue require an in-progress request; release also accepts cancelled or fulfilled requests. Expired batches cannot be reserved or issued. Release expired reservations before disposing of those units; the app does not make clinical allocation decisions.
      </p>
      <FormMessage>{error}</FormMessage>
      <button className="button button-secondary" type="submit" disabled={saving}>
        {saving ? "Recording…" : "Record stock action"}
      </button>
    </form>
  );
}

function StockValue({ label, value }) {
  return <div><span>{label}</span><strong>{value}</strong></div>;
}


function componentLabel(value) {
  return components.find(([key]) => key === value)?.[1] || value;
}

export default InventoryPage;
