import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { FormMessage, getErrorMessage } from "../components/FormControls.jsx";
import api from "../services/api.js";

function DonationCertificatePage() {
  const { id } = useParams();
  const [certificate, setCertificate] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api.get(`/donations/${id}/certificate`)
      .then(({ data }) => {
        if (active) {
          setCertificate(data.certificate);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(getErrorMessage(requestError, "Could not load this donation acknowledgment."));
        }
      });
    return () => {
      active = false;
    };
  }, [id]);

  if (!certificate) {
    return (
      <main className="workspace-page certificate-page">
        <FormMessage>{error}</FormMessage>
        {!error && <div className="empty-panel">Loading donation acknowledgment…</div>}
        <Link to="/donations">Back to donations</Link>
      </main>
    );
  }

  return (
    <main className="workspace-page certificate-page">
      {certificate.isDemo && (
        <div className="demo-data-banner" role="note">
          Demo Data – Fictional Records. This acknowledgment is generated from fictional demo data and is not proof of an actual donation.
        </div>
      )}
      <div className="certificate-card">
        <span className="section-kicker">JEEVAPULSE DONATION RECORD</span>
        <h1>Verified donation acknowledgment</h1>
        <p className="certificate-intro">This record acknowledges a donation reported by the donor and confirmed by the organization listed below.</p>
        <dl className="certificate-facts">
          <div><dt>Donor</dt><dd>{certificate.donorName}</dd></div>
          <div><dt>Organization</dt><dd>{certificate.organizationName}</dd></div>
          <div><dt>Donation date</dt><dd>{new Date(certificate.donationDate).toLocaleDateString(undefined, { timeZone: "UTC" })}</dd></div>
          <div><dt>Verified on</dt><dd>{new Date(certificate.verifiedAt).toLocaleDateString()}</dd></div>
          <div><dt>Verified by</dt><dd>{certificate.verifiedBy}</dd></div>
          <div><dt>Record number</dt><dd>{certificate.certificateNumber}</dd></div>
        </dl>
        <p className="certificate-disclaimer">This is a JeevaPulse platform acknowledgment, not a medical or government certificate. It does not establish donor eligibility, clinical suitability, or transfusion compatibility.</p>
      </div>
      <div className="certificate-actions">
        <button className="button button-primary certificate-print-action" type="button" onClick={() => window.print()}>Print or save as PDF</button>
        <Link className="button button-secondary certificate-print-action" to="/donations">Back to donations</Link>
      </div>
    </main>
  );
}

export default DonationCertificatePage;
