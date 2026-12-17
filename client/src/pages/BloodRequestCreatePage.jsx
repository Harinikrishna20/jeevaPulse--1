import { useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api.js";
import { FormField, FormMessage, FormPage, getErrorMessage } from "../components/FormControls.jsx";

const bloodGroups = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const components = [
  ["whole_blood", "Whole blood"],
  ["packed_red_blood_cells", "Packed red blood cells"],
  ["platelets", "Platelets"],
  ["plasma", "Plasma"],
];

function BloodRequestCreatePage() {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [priority, setPriority] = useState("standard");

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    const form = new FormData(event.currentTarget);
    const data = {
      bloodGroup: form.get("bloodGroup"),
      component: form.get("component"),
      quantity: Number(form.get("quantity")),
      priority,
      city: form.get("city").trim(),
      patientReference: form.get("patientReference").trim(),
      notes: form.get("notes").trim(),
    };
    const requiredBy = form.get("requiredBy");
    const hospitalName = form.get("hospitalName")?.trim();
    const priorityReason = form.get("priorityReason")?.trim();
    if (priorityReason) {
      data.priorityReason = priorityReason;
    }
    if (requiredBy) {
      data.requiredBy = new Date(requiredBy).toISOString();
    }
    if (hospitalName) {
      data.hospitalName = hospitalName;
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
      eyebrow="NEW BLOOD REQUEST"
      title="Create a request"
      description="Enter the details confirmed by a qualified healthcare professional."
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
        {priority !== "standard" && (
          <FormField id="priorityReason" label="Priority reason (10–300 characters)" required>
            <textarea id="priorityReason" name="priorityReason" rows="3" minLength="10" maxLength="300" required />
          </FormField>
        )}
        <FormField id="city" label="City" required>
          <input id="city" name="city" type="text" maxLength="100" required />
        </FormField>
        <FormField id="requiredBy" label="Needed by (optional)">
          <input id="requiredBy" name="requiredBy" type="datetime-local" min={new Date(Date.now() + 60000).toISOString().slice(0, 16)} />
        </FormField>
        <FormField id="patientReference" label="Internal patient reference (optional)">
          <input id="patientReference" name="patientReference" type="text" maxLength="80" />
        </FormField>
        <p className="form-hint">Use only a non-identifying internal reference. Do not enter a patient's name, phone number, address, or medical details.</p>
        <FormField id="hospitalName" label="Hospital name (optional)">
          <input id="hospitalName" name="hospitalName" type="text" maxLength="120" />
        </FormField>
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
