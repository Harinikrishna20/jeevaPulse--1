import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FormField, FormMessage, getErrorMessage } from "../components/FormControls.jsx";
import HospitalAutocomplete from "../components/HospitalAutocomplete.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import api from "../services/api.js";

function dateLabel(value) {
  return new Date(value).toLocaleDateString(undefined, { timeZone: "UTC" });
}

function DonorDonationsPage() {
  const [records, setRecords] = useState([]);
  const [organizationSearch, setOrganizationSearch] = useState("");
  const [selectedOrganization, setSelectedOrganization] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [warning, setWarning] = useState("");

  async function loadDonations() {
    setError("");
    try {
      const { data } = await api.get("/donations/me");
      setRecords(data.items);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not load donation records."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDonations();
  }, []);

  async function submitDonation(event) {
    event.preventDefault();
    if (!selectedOrganization) {
      setError("Select a verified hospital or blood bank from the suggestions.");
      return;
    }
    const formElement = event.currentTarget;
    setSaving(true);
    setError("");
    setMessage("");
    setWarning("");
    const formData = new FormData(event.currentTarget);
    const data = {
      organizationId: selectedOrganization.id,
      donationDate: formData.get("donationDate"),
      referenceCode: formData.get("referenceCode")?.trim(),
    };

    try {
      const { data: result } = await api.post("/donations", data);
      setMessage("Donation record submitted for organization review.");
      setWarning(result.notificationWarning || "");
      formElement.reset();
      setSelectedOrganization(null);
      setOrganizationSearch("");
      await loadDonations();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not submit this donation record."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="workspace-page">
      <div className="workspace-heading">
        <div>
          <span className="section-kicker">DONOR RECORDS</span>
          <h1>My donations</h1>
          <p>Submit a past donation for confirmation by the verified organization where it took place.</p>
        </div>
      </div>
      <FormMessage>{error}</FormMessage>
      <FormMessage success>{message}</FormMessage>
      <FormMessage>{warning}</FormMessage>

      <section className="donation-submit-panel">
        <h2>Submit a donation record</h2>
        <form className="donation-submit-form" onSubmit={submitDonation}>
          <HospitalAutocomplete
            id="donation-organization"
            label="Verified organization"
            placeholder="Search a hospital or blood bank"
            endpoint="/donations/organizations"
            value={organizationSearch}
            onChange={(value) => {
              setOrganizationSearch(value);
              if (selectedOrganization?.name !== value) {
                setSelectedOrganization(null);
              }
            }}
            onSelect={(organization) => {
              setSelectedOrganization(organization);
              setOrganizationSearch(organization.name);
            }}
            required
          />
          <FormField id="donationDate" label="Donation date" required>
            <input
              id="donationDate"
              name="donationDate"
              type="date"
              max={new Date().toISOString().slice(0, 10)}
              required
            />
          </FormField>
          <FormField id="referenceCode" label="Organization reference (optional)">
            <input id="referenceCode" name="referenceCode" maxLength="80" />
          </FormField>
          <p className="form-hint">The organization will verify this record against its own records. Do not enter patient details or medical information.</p>
          <button className="button button-primary" type="submit" disabled={saving}>
            {saving ? "Submitting…" : "Submit for verification"}
          </button>
        </form>
      </section>

      <section className="donation-records-section">
        <div className="section-header-row">
          <div>
            <span className="section-kicker">DONATION HISTORY</span>
            <h2>Your submitted records</h2>
          </div>
        </div>
        {loading ? (
          <div className="empty-panel">Loading donation records…</div>
        ) : records.length === 0 ? (
          <div className="empty-panel"><strong>No donation records yet</strong><span>Verified records will be available here after organization review.</span></div>
        ) : (
          <div className="donation-record-list">
            {records.map((record) => (
              <article className="donation-record-card" key={record.id}>
                <div>
                  <span className={`request-status ${record.status}`}>{record.status}</span>
                  {record.isDemo && <span className="demo-record-badge">DEMO · FICTIONAL, NOT PROOF OF DONATION</span>}
                  <h3>{record.organization?.name || "Verified organization"}</h3>
                  <p>Donation date: {dateLabel(record.donationDate)}</p>
                  {record.referenceCode && <p>Organization reference: {record.referenceCode}</p>}
                  {record.rejectionReason && <p className="donation-rejection-note">Organization note: {record.rejectionReason}</p>}
                </div>
                {record.status === "verified" && (
                  <Link className="button button-secondary" to={`/donations/${record.id}/certificate`}>View acknowledgment</Link>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

function OrganizationDonationsPage() {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState("");
  const [rejectionReasons, setRejectionReasons] = useState({});
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [warning, setWarning] = useState("");

  async function loadRecords() {
    setError("");
    try {
      const { data } = await api.get("/donations/organization");
      setRecords(data.items);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not load pending donation records."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadRecords();
  }, []);

  async function reviewRecord(record, status) {
    setError("");
    setMessage("");
    setWarning("");
    setWorking(record.id);
    const rejectionReason = rejectionReasons[record.id]?.trim();
    try {
      const { data } = await api.patch(`/donations/${record.id}/verification`, {
        status,
        ...(status === "rejected" ? { rejectionReason } : {}),
      });
      if (data.notificationWarning) {
        setWarning(data.notificationWarning);
      } else {
        setMessage(status === "verified"
          ? "Donation record verified."
          : "Donation record rejected. The donor can review your note and resubmit.");
      }
      await loadRecords();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not review this donation record."));
    } finally {
      setWorking("");
    }
  }

  return (
    <main className="workspace-page">
      <div className="workspace-heading">
        <div>
          <span className="section-kicker">VERIFIED ORGANIZATION</span>
          <h1>Donation verification</h1>
          <p>Review donor-submitted records against your organization’s own records before making a decision.</p>
        </div>
      </div>
      <FormMessage>{error}</FormMessage>
      <FormMessage success>{message}</FormMessage>
      <FormMessage>{warning}</FormMessage>
      <p className="form-hint">Only verify records you can confirm. Don’t include patient or sensitive medical information in a rejection explanation.</p>

      {loading ? (
        <div className="empty-panel">Loading pending donation records…</div>
      ) : records.length === 0 ? (
        <div className="empty-panel"><strong>No pending donation records</strong><span>New submissions for your organization will appear here.</span></div>
      ) : (
        <div className="donation-record-list">
          {records.map((record) => (
            <article className="donation-record-card review" key={record.id}>
              <div>
                <span className="section-kicker">PENDING REVIEW</span>
                <h2>{record.donorName}</h2>
                <p>Donation date: {dateLabel(record.donationDate)}</p>
                <p>Submitted: {new Date(record.createdAt).toLocaleString()}</p>
                {record.referenceCode && <p>Organization reference: {record.referenceCode}</p>}
              </div>
              <div className="donation-review-controls">
                <label className="form-field" htmlFor={`rejection-${record.id}`}>
                  <span>Explanation if you reject (10–300 characters)</span>
                  <textarea
                    id={`rejection-${record.id}`}
                    value={rejectionReasons[record.id] || ""}
                    maxLength="300"
                    rows="2"
                    onChange={(event) => setRejectionReasons((current) => ({
                      ...current,
                      [record.id]: event.target.value,
                    }))}
                  />
                </label>
                <div className="donation-review-actions">
                  <button
                    className="button button-primary"
                    type="button"
                    disabled={Boolean(working)}
                    onClick={() => reviewRecord(record, "verified")}
                  >
                    {working === record.id ? "Saving…" : "Verify"}
                  </button>
                  <button
                    className="button button-secondary"
                    type="button"
                    disabled={Boolean(working) || (rejectionReasons[record.id] || "").trim().length < 10}
                    onClick={() => reviewRecord(record, "rejected")}
                  >
                    Reject
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}

function DonationsPage() {
  const { user } = useAuth();
  const isOrganization = ["hospital", "blood_bank"].includes(user.role);
  return isOrganization ? <OrganizationDonationsPage /> : <DonorDonationsPage />;
}

export default DonationsPage;
