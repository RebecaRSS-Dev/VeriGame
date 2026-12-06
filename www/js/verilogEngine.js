window.VerilogEngine = (function () {
  function stripComments(src) {
    return src
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/\/\/[^\n]*/g, "");
  }

  function parseNumberLiteral(tok) {
    const clean = tok.replace(/_/g, "");
    const sized = /^(\d*)'([bdhoBDHO])([0-9a-fA-FxXzZ]+)$/.exec(clean);
    if (sized) {
      const base = sized[2].toLowerCase();
      const digits = sized[3].replace(/[xXzZ]/g, "0");
      if (base === "b") return parseInt(digits, 2);
      if (base === "d") return parseInt(digits, 10);
      if (base === "h") return parseInt(digits, 16);
      if (base === "o") return parseInt(digits, 8);
    }
    if (/^\d+$/.test(clean)) return parseInt(clean, 10);
    return NaN;
  }

  function tokenize(src) {
    const tokens = [];
    let i = 0;
    let line = 1;
    const n = src.length;
    while (i < n) {
      const ch = src[i];
      if (ch === "\n") { line++; i++; continue; }
      if (/\s/.test(ch)) { i++; continue; }

      const three = src.slice(i, i + 3);
      if (three === "===" || three === "!==") {
        tokens.push({ type: "op", value: three, line });
        i += 3;
        continue;
      }
      const two = src.slice(i, i + 2);
      if (["<=", ">=", "==", "!=", "&&", "||", "<<", ">>"].includes(two)) {
        tokens.push({ type: "op", value: two, line });
        i += 2;
        continue;
      }

      if (/[0-9]/.test(ch) || (ch === "'" && i + 1 < n && /[bdhoBDHO]/.test(src[i + 1]))) {
        let start = i;
        while (i < n && /[0-9a-fA-FxXzZ_']/.test(src[i])) i++;
        const raw = src.slice(start, i);
        const val = parseNumberLiteral(raw);
        if (!Number.isNaN(val)) {
          tokens.push({ type: "num", value: val, raw, line });
          continue;
        }
        i = start;
      }

      if (/[A-Za-z_]/.test(ch)) {
        let start = i;
        while (i < n && /[A-Za-z0-9_$]/.test(src[i])) i++;
        const word = src.slice(start, i);
        tokens.push({ type: "id", value: word, line });
        continue;
      }

      if ("(){}[];:,=#@+-*/%&|^~<>!?.".includes(ch)) {
        tokens.push({ type: "punc", value: ch, line });
        i++;
        continue;
      }

      i++;
    }
    return tokens;
  }

  function parseVerilog(rawCode) {
    const cleaned = stripComments(rawCode || "");
    const tokens = tokenize(cleaned);
    let pos = 0;

    function peek(offset) { return tokens[pos + (offset || 0)] || null; }
    function next() { return tokens[pos++] || null; }
    function match(val) {
      const t = peek();
      if (t && t.value === val) { pos++; return t; }
      return null;
    }
    function expect(val, ctx) {
      const t = next();
      if (!t || t.value !== val) {
        const got = t ? "'" + t.value + "' (linha " + t.line + ")" : "fim do arquivo";
        throw new Error("Esperado '" + val + "' " + (ctx || "") + ", encontrado " + got + ".");
      }
      return t;
    }

    const ast = {
      moduleName: "fsm",
      ports: {},
      regs: {},
      wires: {},
      params: {},
      assigns: [],
      initials: [],
      alwaysBlocks: [],
      constants: new Set()
    };

    function parseWidth() {
      if (!match("[")) return 1;
      const msb = parseExpr();
      expect(":", "na largura do vetor");
      const lsb = parseExpr();
      expect("]", "na largura do vetor");
      const mVal = evalConst(msb, ast.params);
      const lVal = evalConst(lsb, ast.params);
      return Math.max(1, Math.abs(mVal - lVal) + 1);
    }

    function parseExpr() { return parseTernary(); }
    function parseTernary() {
      let node = parseOr();
      if (match("?")) {
        const tBranch = parseExpr();
        expect(":", "no operador ternário");
        const fBranch = parseTernary();
        return { kind: "ternary", cond: node, thenExpr: tBranch, elseExpr: fBranch };
      }
      return node;
    }
    function parseOr() {
      let left = parseAnd();
      while (match("||")) left = { kind: "bin", op: "||", left, right: parseAnd() };
      return left;
    }
    function parseAnd() {
      let left = parseBitOr();
      while (match("&&")) left = { kind: "bin", op: "&&", left, right: parseBitOr() };
      return left;
    }
    function parseBitOr() {
      let left = parseBitXor();
      while (match("|")) left = { kind: "bin", op: "|", left, right: parseBitXor() };
      return left;
    }
    function parseBitXor() {
      let left = parseBitAnd();
      while (match("^")) left = { kind: "bin", op: "^", left, right: parseBitAnd() };
      return left;
    }
    function parseBitAnd() {
      let left = parseEq();
      while (match("&")) left = { kind: "bin", op: "&", left, right: parseEq() };
      return left;
    }
    function parseEq() {
      let left = parseRel();
      while (peek() && ["==", "!=", "===", "!=="].includes(peek().value)) {
        const op = next().value;
        left = { kind: "bin", op, left, right: parseRel() };
      }
      return left;
    }
    function parseRel() {
      let left = parseShift();
      while (peek() && ["<", ">", "<=", ">="].includes(peek().value)) {
        const op = next().value;
        left = { kind: "bin", op, left, right: parseShift() };
      }
      return left;
    }
    function parseShift() {
      let left = parseAdd();
      while (peek() && ["<<", ">>"].includes(peek().value)) {
        const op = next().value;
        left = { kind: "bin", op, left, right: parseAdd() };
      }
      return left;
    }
    function parseAdd() {
      let left = parseMul();
      while (peek() && (peek().value === "+" || peek().value === "-")) {
        const op = next().value;
        left = { kind: "bin", op, left, right: parseMul() };
      }
      return left;
    }
    function parseMul() {
      let left = parseUnary();
      while (peek() && ["*", "/", "%"].includes(peek().value)) {
        const op = next().value;
        left = { kind: "bin", op, left, right: parseUnary() };
      }
      return left;
    }
    function parseUnary() {
      if (peek() && ["!", "~", "-", "+"].includes(peek().value)) {
        const op = next().value;
        return { kind: "unary", op, arg: parseUnary() };
      }
      return parsePrimary();
    }
    function parsePrimary() {
      const t = peek();
      if (!t) throw new Error("Expressão incompleta no código Verilog.");
      if (t.type === "num") {
        next();
        ast.constants.add(t.value);
        return { kind: "num", value: t.value };
      }
      if (match("(")) {
        const e = parseExpr();
        expect(")", "na expressão");
        return e;
      }
      if (match("{")) {
        const parts = [parseExpr()];
        while (match(",")) parts.push(parseExpr());
        expect("}", "na concatenação");
        return { kind: "concat", parts };
      }
      if (t.type === "id") {
        next();
        if (match("[")) {
          const idx = parseExpr();
          if (match(":")) {
            const idx2 = parseExpr();
            expect("]", "no fatiamento de bits");
            return { kind: "slice", name: t.value, hi: idx, lo: idx2 };
          }
          expect("]", "na indexação de bit");
          return { kind: "index", name: t.value, idx };
        }
        return { kind: "id", name: t.value };
      }
      throw new Error("Token inesperado '" + t.value + "' na linha " + t.line + ".");
    }

    function parseStmt() {
      const t = peek();
      if (!t) return null;
      if (match(";")) return { kind: "noop" };

      if (match("begin")) {
        if (match(":")) next();
        const body = [];
        while (peek() && peek().value !== "end") {
          const s = parseStmt();
          if (s) body.push(s);
        }
        expect("end", "para fechar 'begin'");
        return { kind: "block", body };
      }

      if (match("if")) {
        expect("(", "após 'if'");
        const cond = parseExpr();
        expect(")", "na condição do 'if'");
        const thenStmt = parseStmt();
        let elseStmt = null;
        if (match("else")) elseStmt = parseStmt();
        return { kind: "if", cond, thenStmt, elseStmt };
      }

      if (match("case") || match("casez") || match("casex")) {
        expect("(", "após 'case'");
        const expr = parseExpr();
        expect(")", "no 'case'");
        const items = [];
        let defaultStmt = null;
        while (peek() && peek().value !== "endcase") {
          if (match("default")) {
            match(":");
            defaultStmt = parseStmt();
          } else {
            const labels = [parseExpr()];
            while (match(",")) labels.push(parseExpr());
            expect(":", "no item do 'case'");
            const stmt = parseStmt();
            items.push({ labels, stmt });
          }
        }
        expect("endcase", "para fechar 'case'");
        return { kind: "case", expr, items, defaultStmt };
      }

      if (t.type === "id") {
        const line = t.line;
        const name = next().value;
        let idx = null;
        if (match("[")) {
          idx = parseExpr();
          expect("]", "na atribuição de bit");
        }
        const opTok = next();
        if (!opTok || (opTok.value !== "=" && opTok.value !== "<=")) {
          throw new Error("Esperado '=' ou '<=' após '" + name + "' na linha " + line + ".");
        }
        const rhs = parseExpr();
        expect(";", "após atribuição na linha " + line);
        return { kind: "assign", lhs: name, idx, op: opTok.value, rhs, line };
      }

      throw new Error("Comando inesperado '" + t.value + "' na linha " + t.line + ".");
    }

    function parsePortHeader() {
      if (!match("(")) return;
      let curDir = null;
      let curReg = false;
      let curWidth = 1;
      while (peek() && peek().value !== ")") {
        if (peek().value === "input" || peek().value === "output" || peek().value === "inout") {
          curDir = next().value;
          curReg = false;
          if (match("reg")) curReg = true;
          else match("wire");
          curWidth = parseWidth();
        } else if (match("reg")) {
          curReg = true;
          curWidth = parseWidth();
        } else if (match("wire")) {
          curReg = false;
          curWidth = parseWidth();
        }
        const idTok = next();
        if (!idTok || idTok.type !== "id") break;
        const name = idTok.value;
        let initVal = null;
        if (match("=")) initVal = evalConst(parseExpr(), ast.params);
        if (curDir) {
          ast.ports[name] = { dir: curDir, width: curWidth, isReg: curReg };
          if (curReg) ast.regs[name] = { width: curWidth, init: initVal !== null ? initVal : 0 };
        }
        match(",");
      }
      expect(")", "na lista de portas do módulo");
    }

    function parseDecl(keyword) {
      let isReg = keyword === "reg" || keyword === "integer";
      let isDir = keyword === "input" || keyword === "output" || keyword === "inout";
      if (isDir) {
        if (match("reg")) isReg = true;
        else match("wire");
      }
      let width = keyword === "integer" ? 32 : parseWidth();
      while (peek() && peek().value !== ";") {
        const idTok = next();
        if (!idTok || idTok.type !== "id") break;
        const name = idTok.value;
        let initExpr = null;
        if (match("=")) initExpr = parseExpr();

        if (keyword === "localparam" || keyword === "parameter") {
          const v = initExpr ? evalConst(initExpr, ast.params) : 0;
          ast.params[name] = v;
          ast.constants.add(v);
        } else if (keyword === "wire") {
          ast.wires[name] = { width };
          if (initExpr) ast.assigns.push({ lhs: name, expr: initExpr });
        } else {
          if (isDir) {
            ast.ports[name] = { dir: keyword, width, isReg };
          }
          if (isReg) {
            const v = initExpr ? evalConst(initExpr, ast.params) : 0;
            ast.regs[name] = { width, init: v };
          }
        }
        if (!match(",")) break;
      }
      match(";");
    }

    while (pos < tokens.length) {
      const t = peek();
      if (match("module")) {
        const nameTok = next();
        if (nameTok) ast.moduleName = nameTok.value;
        parsePortHeader();
        expect(";", "após declaração do module");
        continue;
      }
      if (match("endmodule")) break;

      if (["input", "output", "inout", "reg", "wire", "integer", "parameter", "localparam"].includes(t.value)) {
        parseDecl(next().value);
        continue;
      }

      if (match("assign")) {
        const name = next().value;
        expect("=", "no assign");
        const expr = parseExpr();
        expect(";", "no assign");
        ast.assigns.push({ lhs: name, expr });
        continue;
      }

      if (match("initial")) {
        ast.initials.push(parseStmt());
        continue;
      }

      if (match("always")) {
        const line = t.line;
        expect("@", "após 'always'");
        let isSeq = false;
        const sens = [];
        if (match("*")) {
          isSeq = false;
        } else {
          expect("(", "na lista de sensibilidade do always");
          if (match("*")) {
            isSeq = false;
          } else {
            while (peek() && peek().value !== ")") {
              if (match("or") || match(",")) continue;
              if (match("posedge")) {
                isSeq = true;
                sens.push({ edge: "posedge", signal: next().value });
              } else if (match("negedge")) {
                isSeq = true;
                sens.push({ edge: "negedge", signal: next().value });
              } else {
                sens.push({ edge: "level", signal: next().value });
              }
            }
          }
          expect(")", "para fechar lista de sensibilidade");
        }
        const body = parseStmt();
        ast.alwaysBlocks.push({ isSeq, sens, body, line });
        continue;
      }

      next();
    }

    return ast;
  }

  function evalConst(node, params) {
    if (!node) return 0;
    if (node.kind === "num") return node.value;
    if (node.kind === "id") return params[node.name] !== undefined ? params[node.name] : 0;
    if (node.kind === "unary") {
      const v = evalConst(node.arg, params);
      if (node.op === "-") return -v;
      if (node.op === "~") return ~v;
      if (node.op === "!") return v ? 0 : 1;
      return v;
    }
    if (node.kind === "bin") {
      const a = evalConst(node.left, params);
      const b = evalConst(node.right, params);
      switch (node.op) {
        case "+": return a + b;
        case "-": return a - b;
        case "*": return a * b;
        case "/": return b ? Math.trunc(a / b) : 0;
        case "%": return b ? (a % b) : 0;
        case "<<": return a << b;
        case ">>": return a >>> b;
        default: return 0;
      }
    }
    return 0;
  }

  function maskWidth(val, width) {
    if (!width || width >= 32) return val >>> 0;
    const mask = (1 << width) - 1;
    return (val & mask) >>> 0;
  }

  function checkStaticRules(ast, levelInstance) {
    const errors = [];
    if (ast.alwaysBlocks.length === 0) {
      errors.push("Nenhum bloco always encontrado. Uma FSM precisa de blocos always @(posedge ...) e/ou always @(*).");
    }

    const declared = new Set([
      ...Object.keys(ast.ports),
      ...Object.keys(ast.regs),
      ...Object.keys(ast.wires),
      ...Object.keys(ast.params)
    ]);

    function walkStmt(stmt, isSeq, blockLine) {
      if (!stmt) return;
      if (stmt.kind === "block") {
        stmt.body.forEach(s => walkStmt(s, isSeq, blockLine));
      } else if (stmt.kind === "if") {
        walkStmt(stmt.thenStmt, isSeq, blockLine);
        walkStmt(stmt.elseStmt, isSeq, blockLine);
      } else if (stmt.kind === "case") {
        stmt.items.forEach(it => walkStmt(it.stmt, isSeq, blockLine));
        walkStmt(stmt.defaultStmt, isSeq, blockLine);
      } else if (stmt.kind === "assign") {
        if (!declared.has(stmt.lhs)) {
          errors.push("Variável '" + stmt.lhs + "' usada na linha " + stmt.line + " não foi declarada (verifique se houve erro de digitação).");
        }
        if (isSeq && stmt.op === "=") {
          errors.push("Erro de boa prática (linha " + stmt.line + "): atribuição bloqueante '=' usada em '" + stmt.lhs + "' dentro de bloco sequencial always @(posedge/negedge). Use '<='!");
        }
        if (!isSeq && stmt.op === "<=") {
          errors.push("Erro de boa prática (linha " + stmt.line + "): atribuição não-bloqueante '<=' usada em '" + stmt.lhs + "' dentro de bloco combinacional always @(*). Use '='!");
        }
      }
    }

    let hasSeq = false;
    ast.alwaysBlocks.forEach(b => {
      if (b.isSeq) hasSeq = true;
      walkStmt(b.body, b.isSeq, b.line);
    });

    if (!hasSeq) {
      errors.push("Falta pelo menos um bloco sequencial always @(posedge " + levelInstance.clock + ") para armazenar o estado da FSM.");
    }

    for (const out of levelInstance.outputs) {
      if (!declared.has(out.name)) {
        errors.push("A saída obrigatória '" + out.name + "' não foi declarada no módulo.");
      }
    }

    if (levelInstance.reset && levelInstance.testType !== "contador4s" && levelInstance.testType !== "multiplos") {
      const codeRefsReset = ast.alwaysBlocks.some(b =>
        b.sens.some(s => s.signal === levelInstance.reset) || stmtMentions(b.body, levelInstance.reset)
      );
      if (!codeRefsReset) {
        errors.push("O sinal de reset '" + levelInstance.reset + "' não está sendo tratado em nenhum bloco always.");
      }
    }

    return errors;
  }

  function stmtMentions(stmt, name) {
    if (!stmt) return false;
    if (stmt.kind === "block") return stmt.body.some(s => stmtMentions(s, name));
    if (stmt.kind === "if") return exprMentions(stmt.cond, name) || stmtMentions(stmt.thenStmt, name) || stmtMentions(stmt.elseStmt, name);
    if (stmt.kind === "case") return exprMentions(stmt.expr, name) || stmt.items.some(i => stmtMentions(i.stmt, name)) || stmtMentions(stmt.defaultStmt, name);
    if (stmt.kind === "assign") return stmt.lhs === name || exprMentions(stmt.rhs, name);
    return false;
  }

  function exprMentions(expr, name) {
    if (!expr) return false;
    if (expr.kind === "id") return expr.name === name;
    if (expr.kind === "index") return expr.name === name || exprMentions(expr.idx, name);
    if (expr.kind === "slice") return expr.name === name;
    if (expr.kind === "unary") return exprMentions(expr.arg, name);
    if (expr.kind === "bin") return exprMentions(expr.left, name) || exprMentions(expr.right, name);
    if (expr.kind === "ternary") return exprMentions(expr.cond, name) || exprMentions(expr.thenExpr, name) || exprMentions(expr.elseExpr, name);
    if (expr.kind === "concat") return expr.parts.some(p => exprMentions(p, name));
    return false;
  }

  function createSimulator(ast, levelInstance) {
    const state = {};
    const widths = {};

    for (const [k, v] of Object.entries(ast.ports)) {
      state[k] = 0;
      widths[k] = v.width || 1;
    }
    for (const [k, v] of Object.entries(ast.regs)) {
      state[k] = maskWidth(v.init || 0, v.width);
      widths[k] = v.width || 1;
    }
    for (const [k, v] of Object.entries(ast.wires)) {
      state[k] = 0;
      widths[k] = v.width || 1;
    }

    const sortedConstants = Array.from(ast.constants)
      .filter(c => Number.isFinite(c) && c >= 0)
      .sort((a, b) => a - b);

    function evalExpr(expr) {
      if (!expr) return 0;
      switch (expr.kind) {
        case "num": return expr.value;
        case "id":
          if (ast.params[expr.name] !== undefined) return ast.params[expr.name];
          return state[expr.name] !== undefined ? state[expr.name] : 0;
        case "index": {
          const base = state[expr.name] !== undefined ? state[expr.name] : 0;
          const idx = evalExpr(expr.idx);
          return (base >>> idx) & 1;
        }
        case "slice": {
          const base = state[expr.name] !== undefined ? state[expr.name] : 0;
          const hi = evalExpr(expr.hi);
          const lo = evalExpr(expr.lo);
          const w = Math.abs(hi - lo) + 1;
          return maskWidth(base >>> Math.min(hi, lo), w);
        }
        case "unary": {
          const a = evalExpr(expr.arg);
          if (expr.op === "!") return a ? 0 : 1;
          if (expr.op === "~") {
            const w = expr.arg.kind === "id" ? (widths[expr.arg.name] || 1) : 1;
            return maskWidth(~a, w);
          }
          if (expr.op === "-") return -a;
          return a;
        }
        case "bin": {
          const a = evalExpr(expr.left);
          const b = evalExpr(expr.right);
          switch (expr.op) {
            case "+": return a + b;
            case "-": return a - b;
            case "*": return a * b;
            case "/": return b ? Math.trunc(a / b) : 0;
            case "%": return b ? (a % b) : 0;
            case "&": return (a & b) >>> 0;
            case "|": return (a | b) >>> 0;
            case "^": return (a ^ b) >>> 0;
            case "&&": return (a && b) ? 1 : 0;
            case "||": return (a || b) ? 1 : 0;
            case "==": case "===": return a === b ? 1 : 0;
            case "!=": case "!==": return a !== b ? 1 : 0;
            case "<": return a < b ? 1 : 0;
            case "<=": return a <= b ? 1 : 0;
            case ">": return a > b ? 1 : 0;
            case ">=": return a >= b ? 1 : 0;
            case "<<": return (a << b) >>> 0;
            case ">>": return a >>> b;
            default: return 0;
          }
        }
        case "ternary":
          return evalExpr(expr.cond) ? evalExpr(expr.thenExpr) : evalExpr(expr.elseExpr);
        case "concat": {
          let acc = 0;
          for (const p of expr.parts) {
            const w = p.kind === "id" ? (widths[p.name] || 1) : 1;
            acc = ((acc << w) | maskWidth(evalExpr(p), w)) >>> 0;
          }
          return acc;
        }
        default: return 0;
      }
    }

    function execStmt(stmt, pending, isSeq) {
      if (!stmt || stmt.kind === "noop") return;
      if (stmt.kind === "block") {
        for (const s of stmt.body) execStmt(s, pending, isSeq);
      } else if (stmt.kind === "if") {
        if (evalExpr(stmt.cond)) execStmt(stmt.thenStmt, pending, isSeq);
        else if (stmt.elseStmt) execStmt(stmt.elseStmt, pending, isSeq);
      } else if (stmt.kind === "case") {
        const val = evalExpr(stmt.expr);
        let matched = false;
        for (const item of stmt.items) {
          if (item.labels.some(l => evalExpr(l) === val)) {
            execStmt(item.stmt, pending, isSeq);
            matched = true;
            break;
          }
        }
        if (!matched && stmt.defaultStmt) execStmt(stmt.defaultStmt, pending, isSeq);
      } else if (stmt.kind === "assign") {
        const val = evalExpr(stmt.rhs);
        const w = widths[stmt.lhs] || 32;
        if (stmt.idx !== null) {
          const bitIdx = evalExpr(stmt.idx);
          const bit = val & 1;
          const targetObj = (isSeq && stmt.op === "<=") ? pending : state;
          const cur = targetObj[stmt.lhs] !== undefined ? targetObj[stmt.lhs] : (state[stmt.lhs] || 0);
          targetObj[stmt.lhs] = maskWidth(bit ? (cur | (1 << bitIdx)) : (cur & ~(1 << bitIdx)), w);
        } else {
          const masked = maskWidth(val, w);
          if (isSeq && stmt.op === "<=") pending[stmt.lhs] = masked;
          else state[stmt.lhs] = masked;
        }
      }
    }

    function evalComb() {
      for (let pass = 0; pass < 6; pass++) {
        let changed = false;
        for (const a of ast.assigns) {
          const nv = maskWidth(evalExpr(a.expr), widths[a.lhs] || 1);
          if (state[a.lhs] !== nv) { state[a.lhs] = nv; changed = true; }
        }
        for (const blk of ast.alwaysBlocks) {
          if (!blk.isSeq) {
            const before = JSON.stringify(state);
            execStmt(blk.body, state, false);
            if (JSON.stringify(state) !== before) changed = true;
          }
        }
        if (!changed) break;
      }
    }

    for (const initStmt of ast.initials) {
      execStmt(initStmt, state, false);
    }
    evalComb();

    function applyInputs(inMap) {
      const prev = {};
      for (const [k, v] of Object.entries(inMap)) {
        prev[k] = state[k] || 0;
        state[k] = maskWidth(v, widths[k] || 1);
      }
      evalComb();
      return prev;
    }

    function triggerAsync(prev) {
      const pending = {};
      let fired = false;
      for (const blk of ast.alwaysBlocks) {
        if (!blk.isSeq) continue;
        const hit = blk.sens.some(s => {
          if (s.signal === levelInstance.clock) return false;
          const p = prev[s.signal];
          const c = state[s.signal];
          if (p === undefined) return false;
          if (s.edge === "posedge" && p === 0 && c === 1) return true;
          if (s.edge === "negedge" && p === 1 && c === 0) return true;
          return false;
        });
        if (hit) {
          execStmt(blk.body, pending, true);
          fired = true;
        }
      }
      if (fired) {
        Object.assign(state, pending);
        evalComb();
      }
    }

    function clockTick(inMap) {
      if (inMap) {
        const prev = applyInputs(inMap);
        triggerAsync(prev);
      }
      const pending = {};
      for (const blk of ast.alwaysBlocks) {
        if (!blk.isSeq) continue;
        const onClk = blk.sens.some(s => s.signal === levelInstance.clock && s.edge === "posedge");
        if (onClk) execStmt(blk.body, pending, true);
      }
      Object.assign(state, pending);
      evalComb();
    }

    const regKeys = Object.keys(ast.regs);

    function advanceCycles(totalSteps, inMap, invariantFn) {
      let done = 0;
      if (inMap) {
        const prev = applyInputs(inMap);
        triggerAsync(prev);
      }
      while (done < totalSteps) {
        const rem = totalSteps - done;
        if (rem <= 12) {
          clockTick(null);
          done++;
          if (invariantFn) invariantFn(state, done);
          continue;
        }

        const snap0 = {};
        for (const k of regKeys) snap0[k] = state[k];
        clockTick(null);
        done++;
        if (invariantFn) invariantFn(state, done);

        const diffs = [];
        for (const k of regKeys) {
          if (state[k] !== snap0[k]) diffs.push({ k, delta: state[k] - snap0[k], val: state[k] });
        }

        if (diffs.length === 1 && diffs[0].delta === 1 && (widths[diffs[0].k] || 1) >= 8) {
          const counterName = diffs[0].k;
          const curVal = diffs[0].val;
          let nextTarget = Infinity;
          for (const c of sortedConstants) {
            if (c > curVal + 2) { nextTarget = c; break; }
          }
          const maxSafe = rem - 3;
          let jump = maxSafe;
          if (Number.isFinite(nextTarget)) {
            jump = Math.min(maxSafe, nextTarget - curVal - 2);
          }
          if (jump > 2) {
            state[counterName] = maskWidth(curVal + jump, widths[counterName]);
            done += jump;
            evalComb();
            if (invariantFn) invariantFn(state, done);
          }
        }
      }
    }

    return {
      state,
      applyInputs,
      clockTick,
      advanceCycles,
      getOut: function (name) { return state[name] !== undefined ? state[name] : 0; }
    };
  }

  function runTestbench(code, diagramData, levelInstance) {
    const diagramErrors = [];
    if (!diagramData || !diagramData.states || diagramData.states.length < levelInstance.minStates) {
      diagramErrors.push(
        "Diagrama de Estados incompleto: adicione pelo menos " + levelInstance.minStates +
        " estados na Aba 1 (atual: " + (diagramData && diagramData.states ? diagramData.states.length : 0) + ")."
      );
    } else {
      if (!diagramData.states.some(s => s.initial)) {
        diagramErrors.push("Diagrama de Estados sem estado inicial marcado (use a ferramenta 🚩 Inicial na Aba 1).");
      }
      if (!diagramData.transitions || diagramData.transitions.length < levelInstance.minStates - 1) {
        diagramErrors.push("Conecte as transições (setas ➡️) entre os estados no Diagrama da Aba 1.");
      }
    }

    if (diagramErrors.length > 0) {
      return { ok: false, title: "Diagrama de Estados Incompleto", details: diagramErrors.join("\n") };
    }

    let ast;
    try {
      ast = parseVerilog(code);
    } catch (err) {
      return { ok: false, title: "Erro de Sintaxe Verilog", details: err.message };
    }

    const staticErrs = checkStaticRules(ast, levelInstance);
    if (staticErrs.length > 0) {
      return { ok: false, title: "Violação de Regras de Verilog / FSM", details: staticErrs.join("\n• ") };
    }

    const sim = createSimulator(ast, levelInstance);
    const cfg = levelInstance.testConfig;
    const t = levelInstance.testType;

    try {
      if (t === "debouncing" || t === "debouncing_rstn") {
        const rstName = levelInstance.reset;
        const baseIn = {};
        baseIn[cfg.btn] = 1;
        if (rstName) baseIn[rstName] = cfg.resetActive === 0 ? 0 : 1;
        sim.advanceCycles(5, baseIn);
        if (rstName) baseIn[rstName] = cfg.resetActive === 0 ? 1 : 0;
        sim.advanceCycles(10, baseIn);
        const ledInit = sim.getOut(cfg.led);

        // Scenario 1: Short noise bounce (40% of debounce time) must NOT toggle LED
        const noiseIn = Object.assign({}, baseIn);
        noiseIn[cfg.btn] = 0;
        sim.advanceCycles(Math.floor(cfg.cycles * 0.4), noiseIn);
        sim.advanceCycles(Math.floor(cfg.cycles * 0.8), baseIn);
        if (sim.getOut(cfg.led) !== ledInit) {
          return {
            ok: false,
            title: "Falha no Cenário de Ruído (Bouncing)",
            details: "Um ruído rápido (menor que " + cfg.cycles + " ciclos) alterou o LED '" + cfg.led +
              "'. O circuito deve aguardar " + cfg.cycles + " ciclos e confirmar que o botão continua pressionado (" + cfg.btn + "==0)."
          };
        }

        // Scenario 2: Valid button press held longer than debounce time
        const pressIn = Object.assign({}, baseIn);
        pressIn[cfg.btn] = 0;
        sim.advanceCycles(cfg.cycles + 15, pressIn);
        const ledAfterPress = sim.getOut(cfg.led);

        // Release button (supports both toggle-on-press and toggle-on-release like a2.png)
        sim.advanceCycles(20, baseIn);
        const ledAfterRelease = sim.getOut(cfg.led);
        if (ledAfterRelease === ledInit) {
          return {
            ok: false,
            title: "LED não alternou após clique válido",
            details: "Após manter " + cfg.btn + "=0 por " + cfg.cycles + " ciclos e soltar (" + cfg.btn +
              "=1), o LED '" + cfg.led + "' continuou em " + ledInit + ". Verifique a contagem exata de " + cfg.cycles + " ciclos."
          };
        }

        // Scenario 3: Holding button for 3x debounce time must toggle AT MOST ONCE
        const beforeHold = sim.getOut(cfg.led);
        let holdToggles = 0;
        let lastHoldLed = beforeHold;
        const countHoldToggle = function (st) {
          const cur = st[cfg.led] || 0;
          if (cur !== lastHoldLed) { holdToggles++; lastHoldLed = cur; }
        };
        sim.advanceCycles(cfg.cycles * 3, pressIn, countHoldToggle);
        sim.advanceCycles(20, baseIn, countHoldToggle);
        if (holdToggles !== 1) {
          return {
            ok: false,
            title: "Falha ao manter botão pressionado",
            details: "Ao segurar o botão pressionado por 3× o tempo de debouncing e depois soltar, o LED '" + cfg.led +
              "' alternou " + holdToggles + " vez(es) (esperado exatamente 1). Inclua um estado de espera até soltar o botão (" + cfg.btn + "==1)."
          };
        }

        return { ok: true, title: "Testbench Aprovado!", details: "Passou nos 3 cenários: rejeição de ruído (< " + cfg.cycles + " ciclos), alternância estável do LED e bloqueio de disparo duplo ao segurar o botão." };
      }

      if (t === "semaforo") {
        const checkLeds = function (st, step) {
          const v = st.led_verde || 0;
          const a = st.led_amarelo || 0;
          const r = st.led_vermelho || 0;
          const sum = v + a + r;
          if (sum !== 1) {
            throw new Error("SAÍDA PROIBIDA no semáforo (ciclo " + step + "): led_verde=" + v + ", led_amarelo=" + a + ", led_vermelho=" + r + ". Exatamente 1 LED deve estar aceso!");
          }
        };
        sim.advanceCycles(3, { rst: 1 });
        checkLeds(sim.state, 0);
        if (sim.getOut("led_verde") !== 1) {
          return { ok: false, title: "Reset incorreto", details: "Com rst=1, o semáforo deve iniciar no estado VERDE (led_verde=1, amarelo=0, vermelho=0)." };
        }
        sim.advanceCycles(Math.floor(cfg.cVerde * 0.5), { rst: 0 }, checkLeds);
        if (sim.getOut("led_verde") !== 1) {
          return { ok: false, title: "Tempo do VERDE curto demais", details: "O LED verde apagou antes de completar " + cfg.cVerde.toLocaleString("pt-BR") + " ciclos." };
        }
        sim.advanceCycles(Math.ceil(cfg.cVerde * 0.5) + 5, { rst: 0 }, checkLeds);
        if (sim.getOut("led_amarelo") !== 1) {
          return { ok: false, title: "Transição VERDE → AMARELO falhou", details: "Após " + cfg.cVerde.toLocaleString("pt-BR") + " ciclos, era esperado led_amarelo=1." };
        }
        sim.advanceCycles(cfg.cAmarelo + 5, { rst: 0 }, checkLeds);
        if (sim.getOut("led_vermelho") !== 1) {
          return { ok: false, title: "Transição AMARELO → VERMELHO falhou", details: "Após " + cfg.cAmarelo.toLocaleString("pt-BR") + " ciclos no amarelo, era esperado led_vermelho=1." };
        }
        sim.advanceCycles(cfg.cVermelho + 5, { rst: 0 }, checkLeds);
        if (sim.getOut("led_verde") !== 1) {
          return { ok: false, title: "Retorno VERMELHO → VERDE falhou", details: "Após " + cfg.cVermelho.toLocaleString("pt-BR") + " ciclos no vermelho, o semáforo deve retornar ao VERDE." };
        }
        return { ok: true, title: "Testbench do Semáforo Aprovado!", details: "Tempos exatos validados (Verde, Amarelo, Vermelho), reset OK e zero estados proibidos de LEDs." };
      }

      if (t === "contador4s") {
        const checkRange = function (st) {
          if ((st.M || 0) > cfg.maxVal) {
            throw new Error("VALOR FORA DA FAIXA: M atingiu " + st.M + ", ultrapassando o limite máximo " + cfg.maxVal + "!");
          }
        };
        sim.advanceCycles(5, { RST: 0 }, checkRange);
        if (sim.getOut("M") !== 0) {
          return { ok: false, title: "Inicialização incorreta", details: "A saída M deve iniciar em 0." };
        }
        sim.advanceCycles(cfg.cycles + 4, { RST: 0 }, checkRange);
        if (sim.getOut("M") !== 1) {
          return { ok: false, title: "Incremento falhou", details: "Após 1 intervalo (" + cfg.cycles.toLocaleString("pt-BR") + " ciclos), era esperado M=1, mas M=" + sim.getOut("M") + "." };
        }
        sim.advanceCycles(cfg.cycles + 4, { RST: 0 }, checkRange);
        if (sim.getOut("M") !== 2) {
          return { ok: false, title: "Segundo incremento falhou", details: "Após 2 intervalos, era esperado M=2, mas M=" + sim.getOut("M") + "." };
        }
        // Pulse RST 0 -> 1 -> 0
        sim.advanceCycles(3, { RST: 1 }, checkRange);
        sim.advanceCycles(5, { RST: 0 }, checkRange);
        if (sim.getOut("M") !== 0) {
          return { ok: false, title: "Pulso de Reset (0→1→0) falhou", details: "Após pulso completo de RST (0→1→0), M deveria zerar, mas ficou em " + sim.getOut("M") + "." };
        }
        // Rollover test up to maxVal + 1 intervals
        for (let k = 1; k <= cfg.maxVal + 1; k++) {
          sim.advanceCycles(cfg.cycles + 4, { RST: 0 }, checkRange);
        }
        if (sim.getOut("M") !== 0) {
          return { ok: false, title: "Reinício após " + cfg.maxVal + " falhou", details: "Ao ultrapassar " + cfg.maxVal + ", M deveria voltar para 0 (obtido: " + sim.getOut("M") + ")." };
        }
        return { ok: true, title: "Contador Temporizado Aprovado!", details: "Incremento exato a cada intervalo, pulso RST (0→1→0) validado e retorno 0 após " + cfg.maxVal + " sem ultrapassar a faixa." };
      }

      if (t === "ecu") {
        const checkEcu = function (st) {
          const S = st.S || 0, LD = st.LD || 0, LE = st.LE || 0;
          if (S === 1 && (LD === 1 || LE === 1)) {
            throw new Error("SAÍDA PROIBIDA NA ECU: Sirene S=1 ligada simultaneamente com lanternas (LD=" + LD + ", LE=" + LE + ")!");
          }
          if ((st.IG || 0) === 0 && (S || LD || LE)) {
            throw new Error("SAÍDA PROIBIDA NA ECU: Veículo desligado (IG=0), mas alguma saída ficou ligada (S=" + S + ", LD=" + LD + ", LE=" + LE + ").");
          }
        };
        sim.advanceCycles(4, { rst: 1, IG: 0, P1: 1, P2: 1, M: 1 });
        checkEcu(sim.state);
        sim.advanceCycles(4, { rst: 0, IG: 1, P1: 1, P2: 1, M: 1 }, checkEcu);
        if (sim.getOut("LD") !== 1 || sim.getOut("LE") !== 1 || sim.getOut("S") !== 0) {
          return { ok: false, title: "Condição Normal falhou", details: "Com IG=1 e todas portas fechadas (P1=P2=M=1), esperado LD=1, LE=1, S=0 (obtido: LD=" + sim.getOut("LD") + ", LE=" + sim.getOut("LE") + ", S=" + sim.getOut("S") + ")." };
        }
        // Open door P1=0 -> abnormal
        sim.advanceCycles(5, { rst: 0, IG: 1, P1: 0, P2: 1, M: 1 }, checkEcu);
        if (sim.getOut("LD") !== 0 || sim.getOut("LE") !== 0 || sim.getOut("S") !== 1) {
          return { ok: false, title: "Condição Anormal falhou", details: "Com porta aberta (P1=0) e IG=1, esperado LD=0, LE=0 e sirene S=1." };
        }
        sim.advanceCycles(cfg.cycles + 5, { rst: 0, IG: 1, P1: 0, P2: 1, M: 1 }, checkEcu);
        if (sim.getOut("S") !== 0) {
          return { ok: false, title: "Piscada da Sirene falhou", details: "Após " + cfg.cycles.toLocaleString("pt-BR") + " ciclos com porta aberta, a sirene S deveria apagar (S=0)." };
        }
        sim.advanceCycles(cfg.cycles + 5, { rst: 0, IG: 1, P1: 0, P2: 1, M: 1 }, checkEcu);
        if (sim.getOut("S") !== 1) {
          return { ok: false, title: "Retorno da Sirene falhou", details: "Após mais 1 período, a sirene S deveria acionar novamente (S=1)." };
        }
        sim.advanceCycles(4, { rst: 0, IG: 0, P1: 0, P2: 1, M: 1 }, checkEcu);
        return { ok: true, title: "ECU Automotiva Aprovada!", details: "Condição normal, anormal com sirene intermitente, desligamento por IG=0 e nenhuma saída proibida." };
      }

      if (t === "arcondicionado") {
        sim.advanceCycles(3, { Reset: 1, M: 22 });
        if (sim.getOut("C") !== 0) {
          return { ok: false, title: "Reset do Ar-Condicionado falhou", details: "Com Reset=1, o compressor deve iniciar desligado (C=0)." };
        }
        // Hot temp before period ends must not trigger immediately
        sim.advanceCycles(Math.floor(cfg.cycles * 0.5), { Reset: 0, M: cfg.tMax + 3 });
        if (sim.getOut("C") !== 0) {
          return { ok: false, title: "Leitura fora do período", details: "O compressor ligou antes de completar os " + cfg.cycles.toLocaleString("pt-BR") + " ciclos de monitoramento." };
        }
        // Complete period -> should turn ON
        sim.advanceCycles(Math.ceil(cfg.cycles * 0.5) + 5, { Reset: 0, M: cfg.tMax + 3 });
        if (sim.getOut("C") !== 1) {
          return { ok: false, title: "Compressor não ligou acima de " + cfg.tMax + "°C", details: "Com M=" + (cfg.tMax + 3) + " após completar o intervalo, era esperado C=1." };
        }
        // Hysteresis zone (between tMin and tMax): must stay ON
        const mid = Math.floor((cfg.tMin + cfg.tMax) / 2);
        sim.advanceCycles(cfg.cycles + 5, { Reset: 0, M: mid });
        if (sim.getOut("C") !== 1) {
          return { ok: false, title: "Falha na Histerese (Ligado)", details: "Com temperatura intermediária M=" + mid + "°C (entre " + cfg.tMin + " e " + cfg.tMax + "), o compressor deveria MANTER C=1." };
        }
        // Below tMin -> turn OFF
        sim.advanceCycles(cfg.cycles + 5, { Reset: 0, M: cfg.tMin - 2 });
        if (sim.getOut("C") !== 0) {
          return { ok: false, title: "Compressor não desligou abaixo de " + cfg.tMin + "°C", details: "Com M=" + (cfg.tMin - 2) + "°C após o intervalo, era esperado C=0." };
        }
        // Hysteresis zone while OFF: must stay OFF
        sim.advanceCycles(cfg.cycles + 5, { Reset: 0, M: mid });
        if (sim.getOut("C") !== 0) {
          return { ok: false, title: "Falha na Histerese (Desligado)", details: "Com M=" + mid + "°C e compressor desligado, ele deveria MANTER C=0." };
        }
        return { ok: true, title: "Controlador de Ar-Condicionado Aprovado!", details: "Período de leitura exato, acionamento >" + cfg.tMax + "°C, desligamento <" + cfg.tMin + "°C e histerese preservada." };
      }

      if (t === "protocolo") {
        function sendBit(bitVal) {
          sim.advanceCycles(3, { Reset: 0, clock: 0, Data: bitVal });
          sim.advanceCycles(3, { Reset: 0, clock: 1, Data: bitVal });
        }
        function sendFrame(word4) {
          sendBit(1); // idle
          sendBit(0); // Start
          for (let b = 0; b < 4; b++) sendBit((word4 >> b) & 1); // Data0..Data3
          sendBit(1); // Stop
          sendBit(1); // extra cycle for TECLA state
        }
        sim.advanceCycles(4, { Reset: 1, clock: 0, Data: 1 });
        sendFrame(cfg.key1);
        if (sim.getOut("S") !== 1) {
          return { ok: false, title: "Tecla 1 (" + cfg.key1Str + ") não reconhecida", details: "Após enviar quadro Start + " + cfg.key1Str + " (LSB→MSB) + Stop, era esperado S=1 (obtido: S=" + sim.getOut("S") + ")." };
        }
        sendFrame(cfg.key2);
        if (sim.getOut("S") !== 0) {
          return { ok: false, title: "Tecla 2 (" + cfg.key2Str + ") não reconhecida", details: "Após enviar quadro Start + " + cfg.key2Str + " + Stop, era esperado S=0 (obtido: S=" + sim.getOut("S") + ")." };
        }
        sendFrame(cfg.key1);
        if (sim.getOut("S") !== 1) {
          return { ok: false, title: "Segunda detecção da Tecla 1 falhou", details: "A FSM não retornou corretamente ao estado START após o primeiro quadro." };
        }
        return { ok: true, title: "Protocolo Serial Aprovado!", details: "Quadros seriais (Start, Data0..Data3, Stop) decodificados corretamente para Tecla 1 (" + cfg.key1Str + ") e Tecla 2 (" + cfg.key2Str + ")." };
      }

      if (t === "multiplos") {
        sim.advanceCycles(2, { Reset: 0, ABCD: 15 });
        sim.advanceCycles(2, { Reset: 1, ABCD: 15 });
        if (sim.getOut("M") !== 0 || sim.getOut("N") !== 0) {
          return { ok: false, title: "Saídas não zeraram no pulso de Reset", details: "Durante o pulso de Reset=1, M e N devem ficar em 0." };
        }
        sim.advanceCycles(2, { Reset: 0, ABCD: 0 });
        for (let v = 0; v <= 15; v++) {
          sim.advanceCycles(2, { Reset: 0, ABCD: v });
          const expM = (v % cfg.divM === 0) ? 1 : 0;
          const expN = (v % cfg.divN === 0) ? 1 : 0;
          if (sim.getOut("M") !== expM || sim.getOut("N") !== expN) {
            return {
              ok: false,
              title: "Erro na verificação de múltiplos (ABCD = " + v + ")",
              details: "Para ABCD=" + v + " (" + v.toString(2).padStart(4, "0") + "₂), esperado M=" + expM + " e N=" + expN +
                ", mas seu circuito gerou M=" + sim.getOut("M") + " e N=" + sim.getOut("N") + "."
            };
          }
        }
        return { ok: true, title: "Detector de Múltiplos Aprovado!", details: "Pulso de Reset 0→1→0 e todas as 16 combinações de ABCD (0..15) validadas." };
      }

      if (t === "divfreq_multi") {
        sim.advanceCycles(3, { rst: 1 });
        const total = cfg.d3 * 2;
        let edges = { F1: 0, F2: 0, F3: 0 };
        let prev = { F1: sim.getOut("F1"), F2: sim.getOut("F2"), F3: sim.getOut("F3") };
        for (let c = 0; c < total; c++) {
          sim.clockTick({ rst: 0 });
          for (const f of ["F1", "F2", "F3"]) {
            const cur = sim.getOut(f);
            if (prev[f] === 0 && cur === 1) edges[f]++;
            prev[f] = cur;
          }
        }
        const exp1 = total / cfg.d1;
        const exp2 = total / cfg.d2;
        const exp3 = total / cfg.d3;
        if (Math.abs(edges.F1 - exp1) > 1 || Math.abs(edges.F2 - exp2) > 1 || Math.abs(edges.F3 - exp3) > 1) {
          return {
            ok: false,
            title: "Frequências de saída incorretas",
            details: "Em " + total + " ciclos: esperado bordas F1≈" + exp1 + ", F2≈" + exp2 + ", F3≈" + exp3 +
              " — obtido F1=" + edges.F1 + ", F2=" + edges.F2 + ", F3=" + edges.F3 + "."
          };
        }
        return { ok: true, title: "Divisor Multi-Saída Aprovado!", details: "As 3 frequências F1 (÷" + cfg.d1 + "), F2 (÷" + cfg.d2 + ") e F3 (÷" + cfg.d3 + ") foram geradas com precisão." };
      }

      if (t === "divfreq_exact") {
        sim.advanceCycles(3, { reset: 1 });
        const total = cfg.factor * 4;
        let rises = 0, highs = 0;
        let prev = sim.getOut("S1");
        for (let c = 0; c < total; c++) {
          sim.clockTick({ reset: 0 });
          const cur = sim.getOut("S1");
          if (cur === 1) highs++;
          if (prev === 0 && cur === 1) rises++;
          prev = cur;
        }
        if (Math.abs(rises - 4) > 0 || Math.abs(highs - total / 2) > 2) {
          return {
            ok: false,
            title: "Divisão por " + cfg.factor + " incorreta",
            details: "Em " + total + " ciclos de entrada, esperávamos exatamente 4 ciclos completos em S1 (~50% em nível alto), mas obtivemos " + rises + " bordas e " + highs + " ciclos altos."
          };
        }
        return { ok: true, title: "Divisor de Frequência Exato Aprovado!", details: "Divisão por " + cfg.factor + " com 50% de duty cycle validada." };
      }

      if (t === "pulsos2") {
        sim.advanceCycles(3, { rst: 1, I: 0 });
        sim.advanceCycles(2, { rst: 0, I: 0 });
        function sendPulse(len) {
          for (let k = 0; k < len; k++) sim.clockTick({ rst: 0, I: 1 });
          sim.clockTick({ rst: 0, I: 0 });
          sim.clockTick({ rst: 0, I: 0 });
        }
        sendPulse(1);
        if (sim.getOut("SAIDA") !== 0) {
          return { ok: false, title: "Contou pulso curto demais", details: "Um pulso de tamanho 1 não deve incrementar SAIDA (esperado 0, obtido " + sim.getOut("SAIDA") + ")." };
        }
        sendPulse(cfg.pulseLen);
        if (sim.getOut("SAIDA") !== 1) {
          return { ok: false, title: "Não contou pulso válido", details: "Após 1 pulso de tamanho " + cfg.pulseLen + ", esperado SAIDA=1 (obtido " + sim.getOut("SAIDA") + ")." };
        }
        sendPulse(cfg.pulseLen);
        if (sim.getOut("SAIDA") !== 2) {
          return { ok: false, title: "Falha no segundo pulso válido", details: "Após 2 pulsos de tamanho " + cfg.pulseLen + ", esperado SAIDA=2 (obtido " + sim.getOut("SAIDA") + ")." };
        }
        sendPulse(cfg.pulseLen + 2);
        if (sim.getOut("SAIDA") !== 2) {
          return { ok: false, title: "Contou pulso longo demais", details: "Um pulso de tamanho " + (cfg.pulseLen + 2) + " não pode incrementar SAIDA (deveria permanecer 2, obtido " + sim.getOut("SAIDA") + ")." };
        }
        return { ok: true, title: "Contador de Pulsos Aprovado!", details: "Pulsos curtos e longos ignorados; pulsos exatos de tamanho " + cfg.pulseLen + " contados corretamente." };
      }

      if (t === "condicional4s") {
        sim.advanceCycles(3, { RST: 1, S1: 0 });
        // Window 1: no pulse -> F=0
        sim.advanceCycles(cfg.cycles, { RST: 0, S1: 0 });
        if (sim.getOut("F") !== 0) {
          return { ok: false, title: "Incrementou sem pulso em S1", details: "Na 1ª janela sem pulso em S1, F deveria permanecer 0 (obtido " + sim.getOut("F") + ")." };
        }
        // Window 2: 1 pulse 0->1->0 -> F=1
        sim.advanceCycles(5, { RST: 0, S1: 0 });
        sim.advanceCycles(3, { RST: 0, S1: 1 });
        sim.advanceCycles(cfg.cycles - 8, { RST: 0, S1: 0 });
        if (sim.getOut("F") !== 1) {
          return { ok: false, title: "Não incrementou após pulso 0→1→0", details: "Na 2ª janela houve pulso completo em S1; esperado F=1 (obtido " + sim.getOut("F") + ")." };
        }
        // Window 3: 3 pulses in same window -> F=2 (only +1!)
        for (let p = 0; p < 3; p++) {
          sim.advanceCycles(2, { RST: 0, S1: 1 });
          sim.advanceCycles(2, { RST: 0, S1: 0 });
        }
        sim.advanceCycles(cfg.cycles - 12, { RST: 0, S1: 0 });
        if (sim.getOut("F") !== 2) {
          return { ok: false, title: "Múltiplos pulsos na mesma janela", details: "Mesmo com 3 pulsos no mesmo intervalo, F só pode somar +1 (esperado F=2, obtido " + sim.getOut("F") + ")." };
        }
        return { ok: true, title: "Contador Condicional Aprovado!", details: "Janela de tempo exata, detecção de pulso 0→1→0 e trava de no máximo +1 incremento por ciclo validadas." };
      }
    } catch (err) {
      return { ok: false, title: "Falha durante Simulação", details: err.message };
    }

    return { ok: true, title: "Validado!", details: "Simulação concluída." };
  }

  return {
    parseVerilog,
    runTestbench
  };
})();
