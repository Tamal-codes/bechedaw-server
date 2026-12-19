import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";

const toId = (id) => (ObjectId.isValid(id) ? new ObjectId(id) : id);

const isHttpUrl = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
};

function validateApplication(body) {
  const businessName = String(body.businessName || "").trim();
  const businessDescription = String(body.businessDescription || "").trim();
  const nidOrDocument = String(body.nidOrDocument || "").trim();

  if (businessName.length < 2 || businessName.length > 80) {
    throw new ApiError(400, "Business name must be 2 to 80 characters");
  }
  if (businessDescription.length < 20 || businessDescription.length > 1000) {
    throw new ApiError(400, "Description must be 20 to 1000 characters");
  }
  if (!isHttpUrl(nidOrDocument)) {
    throw new ApiError(400, "A valid NID or document image is required");
  }
  return { businessName, businessDescription, nidOrDocument };
}

export async function createApplication(user, body) {
  if (user.role === "admin") {
    throw new ApiError(403, "Admins cannot apply to become sellers");
  }
  if (user.role === "seller") {
    throw new ApiError(400, "You already have a seller account");
  }

  const data = validateApplication(body);
  const col = getDB().collection("sellerApplications");
  const userId = toId(user.id);

  const pending = await col.findOne({ userId, status: "pending" });
  if (pending) {
    throw new ApiError(409, "You already have a pending application");
  }

  const application = {
    userId,
    ...data,
    status: "pending",
    reviewedBy: null,
    reviewedAt: null,
    createdAt: new Date(),
  };
  const result = await col.insertOne(application);
  return { _id: result.insertedId, ...application };
}

export async function getMyApplication(user) {
  return getDB()
    .collection("sellerApplications")
    .findOne({ userId: toId(user.id) }, { sort: { createdAt: -1 } });
}