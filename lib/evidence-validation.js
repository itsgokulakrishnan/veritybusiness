const MAX_EVIDENCE_BYTES = 10 * 1024 * 1024;
const MAX_REVIEW_MEDIA_BYTES = 10 * 1024 * 1024;

function detectEvidenceType(buffer) {
  if (buffer.subarray(0, 5).toString("ascii") === "%PDF-") return "application/pdf";
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return "image/png";
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" &&
      buffer.toString("ascii", 8, 12) === "WEBP") {
    return "image/webp";
  }
  if (buffer.length >= 12 && buffer.toString("ascii", 4, 8) === "ftyp") {
    const brand = buffer.toString("ascii", 8, 12);
    if (brand === "qt  ") return "video/quicktime";
    if (["isom", "iso2", "iso6", "mp41", "mp42", "avc1", "M4V ", "M4VH", "M4VP", "MSNV", "dash", "cmfc", "cmfs"].includes(brand)) {
      return "video/mp4";
    }
  }
  return null;
}

function sanitizeFileName(value) {
  const normalized = String(value || "upload")
    .replaceAll("\\", "/")
    .split("/")
    .at(-1)
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[^A-Za-z0-9._ -]/g, "_")
    .trim()
    .slice(0, 180);
  return normalized || "upload";
}

function validatePrivateEvidence(buffer, declaredType) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 1 || buffer.length > MAX_EVIDENCE_BYTES) {
    throw new Error("Evidence files must be between 1 byte and 10 MB.");
  }
  const detectedType = detectEvidenceType(buffer);
  if (!detectedType || !["application/pdf", "image/jpeg", "image/png"].includes(detectedType) ||
      detectedType !== declaredType) {
    throw new Error("Evidence must be a valid PDF, JPEG, or PNG file.");
  }
  return detectedType;
}

function validateReviewMedia(buffer, declaredType) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 1 || buffer.length > MAX_REVIEW_MEDIA_BYTES) {
    throw new Error("Review media files must be between 1 byte and 10 MB.");
  }
  const detectedType = detectEvidenceType(buffer);
  if (!detectedType || !["image/jpeg", "image/png", "image/webp", "video/mp4", "video/quicktime"].includes(detectedType) ||
      detectedType !== declaredType) {
    throw new Error("Review media must be a supported JPEG, PNG, WebP, MP4, or QuickTime file.");
  }
  return detectedType;
}

async function readLimitedStream(stream, limit) {
  const chunks = [];
  let total = 0;
  for await (const chunk of stream) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += bytes.length;
    if (total > limit) throw new Error("Upload exceeds the configured file size limit.");
    chunks.push(bytes);
  }
  return Buffer.concat(chunks, total);
}

module.exports = {
  MAX_EVIDENCE_BYTES,
  MAX_REVIEW_MEDIA_BYTES,
  detectEvidenceType,
  readLimitedStream,
  sanitizeFileName,
  validatePrivateEvidence,
  validateReviewMedia,
};
