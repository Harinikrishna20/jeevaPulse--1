import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { FormField, FormMessage, FormPage, getErrorMessage } from "../components/FormControls.jsx";
import GoogleSignInButton from "../components/GoogleSignInButton.jsx";
import { useAuth } from "../context/AuthContext.jsx";

function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [values, setValues] = useState({ email: "", password: "" });
  const [accountType, setAccountType] = useState("user");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message] = useState(location.state?.message || "");

  function navigateAfterLogin(user) {
    const returnLocation = location.state?.from;
    if (accountType === "user" && user && !user.dateOfBirth) {
      navigate("/complete-profile", {
        replace: true,
        state: { returnTo: returnLocation },
      });
      return;
    }
    const destination = accountType === "admin"
      ? "/admin/dashboard"
      : accountType === "hospital"
        ? "/hospital-staff"
        : returnLocation
          ? `${returnLocation.pathname || "/"}${returnLocation.search || ""}${returnLocation.hash || ""}`
          : "/dashboard";
    navigate(destination, { replace: true });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const user = await login({
        email: values.email.trim().toLowerCase(),
        password: values.password,
        accountType,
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
      eyebrow="WELCOME BACK"
      title={`${accountType === "user" ? "User" : accountType === "hospital" ? "Hospital" : "Admin"} login`}
      description={accountType === "hospital"
        ? "Sign in with an active hospital account created by a JeevaPulse administrator."
        : accountType === "admin"
          ? "Sign in with your secure administrator account."
          : "Use your personal account to donate and request blood."}
      footer={accountType === "user"
        ? <>New to JeevaPulse? <Link to="/register">Create an account</Link></>
        : accountType === "hospital"
          ? "Hospital accounts are created by JeevaPulse administrators."
          : "Admin accounts are created through secure setup."}
    >
      <div className="login-account-type-switcher" role="group" aria-label="Choose account type">
        {[
          ["user", "User Login"],
          ["hospital", "Hospital Login"],
          ["admin", "Admin Login"],
        ].map(([value, label]) => (
          <button
            className={`login-account-type-button${accountType === value ? " is-active" : ""}`}
            type="button"
            aria-pressed={accountType === value}
            key={value}
            onClick={() => {
              setAccountType(value);
              setError("");
            }}
          >
            {label}
          </button>
        ))}
      </div>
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
              autoComplete="current-password"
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
        <div className="form-auxiliary">
          <Link to="/forgot-password">Forgot password?</Link>
        </div>
        <button className="button button-primary form-submit" type="submit" disabled={submitting}>
          {submitting ? "Signing in…" : "Sign in"}
        </button>
      </form>
      {accountType === "user" && (
        <>
          <div className="google-sign-in-divider">or</div>
          <GoogleSignInButton onSuccess={navigateAfterLogin} />
        </>
      )}
    </FormPage>
  );
}

export default LoginPage;
