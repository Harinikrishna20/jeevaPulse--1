import { Link } from "react-router-dom";

export function GlassCard({ as: Element = "section", className = "", children, ...props }) {
  return <Element className={`ui-glass-card ${className}`.trim()} {...props}>{children}</Element>;
}

function ActionButton({ variant, to, href, className = "", children, ...props }) {
  const classes = `ui-button ui-button-${variant} ${className}`.trim();
  if (to) {
    return <Link className={classes} to={to} {...props}>{children}</Link>;
  }
  if (href) {
    return <a className={classes} href={href} {...props}>{children}</a>;
  }
  return <button className={classes} type="button" {...props}>{children}</button>;
}

export function PrimaryButton(props) {
  return <ActionButton variant="primary" {...props} />;
}

export function SecondaryButton(props) {
  return <ActionButton variant="secondary" {...props} />;
}

export function PageHeader({ eyebrow, title, description, actions }) {
  return (
    <header className="workspace-heading ui-page-header">
      <div>
        {eyebrow && <span className="section-kicker">{eyebrow}</span>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="ui-page-header-actions">{actions}</div>}
    </header>
  );
}

export function StatusBadge({ children, status = "neutral" }) {
  return <span className={`ui-status-badge ${status}`}>{children}</span>;
}

export function SearchBar({ value, onChange, placeholder = "Search", label = "Search", ...props }) {
  return (
    <label className="ui-search-bar">
      <span className="ui-search-icon" aria-hidden="true">⌕</span>
      <span className="sr-only">{label}</span>
      <input type="search" value={value} onChange={onChange} placeholder={placeholder} {...props} />
    </label>
  );
}

export function StatCard({ label, value, detail, icon }) {
  return (
    <GlassCard className="ui-stat-card">
      <div className="ui-stat-card-heading">
        <span>{label}</span>
        {icon && <span aria-hidden="true">{icon}</span>}
      </div>
      <strong>{value}</strong>
      {detail && <small>{detail}</small>}
    </GlassCard>
  );
}

export function DashboardLayout({ sidebar, children }) {
  return (
    <div className="ui-dashboard-layout">
      {sidebar && <aside className="ui-dashboard-sidebar">{sidebar}</aside>}
      <div className="ui-dashboard-content">{children}</div>
    </div>
  );
}

export function ConfirmModal({ open, title, children, confirmLabel = "Confirm", onConfirm, onCancel }) {
  if (!open) {
    return null;
  }
  return (
    <div className="ui-modal-backdrop">
      <section className="ui-confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="ui-confirm-title">
        <h2 id="ui-confirm-title">{title}</h2>
        <div className="ui-confirm-modal-content">{children}</div>
        <div className="ui-confirm-modal-actions">
          <SecondaryButton onClick={onCancel}>Cancel</SecondaryButton>
          <PrimaryButton onClick={onConfirm}>{confirmLabel}</PrimaryButton>
        </div>
      </section>
    </div>
  );
}

export function LoadingState({ label = "Loading" }) {
  return (
    <div className="ui-loading-state" role="status" aria-live="polite">
      <span className="ui-loading-spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({ title, children, action }) {
  return (
    <div className="empty-panel ui-empty-state">
      <span className="ui-empty-mark" aria-hidden="true">⌁</span>
      <strong>{title}</strong>
      {children && <span>{children}</span>}
      {action}
    </div>
  );
}
