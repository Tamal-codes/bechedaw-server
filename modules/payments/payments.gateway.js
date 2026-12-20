import Stripe from "stripe";
import { ApiError } from "../../utils/ApiError.js";

const secretKey = process.env.STRIPE_SECRET_KEY;
const stripe = secretKey ? new Stripe(secretKey) : null;

export function getStripe() {
  if (!stripe) throw new ApiError(500, "Payment gateway is not configured");
  return stripe;
}

export const usdRate = () => Number(process.env.USD_TO_BDT_RATE) || 120;

// BDT -> USD সেন্ট (Stripe-এর সর্বনিম্ন চার্জ ৫০ সেন্ট)
export function bdtToUsdCents(amountBdt) {
  const cents = Math.round((Number(amountBdt) / usdRate()) * 100);
  if (!Number.isFinite(cents) || cents < 50) {
    throw new ApiError(400, "This amount is too small for online payment");
  }
  return cents;
}