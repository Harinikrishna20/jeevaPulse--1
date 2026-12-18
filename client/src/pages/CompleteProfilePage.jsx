import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import api from "../services/api.js";
import { FormField, FormMessage, FormPage, getErrorMessage } from "../components/FormControls.jsx";
import { useAuth } from "../context/AuthContext.jsx";

function CompleteProfilePage() {
  const { refreshUser } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function saveDateOfBirth(event) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      await api.patch("/profile/me", { dateOfBirth });
      await refreshUser();
      const returnTo = location.state?.returnTo;
      navigate(returnTo
        ? `${returnTo.pathname || "/"}${returnTo.search || ""}${returnTo.hash || ""}`
        : "/dashboard", { replace: true });
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not save your date of birth."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <FormPage
      className="common-user-page"
      eyebrow="COMPLETE YOUR PROFILE"
      title="Add your date of birth"
      description="Google does not share this detail with JeevaPulse. Add it here to finish setting up your account."
    >
      <form className="account-form" onSubmit={saveDateOfBirth}>
        <FormMessage>{error}</FormMessage>
        <FormField id="dateOfBirth" label="Date of birth" type="date" value={dateOfBirth} onChange={(event) => setDateOfBirth(event.target.value)} required>
          <input
            id="dateOfBirth"
            name="dateOfBirth"
            type="date"
            value={dateOfBirth}
            onChange={(event) => setDateOfBirth(event.target.value)}
            max={new Date().toISOString().slice(0, 10)}
            autoComplete="bday"
            required
          />
        </FormField>
        <button className="button button-primary form-submit" type="submit" disabled={saving}>
          {saving ? "Saving…" : "Continue"}
        </button>
      </form>
    </FormPage>
  );
}

export default CompleteProfilePage;
