import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";

export async function getUserById(id) {
  const users = getDB().collection("users");
  const user =
    (ObjectId.isValid(id) && (await users.findOne({ _id: new ObjectId(id) }))) ||
    (await users.findOne({ _id: id }));

  if (!user) throw new ApiError(404, "User not found");

  return {
    _id: user._id,
    name: user.name,
    email: user.email,
    image: user.image || null,
    role: user.role || "user",
    sellerStatus: user.sellerStatus || null,
    phone: user.phone || "",
    address: user.address || "",
    businessName: user.businessName || "",
    businessDescription: user.businessDescription || "",
    createdAt: user.createdAt,
  };
}