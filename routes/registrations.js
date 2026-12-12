import { Router } from "express";
import mongoose from "mongoose";
import Registration, {
  DESIGNATIONS,
  PAYMENT_METHODS,
  TSHIRT_SIZES,
  TSHIRT_SLEEVES,
  emptyStringToNull,
  normalizeJnuitsId,
  normalizePaymentMethod,
  normalizePhone,
  normalizeStudentId,
  normalizeTShirtSize,
  normalizeTShirtSleeve,
} from "../models/Registration.js";

const router = Router();

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const BD_MOBILE_PATTERN = /^01[3-9]\d{8}$/;
const DUPLICATE_MESSAGE =
  "A registration with this Student ID already exists.";

/** Required fields and their user-facing labels, in display order. */
const REQUIRED_FIELDS = [
  ["fullName", "Full name"],
  ["designation", "Designation"],
  ["jnuitsId", "JnUITS ID"],
  ["batch", "Batch"],
  ["department", "Department"],
  ["studentId", "Student ID"],
  ["phone", "Phone number"],
  ["email", "Email address"],
  ["tShirtSize", "T-shirt size"],
  ["tShirtSleeve", "T-shirt sleeve"],
  ["paymentMethod", "Payment method"],
  ["transactionId", "Transaction ID"],
  ["senderPhone", "Sender phone number"],
];

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim() !== "";
}

/**
 * Validate the incoming body and return a flat list of field errors.
 * Normalization-aware so inputs like " bkash " are accepted.
 */
function validatePayload(body) {
  const errors = [];

  for (const [field, label] of REQUIRED_FIELDS) {
    if (!isNonEmptyString(body[field])) {
      errors.push({ field, message: `${label} is required.` });
    }
  }

  if (
    isNonEmptyString(body.email) &&
    !EMAIL_PATTERN.test(body.email.trim().toLowerCase())
  ) {
    errors.push({ field: "email", message: "Enter a valid email address." });
  }

  if (
    isNonEmptyString(body.phone) &&
    !BD_MOBILE_PATTERN.test(normalizePhone(body.phone))
  ) {
    errors.push({
      field: "phone",
      message: "Enter a valid 11-digit Bangladeshi mobile number.",
    });
  }

  if (
    isNonEmptyString(body.senderPhone) &&
    !BD_MOBILE_PATTERN.test(normalizePhone(body.senderPhone))
  ) {
    errors.push({
      field: "senderPhone",
      message: "Enter a valid 11-digit sender mobile number.",
    });
  }

  if (
    isNonEmptyString(body.designation) &&
    !DESIGNATIONS.includes(body.designation.trim())
  ) {
    errors.push({
      field: "designation",
      message: `Designation must be one of: ${DESIGNATIONS.join(", ")}.`,
    });
  }

  if (
    isNonEmptyString(body.tShirtSize) &&
    !TSHIRT_SIZES.includes(normalizeTShirtSize(body.tShirtSize))
  ) {
    errors.push({
      field: "tShirtSize",
      message: `T-shirt size must be one of: ${TSHIRT_SIZES.join(", ")}.`,
    });
  }

  if (
    isNonEmptyString(body.tShirtSleeve) &&
    !TSHIRT_SLEEVES.includes(normalizeTShirtSleeve(body.tShirtSleeve))
  ) {
    errors.push({
      field: "tShirtSleeve",
      message: `T-shirt sleeve must be one of: ${TSHIRT_SLEEVES.join(", ")}.`,
    });
  }

  if (
    isNonEmptyString(body.paymentMethod) &&
    !PAYMENT_METHODS.includes(normalizePaymentMethod(body.paymentMethod))
  ) {
    errors.push({
      field: "paymentMethod",
      message: `Payment method must be one of: ${PAYMENT_METHODS.join(", ")}.`,
    });
  }

  return errors;
}

/** Build a human-readable message plus a structured error list. */
function buildValidationResponse(errors) {
  const message =
    errors.length === 1
      ? errors[0].message
      : `Please correct the following: ${errors
          .map((error) => error.message)
          .join(" ")}`;

  const response = { message, errors };

  // Mirror the single failing field at the top level so callers can key off
  // `{ field, message }` directly without digging into the list.
  if (errors.length === 1) response.field = errors[0].field;

  return response;
}

function sendDuplicate(res) {
  return res.status(409).json({ message: DUPLICATE_MESSAGE });
}

