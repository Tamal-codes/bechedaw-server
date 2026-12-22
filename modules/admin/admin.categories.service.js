import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";

const categories = () => getDB().collection("categories");
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function clean(body, { partial = false } = {}) {
  const data = {};

  if (!partial || body.name !== undefined) {
    const name = String(body.name || "").trim();
    if (name.length < 2 || name.length > 40) throw new ApiError(400, "Category name must be 2 to 40 characters");
    data.name = name;
  }
  if (body.description !== undefined) {
    const description = String(body.description || "").trim();
    if (description.length > 200) throw new ApiError(400, "Description must be 200 characters or less");
    data.description = description;
  }
  if (body.image !== undefined) {
    const image = String(body.image || "").trim();
    if (image && (!/^https?:\/\//i.test(image) || image.length > 500)) {
      throw new ApiError(400, "Category image must be a valid image link");
    }
    data.image = image;
  }
  if (body.isActive !== undefined) data.isActive = Boolean(body.isActive);

  return data;
}

async function assertUniqueName(name, exceptId) {
  const filter = { name: new RegExp(`^${escapeRegex(name)}$`, "i") };
  if (exceptId) filter._id = { $ne: exceptId };
  if (await categories().findOne(filter)) throw new ApiError(409, "A category with this name already exists");
}

async function findOrFail(id) {
  if (!ObjectId.isValid(id)) throw new ApiError(400, "Invalid category id");
  const category = await categories().findOne({ _id: new ObjectId(id) });
  if (!category) throw new ApiError(404, "Category not found");
  return category;
}

export async function listAll() {
  return categories()
    .aggregate([
      { $sort: { name: 1 } },
      {
        $lookup: {
          from: "listings",
          let: { cid: "$_id" },
          pipeline: [
            { $match: { $expr: { $eq: ["$categoryId", "$$cid"] }, status: { $ne: "removed" } } },
            { $count: "n" },
          ],
          as: "counts",
        },
      },
      { $addFields: { listingCount: { $ifNull: [{ $first: "$counts.n" }, 0] } } },
      { $project: { counts: 0 } },
    ])
    .toArray();
}

export async function createCategory(body) {
  const data = clean(body);
  await assertUniqueName(data.name);
  const category = {
    description: "",
    image: "",
    ...data,
    isActive: data.isActive ?? true,
    createdAt: new Date(),
  };
  const result = await categories().insertOne(category);
  return { _id: result.insertedId, ...category, listingCount: 0 };
}

export async function updateCategory(id, body) {
  const category = await findOrFail(id);
  const data = clean(body, { partial: true });
  if (Object.keys(data).length === 0) throw new ApiError(400, "Nothing to update");
  if (data.name) await assertUniqueName(data.name, category._id);

  await categories().updateOne({ _id: category._id }, { $set: data });
  return { ...category, ...data };
}

export async function deleteCategory(id) {
  const category = await findOrFail(id);
  const attached = await getDB()
    .collection("listings")
    .countDocuments({ categoryId: category._id, status: { $ne: "removed" } });

  if (attached > 0) {
    throw new ApiError(
      400,
      `This category has ${attached} listing${attached > 1 ? "s" : ""} and cannot be deleted. Deactivate it instead.`,
    );
  }
  await categories().deleteOne({ _id: category._id });
}