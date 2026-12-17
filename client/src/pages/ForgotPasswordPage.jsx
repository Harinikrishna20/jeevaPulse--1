import { useState } from "react";
import { Link } from "react-router-dom";
import api from "../services/api.js";
import { FormField, FormMessage, FormPage, getErrorMessage } from "../components/FormControls.jsx";

function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setSubmitting(true);
    try {
      const { data } = await api.post("/auth/password-reset/request", { email: email.trim().toLowerCase() });
      setMessage(data.message);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not connect to JeevaPulse. Check the API and try again."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <FormPage
      eyebrow="ACCOUNT RECOVERY"
      title="Reset your password"
      description="If the email belongs to an active account, we will send a one-time reset link."
      footer={<Link to="/login">Back to sign in</Link>}
    >
      <form className="account-form" onSubmit={handleSubmit}>
        <FormMessage>{error}</FormMessage>
        <FormMessage success>{message}</FormMessage>
        <FormField id="email" label="Email address" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" />
        <p className="form-hint">Password recovery requires SMTP settings in the server environment. The app will not claim an email was sent if delivery is unavailable.</p>
        <button className="button button-primary form-submit" type="submit" disabled={submitting}>
          {submitting ? "Requesting…" : "Send reset link"}
        </button>
      </form>
    </FormPage>
  );
}

export default ForgotPasswordPage;
