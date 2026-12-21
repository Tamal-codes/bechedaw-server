import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";

const col = (name) => getDB().collection(name);
const toId = (id) => (ObjectId.isValid(id) ? new ObjectId(id) : id);
const bothForms = (id) => [toId(id), String(id)];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const PAID = { paymentStatus: "paid", status: { $nin: ["cancelled", "refunded"] } };
const SETTLED = { paymentStatus: { $in: ["paid", "refunded"] } };

function lastMonths(count = 6) {
  const now = new Date();
  const out = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    out.push({
      key: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`,
      label: MONTHS[d.getUTCMonth()],
    });
  }
  return out;
}

const sinceDate = (count = 6) => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (count - 1), 1));
};

const monthKey = { $dateToString: { format: "%Y-%m", date: "$createdAt" } };

// গত ৬ মাসের মাসওয়ারি যোগফল বা গণনা (ফাঁকা মাসে ০)
async function monthlySeries(collection, match, valueExpr = 1) {
  const rows = await col(collection)
    .aggregate([
      { $match: { ...match, createdAt: { $gte: sinceDate() } } },
      { $group: { _id: monthKey, value: { $sum: valueExpr } } },
    ])
    .toArray();
  const map = new Map(rows.map((r) => [r._id, r.value]));
  return lastMonths().map((m) => ({ month: m.label, value: map.get(m.key) || 0 }));
}

async function sumAmount(match) {
  const [row] = await col("orders")
    .aggregate([{ $match: match }, { $group: { _id: null, total: { $sum: "$amount" } } }])
    .toArray();
  return row?.total || 0;
}

async function listingCounts(match = {}) {
  const rows = await col("listings")
    .aggregate([
      { $match: { ...match, status: { $ne: "removed" } } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ])
    .toArray();
  const by = Object.fromEntries(rows.map((r) => [r._id, r.count]));
  return {
    active: (by.approved || 0) + (by.active || 0),
    pending: by.pending || 0,
    sold: by.sold || 0,
    rejected: by.rejected || 0,
    total: rows.reduce((sum, r) => sum + r.count, 0),
  };
}

const recentOrderStages = [
  { $sort: { createdAt: -1 } },
  { $limit: 5 },
  { $lookup: { from: "listings", localField: "listingId", foreignField: "_id", as: "listing" } },
  { $lookup: { from: "users", localField: "buyerId", foreignField: "_id", as: "buyer" } },
  { $lookup: { from: "users", localField: "sellerId", foreignField: "_id", as: "seller" } },
  { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
  { $unwind: { path: "$buyer", preserveNullAndEmptyArrays: true } },
  { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
  {
    $project: {
      amount: 1, status: 1, paymentStatus: 1, createdAt: 1,
      listingTitle: "$listing.title",
      listingImage: { $arrayElemAt: ["$listing.images", 0] },
      buyerName: "$buyer.name",
      sellerName: "$seller.name",
    },
  },
];

// ---------------- User (buyer) ----------------
export async function userStats(user) {
  const buyerId = toId(user.id);
  const paid = { buyerId, ...PAID };
  const settled = { buyerId, ...SETTLED };

  const [totalSpent, totalOrders, userDoc, recentOrders, recentReviews, spending] = await Promise.all([
    sumAmount(paid),
    col("orders").countDocuments(settled),
    col("users").findOne({ _id: { $in: bothForms(user.id) } }, { projection: { wishlist: 1 } }),
    col("orders").aggregate([{ $match: settled }, ...recentOrderStages]).toArray(),
    col("reviews")
      .aggregate([
        { $match: { reviewerId: buyerId } },
        { $sort: { createdAt: -1 } },
        { $limit: 3 },
        { $lookup: { from: "listings", localField: "listingId", foreignField: "_id", as: "listing" } },
        { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
        { $project: { rating: 1, comment: 1, createdAt: 1, listingTitle: "$listing.title" } },
      ])
      .toArray(),
    monthlySeries("orders", paid, "$amount"),
  ]);

  return {
    totalOrders,
    totalSpent,
    wishlistCount: (userDoc?.wishlist || []).length,
    recentOrders,
    recentReviews,
    monthlySpending: spending.map((m) => ({ month: m.month, amount: m.value })),
  };
}

// ---------------- Seller ----------------
export async function sellerStats(user) {
  const sellerId = toId(user.id);
  const paid = { sellerId, ...PAID };

  const [listings, totalOrders, totalRevenue, pendingShipments, recentOrders, revenue] = await Promise.all([
    listingCounts({ sellerId }),
    col("orders").countDocuments({ sellerId, ...SETTLED }),
    sumAmount(paid),
    col("orders").countDocuments({ sellerId, status: "confirmed", paymentStatus: "paid" }),
    col("orders")
      .aggregate([{ $match: { sellerId, ...SETTLED } }, ...recentOrderStages])
      .toArray(),
    monthlySeries("orders", paid, "$amount"),
  ]);

  return {
    listings,
    totalOrders,
    totalRevenue,
    pendingShipments,
    recentOrders,
    monthlyRevenue: revenue.map((m) => ({ month: m.month, revenue: m.value })),
    listingStatusDistribution: [
      { name: "Active", value: listings.active },
      { name: "Pending", value: listings.pending },
      { name: "Sold", value: listings.sold },
    ],
  };
}

// ---------------- Admin ----------------
export async function adminStats() {
  const [
    totalUsers, sellerPending, sellerApproved, pendingApps, listings, totalOrders, totalRevenue,
    listingTrend, orderTrend, revenueTrend, topCategories, applicationRows,
  ] = await Promise.all([
    col("users").countDocuments({ role: { $ne: "admin" } }),
    col("users").countDocuments({ role: "seller", sellerStatus: "pending" }),
    col("users").countDocuments({ role: "seller", sellerStatus: "approved" }),
    col("sellerApplications").countDocuments({ status: "pending" }),
    listingCounts(),
    col("orders").countDocuments(SETTLED),
    sumAmount(PAID),
    monthlySeries("listings", { status: { $ne: "removed" } }),
    monthlySeries("orders", SETTLED),
    monthlySeries("orders", PAID, "$amount"),
    col("listings")
      .aggregate([
        { $match: { status: { $ne: "removed" } } },
        { $group: { _id: "$categoryId", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 6 },
        { $lookup: { from: "categories", localField: "_id", foreignField: "_id", as: "category" } },
        { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
        { $project: { _id: 0, name: { $ifNull: ["$category.name", "Uncategorized"] }, count: 1 } },
      ])
      .toArray(),
    col("sellerApplications")
      .aggregate([
        { $match: { createdAt: { $gte: sinceDate() } } },
        {
          $group: {
            _id: monthKey,
            applications: { $sum: 1 },
            approved: { $sum: { $cond: [{ $eq: ["$status", "approved"] }, 1, 0] } },
          },
        },
      ])
      .toArray(),
  ]);

  const appMap = new Map(applicationRows.map((r) => [r._id, r]));
  const months = lastMonths();

  return {
    totalUsers,
    totalSellers: { pending: sellerPending + pendingApps, approved: sellerApproved },
    listings,
    totalOrders,
    totalRevenue,
    monthlyListings: listingTrend.map((m) => ({ month: m.month, count: m.value })),
    monthlyOrders: orderTrend.map((m) => ({ month: m.month, count: m.value })),
    monthlyRevenue: revenueTrend.map((m) => ({ month: m.month, revenue: m.value })),
    monthly: months.map((m, i) => ({
      month: m.label,
      listings: listingTrend[i].value,
      orders: orderTrend[i].value,
      revenue: revenueTrend[i].value,
    })),
    topCategories,
    pendingSellerApplications: sellerPending + pendingApps,
    applicationTrend: months.map((m) => ({
      month: m.label,
      applications: appMap.get(m.key)?.applications || 0,
      approved: appMap.get(m.key)?.approved || 0,
    })),
  };
}