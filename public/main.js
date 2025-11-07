let pdfFiles = [];
let excelFile = null;
let renamedFiles = [];

let modalOverlay, progressInner, customPopup, popupMessage, btnCancel;
let modalPreviewPdf, btnClosePreview, modalDone, btnCloseDone;
let btnRenameNow, btnDownloadAll;
let btnSavePdf, btnSaveExcel, btnDeleteAllPdf, btnDeleteAllExcel;

window.addEventListener('DOMContentLoaded', () => {
  // Initialize modal elements
  modalOverlay = document.getElementById('modal-overlay');
  progressInner = document.getElementById('progress-inner');

  customPopup = document.getElementById('custom-popup');
  popupMessage = document.getElementById('popup-message');
  btnCancel = document.getElementById('popup-cancel');

  modalPreviewPdf = document.getElementById('modal-preview-pdf');
  btnClosePreview = document.getElementById('btn-close-preview');

  modalDone = document.getElementById('modal-done');
  btnCloseDone = document.getElementById('btn-close-done');

  btnRenameNow = document.getElementById('btn-rename-now');
  btnDownloadAll = document.getElementById('btn-download-all');

  // Initialize action buttons
  btnSavePdf = document.getElementById('btn-save-input-pdf');
  btnSaveExcel = document.getElementById('btn-save-input-excel');
  btnDeleteAllPdf = document.getElementById('btn-delete-all-pdf');
  btnDeleteAllExcel = document.getElementById('btn-delete-all-excel');

  // Event listeners for modals
  btnClosePreview.addEventListener('click', () => {
    modalPreviewPdf.querySelector('iframe').src = '';
    modalPreviewPdf.classList.add('hidden');
  });

  btnCloseDone.addEventListener('click', () => {
    modalDone.classList.add('hidden');
  });

  btnCancel.addEventListener('click', () => {
    customPopup.classList.add('hidden');
  });

  // Initialize drag and drop areas
  const pdfDrop = document.getElementById('pdf-drop-area');
  const pdfInput = document.getElementById('input-pdf');
  const btnSelectPdf = document.getElementById('btn-select-pdf');

  const excelDrop = document.getElementById('excel-drop-area');
  const excelInput = document.getElementById('input-excel');
  const btnSelectExcel = document.getElementById('btn-select-excel');

  btnSelectPdf.addEventListener('click', () => pdfInput.click());
  btnSelectExcel.addEventListener('click', () => excelInput.click());

  setupDropArea(pdfDrop, pdfInput, false);
  setupDropArea(excelDrop, excelInput, true);

  // Action button event listeners
  btnSavePdf.addEventListener('click', savePdfFiles);
  btnSaveExcel.addEventListener('click', saveExcelFile);
  btnDeleteAllPdf.addEventListener('click', clearAllPdfFiles);
  btnDeleteAllExcel.addEventListener('click', clearExcelFile);

  // Initial render
  renderPdfList();
  renderExcelList();

  // ===== RENAME NOW =====
  btnRenameNow.addEventListener('click', async () => {
    if (pdfFiles.length === 0) return showPopup("Belum ada PDF untuk di-rename");
    if (!excelFile) return showPopup("Belum ada Excel untuk di-rename");

    modalOverlay.classList.remove('hidden');
    progressInner.style.width = '0%';

    try {
      const formData = new FormData();
      pdfFiles.forEach(f => formData.append('pdfFiles', f));
      formData.append('excelFile', excelFile);

      const res = await fetch('/rename', {
        method: 'POST',
        body: formData
      });

      const data = await res.json();
      if (!data.success) {
        modalOverlay.classList.add('hidden');
        return showPopup(data.message);
      }

      renamedFiles = [];
      for (let i = 0; i < data.files.length; i++) {
        const f = data.files[i];
        
        const response = await fetch(`/file/hasil-rename/${encodeURIComponent(f.newName)}`, {
          method: 'GET',
          headers: {
            'X-Requested-With': 'XMLHttpRequest',
            'Cache-Control': 'no-cache',
            'Pragma': 'no-cache'
          }
        });
        
        const blob = await response.blob();

        renamedFiles.push({
          name: f.newName,
          original: f.original,
          file: blob
        });

        progressInner.style.width = `${Math.round(((i + 1) / data.files.length) * 100)}%`;
        await new Promise(r => setTimeout(r, 50));
      }

      renderRenameList(renamedFiles);
      
      // Show completion with 2.5 second delay
      setTimeout(() => {
        modalOverlay.classList.add('hidden');
        modalDone.classList.remove('hidden');
      }, 2500);

      // Reset arrays
      pdfFiles = [];
      excelFile = null;
      renderPdfList();
      renderExcelList();
    } catch (err) {
      modalOverlay.classList.add('hidden');
      showPopup("Terjadi kesalahan server: " + err.message);
    }
  });

  // ===== DOWNLOAD ALL =====
  btnDownloadAll.addEventListener('click', async () => {
    if (renamedFiles.length === 0) return showPopup("Belum ada file hasil rename untuk di-download");

    try {
      const zip = new JSZip();
      const folder = zip.folder("hasil-rename");

      for (let f of renamedFiles) {
        folder.file(f.name, f.file);
      }

      const content = await zip.generateAsync({ type: "blob" });
      saveAs(content, "rename.zip");
    } catch (error) {
      showPopup("Gagal membuat file ZIP: " + error.message);
    }
  });
});

