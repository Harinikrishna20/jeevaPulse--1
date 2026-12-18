import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import api from "../services/api.js";
import { FormMessage, getErrorMessage } from "../components/FormControls.jsx";
import HospitalAutocomplete from "../components/HospitalAutocomplete.jsx";
import { useAuth } from "../context/AuthContext.jsx";

const componentNames = {
  whole_blood: "Whole blood",
  packed_red_blood_cells: "Packed red blood cells",
  platelets: "Platelets",
  plasma: "Plasma",
};

function BloodRequestDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const [request, setRequest] = useState(null);
  const [error, setError] = useState("");
  const [notificationWarning, setNotificationWarning] = useState("");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [escalationPriority, setEscalationPriority] = useState("");
  const [verificationReason, setVerificationReason] = useState("");
  const [shareVolunteerPhone, setShareVolunteerPhone] = useState(false);
  const [hospitalSearch, setHospitalSearch] = useState("");
  const [selectedHospital, setSelectedHospital] = useState(null);
  const [assignmentMessage, setAssignmentMessage] = useState("");

  const loadRequest = useCallback(async () => {
    setError("");
    const { data } = await api.get(`/blood-requests/${id}`);
    setRequest(data.request);
    setShareVolunteerPhone(data.request.myVolunteerSharePhone || false);
  }, [id]);

  useEffect(() => {
    let active = true;
    api.get(`/blood-requests/${id}`)
      .then(({ data }) => {
        if (active) {
          setRequest(data.request);
          setShareVolunteerPhone(data.request.myVolunteerSharePhone || false);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(getErrorMessage(requestError, "Could not load this request."));
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [id]);

  async function respond() {
    setError("");
    setNotificationWarning("");
    setWorking(true);
    try {
      if (request.myResponseStatus === "interested") {
        await api.delete(`/blood-requests/${id}/responses/me`);
      } else {
        const { data } = await api.post(`/blood-requests/${id}/responses`);
        setNotificationWarning(data.notificationWarning || "");
      }
      await loadRequest();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not update your response."));
    } finally {
      setWorking(false);
    }
  }

  async function respondAsVolunteer() {
    setError("");
    setNotificationWarning("");
    setWorking(true);
    try {
      if (request.myVolunteerResponseStatus === "interested") {
        await api.delete(`/blood-requests/${id}/volunteer-responses/me`);
      } else {
        const { data } = await api.post(`/blood-requests/${id}/volunteer-responses`, {
          sharePhone: shareVolunteerPhone,
        });
        setNotificationWarning(data.notificationWarning || "");
      }
      await loadRequest();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not update your volunteer offer."));
    } finally {
      setWorking(false);
    }
  }

  async function updateVolunteerPhoneConsent() {
    setError("");
    setNotificationWarning("");
    setWorking(true);
    try {
      await api.patch(`/blood-requests/${id}/volunteer-responses/me`, {
        sharePhone: shareVolunteerPhone,
      });
      await loadRequest();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not update your contact-sharing preference."));
    } finally {
      setWorking(false);
    }
  }

  async function updateStatus(status) {
    setError("");
    setNotificationWarning("");
    setWorking(true);
    try {
      const { data } = await api.patch(`/blood-requests/${id}/status`, { status });
      setNotificationWarning([data.notificationWarning, data.auditWarning].filter(Boolean).join(" "));
      await loadRequest();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not update request status."));
    } finally {
      setWorking(false);
    }
  }

  async function reviewRequest(decision) {
    setError("");
    setNotificationWarning("");
    setWorking(true);
    try {
      await api.patch(`/admin/blood-requests/${id}/verification`, {
        decision,
        ...(decision === "rejected" ? { reason: verificationReason.trim() } : {}),
      });
      setVerificationReason("");
      await loadRequest();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not review this request."));
    } finally {
      setWorking(false);
    }
  }

  async function linkRequestToHospital() {
    if (!selectedHospital) {
      setError("Select an active, verified hospital from the suggestions.");
      return;
    }
    if (!window.confirm(`Link this request to ${selectedHospital.name}? The assigned hospital will be able to review it.`)) {
      return;
    }
    setError("");
    setNotificationWarning("");
    setAssignmentMessage("");
    setWorking(true);
    try {
      const { data } = await api.patch(`/admin/blood-requests/${id}/hospital`, {
        hospitalId: selectedHospital.id,
      });
      setAssignmentMessage(`Request linked to ${data.request.hospitalName}. The hospital can now review it.`);
      setNotificationWarning(data.auditWarning || "");
      setHospitalSearch("");
      setSelectedHospital(null);
      await loadRequest();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not link this request to the hospital."));
    } finally {
      setWorking(false);
    }
  }

  async function escalatePriority(event) {
    event.preventDefault();
    setError("");
    setNotificationWarning("");
    setWorking(true);
    try {
      const { data } = await api.patch(`/blood-requests/${id}/priority`, {
        priority: escalationPriority || availableEscalations[0],
      });
      setNotificationWarning([data.notificationWarning, data.auditWarning].filter(Boolean).join(" "));
      setEscalationPriority("");
      await loadRequest();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not escalate request priority."));
    } finally {
      setWorking(false);
    }
  }

  if (loading) {
    return <main className="workspace-page"><div className="empty-panel">Loading request…</div></main>;
  }
  if (!request) {
    return <main className="workspace-page"><FormMessage>{error || "Blood request not found."}</FormMessage><Link to="/requests">Back to requests</Link></main>;
  }

  const isDonor = ["user", "donor", "requester"].includes(user.role);
  const isVolunteer = user.role === "volunteer";
  const isCoordinator = request.isOwner || ["hospital", "admin"].includes(user.role);
  const canCancel = request.canCancel && ["open", "in_progress"].includes(request.status);
  const canResolve = request.canUpdateStatus && ["open", "in_progress"].includes(request.status);
  const priorityOrder = { standard: 0, urgent: 1, emergency: 2 };
  const availableEscalations = ["urgent", "emergency"]
    .filter((priority) => priorityOrder[priority] > priorityOrder[request.priority]);
  const selectedEscalation = availableEscalations.includes(escalationPriority)
    ? escalationPriority
    : availableEscalations[0] || "";

  return (
    <main className="workspace-page">
      <div className="workspace-heading">
        <div>
          <span className="section-kicker">REQUEST DETAILS</span>
          <h1>{request.bloodGroup} · {componentNames[request.component]}</h1>
          <p>Request reference {request.id}</p>
        </div>
        <Link className="button button-secondary" to="/requests">Back to requests</Link>
      </div>

      <FormMessage>{error}</FormMessage>
      <FormMessage>{notificationWarning}</FormMessage>
      <FormMessage success>{assignmentMessage}</FormMessage>
      {request.isDemo && (
        <div className="demo-data-banner" role="note">
          Demo Data – Fictional Records. This request is not a real emergency and does not indicate real-world blood availability.
        </div>
      )}
      <section className="request-detail-panel">
        <div className="detail-status-row">
          <span className={`priority-pill ${request.priority}`}>{request.priority}</span>
          <span className={`request-status ${request.workflowStatus}`}>{request.workflowStatus.replaceAll("_", " ")}</span>
        </div>
        {request.hospitalVerificationStatus !== "verified" && (
          <p className="form-hint" role="status">
            Hospital verification: {request.hospitalVerificationStatus || "pending"}. Donors cannot respond until authorized hospital staff verify the request.
          </p>
        )}
        {user.role === "admin" && !request.hospitalId && request.hospitalName && (
          <div className="request-actions admin-request-hospital-assignment">
            <p>This request has a hospital name but is not linked to a hospital record. Select the verified record to assign it; name matching alone never links a request.</p>
            <HospitalAutocomplete
              id="admin-request-hospital"
              label="Link to verified hospital"
              placeholder="Search hospital name or city"
              value={hospitalSearch}
              onChange={(value) => {
                setHospitalSearch(value);
                if (selectedHospital?.name !== value) {
                  setSelectedHospital(null);
                }
              }}
              onSelect={(hospital) => {
                setSelectedHospital(hospital);
                setHospitalSearch(hospital.name);
              }}
              required
            />
            <button
              className="button button-primary"
              type="button"
              onClick={linkRequestToHospital}
              disabled={working || !selectedHospital}
            >
              {working ? "Linking…" : "Link request to hospital"}
            </button>
          </div>
        )}
        {user.role === "admin" && request.hospitalId && request.hospitalVerificationStatus === "pending" && (
          <div className="request-actions">
            <button className="button button-primary" type="button" onClick={() => reviewRequest("verified")} disabled={working}>
              Verify request
            </button>
            <input
              aria-label="Reason for rejecting this request"
              value={verificationReason}
              onChange={(event) => setVerificationReason(event.target.value)}
              placeholder="Reason required to reject"
              minLength="10"
              maxLength="300"
            />
            <button className="button button-secondary" type="button" onClick={() => reviewRequest("rejected")} disabled={working || verificationReason.trim().length < 10}>
              Reject request
            </button>
          </div>
        )}
        {request.priority === "emergency" && (
          <p className="emergency-service-note">
            Emergency priority is self-reported and sends an in-app attention alert to administrators only. It does not contact emergency services or dispatch responders. For immediate danger, contact local emergency services directly.
          </p>
        )}
        <dl className="request-facts">
          <div><dt>Blood group</dt><dd>{request.bloodGroup}</dd></div>
          <div><dt>Component</dt><dd>{componentNames[request.component]}</dd></div>
          <div><dt>Quantity</dt><dd>{request.quantity} units</dd></div>
          <div><dt>City</dt><dd>{request.city}</dd></div>
          <div><dt>Hospital</dt><dd>{request.hospitalName || "Not specified"}</dd></div>
          <div><dt>Needed by</dt><dd>{request.requiredBy ? new Date(request.requiredBy).toLocaleString() : "Not specified"}</dd></div>
          {isCoordinator && (
            <>
              <div><dt>Internal patient reference</dt><dd>{request.patientReference || "Not provided"}</dd></div>
              <div><dt>Patient name</dt><dd>{request.patientName || request.guestPatientName || "Not provided"}</dd></div>
              <div><dt>Contact number</dt><dd>{request.contactPhone || request.guestContactPhone || "Not provided"}</dd></div>
              <div className="wide-fact"><dt>Coordination notes</dt><dd>{request.notes || "No notes"}</dd></div>
            </>
          )}
        </dl>
        {isDonor
          && request.hospitalVerificationStatus === "verified"
          && ["open", "in_progress"].includes(request.status) && (
          <div className="response-action">
            <p>Responding means you may be available for follow-up. It does not confirm eligibility or compatibility; the care team will verify those.</p>
            <button className={`button ${request.myResponseStatus === "interested" ? "button-secondary" : "button-primary"}`} type="button" onClick={respond} disabled={working}>
              {working ? "Updating…" : request.myResponseStatus === "interested" ? "Withdraw my interest" : request.myResponseStatus === "withdrawn" ? "Respond again" : "I may be available"}
            </button>
            {request.myResponseStatus === "interested" && <span className="form-hint">Your interest has been shared with the request coordinator. Your phone is shared only if you opted in.</span>}
          </div>
        )}

        {isVolunteer && (
          ["open", "in_progress"].includes(request.status)
          || request.myVolunteerResponseStatus === "interested"
        ) && (
          <div className="response-action">
            <p>Offer non-clinical coordination support. This does not assign or dispatch you, and volunteers must not provide medical advice.</p>
            <label className="consent-toggle">
              <input
                type="checkbox"
                checked={shareVolunteerPhone}
                disabled={!user.phone && !request.myVolunteerSharePhone}
                onChange={(event) => setShareVolunteerPhone(event.target.checked)}
              />
              <span>
                <strong>Share my phone number with the request coordinator</strong>
                <small>Your phone stays private unless you opt in. You can withdraw the offer at any time.</small>
              </span>
            </label>
            {!user.phone && !request.myVolunteerSharePhone && (
              <span className="form-hint">Add a phone number to your profile before choosing to share it.</span>
            )}
            <button
              className={`button ${request.myVolunteerResponseStatus === "interested" ? "button-secondary" : "button-primary"}`}
              type="button"
              onClick={respondAsVolunteer}
              disabled={working}
            >
              {working ? "Updating…" : request.myVolunteerResponseStatus === "interested" ? "Withdraw volunteer offer" : request.myVolunteerResponseStatus === "withdrawn" ? "Offer help again" : "Offer coordination help"}
            </button>
            {request.myVolunteerResponseStatus === "interested"
              && request.myVolunteerSharePhone !== shareVolunteerPhone
              && (
                <button className="button button-secondary" type="button" onClick={updateVolunteerPhoneConsent} disabled={working}>
                  Save contact preference
                </button>
              )}
          </div>
        )}

        {(canCancel || canResolve) && (
          <div className="request-actions">
            {canResolve && request.status === "open" && (
              <button className="button button-secondary" type="button" onClick={() => updateStatus("in_progress")} disabled={working}>
                Mark in progress
              </button>
            )}
            {canResolve && (
              <button className="button button-primary" type="button" onClick={() => updateStatus("fulfilled")} disabled={working}>
                Mark fulfilled
              </button>
            )}
            {canCancel && (
              <button className="button button-secondary cancel-action" type="button" onClick={() => updateStatus("cancelled")} disabled={working}>
                Cancel request
              </button>
            )}
          </div>
        )}

        {request.canEscalate && availableEscalations.length > 0 && (
          <form className="priority-escalation-form" onSubmit={escalatePriority}>
            <span className="section-kicker">ESCALATE REQUEST PRIORITY</span>
            <label className="form-field" htmlFor="escalationPriority">
              <span>New priority</span>
              <select
                id="escalationPriority"
                value={selectedEscalation}
                onChange={(event) => setEscalationPriority(event.target.value)}
              >
                {availableEscalations.map((priority) => (
                  <option value={priority} key={priority}>{priority}</option>
                ))}
              </select>
            </label>
            <p className="form-hint">Priority can only be raised on an active request. Escalations are audited and are not clinical triage or emergency dispatch. Do not include patient-identifying information.</p>
            <button className="button button-primary" type="submit" disabled={working}>
              {working ? "Escalating…" : "Escalate priority"}
            </button>
          </form>
        )}
        {request.isOwner
          && ["user", "donor", "requester"].includes(user.role)
          && request.component === "packed_red_blood_cells"
          && request.hospitalVerificationStatus === "verified"
          && ["open", "in_progress"].includes(request.status) && (
          <div className="response-action">
            <p>Search opt-in donor profiles in this city using self-reported blood groups.</p>
            <Link className="button button-secondary" to={`/requests/${id}/donors`}>Find donors</Link>
          </div>
        )}
      </section>

      {isCoordinator && (
        <section className="responses-panel">
          <div className="section-header-row">
            <div>
              <span className="section-kicker">DONOR RESPONSES</span>
              <h2>Interested donors ({request.responses?.length || 0})</h2>
            </div>
          </div>
          {request.responses?.length ? (
            <div className="response-list">
              {request.responses.map((item) => (
                <article className="response-card" key={item.id}>
                  <div><strong>{item.donorName} {item.isDemo && <span className="demo-record-badge">DEMO · FICTIONAL</span>}</strong><span>Interested · {new Date(item.respondedAt).toLocaleDateString()}</span></div>
                  {item.phone ? <a href={`tel:${item.phone}`}>{item.phone}</a> : <span className="form-hint">Phone not shared</span>}
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-panel">No donor responses yet.</div>
          )}
        </section>
      )}

      {isCoordinator && request.volunteerResponses?.length > 0 && (
        <section className="responses-panel">
          <div className="section-header-row">
            <div>
              <span className="section-kicker">VOLUNTEER OFFERS</span>
              <h2>Volunteers offering coordination help ({request.volunteerResponses.length})</h2>
            </div>
          </div>
          <div className="response-list">
            {request.volunteerResponses.map((item) => (
              <article className="response-card" key={item.id}>
                <div><strong>{item.volunteerName} {item.isDemo && <span className="demo-record-badge">DEMO · FICTIONAL</span>}</strong><span>Offer received · {new Date(item.respondedAt).toLocaleDateString()}</span></div>
                {item.phone ? <a href={`tel:${item.phone}`}>{item.phone}</a> : <span className="form-hint">Phone not shared</span>}
              </article>
            ))}
          </div>
        </section>
      )}

      {isCoordinator && request.priorityHistory?.length > 0 && (
        <section className="timeline-panel">
          <span className="section-kicker">PRIORITY AUDIT HISTORY</span>
          <ol className="request-timeline">
            {request.priorityHistory.map((item, index) => (
              <li key={`${item.toPriority}-${item.changedAt}-${index}`}>
                <span className="timeline-dot" />
                <div>
                  <strong>{item.fromPriority ? `${item.fromPriority} → ${item.toPriority}` : `Initial priority: ${item.toPriority}`}</strong>
                  <time>{item.actor?.name ? `${item.actor.name} · ` : ""}{new Date(item.changedAt).toLocaleString()}</time>
                  <small>{item.reason}</small>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="timeline-panel">
        <span className="section-kicker">STATUS HISTORY</span>
        <ol className="request-timeline">
          {request.statusHistory.map((item, index) => (
            <li key={`${item.status}-${item.changedAt}-${index}`}>
              <span className="timeline-dot" />
              <div><strong>{item.status.replace("_", " ")}</strong><time>{new Date(item.changedAt).toLocaleString()}</time>{item.note && <small>{item.note}</small>}</div>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}

export default BloodRequestDetailPage;
