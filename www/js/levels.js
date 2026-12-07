window.SDLevels = (function () {
  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function makeFsmLevels() {
    return [
      {
        id: "fsm01",
        type: "fsm",
        title: "FSM 01 — Debouncing de Botão (4 MHz / 30 ms)",
        origin: "Prova 2011.2 Q4",
        difficulty: "Médio",
        defaultParams: { clkMhz: 4, ms: 30 },
        randomize: function () {
          return pick([
            { clkMhz: 4, ms: 30 },
            { clkMhz: 5, ms: 10 },
            { clkMhz: 8, ms: 20 },
            { clkMhz: 10, ms: 15 }
          ]);
        },
        build: function (p) {
          const cycles = p.clkMhz * 1000 * p.ms;
          return {
            params: p,
            cycles: cycles,
            moduleName: "fsm_debouncing",
            clock: "clk",
            reset: null,
            resetActive: 1,
            inputs: [
              { name: "clk", width: 1, desc: p.clkMhz + " MHz" },
              { name: "A", width: 1, desc: "Botão (1=solto, 0=pressionado)" }
            ],
            outputs: [
              { name: "S", width: 1, desc: "LED (alterna a cada clique válido)" }
            ],
            prompt:
              "Implemente em Máquina de Estados (Diagrama + Verilog) um circuito de debouncing para o botão A (ativo em 0, solto em 1) com clock de " +
              p.clkMhz + " MHz e tempo de debouncing de " + p.ms + " ms (" + cycles.toLocaleString("pt-BR") +
              " ciclos). A cada clique estável em A, alterne o LED S (0→1 ou 1→0). Ruídos menores que " +
              p.ms + " ms devem ser ignorados e manter o botão pressionado não pode alternar S duas vezes.",
            hint:
              "Calcule ciclos = " + p.clkMhz + "×10⁶ × " + p.ms + "×10⁻³ = " + cycles +
              ". Use 4, 5 ou 6 estados (ex.: ESPERA → DEBOUNCE → VERIFICA → MUDA_LED → ESPERA_SOLTAR). Use <= nos blocos always @(posedge clk).",
            minStates: 3,
            testType: "debouncing",
            testConfig: { btn: "A", led: "S", cycles: cycles, activeLowBtn: true },
            solutionDiagram: {
              states: [
                { id: "s0", name: "ESPERA", x: 110, y: 120, initial: true, outputs: "S = S", color: "#ffffff" },
                { id: "s1", name: "DEBOUNCE", x: 320, y: 120, initial: false, outputs: "S = S", color: "#ffffc0" },
                { id: "s2", name: "VERIFICA", x: 520, y: 120, initial: false, outputs: "S = S", color: "#d8f0ff" },
                { id: "s3", name: "ACAO", x: 420, y: 290, initial: false, outputs: "S = ~S", color: "#d8ffd8" },
                { id: "s4", name: "SOLTAR", x: 180, y: 290, initial: false, outputs: "S = S", color: "#ffe8e8" }
              ],
              transitions: [
                { id: "t0", from: "s0", to: "s1", cond: "A == 0" },
                { id: "t1", from: "s1", to: "s1", cond: "cont < " + cycles },
                { id: "t2", from: "s1", to: "s2", cond: "cont == " + cycles },
                { id: "t3", from: "s2", to: "s3", cond: "A == 0" },
                { id: "t4", from: "s2", to: "s0", cond: "A == 1" },
                { id: "t5", from: "s3", to: "s4", cond: "1" },
                { id: "t6", from: "s4", to: "s0", cond: "A == 1" }
              ]
            },
            solutionCode:
`module fsm_debouncing (
    input clk,
    input A,
    output reg S
);
    localparam ESPERA = 3'd0,
               DEBOUNCE = 3'd1,
               VERIFICA = 3'd2,
               ACAO = 3'd3,
               SOLTAR = 3'd4;

    reg [2:0] estado_atual;
    reg [31:0] cont;

    initial begin
        estado_atual = ESPERA;
        cont = 0;
        S = 0;
    end

    always @(posedge clk) begin
        case (estado_atual)
            ESPERA: begin
                cont <= 0;
                if (A == 0)
                    estado_atual <= DEBOUNCE;
            end
            DEBOUNCE: begin
                if (cont < ${cycles}) begin
                    cont <= cont + 1;
                end else begin
                    cont <= 0;
                    estado_atual <= VERIFICA;
                end
            end
            VERIFICA: begin
                if (A == 0)
                    estado_atual <= ACAO;
                else
                    estado_atual <= ESPERA;
            end
            ACAO: begin
                S <= ~S;
                estado_atual <= SOLTAR;
            end
            SOLTAR: begin
                if (A == 1)
                    estado_atual <= ESPERA;
            end
            default: estado_atual <= ESPERA;
        endcase
    end
endmodule`
          };
        }
      },
      {
        id: "fsm02",
        type: "fsm",
        title: "FSM 02 — Debouncing 6 Estados (8 MHz / 20 ms)",
        origin: "EE2 2014.1 • Monitoria",
        difficulty: "Médio",
        defaultParams: { clkMhz: 8, ms: 20 },
        randomize: function () {
          return pick([
            { clkMhz: 8, ms: 20 },
            { clkMhz: 4, ms: 25 },
            { clkMhz: 10, ms: 20 },
            { clkMhz: 2, ms: 15 }
          ]);
        },
        build: function (p) {
          const cycles = p.clkMhz * 1000 * p.ms;
          return {
            params: p,
            cycles: cycles,
            moduleName: "debounce_led",
            clock: "clk",
            reset: null,
            resetActive: 1,
            inputs: [
              { name: "clk", width: 1, desc: p.clkMhz + " MHz" },
              { name: "A", width: 1, desc: "Botão (ativo em 0)" }
            ],
            outputs: [
              { name: "S", width: 1, desc: "LED controlado por Moore/Mealy" }
            ],
            prompt:
              "Projete a FSM de debouncing de " + p.ms + " ms para o botão A com clock de " + p.clkMhz +
              " MHz (" + cycles.toLocaleString("pt-BR") +
              " ciclos), alternando o LED S a cada acionamento válido. Você pode usar o modelo Moore de 6 estados (OFF_ESPERA, OFF_BOTAO, ON_SOLTAR, ON_ESPERA, ON_BOTAO, OFF_SOLTAR) ou 5 estados equivalentes.",
            hint:
              "Ciclos = " + p.clkMhz + " MHz × " + p.ms + " ms = " + cycles +
              ". Na arquitetura Moore de 6 estados, S = 1 nos estados ON_* e S = 0 nos estados OFF_*.",
            minStates: 3,
            testType: "debouncing",
            testConfig: { btn: "A", led: "S", cycles: cycles, activeLowBtn: true },
            solutionDiagram: {
              states: [
                { id: "s0", name: "OFF_ESPERA", x: 100, y: 110, initial: true, outputs: "S=0", color: "#ffffff" },
                { id: "s1", name: "OFF_BOTAO", x: 300, y: 110, initial: false, outputs: "S=0", color: "#ffffc0" },
                { id: "s2", name: "ON_SOLTAR", x: 520, y: 110, initial: false, outputs: "S=1", color: "#d8ffd8" },
                { id: "s3", name: "ON_ESPERA", x: 520, y: 280, initial: false, outputs: "S=1", color: "#d8ffd8" },
                { id: "s4", name: "ON_BOTAO", x: 300, y: 280, initial: false, outputs: "S=1", color: "#ffffc0" },
                { id: "s5", name: "OFF_SOLTAR", x: 100, y: 280, initial: false, outputs: "S=0", color: "#ffffff" }
              ],
              transitions: [
                { id: "t0", from: "s0", to: "s1", cond: "!A" },
                { id: "t1", from: "s1", to: "s2", cond: "contador==" + cycles + " && !A" },
                { id: "t2", from: "s1", to: "s0", cond: "contador==" + cycles + " && A" },
                { id: "t3", from: "s2", to: "s3", cond: "A" },
                { id: "t4", from: "s3", to: "s4", cond: "!A" },
                { id: "t5", from: "s4", to: "s5", cond: "contador==" + cycles + " && !A" },
                { id: "t6", from: "s4", to: "s3", cond: "contador==" + cycles + " && A" },
                { id: "t7", from: "s5", to: "s0", cond: "A" }
              ]
            },
            solutionCode:
`module debounce_led (
    input clk,
    input A,
    output reg S
);
    localparam OFF_ESPERA = 3'd0,
               OFF_BOTAO  = 3'd1,
               ON_SOLTAR  = 3'd2,
               ON_ESPERA  = 3'd3,
               ON_BOTAO   = 3'd4,
               OFF_SOLTAR = 3'd5;

    reg [2:0] estado_atual;
    reg [31:0] contador;

    initial begin
        estado_atual = OFF_ESPERA;
        contador = 0;
    end

    always @(posedge clk) begin
        if ((contador == ${cycles}) || !(estado_atual == OFF_BOTAO || estado_atual == ON_BOTAO))
            contador <= 0;
        else
            contador <= contador + 1;
    end

    always @(posedge clk) begin
        case (estado_atual)
            OFF_ESPERA: if (!A) estado_atual <= OFF_BOTAO;
            OFF_BOTAO: begin
                if (contador == ${cycles}) begin
                    if (!A) estado_atual <= ON_SOLTAR;
                    else estado_atual <= OFF_ESPERA;
                end
            end
            ON_SOLTAR:  if (A) estado_atual <= ON_ESPERA;
            ON_ESPERA:  if (!A) estado_atual <= ON_BOTAO;
            ON_BOTAO: begin
                if (contador == ${cycles}) begin
                    if (!A) estado_atual <= OFF_SOLTAR;
                    else estado_atual <= ON_ESPERA;
                end
            end
            OFF_SOLTAR: if (A) estado_atual <= OFF_ESPERA;
            default: estado_atual <= OFF_ESPERA;
        endcase
    end

    always @(*) begin
        case (estado_atual)
            ON_SOLTAR, ON_ESPERA, ON_BOTAO: S = 1;
            default: S = 0;
        endcase
    end
endmodule`
          };
        }
      },
      {
        id: "fsm03",
        type: "fsm",
        title: "FSM 03 — Semáforo Temporizado (60 MHz)",
        origin: "EE2 2013.2 • Monitoria",
        difficulty: "Fácil",
        defaultParams: { clkMhz: 60, tVerde: 20, tAmarelo: 5, tVermelho: 30 },
        randomize: function () {
          return pick([
            { clkMhz: 60, tVerde: 20, tAmarelo: 5, tVermelho: 30 },
            { clkMhz: 50, tVerde: 15, tAmarelo: 4, tVermelho: 25 },
            { clkMhz: 20, tVerde: 10, tAmarelo: 3, tVermelho: 20 },
            { clkMhz: 40, tVerde: 25, tAmarelo: 5, tVermelho: 30 }
          ]);
        },
        build: function (p) {
          const cV = p.clkMhz * 1000000 * p.tVerde;
          const cA = p.clkMhz * 1000000 * p.tAmarelo;
          const cR = p.clkMhz * 1000000 * p.tVermelho;
          return {
            params: p,
            moduleName: "semaforo",
            clock: "clk",
            reset: "rst",
            resetActive: 1,
            inputs: [
              { name: "clk", width: 1, desc: p.clkMhz + " MHz" },
              { name: "rst", width: 1, desc: "Reset ativo em 1" }
            ],
            outputs: [
              { name: "led_verde", width: 1, desc: "LED Verde (1=aceso)" },
              { name: "led_amarelo", width: 1, desc: "LED Amarelo (1=aceso)" },
              { name: "led_vermelho", width: 1, desc: "LED Vermelho (1=aceso)" }
            ],
            prompt:
              "Implemente o semáforo com clock de " + p.clkMhz + " MHz e reset (rst) ativo em 1. Inicialmente acende led_verde por " +
              p.tVerde + " s (" + cV.toLocaleString("pt-BR") + " ciclos), depois led_amarelo por " + p.tAmarelo +
              " s (" + cA.toLocaleString("pt-BR") + " ciclos) e led_vermelho por " + p.tVermelho + " s (" +
              cR.toLocaleString("pt-BR") + " ciclos), repetindo o ciclo. Apenas UM LED pode ficar aceso por vez!",
            hint:
              "Use 3 estados (VERDE, AMARELO, VERMELHO), reset levando para VERDE e contador de 32 bits. Garanta no always @(*) que os outros 2 LEDs recebam 0 em cada estado.",
            minStates: 3,
            testType: "semaforo",
            testConfig: { cVerde: cV, cAmarelo: cA, cVermelho: cR },
            solutionDiagram: {
              states: [
                { id: "s0", name: "VERDE", x: 160, y: 120, initial: true, outputs: "led_verde=1", color: "#c8f8c8" },
                { id: "s1", name: "AMARELO", x: 430, y: 120, initial: false, outputs: "led_amarelo=1", color: "#ffffb0" },
                { id: "s2", name: "VERMELHO", x: 295, y: 290, initial: false, outputs: "led_vermelho=1", color: "#ffc8c8" }
              ],
              transitions: [
                { id: "t0", from: "s0", to: "s1", cond: "contador == " + cV },
                { id: "t1", from: "s1", to: "s2", cond: "contador == " + cA },
                { id: "t2", from: "s2", to: "s0", cond: "contador == " + cR + " || rst" }
              ]
            },
            solutionCode:
`module semaforo (
    input clk,
    input rst,
    output reg led_vermelho,
    output reg led_amarelo,
    output reg led_verde
);
    localparam VERMELHO = 2'd0,
               AMARELO  = 2'd1,
               VERDE    = 2'd2;

    reg [1:0] estado_atual;
    reg [31:0] contador;
    reg fim;

    always @(*) begin
        case (estado_atual)
            VERDE:    fim = (contador == ${cV});
            AMARELO:  fim = (contador == ${cA});
            VERMELHO: fim = (contador == ${cR});
            default:  fim = 0;
        endcase
    end

    always @(posedge clk or posedge rst) begin
        if (rst)
            contador <= 0;
        else if (fim)
            contador <= 0;
        else
            contador <= contador + 1;
    end

    always @(posedge clk or posedge rst) begin
        if (rst)
            estado_atual <= VERDE;
        else begin
            case (estado_atual)
                VERDE:    if (fim) estado_atual <= AMARELO;
                AMARELO:  if (fim) estado_atual <= VERMELHO;
                VERMELHO: if (fim) estado_atual <= VERDE;
                default:  estado_atual <= VERDE;
            endcase
        end
    end

    always @(*) begin
        case (estado_atual)
            VERDE: begin
                led_verde = 1; led_amarelo = 0; led_vermelho = 0;
            end
            AMARELO: begin
                led_verde = 0; led_amarelo = 1; led_vermelho = 0;
            end
            VERMELHO: begin
                led_verde = 0; led_amarelo = 0; led_vermelho = 1;
            end
            default: begin
                led_verde = 1; led_amarelo = 0; led_vermelho = 0;
            end
        endcase
    end
endmodule`
          };
        }
      },
      {
        id: "fsm04",
        type: "fsm",
        title: "FSM 04 — Contador 4 s até 65 com Pulso de Reset",
        origin: "EE2 2026.1 • Monitoria",
        difficulty: "Médio",
        defaultParams: { clkMhz: 2, sec: 4, maxVal: 65 },
        randomize: function () {
          return pick([
            { clkMhz: 2, sec: 4, maxVal: 65 },
            { clkMhz: 2, sec: 3, maxVal: 50 },
            { clkMhz: 4, sec: 2, maxVal: 31 },
            { clkMhz: 5, sec: 4, maxVal: 99 }
          ]);
        },
        build: function (p) {
          const cycles = p.clkMhz * 1000000 * p.sec;
          return {
            params: p,
            moduleName: "contador4s",
            clock: "clk",
            reset: "RST",
            resetActive: 1,
            inputs: [
              { name: "clk", width: 1, desc: p.clkMhz + " MHz" },
              { name: "RST", width: 1, desc: "Pulso 0→1→0 zera M" }
            ],
            outputs: [
              { name: "M", width: 7, desc: "Saída de 7 bits (0 até " + p.maxVal + ")" }
            ],
            prompt:
              "Com clock de " + p.clkMhz + " MHz e sinal RST, incremente a saída M (7 bits, inicia em 0) de 1 em 1 a cada " +
              p.sec + " s (" + cycles.toLocaleString("pt-BR") + " ciclos). Sempre que houver um pulso completo em RST (0→1→0), M deve zerar. Caso M ultrapasse " +
              p.maxVal + " (ou seja, após " + p.maxVal + "), M deve zerar e recomeçar.",
            hint:
              "Use 4 estados: ESPERA_TEMPO, ESPERA_SOLTAR (aguarda RST voltar para 0), INCREMENTA (se M==" + p.maxVal + " zera, senão M<=M+1) e ZERA (M<=0).",
            minStates: 3,
            testType: "contador4s",
            testConfig: { cycles: cycles, maxVal: p.maxVal },
            solutionDiagram: {
              states: [
                { id: "s0", name: "ESPERA_TEMPO", x: 140, y: 150, initial: true, outputs: "M = M", color: "#ffffff" },
                { id: "s1", name: "ESPERA_SOLTAR", x: 420, y: 90, initial: false, outputs: "M = M", color: "#ffffc0" },
                { id: "s2", name: "ZERA", x: 420, y: 260, initial: false, outputs: "M <= 0", color: "#ffd8d8" },
                { id: "s3", name: "INCREMENTA", x: 140, y: 310, initial: false, outputs: "M <= M+1", color: "#d8ffd8" }
              ],
              transitions: [
                { id: "t0", from: "s0", to: "s1", cond: "RST == 1" },
                { id: "t1", from: "s1", to: "s2", cond: "RST == 0" },
                { id: "t2", from: "s2", to: "s0", cond: "1" },
                { id: "t3", from: "s0", to: "s3", cond: "contador == " + cycles },
                { id: "t4", from: "s3", to: "s0", cond: "1" }
              ]
            },
            solutionCode:
`module contador4s (
    input RST,
    input clk,
    output reg [6:0] M
);
    localparam ESPERA_TEMPO  = 2'd0,
               ESPERA_SOLTAR = 2'd1,
               INCREMENTA    = 2'd2,
               ZERA          = 2'd3;

    reg [1:0] estado_atual;
    reg [31:0] contador;

    initial begin
        M = 0;
        estado_atual = ESPERA_TEMPO;
        contador = 0;
    end

    always @(posedge clk) begin
        if (estado_atual == ZERA || estado_atual == INCREMENTA)
            contador <= 0;
        else if (contador < ${cycles})
            contador <= contador + 1;
        else
            contador <= 0;
    end

    always @(posedge clk) begin
        case (estado_atual)
            ESPERA_TEMPO: begin
                if (RST)
                    estado_atual <= ESPERA_SOLTAR;
                else if (contador == ${cycles})
                    estado_atual <= INCREMENTA;
            end
            ESPERA_SOLTAR: begin
                if (~RST)
                    estado_atual <= ZERA;
            end
            INCREMENTA: estado_atual <= ESPERA_TEMPO;
            ZERA:       estado_atual <= ESPERA_TEMPO;
            default:    estado_atual <= ESPERA_TEMPO;
        endcase
    end

    always @(posedge clk) begin
        if (estado_atual == INCREMENTA) begin
            if (M == ${p.maxVal})
                M <= 0;
            else
                M <= M + 1;
        end else if (estado_atual == ZERA) begin
            M <= 0;
        end
    end
endmodule`
          };
        }
      },
      {
        id: "fsm05",
        type: "fsm",
        title: "FSM 05 — ECU Automotiva (Portas, Ignição e Sirene)",
        origin: "EE2 2025.2 • Monitoria",
        difficulty: "Médio",
        defaultParams: { clkMhz: 2, sec: 1 },
        randomize: function () {
          return pick([
            { clkMhz: 2, sec: 1 },
            { clkMhz: 4, sec: 1 },
            { clkMhz: 2, sec: 2 },
            { clkMhz: 1, sec: 1 }
          ]);
        },
        build: function (p) {
          const cycles = p.clkMhz * 1000000 * p.sec;
          return {
            params: p,
            moduleName: "fsm_ecu",
            clock: "clk",
            reset: "rst",
            resetActive: 1,
            inputs: [
              { name: "clk", width: 1, desc: p.clkMhz + " MHz" },
              { name: "rst", width: 1, desc: "Reset ativo em 1" },
              { name: "P1", width: 1, desc: "Porta 1 (0=aberta, 1=fechada)" },
              { name: "P2", width: 1, desc: "Porta 2 (0=aberta, 1=fechada)" },
              { name: "M", width: 1, desc: "Mala (0=aberta, 1=fechada)" },
              { name: "IG", width: 1, desc: "Ignição (1=ligado, 0=desligado)" }
            ],
            outputs: [
              { name: "S", width: 1, desc: "Sirene (1=acionada)" },
              { name: "LD", width: 1, desc: "Lanterna Direita (1=acesa)" },
              { name: "LE", width: 1, desc: "Lanterna Esquerda (1=acesa)" }
            ],
            prompt:
              "Implemente a ECU automotiva (clk = " + p.clkMhz + " MHz, rst ativo em 1). Portas P1, P2 e M valem 0 quando abertas e 1 quando fechadas; ignição IG=1 liga o veículo. " +
              "(a) Anormal: veículo ligado (IG=1) e pelo menos uma porta aberta → lanternas LD=0, LE=0 e sirene S piscando de " +
              p.sec + " s em " + p.sec + " s (" + cycles.toLocaleString("pt-BR") +
              " ciclos). (b) Normal: IG=1 e todas portas fechadas → S=0, LD=1, LE=1. (c) Demais casos (IG=0 ou rst=1) → S=0, LD=0, LE=0.",
            hint:
              "Crie wire portas_abertas = ~P1 | ~P2 | ~M; e 4 estados: DESLIGADO, NORMAL, SIRENE_LIGADA e SIRENE_DESLIGADA. Atenção: nunca deixe S=1 junto com LD=1 ou LE=1!",
            minStates: 4,
            testType: "ecu",
            testConfig: { cycles: cycles },
            solutionDiagram: {
              states: [
                { id: "s0", name: "DESLIGADO", x: 280, y: 290, initial: true, outputs: "S=0 LD=0 LE=0", color: "#e0e0e0" },
                { id: "s1", name: "NORMAL", x: 280, y: 120, initial: false, outputs: "S=0 LD=1 LE=1", color: "#c8f8c8" },
                { id: "s2", name: "SIRENE_LIGADA", x: 90, y: 120, initial: false, outputs: "S=1 LD=0 LE=0", color: "#ffc8c8" },
                { id: "s3", name: "SIRENE_DESLIGADA", x: 480, y: 120, initial: false, outputs: "S=0 LD=0 LE=0", color: "#ffffb0" }
              ],
              transitions: [
                { id: "t0", from: "s0", to: "s1", cond: "IG && !portas_abertas" },
                { id: "t1", from: "s0", to: "s2", cond: "IG && portas_abertas" },
                { id: "t2", from: "s1", to: "s2", cond: "portas_abertas" },
                { id: "t3", from: "s2", to: "s3", cond: "contador == " + cycles },
                { id: "t4", from: "s3", to: "s2", cond: "contador == " + cycles },
                { id: "t5", from: "s2", to: "s1", cond: "!portas_abertas" },
                { id: "t6", from: "s3", to: "s1", cond: "!portas_abertas" }
              ]
            },
            solutionCode:
`module fsm_ecu (
    input clk,
    input rst,
    input P1, P2, M,
    input IG,
    output reg S, LD, LE
);
    localparam DESLIGADO        = 2'd0,
               NORMAL           = 2'd1,
               SIRENE_LIGADA    = 2'd2,
               SIRENE_DESLIGADA = 2'd3;

    reg [1:0] estado_atual;
    reg [31:0] contador;
    wire portas_abertas = ~P1 | ~P2 | ~M;

    always @(posedge clk or posedge rst) begin
        if (rst)
            contador <= 0;
        else if ((estado_atual == DESLIGADO || estado_atual == NORMAL) || contador == ${cycles})
            contador <= 0;
        else
            contador <= contador + 1;
    end

    always @(posedge clk or posedge rst) begin
        if (rst || !IG)
            estado_atual <= DESLIGADO;
        else begin
            case (estado_atual)
                DESLIGADO: begin
                    if (portas_abertas) estado_atual <= SIRENE_LIGADA;
                    else estado_atual <= NORMAL;
                end
                NORMAL: begin
                    if (portas_abertas) estado_atual <= SIRENE_LIGADA;
                end
                SIRENE_LIGADA: begin
                    if (!portas_abertas) estado_atual <= NORMAL;
                    else if (contador == ${cycles}) estado_atual <= SIRENE_DESLIGADA;
                end
                SIRENE_DESLIGADA: begin
                    if (!portas_abertas) estado_atual <= NORMAL;
                    else if (contador == ${cycles}) estado_atual <= SIRENE_LIGADA;
                end
                default: estado_atual <= DESLIGADO;
            endcase
        end
    end

    always @(*) begin
        case (estado_atual)
            DESLIGADO:        begin S = 0; LD = 0; LE = 0; end
            NORMAL:           begin S = 0; LD = 1; LE = 1; end
            SIRENE_LIGADA:    begin S = 1; LD = 0; LE = 0; end
            SIRENE_DESLIGADA: begin S = 0; LD = 0; LE = 0; end
            default:          begin S = 0; LD = 0; LE = 0; end
        endcase
    end
endmodule`
          };
        }
      },
      {
        id: "fsm06",
        type: "fsm",
        title: "FSM 06 — Controlador de Ar-Condicionado (Histerese)",
        origin: "Prova Final 2021 Q3",
        difficulty: "Médio",
        defaultParams: { clkMhz: 2, sec: 30, tMin: 20, tMax: 25 },
        randomize: function () {
          return pick([
            { clkMhz: 2, sec: 30, tMin: 20, tMax: 25 },
            { clkMhz: 2, sec: 15, tMin: 18, tMax: 24 },
            { clkMhz: 4, sec: 20, tMin: 19, tMax: 26 },
            { clkMhz: 1, sec: 30, tMin: 21, tMax: 27 }
          ]);
        },
        build: function (p) {
          const cycles = p.clkMhz * 1000000 * p.sec;
          return {
            params: p,
            moduleName: "fsm_ar_condicionado",
            clock: "clk",
            reset: "Reset",
            resetActive: 1,
            inputs: [
              { name: "clk", width: 1, desc: p.clkMhz + " MHz" },
              { name: "Reset", width: 1, desc: "Reset ativo em 1" },
              { name: "M", width: 5, desc: "Temperatura em °C (5 bits)" }
            ],
            outputs: [
              { name: "C", width: 1, desc: "Compressor (1=ligado, 0=desligado)" }
            ],
            prompt:
              "Projete em FSM + Verilog o controlador de ar-condicionado com clock de " + p.clkMhz +
              " MHz e Reset ativo em 1. A cada " + p.sec + " s (" + cycles.toLocaleString("pt-BR") +
              " ciclos), lê a temperatura M (5 bits). Se M < " + p.tMin + " °C, desliga o compressor (C=0). Se M > " +
              p.tMax + " °C, liga o compressor (C=1). Entre " + p.tMin + " e " + p.tMax +
              " °C, mantém o estado atual do compressor (histerese), continuando o monitoramento a cada " + p.sec + " s.",
            hint:
              "Use 2 estados principais (COMP_OFF e COMP_ON) ou 3 estados (ESPERA, LEITURA, ...), resetando em C=0 e só atualizando o estado/compressor quando o temporizador atingir " + cycles + " ciclos.",
            minStates: 2,
            testType: "arcondicionado",
            testConfig: { cycles: cycles, tMin: p.tMin, tMax: p.tMax },
            solutionDiagram: {
              states: [
                { id: "s0", name: "COMP_OFF", x: 140, y: 160, initial: true, outputs: "C = 0", color: "#d8f0ff" },
                { id: "s1", name: "COMP_ON", x: 430, y: 160, initial: false, outputs: "C = 1", color: "#d8ffd8" }
              ],
              transitions: [
                { id: "t0", from: "s0", to: "s1", cond: "cont==" + cycles + " && M > " + p.tMax },
                { id: "t1", from: "s1", to: "s0", cond: "cont==" + cycles + " && M < " + p.tMin },
                { id: "t2", from: "s0", to: "s0", cond: "cont < " + cycles + " || M <= " + p.tMax },
                { id: "t3", from: "s1", to: "s1", cond: "cont < " + cycles + " || M >= " + p.tMin }
              ]
            },
            solutionCode:
`module fsm_ar_condicionado (
    input clk,
    input Reset,
    input [4:0] M,
    output reg C
);
    localparam COMP_OFF = 1'd0,
               COMP_ON  = 1'd1;

    reg estado_atual;
    reg [31:0] cont;

    always @(posedge clk or posedge Reset) begin
        if (Reset) begin
            cont <= 0;
            estado_atual <= COMP_OFF;
        end else begin
            if (cont < ${cycles}) begin
                cont <= cont + 1;
            end else begin
                cont <= 0;
                case (estado_atual)
                    COMP_OFF: begin
                        if (M > ${p.tMax})
                            estado_atual <= COMP_ON;
                    end
                    COMP_ON: begin
                        if (M < ${p.tMin})
                            estado_atual <= COMP_OFF;
                    end
                endcase
            end
        end
    end

    always @(*) begin
        case (estado_atual)
            COMP_OFF: C = 0;
            COMP_ON:  C = 1;
            default:  C = 0;
        endcase
    end
endmodule`
          };
        }
      },
      {
        id: "fsm07",
        type: "fsm",
        title: "FSM 07 — Protocolo Serial (Start, Data0..3, Stop)",
        origin: "EE2 2022.1 • a3.jpg",
        difficulty: "Difícil",
        defaultParams: { key1: "1001", key2: "1010", clkMhz: 5 },
        randomize: function () {
          return pick([
            { key1: "1001", key2: "1010", clkMhz: 5 },
            { key1: "1100", key2: "0011", clkMhz: 5 },
            { key1: "0110", key2: "1011", clkMhz: 5 },
            { key1: "1101", key2: "0101", clkMhz: 5 }
          ]);
        },
        build: function (p) {
          const val1 = parseInt(p.key1, 2);
          const val2 = parseInt(p.key2, 2);
          return {
            params: p,
            moduleName: "fsm_protocolo",
            clock: "CCC",
            reset: "Reset",
            resetActive: 1,
            inputs: [
              { name: "CCC", width: 1, desc: p.clkMhz + " MHz (clock do sistema)" },
              { name: "Reset", width: 1, desc: "Reset ativo em 1" },
              { name: "clock", width: 1, desc: "Clock serial externo" },
              { name: "Data", width: 1, desc: "Linha serial (Start=0, Data0..3, Stop=1)" }
            ],
            outputs: [
              { name: "S", width: 1, desc: "1 para Tecla 1 (" + p.key1 + "), 0 para Tecla 2 (" + p.key2 + ")" }
            ],
            prompt:
              "Implemente o protocolo serial (clock externo, Data, CCC=" + p.clkMhz +
              " MHz, Reset ativo em 1). Após bit Start (Data=0), lê 4 bits Data0..Data3 (LSB primeiro: dado[0]..dado[3]) na borda de subida do clock externo e depois o bit Stop. " +
              "Coloque S=1 se o padrão for \"" + p.key1 + "\" (Tecla 1) e S=0 se for \"" + p.key2 + "\" (Tecla 2); outros códigos mantêm S.",
            hint:
              "Detecte borda de subida de 'clock' com registrador anterior (borda_subida = clock_atual & ~clock_ant). Aceita tanto 5 estados (START, LER com índice i, STOP, TECLA1, TECLA2) quanto estados expandidos D0..D3.",
            minStates: 4,
            testType: "protocolo",
            testConfig: { key1: val1, key2: val2, key1Str: p.key1, key2Str: p.key2 },
            solutionDiagram: {
              states: [
                { id: "s0", name: "START", x: 100, y: 140, initial: true, outputs: "S=S", color: "#ffffff" },
                { id: "s1", name: "LER", x: 300, y: 140, initial: false, outputs: "dado[i]<=Data", color: "#ffffc0" },
                { id: "s2", name: "STOP", x: 500, y: 140, initial: false, outputs: "S=S", color: "#d8f0ff" },
                { id: "s3", name: "TECLA1", x: 380, y: 290, initial: false, outputs: "S=1", color: "#d8ffd8" },
                { id: "s4", name: "TECLA2", x: 180, y: 290, initial: false, outputs: "S=0", color: "#ffd8d8" }
              ],
              transitions: [
                { id: "t0", from: "s0", to: "s1", cond: "Data == 0" },
                { id: "t1", from: "s1", to: "s1", cond: "i < 3" },
                { id: "t2", from: "s1", to: "s2", cond: "i == 3" },
                { id: "t3", from: "s2", to: "s3", cond: "dado == 4'b" + p.key1 },
                { id: "t4", from: "s2", to: "s4", cond: "dado == 4'b" + p.key2 },
                { id: "t5", from: "s3", to: "s0", cond: "1" },
                { id: "t6", from: "s4", to: "s0", cond: "1" }
              ]
            },
            solutionCode:
`module fsm_protocolo (
    input clock,
    input Data,
    input Reset,
    input CCC,
    output reg S
);
    localparam START  = 3'd0,
               LER    = 3'd1,
               STOP   = 3'd2,
               TECLA1 = 3'd3,
               TECLA2 = 3'd4;

    reg [2:0] estado_atual;
    reg [3:0] dado;
    reg [2:0] i;
    reg clock_ext_atual;
    reg clock_ext_ant;
    wire borda_subida = clock_ext_atual & ~clock_ext_ant;

    always @(posedge CCC or posedge Reset) begin
        if (Reset) begin
            clock_ext_atual <= 0;
            clock_ext_ant <= 0;
        end else begin
            clock_ext_atual <= clock;
            clock_ext_ant <= clock_ext_atual;
        end
    end

    always @(posedge CCC or posedge Reset) begin
        if (Reset) begin
            estado_atual <= START;
            dado <= 0;
            i <= 0;
            S <= 0;
        end else if (borda_subida) begin
            case (estado_atual)
                START: begin
                    i <= 0;
                    if (Data == 0)
                        estado_atual <= LER;
                end
                LER: begin
                    dado[i] <= Data;
                    i <= i + 1;
                    if (i >= 3)
                        estado_atual <= STOP;
                end
                STOP: begin
                    if (dado == 4'b${p.key1})
                        estado_atual <= TECLA1;
                    else if (dado == 4'b${p.key2})
                        estado_atual <= TECLA2;
                    else
                        estado_atual <= START;
                end
                TECLA1: begin
                    S <= 1;
                    estado_atual <= START;
                end
                TECLA2: begin
                    S <= 0;
                    estado_atual <= START;
                end
                default: estado_atual <= START;
            endcase
        end
    end
endmodule`
          };
        }
      },
      {
        id: "fsm08",
        type: "fsm",
        title: "FSM 08 — Detector de Múltiplos de 3 (M) e 5 (N)",
        origin: "Prova Final 2021 Q4",
        difficulty: "Fácil",
        defaultParams: { divM: 3, divN: 5 },
        randomize: function () {
          return pick([
            { divM: 3, divN: 5 },
            { divM: 3, divN: 4 },
            { divM: 2, divN: 5 },
            { divM: 4, divN: 3 }
          ]);
        },
        build: function (p) {
          return {
            params: p,
            moduleName: "fsm_multiplos",
            clock: "clk",
            reset: "Reset",
            resetActive: 1,
            inputs: [
              { name: "clk", width: 1, desc: "Clock do sistema" },
              { name: "Reset", width: 1, desc: "Pulso positivo 0→1→0 inicia o processo" },
              { name: "ABCD", width: 4, desc: "Palavra de 4 bits (0 a 15)" }
            ],
            outputs: [
              { name: "M", width: 1, desc: "1 se ABCD múltiplo de " + p.divM },
              { name: "N", width: 1, desc: "1 se ABCD múltiplo de " + p.divN }
            ],
            prompt:
              "Usando FSM em Verilog: (a) Um pulso positivo em Reset (0→1→0) inicia o processo e zera M=0 e N=0. " +
              "(b) Em operação, verifica a palavra de 4 bits ABCD: M=1 se ABCD for múltiplo de " + p.divM +
              " (considere ABCD % " + p.divM + " == 0), senão M=0. " +
              "(c) N=1 se ABCD for múltiplo de " + p.divN + " (ABCD % " + p.divN + " == 0), senão N=0. Repete indefinidamente.",
            hint:
              "Use estados INICIO (aguarda Reset==1), PULSO_ALTO (aguarda Reset==0, com M=0,N=0) e AVALIA (calcula M=(ABCD % " +
              p.divM + " == 0) e N=(ABCD % " + p.divN + " == 0)). Se Reset==1 novamente, retorna ao estado de pulso.",
            minStates: 3,
            testType: "multiplos",
            testConfig: { divM: p.divM, divN: p.divN },
            solutionDiagram: {
              states: [
                { id: "s0", name: "INICIO", x: 110, y: 150, initial: true, outputs: "M=0 N=0", color: "#ffffff" },
                { id: "s1", name: "PULSO_RST", x: 310, y: 150, initial: false, outputs: "M=0 N=0", color: "#ffffc0" },
                { id: "s2", name: "AVALIA", x: 520, y: 150, initial: false, outputs: "M=(%" + p.divM + "==0) N=(%" + p.divN + "==0)", color: "#d8ffd8" }
              ],
              transitions: [
                { id: "t0", from: "s0", to: "s1", cond: "Reset == 1" },
                { id: "t1", from: "s1", to: "s2", cond: "Reset == 0" },
                { id: "t2", from: "s2", to: "s1", cond: "Reset == 1" },
                { id: "t3", from: "s2", to: "s2", cond: "Reset == 0" }
              ]
            },
            solutionCode:
`module fsm_multiplos (
    input clk,
    input Reset,
    input [3:0] ABCD,
    output reg M,
    output reg N
);
    localparam INICIO    = 2'd0,
               PULSO_RST = 2'd1,
               AVALIA    = 2'd2;

    reg [1:0] estado_atual;

    initial begin
        estado_atual = INICIO;
        M = 0;
        N = 0;
    end

    always @(posedge clk) begin
        case (estado_atual)
            INICIO: begin
                if (Reset == 1)
                    estado_atual <= PULSO_RST;
            end
            PULSO_RST: begin
                if (Reset == 0)
                    estado_atual <= AVALIA;
            end
            AVALIA: begin
                if (Reset == 1)
                    estado_atual <= PULSO_RST;
            end
            default: estado_atual <= INICIO;
        endcase
    end

    always @(*) begin
        case (estado_atual)
            AVALIA: begin
                M = (ABCD % ${p.divM} == 0) ? 1 : 0;
                N = (ABCD % ${p.divN} == 0) ? 1 : 0;
            end
            default: begin
                M = 0;
                N = 0;
            end
        endcase
    end
endmodule`
          };
        }
      },
      {
        id: "fsm09",
        type: "fsm",
        title: "FSM 09 — Divisor de Frequência (32 → 16, 4, 1 MHz)",
        origin: "EE2 2023.1 • Monitoria",
        difficulty: "Fácil",
        defaultParams: { clkMhz: 32, d1: 2, d2: 8, d3: 32 },
        randomize: function () {
          return pick([
            { clkMhz: 32, d1: 2, d2: 8, d3: 32 },
            { clkMhz: 64, d1: 4, d2: 16, d3: 64 },
            { clkMhz: 16, d1: 2, d2: 4, d3: 16 }
          ]);
        },
        build: function (p) {
          const b1 = Math.round(Math.log2(p.d1)) - 1;
          const b2 = Math.round(Math.log2(p.d2)) - 1;
          const b3 = Math.round(Math.log2(p.d3)) - 1;
          const bits = b3 + 1;
          const f1 = p.clkMhz / p.d1;
          const f2 = p.clkMhz / p.d2;
          const f3 = p.clkMhz / p.d3;
          return {
            params: p,
            moduleName: "divisor_frequencia",
            clock: "clk",
            reset: "rst",
            resetActive: 1,
            inputs: [
              { name: "clk", width: 1, desc: p.clkMhz + " MHz" },
              { name: "rst", width: 1, desc: "Reset ativo em 1" }
            ],
            outputs: [
              { name: "F1", width: 1, desc: f1 + " MHz (÷" + p.d1 + ")" },
              { name: "F2", width: 1, desc: f2 + " MHz (÷" + p.d2 + ")" },
              { name: "F3", width: 1, desc: f3 + " MHz (÷" + p.d3 + ")" }
            ],
            prompt:
              "Implemente em FSM Verilog um divisor de frequência com entrada de " + p.clkMhz +
              " MHz (e rst ativo em 1) que gere simultaneamente F1 = " + f1 + " MHz (÷" + p.d1 +
              "), F2 = " + f2 + " MHz (÷" + p.d2 + ") e F3 = " + f3 + " MHz (÷" + p.d3 + ").",
            hint:
              "Um contador de " + bits + " bits 'estado_atual' percorre 2^" + bits +
              " estados. Cada bit i divide o clock por 2^(i+1): F1 = estado_atual[" + b1 +
              "], F2 = estado_atual[" + b2 + "], F3 = estado_atual[" + b3 + "].",
            minStates: 2,
            testType: "divfreq_multi",
            testConfig: { d1: p.d1, d2: p.d2, d3: p.d3 },
            solutionDiagram: {
              states: [
                { id: "s0", name: "S0", x: 140, y: 150, initial: true, outputs: "F1=0 F2=0 F3=0", color: "#ffffff" },
                { id: "s1", name: "S1_TO_SN", x: 420, y: 150, initial: false, outputs: "estado_atual + 1", color: "#d8f0ff" }
              ],
              transitions: [
                { id: "t0", from: "s0", to: "s1", cond: "!rst" },
                { id: "t1", from: "s1", to: "s1", cond: "!rst" },
                { id: "t2", from: "s1", to: "s0", cond: "rst == 1" }
              ]
            },
            solutionCode:
`module divisor_frequencia (
    input clk,
    input rst,
    output reg F1,
    output reg F2,
    output reg F3
);
    localparam S0 = ${bits}'d0;
    reg [${bits - 1}:0] estado_atual;

    always @(posedge clk or posedge rst) begin
        if (rst)
            estado_atual <= S0;
        else
            estado_atual <= estado_atual + 1;
    end

    always @(*) begin
        F1 = estado_atual[${b1}];
        F2 = estado_atual[${b2}];
        F3 = estado_atual[${b3}];
    end
endmodule`
          };
        }
      },
      {
        id: "fsm10",
        type: "fsm",
        title: "FSM 10 — Divisor Não-Potência de 2 (40 kHz → 4 kHz)",
        origin: "DivFreq.pdf",
        difficulty: "Médio",
        defaultParams: { inKhz: 40, outKhz: 4 },
        randomize: function () {
          return pick([
            { inKhz: 40, outKhz: 4 },
            { inKhz: 60, outKhz: 5 },
            { inKhz: 24, outKhz: 4 },
            { inKhz: 100, outKhz: 5 }
          ]);
        },
        build: function (p) {
          const factor = Math.round(p.inKhz / p.outKhz);
          const half = Math.round(factor / 2);
          return {
            params: p,
            moduleName: "divisor_exato",
            clock: "clk",
            reset: "reset",
            resetActive: 1,
            inputs: [
              { name: "clk", width: 1, desc: p.inKhz + " kHz" },
              { name: "reset", width: 1, desc: "Reset ativo em 1" }
            ],
            outputs: [
              { name: "S1", width: 1, desc: p.outKhz + " kHz (÷" + factor + ", 50% duty cycle)" }
            ],
            prompt:
              "Projete em FSM + Verilog um divisor de frequência exato de " + p.inKhz + " kHz para " + p.outKhz +
              " kHz (divisão por " + factor + "), com reset ativo em 1. A saída S1 deve alternar a cada " +
              half + " ciclos de clock (período completo de " + factor + " ciclos).",
            hint:
              "Use 2 estados (BAIXO com S1=0 e ALTO com S1=1) e um contador que vai de 0 até " + (half - 1) +
              " em cada estado, zerando e trocando de estado ao atingir " + (half - 1) + ".",
            minStates: 2,
            testType: "divfreq_exact",
            testConfig: { factor: factor, half: half },
            solutionDiagram: {
              states: [
                { id: "s0", name: "BAIXO", x: 150, y: 150, initial: true, outputs: "S1 = 0", color: "#d8f0ff" },
                { id: "s1", name: "ALTO", x: 430, y: 150, initial: false, outputs: "S1 = 1", color: "#d8ffd8" }
              ],
              transitions: [
                { id: "t0", from: "s0", to: "s1", cond: "cont == " + (half - 1) },
                { id: "t1", from: "s1", to: "s0", cond: "cont == " + (half - 1) }
              ]
            },
            solutionCode:
`module divisor_exato (
    input clk,
    input reset,
    output reg S1
);
    localparam BAIXO = 1'd0,
               ALTO  = 1'd1;

    reg estado_atual;
    reg [7:0] cont;

    always @(posedge clk or posedge reset) begin
        if (reset) begin
            estado_atual <= BAIXO;
            cont <= 0;
        end else if (cont == ${half - 1}) begin
            cont <= 0;
            if (estado_atual == BAIXO)
                estado_atual <= ALTO;
            else
                estado_atual <= BAIXO;
        end else begin
            cont <= cont + 1;
        end
    end

    always @(*) begin
        case (estado_atual)
            BAIXO: S1 = 0;
            ALTO:  S1 = 1;
            default: S1 = 0;
        endcase
    end
endmodule`
          };
        }
      },
      {
        id: "fsm11",
        type: "fsm",
        title: "FSM 11 — Debouncing com Reset Ativo em 0 (5 MHz / 10 ms)",
        origin: "Slide Aula • a2.png / a4.jpg",
        difficulty: "Médio",
        defaultParams: { clkMhz: 5, ms: 10 },
        randomize: function () {
          return pick([
            { clkMhz: 5, ms: 10 },
            { clkMhz: 4, ms: 10 },
            { clkMhz: 8, ms: 10 },
            { clkMhz: 5, ms: 20 }
          ]);
        },
        build: function (p) {
          const cycles = p.clkMhz * 1000 * p.ms;
          return {
            params: p,
            moduleName: "questao_prova",
            clock: "clock",
            reset: "reset_n",
            resetActive: 0,
            inputs: [
              { name: "clock", width: 1, desc: p.clkMhz + " MHz" },
              { name: "reset_n", width: 1, desc: "Reset ATIVO EM 0 (negedge)" },
              { name: "E", width: 1, desc: "Botão (ativo em 0)" }
            ],
            outputs: [
              { name: "LED", width: 1, desc: "LED alternado a cada clique válido" }
            ],
            prompt:
              "Baseado no código de aula (a2.png): implemente o debouncing de " + p.ms + " ms com clock de " +
              p.clkMhz + " MHz (" + cycles.toLocaleString("pt-BR") +
              " ciclos), botão E (ativo em 0) e reset_n ATIVO EM 0 (reset_n == 0 reinicia a FSM e apaga LED=0). " +
              "Atenção às boas práticas: use <= no bloco sequencial!",
            hint:
              "Use always @(posedge clock or negedge reset_n) com if (~reset_n). Quando E==0, aguarde " + cycles +
              " ciclos, verifique se E ainda é 0, aguarde soltar (E==1) e alterne LED.",
            minStates: 4,
            testType: "debouncing_rstn",
            testConfig: { btn: "E", led: "LED", cycles: cycles, activeLowBtn: true, resetActive: 0 },
            solutionDiagram: {
              states: [
                { id: "s0", name: "INICIO", x: 90, y: 140, initial: true, outputs: "LED=LED", color: "#ffffff" },
                { id: "s1", name: "DELAY", x: 270, y: 140, initial: false, outputs: "LED=LED", color: "#ffffc0" },
                { id: "s2", name: "VERIFICA", x: 460, y: 140, initial: false, outputs: "LED=LED", color: "#d8f0ff" },
                { id: "s3", name: "APERTA", x: 380, y: 290, initial: false, outputs: "LED=LED", color: "#ffe8e8" },
                { id: "s4", name: "ACAO", x: 170, y: 290, initial: false, outputs: "LED=~LED", color: "#d8ffd8" }
              ],
              transitions: [
                { id: "t0", from: "s0", to: "s1", cond: "E == 0" },
                { id: "t1", from: "s1", to: "s2", cond: "tempo >= " + cycles },
                { id: "t2", from: "s2", to: "s3", cond: "E == 0" },
                { id: "t3", from: "s2", to: "s0", cond: "E == 1" },
                { id: "t4", from: "s3", to: "s4", cond: "E == 1" },
                { id: "t5", from: "s4", to: "s0", cond: "1" }
              ]
            },
            solutionCode:
`module questao_prova (
    output reg LED,
    input clock,
    input reset_n,
    input E
);
    localparam INICIO   = 3'd0,
               DELAY    = 3'd1,
               VERIFICA = 3'd2,
               APERTA   = 3'd3,
               ACAO     = 3'd4;

    reg [2:0] estado_atual;
    reg [31:0] tempo;

    always @(posedge clock or negedge reset_n) begin
        if (~reset_n) begin
            estado_atual <= INICIO;
            tempo <= 0;
            LED <= 0;
        end else begin
            case (estado_atual)
                INICIO: begin
                    tempo <= 0;
                    if (E == 0)
                        estado_atual <= DELAY;
                end
                DELAY: begin
                    if (tempo >= ${cycles}) begin
                        tempo <= 0;
                        estado_atual <= VERIFICA;
                    end else begin
                        tempo <= tempo + 1;
                    end
                end
                VERIFICA: begin
                    if (E == 0)
                        estado_atual <= APERTA;
                    else
                        estado_atual <= INICIO;
                end
                APERTA: begin
                    if (E == 1)
                        estado_atual <= ACAO;
                end
                ACAO: begin
                    LED <= ~LED;
                    estado_atual <= INICIO;
                end
                default: estado_atual <= INICIO;
            endcase
        end
    end
endmodule`
          };
        }
      },
      {
        id: "fsm12",
        type: "fsm",
        title: "FSM 12 — Contador de Pulsos de Tamanho 2",
        origin: "Prova 2011.2 Q4 (Versão FSM)",
        difficulty: "Difícil",
        defaultParams: { pulseLen: 2 },
        randomize: function () {
          return pick([
            { pulseLen: 2 },
            { pulseLen: 3 }
          ]);
        },
        build: function (p) {
          return {
            params: p,
            moduleName: "fsm_pulsos",
            clock: "clk",
            reset: "rst",
            resetActive: 1,
            inputs: [
              { name: "clk", width: 1, desc: "Clock do sistema" },
              { name: "rst", width: 1, desc: "Reset ativo em 1" },
              { name: "I", width: 1, desc: "Entrada aperiódica de pulsos" }
            ],
            outputs: [
              { name: "SAIDA", width: 4, desc: "Quantidade de pulsos de tamanho " + p.pulseLen + " (máx 15)" }
            ],
            prompt:
              "Implemente em FSM Verilog um contador de pulsos de largura EXATAMENTE igual a " + p.pulseLen +
              " ciclos de clock em I=1. Cada vez que I permanecer em 1 por exatamente " + p.pulseLen +
              " bordas de subida de clk e depois voltar a 0, incremente SAIDA (4 bits, satura em 15). Pulsos menores ou maiores que " +
              p.pulseLen + " não devem incrementar SAIDA!",
            hint:
              "Use estados ESPERA (I==0), P1 (1 ciclo em I==1), P2 (2 ciclos)" +
              (p.pulseLen === 3 ? ", P3 (3 ciclos)" : "") +
              " e MAIOR (descarta se continuar em I==1). Só incrementa SAIDA quando sair do estado P" + p.pulseLen + " com I==0!",
            minStates: p.pulseLen + 2,
            testType: "pulsos2",
            testConfig: { pulseLen: p.pulseLen },
            solutionDiagram: {
              states: p.pulseLen === 2
                ? [
                    { id: "s0", name: "ESPERA", x: 100, y: 150, initial: true, outputs: "SAIDA", color: "#ffffff" },
                    { id: "s1", name: "P1", x: 280, y: 100, initial: false, outputs: "1 ciclo", color: "#ffffc0" },
                    { id: "s2", name: "P2", x: 460, y: 100, initial: false, outputs: "2 ciclos (alvo)", color: "#d8ffd8" },
                    { id: "s3", name: "MAIOR", x: 360, y: 270, initial: false, outputs: "descarta", color: "#ffd8d8" }
                  ]
                : [
                    { id: "s0", name: "ESPERA", x: 90, y: 160, initial: true, outputs: "SAIDA", color: "#ffffff" },
                    { id: "s1", name: "P1", x: 240, y: 90, initial: false, outputs: "1 ciclo", color: "#ffffc0" },
                    { id: "s2", name: "P2", x: 390, y: 90, initial: false, outputs: "2 ciclos", color: "#ffffc0" },
                    { id: "s3", name: "P3", x: 540, y: 90, initial: false, outputs: "3 ciclos (alvo)", color: "#d8ffd8" },
                    { id: "s4", name: "MAIOR", x: 390, y: 270, initial: false, outputs: "descarta", color: "#ffd8d8" }
                  ],
              transitions: p.pulseLen === 2
                ? [
                    { id: "t0", from: "s0", to: "s1", cond: "I == 1" },
                    { id: "t1", from: "s1", to: "s2", cond: "I == 1" },
                    { id: "t2", from: "s1", to: "s0", cond: "I == 0" },
                    { id: "t3", from: "s2", to: "s0", cond: "I == 0" },
                    { id: "t4", from: "s2", to: "s3", cond: "I == 1" },
                    { id: "t5", from: "s3", to: "s0", cond: "I == 0" }
                  ]
                : [
                    { id: "t0", from: "s0", to: "s1", cond: "I == 1" },
                    { id: "t1", from: "s1", to: "s2", cond: "I == 1" },
                    { id: "t2", from: "s2", to: "s3", cond: "I == 1" },
                    { id: "t3", from: "s3", to: "s0", cond: "I == 0" },
                    { id: "t4", from: "s3", to: "s4", cond: "I == 1" },
                    { id: "t5", from: "s4", to: "s0", cond: "I == 0" }
                  ]
            },
            solutionCode: p.pulseLen === 2
              ? `module fsm_pulsos (
    input clk,
    input rst,
    input I,
    output reg [3:0] SAIDA
);
    localparam ESPERA = 2'd0,
               P1     = 2'd1,
               P2     = 2'd2,
               MAIOR  = 2'd3;

    reg [1:0] estado_atual;

    always @(posedge clk or posedge rst) begin
        if (rst) begin
            estado_atual <= ESPERA;
            SAIDA <= 0;
        end else begin
            case (estado_atual)
                ESPERA: begin
                    if (I == 1) estado_atual <= P1;
                end
                P1: begin
                    if (I == 1) estado_atual <= P2;
                    else estado_atual <= ESPERA;
                end
                P2: begin
                    if (I == 0) begin
                        if (SAIDA < 15) SAIDA <= SAIDA + 1;
                        estado_atual <= ESPERA;
                    end else begin
                        estado_atual <= MAIOR;
                    end
                end
                MAIOR: begin
                    if (I == 0) estado_atual <= ESPERA;
                end
                default: estado_atual <= ESPERA;
            endcase
        end
    end
endmodule`
              : `module fsm_pulsos (
    input clk,
    input rst,
    input I,
    output reg [3:0] SAIDA
);
    localparam ESPERA = 3'd0,
               P1     = 3'd1,
               P2     = 3'd2,
               P3     = 3'd3,
               MAIOR  = 3'd4;

    reg [2:0] estado_atual;

    always @(posedge clk or posedge rst) begin
        if (rst) begin
            estado_atual <= ESPERA;
            SAIDA <= 0;
        end else begin
            case (estado_atual)
                ESPERA: if (I == 1) estado_atual <= P1;
                P1:     if (I == 1) estado_atual <= P2; else estado_atual <= ESPERA;
                P2:     if (I == 1) estado_atual <= P3; else estado_atual <= ESPERA;
                P3: begin
                    if (I == 0) begin
                        if (SAIDA < 15) SAIDA <= SAIDA + 1;
                        estado_atual <= ESPERA;
                    end else begin
                        estado_atual <= MAIOR;
                    end
                end
                MAIOR:  if (I == 0) estado_atual <= ESPERA;
                default: estado_atual <= ESPERA;
            endcase
        end
    end
endmodule`
          };
        }
      },
      {
        id: "fsm13",
        type: "fsm",
        title: "FSM 13 — Contador Condicional a cada 4 s com Pulso S1",
        origin: "Prova 2023.1 Q4 (Monitoria)",
        difficulty: "Difícil",
        defaultParams: { clkHz: 10, sec: 4 },
        randomize: function () {
          return pick([
            { clkHz: 10, sec: 4 },
            { clkHz: 10, sec: 2 },
            { clkHz: 20, sec: 3 }
          ]);
        },
        build: function (p) {
          const cycles = p.clkHz * p.sec;
          return {
            params: p,
            moduleName: "fsm_condicional",
            clock: "CLK",
            reset: "RST",
            resetActive: 1,
            inputs: [
              { name: "CLK", width: 1, desc: p.clkHz + " Hz" },
              { name: "RST", width: 1, desc: "Reset ativo em 1" },
              { name: "S1", width: 1, desc: "Entrada de pulso 0→1→0" }
            ],
            outputs: [
              { name: "F", width: 6, desc: "Contador de 6 bits (0 a 63)" }
            ],
            prompt:
              "Com CLK = " + p.clkHz + " Hz e RST ativo em 1, a cada " + p.sec + " s (" + cycles +
              " ciclos), incremente a saída F (6 bits, 0 a 63) em 1 SOMENTE SE ocorreu pelo menos um pulso completo 0→1→0 em S1 dentro desse intervalo de " +
              p.sec + " s. Múltiplos pulsos no mesmo intervalo contam apenas +1. A cada " + p.sec + " s a detecção recomeça.",
            hint:
              "Mantenha um contador de 0 a " + (cycles - 1) +
              " e estados para rastrear o pulso em S1 dentro da janela: SEM_PULSO → VIU_SUBIDA (S1==1) → PULSO_OK (S1==0). Ao completar " +
              cycles + " ciclos, se estiver em PULSO_OK, incrementa F e volta para SEM_PULSO.",
            minStates: 3,
            testType: "condicional4s",
            testConfig: { cycles: cycles },
            solutionDiagram: {
              states: [
                { id: "s0", name: "SEM_PULSO", x: 110, y: 150, initial: true, outputs: "F=F", color: "#ffffff" },
                { id: "s1", name: "VIU_ALTO", x: 320, y: 150, initial: false, outputs: "F=F", color: "#ffffc0" },
                { id: "s2", name: "PULSO_OK", x: 520, y: 150, initial: false, outputs: "F++ no fim", color: "#d8ffd8" }
              ],
              transitions: [
                { id: "t0", from: "s0", to: "s1", cond: "S1 == 1" },
                { id: "t1", from: "s1", to: "s2", cond: "S1 == 0" },
                { id: "t2", from: "s2", to: "s0", cond: "cont == " + (cycles - 1) },
                { id: "t3", from: "s1", to: "s0", cond: "cont == " + (cycles - 1) }
              ]
            },
            solutionCode:
`module fsm_condicional (
    input CLK,
    input RST,
    input S1,
    output reg [5:0] F
);
    localparam SEM_PULSO = 2'd0,
               VIU_ALTO  = 2'd1,
               PULSO_OK  = 2'd2;

    reg [1:0] estado_atual;
    reg [7:0] cont;

    always @(posedge CLK or posedge RST) begin
        if (RST) begin
            estado_atual <= SEM_PULSO;
            cont <= 0;
            F <= 0;
        end else if (cont == ${cycles - 1}) begin
            cont <= 0;
            if (estado_atual == PULSO_OK)
                F <= F + 1;
            estado_atual <= SEM_PULSO;
        end else begin
            cont <= cont + 1;
            case (estado_atual)
                SEM_PULSO: if (S1 == 1) estado_atual <= VIU_ALTO;
                VIU_ALTO:  if (S1 == 0) estado_atual <= PULSO_OK;
                PULSO_OK:  estado_atual <= PULSO_OK;
                default:   estado_atual <= SEM_PULSO;
            endcase
        end
    end
endmodule`
          };
        }
      }
    ];
  }

  function buildUpCounterSolution(bits, maxCount, startVal) {
    const comps = [];
    const wires = [];
    const startX = 180;
    const stepX = 155;
    const ffY = 260;

    for (let i = 0; i < bits; i++) {
      comps.push({ id: "jk" + i, type: "JK", x: startX + i * stepX, y: ffY, label: "FF" + i });
      wires.push({ from: "IN_VCC:OUT", to: "jk" + i + ":J" });
      wires.push({ from: "IN_VCC:OUT", to: "jk" + i + ":K" });
      if (i === 0) {
        wires.push({ from: "IN_CLK:OUT", to: "jk0:CLK" });
      } else {
        wires.push({ from: "jk" + (i - 1) + ":Q", to: "jk" + i + ":CLK" });
      }
      wires.push({ from: "jk" + i + ":Q", to: "OUT_Q" + i + ":IN" });
    }

    const fullMod = (1 << bits) - 1;
    if (maxCount === fullMod && startVal === 0) {
      for (let i = 0; i < bits; i++) {
        wires.push({ from: "IN_VCC:OUT", to: "jk" + i + ":PRN" });
        wires.push({ from: "IN_VCC:OUT", to: "jk" + i + ":CLRN" });
      }
    } else {
      const resetNum = maxCount + 1;
      const ones = [];
      for (let i = 0; i < bits; i++) {
        if ((resetNum >> i) & 1) ones.push(i);
      }
      let gateType = "NAND2";
      let gateInputs = 2;
      if (ones.length <= 2) { gateType = "NAND2"; gateInputs = 2; }
      else if (ones.length === 3) { gateType = "NAND3"; gateInputs = 3; }
      else if (ones.length === 4) { gateType = "NAND4"; gateInputs = 4; }
      else { gateType = "NAND6"; gateInputs = 6; }

      comps.push({ id: "g_nand", type: gateType, x: startX + Math.floor((bits - 1) * stepX / 2), y: 80, label: "RST=" + resetNum });
      for (let idx = 0; idx < gateInputs; idx++) {
        if (idx < ones.length) {
          wires.push({ from: "jk" + ones[idx] + ":Q", to: "g_nand:IN" + idx });
        } else {
          wires.push({ from: "IN_VCC:OUT", to: "g_nand:IN" + idx });
        }
      }
      for (let i = 0; i < bits; i++) {
        const bitStart = (startVal >> i) & 1;
        if (bitStart === 1) {
          wires.push({ from: "g_nand:OUT", to: "jk" + i + ":PRN" });
          wires.push({ from: "IN_VCC:OUT", to: "jk" + i + ":CLRN" });
        } else {
          wires.push({ from: "IN_VCC:OUT", to: "jk" + i + ":PRN" });
          wires.push({ from: "g_nand:OUT", to: "jk" + i + ":CLRN" });
        }
      }
    }
    return { comps: comps, wires: wires };
  }

  function makeJkLevels() {
    return [
      {
        id: "jk01",
        type: "jk",
        title: "JK 01 — Contador Crescente 0 a 7 (Divisor por 8)",
        origin: "Aula 18 • Slides 4–10",
        difficulty: "Fácil",
        defaultParams: { bits: 3 },
        randomize: function () {
          return pick([{ bits: 3 }, { bits: 4 }]);
        },
        build: function (p) {
          const maxV = (1 << p.bits) - 1;
          const probes = [];
          for (let i = 0; i < p.bits; i++) {
            probes.push({ id: "OUT_Q" + i, label: "Q" + i + (i === 0 ? " (LSB)" : i === p.bits - 1 ? " (MSB)" : ""), x: 200 + i * 155, y: 500 });
          }
          return {
            params: p,
            bits: p.bits,
            inputs: [
              { id: "IN_CLK", label: "CLK", x: 30, y: 260 },
              { id: "IN_VCC", label: "VCC (1)", x: 30, y: 140 },
              { id: "IN_GND", label: "GND (0)", x: 30, y: 380 }
            ],
            probes: probes,
            prompt:
              "Monte um contador assíncrono crescente de 0 até " + maxV + " (" + p.bits +
              " bits / divisor por " + (maxV + 1) + ") usando Flip-Flops JK Mestre-Escravo (borda de descida ↓). " +
              "Ligue J=K=1 (VCC), PRN=CLRN=1 (VCC) e conecte Q0 (LSB) até Q" + (p.bits - 1) + " (MSB).",
            hint:
              "Adicione " + p.bits + " FFs JK. Ligue VCC em J, K, PRN e CLRN de todos. Ligue CLK no primeiro FF, e Q de cada FF no CLK do próximo.",
            testType: "counter",
            testConfig: { startVal: 0, endVal: maxV, direction: "up", bits: p.bits },
            solutionCircuit: buildUpCounterSolution(p.bits, maxV, 0)
          };
        }
      },
      {
        id: "jk02",
        type: "jk",
        title: "JK 02 — Contador Assíncrono Decrescente (7 a 0)",
        origin: "Aula 18 • Slides 17–18",
        difficulty: "Fácil",
        defaultParams: { bits: 3 },
        randomize: function () {
          return pick([{ bits: 3 }, { bits: 4 }]);
        },
        build: function (p) {
          const maxV = (1 << p.bits) - 1;
          const probes = [];
          for (let i = 0; i < p.bits; i++) {
            probes.push({ id: "OUT_Q" + i, label: "Q" + i, x: 200 + i * 155, y: 500 });
          }
          const comps = [];
          const wires = [];
          for (let i = 0; i < p.bits; i++) {
            comps.push({ id: "jk" + i, type: "JK", x: 180 + i * 155, y: 260, label: "FF" + i });
            wires.push({ from: "IN_VCC:OUT", to: "jk" + i + ":J" });
            wires.push({ from: "IN_VCC:OUT", to: "jk" + i + ":K" });
            wires.push({ from: "IN_VCC:OUT", to: "jk" + i + ":PRN" });
            wires.push({ from: "IN_VCC:OUT", to: "jk" + i + ":CLRN" });
            if (i === 0) wires.push({ from: "IN_CLK:OUT", to: "jk0:CLK" });
            else wires.push({ from: "jk" + (i - 1) + ":Qn", to: "jk" + i + ":CLK" });
            wires.push({ from: "jk" + i + ":Q", to: "OUT_Q" + i + ":IN" });
          }
          return {
            params: p,
            bits: p.bits,
            inputs: [
              { id: "IN_CLK", label: "CLK", x: 30, y: 260 },
              { id: "IN_VCC", label: "VCC (1)", x: 30, y: 140 },
              { id: "IN_GND", label: "GND (0)", x: 30, y: 380 }
            ],
            probes: probes,
            prompt:
              "Monte um contador assíncrono DECRESCENTE de " + maxV + " até 0 (" + p.bits +
              " bits) com Flip-Flops JK. Ambas as soluções equivalentes da Aula 18 são aceitas: (a) cascata de Qn→CLK lendo Q, ou (b) cascata de Q→CLK lendo as saídas barradas Qn!",
            hint:
              "Na forma mais direta: conecte Qn de cada FF na entrada CLK do próximo FF e leia as saídas em Q0..Q" + (p.bits - 1) + ".",
            testType: "counter_down",
            testConfig: { maxVal: maxV, bits: p.bits },
            solutionCircuit: { comps: comps, wires: wires }
          };
        }
      },
      {
        id: "jk03",
        type: "jk",
        title: "JK 03 — Contador 0 a 5 (NAND em CLEAR)",
        origin: "Aula 18 • Slide 15",
        difficulty: "Fácil",
        defaultParams: { maxVal: 5 },
        randomize: function () {
          return pick([{ maxVal: 5 }, { maxVal: 4 }, { maxVal: 6 }]);
        },
        build: function (p) {
          const bits = 3;
          const resetNum = p.maxVal + 1;
          const probes = [];
          for (let i = 0; i < bits; i++) probes.push({ id: "OUT_Q" + i, label: "Q" + i, x: 200 + i * 160, y: 500 });
          return {
            params: p,
            bits: bits,
            inputs: [
              { id: "IN_CLK", label: "CLK", x: 30, y: 260 },
              { id: "IN_VCC", label: "VCC (1)", x: 30, y: 140 },
              { id: "IN_GND", label: "GND (0)", x: 30, y: 380 }
            ],
            probes: probes,
            prompt:
              "Construa um contador assíncrono de 0 até " + p.maxVal + " com 3 Flip-Flops JK. Ao atingir " +
              resetNum + " (" + resetNum.toString(2).padStart(3, "0") +
              "₂), uma porta NAND deve enviar 0 para o CLRN de todos os FFs, reiniciando em 0 (PRN deve permanecer em VCC).",
            hint:
              "Detecte os bits iguais a 1 em " + resetNum + " (" + resetNum.toString(2).padStart(3, "0") +
              "₂) com uma porta NAND e ligue a saída em todos os pinos CLRN.",
            testType: "counter",
            testConfig: { startVal: 0, endVal: p.maxVal, direction: "up", bits: bits },
            solutionCircuit: buildUpCounterSolution(bits, p.maxVal, 0)
          };
        }
      },
      {
        id: "jk04",
        type: "jk",
        title: "JK 04 — Contador 1 a 5 (PRESET + CLEAR)",
        origin: "Aula 18 • Slide 16",
        difficulty: "Médio",
        defaultParams: { startVal: 1, maxVal: 5 },
        randomize: function () {
          return pick([
            { startVal: 1, maxVal: 5 },
            { startVal: 2, maxVal: 5 },
            { startVal: 1, maxVal: 6 }
          ]);
        },
        build: function (p) {
          const bits = 3;
          const resetNum = p.maxVal + 1;
          const probes = [];
          for (let i = 0; i < bits; i++) probes.push({ id: "OUT_Q" + i, label: "Q" + i, x: 200 + i * 160, y: 500 });
          return {
            params: p,
            bits: bits,
            inputs: [
              { id: "IN_CLK", label: "CLK", x: 30, y: 260 },
              { id: "IN_VCC", label: "VCC (1)", x: 30, y: 140 },
              { id: "IN_GND", label: "GND (0)", x: 30, y: 380 }
            ],
            probes: probes,
            prompt:
              "Construa um contador assíncrono que conte de " + p.startVal + " (" + p.startVal.toString(2).padStart(3, "0") +
              "₂) até " + p.maxVal + ". Ao atingir " + resetNum + " (" + resetNum.toString(2).padStart(3, "0") +
              "₂), a porta NAND deve reiniciar o contador em " + p.startVal +
              " usando PRESET (PRN) nos bits que valem 1 e CLEAR (CLRN) nos bits que valem 0. Nunca acione PRN=0 e CLRN=0 no mesmo FF!",
            hint:
              "Para iniciar em " + p.startVal.toString(2).padStart(3, "0") +
              "₂, ligue a saída da NAND no PRN dos FFs cujo bit inicial é 1 (com CLRN em VCC) e no CLRN dos FFs cujo bit inicial é 0 (com PRN em VCC).",
            testType: "counter",
            testConfig: { startVal: p.startVal, endVal: p.maxVal, direction: "up", bits: bits },
            solutionCircuit: buildUpCounterSolution(bits, p.maxVal, p.startVal)
          };
        }
      },
      {
        id: "jk05",
        type: "jk",
        title: "JK 05 — Contador de Década BCD (0 a 9)",
        origin: "Aula 18 • Slides 12–14",
        difficulty: "Médio",
        defaultParams: { maxVal: 9 },
        randomize: function () {
          return pick([{ maxVal: 9 }, { maxVal: 11 }, { maxVal: 12 }]);
        },
        build: function (p) {
          const bits = 4;
          const resetNum = p.maxVal + 1;
          const probes = [];
          for (let i = 0; i < bits; i++) probes.push({ id: "OUT_Q" + i, label: "Q" + i, x: 200 + i * 155, y: 500 });
          return {
            params: p,
            bits: bits,
            inputs: [
              { id: "IN_CLK", label: "CLK", x: 30, y: 260 },
              { id: "IN_VCC", label: "VCC (1)", x: 30, y: 140 },
              { id: "IN_GND", label: "GND (0)", x: 30, y: 380 }
            ],
            probes: probes,
            prompt:
              "Implemente o contador assíncrono de 0 até " + p.maxVal + " (" +
              (p.maxVal === 9 ? "Contador de Década BCD 8421" : "4 bits") +
              "). Ao atingir " + resetNum + " (" + resetNum.toString(2).padStart(4, "0") +
              "₂), uma porta NAND deve zerar os 4 Flip-Flops via CLRN.",
            hint:
              "Detecte " + resetNum + " (" + resetNum.toString(2).padStart(4, "0") +
              "₂) usando NAND ligada aos pinos Q que valem 1 em " + resetNum + " (ou NAND4 com Q e Qn) e realimente todos os CLRN.",
            testType: "counter",
            testConfig: { startVal: 0, endVal: p.maxVal, direction: "up", bits: bits },
            solutionCircuit: buildUpCounterSolution(bits, p.maxVal, 0)
          };
        }
      },
      {
        id: "jk06",
        type: "jk",
        title: "JK 06 — Contador Assíncrono 0 a 8",
        origin: "Aula 18 • Exercício 1",
        difficulty: "Médio",
        defaultParams: { maxVal: 8 },
        randomize: function () {
          return pick([{ maxVal: 8 }, { maxVal: 10 }, { maxVal: 13 }]);
        },
        build: function (p) {
          const bits = 4;
          const resetNum = p.maxVal + 1;
          const probes = [];
          for (let i = 0; i < bits; i++) probes.push({ id: "OUT_Q" + i, label: "Q" + i, x: 200 + i * 155, y: 500 });
          return {
            params: p,
            bits: bits,
            inputs: [
              { id: "IN_CLK", label: "CLK", x: 30, y: 260 },
              { id: "IN_VCC", label: "VCC (1)", x: 30, y: 140 },
              { id: "IN_GND", label: "GND (0)", x: 30, y: 380 }
            ],
            probes: probes,
            prompt:
              "Construa o contador assíncrono de 0 até " + p.maxVal + " com 4 Flip-Flops JK. O número " +
              p.maxVal + " deve aparecer na saída, zerando imediatamente ao atingir " + resetNum + " (" +
              resetNum.toString(2).padStart(4, "0") + "₂).",
            hint:
              "Como " + resetNum + "₁₀ = " + resetNum.toString(2).padStart(4, "0") +
              "₂, ligue uma porta NAND nesses bits iguais a 1 e conecte a saída em todos os CLRN.",
            testType: "counter",
            testConfig: { startVal: 0, endVal: p.maxVal, direction: "up", bits: bits },
            solutionCircuit: buildUpCounterSolution(bits, p.maxVal, 0)
          };
        }
      },
      {
        id: "jk07",
        type: "jk",
        title: "JK 07 — Contador Assíncrono 7 a 11 (PRESET + CLEAR)",
        origin: "Aula 18 • Exercício 2",
        difficulty: "Médio",
        defaultParams: { startVal: 7, maxVal: 11 },
        randomize: function () {
          return pick([
            { startVal: 7, maxVal: 11 },
            { startVal: 5, maxVal: 11 },
            { startVal: 3, maxVal: 9 }
          ]);
        },
        build: function (p) {
          const bits = 4;
          const resetNum = p.maxVal + 1;
          const probes = [];
          for (let i = 0; i < bits; i++) probes.push({ id: "OUT_Q" + i, label: "Q" + i, x: 200 + i * 155, y: 500 });
          return {
            params: p,
            bits: bits,
            inputs: [
              { id: "IN_CLK", label: "CLK", x: 30, y: 260 },
              { id: "IN_VCC", label: "VCC (1)", x: 30, y: 140 },
              { id: "IN_GND", label: "GND (0)", x: 30, y: 380 }
            ],
            probes: probes,
            prompt:
              "Construa um contador assíncrono que conte de " + p.startVal + " (" + p.startVal.toString(2).padStart(4, "0") +
              "₂) até " + p.maxVal + " (" + p.maxVal.toString(2).padStart(4, "0") +
              "₂). Ao atingir " + resetNum + " (" + resetNum.toString(2).padStart(4, "0") +
              "₂), deve recarregar " + p.startVal + " via PRESET/CLEAR.",
            hint:
              "Detecte " + resetNum + " (" + resetNum.toString(2).padStart(4, "0") +
              "₂) com NAND. Ligue a saída no PRN onde o bit de " + p.startVal + " é 1 e no CLRN onde é 0.",
            testType: "counter",
            testConfig: { startVal: p.startVal, endVal: p.maxVal, direction: "up", bits: bits },
            solutionCircuit: buildUpCounterSolution(bits, p.maxVal, p.startVal)
          };
        }
      },
      {
        id: "jk08",
        type: "jk",
        title: "JK 08 — Contador Assíncrono 0 a 47 (6 Bits)",
        origin: "Prova 2011.2 Q1",
        difficulty: "Difícil",
        defaultParams: { maxVal: 47 },
        randomize: function () {
          return pick([{ maxVal: 47 }, { maxVal: 39 }, { maxVal: 55 }]);
        },
        build: function (p) {
          const bits = 6;
          const resetNum = p.maxVal + 1;
          const probes = [];
          for (let i = 0; i < bits; i++) probes.push({ id: "OUT_Q" + i, label: "Q" + i, x: 200 + i * 155, y: 500 });
          return {
            params: p,
            bits: bits,
            inputs: [
              { id: "IN_CLK", label: "CLK", x: 30, y: 260 },
              { id: "IN_VCC", label: "VCC (1)", x: 30, y: 140 },
              { id: "IN_GND", label: "GND (0)", x: 30, y: 380 }
            ],
            probes: probes,
            prompt:
              "Implemente o contador de 0 até " + p.maxVal + " com 6 Flip-Flops JK (arraste a folha para os lados ou ajuste o zoom!). " +
              "Ao atingir " + resetNum + " (" + resetNum.toString(2).padStart(6, "0") +
              "₂), o circuito deve zerar todos os 6 Flip-Flops via CLRN.",
            hint:
              resetNum + "₁₀ = " + resetNum.toString(2).padStart(6, "0") +
              "₂. Você pode usar NAND2 (só nos bits 1) ou NAND6 completa (usando Q nos bits 1 e Qn nos bits 0).",
            testType: "counter",
            testConfig: { startVal: 0, endVal: p.maxVal, direction: "up", bits: bits },
            solutionCircuit: buildUpCounterSolution(bits, p.maxVal, 0)
          };
        }
      },
      {
        id: "jk09",
        type: "jk",
        title: "JK 09 — Contador Assíncrono 0 a 61 (6 Bits)",
        origin: "Prova Final 2021 Q1",
        difficulty: "Difícil",
        defaultParams: { maxVal: 61 },
        randomize: function () {
          return pick([{ maxVal: 61 }, { maxVal: 59 }, { maxVal: 53 }]);
        },
        build: function (p) {
          const bits = 6;
          const resetNum = p.maxVal + 1;
          const probes = [];
          for (let i = 0; i < bits; i++) probes.push({ id: "OUT_Q" + i, label: "Q" + i, x: 200 + i * 155, y: 500 });
          return {
            params: p,
            bits: bits,
            inputs: [
              { id: "IN_CLK", label: "CLK", x: 30, y: 260 },
              { id: "IN_VCC", label: "VCC (1)", x: 30, y: 140 },
              { id: "IN_GND", label: "GND (0)", x: 30, y: 380 }
            ],
            probes: probes,
            prompt:
              "Implemente o contador de 0 até " + p.maxVal + " com 6 Flip-Flops JK (o número " + p.maxVal +
              " deve ser exibido na saída!). Ao atingir " + resetNum + " (" + resetNum.toString(2).padStart(6, "0") +
              "₂), a porta NAND6 deve ativar o CLRN de todos os 6 FFs.",
            hint:
              resetNum + "₁₀ = " + resetNum.toString(2).padStart(6, "0") +
              "₂. Use uma porta NAND6 ligada nos bits Q correspondentes aos 1s e Qn (ou VCC) na entrada restante.",
            testType: "counter",
            testConfig: { startVal: 0, endVal: p.maxVal, direction: "up", bits: bits },
            solutionCircuit: buildUpCounterSolution(bits, p.maxVal, 0)
          };
        }
      },
      {
        id: "jk10",
        type: "jk",
        title: "JK 10 — Divisor de Frequência 64 Hz → 16, 2 e 1 Hz",
        origin: "Prova 2025.2 • Resumo SD",
        difficulty: "Médio",
        defaultParams: { clkHz: 64, dF: 4, dG: 32, dH: 64 },
        randomize: function () {
          return pick([
            { clkHz: 64, dF: 4, dG: 32, dH: 64 },
            { clkHz: 64, dF: 2, dG: 16, dH: 64 },
            { clkHz: 64, dF: 8, dG: 16, dH: 32 }
          ]);
        },
        build: function (p) {
          const idxF = Math.round(Math.log2(p.dF)) - 1;
          const idxG = Math.round(Math.log2(p.dG)) - 1;
          const idxH = Math.round(Math.log2(p.dH)) - 1;
          const fHz = p.clkHz / p.dF;
          const gHz = p.clkHz / p.dG;
          const hHz = p.clkHz / p.dH;
          const comps = [];
          const wires = [];
          for (let i = 0; i < 6; i++) {
            comps.push({ id: "jk" + i, type: "JK", x: 180 + i * 155, y: 250, label: "FF" + (i + 1) });
            wires.push({ from: "IN_VCC:OUT", to: "jk" + i + ":J" });
            wires.push({ from: "IN_VCC:OUT", to: "jk" + i + ":K" });
            wires.push({ from: "IN_VCC:OUT", to: "jk" + i + ":PRN" });
            wires.push({ from: "IN_VCC:OUT", to: "jk" + i + ":CLRN" });
            if (i === 0) wires.push({ from: "IN_CLK:OUT", to: "jk0:CLK" });
            else wires.push({ from: "jk" + (i - 1) + ":Q", to: "jk" + i + ":CLK" });
          }
          wires.push({ from: "jk" + idxF + ":Q", to: "OUT_F:IN" });
          wires.push({ from: "jk" + idxG + ":Q", to: "OUT_G:IN" });
          wires.push({ from: "jk" + idxH + ":Q", to: "OUT_H:IN" });
          return {
            params: p,
            bits: 6,
            inputs: [
              { id: "IN_CLK", label: "CLK (" + p.clkHz + "Hz)", x: 30, y: 250 },
              { id: "IN_VCC", label: "VCC (1)", x: 30, y: 130 },
              { id: "IN_GND", label: "GND (0)", x: 30, y: 370 }
            ],
            probes: [
              { id: "OUT_F", label: "F (" + fHz + "Hz)", x: 340, y: 500 },
              { id: "OUT_G", label: "G (" + gHz + "Hz)", x: 660, y: 500 },
              { id: "OUT_H", label: "H (" + hHz + "Hz)", x: 960, y: 500 }
            ],
            prompt:
              "Com CLK = " + p.clkHz + " Hz e 6 Flip-Flops JK em cascata (PRN e CLRN em VCC), gere as saídas F = " +
              fHz + " Hz (÷" + p.dF + "), G = " + gHz + " Hz (÷" + p.dG + ") e H = " + hHz + " Hz (÷" + p.dH + ").",
            hint:
              "Cada FF divide a frequência por 2: FF1→32Hz, FF2→16Hz, FF3→8Hz, FF4→4Hz, FF5→2Hz, FF6→1Hz.",
            testType: "divfreq_jk",
            testConfig: { dF: p.dF, dG: p.dG, dH: p.dH },
            solutionCircuit: { comps: comps, wires: wires }
          };
        }
      },
      {
        id: "jk11",
        type: "jk",
        title: "JK 11 — Shift Right / Registrador de Deslocamento (÷ 4)",
        origin: "Aula 18 Ex. 3 • Resumo SD",
        difficulty: "Médio",
        defaultParams: { bits: 4 },
        randomize: function () { return { bits: 4 }; },
        build: function (p) {
          const comps = [
            { id: "g_not", type: "NOT", x: 140, y: 310, label: "~D" },
            { id: "jk3", type: "JK", x: 250, y: 240, label: "X3 (MSB)" },
            { id: "jk2", type: "JK", x: 430, y: 240, label: "X2" },
            { id: "jk1", type: "JK", x: 610, y: 240, label: "X1" },
            { id: "jk0", type: "JK", x: 790, y: 240, label: "X0 (LSB)" }
          ];
          const wires = [
            { from: "IN_DATA:OUT", to: "jk3:J" },
            { from: "IN_DATA:OUT", to: "g_not:IN0" },
            { from: "g_not:OUT", to: "jk3:K" },
            { from: "jk3:Q", to: "jk2:J" }, { from: "jk3:Qn", to: "jk2:K" },
            { from: "jk2:Q", to: "jk1:J" }, { from: "jk2:Qn", to: "jk1:K" },
            { from: "jk1:Q", to: "jk0:J" }, { from: "jk1:Qn", to: "jk0:K" },
            { from: "IN_CLK:OUT", to: "jk3:CLK" }, { from: "IN_CLK:OUT", to: "jk2:CLK" },
            { from: "IN_CLK:OUT", to: "jk1:CLK" }, { from: "IN_CLK:OUT", to: "jk0:CLK" },
            { from: "IN_VCC:OUT", to: "jk3:PRN" }, { from: "IN_VCC:OUT", to: "jk3:CLRN" },
            { from: "IN_VCC:OUT", to: "jk2:PRN" }, { from: "IN_VCC:OUT", to: "jk2:CLRN" },
            { from: "IN_VCC:OUT", to: "jk1:PRN" }, { from: "IN_VCC:OUT", to: "jk1:CLRN" },
            { from: "IN_VCC:OUT", to: "jk0:PRN" }, { from: "IN_VCC:OUT", to: "jk0:CLRN" },
            { from: "jk3:Q", to: "OUT_X3:IN" }, { from: "jk2:Q", to: "OUT_X2:IN" },
            { from: "jk1:Q", to: "OUT_X1:IN" }, { from: "jk0:Q", to: "OUT_X0:IN" }
          ];
          return {
            params: p,
            bits: 4,
            interactiveInput: "IN_DATA",
            inputs: [
              { id: "IN_DATA", label: "DATA_IN", x: 30, y: 220 },
              { id: "IN_CLK", label: "CLK", x: 30, y: 340 },
              { id: "IN_VCC", label: "VCC (1)", x: 30, y: 110 },
              { id: "IN_GND", label: "GND (0)", x: 30, y: 460 }
            ],
            probes: [
              { id: "OUT_X3", label: "X3 (MSB)", x: 270, y: 490 },
              { id: "OUT_X2", label: "X2", x: 450, y: 490 },
              { id: "OUT_X1", label: "X1", x: 630, y: 490 },
              { id: "OUT_X0", label: "X0 (LSB)", x: 810, y: 490 }
            ],
            prompt:
              "Monte um Registrador de Deslocamento para a Direita (Shift Right / Divisor por 4) com 4 Flip-Flops JK. " +
              "Todos os FFs recebem o MESMO CLK (síncrono). DATA_IN entra em J de X3 e ~DATA_IN (NOT) entra em K de X3; depois Q→J e Qn→K para a direita (X3→X2→X1→X0). " +
              "Deslocar 2 bits à direita divide o número por 4 (os 2 bits que saem em X0 formam o resto!).",
            hint:
              "Ligue CLK comum nos 4 FFs, PRN=CLRN=VCC. Coloque uma porta NOT entre DATA_IN e K de X3. Conecte Q3→J2, Qn3→K2 e assim até X0.",
            testType: "shift_right",
            testConfig: { bits: 4 },
            solutionCircuit: { comps: comps, wires: wires }
          };
        }
      },
      {
        id: "jk12",
        type: "jk",
        title: "JK 12 — Contador Reversível (Controle X: 0=↑ / 1=↓)",
        origin: "Aula 18 • Slide 19",
        difficulty: "Difícil",
        defaultParams: { bits: 3 },
        randomize: function () { return { bits: 3 }; },
        build: function (p) {
          const comps = [
            { id: "nX", type: "NOT", x: 140, y: 110, label: "~X" },
            { id: "jk0", type: "JK", x: 180, y: 280, label: "FF0" },
            { id: "a0u", type: "AND2", x: 320, y: 170, label: "UP0" },
            { id: "a0d", type: "AND2", x: 320, y: 310, label: "DN0" },
            { id: "o0", type: "OR2", x: 420, y: 240, label: "MUX0" },
            { id: "jk1", type: "JK", x: 530, y: 280, label: "FF1" },
            { id: "a1u", type: "AND2", x: 670, y: 170, label: "UP1" },
            { id: "a1d", type: "AND2", x: 670, y: 310, label: "DN1" },
            { id: "o1", type: "OR2", x: 770, y: 240, label: "MUX1" },
            { id: "jk2", type: "JK", x: 880, y: 280, label: "FF2" }
          ];
          const wires = [
            { from: "IN_X:OUT", to: "nX:IN0" },
            { from: "IN_CLK:OUT", to: "jk0:CLK" },
            { from: "IN_VCC:OUT", to: "jk0:J" }, { from: "IN_VCC:OUT", to: "jk0:K" },
            { from: "IN_VCC:OUT", to: "jk0:PRN" }, { from: "IN_VCC:OUT", to: "jk0:CLRN" },
            { from: "IN_VCC:OUT", to: "jk1:J" }, { from: "IN_VCC:OUT", to: "jk1:K" },
            { from: "IN_VCC:OUT", to: "jk1:PRN" }, { from: "IN_VCC:OUT", to: "jk1:CLRN" },
            { from: "IN_VCC:OUT", to: "jk2:J" }, { from: "IN_VCC:OUT", to: "jk2:K" },
            { from: "IN_VCC:OUT", to: "jk2:PRN" }, { from: "IN_VCC:OUT", to: "jk2:CLRN" },
            { from: "jk0:Q", to: "a0u:IN0" }, { from: "nX:OUT", to: "a0u:IN1" },
            { from: "jk0:Qn", to: "a0d:IN0" }, { from: "IN_X:OUT", to: "a0d:IN1" },
            { from: "a0u:OUT", to: "o0:IN0" }, { from: "a0d:OUT", to: "o0:IN1" },
            { from: "o0:OUT", to: "jk1:CLK" },
            { from: "jk1:Q", to: "a1u:IN0" }, { from: "nX:OUT", to: "a1u:IN1" },
            { from: "jk1:Qn", to: "a1d:IN0" }, { from: "IN_X:OUT", to: "a1d:IN1" },
            { from: "a1u:OUT", to: "o1:IN0" }, { from: "a1d:OUT", to: "o1:IN1" },
            { from: "o1:OUT", to: "jk2:CLK" },
            { from: "jk0:Q", to: "OUT_Q0:IN" },
            { from: "jk1:Q", to: "OUT_Q1:IN" },
            { from: "jk2:Q", to: "OUT_Q2:IN" }
          ];
          return {
            params: p,
            bits: 3,
            interactiveInput: "IN_X",
            inputs: [
              { id: "IN_X", label: "X (0=↑ 1=↓)", x: 30, y: 110 },
              { id: "IN_CLK", label: "CLK", x: 30, y: 280 },
              { id: "IN_VCC", label: "VCC (1)", x: 30, y: 390 },
              { id: "IN_GND", label: "GND (0)", x: 30, y: 490 }
            ],
            probes: [
              { id: "OUT_Q0", label: "Q0 (LSB)", x: 200, y: 520 },
              { id: "OUT_Q1", label: "Q1", x: 550, y: 520 },
              { id: "OUT_Q2", label: "Q2 (MSB)", x: 900, y: 520 }
            ],
            prompt:
              "Construa um contador assíncrono reversível de 3 bits com sinal de controle X: quando X=0 conta CRESCENTE (0→7); quando X=1 conta DECRESCENTE (7→0). " +
              "Use portas AND2, OR2 e NOT entre os FFs para selecionar Q (se X=0) ou Qn (se X=1) como clock do estágio seguinte.",
            hint:
              "Entre cada par de FFs, implemente o seletor: CLK_prox = (Q & ~X) | (Qn & X) usando 1 NOT (para ~X), 2 AND2 e 1 OR2.",
            testType: "reversible",
            testConfig: { bits: 3 },
            solutionCircuit: { comps: comps, wires: wires }
          };
        }
      },
      {
        id: "jk13",
        type: "jk",
        title: "JK 13 — Detector de Pulso 0→1→0 em S1 (Bloco Prova 2023.1)",
        origin: "Anotações Monitoria • Q4",
        difficulty: "Difícil",
        defaultParams: {},
        randomize: function () { return {}; },
        build: function (p) {
          const comps = [
            { id: "nS1", type: "NOT", x: 160, y: 190, label: "~S1" },
            { id: "jk_up", type: "JK", x: 300, y: 170, label: "FF_SUBIDA" },
            { id: "jk_dn", type: "JK", x: 300, y: 350, label: "FF_DESCIDA" },
            { id: "g_and", type: "AND2", x: 500, y: 260, label: "PULSO_OK" }
          ];
          const wires = [
            { from: "IN_S1:OUT", to: "nS1:IN0" },
            { from: "nS1:OUT", to: "jk_up:CLK" },
            { from: "IN_S1:OUT", to: "jk_dn:CLK" },
            { from: "IN_VCC:OUT", to: "jk_up:J" }, { from: "IN_GND:OUT", to: "jk_up:K" },
            { from: "IN_VCC:OUT", to: "jk_dn:J" }, { from: "IN_GND:OUT", to: "jk_dn:K" },
            { from: "IN_VCC:OUT", to: "jk_up:PRN" }, { from: "IN_CLR:OUT", to: "jk_up:CLRN" },
            { from: "IN_VCC:OUT", to: "jk_dn:PRN" }, { from: "IN_CLR:OUT", to: "jk_dn:CLRN" },
            { from: "jk_up:Q", to: "g_and:IN0" },
            { from: "jk_dn:Q", to: "g_and:IN1" },
            { from: "g_and:OUT", to: "OUT_DET:IN" }
          ];
          return {
            params: p,
            bits: 1,
            interactiveInput: "IN_S1",
            inputs: [
              { id: "IN_S1", label: "S1 (Pulso)", x: 30, y: 260 },
              { id: "IN_CLR", label: "CLR_N (0=zera)", x: 30, y: 400 },
              { id: "IN_VCC", label: "VCC (1)", x: 30, y: 110 },
              { id: "IN_GND", label: "GND (0)", x: 30, y: 500 }
            ],
            probes: [
              { id: "OUT_DET", label: "DET (1=viu 0→1→0)", x: 660, y: 270 }
            ],
            prompt:
              "Monte o bloco detector de pulso completo 0→1→0 em S1 da Questão 4 da monitoria usando 2 Flip-Flops JK (com J=1, K=0), 1 NOT e 1 AND2. " +
              "A saída DET deve permanecer 0 inicialmente e quando S1 apenas sobe (0→1), indo para 1 somente após S1 completar a descida (1→0), mantendo-se em 1 até CLR_N=0.",
            hint:
              "Com J=1 e K=0, o FF grava 1 na primeira borda de descida no seu CLK. Ligue ~S1 (via NOT) no CLK do FF_SUBIDA, S1 direto no CLK do FF_DESCIDA, CLR_N nos CLRN e una as saídas Q numa AND2.",
            testType: "pulse_detector",
            testConfig: {},
            solutionCircuit: { comps: comps, wires: wires }
          };
        }
      }
    ];
  }

  function getDiagramToolkit(inst) {
    if (!inst) return { exampleCond: "ex: entrada == 1", vars: [], values: [] };
    const vars = [];
    const values = [];
    const seenVar = new Set();
    const seenVal = new Set();

    function addVar(name, desc, kind) {
      if (!name || seenVar.has(name)) return;
      seenVar.add(name);
      vars.push({ name, desc: desc || "", kind: kind || "in" });
    }
    function addVal(val, desc) {
      const s = String(val);
      if (seenVal.has(s)) return;
      seenVal.add(s);
      values.push({ val: s, desc: desc || "" });
    }

    (inst.inputs || []).forEach(inp => {
      if (inp.name !== inst.clock) {
        addVar(inp.name, inp.desc || "Entrada", "in");
      }
    });

    addVal("0", "Nível baixo");
    addVal("1", "Nível alto");

    const cfg = inst.testConfig || {};
    const t = inst.testType || "";
    let exampleCond = "ex: condicao == 1";

    if (t === "debouncing" || t === "debouncing_rstn") {
      addVar("contador", "Ciclos de debouncing", "aux");
      addVar("tempo", "Alias de contador", "aux");
      if (cfg.cycles) addVal(cfg.cycles, "Ciclos do debouncing");
      exampleCond = "ex: " + (cfg.btn || "A") + " == 0";
    } else if (t === "semaforo") {
      addVar("contador", "Contador de ciclos", "aux");
      addVar("fim", "Fim do tempo do estado", "aux");
      if (cfg.cVerde) addVal(cfg.cVerde, "Tempo Verde");
      if (cfg.cAmarelo) addVal(cfg.cAmarelo, "Tempo Amarelo");
      if (cfg.cVermelho) addVal(cfg.cVermelho, "Tempo Vermelho");
      exampleCond = "ex: contador == " + (cfg.cVerde || 1200000000);
    } else if (t === "contador4s") {
      addVar("contador", "Ciclos do temporizador", "aux");
      addVar("M", "Saída contadora", "aux");
      if (cfg.cycles) addVal(cfg.cycles, "Ciclos do intervalo");
      if (cfg.maxVal) addVal(cfg.maxVal, "Limite máximo de M");
      exampleCond = "ex: RST == 1";
    } else if (t === "ecu") {
      addVar("portas_abertas", "~P1 | ~P2 | ~M", "aux");
      addVar("contador", "Ciclos da sirene (1s)", "aux");
      if (cfg.cycles) addVal(cfg.cycles, "Ciclos da sirene");
      exampleCond = "ex: IG == 1 && portas_abertas";
    } else if (t === "arcondicionado") {
      addVar("contador", "Ciclos de monitoramento", "aux");
      if (cfg.cycles) addVal(cfg.cycles, "Ciclos de leitura");
      if (cfg.tMin !== undefined) addVal(cfg.tMin, "Temp. mín (°C)");
      if (cfg.tMax !== undefined) addVal(cfg.tMax, "Temp. máx (°C)");
      exampleCond = "ex: M > " + (cfg.tMax || 25) + " && contador == " + (cfg.cycles || 60000000);
    } else if (t === "protocolo") {
      addVar("dado", "Palavra de 4 bits lida", "aux");
      addVar("i", "Índice do bit (0..3)", "aux");
      addVal("3", "Último bit (i == 3)");
      if (cfg.key1Str) addVal("4'b" + cfg.key1Str, "Tecla 1 (S=1)");
      if (cfg.key2Str) addVal("4'b" + cfg.key2Str, "Tecla 2 (S=0)");
      exampleCond = "ex: Data == 0";
    } else if (t === "multiplos") {
      if (cfg.divM) addVal(cfg.divM, "Divisor de M");
      if (cfg.divN) addVal(cfg.divN, "Divisor de N");
      exampleCond = "ex: Reset == 1";
    } else if (t === "divfreq_multi") {
      if (cfg.d3) addVal(cfg.d3 - 1, "Último estado");
      exampleCond = "ex: rst == 0";
    } else if (t === "divfreq_exact") {
      addVar("cont", "Contador de ciclos", "aux");
      if (cfg.half) addVal(cfg.half - 1, "Meio período - 1");
      if (cfg.half) addVal(cfg.half, "Meio período");
      exampleCond = "ex: cont == " + ((cfg.half || 5) - 1);
    } else if (t === "pulsos2") {
      addVal("15", "Limite máximo (4 bits)");
      exampleCond = "ex: I == 1";
    } else if (t === "condicional4s") {
      addVar("cont", "Contador da janela", "aux");
      if (cfg.cycles) addVal(cfg.cycles - 1, "Fim da janela (ciclos - 1)");
      if (cfg.cycles) addVal(cfg.cycles, "Ciclos da janela");
      exampleCond = "ex: S1 == 1";
    }

    return { exampleCond, vars, values };
  }

  return {
    fsmLevels: makeFsmLevels(),
    jkLevels: makeJkLevels(),
    getDiagramToolkit: getDiagramToolkit,
    getAllLevels: function () {
      return this.fsmLevels.concat(this.jkLevels);
    }
  };
})();
