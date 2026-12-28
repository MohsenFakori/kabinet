(() => {
  "use strict";
  const DB_NAME = "kabinet-mdf";
  const DB_VERSION = 1;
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
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(STORE)) {
          const store = database.createObjectStore(STORE, { keyPath: "id" });
          store.createIndex("createdAt", "createdAt");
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

  const digits = value => new Intl.NumberFormat("fa-IR").format(value);
  function render() {
    tbody.replaceChildren();
    emptyState.classList.toggle("hidden", parts.length !== 0);
    $("row-count").textContent = digits(parts.length);
    $("piece-count").textContent = digits(parts.reduce((sum, p) => sum + p.quantity, 0));
    $("list-summary").textContent = digits(parts.length) + " ردیف · " + digits(parts.reduce((sum, p) => sum + p.quantity, 0)) + " قطعه";
    parts.forEach((part, index) => {
      const tr = document.createElement("tr");
      const values = [digits(index + 1), part.name || "—", digits(part.length), digits(part.width), digits(part.thickness), digits(part.quantity)];
      values.forEach((value, i) => {
        const td = document.createElement("td");
        td.textContent = value;
        if (i === 0) td.className = "unit-value";
        if (i === 1) td.className = part.name ? "part-name" : "muted-name";
        if (i >= 2) td.classList.add("unit-value");
        tr.appendChild(td);
      });
      const actions = document.createElement("td");
      const wrap = document.createElement("div");
      wrap.className = "row-actions";
      const edit = document.createElement("button");
      edit.type = "button"; edit.className = "icon-btn"; edit.textContent = "ویرایش";
      edit.setAttribute("aria-label", "ویرایش " + (part.name || "قطعه " + (index + 1)));
      edit.addEventListener("click", () => startEdit(part.id));
      const del = document.createElement("button");
      del.type = "button"; del.className = "icon-btn delete"; del.textContent = "حذف";
      del.setAttribute("aria-label", "حذف " + (part.name || "قطعه " + (index + 1)));
      del.addEventListener("click", () => confirmAction("حذف قطعه", "این قطعه از فهرست حذف شود؟", async () => {
        await storeTransaction("readwrite", store => store.delete(part.id));
        if ($("edit-id").value === part.id) resetForm();
        await loadParts(); notify("قطعه حذف شد.");
      }));
      wrap.append(edit, del); actions.appendChild(wrap); tr.appendChild(actions); tbody.appendChild(tr);
    });
  }

  function getFormData() {
    const fields = ["length", "width", "thickness", "quantity"];
    const values = {};
    for (const key of fields) {
      const raw = $( "part-" + key).value.trim();
      const number = Number(raw);
      const max = key === "thickness" ? 1000 : 100000;
      if (!raw || !Number.isSafeInteger(number) || number < 1 || number > max) {
        throw new Error("مقدار «" + ({length:"طول",width:"عرض",thickness:"ضخامت",quantity:"تعداد"}[key]) + "» باید یک عدد صحیح و معتبر باشد.");
      }
      values[key] = number;
    }
    values.name = $("part-name").value.trim();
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
      resetForm();
      notify(editingId ? "تغییرات قطعه ذخیره شد." : "قطعه به فهرست اضافه شد.");
    } catch (error) { notify(error.message || "خطا در ثبت اطلاعات."); }
  });

  function startEdit(id) {
    const part = parts.find(p => p.id === id);
    if (!part) return;
    $("edit-id").value = part.id;
    $("part-name").value = part.name || "";
    ["length","width","thickness","quantity"].forEach(key => $("part-" + key).value = part[key]);
    $("form-title").textContent = "ویرایش قطعه";
    $("submit-btn").innerHTML = "<span>✓</span> ذخیره تغییرات";
    $("cancel-edit").classList.remove("hidden");
    $("form-hint").textContent = "در حال ویرایش اطلاعات قطعه انتخاب‌شده هستی.";
    $("part-name").focus();
    $("part-form").scrollIntoView({behavior:"smooth",block:"center"});
  }

  function resetForm() {
    form.reset();
    $("edit-id").value = "";
    $("part-thickness").value = "16";
    $("part-quantity").value = "1";
    $("form-title").textContent = "افزودن قطعه جدید";
    $("submit-btn").innerHTML = "<span>＋</span> افزودن به فهرست";
    $("cancel-edit").classList.add("hidden");
    $("form-hint").textContent = "ابعاد را بر حسب میلی‌متر وارد کن.";
  }
  $("cancel-edit").addEventListener("click", resetForm);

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
    const payload = { app: "kabinet-mdf", version: 1, exportedAt: new Date().toISOString(), unit: "mm", parts };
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
        for (const key of ["length","width","thickness","quantity"]) {
          const n = Number(p[key]);
          const max = key === "thickness" ? 1000 : 100000;
          if (!Number.isSafeInteger(n) || n < 1 || n > max) throw new Error("ابعاد یا تعداد ردیف " + (i + 1) + " معتبر نیست.");
          numeric[key] = n;
        }
        return {id: (typeof p.id === "string" && p.id.length < 100) ? p.id : crypto.randomUUID(), name: typeof p.name === "string" ? p.name.slice(0,80) : "", ...numeric, createdAt: Number.isFinite(p.createdAt) ? p.createdAt : Date.now(), updatedAt: Date.now()};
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

  async function init() {
    try { db = await openDatabase(); await loadParts(); }
    catch (error) {
      document.querySelectorAll("button,input").forEach(el => el.disabled = true);
      notify(error.message || "ذخیره‌سازی در این مرورگر در دسترس نیست.");
      $("empty-state").querySelector("p").textContent = "برای استفاده از برنامه، آن را در یک مرورگر به‌روز و در بستر امن (HTTPS یا localhost) باز کن.";
    }
  }
  init();
})();