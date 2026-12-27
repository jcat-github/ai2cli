'use strict';

// Parser for the modular .ai2 DSL.

const {
  IDENT_RE,
  SCREEN_RE,
  TYPE_NAMES,
  TYPE_NAME_SET,
  normalizeColorHex,
  rgbChannelsToArgbHex,
  fail,
  suggestionSuffix,
} = require('./shared');
const { tokenize } = require('./lexer');

class Parser {
  constructor(tokens, label, options = {}) {
    this.tokens = tokens;
    this.label = label;
    this.pos = 0;
    this.parenDepth = 0;
    this.keepComments = Boolean(options.keepComments);
    this.comments = tokens.comments || [];
    this.commentIndex = 0;
  }

  peek(offset = 0) {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }

  atEnd() {
    return this.peek().type === 'EOF';
  }

  consume() {
    const tok = this.peek();
    if (tok.type !== 'EOF') {
      this.pos++;
    }
    return tok;
  }

  error(tok, message) {
    fail(this.label, tok ? tok.line : 1, tok ? tok.col : 1, message);
  }

  expect(type, what) {
    const tok = this.peek();
    if (tok.type !== type) {
      const got = tok.type === 'EOF' ? 'end of file' : JSON.stringify(tok.value || tok.type);
      this.error(tok, `Expected ${what || `"${type}"`}, found ${got}`);
    }
    return this.consume();
  }

  skipNewlines() {
    while (this.peek().type === 'NEWLINE') {
      this.pos++;
    }
  }

  skipSeparators() {
    while (this.peek().type === 'NEWLINE' || this.peek().type === ';') {
      this.pos++;
    }
  }

  commentNodesBefore(tok) {
    if (!this.keepComments) {
      return [];
    }
    const nodes = [];
    while (this.commentIndex < this.comments.length) {
      const comment = this.comments[this.commentIndex];
      if (
        comment.line < tok.line ||
        (comment.line === tok.line && comment.col < tok.col)
      ) {
        nodes.push(this.makeCommentNode(comment));
        this.commentIndex++;
        continue;
      }
      break;
    }
    return nodes;
  }

  makeCommentNode(comment) {
    return {
      kind: 'comment',
      commentKind: comment.kind,
      text: comment.text,
      line: comment.line,
      col: comment.col,
    };
  }

  trailingCommentNodes(endTok) {
    if (!this.keepComments || !endTok) {
      return [];
    }
    const nodes = [];
    while (this.commentIndex < this.comments.length) {
      const comment = this.comments[this.commentIndex];
      if (comment.line === endTok.line && comment.col > endTok.col) {
        nodes.push(this.makeCommentNode(comment));
        this.commentIndex++;
        continue;
      }
      break;
    }
    return nodes;
  }

  attachTrailingComments(node, endTok) {
    if (!this.keepComments || !node) {
      return;
    }
    const trailing = this.trailingCommentNodes(endTok);
    if (trailing.length > 0) {
      node.trailingComments = trailing;
    }
  }

  maybeSkipNewlinesInParens() {
    if (this.parenDepth > 0) {
      this.skipNewlines();
    }
  }

  expectStatementEnd() {
    const tok = this.peek();
    if (
      tok.type === 'NEWLINE' ||
      tok.type === ';' ||
      tok.type === '}' ||
      tok.type === 'EOF'
    ) {
      return;
    }
    this.error(tok, `Expected end of statement (newline or ";") before ${JSON.stringify(tok.value || tok.type)}`);
  }

  parseProgram() {
    const imports = [];
    const decls = [];
    const order = [];
    let screen = null;
    this.skipSeparators();
    while (!this.atEnd()) {
      if (this.keepComments) {
        for (const comment of this.commentNodesBefore(this.peek())) {
          order.push({ kind: 'comment', node: comment });
        }
      }
      const tok = this.peek();
      if (tok.type !== 'IDENT') {
        this.error(tok, `Unexpected token ${JSON.stringify(tok.value || tok.type)} at top level`);
      }
      let parsedNode = null;
      switch (tok.value) {
        case 'import': {
          const node = this.parseImport();
          imports.push(node);
          order.push({ kind: 'import', node });
          parsedNode = node;
          break;
        }
        case 'screen': {
          const decl = this.parseScreen();
          if (screen) {
            this.error(tok, 'Duplicate screen declaration in this file');
          }
          screen = decl;
          order.push({ kind: 'screen', node: decl });
          parsedNode = decl;
          break;
        }
        case 'var': {
          const node = this.parseGlobal();
          decls.push(node);
          order.push({ kind: 'decl', node });
          parsedNode = node;
          break;
        }
        case 'to': {
          const node = this.parseProcedure();
          decls.push(node);
          order.push({ kind: 'decl', node });
          parsedNode = node;
          break;
        }
        case 'when': {
          const node = this.parseEvent();
          decls.push(node);
          order.push({ kind: 'decl', node });
          parsedNode = node;
          break;
        }
        case 'raw_xml': {
          const node = this.parseRawTop();
          decls.push(node);
          order.push({ kind: 'decl', node });
          parsedNode = node;
          break;
        }
        default:
          this.error(tok, `Unexpected top-level token "${tok.value}" (expected import, screen, var, to, when, or raw_xml)`);
      }
      this.attachTrailingComments(parsedNode, this.tokens[this.pos - 1]);
      this.skipSeparators();
    }
    if (this.keepComments) {
      for (const comment of this.commentNodesBefore(this.peek())) {
        order.push({ kind: 'comment', node: comment });
      }
    }
    const ast = { imports, screen, decls };
    if (this.keepComments) {
      ast.order = order;
    }
    return ast;
  }

