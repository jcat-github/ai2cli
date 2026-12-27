'use strict';

// Canonical formatter for the modular .ai2 DSL. The formatter prints the
// parser AST rather than rewriting raw tokens so layout is deterministic and
// formatting never changes compiled block behavior.

const fs = require('fs');
const path = require('path');
const { DslError } = require('./shared');
const { parseModuleSource } = require('./parser');

const INDENT = '  ';
const LINE_WIDTH = 100;

const PRECEDENCE = {
  let: 0,
  or: 1,
  and: 2,
  not: 3,
  comparison: 4,
  concat: 5,
  additive: 6,
  multiplicative: 7,
  unary: 8,
  power: 9,
  raw: 9.5,
  postfix: 10,
  primary: 11,
};

function isComment(node) {
  return Boolean(node && node.kind === 'comment');
}

function quote(value) {
  return JSON.stringify(String(value));
}

function tripleQuote(value) {
  const text = String(value);
  if (!text.includes('"""')) {
    return `"""${text}"""`;
  }
  if (!text.includes("'''")) {
    return `'''${text}'''`;
  }
  throw new DslError('raw_xml content contains both triple-quote delimiters');
}

function commentText(node, level) {
  const pad = INDENT.repeat(level);
  if (node.commentKind !== 'block') {
    return pad + node.text.trim();
  }
  return node.text
    .split(/\r?\n/)
    .map((line, index) => {
      const trimmed = line.trim();
      if (index === 0) {
        return pad + trimmed;
      }
      return trimmed ? pad + trimmed : '';
    })
    .join('\n');
}

function appendTrailingComments(text, comments, level) {
  let result = text;
  for (const comment of comments || []) {
    const rendered = commentText(comment, level);
    if (rendered.includes('\n')) {
      result += `\n${rendered}`;
    } else {
      result += ` ${rendered.trim()}`;
    }
  }
  return result;
}

class Formatter {
  formatModule(ast) {
    const order = this.moduleOrder(ast);
    const entries = [];
    let pendingComments = [];
    for (const item of order) {
      if (item.kind === 'comment') {
        pendingComments.push(item.node);
        continue;
      }
      entries.push({ ...item, comments: pendingComments });
      pendingComments = [];
    }
    if (pendingComments.length > 0) {
      entries.push({ kind: 'comments', node: null, comments: pendingComments });
    }

    const blocks = entries.map((entry) => {
      const comments = entry.comments.map((comment) => commentText(comment, 0));
      let body;
      if (entry.kind === 'comments') {
        body = '';
      } else if (entry.kind === 'import') {
        body = `import ${quote(entry.node.path)}`;
      } else if (entry.kind === 'screen') {
        body = this.formatScreen(entry.node, 0);
      } else {
        body = this.formatDeclaration(entry.node, 0);
      }
      if (entry.node && Array.isArray(entry.node.trailingComments)) {
        body = appendTrailingComments(body, entry.node.trailingComments, 0);
      }
      return [...comments, body].filter((line) => line !== '').join('\n');
    });

    let output = '';
    for (let index = 0; index < blocks.length; index++) {
      if (index > 0) {
        const previous = entries[index - 1];
        const current = entries[index];
        const compact =
          previous.kind === 'import' &&
          current.kind === 'import' &&
          previous.comments.length === 0 &&
          current.comments.length === 0;
        output += compact ? '\n' : '\n\n';
      }
      output += blocks[index];
    }
    return output;
  }

  moduleOrder(ast) {
    if (Array.isArray(ast.order)) {
      return ast.order;
    }
    const order = [];
    for (const node of ast.imports || []) {
      order.push({ kind: 'import', node });
    }
    if (ast.screen) {
      order.push({ kind: 'screen', node: ast.screen });
    }
    for (const node of ast.decls || []) {
      order.push({ kind: 'decl', node });
    }
    return order;
  }

