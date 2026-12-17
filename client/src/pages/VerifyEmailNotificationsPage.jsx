import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import api from "../services/api.js";
import { FormMessage, FormPage, getErrorMessage } from "../components/FormControls.jsx";

function VerifyEmailNotificationsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [verified, setVerified] = useState(false);
  const [token, setToken] = useState(searchParams.get("token"));

  async function confirmEmail(event) {
    event.preventDefault();
    setError("");
    setWorking(true);
    try {
      setSearchParams({}, { replace: true });
      await api.post("/profile/email-notifications/verify", { token });
      setVerified(true);
      setToken(null);
      setSearchParams({}, { replace: true });
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not confirm this email address."));
    } finally {
      setWorking(false);
    }
  }

  return (
    <FormPage
      eyebrow="EMAIL PREFERENCES"
      title={verified ? "Email confirmed" : "Confirm email notifications"}
      description={verified
        ? "Email notifications are enabled for your JeevaPulse account."
        : "Confirm that you control this address to receive optional notification emails."}
      footer={<Link to="/login">Sign in to JeevaPulse</Link>}
    >
      <FormMessage>{error}</FormMessage>
      {verified ? (
        <FormMessage success>Your address is confirmed. You can turn email notifications off any time from your profile.</FormMessage>
      ) : token ? (
        <form className="account-form" onSubmit={confirmEmail}>
          <button className="button button-primary form-submit" type="submit" disabled={working}>
            {working ? "Confirming…" : "Confirm email address"}
          </button>
        </form>
      ) : (
        <FormMessage>The confirmation link is missing or has already been used.</FormMessage>
      )}
    </FormPage>
  );
}

export default VerifyEmailNotificationsPage;
