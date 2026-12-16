import express from "express";
import cors from "cors";
import "dotenv/config";

const app = express();
const port = process.env.PORT || 5000;

app.use(cors({ origin: process.env.CLIENT_URLS.split(","), credentials: true }));
app.use(express.json());

app.get("/", (req, res) => {
  res.json({ success: true, message: "Bechedaw API is running" });
});

app.listen(port, () => console.log(`Server running on port ${port}`));