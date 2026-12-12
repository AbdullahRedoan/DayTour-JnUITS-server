import mongoose from "mongoose";

// Shared enums used by both the schema and the route validation.
export const TSHIRT_SIZES = ["XS", "S", "M", "L", "XL", "XXL", "3XL"];
export const TSHIRT_SLEEVES = ["Half Sleeve", "Full Sleeve"];
export const DESIGNATIONS = [
  "Executive",
  "Sub Executive",
  "Coordinator",
  "Junior Coordinator",
  "Member",
];
export const PAYMENT_METHODS = ["bKash", "Nagad"];
export const REGISTRATION_STATUSES = ["Pending", "Confirmed", "Rejected"];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const BD_MOBILE_PATTERN = /^01[3-9]\d{8}$/;

/**
 * Normalize a Student ID the same way the client does:
 * remove every whitespace character and uppercase the result.
 */
export function normalizeStudentId(value) {
  if (typeof value !== "string") return value;
  return value.replace(/\s+/g, "").toUpperCase();
}

/**
 * Normalize a JnUITS ID: trim/remove all whitespace and uppercase.
 * Example: " jnuits-2026123 " -> "JNUITS-2026123".
 */
export function normalizeJnuitsId(value) {
  if (typeof value !== "string") return value;
  return value.replace(/\s+/g, "").toUpperCase();
}

/**
 * Normalize a Bangladeshi mobile number to 11 digits.
 * Accepts formatting characters and the common +880 / 880 / 10-digit forms.
 */
export function normalizePhone(value) {
  if (typeof value !== "string") return value;

  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("880") && digits.length === 13) {
    digits = `0${digits.slice(3)}`;
  } else if (digits.length === 10 && digits.startsWith("1")) {
    digits = `0${digits}`;
  }

  return digits;
}

/** Convert an empty or whitespace-only optional string into null. */
export function emptyStringToNull(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return value;

  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/** Canonicalize known T-shirt sizes (e.g. "m" -> "M", "3xl" -> "3XL"). */
export function normalizeTShirtSize(value) {
  if (typeof value !== "string") return value;

  const trimmed = value.trim();
  const upper = trimmed.toUpperCase();
  return TSHIRT_SIZES.includes(upper) ? upper : trimmed;
}

/**
 * Canonicalize T-shirt sleeve choices.
 * Accepts short forms ("full", "half") and normalizes casing/spacing so older
 * clients and imports resolve to the values stored by the form.
 */
export function normalizeTShirtSleeve(value) {
  if (typeof value !== "string") return value;

  const trimmed = value.trim();
  const normalized = trimmed
    .toLowerCase()
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ");

  if (normalized === "full" || normalized === "full sleeve") {
    return "Full Sleeve";
  }
  if (normalized === "half" || normalized === "half sleeve") {
    return "Half Sleeve";
  }

  return trimmed;
}

/** Canonicalize payment method casing (e.g. "bkash" -> "bKash"). */
export function normalizePaymentMethod(value) {
  if (typeof value !== "string") return value;

  const trimmed = value.trim();
  const lower = trimmed.toLowerCase();
  const match = PAYMENT_METHODS.find((method) => method.toLowerCase() === lower);
  return match ?? trimmed;
}

const registrationSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, "Full name is required."],
      trim: true,
    },
    designation: {
      type: String,
      required: [true, "Designation is required."],
      trim: true,
      enum: {
        values: DESIGNATIONS,
        message: `Designation must be one of: ${DESIGNATIONS.join(", ")}.`,
      },
    },
    jnuitsId: {
      type: String,
      trim: true,
      default: "",
      set: normalizeJnuitsId,
    },
    batch: {
      type: String,
      required: [true, "Batch is required."],
      trim: true,
    },
    department: {
      type: String,
      required: [true, "Department is required."],
      trim: true,
    },
    studentId: {
      type: String,
      required: [true, "Student ID is required."],
      set: normalizeStudentId,
      // `unique` creates the backing unique index on the collection.
      unique: true,
    },
    phone: {
      type: String,
      required: [true, "Phone number is required."],
      set: normalizePhone,
      validate: {
        validator: (value) => value == null || BD_MOBILE_PATTERN.test(value),
        message: "Enter a valid 11-digit Bangladeshi mobile number.",
      },
    },
    email: {
      type: String,
      required: [true, "Email address is required."],
      trim: true,
      lowercase: true,
      match: [EMAIL_PATTERN, "Enter a valid email address."],
    },
    tShirtSize: {
      type: String,
      required: [true, "T-shirt size is required."],
      set: normalizeTShirtSize,
      enum: {
        values: TSHIRT_SIZES,
        message: `T-shirt size must be one of: ${TSHIRT_SIZES.join(", ")}.`,
      },
    },
    tShirtSleeve: {
      type: String,
      default: "Half Sleeve",
      set: normalizeTShirtSleeve,
      enum: {
        values: TSHIRT_SLEEVES,
        message: `T-shirt sleeve must be one of: ${TSHIRT_SLEEVES.join(", ")}.`,
      },
    },
    paymentMethod: {
      type: String,
      required: [true, "Payment method is required."],
      set: normalizePaymentMethod,
      enum: {
        values: PAYMENT_METHODS,
        message: `Payment method must be one of: ${PAYMENT_METHODS.join(", ")}.`,
      },
    },
    transactionId: {
      type: String,
      required: [true, "Transaction ID is required."],
      trim: true,
    },
    senderPhone: {
      type: String,
      required: [true, "Sender phone number is required."],
      set: normalizePhone,
      validate: {
        validator: (value) => value == null || BD_MOBILE_PATTERN.test(value),
        message: "Enter a valid 11-digit sender mobile number.",
      },
    },
    screenshotUrl: {
      type: String,
      default: null,
      set: emptyStringToNull,
    },
    screenshotDeleteUrl: {
      type: String,
      default: null,
      set: emptyStringToNull,
    },
    comments: {
      type: String,
      default: "",
      trim: true,
    },
    status: {
      type: String,
      enum: {
        values: REGISTRATION_STATUSES,
        message: `Status must be one of: ${REGISTRATION_STATUSES.join(", ")}.`,
      },
      default: "Pending",
    },
  },
  {
    timestamps: true,
    collection: "registrations",
  },
);

// Reuse the compiled model during hot reloads (nodemon) to avoid
// OverwriteModelError.
const Registration =
  mongoose.models.Registration ??
  mongoose.model("Registration", registrationSchema);

export default Registration;
