import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { createNotification } from "../notifications/notifications.service.js";
import { getStripe } from "../payments/payments.gateway.js";

const orders = () => getDB().collection("orders");
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const ORDER_STATUSES = ["pending", "confirmed", "shipped", "delivered", "cancelled", "refunded"];
const PAYMENT_STATUSES = ["unpaid", "paid", "failed", "refunded"];

export async function listOrders(q) {
  const match = {};

  if (q.status) {
    if (!ORDER_STATUSES.includes(q.status)) throw new ApiError(400, "Invalid order status");
    match.status = q.status;
  }
  if (q.paymentStatus) {
    if (!PAYMENT_STATUSES.includes(q.paymentStatus)) throw new ApiError(400, "Invalid payment status");
    match.paymentStatus = q.paymentStatus;
  }
  if (q.from || q.to) {
    match.createdAt = {};
    if (q.from) {
      const from = new Date(q.from);
      if (Number.isNaN(from.getTime())) throw new ApiError(400, "Invalid start date");
      match.createdAt.$gte = from;
    }
    if (q.to) {
      const to = new Date(q.to);
      if (Number.isNaN(to.getTime())) throw new ApiError(400, "Invalid end date");
      to.setUTCHours(23, 59, 59, 999);
      match.createdAt.$lte = to;
    }
  }

  // order ID বা user-এর নাম/email দিয়ে খোঁজা
  const search = String(q.search || "").trim();
  if (search) {
    const or = [];
    if (/^[0-9a-f]{4,24}$/i.test(search)) or.push({ idStr: { $regex: `${search}$`, $options: "i" } });

    const rx = new RegExp(escapeRegex(search), "i");
    const people = await getDB()
      .collection("users")
      .find({ $or: [{ name: rx }, { email: rx }] }, { projection: { _id: 1 } })
      .limit(50)
      .toArray();
    if (people.length) {
      const ids = people.map((p) => p._id);
      or.push({ buyerId: { $in: ids } }, { sellerId: { $in: ids } });
    }
    if (!or.length) return { data: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 0 } };
    match.$or = or;
  }

  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(q.limit) || 10, 1), 50);
  const base = [{ $addFields: { idStr: { $toString: "$_id" } } }, { $match: match }];

  const [count, data] = await Promise.all([
    orders().aggregate([...base, { $count: "n" }]).toArray(),
    orders()
      .aggregate([
        ...base,
        { $sort: { createdAt: -1 } },
        { $skip: (page - 1) * limit },
        { $limit: limit },
        { $lookup: { from: "listings", localField: "listingId", foreignField: "_id", as: "listing" } },
        { $lookup: { from: "users", localField: "buyerId", foreignField: "_id", as: "buyer" } },
        { $lookup: { from: "users", localField: "sellerId", foreignField: "_id", as: "seller" } },
        { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
        { $unwind: { path: "$buyer", preserveNullAndEmptyArrays: true } },
        { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            amount: 1, status: 1, paymentStatus: 1, createdAt: 1, shippingAddress: 1, timeline: 1,
            listingTitle: "$listing.title",
            listingImage: { $arrayElemAt: ["$listing.images", 0] },
            buyerName: "$buyer.name",
            buyerEmail: "$buyer.email",
            sellerName: "$seller.name",
          },
        },
      ])
      .toArray(),
  ]);

  const total = count[0]?.n || 0;
  return { data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

// টাকা ফেরত: Stripe-এ refund, তারপর order, payment ও listing ঠিক করা
export async function refundOrder(id) {
  if (!ObjectId.isValid(id)) throw new ApiError(400, "Invalid order id");
  const order = await orders().findOne({ _id: new ObjectId(id) });
  if (!order) throw new ApiError(404, "Order not found");
  if (order.paymentStatus !== "paid") throw new ApiError(400, "Only paid orders can be refunded");

  const payments = getDB().collection("payments");
  const payment = await payments.findOne({ orderId: order._id, status: "paid" });
  const paymentIntent = payment?.gatewayResponse?.stripePaymentIntent;
  if (!payment || !paymentIntent) throw new ApiError(400, "No verified payment found for this order");

  // একসাথে দুইবার চাপলেও একবারই কাজ করবে
  const lock = await orders().updateOne(
    { _id: order._id, paymentStatus: "paid" },
    { $set: { paymentStatus: "refunding" } },
  );
  if (!lock.matchedCount) throw new ApiError(409, "This order is already being refunded");

  try {
    await getStripe().refunds.create({ payment_intent: paymentIntent });
  } catch (error) {
    await orders().updateOne({ _id: order._id }, { $set: { paymentStatus: "paid" } });
    console.error("Stripe refund failed:", error.message);
    throw new ApiError(502, "The refund could not be processed. Please try again.");
  }

  await payments.updateOne({ _id: payment._id }, { $set: { status: "refunded", refundedAt: new Date() } });
  await orders().updateOne(
    { _id: order._id },
    {
      $set: { paymentStatus: "refunded", status: "refunded", updatedAt: new Date() },
      $push: { timeline: { status: "refunded", at: new Date(), note: "Refunded by admin" } },
    },
  );
  // listing আবার বিক্রির জন্য খুলে দেওয়া হয়
  await getDB()
    .collection("listings")
    .updateOne({ _id: order.listingId, status: "sold" }, { $set: { status: "approved", updatedAt: new Date() } });

  const listing = await getDB().collection("listings").findOne({ _id: order.listingId });
  const title = listing?.title || "your order";
  await createNotification({
    userId: order.buyerId,
    type: "order_refunded",
    title: "Refund processed",
    message: `Your payment for "${title}" has been refunded.`,
    link: `/dashboard/user/orders/${order._id}`,
  });
  await createNotification({
    userId: order.sellerId,
    type: "order_refunded",
    title: "Order refunded",
    message: `The order for "${title}" was refunded by an admin.`,
    link: "/dashboard/seller/sales",
  });
}