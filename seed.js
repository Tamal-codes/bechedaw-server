import "dotenv/config";
import { ObjectId } from "mongodb";
import { connectDB } from "./config/db.js";

const db = await connectDB();
const img = (seed) => `https://picsum.photos/seed/${encodeURIComponent(seed)}/600/450`;

const categoryData = [
  ["Electronics", "Phones, laptops, cameras and more"],
  ["Furniture", "Sofas, beds, tables and chairs"],
  ["Vehicles", "Bikes, cars and scooters"],
  ["Books", "Textbooks, novels and magazines"],
  ["Fashion", "Clothes, shoes and accessories"],
  ["Home Appliances", "Fridges, fans, ovens and more"],
];

await db.collection("categories").deleteMany({ seededBy: "seed" });
await db.collection("listings").deleteMany({ seededBy: "seed" });

const categories = categoryData.map(([name, description]) => ({
  _id: new ObjectId(),
  name,
  description,
  image: img(name),
  isActive: true,
  seededBy: "seed",
  createdAt: new Date(),
}));
await db.collection("categories").insertMany(categories);

const catId = (name) => categories.find((c) => c.name === name)._id;
const sellerId = new ObjectId(); // আসল seller না থাকা পর্যন্ত নকল id

const items = [
  ["iPhone 12 128GB", "Electronics", 42000, "like-new", "Dhaka"],
  ["Wooden Study Table", "Furniture", 6500, "used", "Rajshahi"],
  ["Yamaha FZ-S V2", "Vehicles", 185000, "used", "Chattogram"],
  ["Programming Books Bundle", "Books", 1800, "used", "Sylhet"],
  ["Leather Jacket", "Fashion", 3200, "like-new", "Dhaka"],
  ["Walton Refrigerator 250L", "Home Appliances", 21000, "refurbished", "Khulna"],
  ["Dell Latitude Laptop", "Electronics", 38000, "refurbished", "Dhaka"],
  ["3-Seater Sofa", "Furniture", 14500, "used", "Rajshahi"],
  ["Canon DSLR Camera", "Electronics", 52000, "used", "Dhaka"],
  ["Study Chair", "Furniture", 2800, "like-new", "Rajshahi"],
  ["Hero Honda Splendor", "Vehicles", 95000, "used", "Bogura"],
  ["Cotton Panjabi Set", "Fashion", 1500, "new", "Dhaka"],
].map(([title, cat, price, condition, location], i) => ({
  title,
  description: `${title} in ${condition} condition. Well maintained and ready for a new owner.`,
  images: [img(title)],
  price,
  categoryId: catId(cat),
  condition,
  location,
  sellerId,
  status: "approved",
  isFeatured: i < 6,
  views: Math.floor(Math.random() * 200),
  seededBy: "seed",
  createdAt: new Date(Date.now() - i * 86400000),
  updatedAt: new Date(),
}));
await db.collection("listings").insertMany(items);

console.log(`Seeded ${categories.length} categories and ${items.length} listings`);
process.exit(0);