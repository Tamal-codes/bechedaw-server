import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";

const users = () => getDB().collection("users");
const toId = (id) => (ObjectId.isValid(id) ? new ObjectId(id) : id);
const bothForms = (id) => [toId(id), String(id)];
const PUBLIC = ["approved", "active"];

// বিশাল base64 ছবি যেন কখনো ফেরত না যায়
const safeImage = (image) =>
  typeof image === "string" && /^https?:\/\//i.test(image) ? image : null;

export async function getUserById(id) {
  const user = await users().findOne({ _id: { $in: bothForms(id) } });
  if (!user) throw new ApiError(404, "User not found");

  return {
    _id: user._id,
    name: user.name,
    email: user.email,
    image: safeImage(user.image),
    role: user.role || "user",
    sellerStatus: user.sellerStatus || null,
    phone: user.phone || "",
    address: user.address || "",
    businessName: user.businessName || "",
    businessDescription: user.businessDescription || "",
    createdAt: user.createdAt,
  };
}

export async function updateProfile(user, body) {
  const update = {};

  if (body.name !== undefined) {
    const name = String(body.name).trim();
    if (name.length < 2 || name.length > 80) throw new ApiError(400, "Name must be 2 to 80 characters");
    update.name = name;
  }
  if (body.image !== undefined) {
    const image = String(body.image || "").trim();
    if (image && (!/^https?:\/\//i.test(image) || image.length > 500)) {
      throw new ApiError(400, "Profile image must be a valid image link");
    }
    update.image = image || null;
  }
  if (body.phone !== undefined) {
    const phone = String(body.phone || "").trim();
    if (phone && !/^[+\d][\d\s-]{6,19}$/.test(phone)) throw new ApiError(400, "Enter a valid phone number");
    update.phone = phone;
  }
  if (body.address !== undefined) {
    const address = String(body.address || "").trim();
    if (address.length > 200) throw new ApiError(400, "Address is too long");
    update.address = address;
  }
  if (user.role === "seller") {
    if (body.businessName !== undefined) {
      const businessName = String(body.businessName).trim();
      if (businessName.length < 2 || businessName.length > 80) {
        throw new ApiError(400, "Business name must be 2 to 80 characters");
      }
      update.businessName = businessName;
    }
    if (body.businessDescription !== undefined) {
      const description = String(body.businessDescription).trim();
      if (description.length > 1000) throw new ApiError(400, "Business description is too long");
      update.businessDescription = description;
    }
  }

  if (Object.keys(update).length === 0) throw new ApiError(400, "Nothing to update");
  update.updatedAt = new Date();

  await users().updateOne({ _id: { $in: bothForms(user.id) } }, { $set: update });
  return getUserById(user.id);
}

export async function getWishlist(user) {
  const doc = await users().findOne({ _id: { $in: bothForms(user.id) } }, { projection: { wishlist: 1 } });
  const ids = (doc?.wishlist || []).filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id));
  if (!ids.length) return [];

  return getDB()
    .collection("listings")
    .aggregate([
      { $match: { _id: { $in: ids }, status: { $in: PUBLIC } } },
      { $lookup: { from: "categories", localField: "categoryId", foreignField: "_id", as: "category" } },
      { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          title: 1, description: 1, images: 1, price: 1, condition: 1, location: 1,
          views: 1, createdAt: 1, categoryName: "$category.name",
        },
      },
    ])
    .toArray();
}

export async function toggleWishlist(user, listingId) {
  if (!ObjectId.isValid(listingId)) throw new ApiError(400, "Invalid listing id");
  const lid = new ObjectId(listingId);

  const listing = await getDB().collection("listings").findOne({ _id: lid, status: { $in: PUBLIC } });
  if (!listing) throw new ApiError(404, "Listing not found");

  const filter = { _id: { $in: bothForms(user.id) } };
  const doc = await users().findOne(filter, { projection: { wishlist: 1 } });
  const has = (doc?.wishlist || []).some((id) => String(id) === String(lid));

  await users().updateOne(filter, has ? { $pull: { wishlist: lid } } : { $addToSet: { wishlist: lid } });
  return { wishlisted: !has };
}