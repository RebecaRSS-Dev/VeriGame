window.FSMEngine = (function () {
  const PALETTE_COLORS = [
    "#ffffff", "#ffffc0", "#d8ffd8", "#d8f0ff", "#ffd8d8", "#f0d8ff", "#ffe4c0",
    "#e0e0e0", "#c0ffff", "#ffc0e8", "#e8ffc0", "#d0d8ff", "#ffd0b0", "#f8f8f8"
  ];
  const MAX_HISTORY = 50;

  function createController(opts) {
    const viewport = opts.viewport;
    const sheet = opts.sheet;
    const svg = opts.svg;
    const nodesLayer = opts.nodesLayer;
    const paletteEl = opts.paletteEl;
    const onChange = opts.onChange || function () {};
    const onStatus = opts.onStatus || function () {};
    const onEditState = opts.onEditState || function () {};
    const onEditTransition = opts.onEditTransition || function () {};
    const onSelectionChange = opts.onSelectionChange || function () {};
    const onHistoryChange = opts.onHistoryChange || function () {};

    let states = [];
    let transitions = [];
    let undoStack = [];
    let redoStack = [];
    let activeTool = "select";
    let activeColor = "#ffffff";
    let arrowSourceId = null;
    let selectedStateId = null;
    let selectedTransitionId = null;
    let zoom = 0.85;
    let panX = 10;
    let panY = 10;
    let nextId = 1;
    let currentLevel = null;

    function cloneSnapshot() {
      return JSON.stringify({ states: states, transitions: transitions });
    }

    function notifyHistory() {
      onHistoryChange(undoStack.length > 0, redoStack.length > 0);
    }

    function pushHistory(customSnap) {
      const snap = customSnap !== undefined ? customSnap : cloneSnapshot();
      if (undoStack.length > 0 && undoStack[undoStack.length - 1] === snap) {
        redoStack = [];
        notifyHistory();
        return;
      }
      undoStack.push(snap);
      if (undoStack.length > MAX_HISTORY) undoStack.shift();
      redoStack = [];
      notifyHistory();
    }

    function clearHistory() {
      undoStack = [];
      redoStack = [];
      notifyHistory();
    }

    function restoreSnapshot(snap) {
      const data = JSON.parse(snap);
      states = data.states || [];
      transitions = data.transitions || [];
      if (selectedStateId && !states.some(s => s.id === selectedStateId)) selectedStateId = null;
      if (selectedTransitionId && !transitions.some(t => t.id === selectedTransitionId)) selectedTransitionId = null;
      arrowSourceId = null;
      render();
      notifySelection();
      notifyHistory();
      onChange();
    }

    function undo() {
      if (undoStack.length === 0) return false;
      redoStack.push(cloneSnapshot());
      const prevSnap = undoStack.pop();
      restoreSnapshot(prevSnap);
      onStatus("↩ Ação desfeita.");
      return true;
    }

    function redo() {
      if (redoStack.length === 0) return false;
      undoStack.push(cloneSnapshot());
      const nextSnap = redoStack.pop();
      restoreSnapshot(nextSnap);
      onStatus("↪ Ação refeita.");
      return true;
    }

    function getExamplePhrase() {
      if (window.SDLevels && window.SDLevels.getDiagramToolkit && currentLevel) {
        return window.SDLevels.getDiagramToolkit(currentLevel).exampleCond || "ex: entrada == 1";
      }
      return "ex: entrada == 1";
    }

    function normalizeAngle(deg) {
      let a = ((deg % 360) + 360) % 360;
      if (a > 180) a -= 360;
      return a;
    }

    function getSelectedTransitionInfo() {
      if (!selectedTransitionId) return null;
      const tr = transitions.find(t => t.id === selectedTransitionId);
      if (!tr) return null;
      const fromState = states.find(s => s.id === tr.from) || null;
      const toState = states.find(s => s.id === tr.to) || null;
      if (!fromState || !toState) return null;
      return { tr, fromState, toState };
    }

    function notifySelection() {
      onSelectionChange(getSelectedTransitionInfo());
    }

    function selectTransition(trId) {
      selectedTransitionId = trId;
      if (trId) {
        selectedStateId = null;
        arrowSourceId = null;
      }
      render();
      notifySelection();
      const info = getSelectedTransitionInfo();
      if (info) {
        const dirTxt = info.fromState.id === info.toState.id
          ? info.fromState.name + " ↻ " + info.toState.name + " (auto-laço)"
          : info.fromState.name + " → " + info.toState.name;
        onStatus("Seta: " + dirTxt + " — mova/gire a caixinha ou toque em ⚡.");
      }
    }

    function clearTransitionSelection() {
      if (selectedTransitionId !== null) {
        selectedTransitionId = null;
        notifySelection();
      }
    }

    function initPalette() {
      if (!paletteEl) return;
      paletteEl.innerHTML = "";
      PALETTE_COLORS.forEach(col => {
        const sw = document.createElement("div");
        sw.className = "swatch" + (col === activeColor ? " active" : "");
        sw.style.background = col;
        sw.addEventListener("click", function () {
          activeColor = col;
          paletteEl.querySelectorAll(".swatch").forEach(s => s.classList.remove("active"));
          sw.classList.add("active");
          if (selectedStateId) {
            const st = states.find(s => s.id === selectedStateId);
            if (st && st.color !== col) {
              pushHistory();
              st.color = col;
              render();
              onChange();
            }
          }
        });
        paletteEl.appendChild(sw);
      });
    }

    function applyTransform() {
      sheet.style.transform = "translate(" + panX + "px," + panY + "px) scale(" + zoom + ")";
      const lbl = document.getElementById("fsmZoomLabel");
      if (lbl) lbl.textContent = Math.round(zoom * 100) + "%";
    }

    function fitView() {
      const vw = viewport.clientWidth || 340;
      zoom = Math.max(0.55, Math.min(1.0, vw / 620));
      panX = 8;
      panY = 8;
      applyTransform();
    }

    function setTool(tool) {
      activeTool = tool;
      arrowSourceId = null;
      document.querySelectorAll("[data-fsm-tool]").forEach(btn => {
        btn.classList.toggle("active", btn.getAttribute("data-fsm-tool") === tool);
      });
      const hints = {
        select: "Arraste estados/caixinhas ou toque numa seta",
        state: "Toque na folha branca para criar um Estado",
        arrow: "Toque no estado ORIGEM → depois no DESTINO",
        edit: "Toque num estado para editar nome e saídas",
        initial: "Toque num estado para marcar como Inicial",
        erase: "Toque num estado, seta ou caixinha para apagar"
      };
      const hintEl = document.getElementById("fsmToolHint");
      if (hintEl && !selectedTransitionId) hintEl.textContent = hints[tool] || "";
      render();
    }

    function getStateCenter(st) {
      return { x: st.x + 50, y: st.y + 30 };
    }

    function computeTransitionGeometry(tr, sFrom, sTo) {
      const p1 = getStateCenter(sFrom);
      const p2 = getStateCenter(sTo);
      let d = "";
      let lx = 0, ly = 0;

      if (sFrom.id === sTo.id) {
        d = "M " + (p1.x - 16) + " " + (p1.y - 26) +
            " C " + (p1.x - 46) + " " + (p1.y - 84) + ", " +
            (p1.x + 46) + " " + (p1.y - 84) + ", " +
            (p1.x + 16) + " " + (p1.y - 26);
        lx = p1.x;
        ly = p1.y - 74;
      } else {
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const dist = Math.hypot(dx, dy) || 1;
        const ux = dx / dist;
        const uy = dy / dist;
        const hasReverse = transitions.some(o => o.from === tr.to && o.to === tr.from);
        const curve = hasReverse ? 42 : 14;
        const nx = -uy;
        const ny = ux;
        const sx = p1.x + ux * 46 + nx * (hasReverse ? 10 : 0);
        const sy = p1.y + uy * 28 + ny * (hasReverse ? 10 : 0);
        const ex = p2.x - ux * 48 + nx * (hasReverse ? 10 : 0);
        const ey = p2.y - uy * 30 + ny * (hasReverse ? 10 : 0);
        const cx = (sx + ex) / 2 + nx * curve;
        const cy = (sy + ey) / 2 + ny * curve;
        d = "M " + sx + " " + sy + " Q " + cx + " " + cy + " " + ex + " " + ey;
        lx = (sx + 2 * cx + ex) / 4;
        ly = (sy + 2 * cy + ey) / 4;
      }

      const ox = Number.isFinite(tr.boxOffsetX) ? tr.boxOffsetX : 0;
      const oy = Number.isFinite(tr.boxOffsetY) ? tr.boxOffsetY : 0;
      const bx = Math.max(40, Math.min(920, lx + ox));
      const by = Math.max(28, Math.min(730, ly + oy));
      return { d, lx, ly, bx, by, hasOffset: Math.hypot(bx - lx, by - ly) > 10 };
    }

    function escapeHtml(s) {
      return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    }

    function startDragState(st, startEv) {
      const sx = startEv.clientX;
      const sy = startEv.clientY;
      const ox = st.x;
      const oy = st.y;
      const beforeSnap = cloneSnapshot();
      let moved = false;

      function onMove(ev) {
        const nx = Math.max(10, Math.min(840, Math.round((ox + (ev.clientX - sx) / zoom) / 10) * 10));
        const ny = Math.max(10, Math.min(680, Math.round((oy + (ev.clientY - sy) / zoom) / 10) * 10));
        if (nx !== st.x || ny !== st.y) {
          st.x = nx;
          st.y = ny;
          moved = true;
          render();
        }
      }
      function onUp() {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        if (moved) {
          pushHistory(beforeSnap);
          onChange();
        }
      }
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    }

    function startDragCondBox(tr, startEv, wasSelected) {
      const sx = startEv.clientX;
      const sy = startEv.clientY;
      const baseOx = Number.isFinite(tr.boxOffsetX) ? tr.boxOffsetX : 0;
      const baseOy = Number.isFinite(tr.boxOffsetY) ? tr.boxOffsetY : 0;
      const beforeSnap = cloneSnapshot();
      let moved = false;

      function onMove(ev) {
        const dxScreen = ev.clientX - sx;
        const dyScreen = ev.clientY - sy;
        if (!moved && Math.hypot(dxScreen, dyScreen) > 5) {
          moved = true;
          if (selectedTransitionId !== tr.id) {
            selectedTransitionId = tr.id;
            selectedStateId = null;
            notifySelection();
          }
        }
        if (moved) {
          tr.boxOffsetX = Math.round((baseOx + dxScreen / zoom) / 4) * 4;
          tr.boxOffsetY = Math.round((baseOy + dyScreen / zoom) / 4) * 4;
          render();
        }
      }

      function onUp() {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        if (moved) {
          pushHistory(beforeSnap);
          onChange();
          onStatus("Caixinha reposicionada (ligada à seta).");
        } else {
          if (wasSelected) {
            editSelectedTransition();
          } else {
            selectTransition(tr.id);
          }
        }
      }

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    }

    function render() {
      nodesLayer.innerHTML = "";
      svg.innerHTML = `
        <defs>
          <marker id="fsmArrowHead" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
            <polygon points="0 0, 10 3.5, 0 7" fill="#000080" />
          </marker>
          <marker id="fsmArrowHeadSelected" markerWidth="11" markerHeight="8" refX="9.5" refY="4" orient="auto">
            <polygon points="0 0, 11 4, 0 8" fill="#d00000" />
          </marker>
          <marker id="fsmResetArrow" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
            <polygon points="0 0, 10 3.5, 0 7" fill="#c00000" />
          </marker>
        </defs>
      `;

      const initSt = states.find(s => s.initial);
      if (initSt) {
        const c = getStateCenter(initSt);
        const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
        line.setAttribute("x1", c.x - 84);
        line.setAttribute("y1", c.y);
        line.setAttribute("x2", c.x - 46);
        line.setAttribute("y2", c.y);
        line.setAttribute("stroke", "#c00000");
        line.setAttribute("stroke-width", "2.5");
        line.setAttribute("marker-end", "url(#fsmResetArrow)");
        svg.appendChild(line);

        const rTxt = document.createElementNS("http://www.w3.org/2000/svg", "text");
        rTxt.setAttribute("x", c.x - 86);
        rTxt.setAttribute("y", c.y - 6);
        rTxt.setAttribute("font-size", "10");
        rTxt.setAttribute("font-weight", "bold");
        rTxt.setAttribute("fill", "#c00000");
        rTxt.textContent = "RST";
        svg.appendChild(rTxt);
      }

      const orderedTransitions = transitions.slice().sort((a, b) => {
        const aSel = a.id === selectedTransitionId ? 1 : 0;
        const bSel = b.id === selectedTransitionId ? 1 : 0;
        return aSel - bSel;
      });

      const examplePhrase = getExamplePhrase();

      orderedTransitions.forEach(tr => {
        const sFrom = states.find(s => s.id === tr.from);
        const sTo = states.find(s => s.id === tr.to);
        if (!sFrom || !sTo) return;
        const isSelected = tr.id === selectedTransitionId;
        const geom = computeTransitionGeometry(tr, sFrom, sTo);

        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", geom.d);
        path.setAttribute("fill", "none");
        path.setAttribute("stroke", isSelected ? "#d00000" : "#000080");
        path.setAttribute("stroke-width", isSelected ? "3.5" : "2");
        path.setAttribute("marker-end", isSelected ? "url(#fsmArrowHeadSelected)" : "url(#fsmArrowHead)");
        svg.appendChild(path);

        function eraseThisTransition() {
          pushHistory();
          const wasSelected = tr.id === selectedTransitionId;
          transitions = transitions.filter(x => x.id !== tr.id);
          if (wasSelected) selectedTransitionId = null;
          render();
          notifySelection();
          onChange();
          onStatus("Seta e caixinha apagadas.");
        }

        const hit = document.createElementNS("http://www.w3.org/2000/svg", "path");
        hit.setAttribute("d", geom.d);
        hit.setAttribute("fill", "none");
        hit.setAttribute("stroke", "transparent");
        hit.setAttribute("stroke-width", "20");
        hit.style.cursor = "pointer";
        hit.addEventListener("pointerdown", function (ev) {
          ev.stopPropagation();
          if (activeTool === "erase") eraseThisTransition();
          else selectTransition(tr.id);
        });
        svg.appendChild(hit);

        if (geom.hasOffset) {
          const tether = document.createElementNS("http://www.w3.org/2000/svg", "line");
          tether.setAttribute("x1", geom.lx);
          tether.setAttribute("y1", geom.ly);
          tether.setAttribute("x2", geom.bx);
          tether.setAttribute("y2", geom.by);
          tether.setAttribute("stroke", isSelected ? "#d00000" : "#606080");
          tether.setAttribute("stroke-width", isSelected ? "1.6" : "1.2");
          tether.setAttribute("stroke-dasharray", "4 3");
          tether.setAttribute("pointer-events", "none");
          svg.appendChild(tether);

          const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
          dot.setAttribute("cx", geom.lx);
          dot.setAttribute("cy", geom.ly);
          dot.setAttribute("r", "3.2");
          dot.setAttribute("fill", isSelected ? "#d00000" : "#000080");
          dot.setAttribute("pointer-events", "none");
          svg.appendChild(dot);
        }

        const isPh = !!tr.isPlaceholder || !tr.cond || !tr.cond.trim();
        const rot = Number.isFinite(tr.rotation) ? tr.rotation : 0;
        const boxEl = document.createElement("div");
        boxEl.className = "fsm-cond-box" + (isPh ? " placeholder" : "") + (isSelected ? " selected" : "");
        boxEl.style.left = geom.bx + "px";
        boxEl.style.top = geom.by + "px";
        boxEl.style.transform = "translate(-50%, -50%) rotate(" + rot + "deg)";

        const arrowSym = sFrom.id === sTo.id ? "↻" : "→";
        const dirHeader = isSelected
          ? '<div class="fsm-cond-box-dir">' + escapeHtml(sFrom.name) + " " + arrowSym + " " + escapeHtml(sTo.name) + "</div>"
          : "";
        const displayTxt = isPh ? examplePhrase : tr.cond;
        boxEl.innerHTML = dirHeader + '<div class="fsm-cond-box-text">' + escapeHtml(displayTxt) + "</div>";

        boxEl.addEventListener("pointerdown", function (ev) {
          ev.stopPropagation();
          if (activeTool === "erase") {
            eraseThisTransition();
            return;
          }
          startDragCondBox(tr, ev, isSelected);
        });

        nodesLayer.appendChild(boxEl);

        if (isSelected) {
          const mini = document.createElement("div");
          mini.className = "fsm-box-mini-bar";
          mini.style.left = geom.bx + "px";
          mini.style.top = Math.max(30, geom.by - 28) + "px";

          const btnRotL = document.createElement("button");
          btnRotL.className = "fsm-box-mini-btn";
          btnRotL.title = "Girar -15°";
          btnRotL.textContent = "⟲";
          btnRotL.addEventListener("pointerdown", e => e.stopPropagation());
          btnRotL.addEventListener("click", function (ev) {
            ev.stopPropagation();
            pushHistory();
            tr.rotation = normalizeAngle((tr.rotation || 0) - 15);
            render();
            onChange();
            onStatus("Caixinha rotacionada para " + tr.rotation + "°.");
          });

          const btnRotR = document.createElement("button");
          btnRotR.className = "fsm-box-mini-btn";
          btnRotR.title = "Girar +15°";
          btnRotR.textContent = "⟳";
          btnRotR.addEventListener("pointerdown", e => e.stopPropagation());
          btnRotR.addEventListener("click", function (ev) {
            ev.stopPropagation();
            pushHistory();
            tr.rotation = normalizeAngle((tr.rotation || 0) + 15);
            render();
            onChange();
            onStatus("Caixinha rotacionada para " + tr.rotation + "°.");
          });

          const btnCenter = document.createElement("button");
          btnCenter.className = "fsm-box-mini-btn";
          btnCenter.title = "Centralizar na seta e zerar rotação";
          btnCenter.textContent = "⌖";
          btnCenter.addEventListener("pointerdown", e => e.stopPropagation());
          btnCenter.addEventListener("click", function (ev) {
            ev.stopPropagation();
            pushHistory();
            tr.boxOffsetX = 0;
            tr.boxOffsetY = 0;
            tr.rotation = 0;
            render();
            onChange();
            onStatus("Caixinha centralizada na seta (0°).");
          });

          const btnOpenPopup = document.createElement("button");
          btnOpenPopup.className = "fsm-box-mini-btn edit-trigger";
          btnOpenPopup.title = "Abrir ferramentas da caixinha";
          btnOpenPopup.textContent = "⚡ Editar";
          btnOpenPopup.addEventListener("pointerdown", e => e.stopPropagation());
          btnOpenPopup.addEventListener("click", function (ev) {
            ev.stopPropagation();
            editSelectedTransition();
          });

          mini.appendChild(btnRotL);
          mini.appendChild(btnRotR);
          mini.appendChild(btnCenter);
          mini.appendChild(btnOpenPopup);
          nodesLayer.appendChild(mini);
        }
      });

      states.forEach(st => {
        const el = document.createElement("div");
        el.className = "fsm-state-node" +
          (st.initial ? " initial" : "") +
          (selectedStateId === st.id || arrowSourceId === st.id ? " selected" : "");
        el.style.left = st.x + "px";
        el.style.top = st.y + "px";
        el.style.background = st.color || "#ffffff";
        el.style.pointerEvents = "auto";
        el.innerHTML =
          '<div class="fsm-state-name">' + escapeHtml(st.name) + "</div>" +
          (st.outputs ? '<div class="fsm-state-out">' + escapeHtml(st.outputs) + "</div>" : "");

        el.addEventListener("pointerdown", function (ev) {
          ev.stopPropagation();
          if (activeTool === "erase") {
            pushHistory();
            states = states.filter(s => s.id !== st.id);
            const removedSel = transitions.some(t => t.id === selectedTransitionId && (t.from === st.id || t.to === st.id));
            transitions = transitions.filter(t => t.from !== st.id && t.to !== st.id);
            if (removedSel) selectedTransitionId = null;
            render();
            notifySelection();
            onChange();
            onStatus("Estado '" + st.name + "' apagado.");
            return;
          }
          if (activeTool === "initial") {
            clearTransitionSelection();
            if (!st.initial) {
              pushHistory();
              states.forEach(s => { s.initial = (s.id === st.id); });
            }
            render();
            onChange();
            onStatus("Estado inicial definido: " + st.name);
            return;
          }
          if (activeTool === "edit") {
            clearTransitionSelection();
            selectedStateId = st.id;
            render();
            onEditState(st, function () { render(); onChange(); });
            return;
          }
          if (activeTool === "arrow") {
            if (!arrowSourceId) {
              clearTransitionSelection();
              arrowSourceId = st.id;
              render();
              onStatus("Origem: " + st.name + " → toque no estado de destino.");
            } else {
              pushHistory();
              const newTr = {
                id: "tr_" + (nextId++),
                from: arrowSourceId,
                to: st.id,
                cond: "",
                isPlaceholder: true,
                boxOffsetX: 0,
                boxOffsetY: 0,
                rotation: 0
              };
              transitions.push(newTr);
              arrowSourceId = null;
              selectedStateId = null;
              selectedTransitionId = newTr.id;
              render();
              notifySelection();
              onChange();
              const srcSt = states.find(s => s.id === newTr.from);
              onStatus("Seta (" + (srcSt ? srcSt.name : "?") + " → " + st.name + ") criada! Toque em ⚡ para definir a condição.");
            }
            return;
          }
          clearTransitionSelection();
          selectedStateId = st.id;
          render();
          startDragState(st, ev);
        });

        el.addEventListener("dblclick", function (ev) {
          ev.stopPropagation();
          clearTransitionSelection();
          onEditState(st, function () { render(); onChange(); });
        });

        nodesLayer.appendChild(el);
      });
    }

    let panState = null;
    viewport.addEventListener("pointerdown", function (ev) {
      if (
        ev.target.closest(".fsm-state-node") ||
        ev.target.closest(".fsm-cond-box") ||
        ev.target.closest(".fsm-box-mini-bar") ||
        ev.target.closest(".toolbox-reopen-tab")
      ) return;
      if (activeTool === "state") {
        clearTransitionSelection();
        pushHistory();
        const rect = sheet.getBoundingClientRect();
        const x = Math.max(10, Math.round(((ev.clientX - rect.left) / zoom - 50) / 10) * 10);
        const y = Math.max(10, Math.round(((ev.clientY - rect.top) / zoom - 30) / 10) * 10);
        const st = {
          id: "st_" + (nextId++),
          name: "ESTADO_" + states.length,
          x: x,
          y: y,
          initial: states.length === 0,
          outputs: "",
          color: activeColor
        };
        states.push(st);
        selectedStateId = st.id;
        render();
        onChange();
        onEditState(st, function () { render(); onChange(); });
        return;
      }
      if (selectedTransitionId !== null || selectedStateId !== null) {
        selectedTransitionId = null;
        selectedStateId = null;
        render();
        notifySelection();
      }
      panState = { sx: ev.clientX, sy: ev.clientY, ox: panX, oy: panY };
    });

    window.addEventListener("pointermove", function (ev) {
      if (!panState) return;
      panX = panState.ox + (ev.clientX - panState.sx);
      panY = panState.oy + (ev.clientY - panState.sy);
      applyTransform();
    });
    window.addEventListener("pointerup", function () { panState = null; });

    function editSelectedTransition() {
      const info = getSelectedTransitionInfo();
      if (!info) return false;
      onEditTransition(info.tr, states, function () {
        render();
        notifySelection();
        onChange();
      });
      return true;
    }

    function computeNextId() {
      let maxN = 0;
      states.forEach(s => {
        const m = /(\d+)$/.exec(s.id || "");
        if (m) maxN = Math.max(maxN, parseInt(m[1], 10));
      });
      transitions.forEach(t => {
        const m = /(\d+)$/.exec(t.id || "");
        if (m) maxN = Math.max(maxN, parseInt(m[1], 10));
      });
      return Math.max(maxN + 1, states.length + transitions.length + 1);
    }

    function loadLevel(lvl, savedDiagram) {
      currentLevel = lvl;
      if (savedDiagram && Array.isArray(savedDiagram.states)) {
        states = JSON.parse(JSON.stringify(savedDiagram.states));
        transitions = JSON.parse(JSON.stringify(savedDiagram.transitions || []));
      } else {
        states = [];
        transitions = [];
      }
      selectedStateId = null;
      selectedTransitionId = null;
      arrowSourceId = null;
      nextId = computeNextId();
      clearHistory();
      setTool(states.length > 0 ? "select" : "state");
      fitView();
      render();
      notifySelection();
    }

    function loadSolution(silent) {
      if (!currentLevel || !currentLevel.solutionDiagram) return;
      pushHistory();
      states = JSON.parse(JSON.stringify(currentLevel.solutionDiagram.states));
      transitions = JSON.parse(JSON.stringify(currentLevel.solutionDiagram.transitions)).map(tr => ({
        id: tr.id,
        from: tr.from,
        to: tr.to,
        cond: tr.cond || "1",
        isPlaceholder: false,
        boxOffsetX: tr.boxOffsetX || 0,
        boxOffsetY: tr.boxOffsetY || 0,
        rotation: tr.rotation || 0
      }));
      selectedStateId = null;
      selectedTransitionId = null;
      nextId = computeNextId() + 5;
      setTool("select");
      fitView();
      render();
      notifySelection();
      if (!silent) onChange();
    }

    function clearDiagram() {
      if (states.length === 0 && transitions.length === 0) return;
      pushHistory();
      states = [];
      transitions = [];
      selectedStateId = null;
      selectedTransitionId = null;
      arrowSourceId = null;
      render();
      notifySelection();
      onChange();
      onStatus("Diagrama limpo.");
    }

    initPalette();

    function setDiagramData(newStates, newTransitions, setOpts) {
      const options = setOpts || {};
      if (options.recordHistory) pushHistory();
      states = JSON.parse(JSON.stringify(newStates || []));
      transitions = JSON.parse(JSON.stringify(newTransitions || [])).map(tr => ({
        id: tr.id,
        from: tr.from,
        to: tr.to,
        cond: tr.cond || "1",
        isPlaceholder: !!tr.isPlaceholder,
        boxOffsetX: Number.isFinite(tr.boxOffsetX) ? tr.boxOffsetX : 0,
        boxOffsetY: Number.isFinite(tr.boxOffsetY) ? tr.boxOffsetY : 0,
        rotation: Number.isFinite(tr.rotation) ? tr.rotation : 0
      }));
      selectedStateId = null;
      selectedTransitionId = null;
      arrowSourceId = null;
      nextId = computeNextId() + 2;
      setTool("select");
      fitView();
      render();
      notifySelection();
      if (!options.silent) onChange();
    }

    return {
      loadLevel,
      loadSolution,
      setDiagramData,
      clearDiagram,
      setTool,
      render,
      undo,
      redo,
      recordHistory: function () { pushHistory(); },
      getSelectedTransition: getSelectedTransitionInfo,
      editSelectedTransition,
      getData: function () { return { states, transitions }; },
      zoomIn: function () { zoom = Math.min(1.6, zoom + 0.15); applyTransform(); },
      zoomOut: function () { zoom = Math.max(0.45, zoom - 0.15); applyTransform(); },
      zoomReset: fitView
    };
  }

  return { createController };
})();