  formatDeclaration(node, level) {
    switch (node.kind) {
      case 'global': {
        const type = node.typeAnnotation ? `: ${node.typeAnnotation}` : '';
        return `${INDENT.repeat(level)}var ${node.name}${type} = ${this.formatExpr(node.expr)}`;
      }
      case 'proc':
        return this.formatProcedure(node, level);
      case 'event':
        return this.formatEvent(node, level);
      case 'raw_top':
        return `${INDENT.repeat(level)}raw_xml ${tripleQuote(node.xml)}`;
      case 'comment':
        return commentText(node, level);
      default:
        throw new DslError(`Formatter does not support declaration kind "${node.kind}"`);
    }
  }

  formatProcedure(node, level) {
    const pad = INDENT.repeat(level);
    const params = (node.params || []).map((name, index) => {
      const type = node.paramTypes && node.paramTypes[index];
      return type ? `${name}: ${type}` : name;
    });
    const signature = `to ${node.name}(${params.join(', ')})`;
    if (node.arrowExpr) {
      // `-> dict{...}` is parsed as a return-type annotation followed by a
      // block body; parenthesize a dict literal used as the arrow expression.
      const arrow = node.arrowExpr;
      const arrowText =
        arrow.kind === 'dict' ? `(${this.formatExpr(arrow)})` : this.formatExpr(arrow);
      if (node.returnType) {
        return `${pad}${signature} -> ${node.returnType} => ${arrowText}`;
      }
      return `${pad}${signature} -> ${arrowText}`;
    }
    const returnType = node.returnType ? ` -> ${node.returnType}` : '';
    return this.formatBlock(`${pad}${signature}${returnType}`, node.body || [], level);
  }

  formatEvent(node, level) {
    const pad = INDENT.repeat(level);
    const target = node.generic
      ? `any ${node.componentType}.${node.event}`
      : `${node.component}.${node.event}`;
    const params = node.params === null || node.params === undefined
      ? ''
      : `(${node.params.join(', ')})`;
    return this.formatBlock(`${pad}when ${target}${params}`, node.body || [], level);
  }

  formatBlock(header, statements, level) {
    const pad = INDENT.repeat(level);
    const body = this.formatStatementList(statements, level + 1);
    if (!body) {
      return `${header} {\n${pad}}`;
    }
    return `${header} {\n${body}\n${pad}}`;
  }

  formatScreen(node, level) {
    const pad = INDENT.repeat(level);
    const props = node.props || [];
    let output = `${pad}screen ${node.name}`;
    if (props.length === 0) {
      output += '()';
    } else {
      output += `(\n${this.formatPropertyList(props, level + 1)}\n${pad})`;
    }
    const components = this.formatComponentList(node.components || [], level + 1);
    if (!components) {
      return `${output} {\n${pad}}`;
    }
    return `${output} {\n${components}\n${pad}}`;
  }

  formatPropertyList(props, level) {
    const propNodes = props.filter((node) => !isComment(node));
    let propIndex = 0;
    const lines = [];
    for (const node of props) {
      if (isComment(node)) {
        lines.push(commentText(node, level));
        continue;
      }
      propIndex++;
      const comma = propIndex < propNodes.length ? ',' : '';
      lines.push(
        `${INDENT.repeat(level)}${node.key}: ${this.formatUiValue(node.value)}${comma}`
      );
    }
    return lines.join('\n');
  }

  formatUiValue(node) {
    switch (node.kind) {
      case 'string':
        return quote(node.value);
      case 'number':
        return String(node.value);
      case 'boolean':
        return node.value ? 'true' : 'false';
      case 'color':
        return `#${node.hex}`;
      default:
        throw new DslError(`Formatter does not support UI value kind "${node.kind}"`);
    }
  }

  formatComponentList(components, level) {
    const lines = [];
    for (const component of components) {
      if (isComment(component)) {
        lines.push(commentText(component, level));
      } else {
        lines.push(this.formatComponent(component, level));
      }
    }
    return lines.join('\n');
  }

