import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import api from "../services/api.js";
import { FormField, FormMessage, FormPage, getErrorMessage } from "../components/FormControls.jsx";

function ResetPasswordPage() {
  const token = new URLSearchParams(useLocation().search).get("token") || "";
  const [password, setPassword] = useState("");
  const [error, setError] = useState(token ? "" : "This reset link is missing its token.");
  const [complete, setComplete] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await api.post("/auth/password-reset/confirm", { token, newPassword: password });
      setComplete(true);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not connect to JeevaPulse. Check the API and try again."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <FormPage
      eyebrow="ACCOUNT RECOVERY"
      title="Choose a new password"
      description="Reset links are one-time use and expire after 60 minutes."
      footer={<Link to="/login">Back to sign in</Link>}
    >
      {complete ? (
        <FormMessage success>Password updated. You can now sign in with your new password.</FormMessage>
      ) : (
        <form className="account-form" onSubmit={handleSubmit}>
          <FormMessage>{error}</FormMessage>
          <FormField id="newPassword" label="New password (at least 8 characters)" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required autoComplete="new-password" />
          <button className="button button-primary form-submit" type="submit" disabled={submitting || !token}>
            {submitting ? "Updating…" : "Update password"}
          </button>
        </form>
      )}
    </FormPage>
  );
}

export default ResetPasswordPage;
