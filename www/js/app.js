(function () {
  function bindEv(id, evt, fn) {
    const el = document.getElementById(id);
    if (el) el.addEventListener(evt, fn);
    return el;
  }

  function ensureTransitionCondButton() {
    let btn = document.getElementById("btnFsmTransitionCond");
    if (btn) return btn;
    const list = document.querySelector("#fsmPaneDiagram .toolbox-list") || document.querySelector("#fsmPaneDiagram .toolbox-grid");
    if (!list) return null;
    btn = document.createElement("button");
    btn.id = "btnFsmTransitionCond";
    btn.className = "tool-btn arrow-cond-btn";
    btn.disabled = true;
    btn.title = "Definir condição da seta selecionada";
    btn.innerHTML = '<span class="tool-ico">⚡</span>';
    const clearBtn = document.getElementById("btnFsmClearDiagram");
    if (clearBtn && clearBtn.parentNode === list) {
      list.insertBefore(btn, clearBtn);
    } else {
      list.appendChild(btn);
    }
    return btn;
  }

  function ensureSidebarSyncButtons() {
    const list = document.querySelector("#fsmPaneDiagram .toolbox-list");
    if (!list) return;
    const helpBtn = document.getElementById("btnFsmToolsHelp");

    if (!document.getElementById("btnFsmSyncFromCode")) {
      const bCode = document.createElement("button");
      bCode.id = "btnFsmSyncFromCode";
      bCode.className = "tool-btn sync-tool-btn";
      bCode.title = "Sincronizar do Código (Aba 3 → Diagrama)";
      bCode.innerHTML = '<span class="tool-ico tool-tag">&lt;/&gt;</span><span class="tool-micro">Código</span>';
      if (helpBtn && helpBtn.parentNode === list) list.insertBefore(bCode, helpBtn);
      else list.appendChild(bCode);
    }

    if (!document.getElementById("btnFsmSyncFromBlocks")) {
      const bBlocks = document.createElement("button");
      bBlocks.id = "btnFsmSyncFromBlocks";
      bBlocks.className = "tool-btn sync-tool-btn";
      bBlocks.title = "Sincronizar dos Blocos (Aba 2 → Diagrama)";
      bBlocks.innerHTML = '<span class="tool-ico">🧱</span><span class="tool-micro">Blocos</span>';
      if (helpBtn && helpBtn.parentNode === list) list.insertBefore(bBlocks, helpBtn);
      else list.appendChild(bBlocks);
    }
  }

  function setupCollapsiblePanel(panelId, btnId, storageKey, isPalette, reopenBtnId) {
    const panel = document.getElementById(panelId);
    const btn = document.getElementById(btnId);
    const reopenBtn = reopenBtnId ? document.getElementById(reopenBtnId) : null;
    if (!panel || !btn) return;

    function applyState(collapsed) {
      panel.classList.toggle("collapsed", collapsed);
      if (isPalette) {
        btn.textContent = collapsed ? "🎨 Cores ▸" : "🎨 Cores ▾";
      } else {
        if (reopenBtn) reopenBtn.classList.toggle("hidden", !collapsed);
      }
    }

    let savedCollapsed = false;
    try {
      savedCollapsed = localStorage.getItem(storageKey) === "1";
    } catch (e) {}
    applyState(savedCollapsed);

    function toggleTo(next) {
      applyState(next);
      try { localStorage.setItem(storageKey, next ? "1" : "0"); } catch (e) {}
    }

    btn.addEventListener("click", function () {
      toggleTo(!panel.classList.contains("collapsed"));
    });

    if (reopenBtn) {
      reopenBtn.addEventListener("pointerdown", function (ev) { ev.stopPropagation(); });
      reopenBtn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        toggleTo(false);
      });
    }
  }
  const STORAGE_KEY = "veriGame_completed_v1";
  const DRAFTS_STORAGE_KEY = "veriGame_drafts_v1";
  let completedSet = new Set();
  let draftsMap = {};
  try {
    const rawSaved = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("sdPaint98_completed_v1") || "[]";
    const saved = JSON.parse(rawSaved);
    if (Array.isArray(saved)) completedSet = new Set(saved);
  } catch (e) {}
  try {
    const rawDrafts = localStorage.getItem(DRAFTS_STORAGE_KEY) || "{}";
    const parsedDrafts = JSON.parse(rawDrafts);
    if (parsedDrafts && typeof parsedDrafts === "object") draftsMap = parsedDrafts;
  } catch (e) {}

  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(completedSet)));
    } catch (e) {}
  }

  function persistDrafts() {
    try {
      localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(draftsMap));
    } catch (e) {}
  }

  function hasNonEmptyDraft(levelId) {
    const d = draftsMap[levelId];
    if (!d) return false;
    if (d.type === "fsm") {
      const hasStates = d.diagram && Array.isArray(d.diagram.states) && d.diagram.states.length > 0;
      const hasTrans = d.diagram && Array.isArray(d.diagram.transitions) && d.diagram.transitions.length > 0;
      return !!(hasStates || hasTrans || d.codeManuallyEdited);
    }
    if (d.type === "jk") {
      const hasComps = d.circuit && Array.isArray(d.circuit.comps) && d.circuit.comps.length > 0;
      const hasWires = d.circuit && Array.isArray(d.circuit.wires) && d.circuit.wires.length > 0;
      return !!(hasComps || hasWires);
    }
    return false;
  }

  let dynamicMode = false;
  let activeLevelDef = null;
  let activeLevelInst = null;
  let verilogBlocks = [];
  let codeManuallyEdited = false;
  let isLoadingLevel = false;
  let lastDiagramStateMap = {};
  let lastFocusedInput = null;
  let blockUid = 1;

  function snapshotStateMap(statesArr) {
    const map = {};
    (statesArr || []).forEach(s => {
      if (s && s.id) map[s.id] = s.name;
    });
    return map;
  }

  function saveCurrentLevelDraft() {
    if (isLoadingLevel || !activeLevelDef || !activeLevelInst) return;
    const id = activeLevelDef.id;
    if (activeLevelDef.type === "fsm") {
      const diag = fsmCtrl.getData();
      const ed = document.getElementById("verilogCodeEditor");
      const codeStr = ed ? ed.value : compileBlocksToVerilog();
      const hasBlocksEdited = verilogBlocks.some(b => !!b.userEdited);
      const hasWork =
        (diag.states && diag.states.length > 0) ||
        (diag.transitions && diag.transitions.length > 0) ||
        codeManuallyEdited ||
        hasBlocksEdited;
      if (hasWork) {
        draftsMap[id] = {
          type: "fsm",
          params: JSON.parse(JSON.stringify(activeLevelInst.params || {})),
          diagram: JSON.parse(JSON.stringify(diag)),
          verilogBlocks: JSON.parse(JSON.stringify(verilogBlocks)),
          code: codeStr,
          codeManuallyEdited: codeManuallyEdited,
          updatedAt: Date.now()
        };
      } else {
        delete draftsMap[id];
      }
      persistDrafts();
    } else if (activeLevelDef.type === "jk") {
      const circ = jkCtrl.getData();
      const hasWork =
        (circ.comps && circ.comps.length > 0) ||
        (circ.wires && circ.wires.length > 0);
      if (hasWork) {
        draftsMap[id] = {
          type: "jk",
          params: JSON.parse(JSON.stringify(activeLevelInst.params || {})),
          circuit: JSON.parse(JSON.stringify(circ)),
          updatedAt: Date.now()
        };
      } else {
        delete draftsMap[id];
      }
      persistDrafts();
    }
  }

  document.addEventListener("focusin", function (ev) {
    if (ev.target && (ev.target.tagName === "INPUT" || ev.target.tagName === "TEXTAREA")) {
      lastFocusedInput = ev.target;
    }
  });

  function insertAtCursor(text) {
    if (!lastFocusedInput || !document.body.contains(lastFocusedInput)) return;
    const el = lastFocusedInput;
    const s = el.selectionStart || 0;
    const e = el.selectionEnd || 0;
    const val = el.value || "";
    el.value = val.slice(0, s) + text + val.slice(e);
    el.selectionStart = el.selectionEnd = s + text.length;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.focus();
  }

  // ==================== MODAL SYSTEM ====================
  const modalBackdrop = document.getElementById("modalBackdrop");
  const modalIcon = document.getElementById("modalIcon");
  const modalTitle = document.getElementById("modalTitle");
  const modalBody = document.getElementById("modalBody");
  const modalFooter = document.getElementById("modalFooter");
  const modalCloseBtn = document.getElementById("modalCloseBtn");

  function openModal(opts) {
    modalIcon.textContent = opts.icon || "🪟";
    modalTitle.textContent = opts.title || "VeriGame";
    modalBody.innerHTML = "";
    if (typeof opts.body === "string") modalBody.innerHTML = opts.body;
    else if (opts.body instanceof Node) modalBody.appendChild(opts.body);

    modalFooter.innerHTML = "";
    (opts.buttons || [{ label: "OK", onClick: closeModal }]).forEach(b => {
      const btn = document.createElement("button");
      btn.className = "win-btn " + (b.cls || "");
      btn.textContent = b.label;
      btn.addEventListener("click", function () {
        if (b.onClick) b.onClick();
      });
      modalFooter.appendChild(btn);
    });
    modalBackdrop.classList.remove("hidden");
  }

  function closeModal() {
    modalBackdrop.classList.add("hidden");
  }

  if (modalCloseBtn) modalCloseBtn.addEventListener("click", closeModal);
  if (modalBackdrop) modalBackdrop.addEventListener("click", function (ev) {
    if (ev.target === modalBackdrop) closeModal();
  });

  function escapeHtml(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  // ==================== CONTROLLERS ====================
  const fsmCtrl = window.FSMEngine.createController({
    viewport: document.getElementById("fsmViewport"),
    sheet: document.getElementById("fsmSheet"),
    svg: document.getElementById("fsmSvg"),
    nodesLayer: document.getElementById("fsmNodesLayer"),
    paletteEl: document.getElementById("fsmPalette"),
    onChange: function () {
      renderSyncRibbon();
      if (!isLoadingLevel) {
        syncDiagramToBlocks({ force: false, silent: true });
        saveCurrentLevelDraft();
      }
    },
    onStatus: function (msg) {
      document.getElementById("fsmStatus").textContent = msg;
    },
    onEditState: function (st, onDone) {
      const wrap = document.createElement("div");
      wrap.innerHTML = `
        <div class="form-row">
          <label>Nome do Estado (livre, ex.: ESPERA, VERDE):</label>
          <input id="edStName" class="v-input" value="${escapeHtml(st.name)}" />
        </div>
        <div class="form-row">
          <label>Saídas neste estado (ex.: S = 1, led_verde = 1):</label>
          <input id="edStOut" class="v-input" value="${escapeHtml(st.outputs || "")}" />
        </div>
        <label style="display:flex;align-items:center;gap:6px;font-weight:bold;">
          <input type="checkbox" id="edStInit" ${st.initial ? "checked" : ""} />
          Estado Inicial (Reset)
        </label>
      `;
      openModal({
        icon: "⭕",
        title: "Editar Bolha de Estado",
        body: wrap,
        buttons: [
          { label: "Cancelar", onClick: closeModal },
          {
            label: "Salvar",
            cls: "primary",
            onClick: function () {
              fsmCtrl.recordHistory();
              const rawName = (document.getElementById("edStName").value || "ESTADO").trim().replace(/[^A-Za-z0-9_]/g, "_");
              st.name = rawName || "ESTADO";
              st.outputs = document.getElementById("edStOut").value.trim();
              if (document.getElementById("edStInit").checked) {
                fsmCtrl.getData().states.forEach(s => { s.initial = (s.id === st.id); });
              } else {
                st.initial = false;
              }
              closeModal();
              onDone();
            }
          }
        ]
      });
    },
    onHistoryChange: function (canUndo, canRedo) {
      const u = document.getElementById("btnFsmUndo");
      const r = document.getElementById("btnFsmRedo");
      if (u) u.disabled = !canUndo;
      if (r) r.disabled = !canRedo;
    },
    onSelectionChange: function (selInfo) {
      const btnCond = document.getElementById("btnFsmTransitionCond");
      const hintEl = document.getElementById("fsmToolHint");
      if (!btnCond) return;
      if (selInfo) {
        btnCond.disabled = false;
        btnCond.classList.add("arrow-tool-ready");
        const arrowSym = selInfo.fromState.id === selInfo.toState.id ? "↻" : "→";
        if (hintEl) {
          hintEl.textContent = "Seta: " + selInfo.fromState.name + " " + arrowSym + " " + selInfo.toState.name + " • Toque em ⚡ Condição";
        }
      } else {
        btnCond.disabled = true;
        btnCond.classList.remove("arrow-tool-ready");
      }
    },
    onEditTransition: function (tr, allStates, onDone) {
      const sFrom = allStates.find(s => s.id === tr.from);
      const sTo = allStates.find(s => s.id === tr.to);
      const isSelf = sFrom && sTo && sFrom.id === sTo.id;
      const fromName = sFrom ? sFrom.name : "?";
      const toName = sTo ? sTo.name : "?";
      const toolkit = window.SDLevels && window.SDLevels.getDiagramToolkit
        ? window.SDLevels.getDiagramToolkit(activeLevelInst)
        : { exampleCond: "ex: entrada == 1", vars: [], values: [] };

      const wrap = document.createElement("div");
      wrap.style.display = "flex";
      wrap.style.flexDirection = "column";
      wrap.style.gap = "7px";

      // 1. Directional banner proving which arrow & direction this caixinha controls
      const banner = document.createElement("div");
      banner.className = "transition-dir-banner bevel-in";
      banner.innerHTML = `
        <span class="transition-dir-pill">${escapeHtml(fromName)}</span>
        <span class="transition-dir-arrow">${isSelf ? "↻" : "━━━▶"}</span>
        <span class="transition-dir-pill">${escapeHtml(toName)}</span>
        ${isSelf ? '<span style="font-size:10px;color:#555;">(Auto-laço)</span>' : ""}
      `;
      wrap.appendChild(banner);

      const desc = document.createElement("div");
      desc.style.fontSize = "11px";
      desc.innerHTML = isSelf
        ? "Defina o que faz permanecer em <strong>" + escapeHtml(fromName) + "</strong> (usado na avaliação do circuito):"
        : "Defina o causador que muda <strong>" + escapeHtml(fromName) + "</strong> para <strong>" + escapeHtml(toName) + "</strong> nesta direção (avaliado no testbench):";
      wrap.appendChild(desc);

      // 2. Expression display + live syntax check + undo/clear
      const exprSec = document.createElement("div");
      exprSec.className = "form-row";
      const exprLabel = document.createElement("label");
      exprLabel.textContent = "Expressão da Caixinha (" + toolkit.exampleCond + "):";
      const exprBar = document.createElement("div");
      exprBar.className = "cond-expr-bar";

      const inp = document.createElement("input");
      inp.id = "edTrCond";
      inp.className = "v-input";
      inp.style.flex = "1";
      inp.setAttribute("autocapitalize", "off");
      inp.setAttribute("autocorrect", "off");
      inp.setAttribute("spellcheck", "false");
      inp.placeholder = toolkit.exampleCond;
      inp.value = tr.isPlaceholder ? "" : (tr.cond || "");

      const btnBack = document.createElement("button");
      btnBack.className = "win-btn win-btn-sm";
      btnBack.title = "Apagar último termo";
      btnBack.textContent = "⌫";

      const btnClr = document.createElement("button");
      btnClr.className = "win-btn win-btn-sm danger";
      btnClr.title = "Limpar condição";
      btnClr.textContent = "🗑️";

      exprBar.appendChild(inp);
      exprBar.appendChild(btnBack);
      exprBar.appendChild(btnClr);

      const syntaxPill = document.createElement("div");
      syntaxPill.className = "cond-syntax-pill";

      function updateSyntaxStatus() {
        const val = inp.value.trim();
        if (!val) {
          syntaxPill.className = "cond-syntax-pill";
          syntaxPill.textContent = "Monte abaixo tocando nas variáveis e operadores (ex.: " + toolkit.exampleCond.replace(/^ex:\s*/i, "") + ")";
          return { ok: false };
        }
        const check = window.VerilogEngine.parseConditionExpr(val);
        if (check.ok) {
          syntaxPill.className = "cond-syntax-pill ok";
          syntaxPill.textContent = "✅ Condição válida — pronta para avaliação!";
        } else {
          syntaxPill.className = "cond-syntax-pill err";
          syntaxPill.textContent = "⚠️ " + check.error;
        }
        return check;
      }

      const tokenHistory = [];
      function appendPiece(piece, needsSpace) {
        const cur = inp.value;
        let toAdd = piece;
        if (needsSpace && cur.length > 0 && !/[\s(!~]$/.test(cur)) {
          toAdd = " " + piece;
        }
        tokenHistory.push(cur);
        inp.value = cur + toAdd;
        updateSyntaxStatus();
      }

      btnBack.addEventListener("click", function () {
        if (tokenHistory.length > 0) {
          inp.value = tokenHistory.pop();
        } else {
          inp.value = inp.value.trimEnd().replace(/(\S+|\s+)$/, "").trimEnd();
        }
        updateSyntaxStatus();
      });

      btnClr.addEventListener("click", function () {
        tokenHistory.push(inp.value);
        inp.value = "";
        updateSyntaxStatus();
      });

      inp.addEventListener("input", updateSyntaxStatus);

      exprSec.appendChild(exprLabel);
      exprSec.appendChild(exprBar);
      exprSec.appendChild(syntaxPill);
      wrap.appendChild(exprSec);

      // 3. Pre-created Phase Variables (already created from the enunciado)
      if (toolkit.vars && toolkit.vars.length > 0) {
        const varSec = document.createElement("div");
        varSec.className = "cond-popup-section";
        varSec.innerHTML = '<div class="cond-popup-section-title">📌 Variáveis da Fase (Enunciado)</div>';
        const varGrid = document.createElement("div");
        varGrid.className = "cond-btn-grid";
        toolkit.vars.forEach(v => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "cond-var-btn" + (v.kind === "aux" ? " aux" : "");
          b.innerHTML = '<span class="cond-var-name">' + escapeHtml(v.name) + '</span>' +
            (v.desc ? '<span class="cond-var-desc">' + escapeHtml(v.desc) + '</span>' : "");
          b.addEventListener("click", () => appendPiece(v.name, true));
          varGrid.appendChild(b);
        });
        varSec.appendChild(varGrid);
        wrap.appendChild(varSec);
      }

      // 4. Pre-created Phase Values / Constants
      if (toolkit.values && toolkit.values.length > 0) {
        const valSec = document.createElement("div");
        valSec.className = "cond-popup-section";
        valSec.innerHTML = '<div class="cond-popup-section-title">🔢 Valores e Limites da Fase</div>';
        const valGrid = document.createElement("div");
        valGrid.className = "cond-btn-grid";
        toolkit.values.forEach(item => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "cond-var-btn val";
          b.innerHTML = '<span class="cond-var-name">' + escapeHtml(item.val) + '</span>' +
            (item.desc ? '<span class="cond-var-desc">' + escapeHtml(item.desc) + '</span>' : "");
          b.addEventListener("click", () => appendPiece(item.val, true));
          valGrid.appendChild(b);
        });
        valSec.appendChild(valGrid);
        wrap.appendChild(valSec);
      }

      // 5. Exclusive Logical & Relational Operators (only visible inside this caixinha pop-up!)
      const opSec = document.createElement("div");
      opSec.className = "cond-popup-section";
      opSec.innerHTML = '<div class="cond-popup-section-title">⚙️ Operadores Lógicos e Relacionais (Ferramentas da Caixinha)</div>';
      const opGrid = document.createElement("div");
      opGrid.className = "cond-btn-grid";
      const opList = [
        { label: "==", insert: "== ", cls: "" },
        { label: "!=", insert: "!= ", cls: "" },
        { label: "<", insert: "< ", cls: "" },
        { label: "<=", insert: "<= ", cls: "" },
        { label: ">", insert: "> ", cls: "" },
        { label: ">=", insert: ">= ", cls: "" },
        { label: "&& (E)", insert: "&& ", cls: "logic" },
        { label: "|| (OU)", insert: "|| ", cls: "logic" },
        { label: "! (NÃO)", insert: "!", cls: "logic", noLeadSpace: false },
        { label: "~ (INV)", insert: "~", cls: "logic", noLeadSpace: false },
        { label: "&", insert: "& ", cls: "" },
        { label: "|", insert: "| ", cls: "" },
        { label: "(", insert: "(", cls: "" },
        { label: ")", insert: ")", cls: "", noSpace: true },
        { label: "%", insert: "% ", cls: "" },
        { label: "Sempre (1)", insert: "1", cls: "logic", replaceAll: true }
      ];
      opList.forEach(op => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "cond-op-btn " + (op.cls || "");
        b.textContent = op.label;
        b.addEventListener("click", function () {
          if (op.replaceAll) {
            tokenHistory.push(inp.value);
            inp.value = "1";
            updateSyntaxStatus();
          } else {
            appendPiece(op.insert, !op.noSpace);
          }
        });
        opGrid.appendChild(b);
      });
      opSec.appendChild(opGrid);
      wrap.appendChild(opSec);

      // 6. Rotation & Position organization tools for this caixinha
      const orgSec = document.createElement("div");
      orgSec.className = "cond-popup-section";
      orgSec.innerHTML = '<div class="cond-popup-section-title">📐 Organizar Caixinha na Folha (Rotação e Posição)</div>';
      const rotBar = document.createElement("div");
      rotBar.className = "cond-rot-bar";

      const angleLbl = document.createElement("span");
      angleLbl.style.cssText = "font-family:'Courier New',monospace;font-weight:bold;font-size:11px;";
      function refreshAngle() {
        angleLbl.textContent = "Ângulo: " + (tr.rotation || 0) + "°";
      }
      refreshAngle();

      function makeRotBtn(txt, fn) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "win-btn win-btn-sm";
        b.textContent = txt;
        b.addEventListener("click", function () {
          fsmCtrl.recordHistory();
          fn();
          refreshAngle();
          fsmCtrl.render();
        });
        return b;
      }

      const rotBtns = document.createElement("div");
      rotBtns.style.cssText = "display:flex;gap:3px;flex-wrap:wrap;";
      rotBtns.appendChild(makeRotBtn("⟲ -15°", () => { tr.rotation = ((tr.rotation || 0) - 15); if (tr.rotation < -180) tr.rotation += 360; }));
      rotBtns.appendChild(makeRotBtn("0°", () => { tr.rotation = 0; }));
      rotBtns.appendChild(makeRotBtn("⟳ +15°", () => { tr.rotation = ((tr.rotation || 0) + 15); if (tr.rotation > 180) tr.rotation -= 360; }));
      rotBtns.appendChild(makeRotBtn("90°", () => { tr.rotation = 90; }));
      rotBtns.appendChild(makeRotBtn("⌖ Centralizar", () => { tr.boxOffsetX = 0; tr.boxOffsetY = 0; tr.rotation = 0; }));

      rotBar.appendChild(angleLbl);
      rotBar.appendChild(rotBtns);
      orgSec.appendChild(rotBar);
      wrap.appendChild(orgSec);

      updateSyntaxStatus();

      openModal({
        icon: "⚡",
        title: "Caixinha da Seta (" + fromName + " → " + toName + ")",
        body: wrap,
        buttons: [
          { label: "Cancelar", onClick: closeModal },
          {
            label: "Salvar na Seta",
            cls: "primary",
            onClick: function () {
              const finalVal = inp.value.trim();
              if (!finalVal) {
                syntaxPill.className = "cond-syntax-pill err";
                syntaxPill.textContent = "⚠️ Defina uma condição antes de salvar!";
                return;
              }
              const check = window.VerilogEngine.parseConditionExpr(finalVal);
              if (!check.ok) {
                syntaxPill.className = "cond-syntax-pill err";
                syntaxPill.textContent = "⚠️ Corrija antes de salvar: " + check.error;
                return;
              }
              fsmCtrl.recordHistory();
              tr.cond = finalVal;
              tr.isPlaceholder = false;
              closeModal();
              onDone();
              document.getElementById("fsmStatus").textContent =
                "Caixinha definida em " + fromName + " → " + toName + ": " + tr.cond;
            }
          }
        ]
      });
    }
  });

  function openJkGateConfigModal(comp, onApply) {
    let selectedType = comp.type || "AND";
    let selectedInputs = selectedType === "NOT" ? 1 : (Number.isFinite(comp.numInputs) ? comp.numInputs : 2);

    const wrap = document.createElement("div");
    wrap.style.cssText = "display:flex;flex-direction:column;gap:10px;";

    const typeSec = document.createElement("div");
    typeSec.className = "cond-popup-section";
    typeSec.innerHTML = '<div class="cond-popup-section-title">🚪 Tipo de Porta Lógica</div>';
    const typeGrid = document.createElement("div");
    typeGrid.className = "gate-type-grid";
    const typeBtns = [];

    const countSec = document.createElement("div");
    countSec.className = "cond-popup-section";
    const countTitle = document.createElement("div");
    countTitle.className = "cond-popup-section-title";
    countTitle.textContent = "🔌 Número de Entradas (1 a 10)";
    const countGrid = document.createElement("div");
    countGrid.className = "gate-count-grid";
    const countNote = document.createElement("div");
    countNote.style.cssText = "font-size:11.5px;color:#505050;";
    const countBtns = [];

    function refreshSelectionUI() {
      typeBtns.forEach(item => {
        item.btn.classList.toggle("active", item.t === selectedType);
        item.btn.classList.toggle("primary", item.t === selectedType);
      });
      const isNot = selectedType === "NOT";
      if (isNot) selectedInputs = 1;
      countBtns.forEach(item => {
        item.btn.disabled = isNot && item.n !== 1;
        item.btn.classList.toggle("active", item.n === selectedInputs);
        item.btn.classList.toggle("primary", item.n === selectedInputs);
      });
      countNote.textContent = isNot
        ? "A porta NOT (inversor) possui sempre 1 entrada."
        : "Selecionado: " + selectedType + " com " + selectedInputs + (selectedInputs === 1 ? " entrada." : " entradas.");
    }

    window.JKEngine.LOGIC_GATE_TYPES.forEach(t => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "win-btn win-btn-sm";
      b.textContent = t;
      b.addEventListener("click", function () {
        const wasNot = selectedType === "NOT";
        selectedType = t;
        if (wasNot && t !== "NOT" && selectedInputs < 2) selectedInputs = 2;
        refreshSelectionUI();
      });
      typeBtns.push({ t, btn: b });
      typeGrid.appendChild(b);
    });
    typeSec.appendChild(typeGrid);
    wrap.appendChild(typeSec);

    for (let n = 1; n <= 10; n++) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "win-btn gate-count-btn";
      b.textContent = String(n);
      b.addEventListener("click", function () {
        if (selectedType === "NOT" && n !== 1) return;
        selectedInputs = n;
        refreshSelectionUI();
      });
      countBtns.push({ n, btn: b });
      countGrid.appendChild(b);
    }
    countSec.appendChild(countTitle);
    countSec.appendChild(countGrid);
    countSec.appendChild(countNote);
    wrap.appendChild(countSec);

    refreshSelectionUI();

    openModal({
      icon: "🚪",
      title: "Configurar Porta Lógica (" + (comp.label || comp.type) + ")",
      body: wrap,
      buttons: [
        { label: "Cancelar", onClick: closeModal },
        {
          label: "Aplicar",
          cls: "primary",
          onClick: function () {
            closeModal();
            onApply(selectedType, selectedInputs);
          }
        }
      ]
    });
  }

  function renderMiniWaveSvg(cfg, durationSec) {
    const gen = window.JKEngine.generateSignalSegments(cfg, durationSec);
    const segs = gen.segments;
    const w = 320;
    const h = 58;
    const padL = 8;
    const padR = 8;
    const usableW = w - padL - padR;
    const yHigh = 14;
    const yLow = 40;
    const pts = [];
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const x1 = padL + (s.start / durationSec) * usableW;
      const x2 = padL + (s.end / durationSec) * usableW;
      const y = s.val ? yHigh : yLow;
      if (i === 0) pts.push(x1.toFixed(1) + "," + y);
      else pts.push(x1.toFixed(1) + "," + y);
      pts.push(x2.toFixed(1) + "," + y);
    }
    let ticks = "";
    const step = durationSec <= 5 ? 1 : (durationSec <= 10 ? 2 : 5);
    for (let s = 0; s <= durationSec; s += step) {
      const tx = padL + (s / durationSec) * usableW;
      ticks += '<line x1="' + tx.toFixed(1) + '" y1="6" x2="' + tx.toFixed(1) + '" y2="44" stroke="rgba(255,255,255,0.16)" stroke-width="1"/>';
      ticks += '<text x="' + tx.toFixed(1) + '" y="55" text-anchor="middle" font-size="9" fill="#90d8ff">' + s + "s</text>";
    }
    return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '">' +
      ticks +
      '<polyline points="' + pts.join(" ") + '" fill="none" stroke="#00ff66" stroke-width="2.2"/>' +
      "</svg>";
  }

  function openJkSignalConfigModal(ent, initialCfg, onApply) {
    const draft = Object.assign({
      mode: "standard",
      freqHz: 1,
      durationSec: 10,
      intervalsText: "1-2, 4-5, 7-8",
      applyFreqInInterval: false
    }, initialCfg || {});

    const wrap = document.createElement("div");
    wrap.style.cssText = "display:flex;flex-direction:column;gap:9px;";

    // 1. Duration selector (5s, 10s, 30s)
    const durSec = document.createElement("div");
    durSec.className = "cond-popup-section";
    durSec.innerHTML = '<div class="cond-popup-section-title">⏱ Período Total da Simulação</div>';
    const durRow = document.createElement("div");
    durRow.style.cssText = "display:flex;gap:6px;";
    const durBtns = [];
    [5, 10, 30].forEach(d => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "win-btn";
      b.style.flex = "1";
      b.textContent = d + " segundos";
      b.addEventListener("click", function () {
        draft.durationSec = d;
        refreshUI();
      });
      durBtns.push({ d, btn: b });
      durRow.appendChild(b);
    });
    durSec.appendChild(durRow);
    wrap.appendChild(durSec);

    // 2. Mode selector: Pulso Padrão vs Pulso Específico
    const modeSec = document.createElement("div");
    modeSec.className = "cond-popup-section";
    modeSec.innerHTML = '<div class="cond-popup-section-title">〰️ Formato de Onda</div>';
    const modeTabs = document.createElement("div");
    modeTabs.className = "clock-mode-tabs";
    const btnStd = document.createElement("button");
    btnStd.type = "button";
    btnStd.className = "win-btn";
    btnStd.textContent = "Pulso Padrão (Hz)";
    const btnCust = document.createElement("button");
    btnCust.type = "button";
    btnCust.className = "win-btn";
    btnCust.textContent = "Pulso Específico";
    modeTabs.appendChild(btnStd);
    modeTabs.appendChild(btnCust);
    modeSec.appendChild(modeTabs);
    wrap.appendChild(modeSec);

    // 3. Frequency section
    const freqSec = document.createElement("div");
    freqSec.className = "cond-popup-section";
    freqSec.innerHTML = '<div class="cond-popup-section-title">📶 Frequência do Pulso (Hz)</div>';
    const freqRow = document.createElement("div");
    freqRow.style.cssText = "display:flex;gap:5px;align-items:center;flex-wrap:wrap;";
    const inpFreq = document.createElement("input");
    inpFreq.type = "number";
    inpFreq.step = "0.5";
    inpFreq.min = "0.1";
    inpFreq.max = "64";
    inpFreq.className = "v-input";
    inpFreq.style.width = "82px";
    inpFreq.value = String(draft.freqHz || 1);
    freqRow.appendChild(inpFreq);
    const hzLbl = document.createElement("span");
    hzLbl.style.fontWeight = "bold";
    hzLbl.textContent = "Hz";
    freqRow.appendChild(hzLbl);
    [0.5, 1, 2, 4, 5, 10].forEach(f => {
      const qb = document.createElement("button");
      qb.type = "button";
      qb.className = "win-btn win-btn-sm";
      qb.textContent = f + "Hz";
      qb.addEventListener("click", function () {
        draft.freqHz = f;
        inpFreq.value = String(f);
        refreshUI();
      });
      freqRow.appendChild(qb);
    });
    freqSec.appendChild(freqRow);
    wrap.appendChild(freqSec);

    // 4. Custom Intervals section (where pulse == 1)
    const custSec = document.createElement("div");
    custSec.className = "cond-popup-section";
    custSec.innerHTML = '<div class="cond-popup-section-title">🎯 Intervalos em que o Pulso é 1 (resto fica 0)</div>';

    const inpIntervals = document.createElement("input");
    inpIntervals.type = "text";
    inpIntervals.className = "v-input";
    inpIntervals.placeholder = "Ex.: 1-2, 4-5.5, 7-8";
    inpIntervals.value = draft.intervalsText || "";

    const builderRow = document.createElement("div");
    builderRow.className = "interval-builder-row";
    const inpStart = document.createElement("input");
    inpStart.type = "number";
    inpStart.step = "0.5";
    inpStart.min = "0";
    inpStart.placeholder = "Início (s)";
    inpStart.className = "v-input";
    inpStart.style.width = "84px";

    const inpEnd = document.createElement("input");
    inpEnd.type = "number";
    inpEnd.step = "0.5";
    inpEnd.min = "0";
    inpEnd.placeholder = "Fim (s)";
    inpEnd.className = "v-input";
    inpEnd.style.width = "84px";

    const btnAddIv = document.createElement("button");
    btnAddIv.type = "button";
    btnAddIv.className = "win-btn win-btn-sm primary";
    btnAddIv.textContent = "+ Adicionar";

    const btnClrIv = document.createElement("button");
    btnClrIv.type = "button";
    btnClrIv.className = "win-btn win-btn-sm danger";
    btnClrIv.textContent = "Limpar";

    builderRow.appendChild(inpStart);
    builderRow.appendChild(document.createTextNode("até"));
    builderRow.appendChild(inpEnd);
    builderRow.appendChild(btnAddIv);
    builderRow.appendChild(btnClrIv);

    const chkApplyFreqWrap = document.createElement("label");
    chkApplyFreqWrap.style.cssText = "display:flex;align-items:center;gap:6px;font-size:12px;font-weight:bold;margin-top:2px;";
    const chkApplyFreq = document.createElement("input");
    chkApplyFreq.type = "checkbox";
    chkApplyFreq.checked = !!draft.applyFreqInInterval;
    chkApplyFreqWrap.appendChild(chkApplyFreq);
    chkApplyFreqWrap.appendChild(document.createTextNode("Aplicar a frequência (Hz) dentro dos intervalos em 1"));

    const ivStatus = document.createElement("div");
    ivStatus.className = "cond-syntax-pill";

    custSec.appendChild(inpIntervals);
    custSec.appendChild(builderRow);
    custSec.appendChild(chkApplyFreqWrap);
    custSec.appendChild(ivStatus);
    wrap.appendChild(custSec);

    // 5. Live mini waveform preview
    const prevSec = document.createElement("div");
    prevSec.className = "cond-popup-section";
    prevSec.innerHTML = '<div class="cond-popup-section-title">👁️ Pré-visualização da Onda</div>';
    const prevBox = document.createElement("div");
    prevBox.className = "wave-preview-box";
    prevSec.appendChild(prevBox);
    wrap.appendChild(prevSec);

    function refreshUI() {
      durBtns.forEach(x => {
        x.btn.classList.toggle("active", x.d === draft.durationSec);
        x.btn.classList.toggle("primary", x.d === draft.durationSec);
      });
      const isCustom = draft.mode === "custom";
      btnStd.classList.toggle("active", !isCustom);
      btnStd.classList.toggle("primary", !isCustom);
      btnCust.classList.toggle("active", isCustom);
      btnCust.classList.toggle("primary", isCustom);

      custSec.classList.toggle("hidden", !isCustom);
      freqSec.classList.toggle("hidden", isCustom && !draft.applyFreqInInterval);

      if (isCustom) {
        const parsed = window.JKEngine.parseIntervals(draft.intervalsText, draft.durationSec);
        if (!parsed.ok) {
          ivStatus.className = "cond-syntax-pill err";
          ivStatus.textContent = "⚠️ " + parsed.error;
        } else if (parsed.intervals.length === 0) {
          ivStatus.className = "cond-syntax-pill";
          ivStatus.textContent = "Sinal em 0 durante todo o período (adicione intervalos acima).";
        } else {
          ivStatus.className = "cond-syntax-pill ok";
          ivStatus.textContent = "✅ Nível 1 em: " + parsed.intervals.map(iv => iv[0] + "s–" + iv[1] + "s").join(", ");
        }
      }
      prevBox.innerHTML = renderMiniWaveSvg(draft, draft.durationSec);
    }

    btnStd.addEventListener("click", () => { draft.mode = "standard"; refreshUI(); });
    btnCust.addEventListener("click", () => { draft.mode = "custom"; refreshUI(); });
    inpFreq.addEventListener("input", () => {
      const v = parseFloat(inpFreq.value);
      if (Number.isFinite(v) && v > 0) draft.freqHz = v;
      refreshUI();
    });
    inpIntervals.addEventListener("input", () => {
      draft.intervalsText = inpIntervals.value;
      refreshUI();
    });
    chkApplyFreq.addEventListener("change", () => {
      draft.applyFreqInInterval = chkApplyFreq.checked;
      refreshUI();
    });
    btnAddIv.addEventListener("click", () => {
      const a = parseFloat(inpStart.value);
      const b = parseFloat(inpEnd.value);
      if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) {
        ivStatus.className = "cond-syntax-pill err";
        ivStatus.textContent = "⚠️ Informe Início e Fim válidos (Fim > Início).";
        return;
      }
      const piece = a + "-" + b;
      draft.intervalsText = draft.intervalsText.trim() ? (draft.intervalsText.trim() + ", " + piece) : piece;
      inpIntervals.value = draft.intervalsText;
      inpStart.value = "";
      inpEnd.value = "";
      refreshUI();
    });
    btnClrIv.addEventListener("click", () => {
      draft.intervalsText = "";
      inpIntervals.value = "";
      refreshUI();
    });

    refreshUI();

    openModal({
      icon: "⏱",
      title: "Configurar Onda — " + (ent.label || ent.type),
      body: wrap,
      buttons: [
        { label: "Cancelar", onClick: closeModal },
        {
          label: "Salvar & Simular",
          cls: "primary",
          onClick: function () {
            if (draft.mode === "custom") {
              const p = window.JKEngine.parseIntervals(draft.intervalsText, draft.durationSec);
              if (!p.ok) {
                ivStatus.className = "cond-syntax-pill err";
                ivStatus.textContent = "⚠️ " + p.error;
                return;
              }
            }
            const fVal = parseFloat(inpFreq.value);
            if (Number.isFinite(fVal) && fVal > 0) draft.freqHz = Math.max(0.1, Math.min(100, fVal));
            closeModal();
            onApply(draft);
            syncJkDurationButtons();
            if (currentJkStep === "sim") renderJkSimulation();
          }
        }
      ]
    });
  }

  const jkCtrl = window.JKEngine.createWorkbenchController({
    viewport: document.getElementById("jkViewport"),
    sheet: document.getElementById("jkSheet"),
    svg: document.getElementById("jkSvg"),
    compLayer: document.getElementById("jkCompLayer"),
    onStatus: function (msg) {
      document.getElementById("jkStatus").textContent = msg;
    },
    onProbeUpdate: function (text) {
      document.getElementById("jkProbeReadout").textContent = text;
    },
    onChange: function () {
      if (!isLoadingLevel) saveCurrentLevelDraft();
    },
    onHistoryChange: function (canUndo, canRedo) {
      const u = document.getElementById("btnJkUndo");
      const r = document.getElementById("btnJkRedo");
      if (u) u.disabled = !canUndo;
      if (r) r.disabled = !canRedo;
    },
    onEditGate: openJkGateConfigModal,
    onEditSignal: openJkSignalConfigModal
  });

  // ==================== SCREENS, MENU & BACK NAVIGATION ====================
  const screenMenu = document.getElementById("screenMenu");
  const screenFsm = document.getElementById("screenFsm");
  const screenJk = document.getElementById("screenJk");

  const MAX_BACK_SEQUENCE = 3;
  let navStack = [{ screen: "menu" }];
  let currentMenuTab = "fsm";
  let currentFsmStep = "diagram";
  let currentJkStep = "bench";
  let jkWavePxPerSec = 56;
  let isRestoringNav = false;

  function isNativeCapacitor() {
    return !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === "function" && window.Capacitor.isNativePlatform());
  }

  function pushNavEntry(entry) {
    if (isRestoringNav) return;
    if (!entry || entry.screen === "menu") return;
    const top = navStack[navStack.length - 1];
    if (
      top &&
      top.screen === entry.screen &&
      top.step === entry.step
    ) {
      return;
    }
    if (navStack.length === 0 || navStack[0].screen !== "menu") {
      navStack.unshift({ screen: "menu" });
    }
    navStack.push(entry);
    // Keep only Menu (index 0) + the last 3 screen/tab interactions
    while (navStack.length > MAX_BACK_SEQUENCE + 1) {
      navStack.splice(1, 1);
    }
    if (!isNativeCapacitor()) {
      try {
        window.history.pushState({ sdNavDepth: navStack.length }, "");
      } catch (e) {}
    }
  }

  function applyMenuTab(target) {
    currentMenuTab = target;
    document.querySelectorAll("#menuTabs .win-tab").forEach(t => {
      t.classList.toggle("active", t.getAttribute("data-tab") === target);
    });
    const tFsm = document.getElementById("menuTabFsm");
    const tJk = document.getElementById("menuTabJk");
    const tCheat = document.getElementById("menuTabCheat");
    if (tFsm) tFsm.classList.toggle("hidden", target !== "fsm");
    if (tJk) tJk.classList.toggle("hidden", target !== "jk");
    if (tCheat) tCheat.classList.toggle("hidden", target !== "cheat");
  }

  function showScreen(name, skipHistory) {
    if (name === "menu") {
      saveCurrentLevelDraft();
    }
    screenMenu.classList.toggle("hidden", name !== "menu");
    screenFsm.classList.toggle("hidden", name !== "fsm");
    screenJk.classList.toggle("hidden", name !== "jk");
    if (name === "menu") {
      renderMenu();
      navStack = [{ screen: "menu" }];
    } else if (!skipHistory) {
      if (name === "fsm") {
        pushNavEntry({ screen: "fsm", step: currentFsmStep });
      } else if (name === "jk") {
        pushNavEntry({ screen: "jk", step: currentJkStep });
      }
    }
  }

  function exitApplication() {
    saveCurrentLevelDraft();
    closeModal();
    const capApp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    if (capApp && typeof capApp.exitApp === "function") {
      capApp.exitApp();
      return;
    }
    if (navigator.app && typeof navigator.app.exitApp === "function") {
      navigator.app.exitApp();
      return;
    }
    try { window.close(); } catch (e) {}
  }

  function showExitConfirmModal() {
    openModal({
      icon: "🚪",
      title: "Sair do VeriGame",
      body:
        "<p><strong>Deseja sair do aplicativo?</strong></p>" +
        '<p style="margin:4px 0 0 0;font-size:12.5px;color:#404040;">Seu progresso e o último diagrama feito já estão salvos automaticamente.</p>',
      buttons: [
        { label: "Continuar", cls: "primary", onClick: closeModal },
        { label: "Sair", cls: "danger", onClick: exitApplication }
      ]
    });
  }

  function handleBackNavigation() {
    if (modalBackdrop && !modalBackdrop.classList.contains("hidden")) {
      closeModal();
      return true;
    }

    const onMenu = screenMenu && !screenMenu.classList.contains("hidden");
    if (onMenu) {
      showExitConfirmModal();
      return true;
    }

    saveCurrentLevelDraft();

    if (navStack.length > 1) {
      navStack.pop();
      const prev = navStack[navStack.length - 1];
      isRestoringNav = true;
      try {
        if (!prev || prev.screen === "menu") {
          showScreen("menu", true);
        } else if (prev.screen === "fsm") {
          showScreen("fsm", true);
          switchFsmStep(prev.step || "diagram", true);
        } else if (prev.screen === "jk") {
          showScreen("jk", true);
          switchJkStep(prev.step || "bench", true);
        }
      } finally {
        isRestoringNav = false;
      }
      return true;
    }

    isRestoringNav = true;
    try {
      showScreen("menu", true);
    } finally {
      isRestoringNav = false;
    }
    return true;
  }

  function setupDeviceBackButton() {
    let lastBackTs = 0;
    function safeHandleBack() {
      const now = Date.now();
      if (now - lastBackTs < 150) return;
      lastBackTs = now;
      handleBackNavigation();
    }

    const capApp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    if (capApp && typeof capApp.addListener === "function") {
      try {
        capApp.addListener("backButton", function () {
          safeHandleBack();
        });
      } catch (e) {}
    }

    document.addEventListener("backbutton", function (ev) {
      if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
      safeHandleBack();
    });

    if (!isNativeCapacitor()) {
      window.addEventListener("popstate", function () {
        safeHandleBack();
      });
    }
  }

  function renderMenu() {
    const fsmList = document.getElementById("menuTabFsm");
    if (!window.SDLevels || !window.SDLevels.fsmLevels) {
      if (fsmList) {
        fsmList.innerHTML = '<div class="bevel-out" style="padding:10px;background:#ffd8d8;color:#800000;font-size:12px;"><strong>Erro:</strong> arquivo <code>www/js/levels.js</code> não foi carregado. Verifique se toda a pasta <code>www/js/</code> foi enviada ao GitHub.</div>';
      }
      return;
    }
    const all = window.SDLevels.getAllLevels();
    const doneCount = all.filter(l => completedSet.has(l.id)).length;
    document.getElementById("progressLabel").textContent = doneCount + " / " + all.length + " fases concluídas";
    document.getElementById("progressFill").style.width = Math.round((doneCount / all.length) * 100) + "%";

    if (fsmList) {
      fsmList.innerHTML = "";
      window.SDLevels.fsmLevels.forEach(lvl => {
        fsmList.appendChild(makeLevelCard(lvl));
      });
    }

    const jkList = document.getElementById("menuTabJk");
    jkList.innerHTML = "";
    window.SDLevels.jkLevels.forEach(lvl => {
      jkList.appendChild(makeLevelCard(lvl));
    });
  }

  function makeLevelCard(lvl) {
    const isDone = completedSet.has(lvl.id);
    const hasDraft = !isDone && hasNonEmptyDraft(lvl.id);
    const icon = isDone ? "✅" : (hasDraft ? "📝" : "⬜");
    const statusBadge = isDone
      ? '<span class="badge badge-done">Concluída</span>'
      : (hasDraft ? '<span class="badge badge-wip">Em andamento</span>' : "");
    const card = document.createElement("div");
    card.className = "level-card bevel-out";
    card.innerHTML = `
      <div class="level-card-info">
        <div class="level-card-title">${icon} ${escapeHtml(lvl.title)}</div>
        <div class="level-card-sub">
          <span class="badge ${lvl.type === "fsm" ? "badge-fsm" : "badge-jk"}">${escapeHtml(lvl.origin)}</span>
          <span class="badge">${escapeHtml(lvl.difficulty)}</span>
          ${statusBadge}
        </div>
      </div>
      <span class="level-card-arrow" aria-hidden="true">›</span>
    `;
    card.addEventListener("click", function () {
      openLevel(lvl, false);
    });
    return card;
  }

  document.querySelectorAll("#menuTabs .win-tab").forEach(tab => {
    tab.addEventListener("click", function () {
      applyMenuTab(tab.getAttribute("data-tab"));
    });
  });

  bindEv("chkDynamicMode", "change", function (ev) {
    dynamicMode = ev.target.checked;
  });

  bindEv("menuResetProgress", "click", function () {
    openModal({
      icon: "⚠️",
      title: "Resetar Progresso",
      body: "<p>Deseja apagar o histórico de fases concluídas e os diagramas salvos em andamento?</p>",
      buttons: [
        { label: "Cancelar", onClick: closeModal },
        {
          label: "Resetar Tudo",
          cls: "danger",
          onClick: function () {
            completedSet.clear();
            draftsMap = {};
            saveProgress();
            persistDrafts();
            closeModal();
            renderMenu();
          }
        }
      ]
    });
  });

  function showHelpModal() {
    openModal({
      icon: "🎨",
      title: "Como Jogar — VeriGame",
      body: `
        <p><strong>1. Fases de Máquinas de Estados (FSM):</strong></p>
        <p>• Na <strong>Aba 1 (Diagrama)</strong>, use ⭕ Estado e ➡️ Seta. Ao ligar uma seta, surge uma <strong>caixinha</strong> no meio dela com frase de exemplo. Você pode <strong>arrastar</strong> ou <strong>rotacionar</strong> (⟲/⟳) a caixinha para organizar e tocar em <strong>⚡ Condição da Seta</strong> (ou tocar novamente na caixinha) para abrir o pop-up com todas as <strong>variáveis da fase</strong> e <strong>operadores lógicos</strong>. As caixinhas são avaliadas no testbench!</p>
        <p>• Na <strong>Aba 2 (Verilog em Blocos)</strong>, clique em <strong>🔄 Puxar do Diagrama</strong> para trazer automaticamente seus nomes de estados para <code>localparam</code> e monte os blocos <code>always</code>. Você pode digitar livremente qualquer nome ou expressão!</p>
        <p>• Clique em <strong>▶ Validar</strong> para rodar o testbench real com detecção de ciclos, saídas proibidas e verificação de <code>&lt;=</code> em bloco sequencial.</p>
        <p><strong>2. Bancada Flip-Flop JK:</strong></p>
        <p>• Adicione FFs JK e portas pela barra esquerda estilo Paint, arraste e use <strong>🔌 Fio</strong> tocando pino de saída → pino de entrada.</p>
        <p>• Arraste o fundo para mover lateralmente e use Zoom (+/-) para circuitos de 6 bits.</p>
        <p style="margin-top:8px;padding-top:6px;border-top:1px solid #808080;"><strong>Autoria:</strong> rrss@cin.ufpe.br</p>
      `,
      buttons: [{ label: "Entendi!", cls: "primary", onClick: closeModal }]
    });
  }

  bindEv("btnMenuHelp", "click", showHelpModal);
  bindEv("menuAbout", "click", showHelpModal);

  // ==================== LEVEL LOADING ====================
  function openLevel(lvlDef, forceReroll) {
    saveCurrentLevelDraft();
    activeLevelDef = lvlDef;

    if (forceReroll) {
      delete draftsMap[lvlDef.id];
      persistDrafts();
    }

    const savedDraft = !forceReroll ? draftsMap[lvlDef.id] : null;
    const params = savedDraft && savedDraft.params
      ? JSON.parse(JSON.stringify(savedDraft.params))
      : ((dynamicMode || forceReroll) && lvlDef.randomize
          ? lvlDef.randomize()
          : Object.assign({}, lvlDef.defaultParams));
    activeLevelInst = lvlDef.build(params);

    if (lvlDef.type === "fsm") {
      document.getElementById("fsmTitle").textContent = lvlDef.title;
      document.getElementById("fsmOriginTag").textContent = lvlDef.origin + (dynamicMode ? " • 🎲 Modo Dinâmico" : "");
      document.getElementById("fsmPromptText").textContent = activeLevelInst.prompt;
      document.getElementById("btnFsmReroll").classList.toggle("hidden", !dynamicMode);
      document.getElementById("fsmEnunciadoBar").classList.remove("collapsed");
      document.getElementById("btnFsmTogglePrompt").textContent = "Recolher";

      isLoadingLevel = true;
      try {
        fsmCtrl.loadLevel(activeLevelInst, savedDraft ? savedDraft.diagram : null);
        lastDiagramStateMap = snapshotStateMap(fsmCtrl.getData().states);

        if (savedDraft && Array.isArray(savedDraft.verilogBlocks) && savedDraft.verilogBlocks.length > 0) {
          verilogBlocks = JSON.parse(JSON.stringify(savedDraft.verilogBlocks));
          codeManuallyEdited = !!savedDraft.codeManuallyEdited;
          renderVerilogBlocks();
          if (codeManuallyEdited && typeof savedDraft.code === "string") {
            document.getElementById("verilogCodeEditor").value = savedDraft.code;
          } else {
            syncDiagramToBlocks({ force: false, silent: true });
          }
        } else {
          initStarterVerilogBlocks(activeLevelInst);
          syncDiagramToBlocks({ force: false, silent: true });
        }
      } finally {
        isLoadingLevel = false;
      }

      switchFsmStep("diagram", true);
      navStack = [{ screen: "menu" }];
      showScreen("fsm");

      const restoredCount = fsmCtrl.getData().states.length;
      if (savedDraft && restoredCount > 0) {
        document.getElementById("fsmStatus").textContent =
          "Progresso salvo restaurado (" + restoredCount + " estados no diagrama).";
      } else {
        document.getElementById("fsmStatus").textContent = "Monte o Diagrama e os Blocos Verilog";
      }
    } else {
      document.getElementById("jkTitle").textContent = lvlDef.title;
      document.getElementById("jkOriginTag").textContent = lvlDef.origin + (dynamicMode ? " • 🎲 Modo Dinâmico" : "");
      document.getElementById("jkPromptText").textContent = activeLevelInst.prompt;
      document.getElementById("btnJkReroll").classList.toggle("hidden", !dynamicMode);
      document.getElementById("jkEnunciadoBar").classList.remove("collapsed");
      document.getElementById("btnJkTogglePrompt").textContent = "Recolher";

      const togBtn = document.getElementById("btnJkToggleInput");
      if (activeLevelInst.interactiveInput) {
        togBtn.classList.remove("hidden");
        const inDef = activeLevelInst.inputs.find(i => i.id === activeLevelInst.interactiveInput);
        togBtn.textContent = (inDef ? inDef.label.split(" ")[0] : "IN") + ": 0";
      } else {
        togBtn.classList.add("hidden");
      }

      switchJkStep("bench", true);
      navStack = [{ screen: "menu" }];
      showScreen("jk");
      isLoadingLevel = true;
      setTimeout(function () {
        try {
          jkCtrl.loadLevel(activeLevelInst, savedDraft ? savedDraft.circuit : null);
          syncJkDurationButtons();
        } finally {
          isLoadingLevel = false;
        }
      }, 20);
    }
  }

  function openNextLevel() {
    if (!activeLevelDef) return;
    const list = activeLevelDef.type === "fsm" ? window.SDLevels.fsmLevels : window.SDLevels.jkLevels;
    const idx = list.findIndex(l => l.id === activeLevelDef.id);
    if (idx >= 0 && idx + 1 < list.length) {
      openLevel(list[idx + 1], false);
    } else {
      showScreen("menu");
    }
  }

  // ==================== VERILOG BLOCK BUILDER & LIVE DIAGRAM SYNC ====================
  function formatStateOutputsVerilog(rawOut, inst) {
    const fallback = inst.outputs.map(o => o.name + " = 0;").join(" ");
    if (!rawOut || !rawOut.trim()) return fallback;
    const cleaned = rawOut.trim();
    // Split by comma or semicolon, or separate adjacent "VAR = EXPR" tokens
    const parts = cleaned
      .replace(/;/g, ",")
      .split(",")
      .map(p => p.trim())
      .filter(Boolean);
    const statements = [];
    parts.forEach(part => {
      // Handle space-separated assignments like "S=0 LD=1 LE=1"
      const multi = part.match(/[A-Za-z_]\w*\s*(?:<=|=)\s*[^\s,;]+/g);
      if (multi && multi.length > 1) {
        multi.forEach(m => statements.push(m.replace(/<=/g, "=") + ";"));
      } else {
        let st = part.replace(/<=/g, "=");
        if (!st.endsWith(";")) st += ";";
        statements.push(st);
      }
    });
    return statements.length > 0 ? statements.join(" ") : fallback;
  }

  function buildSeqBodyFromDiagram(ordered, transitions, inst) {
    const rstExpr = inst.reset
      ? (inst.resetActive === 0 ? "~" + inst.reset : inst.reset)
      : null;

    if (ordered.length === 0) {
      return rstExpr
        ? "if (" + rstExpr + ") begin\n    estado_atual <= 0;\n    contador <= 0;\nend else begin\n    // Adicione estados na Aba 1 (Diagrama)\nend"
        : "// Adicione estados na Aba 1 (Diagrama)";
    }

    const initName = ordered[0].name;
    const caseLines = ordered.map(s => {
      const outs = transitions.filter(t => t.from === s.id);
      const nonSelf = outs.filter(t => t.to !== s.id);
      const chosen = nonSelf.length > 0 ? nonSelf : outs;
      let bodyLines;
      if (chosen.length > 0) {
        bodyLines = chosen.map((t, idx) => {
          const target = ordered.find(x => x.id === t.to);
          const cTxt = (!t.isPlaceholder && t.cond && t.cond.trim()) ? t.cond.trim() : "/* defina caixinha */ 0";
          const kw = idx === 0 ? "if" : "else if";
          return "            " + kw + " (" + cTxt + ") estado_atual <= " + (target ? target.name : s.name) + ";";
        }).join("\n");
      } else {
        bodyLines = "            // transições de " + s.name;
      }
      return "        " + s.name + ": begin\n" + bodyLines + "\n        end";
    }).join("\n");

    return rstExpr
      ? "if (" + rstExpr + ") begin\n    estado_atual <= " + initName + ";\n    contador <= 0;\nend else begin\n    case (estado_atual)\n" + caseLines + "\n        default: estado_atual <= " + initName + ";\n    endcase\nend"
      : "case (estado_atual)\n" + caseLines + "\n    default: estado_atual <= " + initName + ";\nendcase";
  }

  function buildCombBodyFromDiagram(ordered, inst) {
    const defOut = inst.outputs.map(o => o.name + " = 0;").join(" ");
    if (ordered.length === 0) {
      return "case (estado_atual)\n    default: begin\n        " + defOut + "\n    end\nendcase";
    }
    const combLines = ordered.map(s => {
      const outExpr = formatStateOutputsVerilog(s.outputs, inst);
      return "    " + s.name + ": begin\n        " + outExpr + "\n    end";
    }).join("\n");
    return "case (estado_atual)\n" + combLines + "\n    default: begin\n        " + defOut + "\n    end\nendcase";
  }

  function escapeRegex(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function removeCaseBranch(codeText, stateName) {
    if (!codeText || !stateName) return codeText;
    let out = codeText;
    const esc = escapeRegex(stateName);
    // Remove multi-line `STATE: begin ... end` (balanced begin/end)
    const blockStartRe = new RegExp("(^|\\n)[ \\t]*" + esc + "[ \\t]*:[ \\t]*begin\\b", "g");
    let safety = 0;
    while (safety++ < 10) {
      blockStartRe.lastIndex = 0;
      const m = blockStartRe.exec(out);
      if (!m) break;
      const startIdx = m.index + (m[1] ? m[1].length : 0);
      let scan = m.index + m[0].length;
      let depth = 1;
      const tokRe = /\b(begin|end)\b/g;
      tokRe.lastIndex = scan;
      let endIdx = -1;
      let tm;
      while ((tm = tokRe.exec(out)) !== null) {
        if (tm[1] === "begin") depth++;
        else depth--;
        if (depth === 0) {
          endIdx = tm.index + tm[0].length;
          if (out[endIdx] === ";") endIdx++;
          if (out[endIdx] === "\n") endIdx++;
          break;
        }
      }
      if (endIdx !== -1) {
        out = out.slice(0, startIdx) + out.slice(endIdx);
      } else {
        break;
      }
    }
    // Remove single-line `STATE: ...;`
    const singleRe = new RegExp("(^|\\n)[ \\t]*" + esc + "[ \\t]*:[^\\n]*;?[ \\t]*(?=\\n|$)", "g");
    out = out.replace(singleRe, "$1");
    return out.replace(/\n{3,}/g, "\n\n");
  }

  function patchManualTextWithDelta(text, renames, deletedNames) {
    let out = text || "";
    renames.forEach(r => {
      if (r.oldName && r.newName && r.oldName !== r.newName) {
        const reWord = new RegExp("\\b" + escapeRegex(r.oldName) + "\\b", "g");
        out = out.replace(reWord, r.newName);
      }
    });
    deletedNames.forEach(delName => {
      out = removeCaseBranch(out, delName);
    });
    return out;
  }

  function patchManualFullCode(codeStr, ordered, renames, deletedNames) {
    let out = patchManualTextWithDelta(codeStr, renames, deletedNames);
    // Also keep localparam declaration synchronized with current states
    const lpRe = /([ \t]*localparam\s+)[\s\S]*?;/;
    if (lpRe.test(out)) {
      if (ordered.length > 0) {
        const bits = Math.max(1, Math.ceil(Math.log2(Math.max(2, ordered.length))));
        const itemsStr = ordered.map((s, idx) => s.name + " = " + bits + "'d" + idx).join(",\n               ");
        out = out.replace(lpRe, "    localparam " + itemsStr + ";");
      } else {
        out = out.replace(lpRe, "    // Nenhum estado definido no diagrama");
      }
    }
    return out;
  }

  function initStarterVerilogBlocks(inst) {
    codeManuallyEdited = false;
    const rstSens = inst.reset
      ? (inst.resetActive === 0 ? " or negedge " + inst.reset : " or posedge " + inst.reset)
      : "";
    verilogBlocks = [
      { id: "vb_" + (blockUid++), kind: "localparam", items: [], userEdited: false },
      { id: "vb_" + (blockUid++), kind: "reg", width: "[2:0]", name: "estado_atual", init: "0", userEdited: false },
      { id: "vb_" + (blockUid++), kind: "reg", width: "[31:0]", name: "contador", init: "0", userEdited: false },
      {
        id: "vb_" + (blockUid++),
        kind: "always_seq",
        sens: "posedge " + inst.clock + rstSens,
        body: buildSeqBodyFromDiagram([], [], inst),
        userEdited: false
      },
      {
        id: "vb_" + (blockUid++),
        kind: "always_comb",
        body: buildCombBodyFromDiagram([], inst),
        userEdited: false
      }
    ];
    renderVerilogBlocks();
    syncBlocksToCodeEditor();
  }

  function renderSyncRibbon() {
    const ribbon = document.getElementById("verilogSyncRibbon");
    if (!ribbon || !activeLevelInst) return;
    const dStates = fsmCtrl.getData().states;
    ribbon.innerHTML = "<strong>Toque para inserir:</strong> ";

    if (dStates.length === 0) {
      const span = document.createElement("span");
      span.style.color = "#800000";
      span.textContent = "(Desenhe estados na Aba 1 para puxar nomes)";
      ribbon.appendChild(span);
    } else {
      dStates.forEach(s => {
        const ch = document.createElement("span");
        ch.className = "chip chip-state";
        ch.textContent = s.name;
        ch.addEventListener("mousedown", e => e.preventDefault());
        ch.addEventListener("click", () => insertAtCursor(s.name));
        ribbon.appendChild(ch);
      });
    }

    activeLevelInst.inputs.forEach(inp => {
      const ch = document.createElement("span");
      ch.className = "chip chip-in";
      ch.textContent = inp.name;
      ch.addEventListener("mousedown", e => e.preventDefault());
      ch.addEventListener("click", () => insertAtCursor(inp.name));
      ribbon.appendChild(ch);
    });

    activeLevelInst.outputs.forEach(out => {
      const ch = document.createElement("span");
      ch.className = "chip chip-out";
      ch.textContent = out.name;
      ch.addEventListener("mousedown", e => e.preventDefault());
      ch.addEventListener("click", () => insertAtCursor(out.name));
      ribbon.appendChild(ch);
    });
  }

  function syncDiagramToBlocks(opts) {
    if (!activeLevelInst) return;
    const options = (opts && typeof opts === "object" && !(opts instanceof Event))
      ? opts
      : { force: true, silent: false };
    const force = !!options.force;
    const silent = !!options.silent;

    const diagData = fsmCtrl.getData();
    const dStates = diagData.states || [];
    const dTransitions = diagData.transitions || [];
    const ordered = dStates.slice().sort((a, b) => (b.initial ? 1 : 0) - (a.initial ? 1 : 0));

    // Compute exact renames and deletions since last sync
    const curStateMap = snapshotStateMap(dStates);
    const curNameSet = new Set(dStates.map(s => s.name));
    const renames = [];
    const deletedNames = [];
    Object.keys(lastDiagramStateMap).forEach(stId => {
      const oldName = lastDiagramStateMap[stId];
      if (curStateMap[stId]) {
        if (curStateMap[stId] !== oldName) {
          renames.push({ oldName: oldName, newName: curStateMap[stId] });
        }
      } else if (oldName && !curNameSet.has(oldName)) {
        deletedNames.push(oldName);
      }
    });
    lastDiagramStateMap = curStateMap;

    // 1. Always sync localparam with exact current states
    let lp = verilogBlocks.find(b => b.kind === "localparam");
    if (!lp) {
      lp = { id: "vb_" + (blockUid++), kind: "localparam", items: [], userEdited: false };
      verilogBlocks.unshift(lp);
    }
    const stateBits = Math.max(1, Math.ceil(Math.log2(Math.max(2, ordered.length))));
    lp.items = ordered.map((s, idx) => ({ name: s.name, val: stateBits + "'d" + idx }));
    if (force) lp.userEdited = false;

    // 2. Keep estado_atual reg width adequate if not manually changed
    const stateReg = verilogBlocks.find(b => b.kind === "reg" && b.name === "estado_atual");
    if (stateReg && (force || !stateReg.userEdited)) {
      stateReg.width = stateBits > 1 ? "[" + (stateBits - 1) + ":0]" : "";
      if (force) stateReg.userEdited = false;
    }

    // 3. Sync always_seq (full rebuild unless user manually customized it, in which case apply rename/delete delta)
    const seqBlk = verilogBlocks.find(b => b.kind === "always_seq");
    if (seqBlk) {
      if (force || !seqBlk.userEdited) {
        seqBlk.body = buildSeqBodyFromDiagram(ordered, dTransitions, activeLevelInst);
        seqBlk.userEdited = false;
      } else if (renames.length > 0 || deletedNames.length > 0) {
        seqBlk.body = patchManualTextWithDelta(seqBlk.body, renames, deletedNames);
      }
    }

    // 4. Sync always_comb (full rebuild unless user manually customized it, in which case apply rename/delete delta)
    const combBlk = verilogBlocks.find(b => b.kind === "always_comb");
    if (combBlk) {
      if (force || !combBlk.userEdited) {
        combBlk.body = buildCombBodyFromDiagram(ordered, activeLevelInst);
        combBlk.userEdited = false;
      } else if (renames.length > 0 || deletedNames.length > 0) {
        combBlk.body = patchManualTextWithDelta(combBlk.body, renames, deletedNames);
      }
    }

    renderVerilogBlocks();

    // 5. Sync Code tab (Aba 3)
    if (force) {
      codeManuallyEdited = false;
      syncBlocksToCodeEditor();
    } else if (!codeManuallyEdited) {
      syncBlocksToCodeEditor();
    } else if (renames.length > 0 || deletedNames.length > 0 || dStates.length === 0) {
      const ed = document.getElementById("verilogCodeEditor");
      if (ed) {
        ed.value = patchManualFullCode(ed.value, ordered, renames, deletedNames);
      }
    }

    if (!silent) {
      document.getElementById("fsmStatus").textContent =
        ordered.length > 0
          ? "Código e blocos sincronizados com os " + ordered.length + " estados do diagrama!"
          : "Diagrama sem estados — blocos e código atualizados.";
    }
  }

  function compileBlocksToVerilog() {
    if (!activeLevelInst) return "";
    const portLines = [];
    activeLevelInst.inputs.forEach(i => {
      portLines.push("    input " + (i.width > 1 ? "[" + (i.width - 1) + ":0] " : "") + i.name);
    });
    activeLevelInst.outputs.forEach(o => {
      portLines.push("    output reg " + (o.width > 1 ? "[" + (o.width - 1) + ":0] " : "") + o.name);
    });

    const lines = [];
    lines.push("module " + activeLevelInst.moduleName + " (");
    lines.push(portLines.join(",\n"));
    lines.push(");");

    verilogBlocks.forEach(b => {
      if (b.kind === "localparam") {
        const valid = (b.items || []).filter(it => it.name && it.name.trim());
        if (valid.length > 0) {
          lines.push("    localparam " + valid.map(it => it.name.trim() + " = " + (it.val || "0").trim()).join(",\n               ") + ";");
        }
      } else if (b.kind === "reg") {
        if (b.name && b.name.trim()) {
          const w = b.width && b.width.trim() ? b.width.trim() + " " : "";
          const init = b.init !== undefined && String(b.init).trim() !== "" ? " = " + String(b.init).trim() : "";
          lines.push("    reg " + w + b.name.trim() + init + ";");
        }
      } else if (b.kind === "wire") {
        if (b.name && b.name.trim()) {
          lines.push("    wire " + b.name.trim() + (b.expr && b.expr.trim() ? " = " + b.expr.trim() : "") + ";");
        }
      } else if (b.kind === "always_seq") {
        lines.push("");
        lines.push("    always @(" + (b.sens || "posedge " + activeLevelInst.clock).trim() + ") begin");
        (b.body || "").split("\n").forEach(l => lines.push("        " + l));
        lines.push("    end");
      } else if (b.kind === "always_comb") {
        lines.push("");
        lines.push("    always @(*) begin");
        (b.body || "").split("\n").forEach(l => lines.push("        " + l));
        lines.push("    end");
      }
    });

    lines.push("endmodule");
    return lines.join("\n");
  }

  function syncBlocksToCodeEditor() {
    document.getElementById("verilogCodeEditor").value = compileBlocksToVerilog();
  }

  function renderVerilogBlocks() {
    const container = document.getElementById("verilogBlocksContainer");
    container.innerHTML = "";

    verilogBlocks.forEach((b, idx) => {
      const card = document.createElement("div");
      const clsMap = {
        localparam: "v-localparam",
        reg: "v-reg",
        wire: "v-wire",
        always_seq: "v-always-seq",
        always_comb: "v-always-comb"
      };
      card.className = "v-block " + (clsMap[b.kind] || "v-raw");

      const header = document.createElement("div");
      header.className = "v-block-header";
      const titles = {
        localparam: "localparam (Estados)",
        reg: "reg (Registrador / Variável)",
        wire: "wire / assign",
        always_seq: "always Sequencial (use <=)",
        always_comb: "always Combinacional @(*) (use =)"
      };
      header.innerHTML = `<span>${titles[b.kind] || b.kind}</span>`;
      const actions = document.createElement("div");
      actions.style.display = "flex";
      actions.style.gap = "2px";

      const btnUp = document.createElement("button");
      btnUp.className = "win-btn win-btn-sm";
      btnUp.textContent = "▲";
      btnUp.addEventListener("click", () => {
        if (idx > 0) {
          const tmp = verilogBlocks[idx - 1];
          verilogBlocks[idx - 1] = b;
          verilogBlocks[idx] = tmp;
          codeManuallyEdited = false;
          renderVerilogBlocks();
          syncBlocksToCodeEditor();
        }
      });

      const btnDel = document.createElement("button");
      btnDel.className = "win-btn win-btn-sm danger";
      btnDel.textContent = "✕";
      btnDel.addEventListener("click", () => {
        verilogBlocks.splice(idx, 1);
        codeManuallyEdited = false;
        renderVerilogBlocks();
        syncBlocksToCodeEditor();
      });

      actions.appendChild(btnUp);
      actions.appendChild(btnDel);
      header.appendChild(actions);
      card.appendChild(header);

      if (b.kind === "localparam") {
        (b.items || []).forEach((it, itemIdx) => {
          const row = document.createElement("div");
          row.style.cssText = "display:flex;gap:4px;align-items:center;margin-bottom:3px;";
          const inpN = document.createElement("input");
          inpN.className = "v-input";
          inpN.style.flex = "2";
          inpN.value = it.name;
          inpN.placeholder = "NOME_ESTADO";
          inpN.addEventListener("input", () => { it.name = inpN.value; b.userEdited = true; codeManuallyEdited = false; syncBlocksToCodeEditor(); saveCurrentLevelDraft(); });

          const eq = document.createElement("span");
          eq.textContent = "=";

          const inpV = document.createElement("input");
          inpV.className = "v-input";
          inpV.style.width = "64px";
          inpV.value = it.val;
          inpV.addEventListener("input", () => { it.val = inpV.value; b.userEdited = true; codeManuallyEdited = false; syncBlocksToCodeEditor(); saveCurrentLevelDraft(); });

          const rm = document.createElement("button");
          rm.className = "win-btn win-btn-sm";
          rm.textContent = "-";
          rm.addEventListener("click", () => { b.items.splice(itemIdx, 1); codeManuallyEdited = false; renderVerilogBlocks(); syncBlocksToCodeEditor(); });

          row.appendChild(inpN);
          row.appendChild(eq);
          row.appendChild(inpV);
          row.appendChild(rm);
          card.appendChild(row);
        });
        const addIt = document.createElement("button");
        addIt.className = "win-btn win-btn-sm";
        addIt.textContent = "+ Estado";
        addIt.addEventListener("click", () => {
          b.items.push({ name: "ESTADO_" + b.items.length, val: String(b.items.length) });
          codeManuallyEdited = false;
          renderVerilogBlocks();
          syncBlocksToCodeEditor();
        });
        card.appendChild(addIt);
      } else if (b.kind === "reg") {
        const row = document.createElement("div");
        row.style.cssText = "display:flex;gap:4px;align-items:center;flex-wrap:wrap;";
        const inpW = document.createElement("input");
        inpW.className = "v-input";
        inpW.style.width = "64px";
        inpW.placeholder = "[31:0]";
        inpW.value = b.width || "";
        inpW.addEventListener("input", () => { b.width = inpW.value; b.userEdited = true; codeManuallyEdited = false; syncBlocksToCodeEditor(); saveCurrentLevelDraft(); });

        const inpN = document.createElement("input");
        inpN.className = "v-input";
        inpN.style.flex = "1";
        inpN.placeholder = "nome_reg";
        inpN.value = b.name || "";
        inpN.addEventListener("input", () => { b.name = inpN.value; b.userEdited = true; codeManuallyEdited = false; syncBlocksToCodeEditor(); saveCurrentLevelDraft(); });

        const inpI = document.createElement("input");
        inpI.className = "v-input";
        inpI.style.width = "60px";
        inpI.placeholder = "init";
        inpI.value = b.init !== undefined ? b.init : "";
        inpI.addEventListener("input", () => { b.init = inpI.value; b.userEdited = true; codeManuallyEdited = false; syncBlocksToCodeEditor(); saveCurrentLevelDraft(); });

        row.append("reg ", inpW, inpN, " = ", inpI);
        card.appendChild(row);
      } else if (b.kind === "wire") {
        const row = document.createElement("div");
        row.style.cssText = "display:flex;gap:4px;align-items:center;flex-wrap:wrap;";
        const inpN = document.createElement("input");
        inpN.className = "v-input";
        inpN.style.width = "110px";
        inpN.placeholder = "nome_wire";
        inpN.value = b.name || "";
        inpN.addEventListener("input", () => { b.name = inpN.value; b.userEdited = true; codeManuallyEdited = false; syncBlocksToCodeEditor(); saveCurrentLevelDraft(); });

        const inpE = document.createElement("input");
        inpE.className = "v-input";
        inpE.style.flex = "1";
        inpE.placeholder = "expressão lógica";
        inpE.value = b.expr || "";
        inpE.addEventListener("input", () => { b.expr = inpE.value; b.userEdited = true; codeManuallyEdited = false; syncBlocksToCodeEditor(); saveCurrentLevelDraft(); });

        row.append("wire ", inpN, " = ", inpE);
        card.appendChild(row);
      } else if (b.kind === "always_seq" || b.kind === "always_comb") {
        if (b.kind === "always_seq") {
          const sRow = document.createElement("div");
          sRow.style.cssText = "display:flex;gap:4px;align-items:center;margin-bottom:4px;";
          const inpS = document.createElement("input");
          inpS.className = "v-input";
          inpS.style.flex = "1";
          inpS.value = b.sens || "";
          inpS.addEventListener("input", () => { b.sens = inpS.value; b.userEdited = true; codeManuallyEdited = false; syncBlocksToCodeEditor(); saveCurrentLevelDraft(); });
          sRow.append("always @(", inpS, ") begin");
          card.appendChild(sRow);
        }

        const ta = document.createElement("textarea");
        ta.className = "v-textarea";
        ta.spellcheck = false;
        ta.value = b.body || "";
        ta.addEventListener("input", () => { b.body = ta.value; b.userEdited = true; codeManuallyEdited = false; syncBlocksToCodeEditor(); saveCurrentLevelDraft(); });
        card.appendChild(ta);

        const helpers = document.createElement("div");
        helpers.style.cssText = "display:flex;gap:3px;flex-wrap:wrap;margin-top:4px;";
        const snippets = b.kind === "always_seq"
          ? [
              { label: "+ if/else", txt: "\nif (cond) begin\n    \nend else begin\n    \nend" },
              { label: "+ case", txt: "\ncase (estado_atual)\n    default: estado_atual <= ;\nendcase" },
              { label: "+ var <= val;", txt: "\nvar <= 0;" }
            ]
          : [
              { label: "+ case", txt: "\ncase (estado_atual)\n    default: ;\nendcase" },
              { label: "+ out = 1;", txt: "\nout = 1;" },
              { label: "+ if/else", txt: "\nif (cond) out = 1;\nelse out = 0;" }
            ];
        snippets.forEach(sn => {
          const hb = document.createElement("button");
          hb.className = "win-btn win-btn-sm";
          hb.textContent = sn.label;
          hb.addEventListener("click", () => {
            ta.value += sn.txt;
            b.body = ta.value;
            b.userEdited = true;
            codeManuallyEdited = false;
            syncBlocksToCodeEditor();
            saveCurrentLevelDraft();
            ta.focus();
          });
          helpers.appendChild(hb);
        });
        card.appendChild(helpers);
      }

      container.appendChild(card);
    });
  }

  document.querySelectorAll("[data-add-vblock]").forEach(btn => {
    btn.addEventListener("click", function () {
      const kind = btn.getAttribute("data-add-vblock");
      if (kind === "localparam") {
        verilogBlocks.push({ id: "vb_" + (blockUid++), kind: "localparam", items: [{ name: "S0", val: "0" }] });
      } else if (kind === "reg") {
        verilogBlocks.push({ id: "vb_" + (blockUid++), kind: "reg", width: "[7:0]", name: "nova_var", init: "0" });
      } else if (kind === "wire") {
        verilogBlocks.push({ id: "vb_" + (blockUid++), kind: "wire", name: "sinal", expr: "0" });
      } else if (kind === "always_seq") {
        verilogBlocks.push({
          id: "vb_" + (blockUid++),
          kind: "always_seq",
          sens: "posedge " + (activeLevelInst ? activeLevelInst.clock : "clk"),
          body: ""
        });
      } else if (kind === "always_comb") {
        verilogBlocks.push({ id: "vb_" + (blockUid++), kind: "always_comb", body: "" });
      }
      codeManuallyEdited = false;
      renderVerilogBlocks();
      syncBlocksToCodeEditor();
    });
  });

  bindEv("btnSyncDiagramToBlocks", "click", function () {
    syncDiagramToBlocks({ force: true, silent: false });
    saveCurrentLevelDraft();
  });
  bindEv("btnSyncDiagramToCode", "click", function () {
    syncDiagramToBlocks({ force: true, silent: false });
    saveCurrentLevelDraft();
  });
  bindEv("btnRebuildCodeFromBlocks", "click", function () {
    codeManuallyEdited = false;
    syncBlocksToCodeEditor();
    saveCurrentLevelDraft();
    document.getElementById("fsmStatus").textContent = "Código regerado a partir dos blocos.";
  });
  bindEv("verilogCodeEditor", "input", function () {
    codeManuallyEdited = true;
    saveCurrentLevelDraft();
  });

  // ==================== FSM CONTROLS ====================
  function switchFsmStep(step, skipHistory) {
    currentFsmStep = step;
    document.querySelectorAll("#fsmStepTabs .win-tab").forEach(t => {
      t.classList.toggle("active", t.getAttribute("data-step") === step);
    });
    document.getElementById("fsmPaneDiagram").classList.toggle("hidden", step !== "diagram");
    document.getElementById("fsmPaneBlocks").classList.toggle("hidden", step !== "blocks");
    document.getElementById("fsmPaneCode").classList.toggle("hidden", step !== "code");
    if (step === "blocks") {
      renderSyncRibbon();
      if (!isLoadingLevel) syncDiagramToBlocks({ force: false, silent: true });
    }
    if (step === "code") {
      if (!isLoadingLevel) syncDiagramToBlocks({ force: false, silent: true });
    }
    if (!skipHistory) pushNavEntry({ screen: "fsm", step: step });
  }

  document.querySelectorAll("#fsmStepTabs .win-tab").forEach(t => {
    t.addEventListener("click", () => switchFsmStep(t.getAttribute("data-step")));
  });

  document.querySelectorAll("[data-fsm-tool]").forEach(btn => {
    btn.addEventListener("click", () => fsmCtrl.setTool(btn.getAttribute("data-fsm-tool")));
  });

  function renderToolsGuideModal(title, items) {
    const body = document.createElement("div");
    body.className = "tool-guide-list";
    items.forEach(item => {
      const row = document.createElement("div");
      row.className = "tool-guide-item";
      row.innerHTML =
        '<div class="tool-guide-badge">' + escapeHtml(item.icon) + '</div>' +
        '<div class="tool-guide-desc"><strong>' + escapeHtml(item.name) + '</strong>' + escapeHtml(item.desc) + '</div>';
      body.appendChild(row);
    });
    openModal({
      icon: "❓",
      title: title,
      body: body,
      buttons: [{ label: "Entendi!", cls: "primary", onClick: closeModal }]
    });
  }

  function showFsmToolsGuide() {
    renderToolsGuideModal("Guia dos Ícones — Diagrama FSM", [
      { icon: "◀ / ▶", name: "Recolher / Expandir Barra", desc: "Esconde totalmente a barra lateral para liberar a tela inteira ou traz os ícones de volta." },
      { icon: "↩ / ↪", name: "Voltar / Avançar (Desfazer e Refazer)", desc: "Reverte a última interação no Paint (↩) ou avança novamente para a ação que foi revertida (↪)." },
      { icon: "✋", name: "Mover e Selecionar", desc: "Arraste bolhas de estado, arraste a caixinha das setas ou arraste o fundo branco para mover a prancheta." },
      { icon: "⭕", name: "Adicionar Estado", desc: "Toque em qualquer ponto da folha branca para criar uma nova bolha de estado." },
      { icon: "➡️", name: "Conectar Seta", desc: "Toque no estado de origem e depois no estado de destino (ou no mesmo estado para criar auto-laço). Uma caixinha surge no meio da seta." },
      { icon: "✏️", name: "Editar Estado", desc: "Toque em uma bolha de estado para alterar o nome, saídas exibidas ou marcar como estado inicial." },
      { icon: "🚩", name: "Estado Inicial (Reset)", desc: "Define qual bolha é o estado inicial da máquina (mostra a seta vermelha RST)." },
      { icon: "🧽", name: "Apagar", desc: "Toque em qualquer estado, seta ou caixinha para remover da prancheta." },
      { icon: "⚡", name: "Condição da Seta (só ativa com seta selecionada)", desc: "Abre o pop-up com as variáveis da fase, limites e operadores lógicos para definir o que causa a mudança de estado naquela direção." },
      { icon: "⟲ ⟳ ⌖", name: "Rotacionar e Centralizar Caixinha", desc: "Ao selecionar uma seta, aparecem botões acima da caixinha para girar (-15° / +15°) ou voltar ao centro da seta." },
      { icon: "🗑️", name: "Limpar Prancheta", desc: "Remove todos os estados e setas do diagrama (pode ser desfeito com ↩)." },
      { icon: "</>", name: "Sincronizar do Código (Aba 3 → Diagrama)", desc: "Lê o código Verilog da Aba 3 e gera/atualiza automaticamente os estados, saídas e setas com condições no diagrama (pode desfazer com ↩)." },
      { icon: "🧱", name: "Sincronizar dos Blocos (Aba 2 → Diagrama)", desc: "Lê os blocos montados na Aba 2 e gera/atualiza automaticamente o diagrama na prancheta (pode desfazer com ↩)." }
    ]);
  }

  function showJkToolsGuide() {
    renderToolsGuideModal("Guia dos Ícones — Bancada JK", [
      { icon: "◀ / ▶", name: "Recolher / Expandir Barra", desc: "Esconde totalmente a barra lateral para liberar a folha inteira ou traz os ícones de volta." },
      { icon: "↩ / ↪", name: "Voltar / Avançar (Desfazer e Refazer)", desc: "Desfaz a última ação na bancada (↩) ou refaz a ação revertida (↪)." },
      { icon: "✋", name: "Mover e Configurar", desc: "Arraste peças pela folha. Toque sem arrastar numa Porta Lógica para escolher 1–10 entradas, ou no Clock/Entrada para configurar a onda." },
      { icon: "🔌", name: "Ligar Fio (Pino a Pino)", desc: "Toque em um pino de saída (amarelo) e depois em um pino de entrada (azul) para conectar." },
      { icon: "🧽", name: "Apagar", desc: "Toque em uma peça, em um fio ou em um pino para remover conexões." },
      { icon: "JK", name: "Flip-Flop JK Mestre-Escravo", desc: "Ativo na borda de descida (↓) do CLK. PRN e CLRN são ativos em 0 (nunca ligue ambos em 0!)." },
      { icon: "⏱", name: "Clock / Gerador de Pulso", desc: "Adiciona um gerador de onda configurável (Pulso Padrão em Hz ou Pulso Específico em 5s, 10s ou 30s). Você também pode tocar direto no CLK fixo da esquerda." },
      { icon: "AND / NAND", name: "Portas AND e NAND (1–10 entradas)", desc: "Começam com 2 entradas. Toque na porta já na tela para escolher de 1 a 10 entradas (NAND é usada no CLEAR/PRESET de contadores)." },
      { icon: "OR / NOR", name: "Portas OR e NOR (1–10 entradas)", desc: "Começam com 2 entradas; toque na porta na tela para ajustar de 1 a 10 entradas." },
      { icon: "XOR / XNOR", name: "Portas XOR e XNOR (1–10 entradas)", desc: "Operações de paridade ímpar (XOR) e par (XNOR); toque na porta na tela para ajustar 1–10 entradas." },
      { icon: "NOT", name: "Inversor NOT", desc: "Inverte o sinal lógico (0 → 1, 1 → 0) — útil em Shift Right (~DATA) e detectores de borda." },
      { icon: "📈", name: "Aba 2. Saída / Simulação", desc: "Roda o circuito por 5s, 10s ou 30s e mostra o gráfico Waveform + tabela passo a passo com o resultado em cada instante." },
      { icon: "⚡ / ⏚", name: "VCC (1) e GND (0)", desc: "Fontes extras de nível lógico 1 e 0 para ligar em J, K, PRN ou CLRN." }
    ]);
  }

  bindEv("btnFsmUndo", "click", () => fsmCtrl.undo());
  bindEv("btnFsmRedo", "click", () => fsmCtrl.redo());
  function applyExtractedDiagram(sourceLabel, codeText) {
    if (!activeLevelInst) return;
    if (!codeText || !codeText.trim()) {
      openModal({
        icon: "⚠️",
        title: "Nada para Sincronizar",
        body: "<p>A aba de <strong>" + escapeHtml(sourceLabel) + "</strong> está vazia. Preencha os estados/blocos antes de sincronizar para o diagrama.</p>",
        buttons: [{ label: "OK", cls: "primary", onClick: closeModal }]
      });
      return;
    }

    const res = window.VerilogEngine.extractDiagramFromVerilog(codeText, activeLevelInst, fsmCtrl.getData());
    if (!res.ok) {
      openModal({
        icon: "❌",
        title: "Não foi possível sincronizar (" + sourceLabel + ")",
        body: '<p style="color:#800000;">' + escapeHtml(res.error) + "</p>" +
              '<p style="font-size:12px;color:#404040;">Corrija o código/blocos e tente novamente.</p>',
        buttons: [{ label: "Entendi", cls: "primary", onClick: closeModal }]
      });
      return;
    }

    isLoadingLevel = true;
    try {
      fsmCtrl.setDiagramData(res.states, res.transitions, { recordHistory: true, silent: true });
      lastDiagramStateMap = snapshotStateMap(res.states);
    } finally {
      isLoadingLevel = false;
    }

    renderSyncRibbon();
    saveCurrentLevelDraft();
    document.getElementById("fsmStatus").textContent =
      "Diagrama sincronizado (" + sourceLabel + "): " + res.states.length + " estados e " + res.transitions.length + " setas.";
  }

  function syncDiagramFromCode() {
    const ed = document.getElementById("verilogCodeEditor");
    const codeText = ed ? ed.value : compileBlocksToVerilog();
    applyExtractedDiagram("Código", codeText);
  }

  function syncDiagramFromBlocks() {
    const codeText = compileBlocksToVerilog();
    if (!codeManuallyEdited) {
      const ed = document.getElementById("verilogCodeEditor");
      if (ed) ed.value = codeText;
    }
    applyExtractedDiagram("Blocos", codeText);
  }

  bindEv("btnFsmToolsHelp", "click", showFsmToolsGuide);
  ensureTransitionCondButton();
  ensureSidebarSyncButtons();
  bindEv("btnFsmSyncFromCode", "click", syncDiagramFromCode);
  bindEv("btnFsmSyncFromBlocks", "click", syncDiagramFromBlocks);
  bindEv("btnFsmTransitionCond", "click", function () {
    fsmCtrl.editSelectedTransition();
  });
  bindEv("btnFsmClearDiagram", "click", () => fsmCtrl.clearDiagram());
  bindEv("fsmZoomIn", "click", () => fsmCtrl.zoomIn());
  bindEv("fsmZoomOut", "click", () => fsmCtrl.zoomOut());
  bindEv("fsmZoomReset", "click", () => fsmCtrl.zoomReset());
  bindEv("btnFsmBack", "click", () => showScreen("menu"));
  bindEv("btnFsmReroll", "click", () => openLevel(activeLevelDef, true));
  bindEv("btnFsmTogglePrompt", "click", function () {
    const bar = document.getElementById("fsmEnunciadoBar");
    bar.classList.toggle("collapsed");
    this.textContent = bar.classList.contains("collapsed") ? "Expandir" : "Recolher";
  });
  bindEv("btnFsmHint", "click", function () {
    openModal({
      icon: "💡",
      title: "Dica da Fase",
      body: "<p>" + escapeHtml(activeLevelInst.hint) + "</p>",
      buttons: [{ label: "Fechar", cls: "primary", onClick: closeModal }]
    });
  });

  function showFsmSolutionModal() {
    const statesSummary = activeLevelInst.solutionDiagram.states
      .map(s => (s.initial ? "🚩 " : "• ") + s.name + (s.outputs ? " [" + s.outputs + "]" : ""))
      .join("\n");
    openModal({
      icon: "📖",
      title: "Solução de Referência — " + activeLevelDef.title,
      body: `
        <div><strong>Diagrama de Estados (Referência):</strong></div>
        <div class="code-preview bevel-in">${escapeHtml(statesSummary)}</div>
        <div><strong>Código Verilog (Referência):</strong></div>
        <div class="code-preview bevel-in">${escapeHtml(activeLevelInst.solutionCode)}</div>
      `,
      buttons: [
        { label: "Fechar", onClick: closeModal },
        {
          label: "Carregar na Prancheta",
          cls: "primary",
          onClick: function () {
            isLoadingLevel = true;
            try {
              fsmCtrl.loadSolution(true);
              lastDiagramStateMap = snapshotStateMap(fsmCtrl.getData().states);
              syncDiagramToBlocks({ force: true, silent: true });
              document.getElementById("verilogCodeEditor").value = activeLevelInst.solutionCode;
              codeManuallyEdited = true;
            } finally {
              isLoadingLevel = false;
            }
            saveCurrentLevelDraft();
            closeModal();
            switchFsmStep("code");
            document.getElementById("fsmStatus").textContent = "Solução carregada! Clique em ▶ Validar para ver o testbench passar.";
          }
        }
      ]
    });
  }

  bindEv("btnFsmSolution", "click", showFsmSolutionModal);

  bindEv("btnFsmValidate", "click", function () {
    const code = codeManuallyEdited
      ? document.getElementById("verilogCodeEditor").value
      : compileBlocksToVerilog();
    const res = window.VerilogEngine.runTestbench(code, fsmCtrl.getData(), activeLevelInst);
    showValidationModal(res, showFsmSolutionModal);
  });

  // ==================== JK CONTROLS & TIMED SIMULATION TAB ====================
  function syncJkDurationButtons() {
    const dur = jkCtrl.getDurationSec();
    document.querySelectorAll(".jk-dur-btn").forEach(btn => {
      const d = parseInt(btn.getAttribute("data-jk-dur"), 10);
      btn.classList.toggle("active", d === dur);
    });
    const sumEl = document.getElementById("jkSimSummary");
    if (sumEl) sumEl.textContent = jkCtrl.getClockSummary();
  }

  function switchJkStep(step, skipHistory) {
    currentJkStep = step;
    document.querySelectorAll("#jkStepTabs .win-tab").forEach(t => {
      t.classList.toggle("active", t.getAttribute("data-jk-step") === step);
    });
    const benchPane = document.getElementById("jkPaneBench");
    const simPane = document.getElementById("jkPaneSim");
    if (benchPane) benchPane.classList.toggle("hidden", step !== "bench");
    if (simPane) simPane.classList.toggle("hidden", step !== "sim");
    if (step === "sim") {
      syncJkDurationButtons();
      renderJkSimulation();
    }
    if (!skipHistory) pushNavEntry({ screen: "jk", step: step });
  }

  document.querySelectorAll("#jkStepTabs .win-tab").forEach(t => {
    t.addEventListener("click", () => switchJkStep(t.getAttribute("data-jk-step")));
  });

  function formatSec(t) {
    return Number(t).toFixed(2).replace(/\.00$/, "") + "s";
  }

  function renderJkSimulation() {
    const waveWrap = document.getElementById("jkWaveformWrap");
    const tableWrap = document.getElementById("jkSimTableWrap");
    const sumEl = document.getElementById("jkSimSummary");
    if (!waveWrap || !tableWrap) return;

    syncJkDurationButtons();
    const res = jkCtrl.runSimulation();
    if (!res.ok) {
      waveWrap.innerHTML = '<div style="padding:10px;color:#ff8080;font-weight:bold;">⚠️ Erro na simulação: ' + escapeHtml(res.error) + "</div>";
      tableWrap.innerHTML = "";
      return;
    }

    const dur = res.durationSec;
    const snaps = res.snapshots;
    const sigs = res.signalEntities;
    const probes = res.probes;

    if (sumEl) {
      sumEl.textContent = jkCtrl.getClockSummary() +
        " • " + snaps.length + " instantes" +
        (res.truncated ? " (truncado p/ desempenho)" : "");
    }

    // ---- 1. Build Waveform SVG ----
    const labelW = 82;
    const padR = 18;
    const headerH = 24;
    const rowH = 34;
    const traceW = Math.max(320, Math.round(dur * jkWavePxPerSec));
    const svgW = labelW + traceW + padR;

    const rows = [];
    sigs.forEach(s => {
      rows.push({
        kind: "sig",
        id: s.id,
        label: (s.label || s.type).split(" ")[0],
        color: s.type === "CLOCK" || s.id === "IN_CLK" ? "#ffd040" : "#60d0ff"
      });
    });
    probes.forEach(p => {
      rows.push({
        kind: "probe",
        id: p.id,
        label: p.label.split(" ")[0],
        color: "#00ff66"
      });
    });
    if (probes.length > 1) {
      rows.push({ kind: "bus", id: "__BUS__", label: "BUS", color: "#ff90d0" });
    }

    const svgH = headerH + rows.length * rowH + 10;
    const xOf = t => labelW + (t / dur) * traceW;

    let parts = [];
    // Vertical time grid lines
    const tickStep = dur <= 5 ? 0.5 : (dur <= 10 ? 1 : 2);
    for (let s = 0; s <= dur + 1e-6; s += tickStep) {
      const tx = xOf(Math.min(dur, s));
      const isMajor = Math.abs(s - Math.round(s)) < 1e-6;
      parts.push(
        '<line x1="' + tx.toFixed(1) + '" y1="' + headerH + '" x2="' + tx.toFixed(1) + '" y2="' + (svgH - 4) +
        '" stroke="' + (isMajor ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.09)") +
        '" stroke-dasharray="' + (isMajor ? "none" : "3 3") + '"/>'
      );
      if (isMajor || dur <= 5) {
        parts.push(
          '<text x="' + tx.toFixed(1) + '" y="15" text-anchor="middle" font-size="10" font-family="Courier New, monospace" fill="#b8e0ff">' +
          formatSec(Math.round(s * 100) / 100) + "</text>"
        );
      }
    }

    // Draw each row
    rows.forEach((row, rIdx) => {
      const yTop = headerH + rIdx * rowH;
      const yHigh = yTop + 7;
      const yLow = yTop + rowH - 7;
      const yMid = yTop + Math.round(rowH / 2);

      parts.push(
        '<line x1="0" y1="' + (yTop + rowH) + '" x2="' + svgW + '" y2="' + (yTop + rowH) + '" stroke="rgba(255,255,255,0.12)"/>'
      );
      parts.push(
        '<rect x="0" y="' + yTop + '" width="' + (labelW - 4) + '" height="' + rowH + '" fill="#182430"/>'
      );
      parts.push(
        '<text x="6" y="' + (yMid + 4) + '" font-size="11" font-weight="bold" font-family="Courier New, monospace" fill="' + row.color + '">' +
        escapeHtml(row.label) + "</text>"
      );

      if (row.kind === "bus") {
        // Draw bus hex/bin/dec blocks across intervals where bus value is constant
        let i = 0;
        while (i < snaps.length - 1) {
          const valBin = snaps[i].busBin;
          const valDec = snaps[i].busDec;
          const tStart = snaps[i].t;
          let j = i + 1;
          while (j < snaps.length - 1 && snaps[j].busBin === valBin) j++;
          const tEnd = snaps[j].t;
          const x1 = xOf(tStart);
          const x2 = xOf(tEnd);
          const bw = x2 - x1;
          if (bw > 1) {
            const cut = Math.min(4, bw / 3);
            const poly = [
              (x1 + cut).toFixed(1) + "," + yHigh,
              (x2 - cut).toFixed(1) + "," + yHigh,
              x2.toFixed(1) + "," + yMid,
              (x2 - cut).toFixed(1) + "," + yLow,
              (x1 + cut).toFixed(1) + "," + yLow,
              x1.toFixed(1) + "," + yMid
            ].join(" ");
            parts.push('<polygon points="' + poly + '" fill="rgba(255,144,208,0.16)" stroke="' + row.color + '" stroke-width="1.6"/>');
            if (bw >= 24) {
              const txt = bw >= 52 ? (valBin + "(" + valDec + ")") : String(valDec);
              parts.push(
                '<text x="' + ((x1 + x2) / 2).toFixed(1) + '" y="' + (yMid + 4) +
                '" text-anchor="middle" font-size="10" font-weight="bold" font-family="Courier New, monospace" fill="#ffffff">' +
                escapeHtml(txt) + "</text>"
              );
            }
          }
          i = j;
        }
      } else {
        const pts = [];
        for (let i = 0; i < snaps.length; i++) {
          const sn = snaps[i];
          const v = row.kind === "sig" ? (sn.signals[row.id] || 0) : (sn.probes[row.id] || 0);
          const x1 = xOf(sn.t);
          const x2 = i + 1 < snaps.length ? xOf(snaps[i + 1].t) : xOf(dur);
          const y = v ? yHigh : yLow;
          if (pts.length === 0) {
            pts.push(x1.toFixed(1) + "," + y);
          } else {
            pts.push(x1.toFixed(1) + "," + y);
          }
          if (x2 > x1) {
            pts.push(x2.toFixed(1) + "," + y);
          }
        }
        parts.push('<polyline points="' + pts.join(" ") + '" fill="none" stroke="' + row.color + '" stroke-width="2.1"/>');
      }
    });

    waveWrap.innerHTML =
      '<svg width="' + svgW + '" height="' + svgH + '" viewBox="0 0 ' + svgW + " " + svgH + '">' +
      parts.join("") +
      "</svg>";

    // ---- 2. Build Step-by-Step Table ----
    let thCols = "<th>t (s)</th><th>Evento</th>";
    sigs.forEach(s => { thCols += "<th>" + escapeHtml((s.label || s.type).split(" ")[0]) + "</th>"; });
    probes.forEach(p => { thCols += "<th>" + escapeHtml(p.label.split(" ")[0]) + "</th>"; });
    if (probes.length > 1) thCols += "<th>Saída (Bin / Dec)</th>";

    const maxRows = 300;
    const shownSnaps = snaps.slice(0, maxRows);
    let tbRows = "";
    shownSnaps.forEach(sn => {
      let tds = "<td>" + formatSec(sn.t) + "</td><td>" + escapeHtml(sn.note || "—") + "</td>";
      sigs.forEach(s => {
        const v = sn.signals[s.id] || 0;
        tds += '<td style="color:' + (v ? "#c00000" : "#0040a0") + ';font-weight:bold;">' + v + "</td>";
      });
      probes.forEach(p => {
        const v = sn.probes[p.id] || 0;
        tds += '<td style="color:' + (v ? "#007000" : "#444") + ';font-weight:bold;">' + v + "</td>";
      });
      if (probes.length > 1) {
        tds += "<td><strong>" + escapeHtml(sn.busBin) + "</strong> (" + sn.busDec + ")</td>";
      }
      tbRows += '<tr class="' + (sn.outChanged ? "row-changed" : "") + '">' + tds + "</tr>";
    });
    if (snaps.length > maxRows) {
      tbRows += '<tr><td colspan="' + (2 + sigs.length + probes.length + (probes.length > 1 ? 1 : 0)) +
        '">Mostrando os primeiros ' + maxRows + " de " + snaps.length + " instantes.</td></tr>";
    }

    tableWrap.innerHTML =
      '<table class="jk-sim-table"><thead><tr>' + thCols + "</tr></thead><tbody>" + tbRows + "</tbody></table>";
  }

  document.querySelectorAll(".jk-dur-btn").forEach(btn => {
    btn.addEventListener("click", function () {
      const d = parseInt(btn.getAttribute("data-jk-dur"), 10);
      jkCtrl.setDurationSec(d);
      syncJkDurationButtons();
      renderJkSimulation();
    });
  });

  bindEv("btnJkConfigClock", "click", () => jkCtrl.openPrimaryClockConfig());
  bindEv("btnJkRunSim", "click", renderJkSimulation);
  bindEv("btnJkWaveZoomIn", "click", function () {
    jkWavePxPerSec = Math.min(200, Math.round(jkWavePxPerSec * 1.35));
    renderJkSimulation();
  });
  bindEv("btnJkWaveZoomOut", "click", function () {
    jkWavePxPerSec = Math.max(18, Math.round(jkWavePxPerSec / 1.35));
    renderJkSimulation();
  });

  document.querySelectorAll("[data-jk-tool]").forEach(btn => {
    btn.addEventListener("click", () => jkCtrl.setTool(btn.getAttribute("data-jk-tool")));
  });

  bindEv("btnJkUndo", "click", () => jkCtrl.undo());
  bindEv("btnJkRedo", "click", () => jkCtrl.redo());
  bindEv("btnJkToolsHelp", "click", showJkToolsGuide);
  bindEv("btnJkClear", "click", () => jkCtrl.clearCircuit());
  bindEv("jkZoomIn", "click", () => jkCtrl.zoomIn());
  bindEv("jkZoomOut", "click", () => jkCtrl.zoomOut());
  bindEv("jkZoomReset", "click", () => jkCtrl.zoomReset());
  bindEv("btnJkPulse", "click", () => jkCtrl.pulseClock());
  bindEv("btnJkSimReset", "click", () => jkCtrl.resetSim());
  bindEv("btnJkToggleInput", "click", function () {
    const v = jkCtrl.toggleInteractiveInput();
    const inDef = activeLevelInst.inputs.find(i => i.id === activeLevelInst.interactiveInput);
    this.textContent = (inDef ? inDef.label.split(" ")[0] : "IN") + ": " + v;
  });
  bindEv("btnJkBack", "click", () => showScreen("menu"));
  bindEv("btnJkReroll", "click", () => openLevel(activeLevelDef, true));
  bindEv("btnJkTogglePrompt", "click", function () {
    const bar = document.getElementById("jkEnunciadoBar");
    bar.classList.toggle("collapsed");
    this.textContent = bar.classList.contains("collapsed") ? "Expandir" : "Recolher";
  });
  bindEv("btnJkHint", "click", function () {
    openModal({
      icon: "💡",
      title: "Dica da Bancada JK",
      body: "<p>" + escapeHtml(activeLevelInst.hint) + "</p>",
      buttons: [{ label: "Fechar", cls: "primary", onClick: closeModal }]
    });
  });

  function showJkSolutionModal() {
    const wiresText = activeLevelInst.solutionCircuit.wires
      .map(w => w.from + "  →  " + w.to)
      .join("\n");
    openModal({
      icon: "📖",
      title: "Solução de Referência — " + activeLevelDef.title,
      body: `
        <p>${escapeHtml(activeLevelInst.hint)}</p>
        <div><strong>Ligações pino a pino (${activeLevelInst.solutionCircuit.comps.length} peças, ${activeLevelInst.solutionCircuit.wires.length} fios):</strong></div>
        <div class="code-preview bevel-in">${escapeHtml(wiresText)}</div>
      `,
      buttons: [
        { label: "Fechar", onClick: closeModal },
        {
          label: "Montar Solução na Prancheta",
          cls: "primary",
          onClick: function () {
            jkCtrl.loadSolution();
            closeModal();
          }
        }
      ]
    });
  }

  bindEv("btnJkSolution", "click", showJkSolutionModal);

  bindEv("btnJkValidate", "click", function () {
    const res = jkCtrl.validate();
    showValidationModal(res, showJkSolutionModal);
  });

  // ==================== VALIDATION FEEDBACK MODAL ====================
  function showValidationModal(res, onShowSolution) {
    if (res.ok) {
      completedSet.add(activeLevelDef.id);
      saveProgress();
      openModal({
        icon: "✅",
        title: res.title || "Fase Concluída!",
        body: `
          <div class="alert-box">
            <div class="alert-icon">🏆</div>
            <div>
              <strong>Simulação 100% aprovada!</strong>
              <p style="margin-top:6px;white-space:pre-wrap;">${escapeHtml(res.details)}</p>
            </div>
          </div>
        `,
        buttons: [
          { label: "Revisar", onClick: closeModal },
          { label: "Menu", onClick: function () { closeModal(); showScreen("menu"); } },
          { label: "Próxima fase ▶", cls: "success", onClick: function () { closeModal(); openNextLevel(); } }
        ]
      });
    } else {
      openModal({
        icon: "❌",
        title: res.title || "Erro na Validação",
        body: `
          <div class="alert-box">
            <div class="alert-icon">⛔</div>
            <div>
              <strong>Seu circuito falhou no testbench:</strong>
              <p style="margin-top:6px;white-space:pre-wrap;color:#800000;">${escapeHtml(res.details)}</p>
            </div>
          </div>
        `,
        buttons: [
          { label: "Tentar de novo", cls: "primary", onClick: closeModal },
          { label: "Ver solução", onClick: function () { closeModal(); onShowSolution(); } },
          { label: "Próxima fase ▶", onClick: function () { closeModal(); openNextLevel(); } }
        ]
      });
    }
  }

  // Boot
  try {
    setupCollapsiblePanel("fsmToolbox", "btnToggleFsmToolbox", "veriGame_fsmToolbox_hidden_v2", false, "btnExpandFsmToolbox");
    setupCollapsiblePanel("jkToolbox", "btnToggleJkToolbox", "veriGame_jkToolbox_hidden_v2", false, "btnExpandJkToolbox");
    setupCollapsiblePanel("fsmPaletteBar", "btnToggleFsmPalette", "veriGame_fsmPalette_col", true);
    setupDeviceBackButton();
    window.addEventListener("pagehide", saveCurrentLevelDraft);
    window.addEventListener("beforeunload", saveCurrentLevelDraft);
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) saveCurrentLevelDraft();
    });
    renderMenu();
  } catch (err) {
    const box = document.getElementById("menuTabFsm");
    if (box) {
      box.innerHTML = '<div class="bevel-out" style="padding:10px;background:#ffd8d8;color:#800000;font-size:12px;"><strong>Erro ao iniciar menu:</strong> ' +
        escapeHtml(err && err.message ? err.message : String(err)) + '</div>';
    }
  }
})();
