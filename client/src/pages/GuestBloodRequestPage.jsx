import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import HospitalAutocomplete from "../components/HospitalAutocomplete.jsx";
import { FormField, FormMessage, FormPage, getErrorMessage } from "../components/FormControls.jsx";
import api from "../services/api.js";

const bloodGroups = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const components = [
  ["whole_blood", "Whole blood"],
  ["packed_red_blood_cells", "Packed red blood cells"],
  ["platelets", "Platelets"],
  ["plasma", "Plasma"],
];

function GuestBloodRequestPage() {
  const navigate = useNavigate();
  const [priority, setPriority] = useState("standard");
  const [city, setCity] = useState("");
  const [hospitalName, setHospitalName] = useState("");
  const [hospitalId, setHospitalId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    const form = new FormData(event.currentTarget);
    const requiredBy = form.get("requiredBy");
    const data = {
      patientName: form.get("patientName").trim(),
      contactPhone: form.get("contactPhone").trim(),
      bloodGroup: form.get("bloodGroup"),
      component: form.get("component"),
      quantity: Number(form.get("quantity")),
      priority,
      city: city.trim(),
      hospitalName: hospitalName.trim(),
      ...(hospitalId ? { hospitalId } : {}),
      ...(requiredBy ? { requiredBy: new Date(requiredBy).toISOString() } : {}),
    };

    try {
      const { data: result } = await api.post("/blood-requests/guest", data);
      navigate(`/requests/track#${result.trackingToken}`, {
        replace: true,
        state: { notificationWarning: result.notificationWarning || "" },
      });
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not submit the request. Please try again."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <FormPage
      eyebrow="QUICK EMERGENCY REQUEST"
      title="Request blood without an account"
      description="Share the details needed to coordinate a request. The patient's name and contact number are visible only through your secure tracking link."
      footer={<>Already have an account? <Link to="/login">Sign in</Link></>}
    >
      <form className="account-form" onSubmit={handleSubmit}>
        <FormMessage>{error}</FormMessage>
        <FormField id="patientName" label="Patient name (private)" required>
          <input id="patientName" name="patientName" autoComplete="name" minLength="2" maxLength="80" required />
        </FormField>
        <FormField id="contactPhone" label="Contact number (not OTP verified)" type="tel" required>
          <input
            id="contactPhone"
            name="contactPhone"
            type="tel"
            autoComplete="tel"
            pattern="[+()0-9 .-]{7,20}"
            maxLength="20"
            required
          />
        </FormField>
        <FormField id="bloodGroup" label="Requested blood group" required>
          <select id="bloodGroup" name="bloodGroup" defaultValue="" required>
            <option value="" disabled>Select a group</option>
            {bloodGroups.map((group) => <option value={group} key={group}>{group}</option>)}
          </select>
        </FormField>
        <FormField id="component" label="Blood component" required>
          <select id="component" name="component" defaultValue="whole_blood" required>
            {components.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select>
        </FormField>
        <FormField id="quantity" label="Units required" type="number" required>
          <input id="quantity" name="quantity" type="number" min="1" max="1000" step="1" required />
        </FormField>
        <FormField id="priority" label="Urgency" required>
          <select id="priority" name="priority" value={priority} onChange={(event) => setPriority(event.target.value)}>
            <option value="standard">Standard</option>
            <option value="urgent">Urgent</option>
            <option value="emergency">Emergency</option>
          </select>
        </FormField>
        <FormField id="city" label="City or area" required>
          <input id="city" name="city" value={city} onChange={(event) => setCity(event.target.value)} maxLength="100" required />
        </FormField>
        <HospitalAutocomplete
          id="hospitalName"
          name="hospitalName"
          label="Hospital"
          placeholder="Search registered hospitals or enter a name"
          value={hospitalName}
          onChange={(value) => {
            setHospitalName(value);
            setHospitalId("");
          }}
          onSelect={(hospital) => {
            setHospitalId(hospital.id);
            setHospitalName(hospital.name);
            if (hospital.city) {
              setCity(hospital.city);
            }
          }}
          required
        />
        <FormField id="requiredBy" label="Needed by (optional)">
          <input
            id="requiredBy"
            name="requiredBy"
            type="datetime-local"
            min={new Date(Date.now() + 60000).toISOString().slice(0, 16)}
          />
        </FormField>
        <div className="form-hint" role="note">
          No OTP service is configured, so this phone number is not verified. Your tracking link is shown once after submission; save it and do not share it. The link expires after 30 days.
        </div>
        <div className="form-hint" role="note">
          Urgency is self-reported and does not alert emergency services or dispatch responders. For immediate danger, contact local emergency services directly. A qualified healthcare professional must confirm blood group, compatibility, eligibility, and release.
        </div>
        <button className="button button-primary form-submit" type="submit" disabled={submitting}>
          {submitting ? "Submitting request…" : "Submit emergency request"}
        </button>
      </form>
    </FormPage>
  );
}

export default GuestBloodRequestPage;
