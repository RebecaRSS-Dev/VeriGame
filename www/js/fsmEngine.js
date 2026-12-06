window.FSMEngine = (function () {
  const PALETTE_COLORS = [
    "#ffffff", "#ffffc0", "#d8ffd8", "#d8f0ff", "#ffd8d8", "#f0d8ff", "#ffe4c0",
    "#e0e0e0", "#c0ffff", "#ffc0e8", "#e8ffc0", "#d0d8ff", "#ffd0b0", "#f8f8f8"
  ];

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

    let states = [];
    let transitions = [];
    let activeTool = "select";
    let activeColor = "#ffffff";
    let arrowSourceId = null;
    let selectedStateId = null;
    let zoom = 0.85;
    let panX = 10;
    let panY = 10;
    let nextId = 1;
    let currentLevel = null;

    function initPalette() {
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
            if (st) { st.color = col; render(); }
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
        select: "Arraste estados ou arraste o fundo para mover a folha",
        state: "Toque em qualquer ponto da folha branca para criar um Estado",
        arrow: "Toque no estado de ORIGEM → depois no estado de DESTINO",
        edit: "Toque em uma bolha de estado ou rótulo de seta para editar",
        initial: "Toque em um estado para marcá-lo como Estado Inicial (Reset)",
        erase: "Toque em um estado ou seta para apagar"
      };
      const hintEl = document.getElementById("fsmToolHint");
      if (hintEl) hintEl.textContent = hints[tool] || "";
      render();
    }

    function getStateCenter(st) {
      return { x: st.x + 50, y: st.y + 30 };
    }

    function render() {
      nodesLayer.innerHTML = "";
      svg.innerHTML = `
        <defs>
          <marker id="fsmArrowHead" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
            <polygon points="0 0, 10 3.5, 0 7" fill="#000080" />
          </marker>
          <marker id="fsmResetArrow" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
            <polygon points="0 0, 10 3.5, 0 7" fill="#c00000" />
          </marker>
        </defs>
      `;

      // Initial state reset arrow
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

      // Draw transitions
      transitions.forEach(tr => {
        const sFrom = states.find(s => s.id === tr.from);
        const sTo = states.find(s => s.id === tr.to);
        if (!sFrom || !sTo) return;
        const p1 = getStateCenter(sFrom);
        const p2 = getStateCenter(sTo);

        let d = "";
        let lx = 0, ly = 0;

        if (sFrom.id === sTo.id) {
          d = "M " + (p1.x - 16) + " " + (p1.y - 26) +
              " C " + (p1.x - 42) + " " + (p1.y - 78) + ", " +
              (p1.x + 42) + " " + (p1.y - 78) + ", " +
              (p1.x + 16) + " " + (p1.y - 26);
          lx = p1.x;
          ly = p1.y - 68;
        } else {
          const dx = p2.x - p1.x;
          const dy = p2.y - p1.y;
          const dist = Math.hypot(dx, dy) || 1;
          const ux = dx / dist;
          const uy = dy / dist;
          const hasReverse = transitions.some(o => o.from === tr.to && o.to === tr.from);
          const curve = hasReverse ? 28 : 12;
          const nx = -uy;
          const ny = ux;
          const sx = p1.x + ux * 46 + nx * (hasReverse ? 8 : 0);
          const sy = p1.y + uy * 28 + ny * (hasReverse ? 8 : 0);
          const ex = p2.x - ux * 48 + nx * (hasReverse ? 8 : 0);
          const ey = p2.y - uy * 30 + ny * (hasReverse ? 8 : 0);
          const cx = (sx + ex) / 2 + nx * curve;
          const cy = (sy + ey) / 2 + ny * curve;
          d = "M " + sx + " " + sy + " Q " + cx + " " + cy + " " + ex + " " + ey;
          lx = (sx + 2 * cx + ex) / 4;
          ly = (sy + 2 * cy + ey) / 4;
        }

        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", d);
        path.setAttribute("fill", "none");
        path.setAttribute("stroke", "#000080");
        path.setAttribute("stroke-width", "2");
        path.setAttribute("marker-end", "url(#fsmArrowHead)");
        svg.appendChild(path);

        const hit = document.createElementNS("http://www.w3.org/2000/svg", "path");
        hit.setAttribute("d", d);
        hit.setAttribute("fill", "none");
        hit.setAttribute("stroke", "transparent");
        hit.setAttribute("stroke-width", "16");
        hit.style.cursor = "pointer";
        hit.addEventListener("pointerdown", function (ev) {
          ev.stopPropagation();
          if (activeTool === "erase") {
            transitions = transitions.filter(x => x.id !== tr.id);
            render();
            onChange();
            onStatus("Transição apagada.");
          } else {
            onEditTransition(tr, states, function () { render(); onChange(); });
          }
        });
        svg.appendChild(hit);

        const labelText = tr.cond || "1";
        const boxW = Math.max(30, labelText.length * 6.5 + 10);
        const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        rect.setAttribute("x", lx - boxW / 2);
        rect.setAttribute("y", ly - 10);
        rect.setAttribute("width", boxW);
        rect.setAttribute("height", 17);
        rect.setAttribute("fill", "#ffffe0");
        rect.setAttribute("stroke", "#404040");
        rect.setAttribute("stroke-width", "1");
        rect.style.cursor = "pointer";
        rect.addEventListener("pointerdown", function (ev) {
          ev.stopPropagation();
          if (activeTool === "erase") {
            transitions = transitions.filter(x => x.id !== tr.id);
            render();
            onChange();
          } else {
            onEditTransition(tr, states, function () { render(); onChange(); });
          }
        });
        svg.appendChild(rect);

        const txt = document.createElementNS("http://www.w3.org/2000/svg", "text");
        txt.setAttribute("x", lx);
        txt.setAttribute("y", ly + 2);
        txt.setAttribute("text-anchor", "middle");
        txt.setAttribute("font-size", "10");
        txt.setAttribute("font-family", "Courier New, monospace");
        txt.setAttribute("font-weight", "bold");
        txt.setAttribute("pointer-events", "none");
        txt.textContent = labelText;
        svg.appendChild(txt);
      });

      // Draw state bubbles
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
            states = states.filter(s => s.id !== st.id);
            transitions = transitions.filter(t => t.from !== st.id && t.to !== st.id);
            render();
            onChange();
            onStatus("Estado '" + st.name + "' apagado.");
            return;
          }
          if (activeTool === "initial") {
            states.forEach(s => { s.initial = (s.id === st.id); });
            render();
            onChange();
            onStatus("Estado inicial definido: " + st.name);
            return;
          }
          if (activeTool === "edit") {
            onEditState(st, function () { render(); onChange(); });
            return;
          }
          if (activeTool === "arrow") {
            if (!arrowSourceId) {
              arrowSourceId = st.id;
              render();
              onStatus("Origem: " + st.name + " → toque no estado de destino (ou no mesmo para auto-laço).");
            } else {
              const newTr = { id: "tr_" + (nextId++), from: arrowSourceId, to: st.id, cond: "1" };
              transitions.push(newTr);
              arrowSourceId = null;
              render();
              onChange();
              onEditTransition(newTr, states, function () { render(); onChange(); });
            }
            return;
          }
          selectedStateId = st.id;
          startDragState(st, ev);
        });

        el.addEventListener("dblclick", function (ev) {
          ev.stopPropagation();
          onEditState(st, function () { render(); onChange(); });
        });

        nodesLayer.appendChild(el);
      });
    }

    function escapeHtml(s) {
      return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    }

    function startDragState(st, startEv) {
      const sx = startEv.clientX;
      const sy = startEv.clientY;
      const ox = st.x;
      const oy = st.y;
      function onMove(ev) {
        st.x = Math.max(10, Math.min(840, Math.round((ox + (ev.clientX - sx) / zoom) / 10) * 10));
        st.y = Math.max(10, Math.min(680, Math.round((oy + (ev.clientY - sy) / zoom) / 10) * 10));
        render();
      }
      function onUp() {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      }
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    }

    let panState = null;
    viewport.addEventListener("pointerdown", function (ev) {
      if (ev.target.closest(".fsm-state-node")) return;
      if (activeTool === "state") {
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
      panState = { sx: ev.clientX, sy: ev.clientY, ox: panX, oy: panY };
    });

    window.addEventListener("pointermove", function (ev) {
      if (!panState) return;
      panX = panState.ox + (ev.clientX - panState.sx);
      panY = panState.oy + (ev.clientY - panState.sy);
      applyTransform();
    });
    window.addEventListener("pointerup", function () { panState = null; });

    function loadLevel(lvl) {
      currentLevel = lvl;
      states = [];
      transitions = [];
      selectedStateId = null;
      arrowSourceId = null;
      nextId = 1;
      setTool("state");
      fitView();
      render();
      onChange();
    }

    function loadSolution() {
      if (!currentLevel || !currentLevel.solutionDiagram) return;
      states = JSON.parse(JSON.stringify(currentLevel.solutionDiagram.states));
      transitions = JSON.parse(JSON.stringify(currentLevel.solutionDiagram.transitions));
      nextId = states.length + transitions.length + 10;
      setTool("select");
      fitView();
      render();
      onChange();
    }

    function clearDiagram() {
      states = [];
      transitions = [];
      selectedStateId = null;
      arrowSourceId = null;
      render();
      onChange();
      onStatus("Diagrama limpo.");
    }

    initPalette();

    return {
      loadLevel,
      loadSolution,
      clearDiagram,
      setTool,
      render,
      getData: function () { return { states, transitions }; },
      zoomIn: function () { zoom = Math.min(1.6, zoom + 0.15); applyTransform(); },
      zoomOut: function () { zoom = Math.max(0.45, zoom - 0.15); applyTransform(); },
      zoomReset: fitView
    };
  }

  return { createController };
})();
