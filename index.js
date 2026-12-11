import "dotenv/config";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import Registration from "./models/Registration.js";
import registrationsRouter from "./routes/registrations.js";
import adminRouter from "./routes/admin.js";

const app = express();

const PORT = process.env.PORT || 5000;
const MONGO_URI =
  process.env.MONGO_URI || "mongodb://127.0.0.1:27017/bookings";

// Admin auth cannot run without these. Fail loudly instead of issuing
// unusable tokens or accepting blank credentials.
const REQUIRED_ENV = ["JWT_SECRET", "ADMIN_EMAIL", "ADMIN_PASSWORD"];

app.use(cors());
app.use(express.json());
app.get('/', (req, res) => {
  res.send('Server is running');
});

// Registration API
app.use("/api/registrations", registrationsRouter);

// Admin API (JWT protected except for login)
app.use("/api/admin", adminRouter);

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
    const missing = REQUIRED_ENV.filter((key) => !process.env[key]?.trim());
    if (missing.length > 0) {
      console.error(
        `Missing required environment variables: ${missing.join(", ")}. ` +
          "Add them to server/.env before starting the API.",
      );
      process.exit(1);
    }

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
export default app;