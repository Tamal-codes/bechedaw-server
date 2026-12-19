import { ApiError } from "../utils/ApiError.js";

// ব্যবহার: verifyRole("admin")  অথবা  verifyRole("seller", "admin")
export const verifyRole =
  (...allowedRoles) =>
  (req, res, next) => {
    if (!req.user) {
      return next(new ApiError(401, "Authentication required"));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new ApiError(403, "You do not have permission to do this"));
    }
    next();
  };