import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { createNotification } from "../notifications/notifications.service.js";

const STATUSES = ["pending", "approved", "rejected", "sold", "active", "removed"];
const SORTS = {
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
  price_asc: { price: 1, createdAt: -1 },
  price_desc: { price: -1, createdAt: -1 },
  popular: { views: -1, createdAt: -1 },
};
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function findListingOrFail(id) {
  if (!ObjectId.isValid(id)) throw new ApiError(400, "Invalid listing id");
  const listing = await getDB()
    .collection("listings")
    .findOne({ _id: new ObjectId(id) });
  if (!listing) throw new ApiError(404, "Listing not found");
  return listing;
}

export async function listAllListings(q) {
  const filter = {};

  if (q.status) {
    if (!STATUSES.includes(q.status)) throw new ApiError(400, "Invalid status");
    filter.status = q.status;
  } else {
    filter.status = { $ne: "removed" };
  }
  if (q.category) {
    if (!ObjectId.isValid(q.category)) throw new ApiError(400, "Invalid category id");
    filter.categoryId = new ObjectId(q.category);
  }
  if (q.featured === "true") filter.isFeatured = true;
  if (q.search) {
    const rx = new RegExp(escapeRegex(String(q.search).trim()), "i");
    filter.$or = [{ title: rx }, { description: rx }];
  }

  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(q.limit) || 10, 1), 50);
  const sort = SORTS[q.sort] || SORTS.newest;

  const col = getDB().collection("listings");
  const [total, data] = await Promise.all([
    col.countDocuments(filter),
    col
      .aggregate([
        { $match: filter },
        { $sort: sort },
        { $skip: (page - 1) * limit },
        { $limit: limit },
        { $lookup: { from: "categories", localField: "categoryId", foreignField: "_id", as: "category" } },
        { $lookup: { from: "users", localField: "sellerId", foreignField: "_id", as: "seller" } },
        { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
        { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
        {
          $addFields: {
            categoryName: "$category.name",
            sellerName: "$seller.name",
            sellerEmail: "$seller.email",
          },
        },
        { $project: { category: 0, seller: 0 } },
      ])
      .toArray(),
  ]);

  return { data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export async function approveListing(id) {
  const listing = await findListingOrFail(id);
  if (!["pending", "rejected"].includes(listing.status)) {
    throw new ApiError(400, `A ${listing.status} listing cannot be approved`);
  }

  await getDB()
    .collection("listings")
    .updateOne(
      { _id: listing._id },
      { $set: { status: "approved", rejectionReason: null, updatedAt: new Date() } },
    );

  await createNotification({
    userId: listing.sellerId,
    type: "listing_approved",
    title: "Listing approved",
    message: `Your listing "${listing.title}" is now live on the marketplace.`,
    link: "/dashboard/seller/listings",
  });
}

export async function rejectListing(id, reason) {
  const listing = await findListingOrFail(id);
  if (listing.status !== "pending") {
    throw new ApiError(400, "Only pending listings can be rejected");
  }
  const cleanReason = String(reason || "").trim().slice(0, 300);

  await getDB()
    .collection("listings")
    .updateOne(
      { _id: listing._id },
      { $set: { status: "rejected", isFeatured: false, rejectionReason: cleanReason, updatedAt: new Date() } },
    );

  await createNotification({
    userId: listing.sellerId,
    type: "listing_rejected",
    title: "Listing rejected",
    message: cleanReason
      ? `Your listing "${listing.title}" was rejected. Reason: ${cleanReason}`
      : `Your listing "${listing.title}" was rejected.`,
    link: "/dashboard/seller/listings",
  });
}

export async function setFeatured(id, featured) {
  const listing = await findListingOrFail(id);
  if (featured && !["approved", "active"].includes(listing.status)) {
    throw new ApiError(400, "Only approved listings can be featured");
  }
  await getDB()
    .collection("listings")
    .updateOne({ _id: listing._id }, { $set: { isFeatured: featured, updatedAt: new Date() } });
}

export async function removeListing(id) {
  const listing = await findListingOrFail(id);
  // order-এর পুরনো record ঠিক রাখতে মুছে না ফেলে লুকিয়ে ফেলা হয়
  await getDB()
    .collection("listings")
    .updateOne(
      { _id: listing._id },
      { $set: { status: "removed", isFeatured: false, updatedAt: new Date() } },
    );

  await createNotification({
    userId: listing.sellerId,
    type: "listing_removed",
    title: "Listing removed",
    message: `Your listing "${listing.title}" was removed by an admin.`,
    link: "/dashboard/seller/listings",
  });
}