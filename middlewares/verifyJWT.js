import { createRemoteJWKSet, jwtVerify } from "jose";
import { ObjectId } from "mongodb";
import { getDB } from "../config/db.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const authUrl = (process.env.BETTER_AUTH_URL || "http://localhost:3000").replace(/\/$/, "");
const JWKS = createRemoteJWKSet(new URL(`${authUrl}/api/auth/jwks`));

export const verifyJWT = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) {
    throw new ApiError(401, "Authentication required");
  }

  let payload;
  try {
    ({ payload } = await jwtVerify(header.slice(7), JWKS, {
      issuer: authUrl,
      audience: authUrl,
    }));
  } catch {
    throw new ApiError(401, "Invalid or expired token");
  }

  const userId = String(payload.id || payload.sub || "");
  if (!userId) throw new ApiError(401, "Invalid token");

  // role সবসময় database থেকে নেওয়া হয়, token থেকে নয়
  const users = getDB().collection("users");
  const user =
    (ObjectId.isValid(userId) && (await users.findOne({ _id: new ObjectId(userId) }))) ||
    (await users.findOne({ _id: userId }));

  if (!user) throw new ApiError(401, "User not found");
  if (user.isBanned) throw new ApiError(403, "Your account has been suspended");

  req.user = {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role || "user",
    sellerStatus: user.sellerStatus || null,
  };
  next();
});