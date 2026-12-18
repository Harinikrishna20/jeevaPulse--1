import { useCallback, useEffect, useState } from "react";
import api from "../services/api.js";
import { FormField, FormMessage, getErrorMessage } from "../components/FormControls.jsx";

const staffPermissions = [
  ["requests:read", "View hospital requests"],
  ["requests:verify", "Verify or reject requests"],
  ["requests:update", "Update request status"],
  ["bloodBank:update", "Update hospital and blood-bank contact details"],
  ["donations:read", "View donation coordination records"],
];

function AdminHospitalsPage() {
  const [status, setStatus] = useState("pending");
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState("");
  const [staffOpen, setStaffOpen] = useState("");
  const [staffByHospital, setStaffByHospital] = useState({});
  const [staffEmail, setStaffEmail] = useState({});
  const [permissions, setPermissions] = useState({});
  const [accounts, setAccounts] = useState([]);
  const [accountsLoading, setAccountsLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadHospitals = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get(`/admin/hospitals?status=${status}&limit=50`);
      setItems(data.items);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not load the hospital directory."));
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    loadHospitals();
  }, [loadHospitals]);

  const loadHospitalAccounts = useCallback(async () => {
    setAccountsLoading(true);
    try {
      const { data } = await api.get("/admin/hospital-accounts");
      setAccounts(data.items);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not load hospital accounts."));
    } finally {
      setAccountsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHospitalAccounts();
  }, [loadHospitalAccounts]);

  async function registerHospitalAccount(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    setWorking("create-hospital-account");
    setError("");
    setMessage("");
    try {
      const { data } = await api.post("/admin/hospital-accounts", {
        hospitalName: formData.get("hospitalName").trim(),
        email: formData.get("email").trim(),
        phone: formData.get("phone").trim(),
        address: formData.get("address").trim(),
        city: formData.get("city").trim(),
        registrationNumber: formData.get("registrationNumber").trim(),
        password: formData.get("password"),
      });
      form.reset();
      let uploadMessage = "";
      const licenseDocument = formData.get("registrationLicense");
      const supportingDocuments = formData.getAll("supportingDocuments").filter((file) => file.size > 0);
      try {
        if (licenseDocument?.size > 0) {
          const documents = new FormData();
          documents.append("documents", licenseDocument);
          await api.post(
            `/admin/hospitals/${data.account.hospitalId}/documents?category=registration_license`,
            documents,
            { headers: { "Content-Type": "multipart/form-data" } },
          );
        }
        if (supportingDocuments.length > 0) {
          const documents = new FormData();
          supportingDocuments.forEach((file) => documents.append("documents", file));
          await api.post(
            `/admin/hospitals/${data.account.hospitalId}/documents?category=supporting`,
            documents,
            { headers: { "Content-Type": "multipart/form-data" } },
          );
        }
      } catch (uploadError) {
        uploadMessage = ` The account is pending verification, but a document upload failed: ${getErrorMessage(uploadError, "upload failed")}. Upload it later in AI Intelligence.`;
      }
      setMessage(`${data.account.hospitalName} account created and is pending verification.${uploadMessage}`);
      await Promise.all([loadHospitalAccounts(), loadHospitals()]);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not create the hospital account."));
    } finally {
      setWorking("");
    }
  }

  async function updateHospitalAccount(event, account) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const updates = {
      hospitalName: formData.get("hospitalName").trim(),
      email: formData.get("email").trim(),
      phone: formData.get("phone").trim(),
      address: formData.get("address").trim(),
      city: formData.get("city").trim(),
      registrationNumber: formData.get("registrationNumber").trim(),
    };
    const password = formData.get("password");
    if (password) {
      updates.password = password;
    }
    setWorking(account.id);
    setError("");
    setMessage("");
    try {
      await api.patch(`/admin/hospital-accounts/${account.id}`, updates);
      setMessage(`${account.hospitalName} account details updated.`);
      await loadHospitalAccounts();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not update the hospital account."));
    } finally {
      setWorking("");
    }
  }

  async function toggleHospitalAccount(account) {
    const isActive = !account.isActive;
    if (!window.confirm(`${isActive ? "Activate" : "Deactivate"} ${account.hospitalName}'s account?`)) {
      return;
    }
    setWorking(account.id);
    setError("");
    setMessage("");
    try {
      await api.patch(`/admin/hospital-accounts/${account.id}`, { isActive });
      setMessage(`${account.hospitalName} account ${isActive ? "activated" : "deactivated"}.`);
      await loadHospitalAccounts();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not change hospital account status."));
    } finally {
      setWorking("");
    }
  }

  async function reviewHospital(hospital, verificationStatus) {
    const confirmation = verificationStatus === "verified"
      ? `Verify ${hospital.hospitalName}? Confirm these details from trusted sources outside JeevaPulse.`
      : `Reject ${hospital.hospitalName}'s listing?`;
    if (!window.confirm(confirmation)) {
      return;
    }
    const reason = verificationStatus === "rejected"
      ? window.prompt("Enter a reason for rejection (at least 10 characters):")?.trim()
      : "";
    if (verificationStatus === "rejected" && (!reason || reason.length < 10)) {
      setError("Enter a rejection reason of at least 10 characters.");
      return;
    }
    setWorking(hospital.id);
    setError("");
    setMessage("");
    try {
      await api.patch(`/admin/hospitals/${hospital.id}/decision`, {
        decision: verificationStatus === "verified" ? "approve" : "reject",
        ...(reason ? { reason } : {}),
      });
      setMessage(`${hospital.hospitalName} ${verificationStatus === "verified" ? "approved" : "rejected"}.`);
      await loadHospitals();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not update hospital verification."));
    } finally {
      setWorking("");
    }
  }

  async function loadStaff(hospitalId) {
    if (staffOpen === hospitalId) {
      setStaffOpen("");
      return;
    }
    setStaffOpen(hospitalId);
    setError("");
    try {
      const { data } = await api.get(`/admin/hospitals/${hospitalId}/staff`);
      setStaffByHospital((current) => ({ ...current, [hospitalId]: data.items }));
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not load hospital staff."));
    }
  }

  async function assignStaff(event, hospital) {
    event.preventDefault();
    setWorking(hospital.id);
    setError("");
    setMessage("");
    try {
      const selectedPermissions = permissions[hospital.id] || staffPermissions
        .filter(([permission]) => ["requests:read", "requests:verify", "requests:update"].includes(permission))
        .map(([permission]) => permission);
      const { data } = await api.post(`/admin/hospitals/${hospital.id}/staff`, {
        email: staffEmail[hospital.id],
        permissions: selectedPermissions,
      });
      setMessage(`${data.staff.email} is assigned with ${data.staff.accountStatus} access.`);
      setStaffEmail((current) => ({ ...current, [hospital.id]: "" }));
      const staffResult = await api.get(`/admin/hospitals/${hospital.id}/staff`);
      setStaffByHospital((current) => ({ ...current, [hospital.id]: staffResult.data.items }));
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not assign hospital staff."));
    } finally {
      setWorking("");
    }
  }

  function togglePermission(hospitalId, permission) {
    const currentPermissions = permissions[hospitalId] || ["requests:read", "requests:verify", "requests:update"];
    setPermissions((current) => ({
      ...current,
      [hospitalId]: currentPermissions.includes(permission)
        ? currentPermissions.filter((item) => item !== permission)
        : [...currentPermissions, permission],
    }));
  }

  return (
    <main className="workspace-page admin-hospital-page">
      <div className="workspace-heading">
        <div>
          <span className="section-kicker">ADMINISTRATION</span>
          <h1>Hospital management</h1>
          <p>Register hospital accounts, manage access, and review directory listings.</p>
        </div>
      </div>
      <FormMessage>{error}</FormMessage>
      <FormMessage success>{message}</FormMessage>

      <section className="admin-hospital-section">
        <div className="hospital-section-heading">
          <div>
            <span className="section-kicker">ADMIN-ONLY ACCOUNT CREATION</span>
            <h2>Register Hospital</h2>
            <p>Create a hospital login in pending verification. It can access only its document-upload workspace until an administrator approves and activates it.</p>
          </div>
        </div>
        <form className="account-form admin-hospital-account-form" onSubmit={registerHospitalAccount}>
          <FormField id="newHospitalName" label="Hospital name">
            <input id="newHospitalName" name="hospitalName" minLength="2" maxLength="120" required />
          </FormField>
          <FormField id="newHospitalEmail" label="Login email" type="email">
            <input id="newHospitalEmail" name="email" type="email" autoComplete="email" required />
          </FormField>
          <FormField id="newHospitalPhone" label="Phone number">
            <input id="newHospitalPhone" name="phone" type="tel" minLength="7" maxLength="20" required />
          </FormField>
          <FormField id="newHospitalAddress" label="Address">
            <input id="newHospitalAddress" name="address" minLength="3" maxLength="240" required />
          </FormField>
          <FormField id="newHospitalCity" label="City">
            <input id="newHospitalCity" name="city" minLength="2" maxLength="100" required />
          </FormField>
          <FormField id="newHospitalRegistrationNumber" label="Registration number (optional)">
            <input id="newHospitalRegistrationNumber" name="registrationNumber" maxLength="120" />
          </FormField>
          <FormField id="newHospitalPassword" label="Initial password">
            <input id="newHospitalPassword" name="password" type="password" minLength="12" maxLength="72" autoComplete="new-password" required />
          </FormField>
          <FormField id="registrationLicense" label="Registration or license document (PDF, JPEG, PNG; up to 5 MB)">
            <input id="registrationLicense" name="registrationLicense" type="file" accept="application/pdf,image/jpeg,image/png" />
          </FormField>
          <FormField id="supportingDocuments" label="Supporting documents (optional; up to 3 files)">
            <input id="supportingDocuments" name="supportingDocuments" type="file" accept="application/pdf,image/jpeg,image/png" multiple />
          </FormField>
          <p className="form-hint">Use a unique password and share it with the hospital through a secure channel. It is stored as a bcrypt hash.</p>
          <button className="button button-primary" type="submit" disabled={Boolean(working)}>
            {working === "create-hospital-account" ? "Creating…" : "Create hospital account"}
          </button>
        </form>
      </section>

      <section className="admin-hospital-section">
        <div className="hospital-section-heading">
          <div>
            <span className="section-kicker">HOSPITAL LOGINS</span>
            <h2>Hospital accounts</h2>
          </div>
        </div>
        {accountsLoading ? (
          <div className="empty-panel">Loading hospital accounts…</div>
        ) : accounts.length === 0 ? (
          <div className="empty-panel"><strong>No hospital accounts</strong><span>Accounts created by administrators will appear here.</span></div>
        ) : (
          <div className="admin-organization-list">
            {accounts.map((account) => (
              <article className="admin-organization-card admin-hospital-account-card" key={account.id}>
                <div className="admin-organization-heading">
                  <div>
                    <span className="section-kicker">HOSPITAL ACCOUNT</span>
                    <h2>{account.hospitalName}</h2>
                  </div>
                  <span className={`request-status ${account.isActive ? "verified" : "rejected"}`}>
                    {account.isActive ? "active" : "inactive"} · {account.verificationStatus}
                  </span>
                </div>
                <dl className="admin-organization-facts">
                  <div><dt>Email</dt><dd>{account.email}</dd></div>
                  <div><dt>Phone</dt><dd>{account.phone || "Not provided"}</dd></div>
                  <div><dt>Address</dt><dd>{account.address || "Not provided"}</dd></div>
                  <div><dt>City</dt><dd>{account.city || "Not provided"}</dd></div>
                  <div><dt>Registration number</dt><dd>{account.registrationNumber || "Not provided"}</dd></div>
                </dl>
                <div className="admin-organization-actions">
                  <button className="button button-secondary" type="button" disabled={Boolean(working)} onClick={() => toggleHospitalAccount(account)}>
                    {account.isActive ? "Deactivate account" : "Activate account"}
                  </button>
                </div>
                <details className="admin-hospital-account-edit">
                  <summary>Edit details or reset password</summary>
                  <form className="account-form" onSubmit={(event) => updateHospitalAccount(event, account)}>
                    <FormField id={`edit-hospital-name-${account.id}`} label="Hospital name">
                      <input id={`edit-hospital-name-${account.id}`} name="hospitalName" defaultValue={account.hospitalName} minLength="2" maxLength="120" required />
                    </FormField>
                    <FormField id={`edit-hospital-email-${account.id}`} label="Login email" type="email">
                      <input id={`edit-hospital-email-${account.id}`} name="email" type="email" defaultValue={account.email} required />
                    </FormField>
                    <FormField id={`edit-hospital-phone-${account.id}`} label="Phone number">
                      <input id={`edit-hospital-phone-${account.id}`} name="phone" type="tel" defaultValue={account.phone || ""} minLength="7" maxLength="20" />
                    </FormField>
                    <FormField id={`edit-hospital-address-${account.id}`} label="Address">
                      <input id={`edit-hospital-address-${account.id}`} name="address" defaultValue={account.address || ""} maxLength="240" />
                    </FormField>
                    <FormField id={`edit-hospital-city-${account.id}`} label="City">
                      <input id={`edit-hospital-city-${account.id}`} name="city" defaultValue={account.city || ""} minLength="2" maxLength="100" required />
                    </FormField>
                    <FormField id={`edit-hospital-registration-${account.id}`} label="Registration number">
                      <input id={`edit-hospital-registration-${account.id}`} name="registrationNumber" defaultValue={account.registrationNumber || ""} maxLength="120" />
                    </FormField>
                    <FormField id={`edit-hospital-password-${account.id}`} label="New password (optional)">
                      <input id={`edit-hospital-password-${account.id}`} name="password" type="password" minLength="12" maxLength="72" autoComplete="new-password" />
                    </FormField>
                    <button className="button button-primary" type="submit" disabled={Boolean(working)}>
                      {working === account.id ? "Saving…" : "Save changes"}
                    </button>
                  </form>
                </details>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="admin-hospital-section">
        <div className="hospital-section-heading">
          <div>
            <span className="section-kicker">HOSPITAL DIRECTORY</span>
            <h2>Review directory listings</h2>
          </div>
        </div>
      <div className="filter-panel">
        <FormField id="hospitalStatus" label="Verification status">
          <select id="hospitalStatus" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="pending">Pending</option>
            <option value="verified">Verified</option>
            <option value="rejected">Rejected</option>
          </select>
        </FormField>
      </div>

      {loading ? (
        <div className="empty-panel">Loading hospitals…</div>
      ) : items.length === 0 ? (
        <div className="empty-panel">
          <strong>No {status} hospital listings</strong>
          <span>New hospital submissions appear here for review.</span>
        </div>
      ) : (
        <div className="admin-organization-list">
          {items.map((hospital) => (
            <article className="admin-organization-card admin-hospital-card" key={hospital.id}>
              <div className="admin-organization-heading">
                <div>
                  <span className="section-kicker">HOSPITAL LISTING</span>
                  <h2>{hospital.hospitalName}</h2>
                </div>
                <span className={`request-status ${hospital.verificationStatus}`}>{hospital.verificationStatus}</span>
              </div>
              <dl className="admin-organization-facts">
                <div><dt>Address</dt><dd>{hospital.address || "Not provided"}</dd></div>
                <div><dt>City / state</dt><dd>{[hospital.city, hospital.state].filter(Boolean).join(", ")}</dd></div>
                <div><dt>Contact</dt><dd>{hospital.contactNumber || "Not provided"}</dd></div>
                <div><dt>Blood bank</dt><dd>{hospital.bloodBankAvailable ? "Listed" : "Not listed"}</dd></div>
                <div><dt>Submitted</dt><dd>{new Date(hospital.createdAt).toLocaleDateString()}</dd></div>
              </dl>
              {hospital.verificationStatus === "pending" && (
                <div className="admin-organization-actions">
                  <button className="button button-primary" type="button" disabled={Boolean(working)} onClick={() => reviewHospital(hospital, "verified")}>
                    {working === hospital.id ? "Saving…" : "Verify hospital"}
                  </button>
                  <button className="button button-secondary" type="button" disabled={Boolean(working)} onClick={() => reviewHospital(hospital, "rejected")}>
                    Reject listing
                  </button>
                </div>
              )}
              {hospital.verificationStatus === "verified" && (
                <div className="admin-hospital-staff">
                  <button className="button button-secondary" type="button" onClick={() => loadStaff(hospital.id)}>
                    {staffOpen === hospital.id ? "Hide staff" : "Manage staff"}
                  </button>
                  {staffOpen === hospital.id && (
                    <div className="admin-hospital-staff-panel">
                      <h3>Assigned staff</h3>
                      {(staffByHospital[hospital.id] || []).length === 0
                        ? <p>No staff accounts are assigned.</p>
                        : (staffByHospital[hospital.id] || []).map((staff) => (
                          <div className="admin-hospital-staff-row" key={staff.id}>
                            <strong>{staff.fullName}</strong>
                            <span>{staff.email || "Account unavailable"} · {staff.accountStatus}</span>
                            <small>{staff.permissions.join(", ")}</small>
                          </div>
                        ))}
                      <form className="account-form" onSubmit={(event) => assignStaff(event, hospital)}>
                        <FormField
                          id={`staff-email-${hospital.id}`}
                          label="Existing JeevaPulse account email"
                          type="email"
                          value={staffEmail[hospital.id] || ""}
                          onChange={(event) => setStaffEmail((current) => ({ ...current, [hospital.id]: event.target.value }))}
                          required
                        />
                        <fieldset className="hospital-permission-list">
                          <legend>Staff permissions</legend>
                          {staffPermissions.map(([permission, label]) => {
                            const selected = permissions[hospital.id]
                              || ["requests:read", "requests:verify", "requests:update"];
                            return (
                              <label key={permission}>
                                <input
                                  type="checkbox"
                                  checked={selected.includes(permission)}
                                  onChange={() => togglePermission(hospital.id, permission)}
                                />
                                <span>{label}</span>
                              </label>
                            );
                          })}
                        </fieldset>
                        <button className="button button-primary" type="submit" disabled={Boolean(working)}>
                          {working === hospital.id ? "Assigning…" : "Assign staff"}
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
      </section>
    </main>
  );
}

export default AdminHospitalsPage;
