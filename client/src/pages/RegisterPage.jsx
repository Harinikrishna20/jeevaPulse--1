import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FormField, FormMessage, FormPage, getErrorMessage } from "../components/FormControls.jsx";
import { useAuth } from "../context/AuthContext.jsx";

const roles = [
  ["donor", "Blood donor"],
  ["requester", "Blood requester"],
  ["hospital", "Hospital (verification required)"],
  ["blood_bank", "Blood bank (verification required)"],
  ["volunteer", "Volunteer"],
];

const bloodGroups = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [values, setValues] = useState({
    fullName: "",
    email: "",
    password: "",
    role: "donor",
    phone: "",
    city: "",
    bloodGroup: "",
    organizationName: "",
  });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const isOrganization = ["hospital", "blood_bank"].includes(values.role);

  function update(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    const details = {
      fullName: values.fullName.trim(),
      email: values.email.trim().toLowerCase(),
      password: values.password,
      role: values.role,
    };
    for (const field of ["phone", "city"]) {
      if (values[field].trim()) {
        details[field] = values[field].trim();
      }
    }
    if (values.role === "donor" && values.bloodGroup) {
      details.bloodGroup = values.bloodGroup;
    }
    if (isOrganization) {
      details.organizationName = values.organizationName.trim();
    }

    try {
      await register(details);
      navigate("/dashboard", { replace: true });
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not connect to JeevaPulse. Check the API and try again."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <FormPage
      eyebrow="JOIN THE COMMUNITY"
      title="Create your account"
      description="Your account helps your community coordinate responsibly."
      footer={<>Already registered? <Link to="/login">Sign in</Link></>}
    >
      <form className="account-form" onSubmit={handleSubmit}>
        <FormMessage>{error}</FormMessage>
        <FormField id="fullName" label="Full name" value={values.fullName} onChange={(event) => update("fullName", event.target.value)} required autoComplete="name" />
        <FormField id="email" label="Email address" type="email" value={values.email} onChange={(event) => update("email", event.target.value)} required autoComplete="email" />
        <FormField id="password" label="Password (at least 8 characters)" type="password" value={values.password} onChange={(event) => update("password", event.target.value)} required autoComplete="new-password" />
        <FormField id="role" label="I am registering as" required>
          <select id="role" name="role" value={values.role} onChange={(event) => update("role", event.target.value)}>
            {roles.map(([role, label]) => <option value={role} key={role}>{label}</option>)}
          </select>
        </FormField>
        {values.role === "donor" && (
          <FormField id="bloodGroup" label="Blood group (optional; self-reported)">
            <select id="bloodGroup" name="bloodGroup" value={values.bloodGroup} onChange={(event) => update("bloodGroup", event.target.value)}>
              <option value="">Select later</option>
              {bloodGroups.map((group) => <option value={group} key={group}>{group}</option>)}
            </select>
          </FormField>
        )}
        {isOrganization && (
          <>
            <FormField id="organizationName" label="Organization name" value={values.organizationName} onChange={(event) => update("organizationName", event.target.value)} required />
            <p className="form-hint">Organization accounts remain restricted until an administrator verifies them.</p>
          </>
        )}
        <FormField id="phone" label="Phone number (optional)" type="tel" value={values.phone} onChange={(event) => update("phone", event.target.value)} autoComplete="tel" />
        <FormField id="city" label="City (optional)" value={values.city} onChange={(event) => update("city", event.target.value)} autoComplete="address-level2" />
        <p className="form-hint">A self-reported blood group is not medical verification or a compatibility decision.</p>
        <button className="button button-primary form-submit" type="submit" disabled={submitting}>
          {submitting ? "Creating account…" : "Create account"}
        </button>
      </form>
    </FormPage>
  );
}

export default RegisterPage;
