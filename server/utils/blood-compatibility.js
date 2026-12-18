const compatibleDonorGroupsByRecipient = Object.freeze({
  "A+": Object.freeze(["A+", "A-", "O+", "O-"]),
  "A-": Object.freeze(["A-", "O-"]),
  "B+": Object.freeze(["B+", "B-", "O+", "O-"]),
  "B-": Object.freeze(["B-", "O-"]),
  "AB+": Object.freeze(["AB+", "A+", "A-", "B+", "B-", "AB-", "O+", "O-"]),
  "AB-": Object.freeze(["AB-", "A-", "B-", "O-"]),
  "O+": Object.freeze(["O+", "O-"]),
  "O-": Object.freeze(["O-"]),
});

function getCompatibleDonorGroups(recipientBloodGroup) {
  return compatibleDonorGroupsByRecipient[recipientBloodGroup]
    ? [...compatibleDonorGroupsByRecipient[recipientBloodGroup]]
    : [];
}

function isCompatibleDonorGroup(recipientBloodGroup, donorBloodGroup) {
  return getCompatibleDonorGroups(recipientBloodGroup).includes(donorBloodGroup);
}

function getCompatibilityExplanation(recipientBloodGroup, donorBloodGroup) {
  if (!isCompatibleDonorGroup(recipientBloodGroup, donorBloodGroup)) {
    return null;
  }
  if (recipientBloodGroup === donorBloodGroup) {
    return "The self-reported donor blood group matches the requested group.";
  }
  return `${donorBloodGroup} is listed as a preliminary red blood cell donor-group match for ${recipientBloodGroup}.`;
}

module.exports = {
  compatibleDonorGroupsByRecipient,
  getCompatibilityExplanation,
  getCompatibleDonorGroups,
  isCompatibleDonorGroup,
};
