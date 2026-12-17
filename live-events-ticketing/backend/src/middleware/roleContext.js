const VALID_ROLES = ['BUYER', 'ORGANIZER', 'VENUE_MANAGER', 'GATE_STAFF'];

class AppError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function roleContext(req, _res, next) {
  const rawRole = String(req.headers['x-demo-role'] || 'BUYER').toUpperCase();
  const role = VALID_ROLES.includes(rawRole) ? rawRole : 'BUYER';
  const userId = String(req.headers['x-user-id'] || 'buyer-alex').trim() || 'buyer-alex';
  const userName = String(req.headers['x-user-name'] || 'Alex Rivera').trim() || 'Alex Rivera';
  const userEmail = String(req.headers['x-user-email'] || 'alex@example.com').trim().toLowerCase() || 'alex@example.com';

  req.actor = {
    role,
    userId,
    userName,
    userEmail,
  };
  next();
}

function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.actor || !allowedRoles.includes(req.actor.role)) {
      return next(
        new AppError(
          403,
          'FORBIDDEN_ROLE',
          `This action requires one of roles: ${allowedRoles.join(', ')}. Current role: ${req.actor?.role || 'NONE'}`
        )
      );
    }
    next();
  };
}

module.exports = {
  AppError,
  VALID_ROLES,
  roleContext,
  requireRole,
};