  formatComponent(node, level) {
    const pad = INDENT.repeat(level);
    if (node.type === '__spacer__') {
      return `${pad}spacer(${node.size === null ? '' : node.size})`;
    }
    const props = node.props || [];
    const propNodes = props.filter((item) => !isComment(item));
    const children = node.children || [];
    const hasComments = props.some(isComment) || children.some(isComment);
    const renderedProps = propNodes.map(
      (prop) => `${prop.key}: ${this.formatUiValue(prop.value)}`
    );
    const singleLine = `${node.type}(${renderedProps.join(', ')})`;
    const inline =
      children.length === 0 &&
      !hasComments &&
      propNodes.length <= 4 &&
      pad.length + singleLine.length <= LINE_WIDTH;

    if (inline) {
      return pad + singleLine;
    }

    const lines = [];
    if (props.length === 0) {
      lines.push(`${pad}${node.type}()`);
    } else {
      lines.push(`${pad}${node.type}(`);
      let propIndex = 0;
      for (const prop of props) {
        if (isComment(prop)) {
          lines.push(commentText(prop, level + 1));
          continue;
        }
        propIndex++;
        const comma = propIndex < propNodes.length ? ',' : '';
        lines.push(
          `${INDENT.repeat(level + 1)}${prop.key}: ` +
            `${this.formatUiValue(prop.value)}${comma}`
        );
      }
      lines.push(`${pad})`);
    }

    if (children.length === 0) {
      return lines.join('\n');
    }
    lines[lines.length - 1] += ' {';
    const childText = this.formatComponentList(children, level + 1);
    if (childText) {
      lines.push(childText);
    }
    lines.push(`${pad}}`);
    return lines.join('\n');
  }

  formatStatementList(statements, level) {
    const lines = [];
    for (const statement of statements) {
      if (isComment(statement)) {
        lines.push(commentText(statement, level));
      } else {
        let text = this.formatStatement(statement, level);
        if (Array.isArray(statement.trailingComments)) {
          text = appendTrailingComments(text, statement.trailingComments, level);
        }
        lines.push(text);
      }
    }
    return lines.join('\n');
  }

  formatStatement(node, level) {
    const pad = INDENT.repeat(level);
    switch (node.kind) {
      case 'comment':
        return commentText(node, level);
      case 'global':
      case 'proc':
      case 'event':
      case 'raw_top':
        return this.formatDeclaration(node, level);
      case 'local':
        return `${pad}local ${node.name} = ${this.formatExpr(node.expr)}`;
      case 'assign':
        return `${pad}${this.formatExpr(node.target)} = ${this.formatExpr(node.value)}`;
      case 'return':
        return `${pad}return ${this.formatExpr(node.expr)}`;
      case 'break_stmt':
        return `${pad}break`;
      case 'raw_stmt':
        return `${pad}raw_xml ${tripleQuote(node.xml)}`;
      case 'expr_stmt':
        return `${pad}${this.formatExpr(node.expr)}`;
      case 'if':
        return this.formatIf(node, level);
      case 'while':
        return this.formatBlock(`${pad}while ${this.formatExpr(node.cond)}`, node.body || [], level);
      case 'foreach':
        return this.formatBlock(
          `${pad}for each ${node.item} in ${this.formatExpr(node.list)}`,
          node.body || [],
          level
        );
      case 'fordict':
        return this.formatBlock(
          `${pad}for each ${node.key}, ${node.value} in ${this.formatExpr(node.dict)}`,
          node.body || [],
          level
        );
      case 'forrange': {
        const step = node.step ? ` step ${this.formatExpr(node.step)}` : '';
        return this.formatBlock(
          `${pad}for ${node.item} from ${this.formatExpr(node.start)} ` +
            `to ${this.formatExpr(node.end)}${step}`,
          node.body || [],
          level
        );
      }
      default:
        throw new DslError(`Formatter does not support statement kind "${node.kind}"`);
    }
  }

