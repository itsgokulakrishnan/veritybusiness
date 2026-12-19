function csvCell(value) {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function reportRows(report) {
  const data = report?.data || {};
  const rows = [["section", "metric", "value", "sample_size", "note"]];
  const add = (section, metric, value, sampleSize = "", note = "") => {
    rows.push([section, metric, value ?? "", sampleSize, note]);
  };
  if (report?.period?.from) add("period", "from", report.period.from);
  if (report?.period?.to) add("period", "to", report.period.to);
  for (const [key, value] of Object.entries(data.metrics || {})) {
    if (key === "periodDifference") continue;
    add("reputation", key, value);
  }
  for (const [key, value] of Object.entries(data.metrics?.periodDifference || {})) {
    add("period comparison", key, value);
  }
  for (const sentiment of ["positive", "neutral", "negative"]) {
    const item = data.sentiment?.[sentiment];
    if (item) add("sentiment", sentiment, item.percentage, item.count, data.sentiment.method);
  }
  for (const topic of data.topics || []) {
    add("topic", topic.label, topic.mentions, topic.sentiment?.negative, `Trend: ${topic.trend}`);
    for (const review of topic.supportingReviews || []) {
      add("supporting review", topic.label, review.excerpt, review.rating, `Review ID: ${review.id}`);
    }
  }
  for (const item of data.ratingDistribution || []) {
    add("rating distribution", `${item.rating} stars`, item.count);
  }
  for (const item of data.sentimentTrend || []) {
    for (const sentiment of ["positive", "neutral", "negative"]) {
      add("sentiment trend", `${item.week} ${sentiment}`, item[sentiment], item.reviews);
    }
  }
  for (const dimension of data.fingerprint || []) {
    add("experience fingerprint", dimension.label, dimension.averageRating, dimension.reviewCount);
  }
  for (const [section, items] of [
    ["product", data.products],
    ["service", data.services],
    ["location", data.locations],
  ]) {
    for (const item of items || []) {
      add(section, item.name, item.average_rating, item.review_count,
        item.response_rate === null ? "" : `Response rate: ${item.response_rate}%`);
    }
  }
  for (const [key, value] of Object.entries(data.issues || {})) add("customer issues", key, value);
  for (const [key, value] of Object.entries(data.collection || {})) {
    if (key !== "byChannel") add("review collection", key, value);
  }
  for (const item of data.collection?.byChannel || []) {
    add("review collection channel", item.channel, item.conversionRate, item.completed,
      `${item.sent} sent · ${item.delivered} delivered · ${item.opened} opened`);
  }
  for (const item of data.trend || []) {
    add("trend", item.period, item.average_rating, item.reviews);
  }
  if (data.coverage) {
    add("coverage", "analyzed_reviews", data.coverage.analyzedReviews, data.coverage.totalReviews,
      `${data.coverage.percentage}% · ${data.coverage.method}`);
  }
  if (data.competitors?.length) {
    for (const competitor of data.competitors) {
      add("competitor", competitor.name, "insufficient public data", "", competitor.dataNote);
    }
  }
  return rows;
}

function toCsv(report) {
  return reportRows(report).map((row) => row.map(csvCell).join(",")).join("\r\n");
}

function ascii(value) {
  return String(value).normalize("NFKD").replace(/[^\x20-\x7e]/g, "?");
}

function pdfEscape(value) {
  return ascii(value).replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)");
}

function wrapLine(value, width = 90) {
  const words = ascii(value).split(/\s+/);
  const lines = [];
  let line = "";
  for (const word of words) {
    if (line && `${line} ${word}`.length > width) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function toPdf(report) {
  const title = report?.name || "VERITY Business Intelligence Report";
  const rows = reportRows(report).slice(1).map((row) => `${row[0]} · ${row[1]}: ${row[2]}${row[3] ? ` (n=${row[3]})` : ""}${row[4] ? ` — ${row[4]}` : ""}`);
  const lines = [
    `Report: ${title}`,
    `Type: ${report?.reportType || "reputation"}`,
    `Generated: ${report?.generatedAt || report?.created_at || new Date().toISOString()}`,
    "",
    ...rows.flatMap((row) => wrapLine(row)),
  ];
  const pageLines = [];
  for (let index = 0; index < lines.length; index += 48) pageLines.push(lines.slice(index, index + 48));
  const objects = new Map();
  objects.set(1, "<< /Type /Catalog /Pages 2 0 R >>");
  objects.set(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const pageIds = pageLines.map((_, index) => 4 + index * 2);
  objects.set(2, `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`);
  pageLines.forEach((page, index) => {
    const pageId = pageIds[index];
    const contentId = pageId + 1;
    const text = [
      "BT",
      "/F1 14 Tf",
      "50 790 Td",
      `(${pdfEscape(page[0] || title)}) Tj`,
      "/F1 9 Tf",
      ...page.slice(1).flatMap((line) => ["0 -15 Td", `(${pdfEscape(line)}) Tj`]),
      "ET",
    ].join("\n");
    const stream = `<< /Length ${Buffer.byteLength(text, "ascii")} >>\nstream\n${text}\nendstream`;
    objects.set(pageId, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`);
    objects.set(contentId, stream);
  });
  const maxId = Math.max(...objects.keys());
  let output = "%PDF-1.4\n";
  const offsets = [0];
  for (let id = 1; id <= maxId; id += 1) {
    offsets[id] = Buffer.byteLength(output, "ascii");
    output += `${id} 0 obj\n${objects.get(id)}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(output, "ascii");
  output += `xref\n0 ${maxId + 1}\n0000000000 65535 f \n`;
  for (let id = 1; id <= maxId; id += 1) {
    output += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  }
  output += `trailer\n<< /Size ${maxId + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(output, "ascii");
}

module.exports = { reportRows, toCsv, toPdf };