  parseImport() {
    this.consume();
    const target = this.expect('STRING', 'import path string');
    this.expectStatementEnd();
    return { path: target.value, line: target.line, col: target.col };
  }

  parseGlobal() {
    const kw = this.consume();
    const name = this.expect('IDENT', 'global variable name');
    if (!IDENT_RE.test(name.value)) {
      this.error(name, `Invalid global variable name ${JSON.stringify(name.value)}`);
    }
    let typeAnnotation = null;
    if (this.peek().type === ':') {
      this.consume();
      this.skipNewlines();
      typeAnnotation = this.parseTypeAnnotation();
    }
    this.expect('=');
    this.skipNewlines();
    const expr = this.parseExpression();
    this.expectStatementEnd();
    return {
      kind: 'global',
      name: name.value,
      typeAnnotation,
      expr,
      line: kw.line,
      col: kw.col,
    };
  }

  parseRawTop() {
    const kw = this.consume();
    const triple = this.expect('TRIPLE', 'raw XML triple-quoted string');
    this.expectStatementEnd();
    return { kind: 'raw_top', xml: triple.value, line: kw.line, col: kw.col };
  }

  parseScreen() {
    const kw = this.consume();
    const name = this.expect('IDENT', 'screen name');
    if (!SCREEN_RE.test(name.value)) {
      this.error(name, `Invalid screen name ${JSON.stringify(name.value)}`);
    }
    this.skipNewlines();
    this.expect('(');
    const props = this.parsePropertyList(')');
    this.expect(')');
    this.skipNewlines();
    this.expect('{');
    const components = this.parseComponentList();
    return {
      name: name.value,
      props,
      components,
      line: kw.line,
      col: kw.col,
    };
  }

  parseNameList(closeType) {
    const names = [];
    const seen = new Set();
    this.skipNewlines();
    if (this.peek().type === closeType) {
      return names;
    }
    while (true) {
      const tok = this.expect('IDENT', 'parameter name');
      if (seen.has(tok.value)) {
        this.error(tok, `Duplicate parameter name "${tok.value}"`);
      }
      seen.add(tok.value);
      names.push({ name: tok.value, line: tok.line, col: tok.col });
      this.skipNewlines();
      if (this.peek().type === ',') {
        this.consume();
        this.skipNewlines();
        if (this.peek().type === closeType) {
          break;
        }
        continue;
      }
      break;
    }
    return names;
  }

  parseTypeAnnotation() {
    const tok = this.expect('IDENT', 'type annotation');
    if (!TYPE_NAME_SET.has(tok.value)) {
      this.error(
        tok,
        `Unknown type annotation "${tok.value}" (expected one of: ${TYPE_NAMES.join(', ')})` +
          suggestionSuffix(tok.value, TYPE_NAMES)
      );
    }
    return tok.value;
  }

  parseTypedNameList(closeType) {
    const params = [];
    const seen = new Set();
    this.skipNewlines();
    if (this.peek().type === closeType) {
      return params;
    }
    while (true) {
      const tok = this.expect('IDENT', 'parameter name');
      if (seen.has(tok.value)) {
        this.error(tok, `Duplicate parameter name "${tok.value}"`);
      }
      seen.add(tok.value);
      let typeAnnotation = null;
      if (this.peek().type === ':') {
        this.consume();
        this.skipNewlines();
        typeAnnotation = this.parseTypeAnnotation();
      }
      params.push({
        name: tok.value,
        typeAnnotation,
        line: tok.line,
        col: tok.col,
      });
      this.skipNewlines();
      if (this.peek().type === ',') {
        this.consume();
        this.skipNewlines();
        if (this.peek().type === closeType) {
          break;
        }
        continue;
      }
      break;
    }
    return params;
  }

