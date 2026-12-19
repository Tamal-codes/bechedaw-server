import { ApiError } from "../utils/ApiError.js";

// শুধু role = seller এবং sellerStatus = approved হলে ঢুকতে দেবে
export const verifyApprovedSeller = (req, res, next) => {
  if (!req.user) {
    return next(new ApiError(401, "Authentication required"));
  }
  if (req.user.role !== "seller") {
    return next(new ApiError(403, "Only sellers can do this"));
  }
  if (req.user.sellerStatus !== "approved") {
    return next(
      new ApiError(403, "Your seller account is not approved yet"),
    );
  }
  next();
};