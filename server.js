const express = require("express");
const multer = require("multer");
const fs = require("fs");
const fsPromises = fs.promises;
const path = require("path");
const ExcelJS = require("exceljs");
const archiver = require("archiver");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.static("public"));
app.use(express.json());

// ===== FOLDER SETUP =====
const resultFolder = path.join(__dirname, "hasil-rename");
const savePdfFolder = path.join(__dirname, "simpan-pdf");
const saveExcelFolder = path.join(__dirname, "simpan-excel");

[savePdfFolder, saveExcelFolder, resultFolder].forEach(folder => {
  if (!fs.existsSync(folder)) {
    fs.mkdirSync(folder, { recursive: true });
  }
});

// ===== MULTER SETUP (DISK STORAGE) =====
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    if (file.fieldname === "excelFile") {
      cb(null, saveExcelFolder);
    } else {
      cb(null, savePdfFolder);
    }
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const base = path.basename(file.originalname, ext);
    let counter = 1;
    let newName = `${base}${ext}`;
    const folder = file.fieldname === "excelFile" ? saveExcelFolder : savePdfFolder;

    while (fs.existsSync(path.join(folder, newName))) {
      newName = `${base} (${counter})${ext}`;
      counter++;
    }
    cb(null, newName);
  }
});

const uploadRename = multer({ storage }).fields([
  { name: "pdfFiles", maxCount: 1000 },
  { name: "excelFile", maxCount: 1 }
]);

// ===== ROUTE KHUSUS UNTUK MENCEGAH DETEKSI IDM =====
app.get("/file/hasil-rename/:filename", (req, res) => {
  try {
    const filename = decodeURIComponent(req.params.filename);
    const filePath = path.join(resultFolder, filename);

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, message: "File tidak ditemukan" });
    }

    // Header yang diubah/mungkin membantu:
    res.setHeader("Content-Type", "application/pdf");  // MIME PDF
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");

    // Coba tambahkan ini:
    // tidak mendukung partial range
    res.setHeader("Accept-Ranges", "none");
    // kadang juga bisa pakai Content-Disposition inline
    res.setHeader("Content-Disposition", "inline");

    const fileStream = fs.createReadStream(filePath);
    fileStream.pipe(res);
  } catch (error) {
    console.error("Error serving file:", error);
    res.status(500).json({ success: false, message: "Kesalahan server" });
  }
});

// ===== SAVE PDF FILES =====
const uploadSavePdf = multer({
  storage: multer.diskStorage({
    destination: savePdfFolder,
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname);
      const base = path.basename(file.originalname, ext);
      let counter = 1;
      let newName = `${base}${ext}`;

      while (fs.existsSync(path.join(savePdfFolder, newName))) {
        newName = `${base} (${counter})${ext}`;
        counter++;
      }
      cb(null, newName);
    }
  })
});

app.post("/save-pdf", uploadSavePdf.array('pdfFiles'), (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ success: false, message: "Tidak ada file PDF yang dikirim" });
    }

    res.json({ 
      success: true, 
      message: `${req.files.length} file PDF berhasil disimpan`,
      files: req.files.map(f => f.filename)
    });
  } catch (error) {
    console.error("Error saving PDF:", error);
    res.status(500).json({ success: false, message: "Kesalahan server" });
  }
});

// ===== SAVE EXCEL FILE =====
const uploadSaveExcel = multer({
  storage: multer.diskStorage({
    destination: saveExcelFolder,
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname);
      const base = path.basename(file.originalname, ext);
      let counter = 1;
      let newName = `${base}${ext}`;

      while (fs.existsSync(path.join(saveExcelFolder, newName))) {
        newName = `${base} (${counter})${ext}`;
        counter++;
      }
      cb(null, newName);
    }
  })
});

app.post("/save-excel", uploadSaveExcel.single('excelFile'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: "Tidak ada file Excel yang dikirim" });
    }

    res.json({ 
      success: true, 
      message: "File Excel berhasil disimpan",
      filename: req.file.filename
    });
  } catch (error) {
    console.error("Error saving Excel:", error);
    res.status(500).json({ success: false, message: "Kesalahan server" });
  }
});

