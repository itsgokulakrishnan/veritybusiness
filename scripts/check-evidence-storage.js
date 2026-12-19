const { checkR2Buckets } = require("../lib/r2-storage");
const { pingClamAv } = require("../lib/clamav");

async function main() {
  const checks = { r2Buckets: false, scanner: false, retentionPolicy: false };
  try {
    await checkR2Buckets();
    checks.r2Buckets = true;
  } catch (error) {
    console.error("R2 bucket check failed:", error.code || error.message);
  }
  try {
    checks.scanner = await pingClamAv();
  } catch (error) {
    console.error("ClamAV health check failed:", error.message);
  }
  const retentionDays = Number(process.env.VERITY_EVIDENCE_RETENTION_DAYS);
  checks.retentionPolicy = Number.isInteger(retentionDays) && retentionDays >= 1 && retentionDays <= 3650;
  console.log(JSON.stringify(checks, null, 2));
  if (!Object.values(checks).every(Boolean)) process.exitCode = 1;
  else console.log("Set VERITY_EVIDENCE_STORAGE_READY=true in each application environment after confirming this check.");
}

main().catch((error) => {
  console.error("Evidence storage check failed:", error.code || error.message);
  process.exitCode = 1;
});
