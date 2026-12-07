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
  let completedSet = new Set();
  try {
    const rawSaved = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("sdPaint98_completed_v1") || "[]";
    const saved = JSON.parse(rawSaved);
    if (Array.isArray(saved)) completedSet = new Set(saved);
  } catch (e) {}

  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(completedSet)));
    } catch (e) {}
  }

  let dynamicMode = false;
  let activeLevelDef = null;
  let activeLevelInst = null;
  let verilogBlocks = [];
  let codeManuallyEdited = false;
  let lastFocusedInput = null;
  let blockUid = 1;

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
    onHistoryChange: function (canUndo, canRedo) {
      const u = document.getElementById("btnJkUndo");
      const r = document.getElementById("btnJkRedo");
      if (u) u.disabled = !canUndo;
      if (r) r.disabled = !canRedo;
    }
  });

  // ==================== SCREENS, MENU & BACK NAVIGATION ====================
  const screenMenu = document.getElementById("screenMenu");
  const screenFsm = document.getElementById("screenFsm");
  const screenJk = document.getElementById("screenJk");

  let navStack = [{ screen: "menu", menuTab: "fsm" }];
  let currentMenuTab = "fsm";
  let currentFsmStep = "diagram";
  let isRestoringNav = false;
  let lastBackExitTs = 0;

  function pushNavEntry(entry) {
    if (isRestoringNav) return;
    const top = navStack[navStack.length - 1];
    if (
      top &&
      top.screen === entry.screen &&
      top.step === entry.step &&
      top.menuTab === entry.menuTab
    ) {
      return;
    }
    navStack.push(entry);
    if (navStack.length > 30) navStack.shift();
    try {
      window.history.pushState({ sdNavDepth: navStack.length }, "");
    } catch (e) {}
  }

  function applyMenuTab(target, recordHistory) {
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
    if (recordHistory) pushNavEntry({ screen: "menu", menuTab: target });
  }

  function showScreen(name, skipHistory) {
    screenMenu.classList.toggle("hidden", name !== "menu");
    screenFsm.classList.toggle("hidden", name !== "fsm");
    screenJk.classList.toggle("hidden", name !== "jk");
    if (name === "menu") {
      renderMenu();
      if (!skipHistory) {
        navStack = [{ screen: "menu", menuTab: currentMenuTab }];
      }
    } else if (!skipHistory) {
      if (name === "fsm") {
        pushNavEntry({ screen: "fsm", step: currentFsmStep });
      } else if (name === "jk") {
        pushNavEntry({ screen: "jk" });
      }
    }
  }

  function handleBackNavigation() {
    if (modalBackdrop && !modalBackdrop.classList.contains("hidden")) {
      closeModal();
      return true;
    }

    if (navStack.length > 1) {
      navStack.pop();
      const prev = navStack[navStack.length - 1];
      isRestoringNav = true;
      try {
        if (prev.screen === "menu") {
          applyMenuTab(prev.menuTab || "fsm", false);
          showScreen("menu", true);
        } else if (prev.screen === "fsm") {
          showScreen("fsm", true);
          switchFsmStep(prev.step || "diagram", true);
        } else if (prev.screen === "jk") {
          showScreen("jk", true);
        }
      } finally {
        isRestoringNav = false;
      }
      return true;
    }

    const onNonMenu =
      (screenFsm && !screenFsm.classList.contains("hidden")) ||
      (screenJk && !screenJk.classList.contains("hidden"));
    if (onNonMenu) {
      isRestoringNav = true;
      try {
        showScreen("menu", true);
      } finally {
        isRestoringNav = false;
      }
      return true;
    }

    const capApp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    const now = Date.now();
    if (now - lastBackExitTs < 2000) {
      if (capApp && typeof capApp.exitApp === "function") {
        capApp.exitApp();
      }
      return false;
    }
    lastBackExitTs = now;
    const statusEl = screenMenu ? screenMenu.querySelector(".status-text") : null;
    if (statusEl) {
      const oldTxt = statusEl.textContent;
      statusEl.textContent = "Toque em Voltar novamente para sair do app";
      setTimeout(function () {
        if (statusEl.textContent === "Toque em Voltar novamente para sair do app") {
          statusEl.textContent = oldTxt;
        }
      }, 2000);
    }
    return true;
  }

  function setupDeviceBackButton() {
    let lastBackTs = 0;
    function safeHandleBack() {
      const now = Date.now();
      if (now - lastBackTs < 120) return;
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

    window.addEventListener("popstate", function () {
      safeHandleBack();
    });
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
    const card = document.createElement("div");
    card.className = "level-card bevel-out";
    card.innerHTML = `
      <div class="level-card-info">
        <div class="level-card-title">${isDone ? "✅" : "⬜"} ${escapeHtml(lvl.title)}</div>
        <div class="level-card-sub">
          <span class="badge ${lvl.type === "fsm" ? "badge-fsm" : "badge-jk"}">${escapeHtml(lvl.origin)}</span>
          <span class="badge">${escapeHtml(lvl.difficulty)}</span>
          ${isDone ? '<span class="badge badge-done">Concluída</span>' : ""}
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
      applyMenuTab(tab.getAttribute("data-tab"), true);
    });
  });

  bindEv("chkDynamicMode", "change", function (ev) {
    dynamicMode = ev.target.checked;
  });

  bindEv("menuResetProgress", "click", function () {
    openModal({
      icon: "⚠️",
      title: "Resetar Progresso",
      body: "<p>Deseja apagar o histórico de fases concluídas?</p>",
      buttons: [
        { label: "Cancelar", onClick: closeModal },
        {
          label: "Resetar",
          cls: "danger",
          onClick: function () {
            completedSet.clear();
            saveProgress();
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
      `,
      buttons: [{ label: "Entendi!", cls: "primary", onClick: closeModal }]
    });
  }

  bindEv("btnMenuHelp", "click", showHelpModal);
  bindEv("menuAbout", "click", showHelpModal);

  // ==================== LEVEL LOADING ====================
  function openLevel(lvlDef, forceReroll) {
    activeLevelDef = lvlDef;
    const params = (dynamicMode || forceReroll) && lvlDef.randomize
      ? lvlDef.randomize()
      : Object.assign({}, lvlDef.defaultParams);
    activeLevelInst = lvlDef.build(params);

    if (lvlDef.type === "fsm") {
      document.getElementById("fsmTitle").textContent = lvlDef.title;
      document.getElementById("fsmOriginTag").textContent = lvlDef.origin + (dynamicMode ? " • 🎲 Modo Dinâmico" : "");
      document.getElementById("fsmPromptText").textContent = activeLevelInst.prompt;
      document.getElementById("btnFsmReroll").classList.toggle("hidden", !dynamicMode);
      document.getElementById("fsmEnunciadoBar").classList.remove("collapsed");
      document.getElementById("btnFsmTogglePrompt").textContent = "Recolher";

      fsmCtrl.loadLevel(activeLevelInst);
      initStarterVerilogBlocks(activeLevelInst);
      switchFsmStep("diagram", true);
      showScreen("fsm");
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

      showScreen("jk");
      setTimeout(function () { jkCtrl.loadLevel(activeLevelInst); }, 20);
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

  // ==================== VERILOG BLOCK BUILDER ====================
  function initStarterVerilogBlocks(inst) {
    codeManuallyEdited = false;
    const rstSens = inst.reset
      ? (inst.resetActive === 0 ? " or negedge " + inst.reset : " or posedge " + inst.reset)
      : "";
    verilogBlocks = [
      { id: "vb_" + (blockUid++), kind: "localparam", items: [{ name: "ESTADO_0", val: "0" }, { name: "ESTADO_1", val: "1" }] },
      { id: "vb_" + (blockUid++), kind: "reg", width: "[2:0]", name: "estado_atual", init: "0" },
      { id: "vb_" + (blockUid++), kind: "reg", width: "[31:0]", name: "contador", init: "0" },
      {
        id: "vb_" + (blockUid++),
        kind: "always_seq",
        sens: "posedge " + inst.clock + rstSens,
        body: inst.reset
          ? "if (" + (inst.resetActive === 0 ? "~" + inst.reset : inst.reset) + ") begin\n    estado_atual <= ESTADO_0;\n    contador <= 0;\nend else begin\n    case (estado_atual)\n        ESTADO_0: begin\n            \n        end\n        default: estado_atual <= ESTADO_0;\n    endcase\nend"
          : "case (estado_atual)\n    ESTADO_0: begin\n        \n    end\n    default: estado_atual <= ESTADO_0;\nendcase"
      },
      {
        id: "vb_" + (blockUid++),
        kind: "always_comb",
        body: "case (estado_atual)\n    ESTADO_0: begin\n        " +
          inst.outputs.map(o => o.name + " = 0;").join(" ") +
          "\n    end\n    default: begin\n        " +
          inst.outputs.map(o => o.name + " = 0;").join(" ") +
          "\n    end\nendcase"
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

  function syncDiagramToBlocks() {
    const dStates = fsmCtrl.getData().states;
    if (dStates.length === 0) {
      document.getElementById("fsmStatus").textContent = "Crie estados na Aba 1 antes de sincronizar!";
      return;
    }
    let lp = verilogBlocks.find(b => b.kind === "localparam");
    if (!lp) {
      lp = { id: "vb_" + (blockUid++), kind: "localparam", items: [] };
      verilogBlocks.unshift(lp);
    }
    const ordered = dStates.slice().sort((a, b) => (b.initial ? 1 : 0) - (a.initial ? 1 : 0));
    lp.items = ordered.map((s, idx) => ({ name: s.name, val: String(idx) }));

    // Also update empty/template case branches if user wants
    const initName = ordered[0].name;
    const seqBlk = verilogBlocks.find(b => b.kind === "always_seq");
    if (seqBlk && seqBlk.body.includes("ESTADO_0")) {
      const caseLines = ordered.map(s => {
        const outs = fsmCtrl.getData().transitions.filter(t => t.from === s.id);
        const bodyLines = outs.length > 0
          ? outs.map(t => {
              const target = dStates.find(x => x.id === t.to);
              const cTxt = (!t.isPlaceholder && t.cond && t.cond.trim()) ? t.cond.trim() : "/* defina caixinha */ 0";
              return "            if (" + cTxt + ") estado_atual <= " + (target ? target.name : s.name) + ";";
            }).join("\n")
          : "            // transições de " + s.name;
        return "        " + s.name + ": begin\n" + bodyLines + "\n        end";
      }).join("\n");
      seqBlk.body = activeLevelInst.reset
        ? "if (" + (activeLevelInst.resetActive === 0 ? "~" + activeLevelInst.reset : activeLevelInst.reset) + ") begin\n    estado_atual <= " + initName + ";\n    contador <= 0;\nend else begin\n    case (estado_atual)\n" + caseLines + "\n        default: estado_atual <= " + initName + ";\n    endcase\nend"
        : "case (estado_atual)\n" + caseLines + "\n    default: estado_atual <= " + initName + ";\nendcase";
    }

    const combBlk = verilogBlocks.find(b => b.kind === "always_comb");
    if (combBlk && combBlk.body.includes("ESTADO_0")) {
      const combLines = ordered.map(s => {
        const outExpr = s.outputs ? s.outputs.replace(/,\s*/g, "; ") + ";" : activeLevelInst.outputs.map(o => o.name + " = 0;").join(" ");
        return "    " + s.name + ": begin\n        " + outExpr + "\n    end";
      }).join("\n");
      combBlk.body = "case (estado_atual)\n" + combLines + "\n    default: begin\n        " +
        activeLevelInst.outputs.map(o => o.name + " = 0;").join(" ") + "\n    end\nendcase";
    }

    codeManuallyEdited = false;
    renderVerilogBlocks();
    syncBlocksToCodeEditor();
    document.getElementById("fsmStatus").textContent = "Estados do diagrama sincronizados nos blocos Verilog!";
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
          inpN.addEventListener("input", () => { it.name = inpN.value; codeManuallyEdited = false; syncBlocksToCodeEditor(); });

          const eq = document.createElement("span");
          eq.textContent = "=";

          const inpV = document.createElement("input");
          inpV.className = "v-input";
          inpV.style.width = "64px";
          inpV.value = it.val;
          inpV.addEventListener("input", () => { it.val = inpV.value; codeManuallyEdited = false; syncBlocksToCodeEditor(); });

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
        inpW.addEventListener("input", () => { b.width = inpW.value; codeManuallyEdited = false; syncBlocksToCodeEditor(); });

        const inpN = document.createElement("input");
        inpN.className = "v-input";
        inpN.style.flex = "1";
        inpN.placeholder = "nome_reg";
        inpN.value = b.name || "";
        inpN.addEventListener("input", () => { b.name = inpN.value; codeManuallyEdited = false; syncBlocksToCodeEditor(); });

        const inpI = document.createElement("input");
        inpI.className = "v-input";
        inpI.style.width = "60px";
        inpI.placeholder = "init";
        inpI.value = b.init !== undefined ? b.init : "";
        inpI.addEventListener("input", () => { b.init = inpI.value; codeManuallyEdited = false; syncBlocksToCodeEditor(); });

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
        inpN.addEventListener("input", () => { b.name = inpN.value; codeManuallyEdited = false; syncBlocksToCodeEditor(); });

        const inpE = document.createElement("input");
        inpE.className = "v-input";
        inpE.style.flex = "1";
        inpE.placeholder = "expressão lógica";
        inpE.value = b.expr || "";
        inpE.addEventListener("input", () => { b.expr = inpE.value; codeManuallyEdited = false; syncBlocksToCodeEditor(); });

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
          inpS.addEventListener("input", () => { b.sens = inpS.value; codeManuallyEdited = false; syncBlocksToCodeEditor(); });
          sRow.append("always @(", inpS, ") begin");
          card.appendChild(sRow);
        }

        const ta = document.createElement("textarea");
        ta.className = "v-textarea";
        ta.spellcheck = false;
        ta.value = b.body || "";
        ta.addEventListener("input", () => { b.body = ta.value; codeManuallyEdited = false; syncBlocksToCodeEditor(); });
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
            codeManuallyEdited = false;
            syncBlocksToCodeEditor();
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

  bindEv("btnSyncDiagramToBlocks", "click", syncDiagramToBlocks);
  bindEv("btnRebuildCodeFromBlocks", "click", function () {
    codeManuallyEdited = false;
    syncBlocksToCodeEditor();
    document.getElementById("fsmStatus").textContent = "Código regerado a partir dos blocos.";
  });
  bindEv("verilogCodeEditor", "input", function () {
    codeManuallyEdited = true;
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
    if (step === "blocks") renderSyncRibbon();
    if (step === "code" && !codeManuallyEdited) syncBlocksToCodeEditor();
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
      { icon: "🗑️", name: "Limpar Prancheta", desc: "Remove todos os estados e setas do diagrama (pode ser desfeito com ↩)." }
    ]);
  }

  function showJkToolsGuide() {
    renderToolsGuideModal("Guia dos Ícones — Bancada JK", [
      { icon: "◀ / ▶", name: "Recolher / Expandir Barra", desc: "Esconde totalmente a barra lateral para dar mais espaço aos Flip-Flops ou mostra os ícones novamente." },
      { icon: "↩ / ↪", name: "Voltar / Avançar (Desfazer e Refazer)", desc: "Desfaz a última ação na bancada (↩) ou refaz a ação revertida (↪)." },
      { icon: "✋", name: "Mover Peças", desc: "Arraste Flip-Flops e portas pela folha ou arraste o fundo para navegar lateralmente." },
      { icon: "🔌", name: "Ligar Fio (Pino a Pino)", desc: "Toque em um pino de saída (amarelo) e depois em um pino de entrada (azul) para conectar." },
      { icon: "🧽", name: "Apagar", desc: "Toque em uma peça, em um fio ou em um pino para remover conexões." },
      { icon: "JK", name: "Flip-Flop JK Mestre-Escravo", desc: "Ativo na borda de descida do CLK. PRN e CLRN são ativos em 0 (nunca ligue ambos em 0!)." },
      { icon: "N2..N6", name: "Portas NAND (2, 3, 4 e 6 entradas)", desc: "Saída vai para 0 apenas quando todas as entradas valem 1 — usada no CLEAR/PRESET de contadores." },
      { icon: "AND / OR", name: "Portas AND2 e OR2", desc: "Combinação lógica de 2 entradas (ex.: seletor de contagem crescente/decrescente ou detector de pulso)." },
      { icon: "NOT", name: "Inversor NOT", desc: "Inverte o sinal lógico (0 vira 1, 1 vira 0) — útil em Shift Right (~DATA) e detectores de borda." },
      { icon: "⚡ / ⏚", name: "VCC (1) e GND (0)", desc: "Fontes extras de nível lógico alto (1) e baixo (0) para ligar em J, K, PRN ou CLRN." },
      { icon: "🗑️", name: "Limpar Bancada", desc: "Apaga todas as peças e fios adicionados (pode ser desfeito com ↩)." }
    ]);
  }

  bindEv("btnFsmUndo", "click", () => fsmCtrl.undo());
  bindEv("btnFsmRedo", "click", () => fsmCtrl.redo());
  bindEv("btnFsmToolsHelp", "click", showFsmToolsGuide);
  ensureTransitionCondButton();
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
            fsmCtrl.loadSolution();
            document.getElementById("verilogCodeEditor").value = activeLevelInst.solutionCode;
            codeManuallyEdited = true;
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

  // ==================== JK CONTROLS ====================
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
    renderMenu();
  } catch (err) {
    const box = document.getElementById("menuTabFsm");
    if (box) {
      box.innerHTML = '<div class="bevel-out" style="padding:10px;background:#ffd8d8;color:#800000;font-size:12px;"><strong>Erro ao iniciar menu:</strong> ' +
        escapeHtml(err && err.message ? err.message : String(err)) + '</div>';
    }
  }
})();
