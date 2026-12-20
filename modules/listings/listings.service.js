import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";

const PUBLIC_STATUSES = ["approved", "active"];
const CONDITIONS = ["new", "like-new", "used", "refurbished"];
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const SORTS = {
  newest: { createdAt: -1 },
  price_asc: { price: 1, createdAt: -1 },
  price_desc: { price: -1, createdAt: -1 },
  popular: { views: -1, createdAt: -1 },
};

// category ও seller-এর তথ্য জোড়া লাগায় এবং শুধু public field রাখে
const publicPipelineTail = [
  { $lookup: { from: "categories", localField: "categoryId", foreignField: "_id", as: "category" } },
  { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
  { $lookup: { from: "users", localField: "sellerId", foreignField: "_id", as: "seller" } },
  { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
  {
    $project: {
      title: 1, description: 1, images: 1, price: 1, condition: 1, location: 1,
      isFeatured: 1, views: 1, createdAt: 1, sellerId: 1, categoryId: 1,
      categoryName: "$category.name",
      sellerName: "$seller.name",
      sellerBusinessName: "$seller.businessName",
    },
  },
];

// Challenge 2: search, filter, sort, pagination সব MongoDB দিয়ে
export async function searchListings(q) {
  const filter = { status: { $in: PUBLIC_STATUSES } };

  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search.trim()), "i");
    filter.$or = [{ title: rx }, { description: rx }];
  }
  if (q.category) {
    if (!ObjectId.isValid(q.category)) throw new ApiError(400, "Invalid category id");
    filter.categoryId = new ObjectId(q.category);
  }
  if (q.condition) {
    if (!CONDITIONS.includes(q.condition)) throw new ApiError(400, "Invalid condition");
    filter.condition = q.condition;
  }
  if (q.location) filter.location = new RegExp(escapeRegex(q.location.trim()), "i");

  const min = q.minPrice !== undefined && q.minPrice !== "" ? Number(q.minPrice) : null;
  const max = q.maxPrice !== undefined && q.maxPrice !== "" ? Number(q.maxPrice) : null;
  if ((min !== null && Number.isNaN(min)) || (max !== null && Number.isNaN(max))) {
    throw new ApiError(400, "Price filters must be numbers");
  }
  if (min !== null || max !== null) {
    filter.price = {};
    if (min !== null) filter.price.$gte = min;
    if (max !== null) filter.price.$lte = max;
  }

  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(q.limit) || 12, 1), 50);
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
        ...publicPipelineTail,
      ])
      .toArray(),
  ]);

  return { data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export async function getFeaturedListings(limit = 8) {
  return getDB()
    .collection("listings")
    .aggregate([
      { $match: { status: { $in: PUBLIC_STATUSES }, isFeatured: true } },
      { $sort: { createdAt: -1 } },
      { $limit: Math.min(Math.max(Number(limit) || 8, 1), 20) },
      ...publicPipelineTail,
    ])
    .toArray();
}

export async function getListingById(id) {
  if (!ObjectId.isValid(id)) throw new ApiError(400, "Invalid listing id");
  const col = getDB().collection("listings");
  const _id = new ObjectId(id);

  const found = await col.findOne({ _id, status: { $in: PUBLIC_STATUSES } });
  if (!found) throw new ApiError(404, "Listing not found");
  await col.updateOne({ _id }, { $inc: { views: 1 } });

  const [listing] = await col.aggregate([{ $match: { _id } }, ...publicPipelineTail]).toArray();
  return listing;
}