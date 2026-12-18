import { useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api.js";
import { FormField, FormMessage, FormPage, getErrorMessage } from "../components/FormControls.jsx";
import HospitalAutocomplete from "../components/HospitalAutocomplete.jsx";
import { useAuth } from "../context/AuthContext.jsx";

const bloodGroups = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const components = [
  ["whole_blood", "Whole blood"],
  ["packed_red_blood_cells", "Packed red blood cells"],
  ["platelets", "Platelets"],
  ["plasma", "Plasma"],
];

function BloodRequestCreatePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [priority, setPriority] = useState("standard");
  const [city, setCity] = useState("");
  const [hospitalName, setHospitalName] = useState("");
  const [hospitalId, setHospitalId] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    if (!hospitalId) {
      setError("Select an active, verified hospital from the suggestions before submitting.");
      return;
    }
    setSubmitting(true);
    const form = new FormData(event.currentTarget);
    const data = {
      bloodGroup: form.get("bloodGroup"),
      component: form.get("component"),
      quantity: Number(form.get("quantity")),
      priority,
      city: form.get("city").trim(),
      patientName: form.get("patientName").trim(),
      contactPhone: form.get("contactPhone").trim(),
      notes: form.get("notes").trim(),
    };
    data.hospitalId = hospitalId;
    const requiredBy = form.get("requiredBy");
    if (requiredBy) {
      data.requiredBy = new Date(requiredBy).toISOString();
    }
    try {
      const { data: result } = await api.post("/blood-requests", data);
      navigate(`/requests/${result.request.id}`);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not create the request."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <FormPage
      className="common-user-page"
      eyebrow="REQUEST BLOOD"
      title="Create a blood request"
      description="Submit the details needed to coordinate a response. Patient and contact details are private to authorized request participants."
      footer="A request can be cancelled by its creator while it is open or in progress."
    >
      <form className="account-form" onSubmit={handleSubmit}>
        <FormMessage>{error}</FormMessage>
        <FormField id="bloodGroup" label="Requested blood group" required>
          <select id="bloodGroup" name="bloodGroup" defaultValue="" required>
            <option value="" disabled>Select a group</option>
            {bloodGroups.map((group) => <option value={group} key={group}>{group}</option>)}
          </select>
        </FormField>
        <FormField id="component" label="Blood component" required>
          <select id="component" name="component" defaultValue="" required>
            <option value="" disabled>Select a component</option>
            {components.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select>
        </FormField>
        <FormField id="quantity" label="Quantity (units)" type="number" required>
          <input id="quantity" name="quantity" type="number" min="1" max="1000" step="1" required />
        </FormField>
        <FormField id="priority" label="Priority" required>
          <select id="priority" name="priority" value={priority} onChange={(event) => setPriority(event.target.value)}>
            <option value="standard">Standard</option>
            <option value="urgent">Urgent</option>
            <option value="emergency">Emergency</option>
          </select>
        </FormField>
        <HospitalAutocomplete
          id="hospitalName"
          name="hospitalName"
          label="Hospital"
          placeholder="Search verified hospitals by name or location"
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
          sourceNote="Suggestions are active, verified JeevaPulse hospital records. A typed name alone cannot assign a request."
          required
        />
        {hospitalName && !hospitalId && (
          <p className="form-hint">Select a verified hospital suggestion to continue. If your hospital is missing, contact an administrator to add and verify it.</p>
        )}
        <FormField id="city" label="Hospital location (city)" required>
          <input id="city" name="city" type="text" maxLength="100" required value={city} onChange={(event) => setCity(event.target.value)} />
        </FormField>
        <FormField id="requiredBy" label="Required by" required>
          <input id="requiredBy" name="requiredBy" type="datetime-local" min={new Date(Date.now() + 60000).toISOString().slice(0, 16)} required />
        </FormField>
        <FormField id="patientName" label="Patient name" required>
          <input id="patientName" name="patientName" type="text" minLength="2" maxLength="80" autoComplete="name" required />
        </FormField>
        <FormField id="contactPhone" label="Contact number" type="tel" required>
          <input id="contactPhone" name="contactPhone" type="tel" minLength="7" maxLength="20" defaultValue={user.phone || ""} autoComplete="tel" required />
        </FormField>
        <p className="form-hint">Patient and contact details are only returned to the request owner, authorized facilities and administrators. Donors see public coordination information only.</p>
        <FormField id="notes" label="Coordination notes (optional)">
          <textarea id="notes" name="notes" rows="3" maxLength="500" />
        </FormField>
        <p className="form-hint">The selected blood group and component are not compatibility decisions. A qualified professional must confirm compatibility, eligibility, and release.</p>
        <p className="form-hint">
          {priority === "emergency"
            ? "Emergency priority sends an in-app attention alert to administrators only; it does not contact emergency services or dispatch responders. For immediate danger, contact local emergency services directly."
            : "Priority is self-reported and does not alert emergency services. For immediate danger, contact local emergency services directly."}
        </p>
        <button className="button button-primary form-submit" type="submit" disabled={submitting}>
          {submitting ? "Creating request…" : "Create blood request"}
        </button>
      </form>
    </FormPage>
  );
}

export default BloodRequestCreatePage;
