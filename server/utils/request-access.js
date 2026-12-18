function requestIsOwnedBy(user, request) {
  return Boolean(request.requester)
    && request.requester.toString() === user._id.toString();
}

function canUpdateRequestStatus(user, request, nextStatus) {
  const activeStatuses = ["open", "in_progress"];
  if (!activeStatuses.includes(request.status)) {
    return false;
  }

  if (user.role === "admin") {
    return ["in_progress", "fulfilled", "cancelled"].includes(nextStatus);
  }

  if (!requestIsOwnedBy(user, request)) {
    return false;
  }

  if (nextStatus === "cancelled") {
    return true;
  }

  return user.role === "hospital"
    && request.createdByRole === "hospital"
    && ["in_progress", "fulfilled"].includes(nextStatus);
}

function canEscalateRequestPriority(user, request) {
  if (!["open", "in_progress"].includes(request.status)) {
    return false;
  }
  if (user.role === "admin") {
    return true;
  }
  return ["user", "donor", "requester", "volunteer", "hospital"].includes(user.role)
    && requestIsOwnedBy(user, request);
}

function canViewRequest(user, request, hasResponded) {
  if (user.role === "admin" || requestIsOwnedBy(user, request)) {
    return true;
  }
  if (["user", "donor", "requester", "volunteer"].includes(user.role)) {
    const requestVerified = request.hospitalVerificationStatus === "verified"
      && ["verified", "donor_response_received", "blood_arranged"].includes(request.workflowStatus);
    return (requestVerified && ["open", "in_progress"].includes(request.status)) || hasResponded;
  }
  return false;
}

module.exports = {
  canEscalateRequestPriority,
  canUpdateRequestStatus,
  canViewRequest,
  requestIsOwnedBy,
};
