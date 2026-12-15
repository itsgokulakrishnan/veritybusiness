function databaseUrlFromEnv(name) {
  const value = process.env[name];
  if (!value) return null;

  const url = new URL(value);
  if (["prefer", "require", "verify-ca"].includes(url.searchParams.get("sslmode"))) {
    url.searchParams.set("sslmode", "verify-full");
  }
  return url.toString();
}

module.exports = { databaseUrlFromEnv };
