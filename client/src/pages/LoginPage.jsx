import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { FormField, FormMessage, FormPage, getErrorMessage } from "../components/FormControls.jsx";
import { useAuth } from "../context/AuthContext.jsx";

function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [values, setValues] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message] = useState(location.state?.message || "");

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login({ email: values.email.trim().toLowerCase(), password: values.password });
      navigate(location.state?.from?.pathname || "/dashboard", { replace: true });
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not connect to JeevaPulse. Check the API and try again."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <FormPage
      eyebrow="WELCOME BACK"
      title="Sign in to JeevaPulse"
      description="Use your account to continue to your secure workspace."
      footer={<>New to JeevaPulse? <Link to="/register">Create an account</Link></>}
    >
      <form className="account-form" onSubmit={handleSubmit}>
        <FormMessage>{error}</FormMessage>
        <FormMessage success>{message}</FormMessage>
        <FormField
          id="email"
          label="Email address"
          type="email"
          value={values.email}
          onChange={(event) => setValues({ ...values, email: event.target.value })}
          required
          autoComplete="email"
        />
        <FormField
          id="password"
          label="Password"
          type="password"
          value={values.password}
          onChange={(event) => setValues({ ...values, password: event.target.value })}
          required
          autoComplete="current-password"
        />
        <div className="form-auxiliary">
          <Link to="/forgot-password">Forgot password?</Link>
        </div>
        <button className="button button-primary form-submit" type="submit" disabled={submitting}>
          {submitting ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </FormPage>
  );
}

export default LoginPage;
