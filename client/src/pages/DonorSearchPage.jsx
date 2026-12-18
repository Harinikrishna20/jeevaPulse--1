import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { FormMessage, getErrorMessage } from "../components/FormControls.jsx";
import api from "../services/api.js";

function DonorSearchPage() {
  const { id } = useParams();
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadResults = useCallback(async () => {
    setError("");
    try {
      const { data } = await api.get(`/blood-requests/${id}/compatibility`);
      setResults(data);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not search donor profiles."));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadResults();
  }, [loadResults]);

  async function requestDonorResponse(donor) {
    setError("");
    setMessage("");
    setWorkingId(donor.id);
    try {
      const { data } = await api.post(`/blood-requests/${id}/compatibility/${donor.id}/contact`);
      setMessage(data.notificationSent
        ? "A private request was sent. The donor can choose whether to respond."
        : "This donor has already received a request for this blood request.");
      await loadResults();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not contact this donor."));
    } finally {
      setWorkingId("");
    }
  }

  return (
    <main className="workspace-page">
      <div className="workspace-heading">
        <div>
          <span className="section-kicker">DONOR SEARCH</span>
          <h1>Find donors</h1>
          <p>Search uses only active donor profiles that opted into limited matching by self-reported blood group and city.</p>
        </div>
        <Link className="button button-secondary" to={`/requests/${id}`}>Back to request</Link>
      </div>
      <FormMessage>{error}</FormMessage>
      <FormMessage success>{message}</FormMessage>
      {loading ? (
        <div className="empty-panel">Searching opt-in donor profiles…</div>
      ) : results ? (
        <>
          {results.safetyNotice && <p className="form-hint" role="note">{results.safetyNotice}</p>}
          {results.compatibilityAvailable && results.canContactDonors ? (
            <section className="responses-panel">
              <div className="section-header-row">
                <div>
                  <span className="section-kicker">SELF-REPORTED PROFILES</span>
                  <h2>{results.matchingDonorCount} matching donor{results.matchingDonorCount === 1 ? "" : "s"}</h2>
                  <p>{results.location} · {results.requestedBloodGroup}</p>
                </div>
              </div>
              {results.donors.length ? (
                <div className="response-list">
                  {results.donors.map((donor) => (
                    <article className="response-card" key={donor.id}>
                      <div>
                        <strong>{donor.name}</strong>
                        <span>{donor.bloodGroup} · {donor.location} · {donor.availability}</span>
                        <span>{donor.exactMatch ? "Exact self-reported group match" : "Rule-based group match"}</span>
                      </div>
                      <button
                        className="button button-secondary"
                        type="button"
                        disabled={Boolean(workingId) || donor.contactRequested}
                        onClick={() => requestDonorResponse(donor)}
                      >
                        {workingId === donor.id
                          ? "Sending…"
                          : donor.contactRequested
                            ? "Request sent"
                            : "Ask donor to review"}
                      </button>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="empty-panel">No opted-in donor profiles match this request right now.</div>
              )}
            </section>
          ) : !results.compatibilityAvailable ? (
            <div className="empty-panel">Donor search is not available for this blood component.</div>
          ) : null}
          <p className="form-hint">
            This is a preliminary coordination aid, not a medical compatibility decision. Donor contact details stay private, and a qualified hospital blood bank must confirm eligibility and compatibility.
          </p>
        </>
      ) : null}
    </main>
  );
}

export default DonorSearchPage;