  formatIf(node, level) {
    const pad = INDENT.repeat(level);
    const branches = node.branches || [];
    if (branches.length === 0) {
      return `${pad}if false {\n${pad}}`;
    }
    const renderBody = (body) => {
      const text = this.formatStatementList(body || [], level + 1);
      return text ? `${text}\n` : '';
    };
    let output = `${pad}if ${this.formatExpr(branches[0].cond)} {\n`;
    output += renderBody(branches[0].body);
    for (let index = 1; index < branches.length; index++) {
      const previous = branches[index - 1];
      output += `${pad}}`;
      const between = previous.betweenComments || [];
      if (between.length > 0) {
        output +=
          `\n${between.map((comment) => commentText(comment, level)).join('\n')}` +
          `\n${pad}else if ${this.formatExpr(branches[index].cond)} {\n`;
      } else {
        output += ` else if ${this.formatExpr(branches[index].cond)} {\n`;
      }
      output += renderBody(branches[index].body);
    }
    const last = branches[branches.length - 1];
    if (node.elseBody) {
      output += `${pad}}`;
      const between = last.betweenComments || [];
      if (between.length > 0) {
        output +=
          `\n${between.map((comment) => commentText(comment, level)).join('\n')}` +
          `\n${pad}else {\n`;
      } else {
        output += ' else {\n';
      }
      output += renderBody(node.elseBody);
    }
    output += `${pad}}`;
    return output;
  }

  formatExpr(node, minPrecedence = 0) {
    const info = this.exprInfo(node);
    if (info.precedence < minPrecedence) {
      return `(${info.text})`;
    }
    return info.text;
  }

  exprInfo(node) {
    switch (node.kind) {
      case 'literal':
        if (node.lit === 'string') {
          return { text: quote(node.value), precedence: PRECEDENCE.primary };
        }
        if (node.lit === 'boolean') {
          return { text: node.value ? 'true' : 'false', precedence: PRECEDENCE.primary };
        }
        return {
          text: node.raw !== undefined ? String(node.raw) : String(node.value),
          precedence: PRECEDENCE.primary,
        };
      case 'var':
        return { text: node.name, precedence: PRECEDENCE.primary };
      case 'color':
        return { text: `#${node.hex}`, precedence: PRECEDENCE.primary };
      case 'raw_expr':
        return { text: `raw_xml ${tripleQuote(node.xml)}`, precedence: PRECEDENCE.raw };
      case 'list':
        return {
          text: `[${(node.items || []).map((item) => this.formatExpr(item)).join(', ')}]`,
          precedence: PRECEDENCE.primary,
        };
      case 'dict':
        return {
          text:
            'dict{' +
            (node.entries || [])
              .map((entry) => `${this.formatExpr(entry.key)}: ${this.formatExpr(entry.value)}`)
              .join(', ') +
            '}',
          precedence: PRECEDENCE.primary,
        };
      case 'let':
        return {
          text:
            `let ${node.name} = ${this.formatExpr(node.init)} in ` +
            this.formatExpr(node.body),
          precedence: PRECEDENCE.let,
        };
      case 'unary': {
        const precedence =
          node.op === 'not' ? PRECEDENCE.not : PRECEDENCE.unary;
        const operator = node.op === 'not' ? 'not ' : node.op;
        return {
          text: `${operator}${this.formatExpr(node.expr, precedence)}`,
          precedence,
        };
      }
      case 'binary': {
        const precedence = this.binaryPrecedence(node.op);
        const rightAssociative = node.op === '^';
        const left = this.formatExpr(
          node.left,
          rightAssociative ? precedence + 1 : precedence
        );
        const right = this.formatExpr(
          node.right,
          rightAssociative ? precedence : precedence + 1
        );
        return {
          text: `${left} ${node.op} ${right}`,
          precedence,
        };
      }
      case 'call':
        return {
          text: this.formatCall(node),
          precedence: PRECEDENCE.postfix,
        };
      case 'join':
        return {
          text: `join(${(node.args || []).map((arg) => this.formatExpr(arg)).join(', ')})`,
          precedence: PRECEDENCE.postfix,
        };
      case 'prop': {
        if (node.genericType) {
          return {
            text:
              `any ${node.genericType}(${this.formatExpr(node.componentExpr)})` +
              `.${node.property}`,
            precedence: PRECEDENCE.postfix,
          };
        }
        return {
          text: `${node.component}.${node.property}`,
          precedence: PRECEDENCE.postfix,
        };
      }
      case 'member':
        return {
          text:
            `${this.formatExpr(node.object, PRECEDENCE.postfix)}.${node.member}`,
          precedence: PRECEDENCE.postfix,
        };
      case 'memberCall':
        return {
          text:
            `${this.formatExpr(node.object, PRECEDENCE.postfix)}.${node.member}` +
            `(${this.formatArgs(node.args || [])})`,
          precedence: PRECEDENCE.postfix,
        };
      case 'index':
        return {
          text:
            `${this.formatExpr(node.target, PRECEDENCE.postfix)}` +
            `[${this.formatExpr(node.index)}]`,
          precedence: PRECEDENCE.postfix,
        };
      case 'anyComponent':
        return {
          text: `any ${node.type}(${this.formatExpr(node.instance)})`,
          precedence: PRECEDENCE.postfix,
        };
      default:
        throw new DslError(`Formatter does not support expression kind "${node.kind}"`);
    }
  }

