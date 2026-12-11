import jwt from "jsonwebtoken";

/** Read the signing secret at request time so startup validation is authoritative. */
function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET is not configured.");
  }
  return secret;
}

/**
 * Protect admin routes.
 * Expects `Authorization: Bearer <token>` and attaches `{ email, sub }` to
 * `req.admin` when the token verifies.
 */
export default function authAdmin(req, res, next) {
  const header = req.headers.authorization ?? "";
  const [scheme, token] = header.trim().split(/\s+/);

  if (!token || scheme?.toLowerCase() !== "bearer") {
    return res.status(401).json({ message: "Authentication required." });
  }

  try {
    const payload = jwt.verify(token, getJwtSecret());
    req.admin = {
      email: payload.email ?? payload.sub ?? null,
      sub: payload.sub ?? null,
    };
    return next();
  } catch {
    return res.status(401).json({
      message: "Invalid or expired session. Please sign in again.",
    });
  }
}
