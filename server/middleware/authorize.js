function canAccessRoles(user, allowedRoles) {
  if (!user || !allowedRoles.includes(user.role)) {
    return false;
  }

  if (["hospital", "blood_bank"].includes(user.role)) {
    return user.verificationStatus === "verified";
  }

  return true;
}

function authorizeRoles(...allowedRoles) {
  return (request, response, next) => {
    if (!canAccessRoles(request.user, allowedRoles)) {
      return response.status(403).json({ error: "You are not authorized to access this resource" });
    }

    return next();
  };
}

module.exports = { authorizeRoles, canAccessRoles };