  parseProcedure() {
    const kw = this.consume();
    const name = this.expect('IDENT', 'procedure name');
    this.skipNewlines();
    this.expect('(');
    const params = this.parseTypedNameList(')');
    this.expect(')');
    this.skipNewlines();
    if (this.peek().type === '->') {
      this.consume();
      this.skipNewlines();
      const candidate = this.peek();
      let nextOffset = 1;
      while (this.peek(nextOffset).type === 'NEWLINE') {
        nextOffset++;
      }
      const afterCandidate = this.peek(nextOffset);
      if (
        candidate.type === 'IDENT' &&
        (afterCandidate.type === '{' || afterCandidate.type === '=>')
      ) {
        const returnType = this.parseTypeAnnotation();
        this.skipNewlines();
        if (this.peek().type === '=>') {
          this.consume();
          this.skipNewlines();
          const arrowExpr = this.parseExpression();
          this.expectStatementEnd();
          return {
            kind: 'proc',
            name: name.value,
            params: params.map((p) => p.name),
            paramTypes: params.map((p) => p.typeAnnotation),
            returnType,
            arrowExpr,
            body: null,
            line: kw.line,
            col: kw.col,
          };
        }
        this.expect('{');
        const body = this.parseBlockAfterOpen();
        return {
          kind: 'proc',
          name: name.value,
          params: params.map((p) => p.name),
          paramTypes: params.map((p) => p.typeAnnotation),
          returnType,
          arrowExpr: null,
          body,
          line: kw.line,
          col: kw.col,
        };
      }
      const arrowExpr = this.parseExpression();
      this.expectStatementEnd();
      return {
        kind: 'proc',
        name: name.value,
        params: params.map((p) => p.name),
        paramTypes: params.map((p) => p.typeAnnotation),
        returnType: null,
        arrowExpr,
        body: null,
        line: kw.line,
        col: kw.col,
      };
    }
    this.expect('{');
    const body = this.parseBlockAfterOpen();
    return {
      kind: 'proc',
      name: name.value,
      params: params.map((p) => p.name),
      paramTypes: params.map((p) => p.typeAnnotation),
      returnType: null,
      arrowExpr: null,
      body,
      line: kw.line,
      col: kw.col,
    };
  }

  parseEvent() {
    const kw = this.consume();
    const component = this.expect('IDENT', 'component name');
    if (component.value === 'any' && this.peek().type === 'IDENT') {
      const typeTok = this.consume();
      this.expect('.');
      const event = this.expect('IDENT', 'event name');
      let params = null;
      let paramLocations = null;
      if (this.peek().type === '(') {
        this.consume();
        const parsed = this.parseNameList(')');
        this.expect(')');
        params = parsed.map((p) => p.name);
        paramLocations = parsed;
      }
      this.skipNewlines();
      this.expect('{');
      const body = this.parseBlockAfterOpen();
      return {
        kind: 'event',
        generic: true,
        componentType: typeTok.value,
        event: event.value,
        params,
        paramLocations,
        body,
        line: kw.line,
        col: kw.col,
      };
    }
    this.expect('.');
    const event = this.expect('IDENT', 'event name');
    let params = null;
    let paramLocations = null;
    if (this.peek().type === '(') {
      this.consume();
      const parsed = this.parseNameList(')');
      this.expect(')');
      params = parsed.map((p) => p.name);
      paramLocations = parsed;
    }
    this.skipNewlines();
    this.expect('{');
    const body = this.parseBlockAfterOpen();
    return {
      kind: 'event',
      component: component.value,
      event: event.value,
      params,
      paramLocations,
      body,
      line: kw.line,
      col: kw.col,
    };
  }

  parsePropertyList(closeType) {
    const props = [];
    const seenKeys = new Set();
    this.skipNewlines();
    if (this.peek().type === closeType) {
      if (this.keepComments) {
        props.push(...this.commentNodesBefore(this.peek()));
      }
      return props;
    }
    while (true) {
      this.skipNewlines();
      if (this.keepComments) {
        const comments = this.commentNodesBefore(this.peek());
        if (comments.length > 0) {
          props.push(...comments);
        }
      }
      if (this.peek().type === closeType) {
        break;
      }
      const keyTok = this.expect('IDENT', 'property name');
      if (seenKeys.has(keyTok.value)) {
        this.error(keyTok, `Duplicate property "${keyTok.value}"`);
      }
      seenKeys.add(keyTok.value);
      this.skipNewlines();
      this.expect(':');
      this.skipNewlines();
      const value = this.parseUiValue(keyTok.value);
      props.push({
        key: keyTok.value,
        value,
        line: keyTok.line,
        col: keyTok.col,
      });
      this.skipNewlines();
      if (this.peek().type === ',') {
        this.consume();
        this.skipNewlines();
        if (this.peek().type === closeType) {
          break;
        }
        continue;
      }
      break;
    }
    if (this.keepComments) {
      props.push(...this.commentNodesBefore(this.peek()));
    }
    return props;
  }

