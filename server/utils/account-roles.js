const publicRegistrationRoles = Object.freeze(["user"]);

const organizationRoles = Object.freeze(["hospital", "blood_bank"]);
const loginAccountTypes = Object.freeze(["user", "hospital", "admin"]);
const loginRoleMap = Object.freeze({
  user: Object.freeze(["user", "donor", "requester", "volunteer"]),
  hospital: organizationRoles,
  admin: Object.freeze(["admin"]),
});

function roleMatchesLoginType(role, accountType = "user") {
  return Boolean(loginRoleMap[accountType]?.includes(role));
}

module.exports = {
  loginAccountTypes,
  organizationRoles,
  publicRegistrationRoles,
  roleMatchesLoginType,
};
