import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { createNotification } from "../notifications/notifications.service.js";

const users = () => getDB().collection("users");
const toId = (id) => (ObjectId.isValid(id) ? new ObjectId(id) : id);
const bothForms = (id) => [toId(id), String(id)];
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function findTarget(id) {
  if (!ObjectId.isValid(id)) throw new ApiError(400, "Invalid user id");
  const user = await users().findOne({ _id: { $in: bothForms(id) } });
  if (!user) throw new ApiError(404, "User not found");
  if (user.role === "admin") throw new ApiError(400, "Admin accounts cannot be changed here");
  return user;
}

export async function listUsers(q) {
  const filter = { role: { $ne: "admin" } };
  if (q.role === "user" || q.role === "seller") filter.role = q.role;
  else if (q.role !== "all") filter.role = "user"; // ডিফল্ট: সাধারণ user
  if (q.banned === "true") filter.isBanned = true;
  if (q.search) {
    const rx = new RegExp(escapeRegex(String(q.search).trim()), "i");
    filter.$or = [{ name: rx }, { email: rx }];
  }

  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(q.limit) || 10, 1), 50);

  const [total, data] = await Promise.all([
    users().countDocuments(filter),
    users()
      .aggregate([
        { $match: filter },
        { $sort: { createdAt: -1 } },
        { $skip: (page - 1) * limit },
        { $limit: limit },
        {
          $project: {
            name: 1, email: 1, phone: 1, role: 1, sellerStatus: 1, createdAt: 1,
            isBanned: { $ifNull: ["$isBanned", false] },
            image: {
              $cond: [{ $regexMatch: { input: { $ifNull: ["$image", ""] }, regex: "^https?:" } }, "$image", null],
            },
          },
        },
      ])
      .toArray(),
  ]);

  return { data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export async function getUserDetails(id) {
  const target = await findTarget(id);
  const orders = await getDB()
    .collection("orders")
    .aggregate([
      { $match: { buyerId: target._id } },
      { $sort: { createdAt: -1 } },
      { $limit: 20 },
      { $lookup: { from: "listings", localField: "listingId", foreignField: "_id", as: "listing" } },
      { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
      { $project: { amount: 1, status: 1, paymentStatus: 1, createdAt: 1, listingTitle: "$listing.title" } },
    ])
    .toArray();

  return {
    user: {
      _id: target._id,
      name: target.name,
      email: target.email,
      phone: target.phone || "",
      address: target.address || "",
      role: target.role,
      sellerStatus: target.sellerStatus || null,
      isBanned: Boolean(target.isBanned),
      image: /^https?:\/\//i.test(target.image || "") ? target.image : null,
      createdAt: target.createdAt,
    },
    orders,
  };
}

export async function setBanned(admin, id, banned) {
  const target = await findTarget(id);
  if (String(target._id) === String(admin.id)) throw new ApiError(400, "You cannot ban yourself");

  await users().updateOne({ _id: target._id }, { $set: { isBanned: banned, updatedAt: new Date() } });
}

export async function promoteToSeller(admin, id) {
  const target = await findTarget(id);
  if (target.role === "seller" && target.sellerStatus === "approved") {
    throw new ApiError(400, "This user is already an approved seller");
  }

  await users().updateOne(
    { _id: target._id },
    { $set: { role: "seller", sellerStatus: "approved", updatedAt: new Date() } },
  );
  await getDB().collection("sellerApplications").updateMany(
    { userId: { $in: bothForms(target._id) }, status: "pending" },
    { $set: { status: "approved", reviewedBy: toId(admin.id), reviewedAt: new Date() } },
  );

  await createNotification({
    userId: target._id,
    type: "seller_approved",
    title: "You are now a seller",
    message: "An admin upgraded your account to a seller. You can now create listings.",
    link: "/dashboard/seller",
  });
}