(function () {
  const STORAGE_KEY = "sdPaint98_completed_v1";
  let completedSet = new Set();
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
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
    modalTitle.textContent = opts.title || "SD Paint 98";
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

  modalCloseBtn.addEventListener("click", closeModal);
  modalBackdrop.addEventListener("click", function (ev) {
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
    onEditTransition: function (tr, allStates, onDone) {
      const sFrom = allStates.find(s => s.id === tr.from);
      const sTo = allStates.find(s => s.id === tr.to);
      const wrap = document.createElement("div");
      wrap.innerHTML = `
        <div><strong>Transição:</strong> <code>${escapeHtml(sFrom ? sFrom.name : "?")}</code> → <code>${escapeHtml(sTo ? sTo.name : "?")}</code></div>
        <div class="form-row">
          <label>Condição da Seta (ex.: A == 0, contador == 120000, rst == 1):</label>
          <input id="edTrCond" class="v-input" value="${escapeHtml(tr.cond || "")}" />
        </div>
      `;
      openModal({
        icon: "➡️",
        title: "Editar Condição da Transição",
        body: wrap,
        buttons: [
          { label: "Cancelar", onClick: closeModal },
          {
            label: "Salvar",
            cls: "primary",
            onClick: function () {
              tr.cond = (document.getElementById("edTrCond").value || "1").trim();
              closeModal();
              onDone();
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
    }
  });

  // ==================== SCREENS & MENU ====================
  const screenMenu = document.getElementById("screenMenu");
  const screenFsm = document.getElementById("screenFsm");
  const screenJk = document.getElementById("screenJk");

  function showScreen(name) {
    screenMenu.classList.toggle("hidden", name !== "menu");
    screenFsm.classList.toggle("hidden", name !== "fsm");
    screenJk.classList.toggle("hidden", name !== "jk");
    if (name === "menu") renderMenu();
  }

  function renderMenu() {
    const all = window.SDLevels.getAllLevels();
    const doneCount = all.filter(l => completedSet.has(l.id)).length;
    document.getElementById("progressLabel").textContent = doneCount + " / " + all.length + " fases concluídas";
    document.getElementById("progressFill").style.width = Math.round((doneCount / all.length) * 100) + "%";

    const fsmList = document.getElementById("menuTabFsm");
    fsmList.innerHTML = "";
    window.SDLevels.fsmLevels.forEach(lvl => {
      fsmList.appendChild(makeLevelCard(lvl));
    });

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
      <button class="win-btn primary">Abrir</button>
    `;
    card.addEventListener("click", function () {
      openLevel(lvl, false);
    });
    return card;
  }

  // Menu tab switching
  document.querySelectorAll("#menuTabs .win-tab").forEach(tab => {
    tab.addEventListener("click", function () {
      const target = tab.getAttribute("data-tab");
      document.querySelectorAll("#menuTabs .win-tab").forEach(t => t.classList.toggle("active", t === tab));
      document.getElementById("menuTabFsm").classList.toggle("hidden", target !== "fsm");
      document.getElementById("menuTabJk").classList.toggle("hidden", target !== "jk");
      document.getElementById("menuTabCheat").classList.toggle("hidden", target !== "cheat");
    });
  });

  document.getElementById("chkDynamicMode").addEventListener("change", function (ev) {
    dynamicMode = ev.target.checked;
  });

  document.getElementById("menuResetProgress").addEventListener("click", function () {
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
      title: "Como Jogar — SD Paint 98",
      body: `
        <p><strong>1. Fases de Máquinas de Estados (FSM):</strong></p>
        <p>• Na <strong>Aba 1 (Diagrama)</strong>, use ⭕ Estado e ➡️ Seta para desenhar sua máquina na folha branca. Marque o estado inicial com 🚩.</p>
        <p>• Na <strong>Aba 2 (Verilog em Blocos)</strong>, clique em <strong>🔄 Puxar do Diagrama</strong> para trazer automaticamente seus nomes de estados para <code>localparam</code> e monte os blocos <code>always</code>. Você pode digitar livremente qualquer nome ou expressão!</p>
        <p>• Clique em <strong>▶ Validar</strong> para rodar o testbench real com detecção de ciclos, saídas proibidas e verificação de <code>&lt;=</code> em bloco sequencial.</p>
        <p><strong>2. Bancada Flip-Flop JK:</strong></p>
        <p>• Adicione FFs JK e portas pela barra esquerda estilo Paint, arraste e use <strong>🔌 Fio</strong> tocando pino de saída → pino de entrada.</p>
        <p>• Arraste o fundo para mover lateralmente e use Zoom (+/-) para circuitos de 6 bits.</p>
      `,
      buttons: [{ label: "Entendi!", cls: "primary", onClick: closeModal }]
    });
  }

  document.getElementById("btnMenuHelp").addEventListener("click", showHelpModal);
  document.getElementById("menuAbout").addEventListener("click", showHelpModal);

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
      switchFsmStep("diagram");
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
              return "            if (" + (t.cond || "1") + ") estado_atual <= " + (target ? target.name : s.name) + ";";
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

  document.getElementById("btnSyncDiagramToBlocks").addEventListener("click", syncDiagramToBlocks);
  document.getElementById("btnRebuildCodeFromBlocks").addEventListener("click", function () {
    codeManuallyEdited = false;
    syncBlocksToCodeEditor();
    document.getElementById("fsmStatus").textContent = "Código regerado a partir dos blocos.";
  });
  document.getElementById("verilogCodeEditor").addEventListener("input", function () {
    codeManuallyEdited = true;
  });

  // ==================== FSM CONTROLS ====================
  function switchFsmStep(step) {
    document.querySelectorAll("#fsmStepTabs .win-tab").forEach(t => {
      t.classList.toggle("active", t.getAttribute("data-step") === step);
    });
    document.getElementById("fsmPaneDiagram").classList.toggle("hidden", step !== "diagram");
    document.getElementById("fsmPaneBlocks").classList.toggle("hidden", step !== "blocks");
    document.getElementById("fsmPaneCode").classList.toggle("hidden", step !== "code");
    if (step === "blocks") renderSyncRibbon();
    if (step === "code" && !codeManuallyEdited) syncBlocksToCodeEditor();
  }

  document.querySelectorAll("#fsmStepTabs .win-tab").forEach(t => {
    t.addEventListener("click", () => switchFsmStep(t.getAttribute("data-step")));
  });

  document.querySelectorAll("[data-fsm-tool]").forEach(btn => {
    btn.addEventListener("click", () => fsmCtrl.setTool(btn.getAttribute("data-fsm-tool")));
  });

  document.getElementById("btnFsmClearDiagram").addEventListener("click", () => fsmCtrl.clearDiagram());
  document.getElementById("fsmZoomIn").addEventListener("click", () => fsmCtrl.zoomIn());
  document.getElementById("fsmZoomOut").addEventListener("click", () => fsmCtrl.zoomOut());
  document.getElementById("fsmZoomReset").addEventListener("click", () => fsmCtrl.zoomReset());
  document.getElementById("btnFsmBack").addEventListener("click", () => showScreen("menu"));
  document.getElementById("btnFsmReroll").addEventListener("click", () => openLevel(activeLevelDef, true));
  document.getElementById("btnFsmTogglePrompt").addEventListener("click", function () {
    const bar = document.getElementById("fsmEnunciadoBar");
    bar.classList.toggle("collapsed");
    this.textContent = bar.classList.contains("collapsed") ? "Expandir" : "Recolher";
  });
  document.getElementById("btnFsmHint").addEventListener("click", function () {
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

  document.getElementById("btnFsmSolution").addEventListener("click", showFsmSolutionModal);

  document.getElementById("btnFsmValidate").addEventListener("click", function () {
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

  document.getElementById("btnJkClear").addEventListener("click", () => jkCtrl.clearCircuit());
  document.getElementById("jkZoomIn").addEventListener("click", () => jkCtrl.zoomIn());
  document.getElementById("jkZoomOut").addEventListener("click", () => jkCtrl.zoomOut());
  document.getElementById("jkZoomReset").addEventListener("click", () => jkCtrl.zoomReset());
  document.getElementById("btnJkPulse").addEventListener("click", () => jkCtrl.pulseClock());
  document.getElementById("btnJkSimReset").addEventListener("click", () => jkCtrl.resetSim());
  document.getElementById("btnJkToggleInput").addEventListener("click", function () {
    const v = jkCtrl.toggleInteractiveInput();
    const inDef = activeLevelInst.inputs.find(i => i.id === activeLevelInst.interactiveInput);
    this.textContent = (inDef ? inDef.label.split(" ")[0] : "IN") + ": " + v;
  });
  document.getElementById("btnJkBack").addEventListener("click", () => showScreen("menu"));
  document.getElementById("btnJkReroll").addEventListener("click", () => openLevel(activeLevelDef, true));
  document.getElementById("btnJkTogglePrompt").addEventListener("click", function () {
    const bar = document.getElementById("jkEnunciadoBar");
    bar.classList.toggle("collapsed");
    this.textContent = bar.classList.contains("collapsed") ? "Expandir" : "Recolher";
  });
  document.getElementById("btnJkHint").addEventListener("click", function () {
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

  document.getElementById("btnJkSolution").addEventListener("click", showJkSolutionModal);

  document.getElementById("btnJkValidate").addEventListener("click", function () {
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
  renderMenu();
})();
