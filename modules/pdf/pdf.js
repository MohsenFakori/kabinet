const $ = id => document.getElementById(id);

export function setupPdf({ getParts, notify, defaultEdges }) {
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
    const parts = getParts();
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
    if (!getParts().length) {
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
}
