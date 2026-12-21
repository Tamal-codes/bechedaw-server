import { ApiError } from "../utils/ApiError.js";

// সহজ rate limiter: একই IP থেকে নির্দিষ্ট সময়ে সীমিত request
export const rateLimit = ({ windowMs, max, message }) => {
  const hits = new Map();

  setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) {
      if (entry.reset <= now) hits.delete(key);
    }
  }, windowMs).unref();

  return (req, res, next) => {
    const key = req.ip || "unknown";
    const now = Date.now();
    const entry = hits.get(key);

    if (!entry || entry.reset <= now) {
      hits.set(key, { count: 1, reset: now + windowMs });
      return next();
    }
    if (entry.count >= max) {
      return next(new ApiError(429, message || "Too many requests. Please slow down."));
    }
    entry.count += 1;
    next();
  };
};