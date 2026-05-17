const XLSX = require("xlsx");
const PDFDocument = require("pdfkit");
const fs = require("fs");
const path = require("path");

// ==========================
// EXPORT EXCEL
// ==========================
async function exportExcel(data, fileName) {
  try {
    if (!data || !data.length) throw new Error("No data to export");

    const worksheet = XLSX.utils.json_to_sheet(data);

    // Auto column widths
    const cols = Object.keys(data[0]).map((key) => ({
      wch: Math.max(key.length, ...data.map((r) => String(r[key] ?? "").length)) + 2,
    }));
    worksheet["!cols"] = cols;

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Report");
    XLSX.writeFile(workbook, fileName);
    return fileName;
  } catch (err) {
    console.log("exportExcel error:", err.message);
    throw err;
  }
}

// ==========================
// EXPORT PDF  (pdfkit-based, no table dependency)
// ==========================
async function exportPDF(data, fileName, title = "Medicine Report") {
  return new Promise((resolve, reject) => {
    try {
      if (!data || !data.length) throw new Error("No data to export");

      const doc = new PDFDocument({ margin: 40, size: "A4" });
      const stream = fs.createWriteStream(fileName);
      doc.pipe(stream);

      // ── Header ──────────────────────────────────────────────
      doc
        .rect(0, 0, doc.page.width, 60)
        .fill("#2d6a4f")
        .fillColor("white")
        .fontSize(18)
        .text(title, 40, 18, { align: "center" });

      doc
        .fillColor("#555")
        .fontSize(9)
        .text(`Generated: ${new Date().toLocaleString("en-IN")}`, 40, 42, { align: "center" });

      doc.moveDown(2);
      doc.fillColor("#000");

      // ── Detect type: stock vs sales ──────────────────────────
      const isStock = data[0]?.stock !== undefined;

      if (isStock) {
        _renderStockPDF(doc, data);
      } else {
        _renderSalesPDF(doc, data);
      }

      // ── Footer ───────────────────────────────────────────────
      const range = doc.bufferedPageRange();
      for (let i = 0; i < range.count; i++) {
        doc.switchToPage(range.start + i);
        doc
          .fillColor("#888")
          .fontSize(8)
          .text(
            `MediStore Bot  •  Page ${i + 1} of ${range.count}`,
            40,
            doc.page.height - 30,
            { align: "center" }
          );
      }

      doc.end();
      stream.on("finish", () => resolve(fileName));
      stream.on("error", reject);
    } catch (err) {
      reject(err);
    }
  });
}

// ── Stock PDF renderer ──────────────────────────────────────────
function _renderStockPDF(doc, data) {
  const colX   = [40, 200, 270, 340, 420, 500];
  const colW   = [155, 65,  65,  75,  75,  60];
  const headers = ["Medicine Name", "Stock", "Price ₹", "Company", "Expiry", "Cost ₹"];

  _drawTableHeader(doc, headers, colX, colW);

  let y = doc.y;
  data.forEach((item, idx) => {
    if (y > doc.page.height - 80) {
      doc.addPage();
      y = 60;
      _drawTableHeader(doc, headers, colX, colW, y);
      y = doc.y;
    }

    const rowColor = idx % 2 === 0 ? "#f9f9f9" : "#ffffff";
    doc.rect(colX[0], y - 4, 520, 18).fill(rowColor);

    const stock = parseInt(item.stock ?? item.Stock ?? 0);
    const stockColor = stock <= 5 ? "#e63946" : stock <= 10 ? "#f4a261" : "#2d6a4f";

    doc.fillColor("#000").fontSize(9);
    doc.text(String(item.name  ?? item.Name  ?? "—").slice(0, 22), colX[0], y, { width: colW[0] - 4 });
    doc.fillColor(stockColor)
       .text(String(stock),                                          colX[1], y, { width: colW[1], align: "right" });
    doc.fillColor("#000")
       .text(`${parseFloat(item.price ?? item.Price ?? 0).toFixed(2)}`, colX[2], y, { width: colW[2], align: "right" })
       .text(String(item.company ?? item.Company ?? "—").slice(0, 12), colX[3], y, { width: colW[3] })
       .text(String(item.expiry  ?? item.Expiry  ?? "—"),              colX[4], y, { width: colW[4] })
       .text(`${parseFloat(item.cost_price ?? item.CostPrice ?? 0).toFixed(2)}`, colX[5], y, { width: colW[5], align: "right" });

    y += 18;
  });

  // Summary row
  const totalStock = data.reduce((s, m) => s + parseInt(m.stock ?? 0), 0);
  const totalValue = data.reduce((s, m) => s + parseFloat(m.price ?? 0) * parseInt(m.stock ?? 0), 0);
  doc.moveDown(0.5);
  doc.fontSize(10).fillColor("#2d6a4f")
     .text(`Total Medicines: ${data.length}   |   Total Units: ${totalStock}   |   Inventory Value: ₹${totalValue.toFixed(2)}`,
           40, doc.y, { align: "center" });
}