  formatArgs(args) {
    return args
      .map((arg) => {
        if (arg.kind === 'namedArg') {
          return `${arg.name}: ${this.formatExpr(arg.expr)}`;
        }
        return this.formatExpr(arg);
      })
      .join(', ');
  }

  formatCall(node) {
    if (node.target === 'proc') {
      return `${node.name}(${this.formatArgs(node.args || [])})`;
    }
    if (node.genericType) {
      return (
        `call any ${node.genericType}(${this.formatExpr(node.componentExpr)})` +
        `.${node.method}(${this.formatArgs(node.args || [])})`
      );
    }
    return `call ${node.component}.${node.method}(${this.formatArgs(node.args || [])})`;
  }

  binaryPrecedence(op) {
    if (op === 'or') return PRECEDENCE.or;
    if (op === 'and') return PRECEDENCE.and;
    if (['==', '!=', '<', '<=', '>', '>='].includes(op)) {
      return PRECEDENCE.comparison;
    }
    if (op === '..') return PRECEDENCE.concat;
    if (op === '+' || op === '-') return PRECEDENCE.additive;
    if (op === '*' || op === '/') return PRECEDENCE.multiplicative;
    if (op === '^') return PRECEDENCE.power;
    throw new DslError(`Formatter does not support binary operator "${op}"`);
  }
}

function formatSource(source, label = '<input>') {
  const ast = parseModuleSource(source, label, { keepComments: true });
  const formatted = new Formatter().formatModule(ast);
  return formatted ? `${formatted}\n` : '';
}

function formatFile(file) {
  const source = fs.readFileSync(file, 'utf8');
  const formatted = formatSource(source, file);
  return { file, formatted, changed: formatted !== source };
}

function formatTarget(targetArg, options = {}) {
  if (!targetArg) {
    throw new DslError('fmt requires a project directory or .ai2 file');
  }
  const abs = path.resolve(targetArg);
  let stat;
  try {
    stat = fs.lstatSync(abs);
  } catch (_) {
    throw new DslError(`Target not found: ${targetArg}`);
  }
  if (stat.isSymbolicLink()) {
    throw new DslError(`Target must not be a symlink: ${targetArg}`);
  }
  let files;
  if (stat.isDirectory()) {
    const { resolveProject } = require('../scaffold');
    const project = resolveProject(abs);
    const { listAi2Files } = require('./index');
    files = listAi2Files(project.sourceDir);
    if (files.length === 0) {
      throw new DslError(`No .ai2 files found under ${project.sourceDir}`);
    }
  } else if (stat.isFile() && /\.ai2$/i.test(abs)) {
    files = [abs];
  } else {
    throw new DslError(`fmt expects a project directory or .ai2 file: ${targetArg}`);
  }

  const results = files.map((file) => formatFile(file));
  if (!options.check) {
    for (const result of results) {
      if (result.changed) {
        fs.writeFileSync(result.file, result.formatted, 'utf8');
      }
    }
  }
  return {
    target: targetArg,
    check: Boolean(options.check),
    files: results.map((result) => ({
      file: result.file,
      changed: result.changed,
    })),
  };
}

module.exports = {
  Formatter,
  formatSource,
  formatFile,
  formatTarget,
};
