import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import HospitalAutocomplete from "../components/HospitalAutocomplete.jsx";
import { EmptyState, GlassCard, LoadingState, PageHeader, StatusBadge } from "../components/DesignSystem.jsx";
import { FormMessage, getErrorMessage } from "../components/FormControls.jsx";
import api from "../services/api.js";

export function HospitalsDirectoryPage() {
  const navigate = useNavigate();

  return (
    <main className="workspace-page jp-hospital-directory-page">
      <PageHeader
        eyebrow="VERIFIED HOSPITAL DIRECTORY"
        title="Find a hospital"
        description="Search hospitals by name, address, city or state. Only administrator-verified hospital records are listed."
      />
      <div className="jp-hospital-directory-search">
        <p>Hospital details are submitted by users or migrated from existing organization records, then reviewed by an administrator. Missing address and contact information is not inferred.</p>
        <HospitalAutocomplete
          id="hospital-directory-search"
          label="Hospital or blood bank"
          onSelect={(hospital) => navigate(`/hospitals/${hospital.id}`)}
        />
      </div>
    </main>
  );
}

export function HospitalDetailsPage() {
  const { id } = useParams();
  const [hospital, setHospital] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    api.get(`/hospitals/${id}`)
      .then(({ data }) => {
        if (active) {
          setHospital(data.hospital);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(getErrorMessage(requestError, "Could not load this hospital."));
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

  return (
    <main className="workspace-page jp-hospital-directory-page">
      <PageHeader
        eyebrow="FACILITY PROFILE"
        title={loading ? "Loading hospital…" : hospital?.name || "Hospital details"}
        description="Public directory details include verified organization information only."
        actions={<Link className="button button-secondary" to="/hospitals">Back to directory</Link>}
      />
      {loading ? (
        <LoadingState label="Loading verified facility details…" />
      ) : error ? (
        <>
          <FormMessage>{error}</FormMessage>
          <EmptyState title="Facility details unavailable">
            This facility may no longer be active or verified.
          </EmptyState>
        </>
      ) : (
        <GlassCard className="jp-hospital-detail-card">
          <StatusBadge status="success">Verified JeevaPulse hospital</StatusBadge>
          <h2>{hospital.name}</h2>
          <dl className="jp-hospital-detail-facts">
            <div>
              <dt>Location</dt>
              <dd>{[hospital.city, hospital.state].filter(Boolean).join(", ") || "Location not provided"}</dd>
            </div>
            <div>
              <dt>Address</dt>
              <dd>{hospital.address || "Street address not available"}</dd>
            </div>
            <div>
              <dt>Contact number</dt>
              <dd>{hospital.contactNumber || "Not provided"}</dd>
            </div>
            <div>
              <dt>Blood bank</dt>
              <dd>{hospital.bloodBankAvailable ? "Available" : "Not listed"}</dd>
            </div>
          </dl>
          <p>Contact details and patient-specific coordination are shared only through the appropriate JeevaPulse workflows.</p>
        </GlassCard>
      )}
    </main>
  );
}
