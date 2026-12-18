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

    function isConstNode(node) {
      if (!node) return false;
      if (node.kind === "num") return true;
      if (node.kind === "id") return ast.params[node.name] !== undefined;
      if (node.kind === "unary") return isConstNode(node.arg);
      if (node.kind === "bin") return isConstNode(node.left) && isConstNode(node.right);
      return false;
    }
    function recordConst(node) {
      if (isConstNode(node)) {
        const v = evalConst(node, ast.params);
        if (Number.isFinite(v) && v >= 0) ast.constants.add(Math.trunc(v));
      }
      return node;
    }

    function parseExpr() { return recordConst(parseTernary()); }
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
        left = recordConst({ kind: "bin", op, left, right: parseAdd() });
      }
      return left;
    }
    function parseAdd() {
      let left = parseMul();
      while (peek() && (peek().value === "+" || peek().value === "-")) {
        const op = next().value;
        left = recordConst({ kind: "bin", op, left, right: parseMul() });
      }
      return left;
    }
    function parseMul() {
      let left = parseUnary();
      while (peek() && ["*", "/", "%"].includes(peek().value)) {
        const op = next().value;
        left = recordConst({ kind: "bin", op, left, right: parseUnary() });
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
        return { kind: "num", value: t.value, raw: t.raw };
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
      } else if (keyword === "localparam" || keyword === "parameter") {
        match("integer");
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
    const mask = width === 31 ? 0x7fffffff : ((1 << width) - 1);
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

    const constSet = new Set();
    ast.constants.forEach(c => {
      if (Number.isFinite(c) && c >= 0) constSet.add(Math.trunc(c));
    });
    if (levelInstance && levelInstance.testConfig) {
      const tc = levelInstance.testConfig;
      ["cycles", "cVerde", "cAmarelo", "cVermelho", "half"].forEach(key => {
        if (Number.isFinite(tc[key]) && tc[key] >= 0) {
          const v = Math.trunc(tc[key]);
          constSet.add(v);
          if (v > 0) constSet.add(v - 1);
        }
      });
    }
    const sortedConstants = Array.from(constSet).sort((a, b) => a - b);
    let totalRealTicks = 0;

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
      let callIters = 0;
      const MAX_CALL_ITERS = 25000;
      const MAX_TOTAL_TICKS = 80000;

      while (done < totalSteps) {
        callIters++;
        totalRealTicks++;
        if (callIters > MAX_CALL_ITERS || totalRealTicks > MAX_TOTAL_TICKS) {
          throw new Error(
            "Simulação interrompida para evitar travamento (limite de ciclos sem estabilizar atingido). " +
            "Verifique se o contador está incrementando corretamente ou se há oscilação contínua entre estados no seu Verilog."
          );
        }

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

        // Fixed-point: no register changed while inputs are constant -> state will remain identical
        if (diffs.length === 0) {
          done = totalSteps;
          if (invariantFn) invariantFn(state, done);
          break;
        }

        if (diffs.length === 1 && diffs[0].delta === 1 && (widths[diffs[0].k] || 1) >= 8) {
          const counterName = diffs[0].k;
          const curVal = diffs[0].val;
          const w = widths[counterName] || 32;
          const nearConst = sortedConstants.some(c => c >= curVal - 1 && c <= curVal + 2);
          if (!nearConst) {
            let nextTarget = Infinity;
            for (const c of sortedConstants) {
              if (c > curVal + 2) { nextTarget = c; break; }
            }
            const regMax = w >= 32 ? 0xffffffff : (w === 31 ? 0x7fffffff : ((1 << w) - 1));
            if (regMax > curVal && regMax < nextTarget) nextTarget = regMax;
            const maxSafe = rem - 3;
            let jump = maxSafe;
            if (Number.isFinite(nextTarget)) {
              jump = Math.min(maxSafe, nextTarget - curVal - 2);
            }
            if (jump > 2) {
              state[counterName] = maskWidth(curVal + jump, w);
              done += jump;
              evalComb();
              if (invariantFn) invariantFn(state, done);
            }
          }
        } else if (diffs.length === 1 && diffs[0].delta === -1 && (widths[diffs[0].k] || 1) >= 8) {
          const counterName = diffs[0].k;
          const curVal = diffs[0].val;
          const w = widths[counterName] || 32;
          const nearConst = sortedConstants.some(c => c >= curVal - 2 && c <= curVal + 1);
          if (!nearConst) {
            let prevTarget = 0;
            for (const c of sortedConstants) {
              if (c < curVal - 2) prevTarget = c;
              else break;
            }
            const maxSafe = rem - 3;
            const jump = Math.min(maxSafe, curVal - prevTarget - 2);
            if (jump > 2) {
              state[counterName] = maskWidth(curVal - jump, w);
              done += jump;
              evalComb();
              if (invariantFn) invariantFn(state, done);
            }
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

  function parseConditionExpr(exprStr) {
    const cleaned = stripComments(exprStr || "").trim();
    if (!cleaned) return { ok: false, error: "Condição vazia." };
    const tokens = tokenize(cleaned);
    if (tokens.length === 0) return { ok: false, error: "Condição vazia." };
    let pos = 0;
    const identifiers = new Set();

    function peek(off) { return tokens[pos + (off || 0)] || null; }
    function next() { return tokens[pos++] || null; }
    function match(val) {
      const t = peek();
      if (t && t.value === val) { pos++; return t; }
      return null;
    }

    function parseExpr() { return parseTernary(); }
    function parseTernary() {
      let node = parseOr();
      if (match("?")) {
        const tBranch = parseExpr();
        if (!match(":")) throw new Error("Esperado ':' no operador ternário.");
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
      if (!t) throw new Error("Expressão incompleta (falta operando ou valor).");
      if (t.type === "num") {
        next();
        return { kind: "num", value: t.value };
      }
      if (match("(")) {
        const e = parseExpr();
        if (!match(")")) throw new Error("Falta fechar parêntese ')'.");
        return e;
      }
      if (t.type === "id") {
        next();
        identifiers.add(t.value);
        if (match("[")) {
          const idx = parseExpr();
          if (!match("]")) throw new Error("Falta fechar colchete ']'.");
          return { kind: "index", name: t.value, idx };
        }
        return { kind: "id", name: t.value };
      }
      throw new Error("Token inesperado '" + t.value + "'.");
    }

    try {
      const ast = parseExpr();
      if (pos < tokens.length) {
        throw new Error("Símbolo inesperado '" + tokens[pos].value + "' após a expressão (faltou um operador lógico como && ou ||?).");
      }
      return { ok: true, ast, identifiers: Array.from(identifiers) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  function evalCondAst(node, env, widthsMap) {
    if (!node) return 0;
    switch (node.kind) {
      case "num": return node.value;
      case "id": return env[node.name] !== undefined ? env[node.name] : 0;
      case "index": {
        const base = env[node.name] !== undefined ? env[node.name] : 0;
        const idx = evalCondAst(node.idx, env, widthsMap);
        return (base >>> idx) & 1;
      }
      case "unary": {
        const a = evalCondAst(node.arg, env, widthsMap);
        if (node.op === "!") return a ? 0 : 1;
        if (node.op === "~") {
          const w = node.arg.kind === "id" && widthsMap && widthsMap[node.arg.name] ? widthsMap[node.arg.name] : 1;
          return maskWidth(~a, w);
        }
        if (node.op === "-") return -a;
        return a;
      }
      case "bin": {
        const a = evalCondAst(node.left, env, widthsMap);
        const b = evalCondAst(node.right, env, widthsMap);
        switch (node.op) {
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
        return evalCondAst(node.cond, env, widthsMap)
          ? evalCondAst(node.thenExpr, env, widthsMap)
          : evalCondAst(node.elseExpr, env, widthsMap);
      default: return 0;
    }
  }

  function validateDiagram(diagramData, levelInstance, verilogAst) {
    if (!diagramData || !diagramData.states || diagramData.states.length < levelInstance.minStates) {
      return {
        ok: false,
        title: "Diagrama de Estados Incompleto",
        details: "Adicione pelo menos " + levelInstance.minStates + " estados na Aba 1 (atual: " +
          (diagramData && diagramData.states ? diagramData.states.length : 0) + ")."
      };
    }

    const states = diagramData.states;
    const transitions = diagramData.transitions || [];
    const initState = states.find(s => s.initial);
    if (!initState) {
      return {
        ok: false,
        title: "Diagrama sem Estado Inicial",
        details: "Marque qual estado é o inicial (Reset) usando a ferramenta 🚩 Inicial na Aba 1."
      };
    }

    if (transitions.length < levelInstance.minStates - 1) {
      return {
        ok: false,
        title: "Faltam Setas no Diagrama",
        details: "Conecte as setas de transição (➡️ Seta) entre os estados e defina a caixinha de cada seta."
      };
    }

    const stateMap = {};
    states.forEach(s => { stateMap[s.id] = s; });

    // Build allowed identifiers & bit-widths for condition evaluation
    const allowedIds = new Set(["contador", "cont", "tempo", "count", "fim", "portas_abertas", "dado", "i"]);
    const widthsMap = {};
    (levelInstance.inputs || []).forEach(inp => {
      allowedIds.add(inp.name);
      widthsMap[inp.name] = inp.width || 1;
    });
    (levelInstance.outputs || []).forEach(out => {
      allowedIds.add(out.name);
      widthsMap[out.name] = out.width || 1;
    });
    if (window.SDLevels && window.SDLevels.getDiagramToolkit) {
      const tk = window.SDLevels.getDiagramToolkit(levelInstance);
      (tk.vars || []).forEach(v => allowedIds.add(v.name));
    }
    if (verilogAst) {
      Object.keys(verilogAst.ports || {}).forEach(k => { allowedIds.add(k); widthsMap[k] = verilogAst.ports[k].width || 1; });
      Object.keys(verilogAst.regs || {}).forEach(k => { allowedIds.add(k); widthsMap[k] = verilogAst.regs[k].width || 1; });
      Object.keys(verilogAst.wires || {}).forEach(k => { allowedIds.add(k); widthsMap[k] = verilogAst.wires[k].width || 1; });
      Object.keys(verilogAst.params || {}).forEach(k => allowedIds.add(k));
    }

    const parsedTransitions = [];
    for (const tr of transitions) {
      const sFrom = stateMap[tr.from];
      const sTo = stateMap[tr.to];
      if (!sFrom || !sTo) continue;
      const dirLabel = sFrom.name + " → " + sTo.name;

      if (tr.isPlaceholder || !tr.cond || !tr.cond.trim()) {
        return {
          ok: false,
          title: "Caixinha de Seta Não Definida",
          details: "A seta (" + dirLabel + ") ainda está apenas com a frase de exemplo!\n" +
            "Toque na caixinha dessa seta (ou em ⚡ Condição da Seta) e defina o que causa essa mudança de estado."
        };
      }

      const parsed = parseConditionExpr(tr.cond);
      if (!parsed.ok) {
        return {
          ok: false,
          title: "Erro na Caixinha da Seta (" + dirLabel + ")",
          details: "Condição escrita: \"" + tr.cond + "\"\nErro: " + parsed.error
        };
      }

      for (const id of parsed.identifiers) {
        if (!allowedIds.has(id)) {
          return {
            ok: false,
            title: "Variável Desconhecida na Seta (" + dirLabel + ")",
            details: "A caixinha usa '" + id + "', que não faz parte das variáveis desta fase (nem foi declarada no Verilog). Use as variáveis pré-criadas no pop-up da caixinha."
          };
        }
      }

      parsedTransitions.push({ tr, from: tr.from, to: tr.to, ast: parsed.ast, raw: tr.cond });
    }

    // Build executable graph helper
    function makeEnv(baseEnv, counterVal, fimVal) {
      const e = Object.assign({}, baseEnv || {});
      const cv = counterVal !== undefined ? counterVal : 0;
      e.contador = cv;
      e.cont = cv;
      e.tempo = cv;
      e.count = cv;
      if (fimVal !== undefined) e.fim = fimVal;
      if (e.P1 !== undefined || e.P2 !== undefined || e.M !== undefined) {
        const p1 = e.P1 !== undefined ? e.P1 : 1;
        const p2 = e.P2 !== undefined ? e.P2 : 1;
        const pm = e.M !== undefined ? e.M : 1;
        e.portas_abertas = (!p1 || !p2 || !pm) ? 1 : 0;
      }
      return e;
    }

    function stepGraph(curId, env) {
      const outs = parsedTransitions.filter(pt => pt.from === curId);
      const firedMove = outs.filter(pt => pt.to !== curId && evalCondAst(pt.ast, env, widthsMap) !== 0);
      if (firedMove.length > 0) return firedMove[0].to;
      return curId;
    }

    function settleGraph(startId, env, maxHops) {
      let cur = startId;
      const visited = new Set([cur]);
      for (let h = 0; h < (maxHops || 4); h++) {
        const nxt = stepGraph(cur, env);
        if (nxt === cur || visited.has(nxt)) break;
        cur = nxt;
        visited.add(cur);
      }
      return cur;
    }

    function stepAtTime(curId, baseEnv, targetCycles, fimVal) {
      let nxt = stepGraph(curId, makeEnv(baseEnv, targetCycles, fimVal));
      if (nxt === curId && targetCycles > 0) {
        nxt = stepGraph(curId, makeEnv(baseEnv, targetCycles - 1, fimVal));
      }
      return nxt;
    }

    function settleUnconditional(startId, baseEnv, maxHops) {
      let cur = startId;
      const visited = new Set([cur]);
      for (let h = 0; h < (maxHops || 2); h++) {
        const nxt = stepGraph(cur, makeEnv(baseEnv, 0, 0));
        if (nxt === cur || visited.has(nxt)) break;
        cur = nxt;
        visited.add(cur);
      }
      return cur;
    }

    const t = levelInstance.testType;
    const cfg = levelInstance.testConfig || {};

    if (t === "debouncing" || t === "debouncing_rstn") {
      const btn = cfg.btn || "A";
      const rstName = levelInstance.reset;
      const baseReleased = {};
      baseReleased[btn] = 1;
      if (rstName) baseReleased[rstName] = cfg.resetActive === 0 ? 1 : 0;
      const basePressed = Object.assign({}, baseReleased);
      basePressed[btn] = 0;

      // 1. With button released, must stay in initial state
      const idleNext = stepGraph(initState.id, makeEnv(baseReleased, 0));
      if (idleNext !== initState.id) {
        return {
          ok: false,
          title: "Diagrama dispara com botão solto",
          details: "Com o botão solto (" + btn + " == 1), o estado inicial '" + initState.name +
            "' disparou uma seta para '" + stateMap[idleNext].name + "'. A transição inicial só deve ocorrer quando o botão for pressionado (" + btn + " == 0)."
        };
      }

      // 2. Pressing button must leave initial state -> debounce state
      const debId = stepGraph(initState.id, makeEnv(basePressed, 0));
      if (debId === initState.id) {
        return {
          ok: false,
          title: "Diagrama não sai do estado inicial ao apertar o botão",
          details: "Ao pressionar " + btn + " == 0 no estado '" + initState.name +
            "', nenhuma seta foi ativada. Verifique a direção da seta e a condição na caixinha (ex.: " + btn + " == 0)."
        };
      }

      // 3. Before reaching cycles (50%), must remain waiting in debounce state
      const earlyNext = stepGraph(debId, makeEnv(basePressed, Math.floor(cfg.cycles * 0.5)));
      if (earlyNext !== debId) {
        return {
          ok: false,
          title: "Tempo de debouncing incorreto no diagrama",
          details: "No estado '" + stateMap[debId].name + "', a seta disparou antes de completar os " +
            cfg.cycles.toLocaleString("pt-BR") + " ciclos (testado em " + Math.floor(cfg.cycles * 0.5).toLocaleString("pt-BR") +
            " ciclos). Verifique a caixinha de tempo!"
        };
      }

      // 4. At exact cycles with button pressed, must advance out of debounce
      const afterDeb = stepAtTime(debId, basePressed, cfg.cycles);
      if (afterDeb === debId) {
        return {
          ok: false,
          title: "Seta de fim do debouncing não disparou no diagrama",
          details: "Após completar " + cfg.cycles.toLocaleString("pt-BR") + " ciclos no estado '" + stateMap[debId].name +
            "' com " + btn + " == 0, nenhuma seta avançou para o próximo estado. Confira o valor de ciclos na caixinha!"
        };
      }

      // 5. Settle while button held (e.g., VERIFICA -> ACAO -> SOLTAR), then releasing button must trigger a transition
      const heldState = settleGraph(afterDeb, makeEnv(basePressed, cfg.cycles), 3);
      const afterRelease = stepGraph(heldState, makeEnv(baseReleased, 0));
      if (afterRelease === heldState) {
        return {
          ok: false,
          title: "Falta condição de soltar botão no diagrama",
          details: "No estado '" + stateMap[heldState].name + "', ao soltar o botão (" + btn +
            " == 1), nenhuma seta foi ativada para encerrar o clique."
        };
      }
    } else if (t === "semaforo") {
      const env = { rst: 0 };
      const sV = initState.id;
      if (stepGraph(sV, makeEnv(env, Math.floor(cfg.cVerde * 0.5), 0)) !== sV) {
        return { ok: false, title: "Tempo do VERDE errado no diagrama", details: "A seta saindo de '" + stateMap[sV].name + "' disparou antes de completar " + cfg.cVerde.toLocaleString("pt-BR") + " ciclos." };
      }
      const rawA = stepAtTime(sV, env, cfg.cVerde, 1);
      if (rawA === sV) {
        return { ok: false, title: "Seta VERDE → AMARELO não disparou", details: "Após " + cfg.cVerde.toLocaleString("pt-BR") + " ciclos em '" + stateMap[sV].name + "', nenhuma seta avançou para o estado Amarelo." };
      }
      const sA = settleUnconditional(rawA, env, 2);
      if (stepGraph(sA, makeEnv(env, Math.floor(cfg.cAmarelo * 0.5), 0)) !== sA) {
        return { ok: false, title: "Tempo do AMARELO errado no diagrama", details: "A seta saindo de '" + stateMap[sA].name + "' disparou antes de completar " + cfg.cAmarelo.toLocaleString("pt-BR") + " ciclos." };
      }
      const rawR = stepAtTime(sA, env, cfg.cAmarelo, 1);
      const sR = settleUnconditional(rawR, env, 2);
      if (rawR === sA || sR === sA || sR === sV) {
        return { ok: false, title: "Seta AMARELO → VERMELHO falhou", details: "Após " + cfg.cAmarelo.toLocaleString("pt-BR") + " ciclos em '" + stateMap[sA].name + "', a seta deve levar ao 3º estado (Vermelho)." };
      }
      if (stepGraph(sR, makeEnv(env, Math.floor(cfg.cVermelho * 0.5), 0)) !== sR) {
        return { ok: false, title: "Tempo do VERMELHO errado no diagrama", details: "A seta saindo de '" + stateMap[sR].name + "' disparou antes de completar " + cfg.cVermelho.toLocaleString("pt-BR") + " ciclos." };
      }
      const rawBack = stepAtTime(sR, env, cfg.cVermelho, 1);
      const backV = settleUnconditional(rawBack, env, 2);
      if (backV !== sV) {
        return { ok: false, title: "Seta VERMELHO → VERDE falhou", details: "Após " + cfg.cVermelho.toLocaleString("pt-BR") + " ciclos em '" + stateMap[sR].name + "', a seta deve retornar ao estado inicial '" + stateMap[sV].name + "'." };
      }
    } else if (t === "contador4s") {
      const s0 = initState.id;
      if (stepGraph(s0, makeEnv({ RST: 0, M: 0 }, Math.floor(cfg.cycles * 0.5))) !== s0) {
        return { ok: false, title: "Temporizador adiantado no diagrama", details: "A seta saindo de '" + stateMap[s0].name + "' disparou antes de completar " + cfg.cycles.toLocaleString("pt-BR") + " ciclos." };
      }
      const sInc = stepAtTime(s0, { RST: 0, M: 0 }, cfg.cycles);
      if (sInc === s0) {
        return { ok: false, title: "Seta de incremento não disparou", details: "Com RST == 0 e contador == " + cfg.cycles.toLocaleString("pt-BR") + ", o diagrama não saiu de '" + stateMap[s0].name + "'." };
      }
      const sRst = stepGraph(s0, makeEnv({ RST: 1, M: 5 }, 0));
      if (sRst === s0) {
        return { ok: false, title: "Seta de pulso RST não disparou", details: "Com RST == 1 em '" + stateMap[s0].name + "', nenhuma seta foi ativada para tratar o pulso de reset." };
      }
      const afterRstLow = settleGraph(sRst, makeEnv({ RST: 0, M: 5 }, 0), 3);
      if (afterRstLow !== s0) {
        return { ok: false, title: "Retorno após pulso RST (0→1→0) falhou", details: "Após RST voltar para 0 a partir de '" + stateMap[sRst].name + "', o diagrama não retornou ao estado inicial '" + stateMap[s0].name + "'." };
      }
    } else if (t === "ecu") {
      const sOff = initState.id;
      if (stepGraph(sOff, makeEnv({ rst: 0, IG: 0, P1: 1, P2: 1, M: 1 }, 0)) !== sOff) {
        return { ok: false, title: "ECU ligou com ignição desligada no diagrama", details: "Com IG == 0, o diagrama não deve sair de '" + stateMap[sOff].name + "'." };
      }
      const sNorm = stepGraph(sOff, makeEnv({ rst: 0, IG: 1, P1: 1, P2: 1, M: 1 }, 0));
      if (sNorm === sOff) {
        return { ok: false, title: "Seta DESLIGADO → NORMAL falhou", details: "Com IG == 1 e todas as portas fechadas (P1=P2=M=1), nenhuma seta saiu de '" + stateMap[sOff].name + "'." };
      }
      const sSirOn = stepGraph(sNorm, makeEnv({ rst: 0, IG: 1, P1: 0, P2: 1, M: 1 }, 0));
      if (sSirOn === sNorm || sSirOn === sOff) {
        return { ok: false, title: "Seta NORMAL → SIRENE_LIGADA falhou", details: "Ao abrir uma porta (P1 == 0) com IG == 1 no estado '" + stateMap[sNorm].name + "', o diagrama não transicionou para o estado de sirene." };
      }
      if (stepGraph(sSirOn, makeEnv({ rst: 0, IG: 1, P1: 0, P2: 1, M: 1 }, Math.floor(cfg.cycles * 0.5))) !== sSirOn) {
        return { ok: false, title: "Tempo da sirene incorreto no diagrama", details: "A sirene trocou de estado antes de completar " + cfg.cycles.toLocaleString("pt-BR") + " ciclos." };
      }
      const sSirOff = settleUnconditional(stepAtTime(sSirOn, { rst: 0, IG: 1, P1: 0, P2: 1, M: 1 }, cfg.cycles), { rst: 0, IG: 1, P1: 0, P2: 1, M: 1 }, 1);
      if (sSirOff === sSirOn || sSirOff === sNorm || sSirOff === sOff) {
        return { ok: false, title: "Seta de piscada da sirene falhou", details: "Após " + cfg.cycles.toLocaleString("pt-BR") + " ciclos com porta aberta em '" + stateMap[sSirOn].name + "', nenhuma seta levou ao estado de sirene desligada." };
      }
      const sSirBack = settleUnconditional(stepAtTime(sSirOff, { rst: 0, IG: 1, P1: 0, P2: 1, M: 1 }, cfg.cycles), { rst: 0, IG: 1, P1: 0, P2: 1, M: 1 }, 1);
      if (sSirBack !== sSirOn) {
        return { ok: false, title: "Retorno da piscada da sirene falhou", details: "Após " + cfg.cycles.toLocaleString("pt-BR") + " ciclos em '" + stateMap[sSirOff].name + "', a seta deve voltar para '" + stateMap[sSirOn].name + "'." };
      }
      if (stepGraph(sSirOn, makeEnv({ rst: 0, IG: 1, P1: 1, P2: 1, M: 1 }, 0)) !== sNorm) {
        return { ok: false, title: "Retorno ao NORMAL ao fechar portas falhou", details: "Ao fechar todas as portas em '" + stateMap[sSirOn].name + "', o diagrama deve voltar para '" + stateMap[sNorm].name + "'." };
      }
    } else if (t === "arcondicionado") {
      const sOff = initState.id;
      const mid = Math.floor((cfg.tMin + cfg.tMax) / 2);
      if (stepGraph(sOff, makeEnv({ Reset: 0, M: cfg.tMax + 3 }, Math.floor(cfg.cycles * 0.5))) !== sOff) {
        return { ok: false, title: "Leitura antes do período no diagrama", details: "O compressor ligou antes de completar " + cfg.cycles.toLocaleString("pt-BR") + " ciclos." };
      }
      const sOn = settleUnconditional(stepAtTime(sOff, { Reset: 0, M: cfg.tMax + 3 }, cfg.cycles), { Reset: 0, M: cfg.tMax + 3 }, 1);
      if (sOn === sOff) {
        return { ok: false, title: "Seta para ligar compressor não disparou", details: "Com M > " + cfg.tMax + " e contador == " + cfg.cycles.toLocaleString("pt-BR") + ", o diagrama não saiu de '" + stateMap[sOff].name + "'." };
      }
      if (stepGraph(sOn, makeEnv({ Reset: 0, M: mid }, cfg.cycles)) !== sOn) {
        return { ok: false, title: "Falha na histerese do diagrama", details: "Na faixa intermediária (M == " + mid + "°C), o estado '" + stateMap[sOn].name + "' não deveria desligar o compressor." };
      }
      const backOff = settleUnconditional(stepAtTime(sOn, { Reset: 0, M: cfg.tMin - 2 }, cfg.cycles), { Reset: 0, M: cfg.tMin - 2 }, 1);
      if (backOff !== sOff) {
        return { ok: false, title: "Seta para desligar compressor falhou", details: "Com M < " + cfg.tMin + " e contador == " + cfg.cycles.toLocaleString("pt-BR") + ", o diagrama deve voltar para '" + stateMap[sOff].name + "'." };
      }
    } else if (t === "protocolo") {
      const sStart = initState.id;
      if (stepGraph(sStart, makeEnv({ Reset: 0, Data: 1, i: 0, dado: 0 }, 0)) !== sStart) {
        return { ok: false, title: "Protocolo disparou sem bit Start (Data==0)", details: "Com Data == 1, o diagrama deve aguardar em '" + stateMap[sStart].name + "'." };
      }
      const sLer = stepGraph(sStart, makeEnv({ Reset: 0, Data: 0, i: 0, dado: 0 }, 0));
      if (sLer === sStart) {
        return { ok: false, title: "Bit Start (Data == 0) não ativou seta", details: "Com Data == 0 em '" + stateMap[sStart].name + "', nenhuma seta avançou para leitura dos bits." };
      }
      // Walk to STOP either via i==3 or 4 chained bit states
      let sStop = sLer;
      for (let step = 0; step < 5; step++) {
        const nxt = stepGraph(sStop, makeEnv({ Reset: 0, Data: 1, i: Math.min(3, step), dado: cfg.key1 }, 0));
        if (nxt === sStop && step < 3) continue;
        sStop = nxt;
        const outsFromStop = parsedTransitions.filter(pt => pt.from === sStop && pt.to !== sStop);
        if (outsFromStop.some(pt => evalCondAst(pt.ast, makeEnv({ Reset: 0, Data: 1, i: 3, dado: cfg.key1 }, 0), widthsMap) !== 0 &&
                                     evalCondAst(pt.ast, makeEnv({ Reset: 0, Data: 1, i: 3, dado: cfg.key2 }, 0), widthsMap) === 0)) {
          break;
        }
      }
      const sKey1 = stepGraph(sStop, makeEnv({ Reset: 0, Data: 1, i: 3, dado: cfg.key1 }, 0));
      const sKey2 = stepGraph(sStop, makeEnv({ Reset: 0, Data: 1, i: 3, dado: cfg.key2 }, 0));
      if (sKey1 === sStop || sKey2 === sStop || sKey1 === sKey2) {
        return { ok: false, title: "Decodificação das teclas no diagrama falhou", details: "No estado de verificação ('" + stateMap[sStop].name + "'), as setas devem diferenciar dado == 4'b" + cfg.key1Str + " (Tecla 1) e dado == 4'b" + cfg.key2Str + " (Tecla 2)." };
      }
    } else if (t === "multiplos") {
      const s0 = initState.id;
      if (stepGraph(s0, makeEnv({ Reset: 0, ABCD: 6 }, 0)) !== s0) {
        return { ok: false, title: "Iniciou sem pulso de Reset no diagrama", details: "Antes de Reset == 1, o diagrama deve aguardar em '" + stateMap[s0].name + "'." };
      }
      const s1 = stepGraph(s0, makeEnv({ Reset: 1, ABCD: 6 }, 0));
      if (s1 === s0) {
        return { ok: false, title: "Pulso Reset == 1 não ativou seta", details: "Com Reset == 1 em '" + stateMap[s0].name + "', nenhuma seta avançou." };
      }
      const s2 = stepGraph(s1, makeEnv({ Reset: 0, ABCD: 6 }, 0));
      if (s2 === s1 || s2 === s0) {
        return { ok: false, title: "Descida do pulso Reset (1→0) falhou", details: "Quando Reset volta para 0 em '" + stateMap[s1].name + "', o diagrama deve entrar no estado de avaliação." };
      }
    } else if (t === "divfreq_multi") {
      const s0 = initState.id;
      const s1 = stepGraph(s0, makeEnv({ rst: 0 }, 0));
      if (s1 === s0) {
        return { ok: false, title: "Diagrama do divisor travado em " + stateMap[s0].name, details: "Com rst == 0, o diagrama deve sair do estado inicial '" + stateMap[s0].name + "'." };
      }
    } else if (t === "divfreq_exact") {
      const s0 = initState.id;
      if (stepGraph(s0, makeEnv({ reset: 0 }, 0)) !== s0) {
        return { ok: false, title: "Divisor trocou de estado cedo demais no diagrama", details: "Com cont == 0, o diagrama deve permanecer em '" + stateMap[s0].name + "'." };
      }
      let s1 = stepGraph(s0, makeEnv({ reset: 0 }, cfg.half - 1));
      if (s1 === s0) s1 = stepGraph(s0, makeEnv({ reset: 0 }, cfg.half));
      if (s1 === s0) {
        return { ok: false, title: "Transição de meio período não disparou no diagrama", details: "Ao atingir meio período (cont == " + (cfg.half - 1) + "), a seta saindo de '" + stateMap[s0].name + "' deve levar ao 2º estado." };
      }
      let back = stepGraph(s1, makeEnv({ reset: 0 }, cfg.half - 1));
      if (back === s1) back = stepGraph(s1, makeEnv({ reset: 0 }, cfg.half));
      if (back !== s0) {
        return { ok: false, title: "Retorno do divisor no diagrama falhou", details: "Ao atingir meio período em '" + stateMap[s1].name + "', a seta deve retornar para '" + stateMap[s0].name + "'." };
      }
    } else if (t === "pulsos2") {
      const s0 = initState.id;
      if (stepGraph(s0, makeEnv({ rst: 0, I: 0 }, 0)) !== s0) {
        return { ok: false, title: "Diagrama saiu de " + stateMap[s0].name + " com I == 0", details: "Enquanto I == 0, o detector de pulsos deve ficar no estado inicial." };
      }
      let cur = s0;
      const seen = [s0];
      for (let k = 0; k < cfg.pulseLen; k++) {
        const nxt = stepGraph(cur, makeEnv({ rst: 0, I: 1 }, 0));
        if (nxt === cur || seen.includes(nxt)) {
          return { ok: false, title: "Cadeia de pulso incompleta no diagrama", details: "No ciclo #" + (k + 1) + " com I == 1 (a partir de '" + stateMap[cur].name + "'), a seta não avançou para um novo estado de contagem." };
        }
        cur = nxt;
        seen.push(cur);
      }
      if (stepGraph(cur, makeEnv({ rst: 0, I: 0 }, 0)) !== s0) {
        return { ok: false, title: "Fim de pulso válido (I == 0) falhou no diagrama", details: "Após " + cfg.pulseLen + " ciclos em I == 1 (estado '" + stateMap[cur].name + "'), quando I == 0 a seta deve retornar a '" + stateMap[s0].name + "'." };
      }
      const sOver = stepGraph(cur, makeEnv({ rst: 0, I: 1 }, 0));
      if (sOver === cur || seen.includes(sOver)) {
        return { ok: false, title: "Falta estado de descarte para pulso maior que " + cfg.pulseLen, details: "Se I continuar em 1 no estado '" + stateMap[cur].name + "', a seta deve levar a um estado de descarte (ex.: MAIOR)." };
      }
    } else if (t === "condicional4s") {
      const s0 = initState.id;
      if (stepGraph(s0, makeEnv({ RST: 0, S1: 0 }, 0)) !== s0) {
        return { ok: false, title: "Diagrama disparou sem pulso em S1", details: "Com S1 == 0 e início da janela, o diagrama deve ficar em '" + stateMap[s0].name + "'." };
      }
      const sHigh = stepGraph(s0, makeEnv({ RST: 0, S1: 1 }, 1));
      if (sHigh === s0) {
        return { ok: false, title: "Subida de S1 (0→1) não ativou seta", details: "Com S1 == 1 em '" + stateMap[s0].name + "', nenhuma seta avançou." };
      }
      const sOk = stepGraph(sHigh, makeEnv({ RST: 0, S1: 0 }, 2));
      if (sOk === sHigh || sOk === s0) {
        return { ok: false, title: "Descida de S1 (1→0) não completou pulso", details: "Quando S1 volta para 0 em '" + stateMap[sHigh].name + "', a seta deve levar ao estado de pulso confirmado." };
      }
      let back = stepGraph(sOk, makeEnv({ RST: 0, S1: 0 }, cfg.cycles - 1));
      if (back === sOk) back = stepGraph(sOk, makeEnv({ RST: 0, S1: 0 }, cfg.cycles));
      if (back !== s0) {
        return { ok: false, title: "Reinício da janela de tempo falhou no diagrama", details: "Ao fim da janela (cont == " + (cfg.cycles - 1) + "), a seta saindo de '" + stateMap[sOk].name + "' deve voltar para '" + stateMap[s0].name + "'." };
      }
    }

    return { ok: true };
  }

  function runTestbench(code, diagramData, levelInstance) {
    let ast = null;
    let verilogParseErr = null;
    try {
      ast = parseVerilog(code);
    } catch (err) {
      verilogParseErr = err.message;
    }

    const diagRes = validateDiagram(diagramData, levelInstance, ast);
    if (!diagRes.ok) {
      return diagRes;
    }

    if (verilogParseErr) {
      return { ok: false, title: "Erro de Sintaxe Verilog", details: verilogParseErr };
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

  function exprToVerilog(node) {
    if (!node) return "0";
    switch (node.kind) {
      case "num":
        if (node.raw && /'b/i.test(node.raw)) return node.raw;
        return String(node.value);
      case "id":
        return node.name;
      case "index":
        return node.name + "[" + exprToVerilog(node.idx) + "]";
      case "slice":
        return node.name + "[" + exprToVerilog(node.hi) + ":" + exprToVerilog(node.lo) + "]";
      case "unary": {
        const inner = exprToVerilog(node.arg);
        const needParen = node.arg && (node.arg.kind === "bin" || node.arg.kind === "ternary");
        return node.op + (needParen ? "(" + inner + ")" : inner);
      }
      case "bin": {
        const lStr = exprToVerilog(node.left);
        const rStr = exprToVerilog(node.right);
        const lWrap = node.left && node.left.kind === "bin" && node.op === "&&" && node.left.op === "||";
        const rWrap = node.right && node.right.kind === "bin" && node.op === "&&" && node.right.op === "||";
        return (lWrap ? "(" + lStr + ")" : lStr) + " " + node.op + " " + (rWrap ? "(" + rStr + ")" : rStr);
      }
      case "ternary":
        return "(" + exprToVerilog(node.cond) + " ? " + exprToVerilog(node.thenExpr) + " : " + exprToVerilog(node.elseExpr) + ")";
      case "concat":
        return "{" + (node.parts || []).map(exprToVerilog).join(", ") + "}";
      default:
        return "1";
    }
  }

  function negateAstCond(node) {
    if (!node) return { kind: "num", value: 1 };
    if (node.kind === "unary" && node.op === "!") return node.arg;
    if (node.kind === "bin") {
      const flip = {
        "==": "!=",
        "!=": "==",
        "===": "!==",
        "!==": "===",
        "<": ">=",
        "<=": ">",
        ">": "<=",
        ">=": "<"
      };
      if (flip[node.op]) {
        return { kind: "bin", op: flip[node.op], left: node.left, right: node.right };
      }
    }
    return { kind: "unary", op: "!", arg: node };
  }

  function extractDiagramFromVerilog(code, levelInstance, existingDiagram) {
    let ast;
    try {
      ast = parseVerilog(code);
    } catch (err) {
      return { ok: false, error: "Erro de sintaxe no Verilog: " + err.message };
    }

    const paramEntries = Object.entries(ast.params || {}).sort((a, b) => a[1] - b[1]);
    const paramNames = paramEntries.map(e => e[0]);
    const paramNameSet = new Set(paramNames);

    function findParamByVal(val) {
      const hit = paramEntries.find(e => e[1] === val);
      return hit ? hit[0] : null;
    }

    // Collect all case statements across always blocks
    const caseNodes = [];
    function collectCases(stmt, blk) {
      if (!stmt) return;
      if (stmt.kind === "block") stmt.body.forEach(s => collectCases(s, blk));
      else if (stmt.kind === "if") {
        collectCases(stmt.thenStmt, blk);
        collectCases(stmt.elseStmt, blk);
      } else if (stmt.kind === "case") {
        caseNodes.push({ node: stmt, blk: blk });
        stmt.items.forEach(it => collectCases(it.stmt, blk));
        collectCases(stmt.defaultStmt, blk);
      }
    }
    ast.alwaysBlocks.forEach(b => collectCases(b.body, b));

    // Identify primary state variable (e.g. estado_atual, estado, state)
    let stateVar = null;
    const caseVarScores = {};
    caseNodes.forEach(cn => {
      if (cn.node.expr && cn.node.expr.kind === "id") {
        const vn = cn.node.expr.name;
        let score = (caseVarScores[vn] || 0) + 1;
        if (ast.regs[vn]) score += 3;
        if (/estado|state|atual|cur/i.test(vn)) score += 4;
        const labelHitsParam = cn.node.items.some(it =>
          it.labels.some(l => l.kind === "id" && paramNameSet.has(l.name))
        );
        if (labelHitsParam) score += 6;
        caseVarScores[vn] = score;
      }
    });
    let bestScore = -1;
    Object.keys(caseVarScores).forEach(vn => {
      if (caseVarScores[vn] > bestScore) {
        bestScore = caseVarScores[vn];
        stateVar = vn;
      }
    });
    if (!stateVar) {
      const regNames = Object.keys(ast.regs || {});
      stateVar = regNames.find(r => /estado|state/i.test(r)) || regNames[0] || "estado_atual";
    }

    // Detect next-state variable for 3-always FSMs (e.g., estado_atual <= proximo_estado)
    let nextStateVar = null;
    function scanNextStateVar(stmt) {
      if (!stmt) return;
      if (stmt.kind === "block") stmt.body.forEach(scanNextStateVar);
      else if (stmt.kind === "if") {
        scanNextStateVar(stmt.thenStmt);
        scanNextStateVar(stmt.elseStmt);
      } else if (stmt.kind === "case") {
        stmt.items.forEach(it => scanNextStateVar(it.stmt));
        scanNextStateVar(stmt.defaultStmt);
      } else if (stmt.kind === "assign" && stmt.lhs === stateVar && stmt.rhs && stmt.rhs.kind === "id") {
        const rhsName = stmt.rhs.name;
        if (rhsName !== stateVar && !paramNameSet.has(rhsName) && ast.regs[rhsName]) {
          nextStateVar = rhsName;
        }
      }
    }
    ast.alwaysBlocks.forEach(b => { if (b.isSeq) scanNextStateVar(b.body); });

    const stateOrder = [];
    function addStateName(name) {
      if (!name || stateOrder.includes(name)) return;
      stateOrder.push(name);
    }

    function resolveStateRef(expr) {
      if (!expr) return null;
      if (expr.kind === "id") {
        if (paramNameSet.has(expr.name)) return expr.name;
        if (stateOrder.includes(expr.name)) return expr.name;
        return null;
      }
      if (expr.kind === "num") {
        return findParamByVal(expr.value);
      }
      return null;
    }

    // Seed states from localparam / parameter declarations
    paramNames.forEach(addStateName);

    // Also collect any state labels referenced in case(stateVar)
    const stateCaseNodes = caseNodes.filter(cn => cn.node.expr && cn.node.expr.kind === "id" && cn.node.expr.name === stateVar);
    stateCaseNodes.forEach(cn => {
      cn.node.items.forEach(it => {
        it.labels.forEach(lbl => {
          if (lbl.kind === "id") addStateName(lbl.name);
          else if (lbl.kind === "num") {
            const pName = findParamByVal(lbl.value);
            if (pName) addStateName(pName);
          }
        });
      });
    });

    if (stateOrder.length === 0) {
      return {
        ok: false,
        error: "Nenhum estado encontrado (declare os estados em localparam/parameter ou use um bloco case)."
      };
    }

    // Detect initial state from reset branch, initial block, or reg initializer
    let initialStateName = null;
    const rstSignal = levelInstance && levelInstance.reset ? levelInstance.reset : null;

    function findAssignedState(stmt) {
      if (!stmt) return null;
      if (stmt.kind === "assign" && stmt.lhs === stateVar) {
        return resolveStateRef(stmt.rhs);
      }
      if (stmt.kind === "block") {
        for (const s of stmt.body) {
          const hit = findAssignedState(s);
          if (hit) return hit;
        }
      }
      return null;
    }

    for (const blk of ast.alwaysBlocks) {
      if (!blk.isSeq) continue;
      const bodyStmts = blk.body && blk.body.kind === "block" ? blk.body.body : [blk.body];
      for (const s of bodyStmts) {
        if (s && s.kind === "if") {
          const condMentionsRst = rstSignal
            ? exprMentions(s.cond, rstSignal)
            : /rst|reset/i.test(exprToVerilog(s.cond));
          if (condMentionsRst) {
            const hit = findAssignedState(s.thenStmt);
            if (hit) { initialStateName = hit; break; }
          }
        }
      }
      if (initialStateName) break;
    }

    if (!initialStateName) {
      for (const initStmt of ast.initials || []) {
        const hit = findAssignedState(initStmt);
        if (hit) { initialStateName = hit; break; }
      }
    }
    if (!initialStateName && ast.regs[stateVar] && ast.regs[stateVar].init !== undefined) {
      const hit = findParamByVal(ast.regs[stateVar].init);
      if (hit) initialStateName = hit;
    }
    if (!initialStateName) initialStateName = stateOrder[0];

    // Collect output assignments per state (prefer combinational always @(*), fallback to sequential)
    const outputNames = new Set();
    if (levelInstance && Array.isArray(levelInstance.outputs)) {
      levelInstance.outputs.forEach(o => outputNames.add(o.name));
    }
    Object.entries(ast.ports || {}).forEach(([k, v]) => {
      if (v.dir === "output") outputNames.add(k);
    });

    const outputsByState = {};
    function collectOutputAssigns(stmt, targetMap) {
      if (!stmt) return;
      if (stmt.kind === "block") stmt.body.forEach(s => collectOutputAssigns(s, targetMap));
      else if (stmt.kind === "if") {
        collectOutputAssigns(stmt.thenStmt, targetMap);
        collectOutputAssigns(stmt.elseStmt, targetMap);
      } else if (stmt.kind === "assign" && outputNames.has(stmt.lhs)) {
        targetMap[stmt.lhs] = exprToVerilog(stmt.rhs);
      }
    }

    // First pass: combinational always @(*)
    stateCaseNodes.filter(cn => !cn.blk.isSeq).forEach(cn => {
      cn.node.items.forEach(it => {
        const map = {};
        collectOutputAssigns(it.stmt, map);
        if (Object.keys(map).length > 0) {
          it.labels.forEach(lbl => {
            const stName = resolveStateRef(lbl);
            if (stName) outputsByState[stName] = Object.assign(outputsByState[stName] || {}, map);
          });
        }
      });
    });

    // Second pass: sequential always (only for states without combinational outputs)
    stateCaseNodes.filter(cn => cn.blk.isSeq).forEach(cn => {
      cn.node.items.forEach(it => {
        const map = {};
        collectOutputAssigns(it.stmt, map);
        if (Object.keys(map).length > 0) {
          it.labels.forEach(lbl => {
            const stName = resolveStateRef(lbl);
            if (stName && !outputsByState[stName]) {
              outputsByState[stName] = Object.assign({}, map);
            }
          });
        }
      });
    });

    // Extract transitions from all case(stateVar) statements
    const rawTransitions = [];
    const seenTrKeys = new Set();

    function formatCondStack(condStack) {
      if (!condStack || condStack.length === 0) return "1";
      const parts = condStack.map(c => {
        const s = exprToVerilog(c);
        return (c && c.kind === "bin" && c.op === "||" && condStack.length > 1) ? "(" + s + ")" : s;
      });
      return parts.join(" && ");
    }

    function walkTransitions(stmt, fromName, condStack) {
      if (!stmt) return;
      if (stmt.kind === "block") {
        stmt.body.forEach(s => walkTransitions(s, fromName, condStack));
      } else if (stmt.kind === "if") {
        walkTransitions(stmt.thenStmt, fromName, condStack.concat([stmt.cond]));
        if (stmt.elseStmt) {
          walkTransitions(stmt.elseStmt, fromName, condStack.concat([negateAstCond(stmt.cond)]));
        }
      } else if (stmt.kind === "assign") {
        if (stmt.lhs === stateVar || (nextStateVar && stmt.lhs === nextStateVar)) {
          const toName = resolveStateRef(stmt.rhs);
          if (toName) {
            const condStr = formatCondStack(condStack);
            const key = fromName + "->" + toName + "::" + condStr;
            if (!seenTrKeys.has(key)) {
              seenTrKeys.add(key);
              rawTransitions.push({ fromName, toName, cond: condStr });
            }
          }
        }
      }
    }

    stateCaseNodes.forEach(cn => {
      cn.node.items.forEach(it => {
        it.labels.forEach(lbl => {
          const fromName = resolveStateRef(lbl);
          if (fromName) walkTransitions(it.stmt, fromName, []);
        });
      });
    });

    // Build diagram states preserving existing positions & colors when names match
    const oldStates = existingDiagram && Array.isArray(existingDiagram.states) ? existingDiagram.states : [];
    const oldTransitions = existingDiagram && Array.isArray(existingDiagram.transitions) ? existingDiagram.transitions : [];
    const oldByName = {};
    const oldByLower = {};
    oldStates.forEach(os => {
      oldByName[os.name] = os;
      oldByLower[os.name.toLowerCase()] = os;
    });

    const total = stateOrder.length;
    const cx = 330;
    const cy = 225;
    const rx = total <= 2 ? 150 : total <= 4 ? 195 : 235;
    const ry = total <= 2 ? 40 : total <= 4 ? 120 : 145;
    const defaultColors = ["#ffffff", "#ffffc0", "#d8f0ff", "#d8ffd8", "#ffd8d8", "#f0d8ff", "#ffe4c0"];

    const stateIdByName = {};
    const newStates = stateOrder.map((name, idx) => {
      const prev = oldByName[name] || oldByLower[name.toLowerCase()] || null;
      const angle = (2 * Math.PI * idx) / Math.max(1, total) - Math.PI;
      const autoX = Math.max(40, Math.min(760, Math.round((cx + rx * Math.cos(angle) - 50) / 10) * 10));
      const autoY = Math.max(50, Math.min(580, Math.round((cy + ry * Math.sin(angle) - 30) / 10) * 10));

      let outStr = "";
      if (outputsByState[name]) {
        outStr = Object.entries(outputsByState[name])
          .map(([k, v]) => k + "=" + v)
          .join(" ");
      } else if (prev && prev.outputs) {
        outStr = prev.outputs;
      }

      const id = prev ? prev.id : ("st_" + (idx + 1));
      stateIdByName[name] = id;
      return {
        id: id,
        name: name,
        x: prev ? prev.x : autoX,
        y: prev ? prev.y : autoY,
        initial: name === initialStateName,
        outputs: outStr,
        color: prev ? (prev.color || "#ffffff") : defaultColors[idx % defaultColors.length]
      };
    });

    // Preserve old caixinha offsets/rotations if same (fromName -> toName) arrow existed
    const oldStateNameById = {};
    oldStates.forEach(os => { oldStateNameById[os.id] = os.name; });

    const newTransitions = [];
    rawTransitions.forEach((rt, idx) => {
      const fromId = stateIdByName[rt.fromName];
      const toId = stateIdByName[rt.toName];
      if (!fromId || !toId) return;
      const matchOld = oldTransitions.find(ot =>
        oldStateNameById[ot.from] === rt.fromName &&
        oldStateNameById[ot.to] === rt.toName
      );
      newTransitions.push({
        id: "tr_" + (idx + 1),
        from: fromId,
        to: toId,
        cond: rt.cond,
        isPlaceholder: false,
        boxOffsetX: matchOld && Number.isFinite(matchOld.boxOffsetX) ? matchOld.boxOffsetX : 0,
        boxOffsetY: matchOld && Number.isFinite(matchOld.boxOffsetY) ? matchOld.boxOffsetY : 0,
        rotation: matchOld && Number.isFinite(matchOld.rotation) ? matchOld.rotation : 0
      });
    });

    return {
      ok: true,
      states: newStates,
      transitions: newTransitions,
      initialStateName: initialStateName,
      stateVar: stateVar
    };
  }

  return {
    parseVerilog,
    parseConditionExpr,
    extractDiagramFromVerilog,
    validateDiagram,
    runTestbench
  };
})();
