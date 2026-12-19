import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { createNotification } from "../notifications/notifications.service.js";

const toId = (id) => (ObjectId.isValid(id) ? new ObjectId(id) : id);
// user-এর _id ObjectId বা string, দুইভাবেই থাকতে পারে
const bothForms = (id) => [toId(id), String(id)];

async function findUserOrFail(userId) {
  const user = await getDB()
    .collection("users")
    .findOne({ _id: { $in: bothForms(userId) } });
  if (!user) throw new ApiError(404, "User not found");
  if (user.role === "admin") throw new ApiError(400, "Admin accounts cannot be changed here");
  return user;
}

// Manage Sellers পেজের তালিকা: seller role-এর সবাই + ফর্ম দিয়ে আবেদন করা pending user
export async function listSellers({ status }) {
  const db = getDB();
  const users = db.collection("users");
  const apps = db.collection("sellerApplications");

  const pendingApps = await apps.find({ status: "pending" }).toArray();
  const applicantIds = pendingApps.flatMap((a) => bothForms(a.userId));

  const sellerUsers = await users
    .find(
      { $or: [{ role: "seller" }, { _id: { $in: applicantIds } }] },
      { projection: { name: 1, email: 1, image: 1, phone: 1, role: 1, sellerStatus: 1, businessName: 1, businessDescription: 1, isBanned: 1, createdAt: 1 } },
    )
    .toArray();

  const allApps = await apps
    .find({ userId: { $in: sellerUsers.flatMap((u) => bothForms(u._id)) } })
    .sort({ createdAt: -1 })
    .toArray();

  const latestApp = new Map();
  for (const app of allApps) {
    const key = String(app.userId);
    if (!latestApp.has(key)) latestApp.set(key, app);
  }

  let rows = sellerUsers.map((u) => {
    const app = latestApp.get(String(u._id));
    const effectiveStatus = u.role === "seller" ? u.sellerStatus || "pending" : "pending";
    return {
      userId: u._id,
      name: u.name,
      email: u.email,
      image: u.image || null,
      phone: u.phone || "",
      isBanned: Boolean(u.isBanned),
      sellerStatus: effectiveStatus,
      source: u.role === "seller" ? "registration" : "application",
      businessName: app?.businessName || u.businessName || "",
      businessDescription: app?.businessDescription || u.businessDescription || "",
      nidOrDocument: app?.nidOrDocument || null,
      applicationId: app?._id || null,
      createdAt: app?.createdAt || u.createdAt,
    };
  });

  if (status) rows = rows.filter((r) => r.sellerStatus === status);
  rows.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return rows;
}

export async function approveSeller(admin, userId) {
  const user = await findUserOrFail(userId);
  const db = getDB();

  await db.collection("users").updateOne(
    { _id: user._id },
    { $set: { role: "seller", sellerStatus: "approved", updatedAt: new Date() } },
  );
  await db.collection("sellerApplications").updateMany(
    { userId: { $in: bothForms(user._id) }, status: "pending" },
    { $set: { status: "approved", reviewedBy: toId(admin.id), reviewedAt: new Date() } },
  );

  await createNotification({
    userId: user._id,
    type: "seller_approved",
    title: "Seller account approved",
    message: "Congratulations! You can now create listings and sell on Bechedaw.",
    link: "/dashboard/seller",
  });
}

export async function rejectSeller(admin, userId, reason) {
  const user = await findUserOrFail(userId);
  const db = getDB();
  const cleanReason = String(reason || "").trim().slice(0, 300);

  // register-এ Sell বেছে নেওয়া user seller role-ই থাকে, শুধু status বদলায়
  // ফর্ম দিয়ে আবেদন করা user আগের মতো "user" role-ই থাকে
  if (user.role === "seller") {
    await db.collection("users").updateOne(
      { _id: user._id },
      { $set: { sellerStatus: "rejected", updatedAt: new Date() } },
    );
  }
  await db.collection("sellerApplications").updateMany(
    { userId: { $in: bothForms(user._id) }, status: "pending" },
    { $set: { status: "rejected", reviewedBy: toId(admin.id), reviewedAt: new Date(), rejectionReason: cleanReason } },
  );

  await createNotification({
    userId: user._id,
    type: "seller_rejected",
    title: "Seller application rejected",
    message: cleanReason
      ? `Your seller application was not approved. Reason: ${cleanReason}`
      : "Your seller application was not approved.",
    link: "/dashboard/user/become-seller",
  });
}