  parseUiValue(propertyName = null) {
    const tok = this.peek();
    const isDimensionProperty = propertyName === 'Width' || propertyName === 'Height';
    if (
      isDimensionProperty &&
      tok.type === 'IDENT' &&
      (tok.value === 'fill' || tok.value === 'wrap')
    ) {
      this.consume();
      return { kind: 'number', value: tok.value === 'fill' ? '-2' : '-1' };
    }
    if (
      isDimensionProperty &&
      tok.type === 'IDENT' &&
      tok.value === 'percent' &&
      this.peek(1).type === '('
    ) {
      this.consume();
      this.consume();
      this.skipNewlines();
      const num = this.expect('NUMBER', 'percentage value');
      this.skipNewlines();
      this.expect(')');
      if (!/^\d+$/.test(num.value)) {
        this.error(num, 'percent(P) requires an integer percentage from 0 to 100');
      }
      const percentage = Number(num.value);
      if (!Number.isInteger(percentage) || percentage < 0 || percentage > 100) {
        this.error(num, 'percent(P) requires an integer percentage from 0 to 100');
      }
      return { kind: 'number', value: String(-1000 - percentage) };
    }
    if (tok.type === 'STRING') {
      this.consume();
      return { kind: 'string', value: tok.value };
    }
    if (tok.type === 'NUMBER') {
      this.consume();
      return { kind: 'number', value: tok.value };
    }
    if (tok.type === '-') {
      this.consume();
      const num = this.expect('NUMBER', 'number after "-"');
      return { kind: 'number', value: `-${num.value}` };
    }
    if (tok.type === 'COLOR') {
      this.consume();
      return { kind: 'color', hex: normalizeColorHex(tok.value) };
    }
    if (
      tok.type === 'IDENT' &&
      (tok.value === 'rgb' || tok.value === 'rgba') &&
      this.peek(1).type === '('
    ) {
      const fn = this.consume().value;
      this.consume();
      this.skipNewlines();
      const channels = [];
      while (this.peek().type !== ')') {
        let sign = '';
        if (this.peek().type === '-') {
          this.consume();
          sign = '-';
        }
        const num = this.expect('NUMBER', 'color channel number');
        channels.push(Number(sign + num.value));
        this.skipNewlines();
        if (this.peek().type === ',') {
          this.consume();
          this.skipNewlines();
          continue;
        }
        break;
      }
      this.expect(')');
      const expected = fn === 'rgba' ? 4 : 3;
      if (channels.length !== expected) {
        this.error(tok, `${fn}() expects ${expected} color channel values`);
      }
      const hex = rgbChannelsToArgbHex(channels);
      if (!hex) {
        this.error(tok, `Invalid color channels in ${fn}()`);
      }
      return { kind: 'color', hex };
    }
    if (tok.type === 'IDENT' && (tok.value === 'true' || tok.value === 'false')) {
      this.consume();
      return { kind: 'boolean', value: tok.value === 'true' };
    }
    this.error(
      tok,
      `Expected a string, number, boolean, or color literal for a property value, found ${JSON.stringify(tok.value || tok.type)}`
    );
  }

  parseComponentList() {
    const components = [];
    this.skipSeparators();
    while (this.peek().type !== '}' && !this.atEnd()) {
      if (this.keepComments) {
        components.push(...this.commentNodesBefore(this.peek()));
      }
      components.push(this.parseComponent());
      this.skipSeparators();
    }
    if (this.keepComments) {
      components.push(...this.commentNodesBefore(this.peek()));
    }
    this.expect('}', 'closing "}" for component list');
    return components;
  }

  parseComponent() {
    const typeTok = this.expect('IDENT', 'component type');
    if (typeTok.value === 'spacer') {
      const node = {
        type: '__spacer__',
        size: null,
        props: [],
        children: [],
        line: typeTok.line,
        col: typeTok.col,
      };
      if (this.peek().type === '(') {
        this.consume();
        this.skipNewlines();
        if (this.peek().type === 'NUMBER') {
          node.size = this.consume().value;
        } else if (this.peek().type === '-') {
          this.consume();
          const num = this.expect('NUMBER', 'spacer size');
          node.size = `-${num.value}`;
        }
        this.skipNewlines();
        this.expect(')');
      }
      return node;
    }
    let props = [];
    if (this.peek().type === '(') {
      this.consume();
      props = this.parsePropertyList(')');
      this.expect(')');
    }
    let children = [];
    this.skipNewlines();
    if (this.peek().type === '{') {
      this.consume();
      children = this.parseComponentList();
    }
    return {
      type: typeTok.value,
      props,
      children,
      line: typeTok.line,
      col: typeTok.col,
    };
  }

  parseBlockAfterOpen() {
    const statements = [];
    this.skipSeparators();
    while (this.peek().type !== '}' && !this.atEnd()) {
      if (this.keepComments) {
        statements.push(...this.commentNodesBefore(this.peek()));
      }
      const statement = this.parseStatement();
      this.attachTrailingComments(statement, this.tokens[this.pos - 1]);
      statements.push(statement);
      this.skipSeparators();
    }
    if (this.keepComments) {
      statements.push(...this.commentNodesBefore(this.peek()));
    }
    this.expect('}', 'closing "}" for block');
    return statements;
  }

