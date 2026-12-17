import { getDB } from "../../config/db.js";

export async function getActiveCategories() {
  return getDB()
    .collection("categories")
    .aggregate([
      { $match: { isActive: true } },
      {
        $lookup: {
          from: "listings",
          let: { cid: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: { $eq: ["$categoryId", "$$cid"] },
                status: { $in: ["approved", "active"] },
              },
            },
            { $count: "n" },
          ],
          as: "counts",
        },
      },
      { $addFields: { listingCount: { $ifNull: [{ $first: "$counts.n" }, 0] } } },
      { $project: { counts: 0 } },
      { $sort: { name: 1 } },
    ])
    .toArray();
}