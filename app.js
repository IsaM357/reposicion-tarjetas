(() => {
  "use strict";

  const REQUIRED_COLUMNS = [
    "sucursal",
    "tipo_tarjeta",
    "stock_inicial",
    "recibidas",
    "entregadas",
    "dias_reposicion",
  ];

  const NUMERIC_LABELS = {
    stock_inicial: "stock inicial",
    recibidas: "recibidas",
    entregadas: "entregadas",
    dias_reposicion: "días de reposición",
  };

  const STATUS_PRIORITY = {
    URGENTE: 0,
    PEDIR: 1,
    OK: 2,
  };

  const state = {
    validRows: [],
    invalidRows: [],
    calculatedRows: [],
    hasCalculated: false,
    dirtySinceCalc: false,
  };

  // DOM references
  const csvInput = document.getElementById("csv-input");
  const dropzone = document.getElementById("dropzone");
  const csvFileName = document.getElementById("csv-file-name");
  const csvFeedback = document.getElementById("csv-feedback");

  const manualForm = document.getElementById("manual-form");
  const formError = document.getElementById("form-error");
  const formSuccess = document.getElementById("form-success");

  const validCountPill = document.getElementById("valid-count-pill");
  const invalidCountPill = document.getElementById("invalid-count-pill");
  const pendingCalcNote = document.getElementById("pending-calc-note");
  const branchFilter = document.getElementById("branch-filter");
  const calculateBtn = document.getElementById("calculate-btn");
  const clearBtn = document.getElementById("clear-btn");

  const resultsSection = document.getElementById("results-section");
  const resultsSubtitle = document.getElementById("results-subtitle");
  const resultsTbody = document.getElementById("results-tbody");

  const sumEntregadas = document.getElementById("sum-entregadas");
  const sumStockActual = document.getElementById("sum-stock-actual");
  const sumPedir = document.getElementById("sum-pedir");
  const sumUrgentes = document.getElementById("sum-urgentes");
  const urgentSummaryCard = document.getElementById("urgent-summary-card");

  const invalidSection = document.getElementById("invalid-section");
  const invalidTbody = document.getElementById("invalid-tbody");

  const intFormatter = new Intl.NumberFormat("es-PE", {
    maximumFractionDigits: 0,
  });

  const decFormatter = new Intl.NumberFormat("es-PE", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

  function formatInt(value) {
    return intFormatter.format(value);
  }

  function formatDec(value) {
    return decFormatter.format(value);
  }

  function showFeedback(element, message, variant) {
    element.textContent = message;
    element.className = `feedback-message is-${variant}`;
    element.hidden = false;
  }

  function hideFeedback(element) {
    element.hidden = true;
    element.textContent = "";
  }

  /**
   * Splits a single CSV line supporting double-quoted fields.
   */
  function splitCSVLine(line, delimiter) {
    const cells = [];
    let current = "";
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const char = line[i];

      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === delimiter && !inQuotes) {
        cells.push(current.trim());
        current = "";
      } else {
        current += char;
      }
    }

    cells.push(current.trim());
    return cells;
  }

  /**
   * Parses CSV text into raw row objects mapped by required header names.
   */
  function parseCSVText(text) {
    const cleanText = text.replace(/^\uFEFF/, "");
    const rawLines = cleanText.split(/\r\n|\n|\r/);

    let headerLineIndex = -1;
    for (let i = 0; i < rawLines.length; i++) {
      if (rawLines[i].trim() !== "") {
        headerLineIndex = i;
        break;
      }
    }

    if (headerLineIndex === -1) {
      return { error: "El archivo CSV está vacío." };
    }

    const headerLine = rawLines[headerLineIndex];
    const delimiter = !headerLine.includes(",") && headerLine.includes(";") ? ";" : ",";
    const headers = splitCSVLine(headerLine, delimiter).map((h) => h.toLowerCase());

    const missing = REQUIRED_COLUMNS.filter((col) => !headers.includes(col));
    if (missing.length > 0) {
      return {
        error: `Faltan columnas requeridas en el CSV: ${missing.join(", ")}.`,
      };
    }

    const colIndex = {};
    REQUIRED_COLUMNS.forEach((col) => {
      colIndex[col] = headers.indexOf(col);
    });

    const rows = [];
    for (let i = headerLineIndex + 1; i < rawLines.length; i++) {
      const line = rawLines[i];
      if (line.trim() === "") {
        continue;
      }

      const cells = splitCSVLine(line, delimiter);
      rows.push({
        lineNumber: i + 1,
        rawLine: line,
        cellCount: cells.length,
        expectedCount: headers.length,
        values: {
          sucursal: cells[colIndex.sucursal] ?? "",
          tipo_tarjeta: cells[colIndex.tipo_tarjeta] ?? "",
          stock_inicial: cells[colIndex.stock_inicial] ?? "",
          recibidas: cells[colIndex.recibidas] ?? "",
          entregadas: cells[colIndex.entregadas] ?? "",
          dias_reposicion: cells[colIndex.dias_reposicion] ?? "",
        },
      });
    }

    if (rows.length === 0) {
      return { error: "El CSV solo contiene encabezados y no tiene filas de datos." };
    }

    return { rows };
  }

  /**
   * Validates one row of raw string inputs against all business rules.
   */
  function validateRow(rawValues, sourceLabel, rawSummary) {
    const errors = [];

    const sucursal = String(rawValues.sucursal ?? "").trim();
    const tipoTarjeta = String(rawValues.tipo_tarjeta ?? "").trim();

    if (!sucursal) {
      errors.push("El campo 'sucursal' está vacío.");
    }
    if (!tipoTarjeta) {
      errors.push("El campo 'tipo_tarjeta' está vacío.");
    }

    const parsedNumbers = {};
    const numericPattern = /^[+-]?\d+(?:\.\d+)?$/;

    for (const field of Object.keys(NUMERIC_LABELS)) {
      const label = NUMERIC_LABELS[field];
      const rawStr = String(rawValues[field] ?? "").trim();

      if (rawStr === "") {
        errors.push(`El campo '${label}' está vacío.`);
        continue;
      }

      if (!numericPattern.test(rawStr)) {
        errors.push(`Texto o valor no numérico en '${label}' ("${rawStr}").`);
        continue;
      }

      const num = Number(rawStr);
      if (!Number.isFinite(num)) {
        errors.push(`Valor inválido en '${label}'.`);
        continue;
      }

      if (num < 0) {
        errors.push(`Valor negativo en '${label}' (${rawStr}).`);
        continue;
      }

      if (field === "dias_reposicion" && num === 0) {
        errors.push("El campo 'días de reposición' no puede ser 0.");
        continue;
      }

      parsedNumbers[field] = num;
    }

    if (
      parsedNumbers.stock_inicial !== undefined &&
      parsedNumbers.recibidas !== undefined &&
      parsedNumbers.entregadas !== undefined
    ) {
      const disponible = parsedNumbers.stock_inicial + parsedNumbers.recibidas;
      if (parsedNumbers.entregadas > disponible) {
        errors.push(
          `Las entregadas (${parsedNumbers.entregadas}) superan a stock inicial + recibidas (${disponible}).`
        );
      }
    }

    if (errors.length > 0) {
      return {
        valid: false,
        source: sourceLabel,
        rawText:
          rawSummary ||
          [
            rawValues.sucursal,
            rawValues.tipo_tarjeta,
            rawValues.stock_inicial,
            rawValues.recibidas,
            rawValues.entregadas,
            rawValues.dias_reposicion,
          ].join(", "),
        errors,
      };
    }

    return {
      valid: true,
      data: {
        sucursal,
        tipo_tarjeta: tipoTarjeta,
        stock_inicial: parsedNumbers.stock_inicial,
        recibidas: parsedNumbers.recibidas,
        entregadas: parsedNumbers.entregadas,
        dias_reposicion: parsedNumbers.dias_reposicion,
      },
    };
  }

  /**
   * Computes replenishment metrics for one validated row.
   */
  function calculateRow(row) {
    const stockActual = row.stock_inicial + row.recibidas - row.entregadas;
    const consumoDiario = row.entregadas / 30;
    const stockSeguridad = consumoDiario * 5;
    const demandaReposicion = (row.entregadas * row.dias_reposicion) / 30;
    const puntoReorden = (row.entregadas * (row.dias_reposicion + 5)) / 30;
    const diasCobertura = consumoDiario > 0 ? stockActual / consumoDiario : Infinity;

    const rawPedido = row.entregadas + puntoReorden - stockActual;
    const tarjetasAPedir = Math.max(0, Math.ceil(rawPedido - 1e-9));

    let estado = "OK";
    if (stockActual <= demandaReposicion) {
      estado = "URGENTE";
    } else if (stockActual <= puntoReorden) {
      estado = "PEDIR";
    }

    return {
      ...row,
      stockActual,
      consumoDiario,
      stockSeguridad,
      puntoReorden,
      diasCobertura,
      tarjetasAPedir,
      estado,
    };
  }

  function compareByUrgency(a, b) {
    const priorityDiff = STATUS_PRIORITY[a.estado] - STATUS_PRIORITY[b.estado];
    if (priorityDiff !== 0) {
      return priorityDiff;
    }

    if (a.diasCobertura !== b.diasCobertura) {
      return a.diasCobertura - b.diasCobertura;
    }

    if (b.tarjetasAPedir !== a.tarjetasAPedir) {
      return b.tarjetasAPedir - a.tarjetasAPedir;
    }

    const branchDiff = a.sucursal.localeCompare(b.sucursal, "es");
    if (branchDiff !== 0) {
      return branchDiff;
    }

    return a.tipo_tarjeta.localeCompare(b.tipo_tarjeta, "es");
  }

  function updateBranchSelector() {
    const previous = branchFilter.value;
    const branches = Array.from(new Set(state.validRows.map((r) => r.sucursal))).sort((a, b) =>
      a.localeCompare(b, "es")
    );

    branchFilter.innerHTML = "";

    const allOption = document.createElement("option");
    allOption.value = "__ALL__";
    allOption.textContent = "Todas las sucursales";
    branchFilter.appendChild(allOption);

    branches.forEach((branch) => {
      const opt = document.createElement("option");
      opt.value = branch;
      opt.textContent = branch;
      branchFilter.appendChild(opt);
    });

    if (previous !== "__ALL__" && branches.includes(previous)) {
      branchFilter.value = previous;
    } else {
      branchFilter.value = "__ALL__";
    }
  }

  function updateStatusControls() {
    const validCount = state.validRows.length;
    const invalidCount = state.invalidRows.length;

    validCountPill.textContent = `${validCount} ${validCount === 1 ? "fila válida cargada" : "filas válidas cargadas"}`;

    if (invalidCount > 0) {
      invalidCountPill.textContent = `${invalidCount} ${invalidCount === 1 ? "fila inválida" : "filas inválidas"}`;
      invalidCountPill.hidden = false;
    } else {
      invalidCountPill.hidden = true;
    }

    calculateBtn.disabled = validCount === 0;
    clearBtn.disabled = validCount === 0 && invalidCount === 0;
    pendingCalcNote.hidden = !(state.dirtySinceCalc && validCount > 0);
  }

  function renderInvalidRows() {
    invalidTbody.innerHTML = "";

    if (state.invalidRows.length === 0) {
      invalidSection.hidden = true;
      return;
    }

    state.invalidRows.forEach((item) => {
      const tr = document.createElement("tr");

      const tdSource = document.createElement("td");
      tdSource.setAttribute("data-label", "Fila");
      tdSource.textContent = item.source;

      const tdRaw = document.createElement("td");
      tdRaw.setAttribute("data-label", "Datos recibidos");
      tdRaw.className = "raw-values";
      tdRaw.textContent = item.rawText;

      const tdErrors = document.createElement("td");
      tdErrors.setAttribute("data-label", "Motivo del error");
      const ul = document.createElement("ul");
      ul.className = "error-reasons";
      item.errors.forEach((errText) => {
        const li = document.createElement("li");
        li.textContent = errText;
        ul.appendChild(li);
      });
      tdErrors.appendChild(ul);

      tr.appendChild(tdSource);
      tr.appendChild(tdRaw);
      tr.appendChild(tdErrors);
      invalidTbody.appendChild(tr);
    });

    invalidSection.hidden = false;
  }

  function createCell(label, text, className = "") {
    const td = document.createElement("td");
    td.setAttribute("data-label", label);
    if (className) {
      td.className = className;
    }
    td.textContent = text;
    return td;
  }

  function resetResultsDisplay() {
    state.calculatedRows = [];
    state.hasCalculated = false;
    resultsTbody.innerHTML = "";
    sumEntregadas.textContent = "0";
    sumStockActual.textContent = "0";
    sumPedir.textContent = "0";
    sumUrgentes.textContent = "0";
    urgentSummaryCard.classList.remove("has-urgent");
    resultsSubtitle.textContent = "Ordenado por nivel de urgencia (rojo, amarillo, verde).";
    resultsSection.hidden = true;
  }

  function createDetailItem(label, value) {
    const item = document.createElement("div");
    item.className = "detail-item";

    const lbl = document.createElement("span");
    lbl.className = "detail-label";
    lbl.textContent = label;

    const val = document.createElement("strong");
    val.className = "detail-value";
    val.textContent = value;

    item.appendChild(lbl);
    item.appendChild(val);
    return item;
  }

  function renderResults() {
    if (!state.hasCalculated) {
      resetResultsDisplay();
      return;
    }

    const selectedBranch = branchFilter.value;
    const filtered =
      selectedBranch === "__ALL__"
        ? state.calculatedRows
        : state.calculatedRows.filter((row) => row.sucursal === selectedBranch);

    const sorted = [...filtered].sort(compareByUrgency);

    let totalEntregadas = 0;
    let totalStockActual = 0;
    let totalPedir = 0;
    let totalUrgentes = 0;

    resultsTbody.innerHTML = "";

    sorted.forEach((row) => {
      totalEntregadas += row.entregadas;
      totalStockActual += row.stockActual;
      totalPedir += row.tarjetasAPedir;
      if (row.estado === "URGENTE") {
        totalUrgentes += 1;
      }

      const tr = document.createElement("tr");
      tr.className = `row-${row.estado.toLowerCase()}`;

      tr.appendChild(createCell("Sucursal", row.sucursal));
      tr.appendChild(createCell("Tipo de tarjeta", row.tipo_tarjeta));
      tr.appendChild(createCell("Stock actual", formatInt(row.stockActual), "num"));

      const coverageText = Number.isFinite(row.diasCobertura)
        ? `${formatDec(row.diasCobertura)} d`
        : "Sin consumo";
      tr.appendChild(createCell("Días de cobertura", coverageText, "num"));

      tr.appendChild(
        createCell("Tarjetas a pedir", formatInt(row.tarjetasAPedir), "num order-cell")
      );

      const tdStatus = document.createElement("td");
      tdStatus.setAttribute("data-label", "Estado");
      const badge = document.createElement("span");
      badge.className = `badge badge-${row.estado.toLowerCase()}`;
      badge.textContent = row.estado;
      tdStatus.appendChild(badge);
      tr.appendChild(tdStatus);

      const detailTr = document.createElement("tr");
      detailTr.className = "detail-row";
      detailTr.hidden = true;

      const detailTd = document.createElement("td");
      detailTd.colSpan = 7;
      const detailGrid = document.createElement("div");
      detailGrid.className = "detail-grid";
      detailGrid.appendChild(createDetailItem("Stock inicial", formatInt(row.stock_inicial)));
      detailGrid.appendChild(createDetailItem("Recibidas", formatInt(row.recibidas)));
      detailGrid.appendChild(createDetailItem("Entregadas", formatInt(row.entregadas)));
      detailGrid.appendChild(
        createDetailItem("Días de reposición", formatInt(row.dias_reposicion))
      );
      detailGrid.appendChild(createDetailItem("Consumo diario", formatDec(row.consumoDiario)));
      detailGrid.appendChild(
        createDetailItem("Stock de seguridad (5d)", formatDec(row.stockSeguridad))
      );
      detailGrid.appendChild(createDetailItem("Punto de reorden", formatDec(row.puntoReorden)));
      detailTd.appendChild(detailGrid);
      detailTr.appendChild(detailTd);

      const tdDetail = document.createElement("td");
      tdDetail.setAttribute("data-label", "Detalle");
      tdDetail.className = "detail-cell";
      const detailBtn = document.createElement("button");
      detailBtn.type = "button";
      detailBtn.className = "btn-detail";
      detailBtn.textContent = "Ver detalle";
      detailBtn.setAttribute("aria-expanded", "false");
      detailBtn.addEventListener("click", () => {
        const isOpen = !detailTr.hidden;
        detailTr.hidden = isOpen;
        detailBtn.textContent = isOpen ? "Ver detalle" : "Ocultar";
        detailBtn.setAttribute("aria-expanded", String(!isOpen));
      });
      tdDetail.appendChild(detailBtn);
      tr.appendChild(tdDetail);

      resultsTbody.appendChild(tr);
      resultsTbody.appendChild(detailTr);
    });

    sumEntregadas.textContent = formatInt(totalEntregadas);
    sumStockActual.textContent = formatInt(totalStockActual);
    sumPedir.textContent = formatInt(totalPedir);
    sumUrgentes.textContent = formatInt(totalUrgentes);
    urgentSummaryCard.classList.toggle("has-urgent", totalUrgentes > 0);

    const branchLabel =
      selectedBranch === "__ALL__" ? "Todas las sucursales" : `Sucursal: ${selectedBranch}`;
    resultsSubtitle.textContent = `${branchLabel} · ${sorted.length} ${
      sorted.length === 1 ? "registro" : "registros"
    } ordenados por urgencia.`;

    resultsSection.hidden = false;
  }

  function handleCSVFile(file) {
    if (!file) {
      return;
    }

    csvFileName.textContent = file.name;
    hideFeedback(csvFeedback);
    hideFeedback(formError);
    hideFeedback(formSuccess);

    state.validRows = [];
    state.invalidRows = [];
    state.dirtySinceCalc = false;
    resetResultsDisplay();
    updateBranchSelector();
    updateStatusControls();
    renderInvalidRows();

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = String(event.target?.result ?? "");
      const parsed = parseCSVText(content);

      if (parsed.error) {
        showFeedback(csvFeedback, parsed.error, "error");
        return;
      }

      const nextValid = [];
      const nextInvalid = [];

      parsed.rows.forEach((rawRow) => {
        if (rawRow.cellCount !== rawRow.expectedCount) {
          nextInvalid.push({
            source: `CSV fila ${rawRow.lineNumber}`,
            rawText: rawRow.rawLine,
            errors: [
              `Cantidad de columnas incorrecta (esperadas ${rawRow.expectedCount}, encontradas ${rawRow.cellCount}).`,
            ],
          });
          return;
        }

        const result = validateRow(
          rawRow.values,
          `CSV fila ${rawRow.lineNumber}`,
          rawRow.rawLine
        );
        if (result.valid) {
          nextValid.push(result.data);
        } else {
          nextInvalid.push(result);
        }
      });

      state.validRows = nextValid;
      state.invalidRows = nextInvalid;
      state.dirtySinceCalc = nextValid.length > 0;

      resetResultsDisplay();
      updateBranchSelector();
      updateStatusControls();
      renderInvalidRows();

      if (nextValid.length === 0 && nextInvalid.length > 0) {
        showFeedback(
          csvFeedback,
          `Se procesó "${file.name}": 0 filas válidas y ${nextInvalid.length} filas inválidas. Revisa el listado de errores abajo.`,
          "error"
        );
      } else if (nextInvalid.length > 0) {
        showFeedback(
          csvFeedback,
          `Archivo "${file.name}" cargado: ${nextValid.length} filas válidas y ${nextInvalid.length} inválidas. Presiona "Calcular reposición".`,
          "warning"
        );
      } else {
        showFeedback(
          csvFeedback,
          `Archivo "${file.name}" cargado con ${nextValid.length} filas válidas. Presiona "Calcular reposición".`,
          "success"
        );
      }
    };

    reader.onerror = () => {
      showFeedback(csvFeedback, "No se pudo leer el archivo CSV seleccionado.", "error");
    };

    reader.readAsText(file, "UTF-8");
  }

  // Event listeners
  csvInput.addEventListener("change", (event) => {
    const file = event.target.files?.[0];
    handleCSVFile(file);
    csvInput.value = "";
  });

  ["dragenter", "dragover"].forEach((evtName) => {
    dropzone.addEventListener(evtName, (event) => {
      event.preventDefault();
      dropzone.classList.add("is-dragover");
    });
  });

  ["dragleave", "drop"].forEach((evtName) => {
    dropzone.addEventListener(evtName, (event) => {
      event.preventDefault();
      dropzone.classList.remove("is-dragover");
    });
  });

  dropzone.addEventListener("drop", (event) => {
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      handleCSVFile(file);
    }
  });

  manualForm.addEventListener("submit", (event) => {
    event.preventDefault();
    hideFeedback(formError);
    hideFeedback(formSuccess);

    const formData = new FormData(manualForm);
    const rawValues = {
      sucursal: formData.get("sucursal"),
      tipo_tarjeta: formData.get("tipo_tarjeta"),
      stock_inicial: formData.get("stock_inicial"),
      recibidas: formData.get("recibidas"),
      entregadas: formData.get("entregadas"),
      dias_reposicion: formData.get("dias_reposicion"),
    };

    const result = validateRow(rawValues, "Formulario manual");
    if (!result.valid) {
      showFeedback(formError, result.errors.join(" "), "error");
      return;
    }

    state.validRows.push(result.data);
    state.dirtySinceCalc = true;

    updateBranchSelector();
    updateStatusControls();

    manualForm.reset();
    document.getElementById("input-sucursal").focus();

    showFeedback(
      formSuccess,
      `Fila agregada (${result.data.sucursal} - ${result.data.tipo_tarjeta}). Presiona "Calcular reposición" para actualizar los resultados.`,
      "success"
    );
  });

  calculateBtn.addEventListener("click", () => {
    if (state.validRows.length === 0) {
      return;
    }

    state.calculatedRows = state.validRows.map(calculateRow);
    state.hasCalculated = true;
    state.dirtySinceCalc = false;

    updateStatusControls();
    renderResults();
  });

  branchFilter.addEventListener("change", () => {
    if (state.hasCalculated) {
      renderResults();
    }
  });

  clearBtn.addEventListener("click", () => {
    state.validRows = [];
    state.invalidRows = [];
    state.dirtySinceCalc = false;

    csvFileName.textContent = "Ningún archivo seleccionado";
    hideFeedback(csvFeedback);
    hideFeedback(formError);
    hideFeedback(formSuccess);
    manualForm.reset();

    resetResultsDisplay();
    updateBranchSelector();
    updateStatusControls();
    renderInvalidRows();
  });
})();
