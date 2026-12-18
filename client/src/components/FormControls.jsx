export function FormField({ id, label, type = "text", value, onChange, required = false, autoComplete, children }) {
  return (
    <label className="form-field" htmlFor={id}>
      <span>{label}{required && <span className="required-mark"> *</span>}</span>
      {children || (
        <input
          id={id}
          name={id}
          type={type}
          value={value}
          onChange={onChange}
          required={required}
          autoComplete={autoComplete}
        />
      )}
    </label>
  );
}

export function FormMessage({ children, success = false }) {
  if (!children) {
    return null;
  }
  return <p className={`form-message ${success ? "success" : "error"}`} role={success ? "status" : "alert"}>{children}</p>;
}

export function getErrorMessage(error, fallback) {
  const details = error.response?.data?.details;
  if (Array.isArray(details) && details.length > 0) {
    return details.map((item) => item.message).join(". ");
  }
  return error.response?.data?.error || fallback;
}

export function FormPage({ eyebrow, title, description, children, footer, className = "" }) {
  return (
    <main className={`account-page ${className}`.trim()}>
      <section className="account-card">
        <div className="account-card-heading">
          <span className="section-kicker">{eyebrow}</span>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        {children}
        {footer && <div className="account-card-footer">{footer}</div>}
      </section>
    </main>
  );
}