  parseStatement() {
    const tok = this.peek();
    if (tok.type === 'IDENT') {
      switch (tok.value) {
        case 'if':
          return this.parseIf();
        case 'for':
          return this.parseFor();
          case 'while':
          return this.parseWhile();
        case 'break': {
          this.consume();
          this.expectStatementEnd();
          return { kind: 'break_stmt', line: tok.line, col: tok.col };
        }
        case 'return': {
          this.consume();
          this.skipNewlines();
          const expr = this.parseExpression();
          this.expectStatementEnd();
          return { kind: 'return', expr, line: tok.line, col: tok.col };
        }
        case 'raw_xml': {
          this.consume();
          const triple = this.expect('TRIPLE', 'raw XML triple-quoted string');
          this.expectStatementEnd();
          return { kind: 'raw_stmt', xml: triple.value, line: tok.line, col: tok.col };
        }
        case 'var':
          this.error(
            tok,
            'Local var declarations are not supported inside blocks; use "local name = expression" instead'
          );
          break;
        case 'local':
          return this.parseLocalStatement();
        default:
          break;
      }
    }
    const expr = this.parseExpression();
    if (this.peek().type === '=') {
      this.consume();
      this.skipNewlines();
      const value = this.parseExpression();
      this.expectStatementEnd();
      if (expr.kind !== 'var' && expr.kind !== 'prop') {
        this.error(tok, 'Invalid assignment target (expected a variable or Component.Property)');
      }
      return { kind: 'assign', target: expr, value, line: tok.line, col: tok.col };
    }
    this.expectStatementEnd();
    return { kind: 'expr_stmt', expr, line: tok.line, col: tok.col };
  }

  parseLocalStatement() {
    const kw = this.consume();
    const name = this.expect('IDENT', 'local variable name');
    this.skipNewlines();
    this.expect('=');
    this.skipNewlines();
    const expr = this.parseExpression();
    this.expectStatementEnd();
    return {
      kind: 'local',
      name: name.value,
      expr,
      line: kw.line,
      col: kw.col,
    };
  }

  parseIf() {
    const kw = this.consume();
    this.skipNewlines();
    const branches = [];
    const firstCond = this.parseExpression();
    this.skipNewlines();
    this.expect('{');
    const firstBody = this.parseBlockAfterOpen();
    branches.push({ cond: firstCond, body: firstBody });
    let elseBody = null;
    while (true) {
      const saved = this.pos;
      const savedCommentIndex = this.commentIndex;
      this.skipNewlines();
      const tok = this.peek();
      if (tok.type === 'IDENT' && tok.value === 'else') {
        const between = this.commentNodesBefore(tok);
        if (between.length > 0) {
          const previous = branches[branches.length - 1];
          previous.betweenComments = (previous.betweenComments || []).concat(between);
        }
        this.consume();
        this.skipNewlines();
        const next = this.peek();
        if (next.type === 'IDENT' && next.value === 'if') {
          this.consume();
          this.skipNewlines();
          const cond = this.parseExpression();
          this.skipNewlines();
          this.expect('{');
          const body = this.parseBlockAfterOpen();
          branches.push({ cond, body });
          continue;
        }
        this.expect('{');
        elseBody = this.parseBlockAfterOpen();
        break;
      }
      this.pos = saved;
      this.commentIndex = savedCommentIndex;
      break;
    }
    return { kind: 'if', branches, elseBody, line: kw.line, col: kw.col };
  }

  parseFor() {
    const kw = this.consume();
    this.skipNewlines();
    if (this.peek().type === 'IDENT' && this.peek().value === 'each') {
      this.consume();
      const itemTok = this.expect('IDENT', 'loop variable name');
      this.skipNewlines();
      if (this.peek().type === ',') {
        this.consume();
        this.skipNewlines();
        const valueTok = this.expect('IDENT', 'dictionary value variable name');
        if (valueTok.value === itemTok.value) {
          this.error(valueTok, `Duplicate loop variable name "${valueTok.value}"`);
        }
        const inTok = this.expect('IDENT', '"in"');
        if (inTok.value !== 'in') {
          this.error(inTok, 'Expected "in" in for-each loop');
        }
        this.skipNewlines();
        const dict = this.parseExpression();
        this.skipNewlines();
        this.expect('{');
        const body = this.parseBlockAfterOpen();
        return {
          kind: 'fordict',
          key: itemTok.value,
          value: valueTok.value,
          dict,
          body,
          line: kw.line,
          col: kw.col,
        };
      }
      const inTok = this.expect('IDENT', '"in"');
      if (inTok.value !== 'in') {
        this.error(inTok, 'Expected "in" in for-each loop');
      }
      this.skipNewlines();
      const list = this.parseExpression();
      this.skipNewlines();
      this.expect('{');
      const body = this.parseBlockAfterOpen();
      return {
        kind: 'foreach',
        item: itemTok.value,
        list,
        body,
        line: kw.line,
        col: kw.col,
      };
    }
    const itemTok = this.expect('IDENT', 'range loop variable name');
    const fromTok = this.expect('IDENT', '"from"');
    if (fromTok.value !== 'from') {
      this.error(fromTok, 'Expected "from" in for-range loop (use "for i from 1 to 10 step 1")');
    }
    this.skipNewlines();
    const start = this.parseExpression();
    this.skipNewlines();
    const toTok = this.expect('IDENT', '"to"');
    if (toTok.value !== 'to') {
      this.error(toTok, 'Expected "to" in for-range loop');
    }
    this.skipNewlines();
    const end = this.parseExpression();
    this.skipNewlines();
    let step = null;
    if (this.peek().type === 'IDENT' && this.peek().value === 'step') {
      this.consume();
      this.skipNewlines();
      step = this.parseExpression();
      this.skipNewlines();
    }
    this.expect('{');
    const body = this.parseBlockAfterOpen();
    return {
      kind: 'forrange',
      item: itemTok.value,
      start,
      end,
      step,
      body,
      line: kw.line,
      col: kw.col,
    };
  }

