import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { FormField, FormMessage, getErrorMessage } from "../components/FormControls.jsx";
import api from "../services/api.js";

const components = [
  ["whole_blood", "Whole blood"],
  ["packed_red_blood_cells", "Packed red blood cells"],
  ["platelets", "Platelets"],
  ["plasma", "Plasma"],
];

function componentLabel(value) {
  return components.find(([component]) => component === value)?.[1] || value;
}

function transferStatusLabel(status) {
  if (status === "completed") {
    return "receipt confirmed";
  }
  return status === "returned" ? "returned to sender" : status;
}

function TransfersPage() {
  const [sourceBatches, setSourceBatches] = useState([]);
  const [sourceBatchPage, setSourceBatchPage] = useState(1);
  const [sourcePagination, setSourcePagination] = useState({ totalPages: 1 });
  const [selectedBatchId, setSelectedBatchId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [organizations, setOrganizations] = useState([]);
  const [organizationSearch, setOrganizationSearch] = useState("");
  const [selectedOrganizationId, setSelectedOrganizationId] = useState("");
  const [organizationLoading, setOrganizationLoading] = useState(false);
  const [direction, setDirection] = useState("incoming");
  const [transfers, setTransfers] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, totalItems: 0 });
  const [page, setPage] = useState(1);
  const [loadingBatches, setLoadingBatches] = useState(true);
  const [loadingTransfers, setLoadingTransfers] = useState(true);
  const [saving, setSaving] = useState(false);
  const [actioning, setActioning] = useState("");
  const [error, setError] = useState("");
  const [organizationError, setOrganizationError] = useState("");
  const [notice, setNotice] = useState("");
  const [batchError, setBatchError] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  const selectedBatch = useMemo(
    () => sourceBatches.find((batch) => batch.id === selectedBatchId),
    [sourceBatches, selectedBatchId],
  );

  const loadBatches = useCallback(async (batchPage = 1, append = false) => {
    setLoadingBatches(true);
    setBatchError("");
    try {
      const { data } = await api.get(`/inventory?page=${batchPage}&limit=100`);
      const now = Date.now();
      const eligibleBatches = data.items.filter((batch) => batch.availableUnits > 0
        && new Date(batch.expiryDate).getTime() > now);
      setSourceBatches((current) => append ? [...current, ...eligibleBatches] : eligibleBatches);
      setSourcePagination(data.pagination);
      setSourceBatchPage(batchPage);
    } catch (requestError) {
      setBatchError(getErrorMessage(requestError, "Could not load eligible inventory batches."));
    } finally {
      setLoadingBatches(false);
    }
  }, []);

  const loadTransfers = useCallback(async (directionValue = direction, pageValue = page) => {
    setLoadingTransfers(true);
    setError("");
    try {
      const { data } = await api.get(`/transfers?direction=${directionValue}&page=${pageValue}&limit=25`);
      setTransfers(data.items);
      setPagination(data.pagination);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not load inventory transfers."));
    } finally {
      setLoadingTransfers(false);
    }
  }, [direction, page]);

  useEffect(() => {
    loadBatches();
  }, [loadBatches]);

  useEffect(() => {
    loadTransfers();
  }, [loadTransfers]);

  useEffect(() => {
    const search = organizationSearch.trim();
    if (search.length < 2) {
      setOrganizations([]);
      setOrganizationLoading(false);
      setOrganizationError("");
      return undefined;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(async () => {
      setOrganizationLoading(true);
      setOrganizationError("");
      try {
        const { data } = await api.get(`/transfers/organizations?search=${encodeURIComponent(search)}`, {
          signal: controller.signal,
        });
        setOrganizations(data.items);
      } catch (requestError) {
        if (!controller.signal.aborted) {
          setOrganizationError(getErrorMessage(requestError, "Could not search verified organizations."));
        }
      } finally {
        if (!controller.signal.aborted) {
          setOrganizationLoading(false);
        }
      }
    }, 250);

    return () => {
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [organizationSearch]);

  async function createTransfer(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setError("");
    setNotice("");
    setSaving(true);
    const form = new FormData(formElement);
    const note = form.get("note")?.trim();
    const data = {
      inventoryItemId: form.get("inventoryItemId"),
      destinationOrganizationId: form.get("destinationOrganizationId"),
      quantity: Number(form.get("quantity")),
    };
    if (note) {
      data.note = note;
    }

    try {
      await api.post("/transfers", data, {
        headers: { "Idempotency-Key": idempotencyKey },
      });
      setIdempotencyKey(crypto.randomUUID());
      formElement.reset();
      setSelectedBatchId("");
      setQuantity("1");
      setSelectedOrganizationId("");
      setOrganizationSearch("");
      setOrganizations([]);
      setNotice("Transfer offer created. The selected stock is reserved until receipt is confirmed, the offer is cancelled, or a rejected shipment is physically returned.");
      setDirection("outgoing");
      setPage(1);
      await Promise.all([loadBatches(), loadTransfers("outgoing", 1)]);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not create this transfer offer."));
    } finally {
      setSaving(false);
    }
  }

  async function changeTransfer(transferId, action) {
    setError("");
    setNotice("");
    setActioning(`${transferId}:${action}`);
    try {
      if (action === "cancel") {
        await api.patch(`/transfers/${transferId}/cancel`, {});
      } else if (action === "return") {
        await api.patch(`/transfers/${transferId}/return`, {});
      } else {
        await api.patch(`/transfers/${transferId}/decision`, { decision: action });
      }
      setNotice(action === "accept"
        ? "Receipt confirmed. Stock has been moved into your organization's inventory."
        : action === "reject"
          ? "Transfer rejected. The units remain reserved until the sender confirms their physical return."
          : action === "return"
            ? "Physical return confirmed. The units are back in the sender's available inventory."
            : "Transfer cancelled and reserved stock was released.");
      await Promise.all([loadTransfers(), loadBatches()]);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not update this transfer."));
    } finally {
      setActioning("");
    }
  }

  function changeDirection(nextDirection) {
    setDirection(nextDirection);
    setPage(1);
  }

  function rotateIdempotencyKey() {
    setIdempotencyKey(crypto.randomUUID());
  }

  return (
    <main className="workspace-page">
      <div className="workspace-heading">
        <div>
          <span className="section-kicker">VERIFIED ORGANIZATION COORDINATION</span>
          <h1>Inventory transfers</h1>
          <p>Offer eligible stock to another verified organization. Recipients confirm only after physical receipt; confirmation moves stock atomically between organizations.</p>
        </div>
      </div>

      <FormMessage>{error}</FormMessage>
      <FormMessage success>{notice}</FormMessage>

      <details className="inventory-add-panel" open>
        <summary>Offer a batch for transfer</summary>
        <form className="inventory-add-form" onSubmit={createTransfer} onChange={rotateIdempotencyKey}>
          <label className="form-field">
            <span>Eligible source batch</span>
            <select
              name="inventoryItemId"
              value={selectedBatchId}
              onChange={(event) => {
                setSelectedBatchId(event.target.value);
                setQuantity("1");
              }}
              required
            >
              <option value="" disabled>Select a batch</option>
              {sourceBatches.map((batch) => (
                <option value={batch.id} key={batch.id}>
                  {batch.batchId} · {batch.bloodGroup} {componentLabel(batch.component)} · {batch.availableUnits} available · expires {new Date(batch.expiryDate).toLocaleDateString()}
                </option>
              ))}
            </select>
          </label>
          <FormMessage>{batchError}</FormMessage>
          {sourceBatches.length === 0 && !loadingBatches && (
            <p className="form-hint">No eligible batches are currently available. Check your <Link to="/inventory">inventory</Link>.</p>
          )}
          {sourcePagination.page < sourcePagination.totalPages && (
            <button
              className="button button-secondary"
              type="button"
              disabled={loadingBatches}
              onClick={() => loadBatches(sourceBatchPage + 1, true)}
            >
              {loadingBatches ? "Loading…" : "Load more batches"}
            </button>
          )}
          {selectedBatch && (
            <FormField id="transferQuantity" label={`Units to offer (up to ${selectedBatch.availableUnits})`} type="number" required>
              <input
                id="transferQuantity"
                name="quantity"
                type="number"
                min="1"
                max={selectedBatch.availableUnits}
                step="1"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
                required
              />
            </FormField>
          )}

          <label className="form-field">
            <span>Find destination organization</span>
            <input
              type="search"
              value={organizationSearch}
              onChange={(event) => {
                setOrganizationSearch(event.target.value);
                setSelectedOrganizationId("");
                setOrganizations([]);
                setOrganizationLoading(event.target.value.trim().length >= 2);
              }}
              minLength="2"
              maxLength="80"
              placeholder="Search organization name"
            />
          </label>
          {organizationLoading && <p className="form-hint">Searching verified organizations…</p>}
          {organizationError && <FormMessage>{organizationError}</FormMessage>}
          {organizations.length > 0 && (
            <label className="form-field">
              <span>Destination</span>
              <select
                name="destinationOrganizationId"
                value={selectedOrganizationId}
                onChange={(event) => setSelectedOrganizationId(event.target.value)}
                required
              >
                <option value="" disabled>Select destination</option>
                {organizations.map((organization) => (
                  <option value={organization.id} key={organization.id}>
                    {organization.name} · {organization.role.replace("_", " ")}{organization.city ? ` · ${organization.city}` : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          {organizationSearch.trim().length >= 2 && !organizationLoading && organizations.length === 0 && !organizationError && (
            <p className="form-hint">No verified organizations match that name.</p>
          )}
          <FormField id="transferNote" label="Optional note">
            <input id="transferNote" name="note" type="text" maxLength="300" />
          </FormField>
          <p className="form-hint inventory-form-note">
            Creating an offer reserves the units. The recipient’s confirmation means they have physically received the stock; only then is the source batch debited and a destination batch created. Cancelling releases stock only while the sender still has physical custody. If the recipient rejects, the sender must confirm the physical return before stock becomes available again. Do not include patient-identifying information in notes.
          </p>
          <button className="button button-primary" type="submit" disabled={saving || loadingBatches || !selectedBatch || !selectedOrganizationId}>
            {saving ? "Creating offer…" : "Create transfer offer"}
          </button>
        </form>
      </details>

      <div className="filter-panel inventory-filters" role="group" aria-label="Transfer direction">
        <button
          className={`button ${direction === "incoming" ? "button-primary" : "button-secondary"}`}
          type="button"
          aria-pressed={direction === "incoming"}
          onClick={() => changeDirection("incoming")}
        >
          Incoming
        </button>
        <button
          className={`button ${direction === "outgoing" ? "button-primary" : "button-secondary"}`}
          type="button"
          aria-pressed={direction === "outgoing"}
          onClick={() => changeDirection("outgoing")}
        >
          Outgoing
        </button>
      </div>

      {loadingTransfers ? (
        <div className="empty-panel">Loading transfers…</div>
      ) : transfers.length === 0 ? (
        <div className="empty-panel"><strong>No {direction} transfers</strong><span>Transfer offers and updates will appear here.</span></div>
      ) : (
        <div className="inventory-list">
          {transfers.map((transfer) => (
            <TransferCard
              key={transfer.id}
              transfer={transfer}
              direction={direction}
              actioning={actioning}
              onAction={changeTransfer}
            />
          ))}
        </div>
      )}

      {!loadingTransfers && pagination.totalPages > 1 && (
        <div className="pagination">
          <button className="button button-secondary" type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</button>
          <span>Page {pagination.page} of {pagination.totalPages} · {pagination.totalItems} transfers</span>
          <button className="button button-secondary" type="button" disabled={page >= pagination.totalPages} onClick={() => setPage((current) => current + 1)}>Next</button>
        </div>
      )}
    </main>
  );
}

function TransferCard({ transfer, direction, actioning, onAction }) {
  const counterparty = direction === "incoming"
    ? transfer.sourceOrganization
    : transfer.destinationOrganization;
  const actionPending = actioning.startsWith(`${transfer.id}:`);
  const canDecide = direction === "incoming" && transfer.status === "pending";
  const canCancel = direction === "outgoing" && transfer.status === "pending";
  const canConfirmReturn = direction === "outgoing" && transfer.status === "rejected";

  return (
    <article className="inventory-card">
      <div className="inventory-card-heading">
        <div>
          <span className="inventory-batch-id">{transfer.batchId}</span>
          <h2>{transfer.bloodGroup} · {componentLabel(transfer.component)}</h2>
          <span className="inventory-org-name">
            {direction === "incoming" ? "From " : "To "}
            {counterparty?.name || "Verified organization"}
            {counterparty?.role ? ` · ${counterparty.role.replace("_", " ")}` : ""}
          </span>
        </div>
        <span className={`inventory-state ${transfer.status}`}>{transferStatusLabel(transfer.status)}</span>
      </div>
      <div className="stock-levels">
        <div><span>Units</span><strong>{transfer.quantity}</strong></div>
        <div><span>Collection date</span><strong>{new Date(transfer.collectionDate).toLocaleDateString()}</strong></div>
        <div><span>Expiry date</span><strong>{new Date(transfer.expiryDate).toLocaleDateString()}</strong></div>
      </div>
      <div className="transaction-history">
        {transfer.destinationBatchId && (
          <div>
            <strong>Received into batch {transfer.destinationBatchId}</strong>
          </div>
        )}
        {transfer.statusHistory.map((entry, index) => (
          <div key={`${entry.status}-${entry.changedAt}`}>
            <strong>{transferStatusLabel(entry.status)}</strong>
            <span>{entry.actor?.name || "Organization staff"} · {new Date(entry.changedAt).toLocaleString()}</span>
            {entry.note && <small>{entry.note}</small>}
            {index === 0 && <small>Transfer ID: {transfer.id}</small>}
          </div>
        ))}
      </div>
      {canDecide && (
        <>
          <p className="form-hint">Confirm receipt only after the units are physically in your organization’s custody.</p>
          <p className="form-hint">Rejecting leaves the source units reserved until the sender confirms their physical return.</p>
          <div className="inventory-card-actions">
            <button className="button button-primary" type="button" disabled={actionPending} onClick={() => onAction(transfer.id, "accept")}>
              {actioning === `${transfer.id}:accept` ? "Confirming…" : "Confirm physical receipt"}
            </button>
            <button className="button button-secondary" type="button" disabled={actionPending} onClick={() => onAction(transfer.id, "reject")}>
              {actioning === `${transfer.id}:reject` ? "Rejecting…" : "Reject offer"}
            </button>
          </div>
        </>
      )}
      {canCancel && (
        <>
          <p className="form-hint">Cancel only if the units are still physically in your organization’s custody.</p>
          <button className="button button-secondary" type="button" disabled={actionPending} onClick={() => onAction(transfer.id, "cancel")}>
            {actionPending ? "Cancelling…" : "Cancel offer"}
          </button>
        </>
      )}
      {canConfirmReturn && (
        <>
          <p className="form-hint">The units remain reserved and unavailable until they are physically back with your organization.</p>
          <button className="button button-secondary" type="button" disabled={actionPending} onClick={() => onAction(transfer.id, "return")}>
            {actionPending ? "Recording return…" : "Confirm physical return"}
          </button>
        </>
      )}
    </article>
  );
}

export default TransfersPage;