// POST /api/registrations
router.post("/", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};

  const validationErrors = validatePayload(body);
  if (validationErrors.length > 0) {
    return res.status(400).json(buildValidationResponse(validationErrors));
  }

  const studentId = normalizeStudentId(body.studentId);
  if (!studentId) {
    return res.status(400).json({
      message: "Student ID is required.",
      errors: [{ field: "studentId", message: "Student ID is required." }],
    });
  }

  try {
    // Friendly pre-check; the unique index is the final guard against races.
    const existing = await Registration.exists({ studentId });
    if (existing) return sendDuplicate(res);

    const registration = await Registration.create({
      fullName: body.fullName,
      designation: body.designation,
      jnuitsId: normalizeJnuitsId(body.jnuitsId),
      batch: body.batch,
      department: body.department,
      studentId,
      phone: body.phone,
      email: body.email,
      tShirtSize: normalizeTShirtSize(body.tShirtSize),
      tShirtSleeve: normalizeTShirtSleeve(body.tShirtSleeve),
      paymentMethod: normalizePaymentMethod(body.paymentMethod),
      transactionId: body.transactionId,
      senderPhone: body.senderPhone,
      screenshotUrl: emptyStringToNull(body.screenshotUrl),
      screenshotDeleteUrl: emptyStringToNull(body.screenshotDeleteUrl),
      comments: typeof body.comments === "string" ? body.comments : "",
      status: "Pending",
    });

    return res.status(201).json({
      message: "Registration submitted successfully.",
      registration: {
        id: registration._id.toString(),
        _id: registration._id.toString(),
        studentId: registration.studentId,
        jnuitsId: registration.jnuitsId,
        fullName: registration.fullName,
        tShirtSize: registration.tShirtSize,
        tShirtSleeve: registration.tShirtSleeve,
        paymentMethod: registration.paymentMethod,
        transactionId: registration.transactionId,
        status: registration.status,
        screenshotUrl: registration.screenshotUrl,
        createdAt: registration.createdAt,
      },
    });
  } catch (error) {
    // Duplicate key can still happen between the pre-check and insert.
    if (error?.code === 11000) {
      return sendDuplicate(res);
    }

    // Safety net: map any schema validation failure to a 400.
    if (error instanceof mongoose.Error.ValidationError) {
      const errors = Object.values(error.errors).map((fieldError) => ({
        field: fieldError.path,
        message: fieldError.message,
      }));
      return res.status(400).json(buildValidationResponse(errors));
    }

    // Never leak stack traces to the client; log server-side only.
    console.error("Failed to create registration:", error);
    return res.status(500).json({
      message:
        "Could not submit your registration right now. Please try again.",
    });
  }
});

// GET /api/registrations/status?studentId=...&phone=...
// Public, read-only lookup. Requires both the Student ID and the mobile
// number so a single leaked ID cannot expose a registration. Returns only the
// fields a student needs and deliberately omits contact details and
// screenshot URLs.
router.get("/status", async (req, res) => {
  // Accept repeated query params by taking the first value.
  const pickFirst = (value) => (Array.isArray(value) ? value[0] : value);

  // Normalize exactly like the Registration model stores these fields.
  const studentId = normalizeStudentId(
    String(pickFirst(req.query.studentId) ?? ""),
  );
  const phone = normalizePhone(String(pickFirst(req.query.phone) ?? ""));

  if (!studentId || !BD_MOBILE_PATTERN.test(phone)) {
    return res.status(400).json({
      message: "Please provide both a valid Student ID and mobile number.",
    });
  }

  try {
    // Matching both fields avoids revealing whether a Student ID exists alone.
    const registration = await Registration.findOne({
      studentId,
      phone,
    }).lean();

    if (!registration) {
      return res.status(404).json({
        message:
          "No matching registration found for this Student ID and mobile number.",
      });
    }

    return res.status(200).json({
      registration: {
        id: registration._id.toString(),
        studentId: registration.studentId,
        fullName: registration.fullName,
        batch: registration.batch,
        department: registration.department,
        tShirtSize: registration.tShirtSize,
        tShirtSleeve: registration.tShirtSleeve ?? "Half Sleeve",
        paymentMethod: registration.paymentMethod,
        transactionId: registration.transactionId,
        status: registration.status,
        createdAt: registration.createdAt,
        updatedAt: registration.updatedAt,
      },
    });
  } catch (error) {
    // Log internally; never expose stack details to the client.
    console.error("Failed to look up registration status:", error);
    return res.status(500).json({
      message: "Could not check your status right now. Please try again.",
    });
  }
});

export default router;
