import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../services/api.js";
import { FormField, FormMessage, FormPage, getErrorMessage } from "../components/FormControls.jsx";
import { useAuth } from "../context/AuthContext.jsx";

const bloodGroups = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const commonUserRoles = ["user", "donor", "requester", "volunteer"];

function ProfilePage() {
  const { user, refreshUser, clearSession } = useAuth();
  const navigate = useNavigate();
  const [profile, setProfile] = useState({
    fullName: user.fullName || "",
    phone: user.phone || "",
    city: user.city || "",
    bloodGroup: user.bloodGroup || "",
    dateOfBirth: user.dateOfBirth ? new Date(user.dateOfBirth).toISOString().slice(0, 10) : "",
  });
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [emailNotificationsEnabled, setEmailNotificationsEnabled] = useState(user.emailNotificationsEnabled || false);
  const [emailNotificationsPending, setEmailNotificationsPending] = useState(user.emailNotificationsPending || false);

  async function saveProfile(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setSaving(true);
    const updates = {
      fullName: profile.fullName.trim(),
      phone: profile.phone.trim(),
      city: profile.city.trim(),
    };
    if (profile.dateOfBirth) {
      updates.dateOfBirth = profile.dateOfBirth;
    }
    if (commonUserRoles.includes(user.role) && profile.bloodGroup) {
      updates.bloodGroup = profile.bloodGroup;
    }
    try {
      await api.patch("/profile/me", updates);
      await refreshUser();
      setMessage("Profile updated.");
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not update your profile."));
    } finally {
      setSaving(false);
    }
  }

  async function changePassword(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setSaving(true);
    try {
      await api.post("/auth/change-password", { currentPassword, newPassword });
      clearSession();
      navigate("/login", { replace: true, state: { message: "Password updated. Sign in again with your new password." } });
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not update your password."));
    } finally {
      setSaving(false);
    }
  }

  async function updateEmailNotifications(enabled = !emailNotificationsEnabled) {
    const wasPending = emailNotificationsPending;
    setError("");
    setMessage("");
    setSaving(true);
    try {
      const { data } = await api.post("/profile/me/email-notifications", {
        enabled,
      });
      setEmailNotificationsEnabled(data.emailNotificationsEnabled);
      setEmailNotificationsPending(data.confirmationPending);
      await refreshUser();
      if (data.confirmationPending) {
        setMessage(data.confirmationAlreadySent
          ? "A confirmation email is already pending. Check your inbox; you can request another after the resend cooldown."
          : `A confirmation link was sent to ${user.email}. Email notifications will start after you confirm the address.`);
      } else {
        setMessage(data.emailNotificationsEnabled
          ? "Email notifications are enabled."
          : wasPending
            ? "Pending email confirmation cancelled."
            : "Email notifications are disabled.");
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not update your email notification preference."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <FormPage
      eyebrow="ACCOUNT SETTINGS"
      title="Your profile"
      description="Update contact details and account security."
      footer={<Link to="/dashboard">Back to your workspace</Link>}
    >
      <FormMessage>{error}</FormMessage>
      <FormMessage success>{message}</FormMessage>
      <form className="account-form" onSubmit={saveProfile}>
        <FormField id="fullName" label="Full name" value={profile.fullName} onChange={(event) => setProfile({ ...profile, fullName: event.target.value })} required autoComplete="name" />
        <FormField id="email" label="Email address" value={user.email} required>
          <input id="email" name="email" type="email" value={user.email} readOnly />
        </FormField>
        <FormField id="phone" label="Phone number" type="tel" value={profile.phone} onChange={(event) => setProfile({ ...profile, phone: event.target.value })} autoComplete="tel" />
        <FormField id="city" label="City" value={profile.city} onChange={(event) => setProfile({ ...profile, city: event.target.value })} autoComplete="address-level2" />
        {commonUserRoles.includes(user.role) && (
          <FormField id="bloodGroup" label="Blood group (self-reported)">
            <select id="bloodGroup" name="bloodGroup" value={profile.bloodGroup} onChange={(event) => setProfile({ ...profile, bloodGroup: event.target.value })}>
              <option value="">Not provided</option>
              {bloodGroups.map((group) => <option value={group} key={group}>{group}</option>)}
            </select>
          </FormField>
        )}
        {commonUserRoles.includes(user.role) && (
          <FormField id="dateOfBirth" label="Date of birth" type="date" value={profile.dateOfBirth} onChange={(event) => setProfile({ ...profile, dateOfBirth: event.target.value })}>
            <input
              id="dateOfBirth"
              name="dateOfBirth"
              type="date"
              value={profile.dateOfBirth}
              onChange={(event) => setProfile({ ...profile, dateOfBirth: event.target.value })}
              max={new Date().toISOString().slice(0, 10)}
              autoComplete="bday"
            />
          </FormField>
        )}
        <button className="button button-primary form-submit" type="submit" disabled={saving}>{saving ? "Saving…" : "Save profile"}</button>
      </form>

      <section className="account-form email-notification-settings">
        <h2>Email notifications</h2>
        <p>Receive immediate copies of new in-app notifications at your account email. This is optional and disabled by default.</p>
        <p className="form-hint">
          Status: {emailNotificationsEnabled
            ? "Enabled"
            : emailNotificationsPending
              ? "Awaiting email confirmation"
              : "Disabled"}
        </p>
        {emailNotificationsPending && (
          <p className="form-hint">The confirmation link expires in 30 minutes. Another email can be requested after 10 minutes.</p>
        )}
        <button
          className={`button ${emailNotificationsEnabled ? "button-secondary" : "button-primary"} form-submit`}
          type="button"
          onClick={() => updateEmailNotifications()}
          disabled={saving}
        >
          {saving
            ? "Updating…"
            : emailNotificationsEnabled
              ? "Turn off email notifications"
              : emailNotificationsPending
                ? "Resend confirmation"
                : "Enable email notifications"}
        </button>
        {emailNotificationsPending && (
          <button
            className="button button-secondary form-submit"
            type="button"
            onClick={() => updateEmailNotifications(false)}
            disabled={saving}
          >
            Cancel confirmation
          </button>
        )}
      </section>

      <form className="account-form password-form" onSubmit={changePassword}>
        <h2>Change password</h2>
        <FormField id="currentPassword" label="Current password" type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required autoComplete="current-password" />
        <FormField id="newPassword" label="New password (at least 8 characters)" type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required autoComplete="new-password" />
        <button className="button button-secondary form-submit" type="submit" disabled={saving}>{saving ? "Updating…" : "Change password"}</button>
      </form>
    </FormPage>
  );
}

export default ProfilePage;
