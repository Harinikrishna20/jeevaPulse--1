import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../services/api.js";
import { FormMessage, getErrorMessage } from "../components/FormControls.jsx";

function VolunteerOffersPage() {
  const [items, setItems] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api.get("/volunteers/me/responses")
      .then(({ data }) => {
        if (active) {
          setItems(data.items);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(getErrorMessage(requestError, "Could not load your volunteer offers."));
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
  }, []);

  return (
    <main className="workspace-page">
      <div className="workspace-heading">
        <div>
          <span className="section-kicker">VOLUNTEER ACTIVITY</span>
          <h1>My volunteer offers</h1>
          <p>Track requests where you offered non-clinical coordination support. Offers do not assign or dispatch volunteers.</p>
        </div>
        <Link className="button button-secondary" to="/requests">Browse active requests</Link>
      </div>
      <FormMessage>{error}</FormMessage>
      {loading ? (
        <div className="empty-panel">Loading your volunteer offers…</div>
      ) : items.length === 0 ? (
        <div className="empty-panel"><strong>No volunteer offers yet</strong><span>Requests you offer to help with will appear here.</span></div>
      ) : (
        <div className="response-list">
          {items.map((item) => (
            <Link className="response-card response-link" to={`/requests/${item.request._id}`} key={item.id}>
              <div>
                <strong>{item.request.bloodGroup} · {componentName(item.request.component)}</strong>
                <span>{item.request.city} · {item.request.quantity} units</span>
              </div>
              <span className={`request-status ${item.status}`}>{item.status}</span>
              <span>{item.request.status.replace("_", " ")}</span>
              <span className="form-hint">{item.sharePhone ? "Phone shared with coordinator" : "Phone kept private"}</span>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}

function componentName(value) {
  return {
    whole_blood: "Whole blood",
    packed_red_blood_cells: "Packed red blood cells",
    platelets: "Platelets",
    plasma: "Plasma",
  }[value] || value;
}

export default VolunteerOffersPage;
