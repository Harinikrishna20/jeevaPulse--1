import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { EmptyState, PageHeader, StatusBadge } from "../components/DesignSystem.jsx";
import { FormField, FormMessage, getErrorMessage } from "../components/FormControls.jsx";
import api from "../services/api.js";
import HospitalDocumentManager from "../components/HospitalDocumentManager.jsx";
import { useAuth } from "../context/AuthContext.jsx";

const requestStatuses = [
  ["pending_hospital_verification", "Pending verification"],
  ["verified", "Verified"],
  ["donor_response_received", "Donor response received"],
  ["blood_arranged", "Blood arranged"],
  ["completed", "Completed"],
  ["rejected", "Rejected"],
  ["cancelled", "Cancelled"],
];

function HospitalStaffPage() {
  const { user } = useAuth();
  const verificationPending = user?.hospitalStaff?.verificationStatus === "pending";
  const [dashboard, setDashboard] = useState(null);
  const [requests, setRequests] = useState([]);
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [rejectionReasons, setRejectionReasons] = useState({});
  const [contact, setContact] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState("");

  const loadPortal = useCallback(async () => {
    if (verificationPending) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const [dashboardResult, requestsResult] = await Promise.all([
        api.get("/hospital-staff/dashboard"),
        api.get("/hospital-staff/requests", {
          params: {
            ...(filter ? { status: filter } : {}),
            ...(search.trim() ? { q: search.trim() } : {}),
            limit: 50,
          },
        }),
      ]);
      setDashboard(dashboardResult.data);
      setRequests(requestsResult.data.items);
      setContact({
        address: dashboardResult.data.hospital.address || "",
        city: dashboardResult.data.hospital.city || "",
        state: dashboardResult.data.hospital.state || "",
        contactNumber: dashboardResult.data.hospital.contactNumber || "",
        bloodBankAvailable: Boolean(dashboardResult.data.hospital.bloodBankAvailable),
      });
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not load hospital staff tools."));
    } finally {
      setLoading(false);
    }
  }, [filter, search, verificationPending]);

  useEffect(() => {
    loadPortal();
  }, [loadPortal]);

  async function reviewRequest(request, decision) {
    const reason = rejectionReasons[request.id]?.trim();
    if (decision === "rejected" && (!reason || reason.length < 10)) {
      setError("Enter a 10 to 300 character reason before rejecting a request.");
      return;
    }
    setWorking(request.id);
    setError("");
    setMessage("");
    try {
      await api.patch(`/hospital-staff/requests/${request.id}/verification`, {
        decision,
        ...(decision === "rejected" ? { reason } : {}),
      });
      setMessage(`Request ${decision}.`);
      await loadPortal();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not review this request."));
    } finally {
      setWorking("");
    }
  }

  async function updateRequestStatus(request, workflowStatus) {
    setWorking(request.id);
    setError("");
    setMessage("");
    try {
      await api.patch(`/hospital-staff/requests/${request.id}/status`, { workflowStatus });
      setMessage(workflowStatus === "completed" ? "Request marked completed." : "Blood marked as arranged.");
      await loadPortal();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not update this request."));
    } finally {
      setWorking("");
    }
  }

  async function saveHospitalContact(event) {
    event.preventDefault();
    setWorking("contact");
    setError("");
    setMessage("");
    try {
      await api.patch("/hospital-staff/contact", {
        address: contact.address,
        city: contact.city,
        state: contact.state,
        contactNumber: contact.contactNumber,
        bloodBankAvailable: contact.bloodBankAvailable,
      });
      setMessage("Hospital contact information updated.");
      await loadPortal();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not update hospital details."));
    } finally {
      setWorking("");
    }
  }

  if (loading && !dashboard) {
    return <main className="workspace-page"><PageHeader title="Hospital staff portal" description="Loading authorized hospital workspace…" /></main>;
  }

  if (verificationPending) {
    return (
      <main className="workspace-page hospital-staff-page">
        <PageHeader
          eyebrow="HOSPITAL VERIFICATION"
          title={user.hospitalStaff.hospitalName}
          description="Your account can upload verification documents while an administrator reviews the hospital. Patient requests and operational tools remain unavailable until approval."
        />
        <section className="hospital-staff-section">
          <HospitalDocumentManager basePath="/hospital-staff" />
        </section>
      </main>
    );
  }

  return (
    <main className="workspace-page hospital-staff-page">
      <PageHeader
        eyebrow="AUTHORIZED HOSPITAL WORKSPACE"
        title={dashboard?.hospital?.hospitalName || "Hospital staff portal"}
        description="Review patient blood requests for your assigned hospital and coordinate verified responses."
        actions={<Link className="button button-secondary" to="/hospitals">Hospital directory</Link>}
      />
      <FormMessage>{error}</FormMessage>
      <FormMessage success>{message}</FormMessage>
      {dashboard && (
        <>
          <section className="hospital-stat-grid" aria-label="Hospital request metrics">
            <HospitalStat label="Total requests" value={dashboard.metrics.totalRequests} />
            <HospitalStat label="Pending verification" value={dashboard.metrics.pendingVerification} />
            <HospitalStat label="Verified requests" value={dashboard.metrics.verifiedRequests} />
            <HospitalStat label="Urgent requests" value={dashboard.metrics.urgentRequests} />
            <HospitalStat label="Completed requests" value={dashboard.metrics.completedRequests} />
          </section>
          <section className="hospital-staff-section" aria-labelledby="hospital-activity-heading">
            <div className="hospital-section-heading">
              <div>
                <span className="section-kicker">LATEST CHANGES</span>
                <h2 id="hospital-activity-heading">Recent request activity</h2>
              </div>
            </div>
            {dashboard.recentActivity.length === 0 ? (
              <EmptyState title="No recent activity">New hospital requests will appear here.</EmptyState>
            ) : (
              <ul className="hospital-recent-activity">
                {dashboard.recentActivity.map((item) => (
                  <li key={item.id}>
                    <span>
                      <strong>{item.patientName || "Patient details not provided"}</strong>
                      {item.requesterName && <> · Requested by {item.requesterName}</>}
                      {" · "}{item.bloodGroup} · {item.unitsRequired} units
                    </span>
                    <small>{item.workflowStatus.replaceAll("_", " ")} · {new Date(item.occurredAt).toLocaleString()}</small>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="hospital-staff-section" aria-labelledby="hospital-requests-heading">
            <div className="hospital-section-heading">
              <div>
                <span className="section-kicker">REQUEST WORKFLOW</span>
                <h2 id="hospital-requests-heading">Blood requests for this hospital</h2>
              </div>
            </div>
            <div className="filter-panel hospital-request-filters">
              <FormField id="requestSearch" label="Search requests">
                <input id="requestSearch" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Patient name or blood group" maxLength="80" />
              </FormField>
              <FormField id="requestStatus" label="Workflow status">
                <select id="requestStatus" value={filter} onChange={(event) => setFilter(event.target.value)}>
                  <option value="">All statuses</option>
                  {requestStatuses.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                </select>
              </FormField>
            </div>
            {requests.length === 0 ? (
              <EmptyState title="No requests found">
                Only requests linked to this hospital's directory record appear here. Requesters must select this hospital from the suggestions; typing its name alone does not assign the request.
              </EmptyState>
            ) : (
              <div className="hospital-request-list">
                {requests.map((request) => (
                  <article className="hospital-request-card" key={request.id}>
                    <div className="hospital-request-heading">
                      <div>
                        <span className="section-kicker">{request.emergencyLevel.toUpperCase()} PRIORITY</span>
                        <h3>{request.patientName || "Patient details not provided"}</h3>
                      </div>
                      <StatusBadge status={request.hospitalVerificationStatus === "verified" ? "success" : request.hospitalVerificationStatus === "rejected" ? "danger" : "warning"}>
                        {request.workflowStatus.replaceAll("_", " ")}
                      </StatusBadge>
                    </div>
                    <dl className="hospital-request-facts">
                      <div><dt>Blood group</dt><dd>{request.bloodGroup}</dd></div>
                      {request.requesterName && <div><dt>Requested by</dt><dd>{request.requesterName}</dd></div>}
                      <div><dt>Units</dt><dd>{request.unitsRequired}</dd></div>
                      <div><dt>Hospital location</dt><dd>{request.hospitalLocation}</dd></div>
                      <div><dt>Required by</dt><dd>{request.requiredDate ? new Date(request.requiredDate).toLocaleString() : "Not specified"}</dd></div>
                      <div><dt>Contact</dt><dd>{request.contactNumber || "Not provided"}</dd></div>
                      <div><dt>Submitted</dt><dd>{new Date(request.createdAt).toLocaleString()}</dd></div>
                    </dl>
                    {request.verificationNotes && (
                      <p className="form-hint">Previous verification note: {request.verificationNotes}</p>
                    )}
                    {request.donorResponses?.length > 0 && (
                      <div className="hospital-donor-coordination">
                        <strong>Donor responses</strong>
                        {request.donorResponses.map((donor) => (
                          <p key={donor.id}>
                            {donor.donorName} · {donor.status}
                            {donor.phone ? ` · ${donor.phone}` : " · Contact not shared"}
                          </p>
                        ))}
                      </div>
                    )}
                    <div className="hospital-request-actions">
                      {request.hospitalVerificationStatus === "pending" && (
                        <>
                          <button className="button button-primary" type="button" disabled={Boolean(working)} onClick={() => reviewRequest(request, "verified")}>
                            {working === request.id ? "Saving…" : "Verify request"}
                          </button>
                          <div className="hospital-rejection-control">
                            <input
                              aria-label={`Reason for rejecting ${request.patientName || "request"}`}
                              value={rejectionReasons[request.id] || ""}
                              onChange={(event) => setRejectionReasons((current) => ({ ...current, [request.id]: event.target.value }))}
                              placeholder="Reason required to reject"
                              minLength="10"
                              maxLength="300"
                            />
                            <button className="button button-secondary" type="button" disabled={Boolean(working)} onClick={() => reviewRequest(request, "rejected")}>Reject</button>
                          </div>
                        </>
                      )}
                      {request.workflowStatus === "verified" || request.workflowStatus === "donor_response_received" ? (
                        <button className="button button-primary" type="button" disabled={Boolean(working)} onClick={() => updateRequestStatus(request, "blood_arranged")}>
                          Mark blood arranged
                        </button>
                      ) : null}
                      {request.workflowStatus === "blood_arranged" && (
                        <button className="button button-primary" type="button" disabled={Boolean(working)} onClick={() => updateRequestStatus(request, "completed")}>
                          Mark completed
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="hospital-staff-section" aria-labelledby="hospital-contact-heading">
            <div className="hospital-section-heading">
              <div>
                <span className="section-kicker">FACILITY PROFILE</span>
                <h2 id="hospital-contact-heading">Hospital contact information</h2>
              </div>
            </div>
            <form className="account-form hospital-contact-form" onSubmit={saveHospitalContact}>
              <FormField id="facilityAddress" label="Address">
                <input id="facilityAddress" value={contact?.address || ""} onChange={(event) => setContact({ ...contact, address: event.target.value })} maxLength="240" />
              </FormField>
              <FormField id="facilityCity" label="City" required>
                <input id="facilityCity" value={contact?.city || ""} onChange={(event) => setContact({ ...contact, city: event.target.value })} maxLength="100" required />
              </FormField>
              <FormField id="facilityState" label="State">
                <input id="facilityState" value={contact?.state || ""} onChange={(event) => setContact({ ...contact, state: event.target.value })} maxLength="100" />
              </FormField>
              <FormField id="facilityContact" label="Contact number">
                <input id="facilityContact" value={contact?.contactNumber || ""} onChange={(event) => setContact({ ...contact, contactNumber: event.target.value })} maxLength="20" />
              </FormField>
              <label className="consent-toggle">
                <input type="checkbox" checked={Boolean(contact?.bloodBankAvailable)} onChange={(event) => setContact({ ...contact, bloodBankAvailable: event.target.checked })} />
                <span><strong>Blood bank available</strong><small>Displayed in the verified public directory after staff updates.</small></span>
              </label>
              <button className="button button-primary form-submit" type="submit" disabled={Boolean(working)}>
                {working === "contact" ? "Saving…" : "Update hospital details"}
              </button>
            </form>
          </section>
          <section className="hospital-staff-section">
            <HospitalDocumentManager basePath="/hospital-staff" />
          </section>
        </>
      )}
    </main>
  );
}

function HospitalStat({ label, value }) {
  return <article className="hospital-stat-card"><strong>{value}</strong><span>{label}</span></article>;
}

export default HospitalStaffPage;
