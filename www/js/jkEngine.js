window.JKEngine = (function () {
  const COMP_DEFS = {
    JK: {
      w: 96, h: 106, label: "FF JK",
      pins: [
        { name: "J", dir: "in", x: 0, y: 26 },
        { name: "CLK", dir: "in", x: 0, y: 53 },
        { name: "K", dir: "in", x: 0, y: 80 },
        { name: "PRN", dir: "in", x: 48, y: 0 },
        { name: "CLRN", dir: "in", x: 48, y: 106 },
        { name: "Q", dir: "out", x: 96, y: 30 },
        { name: "Qn", dir: "out", x: 96, y: 76 }
      ]
    },
    NAND2: {
      w: 72, h: 52, label: "NAND2",
      pins: [
        { name: "IN0", dir: "in", x: 0, y: 14 },
        { name: "IN1", dir: "in", x: 0, y: 38 },
        { name: "OUT", dir: "out", x: 72, y: 26 }
      ]
    },
    NAND3: {
      w: 76, h: 64, label: "NAND3",
      pins: [
        { name: "IN0", dir: "in", x: 0, y: 14 },
        { name: "IN1", dir: "in", x: 0, y: 32 },
        { name: "IN2", dir: "in", x: 0, y: 50 },
        { name: "OUT", dir: "out", x: 76, y: 32 }
      ]
    },
    NAND4: {
      w: 78, h: 76, label: "NAND4",
      pins: [
        { name: "IN0", dir: "in", x: 0, y: 14 },
        { name: "IN1", dir: "in", x: 0, y: 30 },
        { name: "IN2", dir: "in", x: 0, y: 46 },
        { name: "IN3", dir: "in", x: 0, y: 62 },
        { name: "OUT", dir: "out", x: 78, y: 38 }
      ]
    },
    NAND6: {
      w: 82, h: 100, label: "NAND6",
      pins: [
        { name: "IN0", dir: "in", x: 0, y: 12 },
        { name: "IN1", dir: "in", x: 0, y: 27 },
        { name: "IN2", dir: "in", x: 0, y: 42 },
        { name: "IN3", dir: "in", x: 0, y: 57 },
        { name: "IN4", dir: "in", x: 0, y: 72 },
        { name: "IN5", dir: "in", x: 0, y: 87 },
        { name: "OUT", dir: "out", x: 82, y: 50 }
      ]
    },
    AND2: {
      w: 72, h: 52, label: "AND2",
      pins: [
        { name: "IN0", dir: "in", x: 0, y: 14 },
        { name: "IN1", dir: "in", x: 0, y: 38 },
        { name: "OUT", dir: "out", x: 72, y: 26 }
      ]
    },
    OR2: {
      w: 72, h: 52, label: "OR2",
      pins: [
        { name: "IN0", dir: "in", x: 0, y: 14 },
        { name: "IN1", dir: "in", x: 0, y: 38 },
        { name: "OUT", dir: "out", x: 72, y: 26 }
      ]
    },
    NOT: {
      w: 58, h: 40, label: "NOT",
      pins: [
        { name: "IN0", dir: "in", x: 0, y: 20 },
        { name: "OUT", dir: "out", x: 58, y: 20 }
      ]
    },
    VCC: {
      w: 44, h: 32, label: "VCC",
      pins: [{ name: "OUT", dir: "out", x: 22, y: 32 }]
    },
    GND: {
      w: 44, h: 32, label: "GND",
      pins: [{ name: "OUT", dir: "out", x: 22, y: 0 }]
    },
    INPUT: {
      w: 84, h: 36, label: "IN",
      pins: [{ name: "OUT", dir: "out", x: 84, y: 18 }]
    },
    PROBE: {
      w: 78, h: 38, label: "OUT",
      pins: [{ name: "IN", dir: "in", x: 39, y: 0 }]
    }
  };

  function createCircuitSim(comps, wires, levelInstance) {
    const allComps = {};
    const ffState = {};
    const inputVals = {};

    for (const inp of levelInstance.inputs) {
      allComps[inp.id] = { id: inp.id, type: "INPUT", label: inp.label };
      if (inp.id === "IN_VCC") inputVals[inp.id] = 1;
      else if (inp.id === "IN_GND") inputVals[inp.id] = 0;
      else if (inp.id === "IN_CLR") inputVals[inp.id] = 1;
      else inputVals[inp.id] = 0;
    }
    for (const pr of levelInstance.probes) {
      allComps[pr.id] = { id: pr.id, type: "PROBE", label: pr.label };
    }
    for (const c of comps) {
      allComps[c.id] = c;
      if (c.type === "JK") {
        ffState[c.id] = { q: 0, prevClk: 0 };
      }
    }

    const driverOf = {};
    for (const w of wires) {
      driverOf[w.to] = w.from;
    }

    const pinVals = {};

    function getPin(key) {
      if (driverOf[key]) {
        const drv = driverOf[key];
        return pinVals[drv] !== undefined ? pinVals[drv] : null;
      }
      return pinVals[key] !== undefined ? pinVals[key] : null;
    }

    function syncPrevClks() {
      for (const id of Object.keys(ffState)) {
        const curClk = getPin(id + ":CLK");
        ffState[id].prevClk = curClk === null ? 0 : curClk;
      }
    }

    function refreshOutputs() {
      for (const c of Object.values(allComps)) {
        if (c.type === "INPUT") {
          pinVals[c.id + ":OUT"] = inputVals[c.id] !== undefined ? inputVals[c.id] : 0;
        } else if (c.type === "VCC") {
          pinVals[c.id + ":OUT"] = 1;
        } else if (c.type === "GND") {
          pinVals[c.id + ":OUT"] = 0;
        } else if (c.type === "JK") {
          const st = ffState[c.id];
          pinVals[c.id + ":Q"] = st.q;
          pinVals[c.id + ":Qn"] = st.q ? 0 : 1;
        }
      }
    }

    function evalGatesAndAsync() {
      refreshOutputs();
      let asyncFired = false;
      for (let pass = 0; pass < 24; pass++) {
        let changed = false;

        for (const c of Object.values(allComps)) {
          if (c.type === "NOT") {
            const v0 = getPin(c.id + ":IN0");
            const out = v0 === null ? 1 : (v0 ? 0 : 1);
            if (pinVals[c.id + ":OUT"] !== out) { pinVals[c.id + ":OUT"] = out; changed = true; }
          } else if (c.type === "AND2") {
            const a = getPin(c.id + ":IN0");
            const b = getPin(c.id + ":IN1");
            const out = (a === 1 && b === 1) ? 1 : 0;
            if (pinVals[c.id + ":OUT"] !== out) { pinVals[c.id + ":OUT"] = out; changed = true; }
          } else if (c.type === "OR2") {
            const a = getPin(c.id + ":IN0");
            const b = getPin(c.id + ":IN1");
            const out = (a === 1 || b === 1) ? 1 : 0;
            if (pinVals[c.id + ":OUT"] !== out) { pinVals[c.id + ":OUT"] = out; changed = true; }
          } else if (c.type.startsWith("NAND")) {
            const cnt = parseInt(c.type.slice(4), 10);
            let allOne = true;
            for (let idx = 0; idx < cnt; idx++) {
              const vi = getPin(c.id + ":IN" + idx);
              if (vi !== 1) { allOne = false; break; }
            }
            const out = allOne ? 0 : 1;
            if (pinVals[c.id + ":OUT"] !== out) { pinVals[c.id + ":OUT"] = out; changed = true; }
          }
        }

        for (const c of Object.values(allComps)) {
          if (c.type !== "JK") continue;
          const prn = getPin(c.id + ":PRN");
          const clrn = getPin(c.id + ":CLRN");
          if (prn === 0 && clrn === 0) {
            throw new Error(
              "ESTADO PROIBIDO NO FLIP-FLOP JK (" + (c.label || c.id) + "): PRN=0 e CLRN=0 ao mesmo tempo! " +
              "Como PRESET e CLEAR são ativos em baixo, nunca podem ficar em 0 simultaneamente."
            );
          }
          const st = ffState[c.id];
          if (clrn === 0 && prn !== 0) {
            asyncFired = true;
            if (st.q !== 0) { st.q = 0; changed = true; }
          } else if (prn === 0 && clrn !== 0) {
            asyncFired = true;
            if (st.q !== 1) { st.q = 1; changed = true; }
          }
          pinVals[c.id + ":Q"] = st.q;
          pinVals[c.id + ":Qn"] = st.q ? 0 : 1;
        }

        for (const pr of levelInstance.probes) {
          pinVals[pr.id + ":IN"] = getPin(pr.id + ":IN");
        }

        if (!changed) break;
      }
      return asyncFired;
    }

    function propagateEdges() {
      for (let ripple = 0; ripple < 16; ripple++) {
        evalGatesAndAsync();
        const toToggle = [];

        for (const c of Object.values(allComps)) {
          if (c.type !== "JK") continue;
          const st = ffState[c.id];
          const curClk = getPin(c.id + ":CLK");
          const prev = st.prevClk;
          st.prevClk = curClk === null ? 0 : curClk;

          if (prev === 1 && curClk === 0) {
            const prn = getPin(c.id + ":PRN");
            const clrn = getPin(c.id + ":CLRN");
            if (prn === 1 && clrn === 1) {
              const j = getPin(c.id + ":J") || 0;
              const k = getPin(c.id + ":K") || 0;
              let nextQ = st.q;
              if (j === 0 && k === 1) nextQ = 0;
              else if (j === 1 && k === 0) nextQ = 1;
              else if (j === 1 && k === 1) nextQ = st.q ? 0 : 1;
              if (nextQ !== st.q) toToggle.push({ id: c.id, nextQ });
            }
          }
        }

        if (toToggle.length === 0) break;
        for (const item of toToggle) {
          ffState[item.id].q = item.nextQ;
        }
        const asyncHappened = evalGatesAndAsync();
        if (asyncHappened) {
          syncPrevClks();
          break;
        }
      }
      evalGatesAndAsync();
    }

    function setInput(id, val) {
      inputVals[id] = val ? 1 : 0;
      propagateEdges();
    }

    function pulseClock(clkId) {
      const target = clkId || "IN_CLK";
      setInput(target, 1);
      setInput(target, 0);
    }

    function resetAllFF(val) {
      for (const id of Object.keys(ffState)) {
        ffState[id].q = val || 0;
        ffState[id].prevClk = 0;
      }
      evalGatesAndAsync();
      for (const id of Object.keys(ffState)) {
        const curClk = getPin(id + ":CLK");
        ffState[id].prevClk = curClk === null ? 0 : curClk;
      }
    }

    function getProbeVal(probeId) {
      const v = getPin(probeId + ":IN");
      return v === null ? 0 : v;
    }

    function getBusValue() {
      let val = 0;
      for (let i = 0; i < levelInstance.probes.length; i++) {
        const pr = levelInstance.probes[i];
        const bit = getProbeVal(pr.id);
        const m = /^OUT_Q(\d+)$/.exec(pr.id);
        if (m) {
          val |= (bit << parseInt(m[1], 10));
        } else {
          val |= (bit << i);
        }
      }
      return val;
    }

    evalGatesAndAsync();
    for (const id of Object.keys(ffState)) {
      const curClk = getPin(id + ":CLK");
      ffState[id].prevClk = curClk === null ? 0 : curClk;
    }

    return {
      pinVals,
      ffState,
      inputVals,
      setInput,
      pulseClock,
      resetAllFF,
      getPin,
      getProbeVal,
      getBusValue,
      evalGatesAndAsync
    };
  }

  function validateCircuit(comps, wires, levelInstance) {
    const driverOf = {};
    for (const w of wires) driverOf[w.to] = w.from;

    const jkComps = comps.filter(c => c.type === "JK");
    if (jkComps.length === 0) {
      return {
        ok: false,
        title: "Nenhum Flip-Flop JK na prancheta",
        details: "Adicione os Flip-Flops JK pela barra de ferramentas esquerda (🔲 FF JK) e conecte pino a pino usando 🔌 Fio."
      };
    }

    for (const pr of levelInstance.probes) {
      if (!driverOf[pr.id + ":IN"]) {
        return {
          ok: false,
          title: "Saída desconectada",
          details: "O terminal de saída '" + pr.label + "' não está conectado a nenhum pino."
        };
      }
    }

    for (const jk of jkComps) {
      for (const reqPin of ["J", "K", "CLK", "PRN", "CLRN"]) {
        if (!driverOf[jk.id + ":" + reqPin]) {
          return {
            ok: false,
            title: "Pino desconectado em " + (jk.label || jk.id),
            details: "O pino '" + reqPin + "' do " + (jk.label || jk.id) +
              " está flutuando! Lembre-se: PRN e CLRN são ativos em 0 (ligue em VCC=1 quando não usados)."
          };
        }
      }
    }

    const t = levelInstance.testType;
    const cfg = levelInstance.testConfig;

    try {
      const sim = createCircuitSim(comps, wires, levelInstance);

      if (t === "counter") {
        sim.resetAllFF(0);
        // If startVal > 0, allow circuit to settle/step into valid range [startVal..endVal]
        const span = cfg.endVal - cfg.startVal + 1;
        let aligned = false;
        const maxWarmup = (1 << cfg.bits) + 4;
        for (let w = 0; w < maxWarmup; w++) {
          const cur = sim.getBusValue();
          if (cur === cfg.startVal) { aligned = true; break; }
          sim.pulseClock("IN_CLK");
        }
        if (!aligned) {
          return {
            ok: false,
            title: "Contador não atinge o valor inicial " + cfg.startVal,
            details: "Após " + maxWarmup + " pulsos de clock, a saída não alcançou o início da contagem (" +
              cfg.startVal + "). Verifique as conexões de PRESET (PRN), CLEAR (CLRN) e da porta NAND."
          };
        }

        const seq = [sim.getBusValue()];
        for (let step = 1; step <= span * 2; step++) {
          sim.pulseClock("IN_CLK");
          const got = sim.getBusValue();
          seq.push(got);
          const expected = cfg.startVal + (step % span);
          if (got !== expected) {
            return {
              ok: false,
              title: "Sequência de contagem incorreta no pulso #" + step,
              details: "Esperado valor " + expected + " (" + expected.toString(2).padStart(cfg.bits, "0") +
                "₂), mas a saída mostrou " + got + " (" + got.toString(2).padStart(cfg.bits, "0") +
                "₂).\nSequência obtida até a falha: " + seq.slice(-10).join(" → ")
            };
          }
        }
        return {
          ok: true,
          title: "Contador JK Aprovado!",
          details: "Contagem verificada por 2 ciclos completos: " + cfg.startVal + " até " + cfg.endVal +
            " sem estados proibidos (PRN=CLRN=0) nem valores fora da faixa."
        };
      }

      if (t === "counter_down") {
        sim.resetAllFF(0);
        const mod = cfg.maxVal + 1;
        let prev = sim.getBusValue();
        const trace = [prev];
        for (let step = 1; step <= mod * 2; step++) {
          sim.pulseClock("IN_CLK");
          const cur = sim.getBusValue();
          trace.push(cur);
          const expected = (prev - 1 + mod) % mod;
          if (cur !== expected) {
            return {
              ok: false,
              title: "Contagem decrescente incorreta no pulso #" + step,
              details: "Após " + prev + ", era esperado " + expected + ", mas o circuito gerou " + cur +
                ".\nSequência: " + trace.slice(-8).join(" → ")
            };
          }
          prev = cur;
        }
        return {
          ok: true,
          title: "Contador Decrescente Aprovado!",
          details: "Contagem decrescente verificada por 2 ciclos completos (" + cfg.maxVal + " → 0)."
        };
      }

      if (t === "divfreq_jk") {
        sim.resetAllFF(0);
        const total = 128;
        const edges = { OUT_F: 0, OUT_G: 0, OUT_H: 0 };
        const prev = {
          OUT_F: sim.getProbeVal("OUT_F"),
          OUT_G: sim.getProbeVal("OUT_G"),
          OUT_H: sim.getProbeVal("OUT_H")
        };
        for (let c = 0; c < total; c++) {
          sim.pulseClock("IN_CLK");
          for (const id of ["OUT_F", "OUT_G", "OUT_H"]) {
            const cur = sim.getProbeVal(id);
            if (prev[id] === 0 && cur === 1) edges[id]++;
            prev[id] = cur;
          }
        }
        const eF = total / cfg.dF;
        const eG = total / cfg.dG;
        const eH = total / cfg.dH;
        if (edges.OUT_F !== eF || edges.OUT_G !== eG || edges.OUT_H !== eH) {
          return {
            ok: false,
            title: "Frequências incorretas nas saídas F, G e H",
            details: "Em 128 pulsos de CLK, esperado bordas F=" + eF + " (÷" + cfg.dF + "), G=" + eG +
              " (÷" + cfg.dG + "), H=" + eH + " (÷" + cfg.dH + "), mas obtido F=" + edges.OUT_F +
              ", G=" + edges.OUT_G + ", H=" + edges.OUT_H + "."
          };
        }
        return { ok: true, title: "Divisor de Frequência JK Aprovado!", details: "Saídas F, G e H dividindo exatamente por " + cfg.dF + ", " + cfg.dG + " e " + cfg.dH + "." };
      }

      if (t === "shift_right") {
        sim.resetAllFF(0);
        const bitsIn = [1, 0, 1, 1, 0, 0];
        let reg = [0, 0, 0, 0]; // [X3, X2, X1, X0]
        for (let i = 0; i < bitsIn.length; i++) {
          const d = bitsIn[i];
          sim.setInput("IN_DATA", d);
          sim.pulseClock("IN_CLK");
          reg = [d, reg[0], reg[1], reg[2]];
          const got = [
            sim.getProbeVal("OUT_X3"),
            sim.getProbeVal("OUT_X2"),
            sim.getProbeVal("OUT_X1"),
            sim.getProbeVal("OUT_X0")
          ];
          if (got.join("") !== reg.join("")) {
            return {
              ok: false,
              title: "Shift Right falhou no pulso #" + (i + 1),
              details: "Com DATA_IN=" + d + ", esperado X3..X0 = " + reg.join("") + ", mas o circuito gerou " + got.join("") +
                ". Verifique se todos os FFs compartilham o mesmo CLK e se ~DATA_IN entra no K de X3."
            };
          }
        }
        return {
          ok: true,
          title: "Registrador Shift Right (÷ 4) Aprovado!",
          details: "Entrada serial 1011→00 deslocada corretamente para a direita bit a bit (após 2 deslocamentos: 1011₂ ÷ 4 = quociente 0010₂, resto 11₂)!"
        };
      }

      if (t === "reversible") {
        sim.resetAllFF(0);
        sim.setInput("IN_X", 0);
        let prev = sim.getBusValue();
        for (let s = 1; s <= 10; s++) {
          sim.pulseClock("IN_CLK");
          const cur = sim.getBusValue();
          if (cur !== (prev + 1) % 8) {
            return {
              ok: false,
              title: "Modo Crescente (X=0) falhou no pulso #" + s,
              details: "Com X=0, esperado " + ((prev + 1) % 8) + " após " + prev + ", mas obtido " + cur + "."
            };
          }
          prev = cur;
        }
        sim.setInput("IN_X", 1);
        prev = sim.getBusValue();
        for (let s = 1; s <= 10; s++) {
          sim.pulseClock("IN_CLK");
          const cur = sim.getBusValue();
          if (cur !== (prev + 7) % 8) {
            return {
              ok: false,
              title: "Modo Decrescente (X=1) falhou no pulso #" + s,
              details: "Com X=1, esperado " + ((prev + 7) % 8) + " após " + prev + ", mas obtido " + cur + "."
            };
          }
          prev = cur;
        }
        return { ok: true, title: "Contador Reversível Aprovado!", details: "Contagem crescente (X=0) e decrescente (X=1) validadas com sucesso!" };
      }

      if (t === "pulse_detector") {
        sim.setInput("IN_S1", 0);
        sim.setInput("IN_CLR", 0);
        sim.setInput("IN_CLR", 1);
        if (sim.getProbeVal("OUT_DET") !== 0) {
          return { ok: false, title: "Reset falhou", details: "Após CLR_N=0→1 sem pulso em S1, DET deveria ser 0." };
        }
        sim.setInput("IN_S1", 1);
        if (sim.getProbeVal("OUT_DET") !== 0) {
          return { ok: false, title: "Disparou apenas na subida (0→1)", details: "DET foi para 1 antes de S1 descer (1→0). Só deve ativar após o pulso completo 0→1→0!" };
        }
        sim.setInput("IN_S1", 0);
        if (sim.getProbeVal("OUT_DET") !== 1) {
          return { ok: false, title: "Não detectou pulso completo 0→1→0", details: "Após S1 completar 0→1→0, DET deveria ir para 1 (obtido: 0)." };
        }
        sim.setInput("IN_S1", 1);
        sim.setInput("IN_S1", 0);
        if (sim.getProbeVal("OUT_DET") !== 1) {
          return { ok: false, title: "Perdeu a trava no 2º pulso", details: "Mesmo com novo pulso em S1, DET deve permanecer travado em 1 até CLR_N=0 (use J=1, K=0 nos FFs)." };
        }
        sim.setInput("IN_CLR", 0);
        if (sim.getProbeVal("OUT_DET") !== 0) {
          return { ok: false, title: "CLR_N não zerou DET", details: "Quando CLR_N vai para 0, os FFs devem zerar e DET voltar para 0." };
        }
        return { ok: true, title: "Detector de Pulso 0→1→0 Aprovado!", details: "Detecta exatamente subida + descida, trava em 1 até reset e limpa com CLR_N=0." };
      }
    } catch (err) {
      return { ok: false, title: "Erro na Simulação do Circuito JK", details: err.message };
    }

    return { ok: true, title: "Circuito Aprovado!", details: "Simulação OK." };
  }

  function createWorkbenchController(opts) {
    const viewport = opts.viewport;
    const sheet = opts.sheet;
    const svg = opts.svg;
    const compLayer = opts.compLayer;
    const onStatus = opts.onStatus || function () {};
    const onProbeUpdate = opts.onProbeUpdate || function () {};
    const onHistoryChange = opts.onHistoryChange || function () {};
    const onChange = opts.onChange || function () {};

    const MAX_HISTORY = 50;
    let levelInstance = null;
    let comps = [];
    let wires = [];
    let undoStack = [];
    let redoStack = [];
    let activeTool = "select";
    let wireStart = null;
    let zoom = 0.85;
    let panX = 12;
    let panY = 12;
    let nextId = 1;
    let liveSim = null;
    let selectedCompId = null;

    function cloneSnapshot() {
      return JSON.stringify({ comps: comps, wires: wires });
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
      comps = data.comps || [];
      wires = data.wires || [];
      wireStart = null;
      if (selectedCompId && !comps.some(c => c.id === selectedCompId)) selectedCompId = null;
      rebuildSim(true);
      render();
      notifyHistory();
      onChange();
    }

    function undo() {
      if (undoStack.length === 0) return false;
      redoStack.push(cloneSnapshot());
      restoreSnapshot(undoStack.pop());
      onStatus("↩ Ação desfeita na bancada.");
      return true;
    }

    function redo() {
      if (redoStack.length === 0) return false;
      undoStack.push(cloneSnapshot());
      restoreSnapshot(redoStack.pop());
      onStatus("↪ Ação refeita na bancada.");
      return true;
    }

    function getAllEntities() {
      const list = [];
      if (!levelInstance) return list;
      for (const inp of levelInstance.inputs) {
        list.push({ id: inp.id, type: "INPUT", x: inp.x, y: inp.y, label: inp.label, fixed: true });
      }
      for (const pr of levelInstance.probes) {
        list.push({ id: pr.id, type: "PROBE", x: pr.x, y: pr.y, label: pr.label, fixed: true });
      }
      return list.concat(comps);
    }

    function getPinAbsPos(pinKey) {
      const parts = pinKey.split(":");
      const compId = parts[0];
      const pinName = parts[1];
      const ent = getAllEntities().find(e => e.id === compId);
      if (!ent) return null;
      const def = COMP_DEFS[ent.type];
      const pin = def.pins.find(p => p.name === pinName);
      if (!pin) return null;
      return { x: ent.x + pin.x, y: ent.y + pin.y, dir: pin.dir };
    }

    function applyTransform() {
      sheet.style.transform = "translate(" + panX + "px," + panY + "px) scale(" + zoom + ")";
      const lbl = document.getElementById("jkZoomLabel");
      if (lbl) lbl.textContent = Math.round(zoom * 100) + "%";
    }

    function fitView() {
      const vw = viewport.clientWidth || 340;
      const vh = viewport.clientHeight || 420;
      zoom = Math.max(0.45, Math.min(1.0, vw / 620));
      panX = 8;
      panY = 8;
      applyTransform();
    }

    function rebuildSim(keepInputVals) {
      const prevIn = liveSim ? Object.assign({}, liveSim.inputVals) : null;
      try {
        liveSim = createCircuitSim(comps, wires, levelInstance);
        if (keepInputVals && prevIn) {
          for (const [k, v] of Object.entries(prevIn)) {
            if (k !== "IN_VCC" && k !== "IN_GND") liveSim.setInput(k, v);
          }
        }
        updateReadout();
      } catch (err) {
        onStatus("⚠️ " + err.message);
      }
    }

    function updateReadout() {
      if (!liveSim || !levelInstance) return;
      const parts = levelInstance.probes.map(p => p.label.split(" ")[0] + "=" + liveSim.getProbeVal(p.id));
      const allQ = levelInstance.probes.every(p => p.id.startsWith("OUT_Q"));
      let text = parts.join(" ");
      if (allQ) {
        const val = liveSim.getBusValue();
        text = "Q=" + val.toString(2).padStart(levelInstance.probes.length, "0") + " (" + val + ")";
      }
      onProbeUpdate(text);
    }

    function renderSvgComponent(ent) {
      const def = COMP_DEFS[ent.type];
      if (ent.type === "JK") {
        return `<svg width="${def.w}" height="${def.h}" viewBox="0 0 ${def.w} ${def.h}">
          <rect x="10" y="10" width="76" height="86" fill="#fff8dc" stroke="#000" stroke-width="2"/>
          <text x="48" y="23" text-anchor="middle" font-size="9" font-weight="bold" fill="#800000">PRN</text>
          <circle cx="48" cy="7" r="4" fill="#fff" stroke="#000" stroke-width="1.5"/>
          <text x="48" y="92" text-anchor="middle" font-size="9" font-weight="bold" fill="#800000">CLRN</text>
          <circle cx="48" cy="99" r="4" fill="#fff" stroke="#000" stroke-width="1.5"/>
          <text x="16" y="30" font-size="11" font-weight="bold">J</text>
          <text x="16" y="84" font-size="11" font-weight="bold">K</text>
          <circle cx="7" cy="53" r="3.5" fill="#fff" stroke="#000" stroke-width="1.5"/>
          <polygon points="10,48 18,53 10,58" fill="none" stroke="#000" stroke-width="1.5"/>
          <text x="80" y="34" text-anchor="end" font-size="11" font-weight="bold" fill="#000080">Q</text>
          <text x="80" y="80" text-anchor="end" font-size="11" font-weight="bold" fill="#000080">Q'</text>
          <text x="48" y="57" text-anchor="middle" font-size="10" font-weight="bold" fill="#333">${ent.label || "JK"}</text>
        </svg>`;
      }
      if (ent.type.startsWith("NAND") || ent.type === "AND2") {
        const hasBubble = ent.type.startsWith("NAND");
        return `<svg width="${def.w}" height="${def.h}" viewBox="0 0 ${def.w} ${def.h}">
          <path d="M 10 6 L ${def.w - 30} 6 A ${def.h/2 - 6} ${def.h/2 - 6} 0 0 1 ${def.w - 30} ${def.h - 6} L 10 ${def.h - 6} Z" fill="#d8eeff" stroke="#000" stroke-width="2"/>
          ${hasBubble ? `<circle cx="${def.w - 7}" cy="${def.h/2}" r="4.5" fill="#fff" stroke="#000" stroke-width="2"/>` : ""}
          <text x="${(def.w - 14)/2}" y="${def.h/2 + 4}" text-anchor="middle" font-size="9" font-weight="bold">${ent.type}</text>
        </svg>`;
      }
      if (ent.type === "OR2") {
        return `<svg width="${def.w}" height="${def.h}" viewBox="0 0 ${def.w} ${def.h}">
          <path d="M 10 6 Q 22 26 10 46 L 34 46 Q 56 46 64 26 Q 56 6 34 6 Z" fill="#e8ffd8" stroke="#000" stroke-width="2"/>
          <text x="36" y="30" text-anchor="middle" font-size="10" font-weight="bold">OR</text>
        </svg>`;
      }
      if (ent.type === "NOT") {
        return `<svg width="${def.w}" height="${def.h}" viewBox="0 0 ${def.w} ${def.h}">
          <polygon points="8,6 44,20 8,34" fill="#ffe8d8" stroke="#000" stroke-width="2"/>
          <circle cx="49" cy="20" r="4.5" fill="#fff" stroke="#000" stroke-width="2"/>
          <text x="21" y="23" text-anchor="middle" font-size="8" font-weight="bold">NOT</text>
        </svg>`;
      }
      if (ent.type === "VCC") {
        return `<svg width="${def.w}" height="${def.h}" viewBox="0 0 ${def.w} ${def.h}">
          <rect x="2" y="2" width="40" height="22" fill="#ffd0d0" stroke="#800000" stroke-width="2"/>
          <text x="22" y="17" text-anchor="middle" font-size="10" font-weight="bold" fill="#800000">VCC 1</text>
        </svg>`;
      }
      if (ent.type === "GND") {
        return `<svg width="${def.w}" height="${def.h}" viewBox="0 0 ${def.w} ${def.h}">
          <rect x="2" y="8" width="40" height="22" fill="#d0e0ff" stroke="#000080" stroke-width="2"/>
          <text x="22" y="23" text-anchor="middle" font-size="10" font-weight="bold" fill="#000080">GND 0</text>
        </svg>`;
      }
      if (ent.type === "INPUT") {
        const val = liveSim ? (liveSim.inputVals[ent.id] || 0) : 0;
        const fill = val ? "#ffcccc" : "#d8e8ff";
        return `<svg width="${def.w}" height="${def.h}" viewBox="0 0 ${def.w} ${def.h}">
          <polygon points="2,4 66,4 80,18 66,32 2,32" fill="${fill}" stroke="#000" stroke-width="2"/>
          <text x="36" y="22" text-anchor="middle" font-size="10" font-weight="bold">${ent.label}</text>
        </svg>`;
      }
      if (ent.type === "PROBE") {
        const val = liveSim ? liveSim.getProbeVal(ent.id) : 0;
        const fill = val ? "#90ff90" : "#e8e8e8";
        return `<svg width="${def.w}" height="${def.h}" viewBox="0 0 ${def.w} ${def.h}">
          <rect x="2" y="6" width="74" height="30" rx="4" fill="${fill}" stroke="#000" stroke-width="2"/>
          <text x="39" y="20" text-anchor="middle" font-size="10" font-weight="bold">${ent.label}</text>
          <text x="39" y="32" text-anchor="middle" font-size="11" font-weight="bold" fill="#000080">${val}</text>
        </svg>`;
      }
      return "";
    }

    function render() {
      compLayer.innerHTML = "";
      svg.innerHTML = "";

      const wireColors = ["#000080", "#800000", "#006400", "#800080", "#804000", "#006060"];
      wires.forEach((w, idx) => {
        const p1 = getPinAbsPos(w.from);
        const p2 = getPinAbsPos(w.to);
        if (!p1 || !p2) return;
        const val = liveSim ? liveSim.pinVals[w.from] : null;
        const color = val === 1 ? "#d00000" : val === 0 ? "#0040c0" : wireColors[idx % wireColors.length];
        const midX = p1.x + (p2.x - p1.x) * 0.5;
        const d = "M " + p1.x + " " + p1.y + " L " + midX + " " + p1.y + " L " + midX + " " + p2.y + " L " + p2.x + " " + p2.y;

        const hitPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
        hitPath.setAttribute("d", d);
        hitPath.setAttribute("fill", "none");
        hitPath.setAttribute("stroke", "transparent");
        hitPath.setAttribute("stroke-width", "14");
        hitPath.style.cursor = activeTool === "erase" ? "pointer" : "default";
        hitPath.addEventListener("pointerdown", function (ev) {
          if (activeTool === "erase") {
            ev.stopPropagation();
            pushHistory();
            wires.splice(idx, 1);
            rebuildSim(true);
            render();
            onChange();
            onStatus("Fio removido.");
          }
        });

        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", d);
        path.setAttribute("fill", "none");
        path.setAttribute("stroke", color);
        path.setAttribute("stroke-width", "2.5");
        path.setAttribute("pointer-events", "none");

        svg.appendChild(path);
        svg.appendChild(hitPath);
      });

      const entities = getAllEntities();
      for (const ent of entities) {
        const def = COMP_DEFS[ent.type];
        const el = document.createElement("div");
        el.className = "jk-comp" + (selectedCompId === ent.id ? " selected" : "");
        el.style.left = ent.x + "px";
        el.style.top = ent.y + "px";
        el.style.width = def.w + "px";
        el.style.height = def.h + "px";
        el.style.pointerEvents = "auto";
        el.innerHTML = renderSvgComponent(ent);

        el.addEventListener("pointerdown", function (ev) {
          if (ev.target.classList.contains("jk-pin")) return;
          ev.stopPropagation();
          if (activeTool === "erase") {
            if (ent.fixed) {
              onStatus("Terminais fixos de entrada/saída não podem ser apagados.");
              return;
            }
            pushHistory();
            comps = comps.filter(c => c.id !== ent.id);
            wires = wires.filter(w => !w.from.startsWith(ent.id + ":") && !w.to.startsWith(ent.id + ":"));
            rebuildSim(true);
            render();
            onChange();
            onStatus("Peça removida.");
            return;
          }
          if (activeTool === "select") {
            selectedCompId = ent.id;
            startDragComp(ent, ev);
          }
        });

        for (const pin of def.pins) {
          const pinKey = ent.id + ":" + pin.name;
          const pinEl = document.createElement("div");
          const val = liveSim ? liveSim.getPin(pinKey) : null;
          let cls = "jk-pin " + (pin.dir === "out" ? "out-pin" : "in-pin");
          if (val === 1) cls += " pin-high";
          else if (val === 0) cls += " pin-low";
          if (wireStart && wireStart.key === pinKey) cls += " pin-active";
          pinEl.className = cls;
          pinEl.style.left = pin.x + "px";
          pinEl.style.top = pin.y + "px";
          pinEl.title = ent.label + "." + pin.name;
          pinEl.addEventListener("pointerdown", function (ev) {
            ev.stopPropagation();
            handlePinTap(pinKey, pin.dir, ent.label + "." + pin.name);
          });
          el.appendChild(pinEl);
        }

        compLayer.appendChild(el);
      }
      updateReadout();
    }

    function handlePinTap(pinKey, dir, niceName) {
      if (activeTool === "erase") {
        const beforeSnap = cloneSnapshot();
        const before = wires.length;
        wires = wires.filter(w => w.from !== pinKey && w.to !== pinKey);
        if (wires.length !== before) {
          pushHistory(beforeSnap);
          rebuildSim(true);
          render();
          onChange();
          onStatus("Fios do pino " + niceName + " apagados.");
        }
        return;
      }

      if (!wireStart) {
        wireStart = { key: pinKey, dir: dir, niceName: niceName };
        setTool("wire");
        onStatus("Pino selecionado: " + niceName + " → toque no pino de destino.");
        render();
        return;
      }

      if (wireStart.key === pinKey) {
        wireStart = null;
        onStatus("Conexão cancelada.");
        render();
        return;
      }

      if (wireStart.dir === dir) {
        wireStart = { key: pinKey, dir: dir, niceName: niceName };
        onStatus("Selecione um pino " + (dir === "out" ? "de ENTRADA (azul)" : "de SAÍDA (amarelo)") + ".");
        render();
        return;
      }

      const fromKey = wireStart.dir === "out" ? wireStart.key : pinKey;
      const toKey = wireStart.dir === "in" ? wireStart.key : pinKey;
      pushHistory();
      wires = wires.filter(w => w.to !== toKey);
      wires.push({ from: fromKey, to: toKey });
      wireStart = null;
      rebuildSim(true);
      render();
      onChange();
      onStatus("Fio ligado: " + fromKey + " → " + toKey);
    }

    function startDragComp(ent, startEv) {
      const startX = startEv.clientX;
      const startY = startEv.clientY;
      const origX = ent.x;
      const origY = ent.y;
      const beforeSnap = cloneSnapshot();
      let moved = false;

      function onMove(ev) {
        const dx = (ev.clientX - startX) / zoom;
        const dy = (ev.clientY - startY) / zoom;
        const nx = Math.max(0, Math.min(1180, Math.round((origX + dx) / 10) * 10));
        const ny = Math.max(0, Math.min(640, Math.round((origY + dy) / 10) * 10));
        if (nx !== ent.x || ny !== ent.y) {
          ent.x = nx;
          ent.y = ny;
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

    let panState = null;
    viewport.addEventListener("pointerdown", function (ev) {
      if (ev.target.closest(".jk-comp") || ev.target.closest(".jk-pin") || ev.target.closest(".toolbox-reopen-tab")) return;

      if (activeTool.startsWith("add:")) {
        pushHistory();
        const compType = activeTool.slice(4);
        const rect = sheet.getBoundingClientRect();
        const x = Math.round(((ev.clientX - rect.left) / zoom - COMP_DEFS[compType].w / 2) / 10) * 10;
        const y = Math.round(((ev.clientY - rect.top) / zoom - COMP_DEFS[compType].h / 2) / 10) * 10;
        const id = compType.toLowerCase() + "_" + (nextId++);
        const label = compType === "JK" ? "FF" + comps.filter(c => c.type === "JK").length : compType;
        comps.push({ id, type: compType, x: Math.max(10, x), y: Math.max(10, y), label });
        rebuildSim(true);
        render();
        onChange();
        onStatus(label + " adicionado! Arraste ou use 🔌 Fio para conectar.");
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

    function setTool(toolName) {
      activeTool = toolName;
      if (toolName !== "wire") wireStart = null;
      document.querySelectorAll("[data-jk-tool]").forEach(btn => {
        btn.classList.toggle("active", btn.getAttribute("data-jk-tool") === toolName);
      });
    }

    function computeNextId() {
      let maxN = 0;
      comps.forEach(c => {
        const m = /(\d+)$/.exec(c.id || "");
        if (m) maxN = Math.max(maxN, parseInt(m[1], 10));
      });
      return Math.max(maxN + 1, comps.length + 1);
    }

    function loadLevel(lvl, savedCircuit) {
      levelInstance = lvl;
      if (savedCircuit && Array.isArray(savedCircuit.comps)) {
        comps = JSON.parse(JSON.stringify(savedCircuit.comps));
        wires = JSON.parse(JSON.stringify(savedCircuit.wires || []));
      } else {
        comps = [];
        wires = [];
      }
      wireStart = null;
      selectedCompId = null;
      nextId = computeNextId();
      clearHistory();
      setTool("select");
      rebuildSim(false);
      fitView();
      render();
      onStatus(
        comps.length > 0
          ? "Progresso salvo restaurado (" + comps.length + " peças, " + wires.length + " fios)."
          : "Prancheta limpa! Adicione FFs JK e portas pela barra esquerda."
      );
    }

    function loadSolution() {
      if (!levelInstance || !levelInstance.solutionCircuit) return;
      pushHistory();
      comps = JSON.parse(JSON.stringify(levelInstance.solutionCircuit.comps));
      wires = JSON.parse(JSON.stringify(levelInstance.solutionCircuit.wires));
      nextId = comps.length + 10;
      wireStart = null;
      rebuildSim(false);
      fitView();
      render();
      onChange();
      onStatus("Solução de referência carregada na prancheta! Teste com ⚡ Pulso CLK.");
    }

    function clearCircuit() {
      if (comps.length === 0 && wires.length === 0) return;
      pushHistory();
      comps = [];
      wires = [];
      wireStart = null;
      rebuildSim(false);
      render();
      onChange();
      onStatus("Prancheta limpa.");
    }

    function pulseClock() {
      if (!liveSim) rebuildSim(false);
      try {
        const clkId = levelInstance.inputs.some(i => i.id === "IN_CLK") ? "IN_CLK" : levelInstance.inputs[0].id;
        liveSim.pulseClock(clkId);
        render();
        onStatus("Pulso de clock aplicado.");
      } catch (err) {
        onStatus("⚠️ " + err.message);
      }
    }

    function resetSim() {
      if (!liveSim) rebuildSim(false);
      liveSim.resetAllFF(0);
      render();
      onStatus("Flip-Flops zerados na simulação.");
    }

    function toggleInteractiveInput() {
      if (!levelInstance || !levelInstance.interactiveInput) return 0;
      const id = levelInstance.interactiveInput;
      const nextV = liveSim.inputVals[id] ? 0 : 1;
      try {
        liveSim.setInput(id, nextV);
        render();
      } catch (err) {
        onStatus("⚠️ " + err.message);
      }
      return nextV;
    }

    return {
      loadLevel,
      loadSolution,
      clearCircuit,
      setTool,
      undo,
      redo,
      pulseClock,
      resetSim,
      toggleInteractiveInput,
      zoomIn: function () { zoom = Math.min(1.6, zoom + 0.15); applyTransform(); },
      zoomOut: function () { zoom = Math.max(0.4, zoom - 0.15); applyTransform(); },
      zoomReset: fitView,
      getData: function () { return { comps: comps, wires: wires }; },
      validate: function () { return validateCircuit(comps, wires, levelInstance); }
    };
  }

  return {
    COMP_DEFS,
    createCircuitSim,
    validateCircuit,
    createWorkbenchController
  };
})();
