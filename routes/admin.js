import crypto from "node:crypto";
import { Router } from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import Registration, {
  PAYMENT_METHODS,
  REGISTRATION_STATUSES,
} from "../models/Registration.js";
import authAdmin from "../middleware/authAdmin.js";

const router = Router();

const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "8h";
const LOGIN_ERROR = "Invalid email or password.";

/**
 * Constant-time string comparison.
 * Hashing first keeps the comparison valid even when lengths differ.
 */
function safeEqual(a, b) {
  const hashA = crypto.createHash("sha256").update(String(a)).digest();
  const hashB = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/** Admin credentials come from the environment, never from the database. */
function getAdminCredentials() {
  const email = (process.env.ADMIN_EMAIL || "").trim();
  const password = process.env.ADMIN_PASSWORD || "";

  if (!email || !password) {
    throw new Error("ADMIN_EMAIL and ADMIN_PASSWORD must be configured.");
  }

  return { email, password };
}

function signAdminToken(email) {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET is not configured.");
  }

  return jwt.sign({ email, role: "admin" }, secret, {
    expiresIn: JWT_EXPIRES_IN,
    subject: email,
  });
}

/** Shape a registration for the admin UI, including contact/internal fields. */
function toAdminRegistration(doc) {
  return {
    id: doc._id.toString(),
    fullName: doc.fullName,
    designation: doc.designation,
    jnuitsId: doc.jnuitsId ?? "",
    batch: doc.batch,
    department: doc.department,
    studentId: doc.studentId,
    phone: doc.phone,
    email: doc.email,
    tShirtSize: doc.tShirtSize,
    tShirtSleeve: doc.tShirtSleeve ?? "Half Sleeve",
    paymentMethod: doc.paymentMethod,
    transactionId: doc.transactionId,
    senderPhone: doc.senderPhone,
    screenshotUrl: doc.screenshotUrl ?? null,
    screenshotDeleteUrl: doc.screenshotDeleteUrl ?? null,
    comments: doc.comments ?? "",
    status: doc.status,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

/** First value of a possibly repeated query param. */
function pickFirst(value) {
  return Array.isArray(value) ? value[0] : value;
}

/** Escape a user string before using it inside a RegExp. */
function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function handleServerError(res, action, error) {
  console.error(`Admin ${action} failed:`, error);
  return res.status(500).json({
    message: "Something went wrong. Please try again.",
  });
}

// POST /api/admin/login
// Public. Exchanges the configured admin credentials for a JWT.
router.post("/login", (req, res) => {
  try {
    const email = pickFirst(req.body?.email);
    const password = pickFirst(req.body?.password);

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password
    ) {
      return res.status(401).json({ message: LOGIN_ERROR });
    }

    const admin = getAdminCredentials();

    // Evaluate both comparisons so timing does not reveal which one failed.
    const emailMatches = safeEqual(email.trim().toLowerCase(), admin.email.toLowerCase());
    const passwordMatches = safeEqual(password, admin.password);

    if (!emailMatches || !passwordMatches) {
      return res.status(401).json({ message: LOGIN_ERROR });
    }

    const token = signAdminToken(admin.email);

    return res.status(200).json({
      token,
      expiresIn: JWT_EXPIRES_IN,
      admin: { email: admin.email },
    });
  } catch (error) {
    return handleServerError(res, "login", error);
  }
});

// GET /api/admin/verify
// Lightweight token check for restoring a stored session on page load.
router.get("/verify", authAdmin, (req, res) => {
  return res.status(200).json({ valid: true, admin: req.admin });
});

// GET /api/admin/registrations
// Full admin listing with optional filters and overall status counts.
router.get("/registrations", authAdmin, async (req, res) => {
  try {
    const status = pickFirst(req.query.status);
    const paymentMethod = pickFirst(req.query.paymentMethod);
    const rawSearch = pickFirst(req.query.search);

    if (status && !REGISTRATION_STATUSES.includes(status)) {
      return res.status(400).json({
        message: `Status must be one of: ${REGISTRATION_STATUSES.join(", ")}.`,
      });
    }

    if (paymentMethod && !PAYMENT_METHODS.includes(paymentMethod)) {
      return res.status(400).json({
        message: `Payment method must be one of: ${PAYMENT_METHODS.join(", ")}.`,
      });
    }

    const filter = {};
    if (status) filter.status = status;
    if (paymentMethod) filter.paymentMethod = paymentMethod;

    if (typeof rawSearch === "string" && rawSearch.trim()) {
      const pattern = new RegExp(escapeRegExp(rawSearch.trim()), "i");
      filter.$or = [
        { studentId: pattern },
        { jnuitsId: pattern },
        { fullName: pattern },
        { transactionId: pattern },
        { phone: pattern },
      ];
    }

    const [registrations, total, pending, confirmed, rejected] =
      await Promise.all([
        Registration.find(filter).sort({ createdAt: -1 }).lean(),
        Registration.countDocuments({}),
        Registration.countDocuments({ status: "Pending" }),
        Registration.countDocuments({ status: "Confirmed" }),
        Registration.countDocuments({ status: "Rejected" }),
      ]);

    return res.status(200).json({
      registrations: registrations.map(toAdminRegistration),
      summary: { total, pending, confirmed, rejected },
    });
  } catch (error) {
    return handleServerError(res, "registration listing", error);
  }
});

// PATCH /api/admin/registrations/:id/status
router.patch("/registrations/:id/status", authAdmin, async (req, res) => {
  try {
    const status = pickFirst(req.body?.status);

    if (!REGISTRATION_STATUSES.includes(status)) {
      return res.status(400).json({
        message: `Status must be one of: ${REGISTRATION_STATUSES.join(", ")}.`,
      });
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: "Registration not found." });
    }

    // Do not run full-document validators here: those older registrations may
    // still carry a legacy designation, and changing status must keep working.
    // The status itself is validated against the enum above.
    const registration = await Registration.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true, runValidators: false },
    ).lean();

    if (!registration) {
      return res.status(404).json({ message: "Registration not found." });
    }

    return res.status(200).json({
      registration: toAdminRegistration(registration),
    });
  } catch (error) {
    return handleServerError(res, "status update", error);
  }
});

// DELETE /api/admin/registrations/:id
router.delete("/registrations/:id", authAdmin, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: "Registration not found." });
    }

    const registration = await Registration.findByIdAndDelete(
      req.params.id,
    ).lean();

    if (!registration) {
      return res.status(404).json({ message: "Registration not found." });
    }

    return res.status(200).json({
      message: "Registration deleted.",
      id: registration._id.toString(),
    });
  } catch (error) {
    return handleServerError(res, "delete", error);
  }
});

export default router;
