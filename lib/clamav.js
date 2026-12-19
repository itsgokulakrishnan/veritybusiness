const net = require("node:net");

function scanBuffer(buffer, timeoutMs = 20_000) {
  const host = process.env.VERITY_CLAMD_HOST;
  const port = Number(process.env.VERITY_CLAMD_PORT || 3310);
  if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("A private ClamAV daemon is not configured.");
  }

  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    const response = [];
    let settled = false;
    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (error) reject(error);
      else resolve(result);
    };

    socket.setTimeout(timeoutMs, () => finish(new Error("ClamAV scan timed out.")));
    socket.on("error", () => finish(new Error("ClamAV scanner is unavailable.")));
    socket.on("data", (chunk) => response.push(chunk));
    socket.on("end", () => {
      const message = Buffer.concat(response).toString("utf8").replace(/\0+$/, "").trim();
      if (message.endsWith(": OK")) return finish(null, { clean: true });
      if (message.includes(" FOUND")) return finish(null, { clean: false });
      finish(new Error(message.includes("ERROR") ? "ClamAV reported a scan error." : "ClamAV returned an invalid scan response."));
    });
    socket.on("connect", () => {
      socket.write(Buffer.from("zINSTREAM\0"));
      for (let offset = 0; offset < buffer.length; offset += 64 * 1024) {
        const chunk = buffer.subarray(offset, Math.min(offset + 64 * 1024, buffer.length));
        const length = Buffer.allocUnsafe(4);
        length.writeUInt32BE(chunk.length, 0);
        socket.write(length);
        socket.write(chunk);
      }
      socket.write(Buffer.alloc(4));
      socket.end();
    });
  });
}

function pingClamAv(timeoutMs = 3000) {
  const host = process.env.VERITY_CLAMD_HOST;
  const port = Number(process.env.VERITY_CLAMD_PORT || 3310);
  if (!host || !Number.isInteger(port) || port < 1 || port > 65535) return Promise.resolve(false);
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    let result = "";
    socket.setTimeout(timeoutMs, () => {
      socket.destroy();
      resolve(false);
    });
    socket.on("error", () => resolve(false));
    socket.on("data", (chunk) => { result += chunk.toString("utf8"); });
    socket.on("end", () => resolve(result.trim() === "PONG"));
    socket.on("connect", () => {
      socket.write(Buffer.from("zPING\0"));
      socket.end();
    });
  });
}

module.exports = { pingClamAv, scanBuffer };
