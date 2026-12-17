import { Link } from "react-router-dom";
import { FormPage } from "../components/FormControls.jsx";
import { useAuth } from "../context/AuthContext.jsx";

const roleTitles = {
  donor: "Donor workspace",
  requester: "Requester workspace",
  hospital: "Hospital workspace",
  blood_bank: "Blood bank workspace",
  volunteer: "Volunteer workspace",
  admin: "Administrator workspace",
};

function DashboardPage() {
  const { user } = useAuth();
  const organizationAccount = ["hospital", "blood_bank"].includes(user.role);
  const pendingVerification = organizationAccount && user.verificationStatus !== "verified";

  return (
    <FormPage
      eyebrow={user.role.replace("_", " ").toUpperCase()}
      title={`Welcome, ${user.fullName.split(" ")[0]}`}
      description={roleTitles[user.role] || "JeevaPulse workspace"}
      footer={<Link to="/profile">Manage your profile</Link>}
    >
      <div className="dashboard-summary">
        <div className="role-badge">{roleTitles[user.role] || user.role}</div>
        {user.isDemo && (
          <div className="demo-data-banner" role="note">
            Demo Data – Fictional Records. This account does not represent a real person or organization.
          </div>
        )}
        {pendingVerification ? (
          <div className={`verification-note ${user.verificationStatus === "rejected" ? "rejected" : ""}`}>
            <strong>Organization verification: {user.verificationStatus}</strong>
            <p>
              {user.verificationStatus === "rejected"
                ? "This organization account has not been approved. Contact a JeevaPulse administrator for next steps."
                : "Organization tools remain unavailable until an administrator verifies this account."}
            </p>
          </div>
        ) : (
          <div className="verification-note">
            <strong>Your account is active</strong>
            <p>Role-specific coordination features will be added in the next development phases.</p>
          </div>
        )}
        {user.role === "donor" && user.bloodGroup && (
          <p className="form-hint">Blood group on profile: <strong>{user.bloodGroup}</strong>. This is self-reported and is not clinical verification.</p>
        )}
        {user.role === "volunteer" && (
          <p className="form-hint">Volunteer offers are for non-clinical coordination only. JeevaPulse does not dispatch volunteers or contact emergency services.</p>
        )}
        <p className="form-hint">JeevaPulse does not make medical eligibility or transfusion decisions.</p>
        <div className="dashboard-actions">
          {user.role === "donor" && (
            <>
              <Link className="button button-primary" to="/requests">Find blood requests</Link>
              <Link className="button button-secondary" to="/donor-profile">Manage availability</Link>
              <Link className="button button-secondary" to="/my-responses">My responses</Link>
              <Link className="button button-secondary" to="/donations">My donations</Link>
            </>
          )}
          {user.role === "volunteer" && (
            <>
              <Link className="button button-primary" to="/requests">Browse active requests</Link>
              <Link className="button button-secondary" to="/volunteer-offers">My volunteer offers</Link>
            </>
          )}
          {(user.role === "requester" || (user.role === "hospital" && user.verificationStatus === "verified")) && (
            <>
              <Link className="button button-primary" to="/requests/new">Create a blood request</Link>
              <Link className="button button-secondary" to="/requests">Track my requests</Link>
            </>
          )}
          {user.role === "admin" && (
            <>
              <Link className="button button-primary" to="/admin/organizations">Review organizations</Link>
              <Link className="button button-secondary" to="/admin/demand-forecast">View demand outlook</Link>
              <Link className="button button-secondary" to="/requests">Review blood requests</Link>
              <Link className="button button-secondary" to="/inventory">View inventory</Link>
            </>
          )}
          {(["hospital", "blood_bank"].includes(user.role) && user.verificationStatus === "verified") && (
            <>
              <Link className="button button-primary" to="/inventory">Manage blood inventory</Link>
              <Link className="button button-secondary" to="/donations">Verify donations</Link>
            </>
          )}
        </div>
      </div>
    </FormPage>
  );
}

export default DashboardPage;
