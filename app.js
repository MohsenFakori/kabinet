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
  const EDGE_LABELS = { none: "بدون عملیات", band: "نوار", bevel: "فارسی" };
  const PAIR_MODES = {
    length: {
      none: ["none", "none"], "both-band": ["band", "band"], "both-bevel": ["bevel", "bevel"],
      "edge1-band": ["band", "none"], "edge2-band": ["none", "band"],
      "edge1-bevel": ["bevel", "none"], "edge2-bevel": ["none", "bevel"]
    },
    width: {
      none: ["none", "none"], "both-band": ["band", "band"], "both-bevel": ["bevel", "bevel"],
      "edge1-band": ["band", "none"], "edge2-band": ["none", "band"],
      "edge1-bevel": ["bevel", "none"], "edge2-bevel": ["none", "bevel"]
    }
  };
  const defaultEdges = () => ({ length1: "none", length2: "none", width1: "none", width2: "none" });
  function readEdges() {
    return Object.fromEntries(EDGE_KEYS.map(key => [key, $("edge-" + key).value]));
  }
  function pairModeFromEdges(axis, edges) {
    if (axis === "length" && edges.length1 === "band" && edges.length2 === "band" && edges.width1 === "band" && edges.width2 === "band") return "four-band";
    if (axis === "length" && edges.length1 === "band" && edges.length2 === "none" && edges.width1 === "band" && edges.width2 === "band") return "one-length-two-width-band";
    const keys = axis === "length" ? ["length1", "length2"] : ["width1", "width2"];
    const pair = keys.map(key => edges[key]);
    const match = Object.entries(PAIR_MODES[axis]).find(([, values]) => values[0] === pair[0] && values[1] === pair[1]);
    return match ? match[0] : "manual";
  }
  function updateEdgeSummary(edges = readEdges()) {
    const combined = Object.values(edges);
    const manualActive = ["length", "width"].some(axis => $("edge-" + axis + "-mode").value === "manual");
    const isFourBand = combined.every(value => value === "band");
    const isOneLengthTwoWidth = edges.length1 === "band" && edges.length2 === "none" && edges.width1 === "band" && edges.width2 === "band";
    $("edge-mode").textContent = manualActive ? "تنظیم دستی" : isFourBand ? "الگوی چهار لبه نوار" : isOneLengthTwoWidth ? "الگوی یک طول و دو عرض نوار" :
      combined.every(value => value === "none") ? "بدون عملیات" : "ترکیب انتخابی";
  }
  function syncEdgeControls() {
    const edges = readEdges();
    ["length", "width"].forEach(axis => {
      const modeSelect = $("edge-" + axis + "-mode");
      // وقتی کاربر وارد تنظیم دستی شد، تا پایان ویرایش هر دو لبه همان حالت باز می‌ماند.
      const mode = modeSelect.value === "manual" ? "manual" : pairModeFromEdges(axis, edges);
      modeSelect.value = mode;
      $("manual-" + axis + "-edges").classList.toggle("hidden", mode !== "manual");
    });
    updateEdgeSummary(edges);
  }
  function writeEdges(edges = {}) {
    EDGE_KEYS.forEach(key => {
      const value = ["none", "band", "bevel"].includes(edges[key]) ? edges[key] : "none";
      $("edge-" + key).value = value;
    });
    ["length", "width"].forEach(axis => {
      $("edge-" + axis + "-mode").value = pairModeFromEdges(axis, readEdges());
    });
    syncEdgeControls();
  }
  function applyPairMode(axis, mode) {
    const modeSelect = $("edge-" + axis + "-mode");
    if (mode === "manual") {
      modeSelect.value = "manual";
      $("manual-" + axis + "-edges").classList.remove("hidden");
      updateEdgeSummary();
      return;
    }
    if (axis === "length" && mode === "four-band") {
      EDGE_KEYS.forEach(key => $("edge-" + key).value = "band");
    } else if (axis === "length" && mode === "one-length-two-width-band") {
      $("edge-length1").value = "band";
      $("edge-length2").value = "none";
      $("edge-width1").value = "band";
      $("edge-width2").value = "band";
    } else if (PAIR_MODES[axis][mode]) {
      const keys = axis === "length" ? ["length1", "length2"] : ["width1", "width2"];
      PAIR_MODES[axis][mode].forEach((value, index) => $("edge-" + keys[index]).value = value);
    }
    modeSelect.value = mode;
    syncEdgeControls();
  }
  function setupEdgeControls() {
    ["length", "width"].forEach(axis => {
      $("edge-" + axis + "-mode").addEventListener("change", event => applyPairMode(axis, event.target.value));
      const keys = axis === "length" ? ["length1", "length2"] : ["width1", "width2"];
      keys.forEach(key => $("edge-" + key).addEventListener("change", syncEdgeControls));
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
        chip.textContent = (key.startsWith("length") ? "ط" : "ع") + (key.endsWith("1") ? "۱" : "۲") + " " + EDGE_LABELS[edgeValues[key]];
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
        if ($("edit-id").value === part.id) resetForm();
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

  function startEdit(id) {
    const part = parts.find(p => p.id === id);
    if (!part) return;
    $("edit-id").value = part.id;
    $("part-unit").value = part.unit || part.name || "";
    ["length","width","thickness","quantity"].forEach(key => $("part-" + key).value = part[key]);
    writeEdges(part.edges || defaultEdges());
    $("form-title").textContent = "ویرایش قطعه";
    $("submit-btn").innerHTML = "<span>✓</span> ذخیره تغییرات";
    $("cancel-edit").classList.remove("hidden");
    $("form-hint").textContent = "در حال ویرایش اطلاعات قطعه انتخاب‌شده هستی.";
    $("part-length").focus();
    $("part-length").select();
    $("part-form").scrollIntoView({behavior:"smooth",block:"center"});
  }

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
    const lengthEdge1 = $("edge-length1");
    const lengthEdge2 = $("edge-length2");
    const width = $("part-width");
    const widthEdges = $("edge-width-mode");
    const widthEdge1 = $("edge-width1");
    const widthEdge2 = $("edge-width2");
    const quantity = $("part-quantity");
    const flow = [
      // یونیت و ضخامت معمولاً ثابت می‌مانند؛ مقادیر ابعادی هنگام ورود انتخاب می‌شوند.
      { field: unit, next: () => thickness, selectNext: false },
      { field: thickness, next: () => length, selectNext: true },
      { field: length, next: () => lengthEdges, selectNext: false },
      { field: lengthEdges, next: () => lengthEdges.value === "manual" ? lengthEdge1 : width, selectNext: false },
      { field: lengthEdge1, next: () => $("edge-length-mode").value === "manual" ? lengthEdge2 : width, selectNext: false },
      { field: lengthEdge2, next: () => width, selectNext: true },
      { field: width, next: () => widthEdges, selectNext: false },
      { field: widthEdges, next: () => widthEdges.value === "manual" ? widthEdge1 : quantity, selectNext: false },
      { field: widthEdge1, next: () => $("edge-width-mode").value === "manual" ? widthEdge2 : quantity, selectNext: false },
      { field: widthEdge2, next: () => quantity, selectNext: true }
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