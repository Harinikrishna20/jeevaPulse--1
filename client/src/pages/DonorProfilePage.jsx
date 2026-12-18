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
      bloodGroup: formData.get("bloodGroup"),
      phone: formData.get("phone").trim(),
      city: formData.get("city").trim(),
      availability: formData.get("availability"),
      shareContactOnResponse: formData.get("shareContactOnResponse") === "on",
      shareInMatchDirectory: formData.get("shareInMatchDirectory") === "on",
      lastDonationAt: formData.get("lastDonationAt") || "",
    };
    try {
      const { data: updated } = await api.patch("/donors/me", data);
      setDonor(updated);
      setMessage("Your donation profile is saved. You can update your availability at any time.");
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
      className="common-user-page"
      eyebrow="DONOR SETTINGS"
      title="Donate blood"
      description="Complete your donor details when you are ready. You can also request blood from this same account."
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
        <FormField id="bloodGroup" label="Blood group (self-reported)" required>
          <select id="bloodGroup" name="bloodGroup" defaultValue={donor.user.bloodGroup} required>
            <option value="" disabled>Select a blood group</option>
            {["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((group) => (
              <option value={group} key={group}>{group}</option>
            ))}
          </select>
        </FormField>
        <FormField id="phone" label="Contact number" type="tel" required>
          <input id="phone" name="phone" type="tel" minLength="7" maxLength="20" defaultValue={donor.user.phone} autoComplete="tel" required />
        </FormField>
        <FormField id="city" label="Current location (city)" required>
          <input id="city" name="city" type="text" maxLength="100" defaultValue={donor.user.city} autoComplete="address-level2" required />
        </FormField>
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
        <label className="consent-toggle">
          <input
            type="checkbox"
            name="shareInMatchDirectory"
            defaultChecked={donor.profile.shareInMatchDirectory}
          />
          <span>
            <strong>Show my profile in compatible donor suggestions</strong>
            <small>When available, your name, self-reported blood group and city may be shown to an owner of a hospital-verified matching request. Your phone and email remain private.</small>
          </span>
        </label>
        <p className="form-hint">
          Availability and donation date are self-reported. JeevaPulse does not determine donor eligibility or transfusion compatibility. Confirm both with qualified healthcare professionals.
        </p>
        <button className="button button-primary form-submit" type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save donation profile"}
        </button>
      </form>
    </FormPage>
  );
}

export default DonorProfilePage;