  parseWhile() {
    const kw = this.consume();
    this.skipNewlines();
    const cond = this.parseExpression();
    this.skipNewlines();
    this.expect('{');
    const body = this.parseBlockAfterOpen();
    return { kind: 'while', cond, body, line: kw.line, col: kw.col };
  }

  parseExpression() {
    return this.parseOr();
  }

  parseOr() {
    let left = this.parseAnd();
    while (true) {
      this.maybeSkipNewlinesInParens();
      const tok = this.peek();
      if (tok.type === 'IDENT' && tok.value === 'or') {
        this.consume();
        this.skipNewlines();
        const right = this.parseAnd();
        left = { kind: 'binary', op: 'or', left, right, line: tok.line, col: tok.col };
        continue;
      }
      break;
    }
    return left;
  }

  parseAnd() {
    let left = this.parseNot();
    while (true) {
      this.maybeSkipNewlinesInParens();
      const tok = this.peek();
      if (tok.type === 'IDENT' && tok.value === 'and') {
        this.consume();
        this.skipNewlines();
        const right = this.parseNot();
        left = { kind: 'binary', op: 'and', left, right, line: tok.line, col: tok.col };
        continue;
      }
      break;
    }
    return left;
  }

  parseNot() {
    const tok = this.peek();
    if (tok.type === 'IDENT' && tok.value === 'not') {
      this.consume();
      this.skipNewlines();
      const expr = this.parseNot();
      return { kind: 'unary', op: 'not', expr, line: tok.line, col: tok.col };
    }
    return this.parseComparison();
  }

  parseComparison() {
    let left = this.parseConcat();
    while (true) {
      this.maybeSkipNewlinesInParens();
      const tok = this.peek();
      if (['==', '!=', '<', '<=', '>', '>='].includes(tok.type)) {
        this.consume();
        this.skipNewlines();
        const right = this.parseConcat();
        left = { kind: 'binary', op: tok.type, left, right, line: tok.line, col: tok.col };
        continue;
      }
      break;
    }
    return left;
  }

  parseConcat() {
    let left = this.parseAdditive();
    while (true) {
      this.maybeSkipNewlinesInParens();
      const tok = this.peek();
      if (tok.type === '..') {
        this.consume();
        this.skipNewlines();
        const right = this.parseAdditive();
        left = { kind: 'binary', op: '..', left, right, line: tok.line, col: tok.col };
        continue;
      }
      break;
    }
    return left;
  }

  parseAdditive() {
    let left = this.parseMultiplicative();
    while (true) {
      this.maybeSkipNewlinesInParens();
      const tok = this.peek();
      if (tok.type === '+' || tok.type === '-') {
        this.consume();
        this.skipNewlines();
        const right = this.parseMultiplicative();
        left = { kind: 'binary', op: tok.type, left, right, line: tok.line, col: tok.col };
        continue;
      }
      break;
    }
    return left;
  }

  parseMultiplicative() {
    let left = this.parseUnary();
    while (true) {
      this.maybeSkipNewlinesInParens();
      const tok = this.peek();
      if (tok.type === '*' || tok.type === '/') {
        this.consume();
        this.skipNewlines();
        const right = this.parseUnary();
        left = { kind: 'binary', op: tok.type, left, right, line: tok.line, col: tok.col };
        continue;
      }
      break;
    }
    return left;
  }

  parseUnary() {
    const tok = this.peek();
    if (tok.type === '-') {
      this.consume();
      this.skipNewlines();
      const expr = this.parseUnary();
      return { kind: 'unary', op: '-', expr, line: tok.line, col: tok.col };
    }
    return this.parsePower();
  }

  parsePower() {
    const left = this.parsePrimary();
    this.maybeSkipNewlinesInParens();
    const tok = this.peek();
    if (tok.type === '^') {
      this.consume();
      this.skipNewlines();
      const right = this.parseUnary();
      return { kind: 'binary', op: '^', left, right, line: tok.line, col: tok.col };
    }
    return left;
  }

