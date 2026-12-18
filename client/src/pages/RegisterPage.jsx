import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { FormField, FormMessage, FormPage, getErrorMessage } from "../components/FormControls.jsx";
import GoogleSignInButton from "../components/GoogleSignInButton.jsx";
import { useAuth } from "../context/AuthContext.jsx";

function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const today = new Date();
  today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
  const [values, setValues] = useState({
    fullName: "",
    email: "",
    password: "",
    dateOfBirth: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function navigateAfterLogin(user) {
    if (user && !user.dateOfBirth) {
      navigate("/complete-profile", {
        replace: true,
        state: { returnTo: location.state?.from },
      });
      return;
    }

    const returnLocation = location.state?.from;
    const destination = returnLocation
      ? `${returnLocation.pathname || "/"}${returnLocation.search || ""}${returnLocation.hash || ""}`
      : "/dashboard";
    navigate(destination, { replace: true });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const user = await register({
        fullName: values.fullName.trim(),
        email: values.email.trim().toLowerCase(),
        password: values.password,
        dateOfBirth: values.dateOfBirth,
      });
      navigateAfterLogin(user);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not connect to JeevaPulse. Check the API and try again."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <FormPage
      eyebrow="JOIN JEEVAPULSE"
      title="Create your account"
      description="One account to give support and request blood when you need it."
      footer={<>Already have an account? <Link to="/login">Sign in</Link></>}
    >
      <form className="account-form" onSubmit={handleSubmit}>
        <FormMessage>{error}</FormMessage>
        <FormField
          id="fullName"
          label="Full name"
          value={values.fullName}
          onChange={(event) => setValues({ ...values, fullName: event.target.value })}
          required
          autoComplete="name"
        />
        <FormField
          id="email"
          label="Email address"
          type="email"
          value={values.email}
          onChange={(event) => setValues({ ...values, email: event.target.value })}
          required
          autoComplete="email"
        />
        <label className="form-field" htmlFor="password">
          <span>Password <span className="required-mark"> *</span></span>
          <span className="password-input">
            <input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              value={values.password}
              onChange={(event) => setValues({ ...values, password: event.target.value })}
              required
              minLength={8}
              autoComplete="new-password"
            />
            <button
              className="password-visibility-toggle"
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </span>
        </label>
        <FormField id="dateOfBirth" label="Date of birth" required>
          <input
            id="dateOfBirth"
            name="dateOfBirth"
            type="date"
            value={values.dateOfBirth}
            onChange={(event) => setValues({ ...values, dateOfBirth: event.target.value })}
            max={today.toISOString().slice(0, 10)}
            required
            autoComplete="bday"
          />
        </FormField>
        <button className="button button-primary form-submit" type="submit" disabled={submitting}>
          {submitting ? "Creating account…" : "Create account"}
        </button>
      </form>
      <div className="google-sign-in-divider">or</div>
      <GoogleSignInButton onSuccess={navigateAfterLogin} />
    </FormPage>
  );
}

export default RegisterPage;
