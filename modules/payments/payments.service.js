import { randomBytes } from "node:crypto";
import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { createNotification } from "../notifications/notifications.service.js";
import { createPendingOrder } from "../orders/orders.service.js";
import { bdtToUsdCents, getStripe } from "./payments.gateway.js";

const orders = () => getDB().collection("orders");
const payments = () => getDB().collection("payments");
const toId = (id) => (ObjectId.isValid(id) ? new ObjectId(id) : id);

const newTransactionId = () => `BDW-${Date.now().toString(36).toUpperCase()}-${randomBytes(4).toString("hex").toUpperCase()}`;

const serverUrl = () => (process.env.SERVER_PUBLIC_URL || "http://localhost:5000").replace(/\/$/, "");
export const clientUrl = () => (process.env.CLIENT_URL || "http://localhost:3000").replace(/\/$/, "");

// ---------- ১. Checkout শুরু ----------
export async function startCheckout(user, body) {
  // order তৈরি হয় (দাম database-এর listing থেকে), frontend-এর পাঠানো দামের কোনো ভূমিকা নেই
  const order = await createPendingOrder(user, body);

  if (order.status !== "pending" || order.paymentStatus === "paid") {
    throw new ApiError(400, "This order cannot be paid");
  }

  const listing = await getDB().collection("listings").findOne({ _id: order.listingId });
  if (!listing) throw new ApiError(404, "This listing is no longer available");

  const transactionId = newTransactionId();
  const unitAmount = bdtToUsdCents(order.amount);

  const stripe = getStripe();
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    customer_email: user.email,
    client_reference_id: String(order._id),
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: unitAmount,
          product_data: {
            name: listing.title,
            description: `Bechedaw order (BDT ${order.amount})`,
            images: listing.images?.slice(0, 1) || [],
          },
        },
      },
    ],
    metadata: { orderId: String(order._id), transactionId },
    // টাকা দেওয়ার পর Stripe এই server route-এ ফেরত পাঠাবে (callback)
    success_url: `${serverUrl()}/api/payments/callback?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${serverUrl()}/api/payments/cancel?orderId=${order._id}`,
  });

  await payments().insertOne({
    orderId: order._id,
    transactionId,
    amount: order.amount,
    method: "stripe",
    status: "pending",
    gatewaySessionId: session.id,
    gatewayResponse: { amountUsdCents: unitAmount, usdRate: Number(process.env.USD_TO_BDT_RATE) || 120 },
    createdAt: new Date(),
  });

  return { paymentUrl: session.url, orderId: order._id, transactionId };
}

