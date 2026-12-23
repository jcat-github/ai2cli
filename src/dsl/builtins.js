'use strict';

// Built-in and dictionary block emission. The emitters are created with an
// emission context from bky-emitter so they can call back into expression and
// block construction without introducing a circular module dependency.

const { IDENT_RE, suggestionSuffix } = require('./shared');

  const MATH_SINGLE_OPS = {
    sqrt: 'ROOT',
    abs: 'ABS',
    round: 'ROUND',
    floor: 'FLOOR',
    ceil: 'CEILING',
    ceiling: 'CEILING',
    ln: 'LN',
    log: 'LN',
    exp: 'EXP',
  };
  const MATH_TRIG_OPS = {
    sin: 'SIN',
    cos: 'COS',
    tan: 'TAN',
    asin: 'ASIN',
    acos: 'ACOS',
    atan: 'ATAN',
  };
  const TEXT_CASE_OPS = {
    upcase: 'UPCASE',
    downcase: 'DOWNCASE',
    titlecase: 'TITLECASE',
  };
  const DICT_VALUE_METHODS = new Set(['get', 'keys', 'values', 'hasKey', 'size', 'copy']);
  const DICT_STATEMENT_METHODS = new Set(['set', 'remove']);
  const BUILTIN_ALIASES = new Map([
    ['randomItem', 'pickRandom'],
    ['indexInList', 'positionIn'],
    ['sort', 'sortList'],
    ['slice', 'sliceList'],
    ['pairsToDict', 'alistToDict'],
    ['mergeDicts', 'combineDicts'],
    ['listMap', 'mapList'],
    ['listFilter', 'filterList'],
    ['listReduce', 'reduceList'],
    ['numberRadix', 'numberFromRadix'],
    ['everyComponent', 'allComponents'],
    ['procedureReference', 'procedureRef'],
  ]);
  const STATEMENT_ONLY_BUILTINS = new Set([
    'openScreen',
    'openScreenWithValue',
    'closeScreen',
    'closeScreenWithValue',
    'closeScreenWithPlainText',
    'closeApplication',
    'addItems',
    'replaceItem',
    'removeItem',
    'insertItem',
    'appendList',
    'randomSetSeed',
    'combineDicts',
    'mergeDicts',
    'recursiveSet',
    'runAfterPeriod',
    'runInBackground',
  ]);
  const BUILTIN_VALUE_NAMES = new Set([
    ...Object.keys(MATH_SINGLE_OPS),
    ...Object.keys(MATH_TRIG_OPS),
    ...Object.keys(TEXT_CASE_OPS),
    'rgb',
    'rgba',
    'getStartValue',
    'getPlainStartText',
    'atan2',
    'min',
    'max',
    'modulo',
    'remainder',
    'quotient',
    'randomInt',
    'randomFloat',
    'formatDecimal',
    'isNumber',
    'split',
    'splitAtFirst',
    'splitAtAny',
    'splitAtFirstOfAny',
    'splitAtSpaces',
    'contains',
    'containsAny',
    'containsAll',
    'startsAt',
    'replaceAll',
    'segment',
    'trim',
    'length',
    'textLength',
    'listLength',
    'isEmpty',
    'textIsEmpty',
    'listIsEmpty',
    'isString',
    'reverse',
    'isInList',
    'copyList',
    'listToCsvRow',
    'toCsvRow',
    'listToCsvTable',
    'toCsvTable',
    'listFromCsvRow',
    'fromCsvRow',
    'listFromCsvTable',
    'fromCsvTable',
    'pickRandom',
    'randomItem',
    'positionIn',
    'indexInList',
    'isList',
    'sortList',
    'sort',
    'butFirst',
    'butLast',
    'sliceList',
    'slice',
    'lookupInPairs',
    'joinWithSeparator',
    'mapList',
    'listMap',
    'filterList',
    'listFilter',
    'reduceList',
    'listReduce',
    'sortListBy',
    'sortListKey',
    'minListBy',
    'maxListBy',
    'alistToDict',
    'pairsToDict',
    'dictToAlist',
    'isDict',
    'recursiveLookup',
    'walkTree',
    'walkAll',
    'multilineText',
    'replaceMappings',
    'obfuscatedText',
    'bitAnd',
    'bitOr',
    'bitXor',
    'radiansToDegrees',
    'degreesToRadians',
    'decToHex',
    'hexToDec',
    'decToBin',
    'binToDec',
    'numberFromRadix',
    'numberRadix',
    'modeOfList',
    'average',
    'geometricMean',
    'standardDeviation',
    'standardError',
    'splitColor',
    'choose',
    'allComponents',
    'everyComponent',
    'procedureRef',
    'procedureReference',
  ]);
  const BUILTIN_NAMES = new Set([...BUILTIN_VALUE_NAMES, ...STATEMENT_ONLY_BUILTINS]);