  parseArgs(options = {}) {
    const allowNamed = Boolean(options.allowNamed);
    this.expect('(');
    this.parenDepth++;
    this.skipNewlines();
    const args = [];
    if (this.peek().type !== ')') {
      while (true) {
        this.skipNewlines();
        const tok = this.peek();
        if (tok.type === 'IDENT' && this.peek(1).type === ':') {
          if (!allowNamed) {
            this.error(
              tok,
              'Named arguments are only supported for component method calls'
            );
          }
          this.consume();
          this.expect(':');
          this.skipNewlines();
          args.push({
            kind: 'namedArg',
            name: tok.value,
            expr: this.parseExpression(),
            line: tok.line,
            col: tok.col,
          });
        } else {
          args.push(this.parseExpression());
        }
        this.skipNewlines();
        if (this.peek().type === ',') {
          this.consume();
          this.skipNewlines();
          if (this.peek().type === ')') {
            break;
          }
          continue;
        }
        break;
      }
    }
    this.expect(')');
    this.parenDepth--;
    return args;
  }

  parsePrimary() {
    const tok = this.peek();
    if (tok.type === 'COLOR') {
      this.consume();
      return this.parsePostfix({
        kind: 'color',
        hex: normalizeColorHex(tok.value),
        line: tok.line,
        col: tok.col,
      });
    }
    if (tok.type === 'NUMBER') {
      this.consume();
      return this.parsePostfix({
        kind: 'literal',
        lit: 'number',
        value: Number(tok.value),
        raw: tok.value,
        line: tok.line,
        col: tok.col,
      });
    }
    if (tok.type === 'STRING') {
      this.consume();
      return this.parsePostfix({
        kind: 'literal',
        lit: 'string',
        value: tok.value,
        line: tok.line,
        col: tok.col,
      });
    }
    if (tok.type === '(') {
      this.consume();
      this.parenDepth++;
      this.skipNewlines();
      const expr = this.parseExpression();
      this.skipNewlines();
      this.expect(')');
      this.parenDepth--;
      return this.parsePostfix(expr);
    }
    if (tok.type === '[') {
      this.consume();
      this.parenDepth++;
      this.skipNewlines();
      const items = [];
      if (this.peek().type !== ']') {
        while (true) {
          this.skipNewlines();
          items.push(this.parseExpression());
          this.skipNewlines();
          if (this.peek().type === ',') {
            this.consume();
            this.skipNewlines();
            if (this.peek().type === ']') {
              break;
            }
            continue;
          }
          break;
        }
      }
      this.expect(']');
      this.parenDepth--;
      return this.parsePostfix({ kind: 'list', items, line: tok.line, col: tok.col });
    }
    if (tok.type === 'IDENT') {
      if (tok.value === 'let') {
        this.consume();
        const name = this.expect('IDENT', 'local variable name');
        this.skipNewlines();
        this.expect('=');
        this.skipNewlines();
        const init = this.parseExpression();
        this.skipNewlines();
        const inTok = this.expect('IDENT', '"in"');
        if (inTok.value !== 'in') {
          this.error(inTok, 'Expected "in" after let binding');
        }
        this.skipNewlines();
        const body = this.parseExpression();
        return this.parsePostfix({
          kind: 'let',
          name: name.value,
          init,
          body,
          line: tok.line,
          col: tok.col,
        });
      }
      if (tok.value === 'true' || tok.value === 'false') {
        this.consume();
        return this.parsePostfix({
          kind: 'literal',
          lit: 'boolean',
          value: tok.value === 'true',
          line: tok.line,
          col: tok.col,
        });
      }
      if (tok.value === 'raw_xml' && this.peek(1).type === 'TRIPLE') {
        this.consume();
        const triple = this.consume();
        return {
          kind: 'raw_expr',
          xml: triple.value,
          line: tok.line,
          col: tok.col,
        };
      }
      if (tok.value === 'call' && this.peek(1).type === 'IDENT') {
        this.consume();
        if (this.peek().type === 'IDENT' && this.peek().value === 'any') {
          const anyNode = this.parseAnyAtom();
          this.expect('.');
          const method = this.expect('IDENT', 'method name');
          const args = this.parseArgs({ allowNamed: true });
          return this.parsePostfix({
            kind: 'call',
            target: 'component',
            genericType: anyNode.type,
            componentExpr: anyNode.instance,
            method: method.value,
            args,
            line: tok.line,
            col: tok.col,
          });
        }
        const comp = this.expect('IDENT', 'component name');
        if (this.peek().type === '(') {
          const args = this.parseArgs();
          return this.parsePostfix({
            kind: 'call',
            target: 'proc',
            name: comp.value,
            args,
            line: tok.line,
            col: tok.col,
          });
        }
        this.expect('.');
        const method = this.expect('IDENT', 'method name');
        const args = this.parseArgs({ allowNamed: true });
        return this.parsePostfix({
          kind: 'call',
          target: 'component',
          component: comp.value,
          method: method.value,
          args,
          line: tok.line,
          col: tok.col,
        });
      }
      if (tok.value === 'any' && this.peek(1).type === 'IDENT') {
        return this.parsePostfix(this.parseAnyAtom());
      }
      if (tok.value === 'dict' && this.peek(1).type === '{') {
        return this.parsePostfix(this.parseDictLiteral());
      }
      if (tok.value === 'join' && this.peek(1).type === '(') {
        this.consume();
        const args = this.parseArgs();
        return this.parsePostfix({ kind: 'join', args, line: tok.line, col: tok.col });
      }
      this.consume();
      if (this.peek().type === '(') {
        const args = this.parseArgs();
        return this.parsePostfix({
          kind: 'call',
          target: 'proc',
          name: tok.value,
          args,
          line: tok.line,
          col: tok.col,
        });
      }
      return this.parsePostfix({
        kind: 'var',
        name: tok.value,
        line: tok.line,
        col: tok.col,
      });
    }
    this.error(tok, `Unexpected token ${JSON.stringify(tok.value || tok.type)} in expression`);
  }