// ---------- ২. টাকা এসেছে কি না যাচাই (শুধু server-side) ----------
export async function verifyAndComplete(sessionId) {
  if (!sessionId) throw new ApiError(400, "Missing payment session");

  const stripe = getStripe();
  const session = await stripe.checkout.sessions.retrieve(sessionId);

  const payment = await payments().findOne({ gatewaySessionId: session.id });
  if (!payment) throw new ApiError(404, "Payment record not found");

  const order = await orders().findOne({ _id: payment.orderId });
  if (!order) throw new ApiError(404, "Order not found");

  // আগেই প্রক্রিয়া হয়ে গেলে আবার কিছু করা হবে না (duplicate রোধ)
  if (payment.status === "paid") return { status: "paid", orderId: order._id };

  if (session.payment_status !== "paid") {
    await payments().updateOne(
      { _id: payment._id, status: "pending" },
      { $set: { status: "failed", gatewayResponse: { ...payment.gatewayResponse, paymentStatus: session.payment_status } } },
    );
    await orders().updateOne(
      { _id: order._id, paymentStatus: "unpaid" },
      { $set: { paymentStatus: "failed", updatedAt: new Date() } },
    );
    return { status: "failed", orderId: order._id };
  }

  // একই order-এ আগেই অন্য কোনো payment সফল হয়েছে কি না
  const otherPaid = await payments().countDocuments({
    orderId: order._id,
    status: "paid",
    _id: { $ne: payment._id },
  });
  if (otherPaid) {
    await payments().updateOne({ _id: payment._id }, { $set: { status: "failed" } });
    throw new ApiError(409, "This order has already been paid");
  }

  // payment-কে atomic ভাবে "paid" করা: একসাথে দুইবার callback এলে একবারই কাজ করবে
  const marked = await payments().updateOne(
    { _id: payment._id, status: "pending" },
    {
      $set: {
        status: "paid",
        gatewayResponse: {
          ...payment.gatewayResponse,
          stripePaymentIntent: session.payment_intent,
          amountTotalUsdCents: session.amount_total,
          currency: session.currency,
        },
      },
    },
  );
  if (!marked.matchedCount) return { status: "paid", orderId: order._id };

  await orders().updateOne(
    { _id: order._id },
    {
      $set: { paymentStatus: "paid", status: "confirmed", updatedAt: new Date() },
      $push: { timeline: { status: "confirmed", at: new Date(), note: "Payment received" } },
    },
  );

  // বিক্রি হয়ে গেলে listing আর public তালিকায় থাকবে না
  await getDB()
    .collection("listings")
    .updateOne(
      { _id: order.listingId },
      { $set: { status: "sold", isFeatured: false, updatedAt: new Date() } },
    );

  const listing = await getDB().collection("listings").findOne({ _id: order.listingId });

  await createNotification({
    userId: order.buyerId,
    type: "payment_success",
    title: "Payment successful",
    message: `Your payment for "${listing?.title || "your order"}" was received.`,
    link: `/dashboard/user/orders/${order._id}`,
  });
  await createNotification({
    userId: order.sellerId,
    type: "order_placed",
    title: "New order received",
    message: `You have a new paid order for "${listing?.title || "your listing"}". Please ship it soon.`,
    link: "/dashboard/seller/sales",
  });

  return { status: "paid", orderId: order._id };
}

// ---------- ৩. Buyer টাকা না দিয়ে ফিরে এলে ----------
export async function handleCancel(orderId) {
  if (!ObjectId.isValid(orderId)) return;
  await payments().updateMany(
    { orderId: new ObjectId(orderId), status: "pending" },
    { $set: { status: "failed" } },
  );
}

// ---------- ৪. Payment-এর ইতিহাস (user, seller, admin dashboard-এর জন্য) ----------
export async function getPaymentHistory(user, scope, q) {
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(q.limit) || 10, 1), 50);

  const orderMatch = {};
  if (scope === "buyer") orderMatch["order.buyerId"] = toId(user.id);
  if (scope === "seller") orderMatch["order.sellerId"] = toId(user.id);

  const pipeline = [
    { $lookup: { from: "orders", localField: "orderId", foreignField: "_id", as: "order" } },
    { $unwind: "$order" },
    { $match: orderMatch },
    ...(q.status ? [{ $match: { status: q.status } }] : []),
    { $lookup: { from: "users", localField: "order.buyerId", foreignField: "_id", as: "buyer" } },
    { $lookup: { from: "users", localField: "order.sellerId", foreignField: "_id", as: "seller" } },
    { $lookup: { from: "listings", localField: "order.listingId", foreignField: "_id", as: "listing" } },
    { $unwind: { path: "$buyer", preserveNullAndEmptyArrays: true } },
    { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
    { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
    {
      $project: {
        transactionId: 1, orderId: 1, amount: 1, method: 1, status: 1, createdAt: 1,
        buyerName: "$buyer.name", sellerName: "$seller.name", listingTitle: "$listing.title",
      },
    },
    { $sort: { createdAt: -1 } },
  ];

  const [data, count] = await Promise.all([
    payments().aggregate([...pipeline, { $skip: (page - 1) * limit }, { $limit: limit }]).toArray(),
    payments().aggregate([...pipeline, { $count: "n" }]).toArray(),
  ]);
  const total = count[0]?.n || 0;

  return { data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}