function createBuiltins(deps) {
  const {
    makeBlock,
    emitExpr,
    inferType,
    checkArity,
    err,
    guardOneBasedIndex,
    makeColorMakeColorBlock,
    textBlock,
    wrapEvalButIgnore,
    registry,
    procMap,
  } = deps;

  const NUMERIC_TEXT_RE = /^[+-]?(?:(?:\d+(?:\.\d*)?)|(?:\.\d+))(?:[eE][+-]?\d+)?$/;
  const RADIX_MODES = ['DEC', 'BIN', 'OCT', 'HEX'];
  const IS_NUMBER_MODES = ['NUMBER', 'BASE10', 'HEXADECIMAL', 'BINARY'];
  const REPLACE_MAPPINGS_MODES = ['LONGEST_STRING_FIRST', 'DICTIONARY_ORDER'];

  function requireLiteralString(name, arg, node, description, options = {}) {
    const target = arg || node;
    if (!arg || arg.kind !== 'literal' || arg.lit !== 'string') {
      const extra = options.extraMessage ? ` (${options.extraMessage})` : '';
      err(target, `Builtin "${name}" requires ${description} to be a string literal${extra}`);
    }
    const value = arg.value;
    if (options.nonEmpty && value === '') {
      err(arg, `Builtin "${name}" requires ${description} to be non-empty`);
    }
    if (options.identifier && !IDENT_RE.test(value)) {
      err(
        arg,
        `Builtin "${name}" requires ${description} to be a valid variable name, got ${JSON.stringify(value)}`
      );
    }
    return value;
  }

  function requireMode(name, arg, node, allowed, description) {
    const value = requireLiteralString(name, arg, node, description);
    if (!allowed.includes(value)) {
      err(
        arg,
        `Builtin "${name}" has invalid ${description} ${JSON.stringify(value)} (expected ${allowed.join(', ')})`
      );
    }
    return value;
  }

  function literalNumberRaw(arg) {
    if (arg && arg.kind === 'literal' && arg.lit === 'number') {
      return String(arg.raw);
    }
    if (arg && arg.kind === 'unary' && arg.op === '-' && arg.expr && arg.expr.kind === 'literal' && arg.expr.lit === 'number') {
      return `-${arg.expr.raw}`;
    }
    return null;
  }

  function literalTruthy(arg) {
    if (!arg || arg.kind !== 'literal') {
      const raw = literalNumberRaw(arg);
      if (raw !== null) {
        return Number(raw) !== 0;
      }
      return null;
    }
    if (arg.lit === 'boolean') return arg.value === true;
    if (arg.lit === 'number') return Number(arg.raw) !== 0;
    if (arg.lit === 'string') return arg.value !== '';
    return null;
  }

  function localScope(entries) {
    return new Map(entries.map(([name, type]) => [name, { ref: name, type: type || 'any' }]));
  }

  function requireVariableName(name, arg, node, description) {
    return requireLiteralString(name, arg, node, description, {
      identifier: true,
      nonEmpty: true,
    });
  }

  function emitBuiltinValue(name, args, node, scopes) {
    const argBlock = (index) => emitExpr(args[index], scopes);
    const arity = (expected) => checkArity(expected, args.length, `Builtin "${name}"`, node);
    const canonical = BUILTIN_ALIASES.get(name) || name;

    if (STATEMENT_ONLY_BUILTINS.has(name) || STATEMENT_ONLY_BUILTINS.has(canonical)) {
      err(node, `Builtin "${name}" is a statement and cannot be used as an expression`);
    }
    if (Object.prototype.hasOwnProperty.call(MATH_SINGLE_OPS, name)) {
      arity(1);
      return makeBlock(
        'math_single',
        [{ name: 'OP', value: MATH_SINGLE_OPS[name] }],
        [{ name: 'NUM', block: argBlock(0) }]
      );
    }
    if (Object.prototype.hasOwnProperty.call(MATH_TRIG_OPS, name)) {
      arity(1);
      return makeBlock(
        'math_trig',
        [{ name: 'OP', value: MATH_TRIG_OPS[name] }],
        [{ name: 'NUM', block: argBlock(0) }]
      );
    }
    if (Object.prototype.hasOwnProperty.call(TEXT_CASE_OPS, name)) {
      arity(1);
      return makeBlock(
        'text_changeCase',
        [{ name: 'OP', value: TEXT_CASE_OPS[name] }],
        [{ name: 'TEXT', block: argBlock(0) }]
      );
    }
    if (name === 'rgb' || name === 'rgba') {
      const expected = name === 'rgba' ? 4 : 3;
      arity(expected);
      return makeColorMakeColorBlock(args.map((arg) => emitExpr(arg, scopes)));
    }
    switch (canonical) {
      case 'getStartValue':
        arity(0);
        return makeBlock('controls_getStartValue');
      case 'getPlainStartText':
        arity(0);
        return makeBlock('controls_getPlainStartText');
      case 'atan2':
        arity(2);
        return makeBlock('math_atan2', [], [
          { name: 'Y', block: argBlock(0) },
          { name: 'X', block: argBlock(1) },
        ]);
      case 'min':
      case 'max': {
        if (args.length < 1) {
          err(node, `Builtin "${name}" expects at least 1 argument`);
        }
        let listBlock;
        if (args.length === 1 && inferType(args[0], scopes) === 'list') {
          listBlock = argBlock(0);
        } else {
          const blocks = args.map((arg) => emitExpr(arg, scopes));
          listBlock = makeBlock(
            'lists_create_with',
            [],
            blocks.map((block, index) => ({ name: `ADD${index}`, block })),
            { items: String(blocks.length) }
          );
        }
        return makeBlock(
          'math_on_list2',
          [{ name: 'OP', value: name.toUpperCase() }],
          [{ name: 'LIST', block: listBlock }]
        );
      }
      case 'modulo':
      case 'remainder':
      case 'quotient':
        arity(2);
        return makeBlock(
          'math_divide',
          [{ name: 'OP', value: name.toUpperCase() }],
          [
            { name: 'DIVIDEND', block: argBlock(0) },
            { name: 'DIVISOR', block: argBlock(1) },
          ]
        );
      case 'randomInt':
        arity(2);
        return makeBlock('math_random_int', [], [
          { name: 'FROM', block: argBlock(0) },
          { name: 'TO', block: argBlock(1) },
        ]);
      case 'randomFloat':
        arity(0);
        return makeBlock('math_random_float');
      case 'formatDecimal':
        arity(2);
        return makeBlock('math_format_as_decimal', [], [
          { name: 'NUM', block: argBlock(0) },
          { name: 'PLACES', block: argBlock(1) },
        ]);
      case 'isNumber': {
        if (args.length < 1 || args.length > 2) {
          checkArity(1, args.length, `Builtin "${name}" (or 2 with a mode)`, node);
        }
        const mode =
          args.length === 2
            ? requireMode(name, args[1], node, IS_NUMBER_MODES, 'mode')
            : 'NUMBER';
        return makeBlock(
          'math_is_a_number',
          [{ name: 'OP', value: mode }],
          [{ name: 'NUM', block: argBlock(0) }]
        );
      }
      case 'split':
      case 'splitAtFirst':
      case 'splitAtAny':
      case 'splitAtFirstOfAny': {
        arity(2);
        const modeMap = {
          split: 'SPLIT',
          splitAtFirst: 'SPLITATFIRST',
          splitAtAny: 'SPLITATANY',
          splitAtFirstOfAny: 'SPLITATFIRSTOFANY',
        };
        const mode = modeMap[name];
        return makeBlock(
          'text_split',
          [{ name: 'OP', value: mode }],
          [
            { name: 'TEXT', block: argBlock(0) },
            { name: 'AT', block: argBlock(1) },
          ],
          { mode }
        );
      }
      case 'splitAtSpaces':
        arity(1);
        return makeBlock('text_split_at_spaces', [], [{ name: 'TEXT', block: argBlock(0) }]);
      case 'contains':
      case 'containsAny':
      case 'containsAll': {
        arity(2);
        const modeMap = {
          contains: 'CONTAINS',
          containsAny: 'CONTAINS_ANY',
          containsAll: 'CONTAINS_ALL',
        };
        const mode = modeMap[name];
        return makeBlock(
          'text_contains',
          [{ name: 'OP', value: mode }],
          [
            { name: 'TEXT', block: argBlock(0) },
            { name: 'PIECE', block: argBlock(1) },
          ],
          { mode }
        );
      }
      case 'startsAt':
        arity(2);
        return makeBlock('text_starts_at', [], [
          { name: 'TEXT', block: argBlock(0) },
          { name: 'PIECE', block: argBlock(1) },
        ]);
      case 'replaceAll':
        arity(3);
        return makeBlock('text_replace_all', [], [
          { name: 'TEXT', block: argBlock(0) },
          { name: 'SEGMENT', block: argBlock(1) },
          { name: 'REPLACEMENT', block: argBlock(2) },
        ]);
      case 'segment':
        arity(3);
        guardOneBasedIndex(args[1], 'Text segment start');
        return makeBlock('text_segment', [], [
          { name: 'TEXT', block: argBlock(0) },
          { name: 'START', block: argBlock(1) },
          { name: 'LENGTH', block: argBlock(2) },
        ]);
      case 'trim':
        arity(1);
        return makeBlock('text_trim', [], [{ name: 'TEXT', block: argBlock(0) }]);
      case 'length':
      case 'textLength':
      case 'listLength': {
        arity(1);
        if (name === 'listLength' || (name === 'length' && inferType(args[0], scopes) === 'list')) {
          return makeBlock('lists_length', [], [{ name: 'LIST', block: argBlock(0) }]);
        }
        return makeBlock('text_length', [], [{ name: 'VALUE', block: argBlock(0) }]);
      }
      case 'isEmpty':
      case 'textIsEmpty':
      case 'listIsEmpty': {
        arity(1);
        if (name === 'listIsEmpty' || (name === 'isEmpty' && inferType(args[0], scopes) === 'list')) {
          return makeBlock('lists_is_empty', [], [{ name: 'LIST', block: argBlock(0) }]);
        }
        return makeBlock('text_isEmpty', [], [{ name: 'VALUE', block: argBlock(0) }]);
      }
      case 'isString':
        arity(1);
        return makeBlock('text_is_string', [], [{ name: 'ITEM', block: argBlock(0) }]);
      case 'reverse': {
        arity(1);
        if (inferType(args[0], scopes) === 'list') {
          return makeBlock('lists_reverse', [], [{ name: 'LIST', block: argBlock(0) }]);
        }
        return makeBlock('text_reverse', [], [{ name: 'VALUE', block: argBlock(0) }]);
      }
      case 'isInList':
        arity(2);
        return makeBlock('lists_is_in', [], [
          { name: 'ITEM', block: argBlock(0) },
          { name: 'LIST', block: argBlock(1) },
        ]);
      case 'copyList':
        arity(1);
        return makeBlock('lists_copy', [], [{ name: 'LIST', block: argBlock(0) }]);
      case 'listToCsvRow':
      case 'toCsvRow':
        arity(1);
        return makeBlock('lists_to_csv_row', [], [{ name: 'LIST', block: argBlock(0) }]);
      case 'listToCsvTable':
      case 'toCsvTable':
        arity(1);
        return makeBlock('lists_to_csv_table', [], [{ name: 'LIST', block: argBlock(0) }]);
      case 'listFromCsvRow':
      case 'fromCsvRow':
        arity(1);
        return makeBlock('lists_from_csv_row', [], [{ name: 'TEXT', block: argBlock(0) }]);
      case 'listFromCsvTable':
      case 'fromCsvTable':
        arity(1);
        return makeBlock('lists_from_csv_table', [], [{ name: 'TEXT', block: argBlock(0) }]);
      case 'pickRandom':
        arity(1);
        return makeBlock('lists_pick_random_item', [], [{ name: 'LIST', block: argBlock(0) }]);
      case 'positionIn':
        arity(2);
        return makeBlock('lists_position_in', [], [
          { name: 'ITEM', block: argBlock(0) },
          { name: 'LIST', block: argBlock(1) },
        ]);
      case 'isList':
        arity(1);
        return makeBlock('lists_is_list', [], [{ name: 'ITEM', block: argBlock(0) }]);
      case 'sortList':
        arity(1);
        return makeBlock('lists_sort', [], [{ name: 'LIST', block: argBlock(0) }]);
      case 'butFirst':
        arity(1);
        return makeBlock('lists_but_first', [], [{ name: 'LIST', block: argBlock(0) }]);
      case 'butLast':
        arity(1);
        return makeBlock('lists_but_last', [], [{ name: 'LIST', block: argBlock(0) }]);
      case 'sliceList':
        arity(3);
        guardOneBasedIndex(args[1], 'List slice start');
        guardOneBasedIndex(args[2], 'List slice end');
        return makeBlock('lists_slice', [], [
          { name: 'LIST', block: argBlock(0) },
          { name: 'INDEX1', block: argBlock(1) },
          { name: 'INDEX2', block: argBlock(2) },
        ]);
      case 'lookupInPairs': {
        if (args.length !== 2 && args.length !== 3) {
          err(node, `Builtin "${name}" expects 2 or 3 arguments (key, list, notFound)`);
        }
        const values = [
          { name: 'KEY', block: argBlock(0) },
          { name: 'LIST', block: argBlock(1) },
        ];
        if (args.length === 3) {
          values.push({ name: 'NOTFOUND', block: argBlock(2) });
        }
        return makeBlock('lists_lookup_in_pairs', [], values);
      }
      case 'joinWithSeparator':
        arity(2);
        return makeBlock('lists_join_with_separator', [], [
          { name: 'SEPARATOR', block: argBlock(0) },
          { name: 'LIST', block: argBlock(1) },
        ]);
      case 'alistToDict':
        arity(1);
        return makeBlock('dictionaries_alist_to_dict', [], [
          { name: 'PAIRS', block: argBlock(0) },
        ]);
      case 'dictToAlist':
        arity(1);
        return makeBlock('dictionaries_dict_to_alist', [], [
          { name: 'DICT', block: argBlock(0) },
        ]);
      case 'isDict':
        arity(1);
        return makeBlock('dictionaries_is_dict', [], [
          { name: 'THING', block: argBlock(0) },
        ]);
      case 'recursiveLookup': {
        if (args.length !== 2 && args.length !== 3) {
          err(node, `Builtin "${name}" expects 2 or 3 arguments (keys, dict, notFound)`);
        }
        const values = [
          { name: 'KEYS', block: argBlock(0) },
          { name: 'DICT', block: argBlock(1) },
        ];
        if (args.length === 3) {
          values.push({ name: 'NOTFOUND', block: argBlock(2) });
        }
        return makeBlock('dictionaries_recursive_lookup', [], values);
      }
      case 'walkTree':
        arity(2);
        return makeBlock('dictionaries_walk_tree', [], [
          { name: 'PATH', block: argBlock(0) },
          { name: 'DICT', block: argBlock(1) },
        ]);
      case 'walkAll':
        arity(0);
        return makeBlock('dictionaries_walk_all');
      case 'multilineText': {
        arity(1);
        const value = requireLiteralString(name, args[0], node, 'the text argument', {
          extraMessage: 'the block stores text in a field and cannot take a dynamic value',
        });
        return makeBlock('text_multiline_text', [{ name: 'TEXT', value }]);
      }
      case 'replaceMappings': {
        if (args.length !== 2 && args.length !== 3) {
          err(node, `Builtin "${name}" expects 2 or 3 arguments (mappings, text, mode)`);
        }
        const mode =
          args.length === 3
            ? requireMode(name, args[2], node, REPLACE_MAPPINGS_MODES, 'mode')
            : 'LONGEST_STRING_FIRST';
        return makeBlock(
          'text_replace_mappings',
          [{ name: 'OP', value: mode }],
          [
            { name: 'MAPPINGS', block: argBlock(0) },
            { name: 'TEXT', block: argBlock(1) },
          ]
        );
      }
      case 'obfuscatedText': {
        arity(2);
        const text = requireLiteralString(name, args[0], node, 'the text argument', {
          extraMessage: 'the block stores text in a field and cannot take a dynamic value',
        });
        const confounder = requireLiteralString(
          name,
          args[1],
          node,
          'the confounder argument',
          {
            nonEmpty: true,
            extraMessage: 'the block stores the confounder in a mutation attribute',
          }
        );
        return makeBlock('obfuscated_text', [{ name: 'TEXT', value: text }], [], { confounder });
      }
      case 'bitAnd':
      case 'bitOr':
      case 'bitXor': {
        if (args.length < 2) {
          err(node, `Builtin "${name}" expects at least 2 arguments`);
        }
        const opMap = { bitAnd: 'BITAND', bitOr: 'BITIOR', bitXor: 'BITXOR' };
        const op = opMap[canonical];
        const values = args.map((arg, index) => ({
          name: `NUM${index}`,
          block: emitExpr(arg, scopes),
        }));
        return makeBlock(
          'math_bitwise',
          [{ name: 'OP', value: op }],
          values,
          { items: String(args.length) }
        );
      }
      case 'radiansToDegrees':
      case 'degreesToRadians': {
        arity(1);
        const op = canonical === 'radiansToDegrees' ? 'RADIANS_TO_DEGREES' : 'DEGREES_TO_RADIANS';
        return makeBlock(
          'math_convert_angles',
          [{ name: 'OP', value: op }],
          [{ name: 'NUM', block: argBlock(0) }]
        );
      }
      case 'decToHex':
      case 'hexToDec':
      case 'decToBin':
      case 'binToDec': {
        arity(1);
        const opMap = {
          decToHex: 'DEC_TO_HEX',
          hexToDec: 'HEX_TO_DEC',
          decToBin: 'DEC_TO_BIN',
          binToDec: 'BIN_TO_DEC',
        };
        const op = opMap[canonical];
        return makeBlock(
          'math_convert_number',
          [{ name: 'OP', value: op }],
          [{ name: 'NUM', block: argBlock(0) }]
        );
      }
      case 'numberFromRadix': {
        arity(2);
        const mode = requireMode(name, args[1], node, RADIX_MODES, 'radix mode');
        let textValue;
        if (mode === 'DEC') {
          const raw = literalNumberRaw(args[0]);
          if (raw !== null && NUMERIC_TEXT_RE.test(raw)) {
            textValue = raw;
          } else if (
            args[0] &&
            args[0].kind === 'literal' &&
            args[0].lit === 'string' &&
            NUMERIC_TEXT_RE.test(args[0].value)
          ) {
            textValue = args[0].value;
          } else {
            err(
              args[0] || node,
              `Builtin "${name}" with DEC mode requires a literal number or numeric string`
            );
          }
        } else {
          let text = null;
          if (args[0] && args[0].kind === 'literal' && args[0].lit === 'string') {
            text = args[0].value;
          } else {
            const raw = literalNumberRaw(args[0]);
            if (raw !== null) {
              text = raw;
            }
          }
          const patterns = { BIN: /^[01]+$/, OCT: /^[0-7]+$/, HEX: /^[0-9A-Fa-f]+$/ };
          if (text === null || !patterns[mode].test(text)) {
            err(
              args[0] || node,
              `Builtin "${name}" with ${mode} mode requires a literal string of ${mode} digits`
            );
          }
          textValue = text;
        }
        return makeBlock('math_number_radix', [
          { name: 'OP', value: mode },
          { name: 'NUM', value: textValue },
        ]);
      }
      case 'modeOfList':
        arity(1);
        return makeBlock('math_mode_of_list', [], [{ name: 'LIST', block: argBlock(0) }]);
      case 'average':
      case 'geometricMean':
      case 'standardDeviation':
      case 'standardError': {
        arity(1);
        const opMap = {
          average: 'AVG',
          geometricMean: 'GM',
          standardDeviation: 'SD',
          standardError: 'SE',
        };
        return makeBlock(
          'math_on_list2',
          [{ name: 'OP', value: opMap[canonical] }],
          [{ name: 'LIST', block: argBlock(0) }]
        );
      }
      case 'splitColor':
        arity(1);
        return makeBlock('color_split_color', [], [{ name: 'COLOR', block: argBlock(0) }]);
      case 'choose':
        arity(3);
        return makeBlock('controls_choose', [], [
          { name: 'TEST', block: argBlock(0) },
          { name: 'THENRETURN', block: argBlock(1) },
          { name: 'ELSERETURN', block: argBlock(2) },
        ]);
      case 'allComponents': {
        arity(1);
        const typeName = requireLiteralString(name, args[0], node, 'the component type argument');
        if (!registry || !registry.components.has(typeName)) {
          err(
            args[0],
            `Builtin "${name}" references unknown component type ${JSON.stringify(typeName)}` +
              suggestionSuffix(typeName, registry.components.keys())
          );
        }
        return makeBlock(
          'component_all_component_block',
          [{ name: 'COMPONENT_TYPE_SELECTOR', value: typeName }],
          [],
          { component_type: typeName }
        );
      }
      case 'procedureRef': {
        if (args.length !== 1 && args.length !== 2) {
          err(node, `Builtin "${name}" expects 1 or 2 arguments (name, dropdown)`);
        }
        const procName = requireLiteralString(name, args[0], node, 'the procedure name argument');
        if (!procMap || !procMap.has(procName)) {
          err(
            args[0],
            `Builtin "${name}" references unknown procedure ${JSON.stringify(procName)}` +
              suggestionSuffix(procName, procMap ? procMap.keys() : [])
          );
        }
        let useDropdown = false;
        if (args.length === 2) {
          const flag = literalTruthy(args[1]);
          if (flag === null) {
            err(args[1], `Builtin "${name}" dropdown argument must be a literal boolean`);
          }
          useDropdown = flag;
        }
        if (useDropdown) {
          return makeBlock('procedures_getWithDropdown', [{ name: 'PROCNAME', value: procName }]);
        }
        return makeBlock('procedures_getWithName', [], [
          { name: 'PROCEDURENAME', block: textBlock(procName) },
        ]);
      }
      case 'mapList':
      case 'filterList':
      case 'sortListKey': {
        arity(3);
        const varName = requireVariableName(name, args[1], node, 'the item variable name');
        const body = emitExpr(args[2], scopes.concat([localScope([[varName, 'any']])]));
        if (canonical === 'mapList') {
          return makeBlock(
            'lists_map',
            [{ name: 'VAR', value: varName }],
            [
              { name: 'LIST', block: argBlock(0) },
              { name: 'TO', block: body },
            ]
          );
        }
        if (canonical === 'filterList') {
          return makeBlock(
            'lists_filter',
            [{ name: 'VAR', value: varName }],
            [
              { name: 'LIST', block: argBlock(0) },
              { name: 'TEST', block: body },
            ]
          );
        }
        return makeBlock(
          'lists_sort_key',
          [{ name: 'VAR', value: varName }],
          [
            { name: 'LIST', block: argBlock(0) },
            { name: 'KEY', block: body },
          ]
        );
      }
      case 'reduceList': {
        arity(5);
        const itemVar = requireVariableName(name, args[2], node, 'the item variable name');
        const accVar = requireVariableName(name, args[3], node, 'the accumulator variable name');
        if (itemVar === accVar) {
          err(args[3], `Builtin "${name}" requires distinct item and accumulator variable names`);
        }
        const body = emitExpr(
          args[4],
          scopes.concat([localScope([[itemVar, 'any'], [accVar, 'any']])])
        );
        return makeBlock(
          'lists_reduce',
          [
            { name: 'VAR1', value: itemVar },
            { name: 'VAR2', value: accVar },
          ],
          [
            { name: 'LIST', block: argBlock(0) },
            { name: 'INITANSWER', block: argBlock(1) },
            { name: 'COMBINE', block: body },
          ]
        );
      }
      case 'sortListBy':
      case 'minListBy':
      case 'maxListBy': {
        arity(4);
        const var1 = requireVariableName(name, args[1], node, 'the first variable name');
        const var2 = requireVariableName(name, args[2], node, 'the second variable name');
        if (var1 === var2) {
          err(args[2], `Builtin "${name}" requires distinct variable names`);
        }
        const body = emitExpr(args[3], scopes.concat([localScope([[var1, 'any'], [var2, 'any']])]));
        const type =
          canonical === 'sortListBy'
            ? 'lists_sort_comparator'
            : canonical === 'minListBy'
              ? 'lists_minimum_value'
              : 'lists_maximum_value';
        return makeBlock(
          type,
          [
            { name: 'VAR1', value: var1 },
            { name: 'VAR2', value: var2 },
          ],
          [
            { name: 'LIST', block: argBlock(0) },
            { name: 'COMPARE', block: body },
          ]
        );
      }
      default:
        return null;
    }
  }

  function emitBuiltinStatement(name, args, node, scopes) {
    const argBlock = (index) => emitExpr(args[index], scopes);
    const arity = (expected) => checkArity(expected, args.length, `Builtin "${name}"`, node);
    const canonical = BUILTIN_ALIASES.get(name) || name;
    switch (canonical) {
      case 'openScreen':
        arity(1);
        return makeBlock('controls_openAnotherScreen', [], [{ name: 'SCREEN', block: argBlock(0) }]);
      case 'openScreenWithValue':
        arity(2);
        return makeBlock(
          'controls_openAnotherScreenWithStartValue',
          [],
          [
            { name: 'SCREENNAME', block: argBlock(0) },
            { name: 'STARTVALUE', block: argBlock(1) },
          ]
        );
      case 'closeScreen':
        arity(0);
        return makeBlock('controls_closeScreen');
      case 'closeScreenWithValue':
        arity(1);
        return makeBlock('controls_closeScreenWithValue', [], [
          { name: 'SCREEN', block: argBlock(0) },
        ]);
      case 'closeScreenWithPlainText':
        arity(1);
        return makeBlock('controls_closeScreenWithPlainText', [], [
          { name: 'TEXT', block: argBlock(0) },
        ]);
      case 'closeApplication':
        arity(0);
        return makeBlock('controls_closeApplication');
      case 'randomSetSeed':
        arity(1);
        return makeBlock('math_random_set_seed', [], [{ name: 'NUM', block: argBlock(0) }]);
      case 'addItems': {
        if (args.length < 2) {
          err(node, 'Builtin "addItems" expects a list and at least one item');
        }
        const itemBlocks = args.slice(1).map((arg) => emitExpr(arg, scopes));
        return makeBlock(
          'lists_add_items',
          [],
          [
            { name: 'LIST', block: argBlock(0) },
            ...itemBlocks.map((block, index) => ({ name: `ITEM${index}`, block })),
          ],
          { items: String(itemBlocks.length) }
        );
      }
      case 'replaceItem':
        arity(3);
        guardOneBasedIndex(args[1], 'List');
        return makeBlock('lists_replace_item', [], [
          { name: 'LIST', block: argBlock(0) },
          { name: 'NUM', block: argBlock(1) },
          { name: 'ITEM', block: argBlock(2) },
        ]);
      case 'removeItem':
        arity(2);
        guardOneBasedIndex(args[1], 'List');
        return makeBlock('lists_remove_item', [], [
          { name: 'LIST', block: argBlock(0) },
          { name: 'INDEX', block: argBlock(1) },
        ]);
      case 'insertItem':
        arity(3);
        guardOneBasedIndex(args[1], 'List');
        return makeBlock('lists_insert_item', [], [
          { name: 'LIST', block: argBlock(0) },
          { name: 'INDEX', block: argBlock(1) },
          { name: 'ITEM', block: argBlock(2) },
        ]);
      case 'appendList':
        arity(2);
        return makeBlock('lists_append_list', [], [
          { name: 'LIST0', block: argBlock(0) },
          { name: 'LIST1', block: argBlock(1) },
        ]);
      case 'combineDicts':
        arity(2);
        return makeBlock('dictionaries_combine_dicts', [], [
          { name: 'DICT1', block: argBlock(0) },
          { name: 'DICT2', block: argBlock(1) },
        ]);
      case 'recursiveSet':
        arity(3);
        return makeBlock('dictionaries_recursive_set', [], [
          { name: 'KEYS', block: argBlock(0) },
          { name: 'DICT', block: argBlock(1) },
          { name: 'VALUE', block: argBlock(2) },
        ]);
      case 'runAfterPeriod':
        arity(2);
        return makeBlock('controls_run_after_period', [], [
          { name: 'MILLIS', block: argBlock(0) },
          { name: 'PROCEDURE', block: argBlock(1) },
        ]);
      case 'runInBackground': {
        if (args.length !== 1 && args.length !== 2) {
          err(node, `Builtin "${name}" expects 1 or 2 arguments (procedure, callback)`);
        }
        const values = [{ name: 'PROCEDURE', block: argBlock(0) }];
        if (args.length === 2) {
          values.push({ name: 'CALLBACK', block: argBlock(1) });
        }
        return makeBlock('controls_run_in_background', [], values);
      }
      default:
        return null;
    }
  }

  function emitDictValue(method, objectBlock, args, node, scopes) {
    const argBlock = (index) => emitExpr(args[index], scopes);
    const arity = (expected) => checkArity(expected, args.length, `Dictionary ".${method}"`, node);
    switch (method) {
      case 'get': {
        if (args.length !== 1 && args.length !== 2) {
          err(node, 'Dictionary ".get" expects 1 or 2 arguments (key, default)');
        }
        const values = [
          { name: 'KEY', block: argBlock(0) },
          { name: 'DICT', block: objectBlock },
        ];
        if (args.length === 2) {
          values.push({ name: 'NOTFOUND', block: argBlock(1) });
        }
        return makeBlock('dictionaries_lookup', [], values);
      }
      case 'keys':
        arity(0);
        return makeBlock(
          'dictionaries_getters',
          [{ name: 'OP', value: 'KEYS' }],
          [{ name: 'DICT', block: objectBlock }]
        );
      case 'values':
        arity(0);
        return makeBlock(
          'dictionaries_getters',
          [{ name: 'OP', value: 'VALUES' }],
          [{ name: 'DICT', block: objectBlock }]
        );
      case 'hasKey':
        arity(1);
        return makeBlock('dictionaries_is_key_in', [], [
          { name: 'KEY', block: argBlock(0) },
          { name: 'DICT', block: objectBlock },
        ]);
      case 'size':
        arity(0);
        return makeBlock('dictionaries_length', [], [{ name: 'DICT', block: objectBlock }]);
      case 'copy':
        arity(0);
        return makeBlock('dictionaries_copy', [], [{ name: 'DICT', block: objectBlock }]);
      default:
        if (DICT_STATEMENT_METHODS.has(method)) {
          err(node, `Dictionary ".${method}" is a statement; use it as a statement`);
        }
        err(node, `Unsupported dictionary method ".${method}"`);
    }
  }

  function emitDictStatement(method, objectBlock, args, node, scopes) {
    const argBlock = (index) => emitExpr(args[index], scopes);
    const arity = (expected) => checkArity(expected, args.length, `Dictionary ".${method}"`, node);
    if (method === 'set') {
      arity(2);
      return makeBlock('dictionaries_set_pair', [], [
        { name: 'KEY', block: argBlock(0) },
        { name: 'DICT', block: objectBlock },
        { name: 'VALUE', block: argBlock(1) },
      ]);
    }
    if (method === 'remove') {
      arity(1);
      return makeBlock('dictionaries_delete_pair', [], [
        { name: 'DICT', block: objectBlock },
        { name: 'KEY', block: argBlock(0) },
      ]);
    }
    if (DICT_VALUE_METHODS.has(method)) {
      return wrapEvalButIgnore(emitDictValue(method, objectBlock, args, node, scopes));
    }
    err(node, `Unsupported dictionary method ".${method}"`);
  }

  function emitDictMethodCall(node, scopes, statementContext) {
    const method = node.member;
    if (!DICT_VALUE_METHODS.has(method) && !DICT_STATEMENT_METHODS.has(method)) {
      err(node, `Unsupported method call ".${method}(...)" on this expression`);
    }
    const objectBlock = emitExpr(node.object, scopes);
    return statementContext
      ? emitDictStatement(method, objectBlock, node.args, node, scopes)
      : emitDictValue(method, objectBlock, node.args, node, scopes);
  }

  return {
    emitBuiltinValue,
    emitBuiltinStatement,
    emitDictValue,
    emitDictStatement,
    emitDictMethodCall,
  };
}

module.exports = {
  createBuiltins,
  MATH_SINGLE_OPS,
  MATH_TRIG_OPS,
  TEXT_CASE_OPS,
  DICT_VALUE_METHODS,
  DICT_STATEMENT_METHODS,
  BUILTIN_ALIASES,
  STATEMENT_ONLY_BUILTINS,
  BUILTIN_VALUE_NAMES,
  BUILTIN_NAMES,
};
