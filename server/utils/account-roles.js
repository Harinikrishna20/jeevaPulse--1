const publicRegistrationRoles = Object.freeze([
  "donor",
  "requester",
  "hospital",
  "blood_bank",
  "volunteer",
]);

const organizationRoles = Object.freeze(["hospital", "blood_bank"]);

module.exports = { organizationRoles, publicRegistrationRoles };
