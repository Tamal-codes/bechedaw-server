import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";

const CONDITIONS = ["new", "like-new", "used", "refurbished"];
const toId = (id) => (ObjectId.isValid(id) ? new ObjectId(id) : id);
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const isHttpUrl = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
};

async function validateListing(body, { partial = false } = {}) {
  const data = {};

  if (!partial || body.title !== undefined) {
    const title = String(body.title || "").trim();
    if (title.length < 3 || title.length > 100) {
      throw new ApiError(400, "Title must be 3 to 100 characters");
    }
    data.title = title;
  }

  if (!partial || body.description !== undefined) {
    const description = String(body.description || "").trim();
    if (description.length < 20 || description.length > 2000) {
      throw new ApiError(400, "Description must be 20 to 2000 characters");
    }
    data.description = description;
  }

  if (!partial || body.price !== undefined) {
    const price = Number(body.price);
    if (!Number.isFinite(price) || price <= 0 || price > 100000000) {
      throw new ApiError(400, "Price must be a number greater than 0");
    }
    data.price = Math.round(price * 100) / 100;
  }

  if (!partial || body.condition !== undefined) {
    if (!CONDITIONS.includes(body.condition)) {
      throw new ApiError(400, "Invalid condition");
    }
    data.condition = body.condition;
  }

  if (!partial || body.location !== undefined) {
    const location = String(body.location || "").trim();
    if (location.length < 2 || location.length > 100) {
      throw new ApiError(400, "Location must be 2 to 100 characters");
    }
    data.location = location;
  }

  if (!partial || body.categoryId !== undefined) {
    if (!ObjectId.isValid(body.categoryId)) {
      throw new ApiError(400, "Please select a valid category");
    }
    const category = await getDB()
      .collection("categories")
      .findOne({ _id: new ObjectId(body.categoryId), isActive: true });
    if (!category) throw new ApiError(400, "Selected category is not available");
    data.categoryId = category._id;
  }

  if (!partial || body.images !== undefined) {
    const images = Array.isArray(body.images) ? body.images : [];
    if (images.length < 1 || images.length > 5) {
      throw new ApiError(400, "Add 1 to 5 images");
    }
    if (!images.every((url) => typeof url === "string" && isHttpUrl(url))) {
      throw new ApiError(400, "Images must be valid URLs");
    }
    data.images = images;
  }

  return data;
}

async function findOwnListing(user, id) {
  if (!ObjectId.isValid(id)) throw new ApiError(400, "Invalid listing id");
  const listing = await getDB()
    .collection("listings")
    .findOne({ _id: new ObjectId(id), status: { $ne: "removed" } });
  if (!listing) throw new ApiError(404, "Listing not found");
  // অন্য seller-এর listing ছোঁয়া যাবে না
  if (String(listing.sellerId) !== String(user.id)) {
    throw new ApiError(403, "You can only manage your own listings");
  }
  return listing;
}

// এই listing-এর কোনো সক্রিয় (বাতিল নয় এমন) order আছে কি না
async function hasActiveOrders(listingId) {
  const count = await getDB()
    .collection("orders")
    .countDocuments({
      listingId,
      status: { $in: ["pending", "confirmed", "shipped", "delivered"] },
    });
  return count > 0;
}

export async function createListing(user, body) {
  const data = await validateListing(body);
  const listing = {
    ...data,
    sellerId: toId(user.id),
    status: "pending",
    isFeatured: false,
    views: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const result = await getDB().collection("listings").insertOne(listing);
  return { _id: result.insertedId, ...listing };
}

export async function getMyListings(user, q) {
  const filter = { sellerId: toId(user.id), status: { $ne: "removed" } };

  if (q.status) filter.status = q.status;
  if (q.search) filter.title = new RegExp(escapeRegex(String(q.search).trim()), "i");

  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(q.limit) || 10, 1), 50);

  const col = getDB().collection("listings");
  const [total, data] = await Promise.all([
    col.countDocuments(filter),
    col
      .aggregate([
        { $match: filter },
        { $sort: { createdAt: -1 } },
        { $skip: (page - 1) * limit },
        { $limit: limit },
        { $lookup: { from: "categories", localField: "categoryId", foreignField: "_id", as: "category" } },
        { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
        { $addFields: { categoryName: "$category.name" } },
        { $project: { category: 0 } },
      ])
      .toArray(),
  ]);

  return { data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export async function getMyListingById(user, id) {
  return findOwnListing(user, id);
}

export async function updateListing(user, id, body) {
  const listing = await findOwnListing(user, id);
  if (listing.status === "sold") {
    throw new ApiError(400, "A sold listing cannot be edited");
  }

  const data = await validateListing(body, { partial: true });

  // অর্ডার থাকলে দাম বদলানো যাবে না
  if (data.price !== undefined && data.price !== listing.price) {
    if (await hasActiveOrders(listing._id)) {
      throw new ApiError(400, "Price cannot be changed because this listing has orders");
    }
  }

  const update = { ...data, updatedAt: new Date() };
  // rejected listing সম্পাদনা করলে আবার পর্যালোচনার জন্য pending হবে
  if (listing.status === "rejected") update.status = "pending";

  await getDB().collection("listings").updateOne({ _id: listing._id }, { $set: update });
  return { ...listing, ...update };
}

export async function deleteListing(user, id) {
  const listing = await findOwnListing(user, id);
  const col = getDB().collection("listings");

  const anyOrders = await getDB()
    .collection("orders")
    .countDocuments({ listingId: listing._id });

  if (anyOrders > 0 || listing.status === "sold") {
    // পুরনো order-এর record ঠিক রাখতে মুছে না ফেলে লুকিয়ে ফেলা হয়
    await col.updateOne(
      { _id: listing._id },
      { $set: { status: "removed", isFeatured: false, updatedAt: new Date() } },
    );
    return { archived: true };
  }

  await col.deleteOne({ _id: listing._id });
  return { archived: false };
}
