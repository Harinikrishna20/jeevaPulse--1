import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../services/api.js";
import { FormField, FormMessage, FormPage, getErrorMessage } from "../components/FormControls.jsx";

function DonorProfilePage() {
  const [donor, setDonor] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    api.get("/donors/me")
      .then(({ data }) => {
        if (active) {
          setDonor(data);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(getErrorMessage(requestError, "Could not load donor settings."));
        }
      });
    return () => {
      active = false;
    };
  }, []);

  async function saveProfile(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setSaving(true);
    const formData = new FormData(event.currentTarget);
    const data = {
      availability: formData.get("availability"),
      shareContactOnResponse: formData.get("shareContactOnResponse") === "on",
      lastDonationAt: formData.get("lastDonationAt") || "",
    };
    try {
      const { data: updated } = await api.patch("/donors/me", data);
      setDonor(updated);
      setMessage("Donor settings updated.");
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not update donor settings."));
    } finally {
      setSaving(false);
    }
  }

  if (!donor) {
    return (
      <FormPage eyebrow="DONOR SETTINGS" title="Donor availability" description="Loading your donor profile…">
        <FormMessage>{error}</FormMessage>
      </FormPage>
    );
  }

  const dateValue = donor.profile.lastDonationAt
    ? new Date(donor.profile.lastDonationAt).toISOString().slice(0, 10)
    : "";

  return (
    <FormPage
      eyebrow="DONOR SETTINGS"
      title="Availability and privacy"
      description="Control whether you are open to contact about requests and choose what contact details to share."
      footer={<><Link to="/my-responses">View my responses</Link> · <Link to="/profile">Edit general profile</Link></>}
    >
      <div className="donor-summary">
        <span className="donor-summary-label">Profile information</span>
        <strong>{donor.user.fullName}</strong>
        <span>{donor.user.bloodGroup || "Blood group not provided"} · {donor.user.city || "City not provided"}</span>
      </div>
      <form className="account-form" onSubmit={saveProfile}>
        <FormMessage>{error}</FormMessage>
        <FormMessage success>{message}</FormMessage>
        <FormField id="availability" label="Availability" required>
          <select id="availability" name="availability" defaultValue={donor.profile.availability}>
            <option value="available">Available to receive request contact</option>
            <option value="unavailable">Unavailable</option>
            <option value="paused">Pause contact for now</option>
          </select>
        </FormField>
        <FormField id="lastDonationAt" label="Last donation date (self-reported, optional)">
          <input id="lastDonationAt" name="lastDonationAt" type="date" defaultValue={dateValue} max={new Date().toISOString().slice(0, 10)} />
        </FormField>
        <label className="consent-toggle">
          <input
            type="checkbox"
            name="shareContactOnResponse"
            defaultChecked={donor.profile.shareContactOnResponse}
          />
          <span>
            <strong>Share my phone number when I respond</strong>
            <small>Your phone is hidden from requesters unless you enable this and respond to their request.</small>
          </span>
        </label>
        <p className="form-hint">
          Availability and donation date are self-reported. JeevaPulse does not determine donor eligibility or transfusion compatibility. Confirm both with qualified healthcare professionals.
        </p>
        <button className="button button-primary form-submit" type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save donor settings"}
        </button>
      </form>
    </FormPage>
  );
}

export default DonorProfilePage;
