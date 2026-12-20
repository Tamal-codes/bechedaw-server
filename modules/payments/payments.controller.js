import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./payments.service.js";

// Buyer "Pay now" চাপলে: Stripe-এর payment পেজের লিংক ফেরত দেয়
export const checkout = asyncHandler(async (req, res) => {
    console.log("CHECKOUT REQUEST CAME");
  const data = await service.startCheckout(req.user, req.body);
  res.status(201).json({ success: true, data });
});

// Stripe টাকা নেওয়ার পর buyer-কে এখানে পাঠায়; server যাচাই করে client-এর পেজে পাঠিয়ে দেয়
export const callback = async (req, res) => {
  const base = service.clientUrl();
  try {
    const result = await service.verifyAndComplete(req.query.session_id);
    const page = result.status === "paid" ? "success" : "failed";
    res.redirect(`${base}/payment/${page}?orderId=${result.orderId}`);
  } catch (error) {
    console.error("Payment callback error:", error.message);
    res.redirect(`${base}/payment/failed`);
  }
};

// Buyer Stripe-এর পেজ থেকে ফিরে এলে (টাকা না দিয়ে)
export const cancel = async (req, res) => {
  const base = service.clientUrl();
  const orderId = String(req.query.orderId || "");
  try {
    await service.handleCancel(orderId);
  } catch (error) {
    console.error("Payment cancel error:", error.message);
  }
  res.redirect(`${base}/payment/cancelled${orderId ? `?orderId=${orderId}` : ""}`);
};

export const buyerHistory = asyncHandler(async (req, res) => {
  const { data, pagination } = await service.getPaymentHistory(req.user, "buyer", req.query);
  res.json({ success: true, data, pagination });
});

export const sellerHistory = asyncHandler(async (req, res) => {
  const { data, pagination } = await service.getPaymentHistory(req.user, "seller", req.query);
  res.json({ success: true, data, pagination });
});

export const adminHistory = asyncHandler(async (req, res) => {
  const { data, pagination } = await service.getPaymentHistory(req.user, "admin", req.query);
  res.json({ success: true, data, pagination });
});