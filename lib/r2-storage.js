const {
  DeleteObjectCommand,
  CopyObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { readLimitedStream } = require("./evidence-validation");

function getStorageConfig() {
  const { VERITY_R2_ACCOUNT_ID, VERITY_R2_ACCESS_KEY_ID, VERITY_R2_SECRET_ACCESS_KEY,
    VERITY_R2_PRIVATE_BUCKET, VERITY_R2_PUBLIC_BUCKET, VERITY_R2_PUBLIC_BASE_URL } = process.env;
  if (!VERITY_R2_ACCOUNT_ID || !VERITY_R2_ACCESS_KEY_ID || !VERITY_R2_SECRET_ACCESS_KEY ||
      !VERITY_R2_PRIVATE_BUCKET || !VERITY_R2_PUBLIC_BUCKET || !VERITY_R2_PUBLIC_BASE_URL) {
    throw new Error("Cloudflare R2 storage is not configured.");
  }
  const publicBase = new URL(VERITY_R2_PUBLIC_BASE_URL);
  if (publicBase.protocol !== "https:" || publicBase.pathname !== "/" || publicBase.search || publicBase.hash) {
    throw new Error("VERITY_R2_PUBLIC_BASE_URL must be an HTTPS origin.");
  }
  return {
    privateBucket: VERITY_R2_PRIVATE_BUCKET,
    publicBucket: VERITY_R2_PUBLIC_BUCKET,
    publicBase: publicBase.origin,
    client: new S3Client({
      endpoint: `https://${VERITY_R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      region: "auto",
      forcePathStyle: true,
      credentials: {
        accessKeyId: VERITY_R2_ACCESS_KEY_ID,
        secretAccessKey: VERITY_R2_SECRET_ACCESS_KEY,
      },
    }),
  };
}

function evidenceStorageEnabled() {
  return process.env.VERITY_EVIDENCE_STORAGE_READY === "true";
}

function assertEvidenceStorageEnabled() {
  if (!evidenceStorageEnabled()) {
    throw new Error("Secure evidence storage has not passed its deployment health check.");
  }
  return getStorageConfig();
}

async function storePrivateObject(key, body, contentType) {
  const config = assertEvidenceStorageEnabled();
  await config.client.send(new PutObjectCommand({
    Bucket: config.privateBucket,
    Key: key,
    Body: body,
    ContentType: contentType,
    CacheControl: "private, no-store",
  }));
}

async function storePublicObject(key, body, contentType) {
  const config = assertEvidenceStorageEnabled();
  await config.client.send(new PutObjectCommand({
    Bucket: config.publicBucket,
    Key: key,
    Body: body,
    ContentType: contentType,
    CacheControl: "public, max-age=31536000, immutable",
  }));
  return `${config.publicBase}/${key.split("/").map(encodeURIComponent).join("/")}`;
}

async function signPrivateDownload(key, fileName) {
  const config = assertEvidenceStorageEnabled();
  const safeName = fileName.replace(/[^A-Za-z0-9._ -]/g, "_").slice(0, 120) || "evidence";
  const url = await getSignedUrl(
    config.client,
    new GetObjectCommand({
      Bucket: config.privateBucket,
      Key: key,
      ResponseContentType: "application/octet-stream",
      ResponseContentDisposition: `attachment; filename="${safeName}"`,
      ResponseCacheControl: "private, no-store",
    }),
    { expiresIn: 60 },
  );
  return url;
}

async function signStagedUpload(key, contentType, contentLength) {
  const config = assertEvidenceStorageEnabled();
  return getSignedUrl(
    config.client,
    new PutObjectCommand({
      Bucket: config.privateBucket,
      Key: key,
      ContentType: contentType,
      ContentLength: contentLength,
      CacheControl: "private, no-store",
    }),
    { expiresIn: 60 },
  );
}

async function getObjectMetadata(key) {
  const config = assertEvidenceStorageEnabled();
  const result = await config.client.send(
    new HeadObjectCommand({ Bucket: config.privateBucket, Key: key }),
  );
  return {
    contentLength: result.ContentLength,
    contentType: result.ContentType,
    etag: result.ETag,
  };
}

async function readPrivateObject(key, limit) {
  const config = assertEvidenceStorageEnabled();
  const result = await config.client.send(
    new GetObjectCommand({ Bucket: config.privateBucket, Key: key }),
  );
  if (!result.Body) throw new Error("The staged evidence object has no body.");
  return readLimitedStream(result.Body, limit);
}

async function promoteStagedObject(stagingKey, targetKey, isPublic) {
  const config = assertEvidenceStorageEnabled();
  const bucket = isPublic ? config.publicBucket : config.privateBucket;
  const copySource = `${config.privateBucket}/${stagingKey.split("/").map(encodeURIComponent).join("/")}`;
  await config.client.send(new CopyObjectCommand({
    Bucket: bucket,
    Key: targetKey,
    CopySource: copySource,
    MetadataDirective: "COPY",
    CacheControl: isPublic ? "public, max-age=31536000, immutable" : "private, no-store",
  }));
}

async function deletePrivateObject(key) {
  const config = assertEvidenceStorageEnabled();
  await config.client.send(new DeleteObjectCommand({ Bucket: config.privateBucket, Key: key }));
}

async function deletePublicObject(key) {
  const config = assertEvidenceStorageEnabled();
  await config.client.send(new DeleteObjectCommand({ Bucket: config.publicBucket, Key: key }));
}

async function checkR2Buckets() {
  const config = getStorageConfig();
  await Promise.all([
    config.client.send(new HeadBucketCommand({ Bucket: config.privateBucket })),
    config.client.send(new HeadBucketCommand({ Bucket: config.publicBucket })),
  ]);
  return true;
}

module.exports = {
  assertEvidenceStorageEnabled,
  checkR2Buckets,
  deletePrivateObject,
  deletePublicObject,
  evidenceStorageEnabled,
  getStorageConfig,
  getObjectMetadata,
  promoteStagedObject,
  readPrivateObject,
  signStagedUpload,
  signPrivateDownload,
  storePrivateObject,
  storePublicObject,
};
