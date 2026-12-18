import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FormPage } from "../components/FormControls.jsx";
import { GlassCard, StatusBadge } from "../components/DesignSystem.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import api from "../services/api.js";

const roleTitles = {
  user: "JeevaPulse member",
  donor: "JeevaPulse member",
  requester: "JeevaPulse member",
  hospital: "Hospital workspace",
  blood_bank: "Blood bank workspace",
  volunteer: "Volunteer workspace",
  admin: "Administrator workspace",
};

function DashboardPage() {
  const { user } = useAuth();
  const commonUser = ["user", "donor", "requester", "volunteer"].includes(user.role);
  const organizationAccount = ["hospital", "blood_bank"].includes(user.role);
  const pendingVerification = organizationAccount && user.verificationStatus !== "verified";
  const [activity, setActivity] = useState(null);
  const [activityError, setActivityError] = useState("");

  useEffect(() => {
    if (!commonUser) {
      return undefined;
    }

    let active = true;
    Promise.allSettled([
      api.get("/blood-requests?mine=true&limit=1"),
      api.get("/donations/me"),
      api.get("/donors/me/responses"),
      api.get("/notifications/unread-count"),
    ]).then((results) => {
      if (!active) {
        return;
      }
      const [requests, donations, responses, notifications] = results;
      setActivity({
        requests: requests.status === "fulfilled" ? requests.value.data.pagination.totalItems : null,
        donations: donations.status === "fulfilled" ? donations.value.data.items.length : null,
        responses: responses.status === "fulfilled" ? responses.value.data.items.length : null,
        notifications: notifications.status === "fulfilled" ? notifications.value.data.unreadCount : null,
      });
      if (results.some((result) => result.status === "rejected")) {
        setActivityError("Some activity totals could not be loaded. Refresh to try again.");
      }
    });

    return () => {
      active = false;
    };
  }, [commonUser]);

  return (
    <FormPage
      className={commonUser ? "common-user-page common-dashboard-page" : ""}
      eyebrow={user.role.replace("_", " ").toUpperCase()}
      title={user.fullName ? `Welcome, ${user.fullName.split(" ")[0]}` : "Your dashboard"}
      description={roleTitles[user.role] || "JeevaPulse workspace"}
      footer={<Link to="/profile">Manage your profile</Link>}
    >
      <GlassCard className="dashboard-summary">
        <StatusBadge status={pendingVerification ? "warning" : "success"}>
          {roleTitles[user.role] || user.role}
        </StatusBadge>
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
        ) : commonUser ? (
          <div className="verification-note">
            <strong>One account. Two ways to help.</strong>
            <p>Donate blood and request blood using the same profile whenever you need to.</p>
          </div>
        ) : (
          <div className="verification-note">
            <strong>Your account is active</strong>
            <p>JeevaPulse keeps organization and administrator tools separate from personal accounts.</p>
          </div>
        )}
        {user.role === "volunteer" && (
          <p className="form-hint">Volunteer offers are for non-clinical coordination only. JeevaPulse does not dispatch volunteers or contact emergency services.</p>
        )}
        <p className="form-hint">JeevaPulse does not make medical eligibility or transfusion decisions.</p>
        <div className="dashboard-actions">
          {commonUser && (
            <>
              <Link className="button button-primary" to="/donor-profile">Donate blood</Link>
              <Link className="button button-secondary" to="/requests/new">Request blood</Link>
              <Link className="button button-secondary" to="/requests">Find blood requests</Link>
              <Link className="button button-secondary" to="/profile">My profile</Link>
            </>
          )}
          {user.role === "volunteer" && (
            <Link className="button button-secondary" to="/volunteer-offers">My volunteer offers</Link>
          )}
          {user.role === "admin" && (
            <>
              <Link className="button button-primary" to="/admin/organizations">Review organizations</Link>
              <Link className="button button-secondary" to="/admin/demand-forecast">View demand outlook</Link>
              <Link className="button button-secondary" to="/requests">Review blood requests</Link>
              <Link className="button button-secondary" to="/admin/hospitals">Review hospitals and staff</Link>
              <Link className="button button-secondary" to="/inventory">View inventory</Link>
            </>
          )}
          {organizationAccount && user.verificationStatus === "verified" && (
            <>
              <Link className="button button-primary" to="/inventory">Manage blood inventory</Link>
              <Link className="button button-secondary" to="/donations">Verify donations</Link>
              <Link className="button button-secondary" to="/requests">Manage blood requests</Link>
            </>
          )}
        </div>
        {commonUser && (
          <section className="common-dashboard-activities" id="activities" aria-labelledby="activity-heading">
            <div className="common-dashboard-section-heading">
              <div>
                <span className="section-kicker">YOUR ACCOUNT</span>
                <h2 id="activity-heading">My activities</h2>
              </div>
              <Link to="/notifications">View notifications</Link>
            </div>
            {activityError && <p className="form-message error" role="status">{activityError}</p>}
            <div className="common-dashboard-stat-grid" aria-live="polite">
              <ActivityStat label="My blood requests" value={activity?.requests} />
              <ActivityStat label="Donation records" value={activity?.donations} />
              <ActivityStat label="Request responses" value={activity?.responses} />
              <ActivityStat label="Unread notifications" value={activity?.notifications} />
            </div>
            <div className="common-dashboard-links">
              <Link to="/donations">Donation history</Link>
              <Link to="/my-responses">My responses</Link>
              <Link to="/requests?mine=true">My blood requests</Link>
              <Link to="/profile">Account settings</Link>
            </div>
          </section>
        )}
      </GlassCard>
    </FormPage>
  );
}

function ActivityStat({ label, value }) {
  return (
    <div className="common-dashboard-stat">
      <strong>{value === undefined ? "Loading" : value === null ? "Unavailable" : value}</strong>
      <span>{label}</span>
    </div>
  );
}

export default DashboardPage;
