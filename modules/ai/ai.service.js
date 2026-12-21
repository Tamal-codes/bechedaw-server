import { getDB } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { generate } from "./ai.gemini.js";
import { answerSystem, extractSystem } from "./ai.prompts.js";

const PUBLIC_STATUSES = ["approved", "active"];
const CONDITIONS = ["new", "like-new", "used", "refurbished"];
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function cleanMessages(input) {
  if (!Array.isArray(input) || input.length === 0) {
    throw new ApiError(400, "Please send a message");
  }
  const messages = input
    .slice(-10)
    .map((m) => ({
      role: m?.role === "assistant" ? "assistant" : "user",
      content: String(m?.content || "").trim().slice(0, 500),
    }))
    .filter((m) => m.content);

  while (messages.length && messages[0].role === "assistant") messages.shift();
  if (!messages.length || messages[messages.length - 1].role !== "user") {
    throw new ApiError(400, "The last message must come from the user");
  }
  return messages;
}

async function extractFilters(messages, categoryNames) {
  try {
    const raw = await generate({
      system: extractSystem(categoryNames),
      messages,
      json: true,
    });
    const data = JSON.parse(raw.replace(/^```json|```$/g, "").trim());
    const num = (v) => (Number.isFinite(Number(v)) && v !== null && Number(v) >= 0 ? Number(v) : null);

    return {
      intent: data.intent === "search" ? "search" : "help",
      keywords: Array.isArray(data.keywords)
        ? data.keywords.map((k) => String(k).trim()).filter((k) => k.length >= 2).slice(0, 4)
        : [],
      category: categoryNames.find((c) => c.toLowerCase() === String(data.category || "").toLowerCase()) || null,
      minPrice: num(data.minPrice),
      maxPrice: num(data.maxPrice),
      condition: CONDITIONS.includes(data.condition) ? data.condition : null,
      location: data.location ? String(data.location).trim().slice(0, 60) : null,
    };
  } catch (error) {
    // quota বা সংযোগের সমস্যা হলে উপরে জানানো হবে, শুধু JSON ভুল হলে সাধারণ সহায়তা ধরা হবে
    if (error instanceof ApiError) throw error;
    return { intent: "help", keywords: [], category: null, minPrice: null, maxPrice: null, condition: null, location: null };
  }
}

// শুধু সবার জন্য খোলা, নিরাপদ field ফেরত যায় (seller-এর কোনো তথ্য নয়)
async function findListings(filters, { withLocation }) {
  const db = getDB();
  const match = { status: { $in: PUBLIC_STATUSES } };

  if (filters.keywords.length) {
    const rx = filters.keywords.map((k) => new RegExp(escapeRegex(k), "i"));
    match.$or = rx.flatMap((r) => [{ title: r }, { description: r }]);
  }
  if (filters.category) {
    const cat = await db.collection("categories").findOne({
      name: new RegExp(`^${escapeRegex(filters.category)}$`, "i"),
      isActive: true,
    });
    if (cat) match.categoryId = cat._id;
  }
  if (filters.condition) match.condition = filters.condition;
  if (withLocation && filters.location) {
    match.location = new RegExp(escapeRegex(filters.location), "i");
  }
  if (filters.minPrice !== null || filters.maxPrice !== null) {
    match.price = {};
    if (filters.minPrice !== null) match.price.$gte = filters.minPrice;
    if (filters.maxPrice !== null) match.price.$lte = filters.maxPrice;
  }

  return db
    .collection("listings")
    .aggregate([
      { $match: match },
      { $sort: { isFeatured: -1, createdAt: -1 } },
      { $limit: 5 },
      { $lookup: { from: "categories", localField: "categoryId", foreignField: "_id", as: "category" } },
      { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 1,
          title: 1,
          price: 1,
          condition: 1,
          location: 1,
          categoryName: "$category.name",
          image: { $arrayElemAt: ["$images", 0] },
          summary: { $substrCP: [{ $ifNull: ["$description", ""] }, 0, 120] },
        },
      },
    ])
    .toArray();
}

export async function chat(rawMessages) {
  const messages = cleanMessages(rawMessages);

  const categories = await getDB()
    .collection("categories")
    .find({ isActive: true }, { projection: { name: 1 } })
    .sort({ name: 1 })
    .toArray();
  const categoryNames = categories.map((c) => c.name);

  const filters = await extractFilters(messages, categoryNames);

  let listings = [];
  let relaxedLocation = false;
  const searched = filters.intent === "search";

  if (searched) {
    listings = await findListings(filters, { withLocation: true });
    if (listings.length === 0 && filters.location) {
      listings = await findListings(filters, { withLocation: false });
      relaxedLocation = listings.length > 0;
    }
  }

  const reply = await generate({
    system: answerSystem({ categories: categoryNames, listings, searched, relaxedLocation }),
    messages,
  });

  return { reply, listings };
}