// ===== FUNCTIONS =====
function showPopup(msg) {
  popupMessage.textContent = msg;
  customPopup.classList.remove('hidden');
}

function setupDropArea(dropArea, inputElem, isExcel = false) {
  ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(e => {
    dropArea.addEventListener(e, ev => {
      ev.preventDefault();
      ev.stopPropagation();
    });
  });

  dropArea.addEventListener('dragover', () => dropArea.classList.add('dragover'));
  dropArea.addEventListener('dragleave', () => dropArea.classList.remove('dragover'));
  dropArea.addEventListener('drop', e => {
    dropArea.classList.remove('dragover');
    handleFiles(e.dataTransfer.files, isExcel);
  });
  inputElem.addEventListener('change', e => handleFiles(e.target.files, isExcel));
}

function handleFiles(files, isExcel = false) {
  for (let file of files) {
    if (!isExcel) {
      if (!file.type.includes('pdf')) {
        showPopup("File harus PDF");
        continue;
      }
      pdfFiles.push(file);
    } else {
      const ext = file.name.split('.').pop().toLowerCase();
      if (!['xls','xlsx','xlsm'].includes(ext)) {
        showPopup("File harus Excel");
        continue;
      }
      excelFile = file;
    }
  }
  renderPdfList();
  renderExcelList();
}

function renderPdfList() {
  const pdfList = document.getElementById('pdf-file-list');
  pdfList.innerHTML = '';

  pdfFiles.forEach((file, index) => {
    const li = document.createElement('li');
    li.innerHTML = `<span class="file-name">${file.name}</span><button class="btn-delete-single" data-index="${index}">✖</button>`;

    li.querySelector('.btn-delete-single').onclick = () => {
      pdfFiles.splice(index, 1);
      renderPdfList();
    };

    pdfList.appendChild(li);
  });

  updateRenameButton();
  updateCounts();
}

function renderExcelList() {
  const excelList = document.getElementById('excel-file-list');
  excelList.innerHTML = '';

  if (excelFile) {
    const li = document.createElement('li');
    li.innerHTML = `<span class="file-name">${excelFile.name}</span><button class="btn-delete-single">✖</button>`;

    li.querySelector('.btn-delete-single').onclick = () => {
      excelFile = null;
      renderExcelList();
    };

    excelList.appendChild(li);
  }

  updateRenameButton();
  updateCounts();
}

function renderRenameList(files) {
  const renameList = document.getElementById('rename-file-list');
  renameList.innerHTML = '';

  files.forEach((f, index) => {
    const li = document.createElement('li');
    li.innerHTML = `<span class="file-name">${f.name}</span><button class="btn-download" data-index="${index}">⬇</button><button class="btn-delete-single" data-index="${index}">✖</button>`;

    li.querySelector('.btn-download').onclick = () => {
      saveAs(f.file, f.name);
    };

    li.querySelector('.btn-delete-single').onclick = () => {
      renamedFiles.splice(index, 1);
      renderRenameList(renamedFiles);
    };

    renameList.appendChild(li);
  });
  updateCounts();
}

function updateRenameButton() {
  btnRenameNow.disabled = !(pdfFiles.length > 0 && excelFile);
}

// Save PDF files to server
async function savePdfFiles() {
  if (pdfFiles.length === 0) return showPopup("Belum ada file PDF untuk disimpan");

  try {
    const formData = new FormData();
    pdfFiles.forEach(file => formData.append('pdfFiles', file));

    const response = await fetch('/save-pdf', {
      method: 'POST',
      body: formData
    });

    const result = await response.json();

    if (result.success) {
      showPopup("File PDF berhasil disimpan ke folder simpan-pdf");
      pdfFiles = [];
      renderPdfList();
    } else {
      showPopup(result.message || "Gagal menyimpan file PDF");
    }
  } catch (error) {
    showPopup("Terjadi kesalahan: " + error.message);
  }
}

// Save Excel file to server
async function saveExcelFile() {
  if (!excelFile) return showPopup("Belum ada file Excel untuk disimpan");

  try {
    const formData = new FormData();
    formData.append('excelFile', excelFile);

    const response = await fetch('/save-excel', {
      method: 'POST',
      body: formData
    });

    const result = await response.json();

    if (result.success) {
      showPopup("File Excel berhasil disimpan ke folder simpan-excel");
      excelFile = null;
      renderExcelList();
    } else {
      showPopup(result.message || "Gagal menyimpan file Excel");
    }
  } catch (error) {
    showPopup("Terjadi kesalahan: " + error.message);
  }
}

// Clear all PDF files
function clearAllPdfFiles() {
  if (pdfFiles.length === 0) return showPopup("Tidak ada file PDF untuk dihapus");

  pdfFiles = [];
  renderPdfList();
  showPopup("Semua file PDF berhasil dihapus");
}

// Clear Excel file
function clearExcelFile() {
  if (!excelFile) return showPopup("Tidak ada file Excel untuk dihapus");

  excelFile = null;
  renderExcelList();
  showPopup("File Excel berhasil dihapus");
}

// Update counts
function updateCounts() {
  document.getElementById('pdf-count').textContent = `Count: ${pdfFiles.length}`;
  document.getElementById('excel-count').textContent = `Count: ${excelFile ? 1 : 0}`;
  document.getElementById('rename-count').textContent = `Count: ${renamedFiles.length}`;
}
