import { useCallback, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { FormMessage, FormPage, getErrorMessage } from "../components/FormControls.jsx";
import api from "../services/api.js";

const componentNames = {
  whole_blood: "Whole blood",
  packed_red_blood_cells: "Packed red blood cells",
  platelets: "Platelets",
  plasma: "Plasma",
};

function GuestRequestTrackingPage() {
  const location = useLocation();
  const token = location.hash.slice(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [notificationWarning] = useState(location.state?.notificationWarning || "");

  const loadRequest = useCallback(async () => {
    setError("");
    const result = await api.post("/blood-requests/guest/track", { token });
    setData(result.data);
  }, [token]);

  useEffect(() => {
    let active = true;
    if (!/^[a-f0-9]{64}$/i.test(token)) {
      setError("This tracking link is missing or invalid. Use the complete link provided when the request was submitted.");
      setLoading(false);
      return undefined;
    }

    api.post("/blood-requests/guest/track", { token })
      .then(({ data: result }) => {
        if (active) {
          setData(result);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(getErrorMessage(requestError, "Could not load request tracking."));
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
  }, [token]);

  async function refresh() {
    setWorking(true);
    setNotice("");
    try {
      await loadRequest();
      setNotice("Request status refreshed.");
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not refresh request tracking."));
    } finally {
      setWorking(false);
    }
  }

  async function cancelRequest() {
    setWorking(true);
    setError("");
    setNotice("");
    try {
      await api.post(`/blood-requests/${data.request.id}/guest-cancel`, { token });
      setConfirmCancel(false);
      await loadRequest();
      setNotice("The request was cancelled.");
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not cancel this request."));
    } finally {
      setWorking(false);
    }
  }

  async function copyTrackingLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setNotice("Secure tracking link copied. Keep it private.");
    } catch {
      setError("Could not copy the link. Copy it from your browser address bar and keep it private.");
    }
  }

  if (loading) {
    return <main className="workspace-page"><div className="empty-panel">Loading secure request tracking…</div></main>;
  }

  if (!data) {
    return (
      <FormPage
        eyebrow="SECURE REQUEST TRACKING"
        title="Tracking link unavailable"
        description={error || "Open the complete tracking link from your submission confirmation."}
        footer={<Link to="/requests/quick">Create a new request</Link>}
      />
    );
  }

  const { request, responses, volunteerResponses, trackingExpiresAt } = data;
  return (
    <main className="workspace-page">
      <div className="workspace-heading">
        <div>
          <span className="section-kicker">SECURE REQUEST TRACKING</span>
          <h1>{request.bloodGroup} · {componentNames[request.component]}</h1>
          <p>Request reference {request.id}</p>
        </div>
        <button className="button button-secondary" type="button" onClick={refresh} disabled={working}>
          {working ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      <FormMessage>{error}</FormMessage>
      <FormMessage success>{notice}</FormMessage>
      <FormMessage>{notificationWarning}</FormMessage>
      {request.isDemo && <div className="demo-data-banner">Demo record — not a real emergency.</div>}

      <section className="request-detail-panel">
        <div className="detail-status-row">
          <span className={`priority-pill ${request.priority}`}>{request.priority}</span>
          <span className={`request-status ${request.status}`}>{request.status.replace("_", " ")}</span>
        </div>
        {request.priority === "emergency" && (
          <p className="emergency-service-note">
            Emergency priority does not contact emergency services or dispatch responders. For immediate danger, contact local emergency services directly.
          </p>
        )}
        <dl className="request-facts">
          <div><dt>Patient</dt><dd>{request.guestPatientName}</dd></div>
          <div><dt>Contact number</dt><dd>{request.guestContactPhone}</dd></div>
          <div><dt>Blood group</dt><dd>{request.bloodGroup}</dd></div>
          <div><dt>Component</dt><dd>{componentNames[request.component]}</dd></div>
          <div><dt>Units required</dt><dd>{request.quantity}</dd></div>
          <div><dt>City</dt><dd>{request.city}</dd></div>
          <div><dt>Hospital</dt><dd>{request.hospitalName || "Not specified"}</dd></div>
          <div><dt>Needed by</dt><dd>{request.requiredBy ? new Date(request.requiredBy).toLocaleString() : "Not specified"}</dd></div>
          <div><dt>Access expires</dt><dd>{trackingExpiresAt ? new Date(trackingExpiresAt).toLocaleString() : "Not specified"}</dd></div>
        </dl>
        <div className="request-actions">
          <button className="button button-secondary" type="button" onClick={copyTrackingLink}>Copy secure tracking link</button>
          {request.canCancel && !confirmCancel && (
            <button className="button button-secondary cancel-action" type="button" onClick={() => setConfirmCancel(true)}>
              Cancel request
            </button>
          )}
          {request.canCancel && confirmCancel && (
            <>
              <span className="form-hint">Cancel this request? The secure link verifies your access.</span>
              <button className="button button-primary" type="button" onClick={cancelRequest} disabled={working}>
                Confirm cancellation
              </button>
              <button className="button button-secondary" type="button" onClick={() => setConfirmCancel(false)} disabled={working}>
                Keep request open
              </button>
            </>
          )}
        </div>
      </section>

      <section className="responses-panel">
        <div className="section-header-row">
          <div>
            <span className="section-kicker">DONOR RESPONSES</span>
            <h2>People who may be available</h2>
          </div>
          <span>{responses.length} response{responses.length === 1 ? "" : "s"}</span>
        </div>
        {responses.length === 0 ? (
          <div className="empty-panel">No donor responses yet. Refresh this page later to check for updates.</div>
        ) : (
          <div className="response-list">
            {responses.map((item) => (
              <article className="response-card" key={item.id}>
                <strong>{item.donorName}</strong>
                <span>{item.phone ? item.phone : "Contact number not shared by donor"}</span>
                <time dateTime={item.respondedAt}>{new Date(item.respondedAt).toLocaleString()}</time>
              </article>
            ))}
          </div>
        )}
      </section>

      {volunteerResponses.length > 0 && (
        <section className="responses-panel">
          <div className="section-header-row">
            <div>
              <span className="section-kicker">COORDINATION OFFERS</span>
              <h2>Volunteer responses</h2>
            </div>
            <span>{volunteerResponses.length} offer{volunteerResponses.length === 1 ? "" : "s"}</span>
          </div>
          <div className="response-list">
            {volunteerResponses.map((item) => (
              <article className="response-card" key={item.id}>
                <strong>{item.volunteerName}</strong>
                <span>{item.phone ? item.phone : "Contact number not shared by volunteer"}</span>
              </article>
            ))}
          </div>
        </section>
      )}
      <p className="form-hint">Anyone with this tracking link can view private request details and cancel an active request. Do not share it publicly. Phone ownership was not verified because OTP is not configured.</p>
    </main>
  );
}

export default GuestRequestTrackingPage;
