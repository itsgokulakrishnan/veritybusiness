const test = require("node:test");
const assert = require("node:assert/strict");
const net = require("node:net");
const {
  detectEvidenceType,
  sanitizeFileName,
  validatePrivateEvidence,
  validateReviewMedia,
} = require("../lib/evidence-validation");
const { scanBuffer } = require("../lib/clamav");

test("evidence validation uses file signatures rather than the declared content type", () => {
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]);
  assert.equal(detectEvidenceType(png), "image/png");
  assert.equal(validatePrivateEvidence(png, "image/png"), "image/png");
  assert.throws(() => validatePrivateEvidence(png, "application/pdf"), /valid PDF/);
  assert.throws(() => validateReviewMedia(png, "image/jpeg"), /supported JPEG/);
});

test("private evidence and public review media enforce separate type policies", () => {
  const mp4 = Buffer.alloc(12);
  mp4.write("ftyp", 4, "ascii");
  mp4.write("isom", 8, "ascii");
  assert.equal(validateReviewMedia(mp4, "video/mp4"), "video/mp4");
  assert.throws(() => validatePrivateEvidence(mp4, "video/mp4"), /valid PDF/);
});

test("file names cannot escape their storage path or inject response headers", () => {
  assert.equal(sanitizeFileName("../../receipt\r\n.pdf"), "receipt.pdf");
});

test("ClamAV scanning fails closed and accepts a clean INSTREAM response", async (t) => {
  const server = net.createServer((socket) => {
    let responseSent = false;
    socket.on("data", (chunk) => {
      if (!responseSent && chunk.includes(Buffer.from([0, 0, 0, 0]))) {
        responseSent = true;
        socket.end("stream: OK\0");
      }
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  process.env.VERITY_CLAMD_HOST = "127.0.0.1";
  process.env.VERITY_CLAMD_PORT = String(server.address().port);
  assert.deepEqual(await scanBuffer(Buffer.from("safe")), { clean: true });

  const unavailable = await new Promise((resolve) => {
    const probe = net.createServer();
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
  delete process.env.VERITY_CLAMD_HOST;
  assert.throws(() => scanBuffer(Buffer.from("safe")), /not configured/);
  process.env.VERITY_CLAMD_HOST = "127.0.0.1";
  process.env.VERITY_CLAMD_PORT = String(unavailable);
  await assert.rejects(scanBuffer(Buffer.from("safe")), /unavailable/);
});
