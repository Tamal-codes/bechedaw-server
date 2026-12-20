import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { createNotification } from "../notifications/notifications.service.js";

const reviews = () => getDB().collection("reviews");
const toId = (id) => (ObjectId.isValid(id) ? new ObjectId(id) : id);

// orderId unique হতে হবে (doc অনুযায়ী), তাই database নিজেই duplicate আটকাবে
let indexReady = false;
async function ensureIndex() {
  if (indexReady) return;
  await reviews().createIndex({ orderId: 1 }, { unique: true });
  indexReady = true;
}

// ---------- Review দেওয়া ----------
export async function createReview(user, body) {
  await ensureIndex();

  if (!ObjectId.isValid(body.orderId)) throw new ApiError(400, "Invalid order");
  const rating = Number(body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new ApiError(400, "Rating must be a whole number from 1 to 5");
  }
  const comment = String(body.comment || "").trim();
  if (comment.length < 5 || comment.length > 500) {
    throw new ApiError(400, "Comment must be 5 to 500 characters");
  }

  const order = await getDB()
    .collection("orders")
    .findOne({ _id: new ObjectId(body.orderId) });
  if (!order) throw new ApiError(404, "Order not found");

  // অন্যের order-এ review দেওয়া যাবে না
  if (String(order.buyerId) !== String(user.id)) {
    throw new ApiError(403, "You can only review your own orders");
  }
  // শুধু delivered order-এ
  if (order.status !== "delivered") {
    throw new ApiError(400, "You can review an order only after it is delivered");
  }

  const review = {
    orderId: order._id,
    reviewerId: toId(user.id),
    sellerId: order.sellerId,
    listingId: order.listingId,
    rating,
    comment,
    createdAt: new Date(),
  };

  try {
    const result = await reviews().insertOne(review);
    review._id = result.insertedId;
  } catch (error) {
    if (error.code === 11000) {
      throw new ApiError(409, "You have already reviewed this order");
    }
    throw error;
  }

  const listing = await getDB().collection("listings").findOne({ _id: order.listingId });
  await createNotification({
    userId: order.sellerId,
    type: "review_received",
    title: "New review received",
    message: `${user.name} gave you ${rating} star${rating > 1 ? "s" : ""} for "${listing?.title || "your listing"}".`,
    link: "/dashboard/seller",
  });

  return review;
}

// ---------- নিজের review-গুলো ----------
export async function getMyReviews(user) {
  return reviews()
    .aggregate([
      { $match: { reviewerId: toId(user.id) } },
      { $sort: { createdAt: -1 } },
      { $lookup: { from: "listings", localField: "listingId", foreignField: "_id", as: "listing" } },
      { $lookup: { from: "users", localField: "sellerId", foreignField: "_id", as: "seller" } },
      { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
      { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          orderId: 1, rating: 1, comment: 1, createdAt: 1,
          listingTitle: "$listing.title",
          listingImage: { $arrayElemAt: ["$listing.images", 0] },
          sellerName: "$seller.name",
        },
      },
    ])
    .toArray();
}

// ---------- Home-এর testimonials (সবার জন্য খোলা) ----------
export async function getTestimonials(limit = 6) {
  const rows = await reviews()
    .aggregate([
      { $match: { rating: { $gte: 4 }, comment: { $exists: true } } },
      { $sort: { createdAt: -1 } },
      { $limit: Math.min(Math.max(Number(limit) || 6, 1), 12) },
      { $lookup: { from: "users", localField: "reviewerId", foreignField: "_id", as: "reviewer" } },
      { $lookup: { from: "listings", localField: "listingId", foreignField: "_id", as: "listing" } },
      { $unwind: { path: "$reviewer", preserveNullAndEmptyArrays: true } },
      { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          rating: 1, comment: 1, createdAt: 1,
          reviewerName: "$reviewer.name",
          reviewerImage: "$reviewer.image",
          listingTitle: "$listing.title",
        },
      },
    ])
    .toArray();

  // শুধু ছোট https লিংক ফেরত যাবে (বিশাল base64 ছবি নয়)
  return rows.map((r) => ({
    ...r,
    reviewerImage:
      typeof r.reviewerImage === "string" && r.reviewerImage.startsWith("http")
        ? r.reviewerImage
        : null,
  }));
}

// ---------- Admin ----------
export async function listAllReviews(q) {
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(q.limit) || 10, 1), 50);
  const match = {};
  if (q.rating) {
    const rating = Number(q.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new ApiError(400, "Invalid rating filter");
    }
    match.rating = rating;
  }

  const [total, data] = await Promise.all([
    reviews().countDocuments(match),
    reviews()
      .aggregate([
        { $match: match },
        { $sort: { createdAt: -1 } },
        { $skip: (page - 1) * limit },
        { $limit: limit },
        { $lookup: { from: "users", localField: "reviewerId", foreignField: "_id", as: "reviewer" } },
        { $lookup: { from: "users", localField: "sellerId", foreignField: "_id", as: "seller" } },
        { $lookup: { from: "listings", localField: "listingId", foreignField: "_id", as: "listing" } },
        { $unwind: { path: "$reviewer", preserveNullAndEmptyArrays: true } },
        { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
        { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            orderId: 1, rating: 1, comment: 1, createdAt: 1,
            reviewerName: "$reviewer.name", reviewerEmail: "$reviewer.email",
            sellerName: "$seller.name", listingTitle: "$listing.title",
          },
        },
      ])
      .toArray(),
  ]);

  return { data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export async function removeReview(id) {
  if (!ObjectId.isValid(id)) throw new ApiError(400, "Invalid review id");
  const result = await reviews().deleteOne({ _id: new ObjectId(id) });
  if (!result.deletedCount) throw new ApiError(404, "Review not found");
}