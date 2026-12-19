import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";

const toId = (id) => (ObjectId.isValid(id) ? new ObjectId(id) : id);

// অন্য module থেকে ডাকা হবে: createNotification({ userId, type, title, message, link })
export async function createNotification({ userId, type, title, message, link = null }) {
  const notification = {
    userId: toId(userId),
    type,
    title,
    message,
    link,
    isRead: false,
    createdAt: new Date(),
  };
  await getDB().collection("notifications").insertOne(notification);
  return notification;
}

export async function getMyNotifications(user) {
  const col = getDB().collection("notifications");
  const userId = toId(user.id);
  const [data, unreadCount] = await Promise.all([
    col.find({ userId }).sort({ createdAt: -1 }).limit(30).toArray(),
    col.countDocuments({ userId, isRead: false }),
  ]);
  return { data, unreadCount };
}

export async function markOneRead(user, id) {
  if (!ObjectId.isValid(id)) throw new ApiError(400, "Invalid notification id");
  const result = await getDB()
    .collection("notifications")
    .updateOne({ _id: new ObjectId(id), userId: toId(user.id) }, { $set: { isRead: true } });
  if (!result.matchedCount) throw new ApiError(404, "Notification not found");
}

export async function markAllRead(user) {
  await getDB()
    .collection("notifications")
    .updateMany({ userId: toId(user.id), isRead: false }, { $set: { isRead: true } });
}