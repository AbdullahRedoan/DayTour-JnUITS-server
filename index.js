import "dotenv/config";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import Registration from "./models/Registration.js";
import registrationsRouter from "./routes/registrations.js";

const app = express();

const PORT = process.env.PORT || 5000;
const MONGO_URI =
  process.env.MONGO_URI || "mongodb://127.0.0.1:27017/bookings";

app.use(cors());
app.use(express.json());

// Registration API
app.use("/api/registrations", registrationsRouter);

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    service: "jnuits-day-tour-server",
    database: mongoose.connection.readyState === 1 ? "connected" : "disconnected",
    timestamp: new Date().toISOString(),
  });
});

async function startServer() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log(`MongoDB connected (database: ${mongoose.connection.name})`);

    // Build/verify the unique studentId index before accepting requests.
    await Registration.init();
    console.log("Registration model indexes ready");

    app.listen(PORT, () => {
      console.log(`Server listening on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("Failed to start server:", error.message);
    process.exit(1);
  }
}

startServer();