// ── Sales PDF renderer ──────────────────────────────────────────
function _renderSalesPDF(doc, data) {
  const colX   = [40, 185, 250, 315, 390, 460];
  const colW   = [140, 60,  60,  70,  65,  65];
  const headers = ["Medicine", "Qty", "Sell ₹", "Cost ₹", "Revenue ₹", "Profit ₹"];

  _drawTableHeader(doc, headers, colX, colW);

  let y = doc.y;
  let totalRevenue = 0, totalProfit = 0;

  data.forEach((item, idx) => {
    if (y > doc.page.height - 80) {
      doc.addPage();
      y = 60;
      _drawTableHeader(doc, headers, colX, colW, y);
      y = doc.y;
    }

    const rowColor = idx % 2 === 0 ? "#f9f9f9" : "#ffffff";
    doc.rect(colX[0], y - 4, 520, 18).fill(rowColor);

    const rev    = parseFloat(item.sell_price ?? 0) * parseInt(item.quantity ?? 0);
    const profit = parseFloat(item.profit ?? 0);
    totalRevenue += rev;
    totalProfit  += profit;

    const profitColor = profit >= 0 ? "#2d6a4f" : "#e63946";

    doc.fillColor("#000").fontSize(9);
    doc.text(String(item.medicine_name ?? "—").slice(0, 20),       colX[0], y, { width: colW[0] })
       .text(String(item.quantity ?? 0),                            colX[1], y, { width: colW[1], align: "right" })
       .text(`${parseFloat(item.sell_price ?? 0).toFixed(2)}`,     colX[2], y, { width: colW[2], align: "right" })
       .text(`${parseFloat(item.cost_price ?? 0).toFixed(2)}`,     colX[3], y, { width: colW[3], align: "right" })
       .text(`${rev.toFixed(2)}`,                                   colX[4], y, { width: colW[4], align: "right" });
    doc.fillColor(profitColor)
       .text(`${profit.toFixed(2)}`,                                colX[5], y, { width: colW[5], align: "right" });

    y += 18;
  });

  doc.moveDown(0.5);
  doc.fontSize(10).fillColor("#2d6a4f")
     .text(`Transactions: ${data.length}   |   Total Revenue: ₹${totalRevenue.toFixed(2)}   |   Net Profit: ₹${totalProfit.toFixed(2)}`,
           40, doc.y, { align: "center" });
}

// ── Draw table header ───────────────────────────────────────────
function _drawTableHeader(doc, headers, colX, colW, startY = null) {
  const y = startY ?? doc.y;
  doc.rect(colX[0], y, 520, 20).fill("#2d6a4f");
  doc.fillColor("white").fontSize(9);
  headers.forEach((h, i) => {
    doc.text(h, colX[i] + 2, y + 5, { width: colW[i] - 4, align: i > 0 ? "right" : "left" });
  });
  doc.moveDown(0.1);
  doc.y = y + 24;
}

// ==========================
// DELETE FILE
// ==========================
function deleteFile(filePath) {
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch (err) {
    console.log("deleteFile error:", err.message);
  }
}

module.exports = { exportExcel, exportPDF, deleteFile };
