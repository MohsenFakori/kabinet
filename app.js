(() => {
  "use strict";
  const DB_NAME = "kabinet-mdf";
  const DB_VERSION = 2;
  const STORE = "parts";
  const $ = (id) => document.getElementById(id);
  const form = $("part-form");
  const tbody = $("parts-body");
  const emptyState = $("empty-state");
  let db;
  let parts = [];
  let toastTimer;

  function openDatabase() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) return reject(new Error("مرورگر شما از ذخیره‌سازی محلی پشتیبانی نمی‌کند."));
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = event => {
        const database = request.result;
        let store;
        if (!database.objectStoreNames.contains(STORE)) {
          store = database.createObjectStore(STORE, { keyPath: "id" });
          store.createIndex("createdAt", "createdAt");
        } else {
          store = request.transaction.objectStore(STORE);
        }
        // نسخه قبلی ابعاد را بر حسب میلی‌متر ذخیره می‌کرد؛ برای حفظ داده‌ها به سانتی‌متر تبدیل می‌کنیم.
        if (event.oldVersion === 1) {
          const cursorRequest = store.openCursor();
          cursorRequest.onsuccess = () => {
            const cursor = cursorRequest.result;
            if (!cursor) return;
            const record = cursor.value;
            ["length", "width", "thickness"].forEach(key => {
              if (Number.isFinite(Number(record[key]))) record[key] = Math.round(Number(record[key])) / 10;
            });
            if (record.name && !record.unit) record.unit = record.name;
            delete record.name;
            cursor.update(record);
            cursor.continue();
          };
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("باز کردن پایگاه داده ناموفق بود."));
    });
  }

  function storeTransaction(mode, operation) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const store = tx.objectStore(STORE);
      let result;
      try { result = operation(store); } catch (error) { reject(error); return; }
      tx.oncomplete = () => resolve(result?.result);
      tx.onerror = () => reject(tx.error || new Error("ذخیره‌سازی انجام نشد."));
      tx.onabort = () => reject(tx.error || new Error("عملیات ذخیره‌سازی لغو شد."));
    });
  }

  async function loadParts() {
    parts = await storeTransaction("readonly", store => store.getAll()) || [];
    parts.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    render();
  }

  function notify(message) {
    const el = $("toast");
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2800);
  }

  const digits = value => new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 }).format(value);
  const EDGE_KEYS = ["length1", "length2", "width1", "width2"];
  const PAIR_CODES = ["——", "NN", "NF", "FN", "FF", "N—", "—N", "F—", "—F"];
  const PAIR_VALUES = {
    "——": ["none", "none"], "NN": ["band", "band"], "NF": ["band", "bevel"],
    "FN": ["bevel", "band"], "FF": ["bevel", "bevel"], "N—": ["band", "none"],
    "—N": ["none", "band"], "F—": ["bevel", "none"], "—F": ["none", "bevel"]
  };
  const defaultEdges = () => ({ length1: "none", length2: "none", width1: "none", width2: "none" });
  function pairCodeToValues(code) { return PAIR_VALUES[code] || PAIR_VALUES["——"]; }
  function readEdges() {
    const length = pairCodeToValues($("edge-length-mode").value);
    const width = pairCodeToValues($("edge-width-mode").value);
    return { length1: length[0], length2: length[1], width1: width[0], width2: width[1] };
  }
  function pairCodeFromEdges(first, second) {
    const match = Object.entries(PAIR_VALUES).find(([, values]) => values[0] === first && values[1] === second);
    return match ? match[0] : "——";
  }
  function updateEdgeSummary() {
    $("edge-mode").textContent = "طول: " + $("edge-length-mode").value + " · عرض: " + $("edge-width-mode").value;
  }
  function writeEdges(edges = {}) {
    const clean = Object.fromEntries(EDGE_KEYS.map(key => [key, ["none", "band", "bevel"].includes(edges[key]) ? edges[key] : "none"]));
    $("edge-length-mode").value = pairCodeFromEdges(clean.length1, clean.length2);
    $("edge-width-mode").value = pairCodeFromEdges(clean.width1, clean.width2);
    updateEdgeSummary(clean);
  }
  function setupEdgeControls() {
    ["length", "width"].forEach(axis => {
      $("edge-" + axis + "-mode").addEventListener("change", updateEdgeSummary);
    });
    writeEdges(defaultEdges());
  }
  function render() {
    tbody.replaceChildren();
    emptyState.classList.toggle("hidden", parts.length !== 0);
    $("row-count").textContent = digits(parts.length);
    $("piece-count").textContent = digits(parts.reduce((sum, p) => sum + p.quantity, 0));
    $("list-summary").textContent = digits(parts.length) + " ردیف · " + digits(parts.reduce((sum, p) => sum + p.quantity, 0)) + " قطعه";
    parts.forEach((part, index) => {
      const tr = document.createElement("tr");
      const values = [digits(index + 1), part.unit || part.name || "—", digits(part.length), digits(part.width), digits(part.thickness), digits(part.quantity)];
      values.forEach((value, i) => {
        const td = document.createElement("td");
        td.textContent = value;
        if (i === 0) td.className = "unit-value";
        if (i === 1) td.className = (part.unit || part.name) ? "part-name" : "muted-name";
        if (i >= 2) td.classList.add("unit-value");
        tr.appendChild(td);
      });
      const edgeCell = document.createElement("td");
      edgeCell.className = "edge-summary";
      const edgeValues = { ...defaultEdges(), ...(part.edges || {}) };
      EDGE_KEYS.forEach(key => {
        const chip = document.createElement("span");
        chip.className = "edge-chip edge-" + edgeValues[key];
        chip.textContent = (key.startsWith("length") ? "ط" : "ع") + (key.endsWith("1") ? "۱ " : "۲ ") + ({ none: "—", band: "N", bevel: "F" }[edgeValues[key]]);
        edgeCell.appendChild(chip);
      });
      tr.appendChild(edgeCell);
      const actions = document.createElement("td");
      const wrap = document.createElement("div");
      wrap.className = "row-actions";
      const edit = document.createElement("button");
      edit.type = "button"; edit.className = "icon-btn"; edit.textContent = "ویرایش";
      edit.setAttribute("aria-label", "ویرایش " + (part.unit || part.name || "قطعه " + (index + 1)));
      edit.addEventListener("click", () => startEdit(part.id));
      const del = document.createElement("button");
      del.type = "button"; del.className = "icon-btn delete"; del.textContent = "حذف";
      del.setAttribute("aria-label", "حذف " + (part.unit || part.name || "قطعه " + (index + 1)));
      del.addEventListener("click", () => confirmAction("حذف قطعه", "این قطعه از فهرست حذف شود؟", async () => {
        await storeTransaction("readwrite", store => store.delete(part.id));
        await loadParts(); notify("قطعه حذف شد.");
      }));
      wrap.append(edit, del); actions.appendChild(wrap); tr.appendChild(actions); tbody.appendChild(tr);
    });
  }

  function getFormData() {
    const values = {};
    for (const key of ["length", "width", "thickness"]) {
      const raw = $("part-" + key).value.trim();
      const number = Number(raw);
      const max = key === "thickness" ? 100 : 10000;
      if (!raw || !Number.isFinite(number) || number < 0.1 || number > max || Math.abs(number * 10 - Math.round(number * 10)) > 1e-8) {
        throw new Error("مقدار «" + ({length:"طول",width:"عرض",thickness:"ضخامت"}[key]) + "» باید عددی مثبت با حداکثر یک رقم اعشار باشد.");
      }
      values[key] = Math.round(number * 10) / 10;
    }
    const quantityRaw = $("part-quantity").value.trim();
    const quantity = Number(quantityRaw);
    if (!quantityRaw || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100000) {
      throw new Error("تعداد باید یک عدد صحیح مثبت باشد.");
    }
    values.quantity = quantity;
    values.unit = $("part-unit").value.trim();
    values.edges = readEdges();
    return values;
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    try {
      const data = getFormData();
      const editingId = $("edit-id").value;
      const previous = editingId ? parts.find(p => p.id === editingId) : null;
      const part = { id: editingId || crypto.randomUUID(), ...data, createdAt: previous?.createdAt || Date.now(), updatedAt: Date.now() };
      await storeTransaction("readwrite", store => store.put(part));
      await loadParts();
      resetForm(true, true);
      $("part-length").focus();
      $("part-length").select();
      notify(editingId ? "تغییرات قطعه ذخیره شد." : "قطعه به فهرست اضافه شد.");
    } catch (error) { notify(error.message || "خطا در ثبت اطلاعات."); }
  });

  let editingPartId = null;
  let editingEdges = defaultEdges();
  const edgeSymbols = { none: "—", band: "N", bevel: "F" };
  const edgeNames = { none: "بدون عملیات", band: "نوار", bevel: "فارسی" };
  function renderEditSchematic() {
    document.querySelectorAll(".schematic-edge").forEach(button => {
      const key = button.dataset.edge;
      const state = editingEdges[key] || "none";
      button.textContent = edgeSymbols[state];
      button.className = "schematic-edge edge-" + state + " " + button.className.split(" ").filter(c => ["edge-top","edge-right","edge-bottom","edge-left"].includes(c)).join(" ");
      button.title = edgeNames[state];
      button.setAttribute("aria-label", button.getAttribute("aria-label").split("؛")[0] + "؛ " + edgeNames[state] + "؛ برای تغییر کلیک کن");
    });
    $("edit-edge-summary").textContent = "طول " + pairCodeFromEdges(editingEdges.length1, editingEdges.length2) + " · عرض " + pairCodeFromEdges(editingEdges.width1, editingEdges.width2);
    $("schematic-dimensions").textContent = $("edit-length").value + " × " + $("edit-width").value + " cm";
  }
  function startEdit(id) {
    const part = parts.find(p => p.id === id);
    if (!part) return;
    editingPartId = part.id;
    $("edit-unit").value = part.unit || part.name || "";
    ["length","width","thickness","quantity"].forEach(key => $("edit-" + key).value = part[key]);
    editingEdges = { ...defaultEdges(), ...(part.edges || {}) };
    renderEditSchematic();
    $("edit-dialog").showModal();
    $("edit-length").focus();
    $("edit-length").select();
  }
  document.querySelectorAll(".schematic-edge").forEach(button => button.addEventListener("click", () => {
    const key = button.dataset.edge;
    const states = ["none", "band", "bevel"];
    editingEdges[key] = states[(states.indexOf(editingEdges[key]) + 1) % states.length];
    renderEditSchematic();
  }));
  ["edit-length","edit-width"].forEach(id => $(id).addEventListener("input", renderEditSchematic));
  $("edit-close").addEventListener("click", () => $("edit-dialog").close());
  $("edit-cancel").addEventListener("click", () => $("edit-dialog").close());
  $("edit-form").addEventListener("submit", async event => {
    event.preventDefault();
    try {
      if (!editingPartId) return;
      const data = {};
      for (const key of ["length","width","thickness"]) {
        const raw = $("edit-" + key).value.trim(), value = Number(raw);
        const max = key === "thickness" ? 100 : 10000;
        if (!raw || !Number.isFinite(value) || value < 0.1 || value > max || Math.abs(value * 10 - Math.round(value * 10)) > 1e-8) throw new Error("مقدار «" + ({length:"طول",width:"عرض",thickness:"ضخامت"}[key]) + "» باید عددی مثبت با حداکثر یک رقم اعشار باشد.");
        data[key] = Math.round(value * 10) / 10;
      }
      const quantity = Number($("edit-quantity").value.trim());
      if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100000) throw new Error("تعداد باید یک عدد صحیح مثبت باشد.");
      data.quantity = quantity;
      data.unit = $("edit-unit").value.trim();
      data.edges = { ...editingEdges };
      const previous = parts.find(p => p.id === editingPartId);
      if (!previous) throw new Error("قطعه موردنظر پیدا نشد.");
      await storeTransaction("readwrite", store => store.put({ ...previous, ...data, updatedAt: Date.now() }));
      $("edit-dialog").close();
      editingPartId = null;
      await loadParts();
      notify("تغییرات قطعه ذخیره شد.");
    } catch (error) { notify(error.message || "ذخیره تغییرات انجام نشد."); }
  });

  function resetForm(preserveUnit = false, preserveMeasurements = false) {
    const savedUnit = preserveUnit ? $("part-unit").value : "";
    const savedMeasurements = preserveMeasurements ? {
      length: $("part-length").value,
      width: $("part-width").value,
      quantity: $("part-quantity").value
    } : null;
    const savedEdges = preserveMeasurements ? readEdges() : defaultEdges();
    form.reset();
    $("part-unit").value = savedUnit;
    $("edit-id").value = "";
    $("part-thickness").value = "1.6";
    $("part-quantity").value = savedMeasurements?.quantity || "1";
    if (savedMeasurements) {
      $("part-length").value = savedMeasurements.length;
      $("part-width").value = savedMeasurements.width;
    }
    writeEdges(savedEdges);
    $("form-title").textContent = "افزودن قطعه جدید";
    $("submit-btn").innerHTML = "<span>＋</span> افزودن به فهرست";
    $("cancel-edit").classList.add("hidden");
    $("form-hint").textContent = "ابعاد را بر حسب سانتی‌متر وارد کن؛ با Enter بین فیلدها جابه‌جا شو.";
  }
  $("cancel-edit").addEventListener("click", () => resetForm(true));

  function confirmAction(title, message, action) {
    const dialog = $("confirm-dialog");
    $("dialog-title").textContent = title;
    $("dialog-message").textContent = message;
    const confirm = $("dialog-confirm");
    const cancel = $("dialog-cancel");
    dialog.showModal();
    const close = () => { dialog.close(); confirm.removeEventListener("click", onConfirm); cancel.removeEventListener("click", onCancel); };
    const onCancel = () => close();
    const onConfirm = async () => {
      confirm.disabled = true;
      try { await action(); close(); } catch (error) { notify(error.message || "عملیات انجام نشد."); }
      finally { confirm.disabled = false; }
    };
    confirm.addEventListener("click", onConfirm);
    cancel.addEventListener("click", onCancel);
  }

  $("clear-btn").addEventListener("click", () => {
    if (!parts.length) return notify("فهرست خالی است.");
    confirmAction("پاک کردن تمام فهرست", "تمام " + digits(parts.length) + " ردیف برای همیشه از این مرورگر حذف می‌شوند. قبل از ادامه، در صورت نیاز خروجی JSON بگیر.", async () => {
      await storeTransaction("readwrite", store => store.clear());
      resetForm(); await loadParts(); notify("فهرست پاک شد.");
    });
  });

  function printNumber(value) {
    return String(Number(value));
  }

  function buildPrintDimension(value, firstEdge, secondEdge) {
    const dimension = document.createElement("span");
    dimension.className = "print-dimension";

    const number = document.createElement("span");
    number.className = "print-number";
    number.textContent = printNumber(value);
    dimension.appendChild(number);

    const marks = document.createElement("span");
    marks.className = "print-marks";
    const edges = [firstEdge, secondEdge];
    const bevelCount = edges.filter(edge => edge === "bevel").length;
    if (bevelCount === 2) {
      const bevelPair = document.createElement("span");
      bevelPair.className = "print-bevel-pair";
      bevelPair.textContent = "FF";
      marks.appendChild(bevelPair);
    } else {
      edges.forEach(edge => {
        if (edge === "band") {
          const line = document.createElement("span");
          line.className = "print-band-line";
          marks.appendChild(line);
        } else if (edge === "bevel") {
          const bevel = document.createElement("span");
          bevel.className = "print-bevel-mark";
          bevel.textContent = "F";
          marks.appendChild(bevel);
        }
      });
    }
    if (marks.childElementCount) dimension.appendChild(marks);
    return dimension;
  }

  function formatPrintDate(value) {
    if (!value) return "";
    const [year, month, day] = value.split("-");
    return year + "/" + month + "/" + day;
  }

  function addPrintInfoRow(container, label, value) {
    const row = document.createElement("div");
    row.className = "print-info-row";
    const key = document.createElement("span");
    key.className = "print-info-label";
    key.textContent = label;
    const content = document.createElement("span");
    content.className = "print-info-value";
    content.textContent = value || "—";
    row.append(key, content);
    container.appendChild(row);
  }

  function preparePrintReport(details) {
    if (!parts.length) {
      notify("فهرست خالی است و چیزی برای چاپ وجود ندارد.");
      return false;
    }

    const report = $("print-report");
    report.replaceChildren();

    const heading = document.createElement("h1");
    heading.className = "print-title";
    heading.textContent = details.title || "فهرست قطعات MDF";
    report.appendChild(heading);

    const header = document.createElement("section");
    header.className = "print-header";
    header.dir = "rtl";
    addPrintInfoRow(header, "عنوان", details.title);
    addPrintInfoRow(header, "کارفرما", details.client);
    addPrintInfoRow(header, "سفارش‌دهنده", details.customer);
    addPrintInfoRow(header, "متریال", details.material);
    addPrintInfoRow(header, "رنگ", details.color);
    addPrintInfoRow(header, "تاریخ", formatPrintDate(details.date));
    report.appendChild(header);

    const list = document.createElement("section");
    list.className = "print-parts-grid";
    list.setAttribute("aria-label", "قطعات سفارش");

    const pageSize = 60;
    const columnSize = 20;
    for (let pageStart = 0; pageStart < parts.length; pageStart += pageSize) {
      const pageGroup = document.createElement("section");
      pageGroup.className = "print-page-group";
      const pageGrid = document.createElement("div");
      pageGrid.className = "print-parts-grid";
      for (let columnIndex = 0; columnIndex < 3; columnIndex++) {
        const column = document.createElement("div");
        column.className = "print-column";

        const startIndex = pageStart + columnIndex * columnSize;
        const columnParts = parts.slice(startIndex, startIndex + columnSize);

        if (columnParts.length) {
          const columnHeader = document.createElement("div");
          columnHeader.className = "print-column-header";
          const numberHeading = document.createElement("span");
          numberHeading.className = "print-header-number";
          numberHeading.textContent = "شماره";
          const partHeading = document.createElement("span");
          partHeading.className = "print-header-part";
          partHeading.textContent = "قطعه";
          columnHeader.append(numberHeading, partHeading);
          column.appendChild(columnHeader);
        }

        columnParts.forEach((part, localIndex) => {
          const index = startIndex + localIndex;
          const edges = { ...defaultEdges(), ...(part.edges || {}) };
          const item = document.createElement("article");
          item.className = "print-item";
          item.dir = "ltr";

          const number = document.createElement("span");
          number.className = "print-index";
          number.textContent = String(index + 1) + ".";

          const line = document.createElement("div");
          line.className = "print-line";
          line.append(
            buildPrintDimension(part.length, edges.length1, edges.length2),
            Object.assign(document.createElement("span"), { className: "print-operator", textContent: "*" }),
            buildPrintDimension(part.width, edges.width1, edges.width2),
            Object.assign(document.createElement("span"), { className: "print-operator", textContent: "=" }),
            Object.assign(document.createElement("span"), { className: "print-quantity", textContent: printNumber(part.quantity) })
          );
          item.append(number, line);
          column.appendChild(item);
        });
        pageGrid.appendChild(column);
      }
      pageGroup.appendChild(pageGrid);
      list.appendChild(pageGroup);
    }
    report.appendChild(list);
    return true;
  }

  function localDateValue() {
    const now = new Date();
    return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
  }

  $("print-btn").addEventListener("click", () => {
    if (!parts.length) {
      notify("فهرست خالی است و چیزی برای چاپ وجود ندارد.");
      return;
    }
    $("print-date").value = localDateValue();
    $("print-title-input").value = "فهرست قطعات MDF";
    $("print-details-dialog").showModal();
    $("print-client").focus();
  });

  $("print-details-close").addEventListener("click", () => $("print-details-dialog").close());
  $("print-details-cancel").addEventListener("click", () => $("print-details-dialog").close());
  $("print-details-form").addEventListener("submit", event => {
    event.preventDefault();
    const details = {
      title: $("print-title-input").value.trim(),
      client: $("print-client").value.trim(),
      customer: $("print-customer").value.trim(),
      material: $("print-material").value.trim(),
      color: $("print-color").value.trim(),
      date: $("print-date").value
    };
    if (!details.date) {
      notify("لطفاً تاریخ را وارد کن.");
      $("print-date").focus();
      return;
    }
    if (!preparePrintReport(details)) return;
    $("print-details-dialog").close();
    window.print();
  });

  $("export-btn").addEventListener("click", () => {
    const payload = { app: "kabinet-mdf", version: 2, exportedAt: new Date().toISOString(), unit: "cm", parts };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {type:"application/json;charset=utf-8"});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "kabinet-parts-" + new Date().toISOString().slice(0,10) + ".json";
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    notify("فایل JSON آماده شد.");
  });

  $("import-btn").addEventListener("click", () => $("import-file").click());
  $("import-file").addEventListener("change", async event => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error("حجم فایل نباید بیشتر از ۵ مگابایت باشد.");
      const parsed = JSON.parse(await file.text());
      const incoming = Array.isArray(parsed) ? parsed : parsed?.parts;
      if (!Array.isArray(incoming)) throw new Error("ساختار فایل معتبر نیست. فایل باید شامل آرایه parts باشد.");
      if (incoming.length > 10000) throw new Error("تعداد قطعات فایل بیش از حد مجاز است.");
      const clean = incoming.map((p, i) => {
        if (!p || typeof p !== "object") throw new Error("اطلاعات ردیف " + (i + 1) + " معتبر نیست.");
        const numeric = {};
        const sourceUnit = !Array.isArray(parsed) && parsed?.unit === "cm" ? "cm" : "mm";
        for (const key of ["length","width","thickness"]) {
          const raw = Number(p[key]);
          const n = sourceUnit === "mm" ? raw / 10 : raw;
          const max = key === "thickness" ? 100 : 10000;
          if (!Number.isFinite(n) || n < 0.1 || n > max || Math.abs(n * 10 - Math.round(n * 10)) > 1e-8) throw new Error("ابعاد ردیف " + (i + 1) + " معتبر نیست.");
          numeric[key] = Math.round(n * 10) / 10;
        }
        const quantity = Number(p.quantity);
        if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100000) throw new Error("تعداد ردیف " + (i + 1) + " معتبر نیست.");
        numeric.quantity = quantity;
        const edges = {};
        EDGE_KEYS.forEach(key => edges[key] = ["none", "band", "bevel"].includes(p.edges?.[key]) ? p.edges[key] : "none");
        return {id: crypto.randomUUID(), unit: typeof p.unit === "string" ? p.unit.slice(0,80) : (typeof p.name === "string" ? p.name.slice(0,80) : ""), ...numeric, edges, createdAt: Number.isFinite(p.createdAt) ? p.createdAt : Date.now(), updatedAt: Date.now()};
      });
      confirmAction("بارگذاری فهرست", parts.length ? "فهرست فعلی با " + digits(clean.length) + " ردیف فایل جایگزین می‌شود. ادامه می‌دهی؟" : digits(clean.length) + " ردیف به فهرست اضافه می‌شود. ادامه می‌دهی؟", async () => {
        await storeTransaction("readwrite", store => {
          store.clear();
          clean.forEach(part => store.put(part));
        });
        resetForm(); await loadParts(); notify(digits(clean.length) + " ردیف بارگذاری شد.");
      });
    } catch (error) { notify(error.message || "خواندن فایل ناموفق بود."); }
  });

  function setupEnterFlow() {
    const unit = $("part-unit");
    const thickness = $("part-thickness");
    const length = $("part-length");
    const lengthEdges = $("edge-length-mode");
    const width = $("part-width");
    const widthEdges = $("edge-width-mode");
    const quantity = $("part-quantity");
    const flow = [
      // یونیت و ضخامت معمولاً ثابت می‌مانند؛ ابعاد و تعداد برای قطعه بعدی آماده جایگزینی‌اند.
      { field: unit, next: () => thickness, selectNext: false },
      { field: thickness, next: () => length, selectNext: true },
      { field: length, next: () => lengthEdges, selectNext: false },
      { field: lengthEdges, next: () => width, selectNext: true },
      { field: width, next: () => widthEdges, selectNext: false },
      { field: widthEdges, next: () => quantity, selectNext: true }
    ];
    flow.forEach(({field,next,selectNext}) => field.addEventListener("keydown", event => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      const target = next();
      target.focus();
      if (selectNext && typeof target.select === "function") target.select();
    }));
    quantity.addEventListener("keydown", event => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      form.requestSubmit();
    });
  }

  async function init() {
    try { db = await openDatabase(); await loadParts(); setupEdgeControls(); setupEnterFlow(); $("part-length").focus(); $("part-length").select(); }
    catch (error) {
      document.querySelectorAll("button,input").forEach(el => el.disabled = true);
      notify(error.message || "ذخیره‌سازی در این مرورگر در دسترس نیست.");
      $("empty-state").querySelector("p").textContent = "برای استفاده از برنامه، آن را در یک مرورگر به‌روز و در بستر امن (HTTPS یا localhost) باز کن.";
    }
  }
  init();
})();