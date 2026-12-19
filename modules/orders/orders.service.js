import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { createNotification } from "../notifications/notifications.service.js";

const ORDER_STATUSES = ["pending", "confirmed", "shipped", "delivered", "cancelled", "refunded"];
const PAYMENT_STATUSES = ["unpaid", "paid", "failed", "refunded"];
const toId = (id) => (ObjectId.isValid(id) ? new ObjectId(id) : id);
const orders = () => getDB().collection("orders");

// তালিকার জন্য: listing, seller, buyer-এর দরকারি তথ্য জুড়ে দেয়
const listStages = [
  { $lookup: { from: "listings", localField: "listingId", foreignField: "_id", as: "listing" } },
  { $lookup: { from: "users", localField: "sellerId", foreignField: "_id", as: "seller" } },
  { $lookup: { from: "users", localField: "buyerId", foreignField: "_id", as: "buyer" } },
  { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
  { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
  { $unwind: { path: "$buyer", preserveNullAndEmptyArrays: true } },
  {
    $addFields: {
      listingTitle: "$listing.title",
      listingImage: { $arrayElemAt: ["$listing.images", 0] },
      sellerName: "$seller.name",
      buyerName: "$buyer.name",
      buyerEmail: "$buyer.email",
    },
  },
  { $project: { listing: 0, seller: 0, buyer: 0 } },
];

async function paginate(filter, q) {
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(q.limit) || 10, 1), 50);
  const [total, data] = await Promise.all([
    orders().countDocuments(filter),
    orders()
      .aggregate([
        { $match: filter },
        { $sort: { createdAt: -1 } },
        { $skip: (page - 1) * limit },
        { $limit: limit },
        ...listStages,
      ])
      .toArray(),
  ]);
  return { data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

function readStatusFilters(q, filter) {
  if (q.status) {
    if (!ORDER_STATUSES.includes(q.status)) throw new ApiError(400, "Invalid order status");
    filter.status = q.status;
  }
  if (q.paymentStatus) {
    if (!PAYMENT_STATUSES.includes(q.paymentStatus)) throw new ApiError(400, "Invalid payment status");
    filter.paymentStatus = q.paymentStatus;
  }
}

function validateShipping(input = {}) {
  const fullName = String(input.fullName || "").trim();
  const phone = String(input.phone || "").trim();
  const address = String(input.address || "").trim();
  const city = String(input.city || "").trim();
  const notes = String(input.notes || "").trim().slice(0, 300);

  if (fullName.length < 2 || fullName.length > 80) throw new ApiError(400, "Enter the receiver's full name");
  if (!/^[+\d][\d\s-]{6,19}$/.test(phone)) throw new ApiError(400, "Enter a valid phone number");
  if (address.length < 5 || address.length > 200) throw new ApiError(400, "Enter a complete address");
  if (city.length < 2 || city.length > 60) throw new ApiError(400, "Enter the city");

  return { fullName, phone, address, city, notes };
}

async function findOrderOrFail(id) {
  if (!ObjectId.isValid(id)) throw new ApiError(400, "Invalid order id");
  const order = await orders().findOne({ _id: new ObjectId(id) });
  if (!order) throw new ApiError(404, "Order not found");
  return order;
}

// status বদলায় আর timeline-এ লিখে রাখে; আগের status না মিললে কিছুই বদলায় না
async function changeStatus(order, from, to, note) {
  const result = await orders().updateOne(
    { _id: order._id, status: from },
    {
      $set: { status: to, updatedAt: new Date() },
      $push: { timeline: { status: to, at: new Date(), note } },
    },
  );
  if (!result.matchedCount) throw new ApiError(409, "This order was just updated. Please refresh.");
}

// ---------- payments module ব্যবহার করবে ----------
export async function createPendingOrder(user, { listingId, shippingAddress }) {
  if (!ObjectId.isValid(listingId)) throw new ApiError(400, "Invalid listing");
  const shipping = validateShipping(shippingAddress);

  const listing = await getDB()
    .collection("listings")
    .findOne({ _id: new ObjectId(listingId), status: { $in: ["approved", "active"] } });
  if (!listing) throw new ApiError(404, "This listing is no longer available");
  if (String(listing.sellerId) === String(user.id)) {
    throw new ApiError(400, "You cannot buy your own listing");
  }

  const alreadySold = await orders().countDocuments({
    listingId: listing._id,
    paymentStatus: "paid",
    status: { $nin: ["cancelled", "refunded"] },
  });
  if (alreadySold) throw new ApiError(409, "This item has already been sold");

  const buyerId = toId(user.id);

  // একই buyer আগে শুরু করে ফেলে রাখা order থাকলে সেটাই আবার ব্যবহার হবে
  const existing = await orders().findOne({
    buyerId,
    listingId: listing._id,
    status: "pending",
    paymentStatus: { $in: ["unpaid", "failed"] },
  });
  if (existing) {
    const fresh = {
      shippingAddress: shipping,
      amount: listing.price,
      paymentStatus: "unpaid",
      updatedAt: new Date(),
    };
    await orders().updateOne({ _id: existing._id }, { $set: fresh });
    return { ...existing, ...fresh };
  }

  const order = {
    buyerId,
    sellerId: listing.sellerId,
    listingId: listing._id,
    amount: listing.price, // দাম সবসময় database থেকে
    status: "pending",
    paymentStatus: "unpaid",
    shippingAddress: shipping,
    timeline: [{ status: "pending", at: new Date(), note: "Order placed" }],
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const result = await orders().insertOne(order);
  return { _id: result.insertedId, ...order };
}

// ---------- তালিকা ----------
export async function getMyOrders(user, q) {
  const filter = { buyerId: toId(user.id) };
  readStatusFilters(q, filter);
  // টাকা না দেওয়া অসম্পূর্ণ order সাধারণ তালিকায় দেখানো হয় না
  if (!q.status && !q.paymentStatus) {
    filter.$nor = [{ status: "pending", paymentStatus: { $in: ["unpaid", "failed"] } }];
  }
  return paginate(filter, q);
}

export async function getSales(user, q) {
  const filter = { sellerId: toId(user.id), paymentStatus: { $in: ["paid", "refunded"] } };
  readStatusFilters(q, filter);
  return paginate(filter, q);
}

// ---------- একটা order-এর বিস্তারিত ----------
export async function getOrderDetails(user, id) {
  const order = await findOrderOrFail(id);
  const isBuyer = String(order.buyerId) === String(user.id);
  const isSeller = String(order.sellerId) === String(user.id);
  if (!isBuyer && !isSeller && user.role !== "admin") {
    throw new ApiError(403, "You cannot view this order");
  }

  const [full] = await orders()
    .aggregate([
      { $match: { _id: order._id } },
      { $lookup: { from: "listings", localField: "listingId", foreignField: "_id", as: "listing" } },
      { $lookup: { from: "users", localField: "sellerId", foreignField: "_id", as: "seller" } },
      { $lookup: { from: "users", localField: "buyerId", foreignField: "_id", as: "buyer" } },
      { $lookup: { from: "payments", localField: "_id", foreignField: "orderId", as: "payments" } },
      { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
      { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
      { $unwind: { path: "$buyer", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          buyerId: 1, sellerId: 1, listingId: 1, amount: 1, status: 1, paymentStatus: 1,
          shippingAddress: 1, timeline: 1, createdAt: 1, updatedAt: 1,
          listing: { _id: "$listing._id", title: "$listing.title", images: "$listing.images", condition: "$listing.condition", location: "$listing.location" },
          seller: { name: "$seller.name", businessName: "$seller.businessName", image: "$seller.image", phone: "$seller.phone" },
          buyer: { name: "$buyer.name", email: "$buyer.email", phone: "$buyer.phone" },
          payments: { $map: { input: "$payments", as: "p", in: { transactionId: "$$p.transactionId", method: "$$p.method", status: "$$p.status", amount: "$$p.amount", createdAt: "$$p.createdAt" } } },
        },
      },
    ])
    .toArray();
  return full;
}

// ---------- status বদল ----------
export async function markShipped(user, id) {
  const order = await findOrderOrFail(id);
  if (String(order.sellerId) !== String(user.id)) {
    throw new ApiError(403, "You can only update your own sales");
  }
  if (order.status !== "confirmed" || order.paymentStatus !== "paid") {
    throw new ApiError(400, "Only paid and confirmed orders can be shipped");
  }
  await changeStatus(order, "confirmed", "shipped", "Seller shipped the item");
  await createNotification({
    userId: order.buyerId,
    type: "order_shipped",
    title: "Your order has been shipped",
    message: "The seller shipped your item. Mark it as delivered once you receive it.",
    link: `/dashboard/user/orders/${order._id}`,
  });
}

export async function markDelivered(user, id) {
  const order = await findOrderOrFail(id);
  const isBuyer = String(order.buyerId) === String(user.id);
  const isSeller = String(order.sellerId) === String(user.id);
  if (!isBuyer && !isSeller) throw new ApiError(403, "You cannot update this order");
  if (order.status !== "shipped") {
    throw new ApiError(400, "Only shipped orders can be marked as delivered");
  }

  await changeStatus(
    order, "shipped", "delivered",
    isBuyer ? "Buyer confirmed delivery" : "Seller marked as delivered",
  );
  await createNotification({
    userId: isBuyer ? order.sellerId : order.buyerId,
    type: "order_delivered",
    title: "Order delivered",
    message: isBuyer
      ? "The buyer confirmed receiving the item."
      : "The seller marked your order as delivered. You can now leave a review.",
    link: isBuyer ? "/dashboard/seller/sales" : `/dashboard/user/orders/${order._id}`,
  });
}

export async function cancelOrder(user, id) {
  const order = await findOrderOrFail(id);
  if (String(order.buyerId) !== String(user.id)) {
    throw new ApiError(403, "You can only cancel your own orders");
  }
  if (order.status !== "pending" || order.paymentStatus === "paid") {
    throw new ApiError(400, "Only unpaid pending orders can be cancelled");
  }
  await changeStatus(order, "pending", "cancelled", "Buyer cancelled the order");
}