// ===== RENAME PDF FILES =====
app.post("/rename", uploadRename, async (req, res) => {
  try {
    const excelFile = req.files["excelFile"]?.[0];
    const pdfFiles = req.files["pdfFiles"] || [];

    if (!excelFile) return res.status(400).json({ success: false, message: "Excel file tidak dikirim" });
    if (pdfFiles.length === 0) return res.status(400).json({ success: false, message: "PDF file tidak dikirim" });

    const workbook = new ExcelJS.Workbook();
    const excelPath = path.join(saveExcelFolder, excelFile.filename);
    await workbook.xlsx.readFile(excelPath);
    const sheet = workbook.getWorksheet(1);
    const renameMap = {};

    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const noResep = row.values[1];
      const noKunjungan = row.values[2];
      if (noResep && noKunjungan) {
        renameMap[noResep.toString().padStart(4, "0")] = noKunjungan;
      }
    });

    await fsPromises.unlink(excelPath);

    const resultFiles = [];
    const batchSize = 10;
    const totalBatches = Math.ceil(pdfFiles.length / batchSize);

    for (let i = 0; i < totalBatches; i++) {
      const batch = pdfFiles.slice(i * batchSize, (i + 1) * batchSize);
      await Promise.all(batch.map(async (file) => {
        try {
          const baseName = path.basename(file.path, path.extname(file.path));
          const match = baseName.match(/^(\d{4})/);
          const key = match ? match[1] : baseName;
          const newName = renameMap[key] ? `${renameMap[key]}.pdf` : `${key}.pdf`;
          const finalPath = path.join(resultFolder, newName);

          if (!(await fsPromises.stat(file.path).catch(() => false))) {
            return;
          }

          const readStream = fs.createReadStream(file.path);
          const writeStream = fs.createWriteStream(finalPath);

          await new Promise((resolve, reject) => {
            readStream.pipe(writeStream);
            readStream.on("error", reject);
            writeStream.on("error", reject);
            writeStream.on("finish", resolve);
          });

          resultFiles.push({ original: baseName, newName });

          await fsPromises.unlink(file.path);
        } catch (err) {
          // Tidak ada notifikasi selama proses
        }
      }));
    }

    res.json({ success: true, message: "Rename selesai", files: resultFiles });
  } catch (err) {
    console.error("Error rename:", err);
    res.status(500).json({ success: false, message: "Kesalahan server" });
  }
});

// ===== DOWNLOAD ZIP FILE =====
app.get("/download-zip", (req, res) => {
  const zip = archiver("zip", { zlib: { level: 9 } });

  res.setHeader("Content-Type", "application/octet-stream");
  res.setHeader("Content-Disposition", `attachment; filename="${generateRandomFilename()}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");

  zip.pipe(res);

  const files = fs.readdirSync(resultFolder);
  for (const file of files) {
    zip.file(path.join(resultFolder, file), { name: file });
  }

  zip.finalize();
});

// Fungsi untuk menghasilkan nama file acak
function generateRandomFilename() {
  const randomStr = Math.random().toString(36).substring(2, 15); // 13 karakter acak
  return `download-${randomStr}`;
}

// ===== ERROR HANDLER =====
app.use((err, req, res, next) => {
  console.error("Unhandled error:", err);
  res.status(500).json({ success: false, message: "Kesalahan server" });
});

// ===== START SERVER =====
const PORT = process.env.PORT || 3000;
const server = app.listen(PORT, () => {
  console.log(`✅ Server berjalan di http://localhost:${PORT}`);
  console.log(`📁 hasil rename: ${resultFolder}`);
  console.log(`📁 simpan PDF: ${savePdfFolder}`);
  console.log(`📁 simpan Excel: ${saveExcelFolder}`);
});

server.setTimeout(600000); // 10 menit