  parseAnyAtom() {
    const kw = this.consume();
    if (kw.value !== 'any') {
      this.error(kw, 'Expected "any"');
    }
    const typeTok = this.expect('IDENT', 'component type after "any"');
    this.expect('(', 'component instance in parentheses after "any <ComponentType>"');
    this.parenDepth++;
    this.skipNewlines();
    const instance = this.parseExpression();
    this.skipNewlines();
    this.expect(')');
    this.parenDepth--;
    return {
      kind: 'anyComponent',
      type: typeTok.value,
      instance,
      line: kw.line,
      col: kw.col,
    };
  }

  parseDictLiteral() {
    const kw = this.consume();
    this.expect('{');
    this.parenDepth++;
    this.skipNewlines();
    const entries = [];
    if (this.peek().type !== '}') {
      while (true) {
        this.skipNewlines();
        const key = this.parseExpression();
        this.skipNewlines();
        this.expect(':');
        this.skipNewlines();
        const value = this.parseExpression();
        entries.push({ key, value });
        this.skipNewlines();
        if (this.peek().type === ',') {
          this.consume();
          this.skipNewlines();
          if (this.peek().type === '}') {
            break;
          }
          continue;
        }
        break;
      }
    }
    this.expect('}');
    this.parenDepth--;
    return { kind: 'dict', entries, line: kw.line, col: kw.col };
  }

  parsePostfix(expr) {
    let current = expr;
    while (true) {
      if (this.peek().type === '[') {
        const tok = this.consume();
        this.parenDepth++;
        this.skipNewlines();
        const index = this.parseExpression();
        this.skipNewlines();
        this.expect(']');
        this.parenDepth--;
        current = {
          kind: 'index',
          target: current,
          index,
          line: tok.line,
          col: tok.col,
        };
        continue;
      }
      if (this.peek().type === '.') {
        const dot = this.consume();
        const member = this.expect('IDENT', 'property or method name');
        const isCall = this.peek().type === '(';
        const args = isCall ? this.parseArgs({ allowNamed: true }) : null;
        if (current.kind === 'anyComponent') {
          if (isCall) {
            current = {
              kind: 'call',
              target: 'component',
              genericType: current.type,
              componentExpr: current.instance,
              method: member.value,
              args,
              line: dot.line,
              col: dot.col,
            };
          } else {
            current = {
              kind: 'prop',
              genericType: current.type,
              componentExpr: current.instance,
              property: member.value,
              line: dot.line,
              col: dot.col,
            };
          }
          continue;
        }
        if (current.kind === 'var') {
          if (isCall) {
            current = {
              kind: 'call',
              target: 'component',
              component: current.name,
              method: member.value,
              args,
              line: dot.line,
              col: dot.col,
            };
          } else {
            current = {
              kind: 'prop',
              component: current.name,
              property: member.value,
              line: dot.line,
              col: dot.col,
            };
          }
          continue;
        }
        if (isCall) {
          current = {
            kind: 'memberCall',
            object: current,
            member: member.value,
            args,
            line: dot.line,
            col: dot.col,
          };
        } else {
          current = {
            kind: 'member',
            object: current,
            member: member.value,
            line: dot.line,
            col: dot.col,
          };
        }
        continue;
      }
      break;
    }
    return current;
  }
}

function parseModuleSource(source, label, options = {}) {
  const tokens = tokenize(source, label, {
    collectComments: Boolean(options.keepComments),
  });
  const parser = new Parser(tokens, label, options);
  const ast = parser.parseProgram();
  Object.defineProperty(ast, 'sourceLines', {
    value: String(source == null ? '' : source).split(/\r?\n/),
    enumerable: false,
  });
  return ast;
}

module.exports = {
  Parser,
  parseModuleSource,
};
