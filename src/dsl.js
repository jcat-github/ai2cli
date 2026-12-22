'use strict';

// Backward-compatible barrel for the modular DSL implementation. All public
// exports live in ./dsl/index.js; require('./dsl') keeps working unchanged.

module.exports = require('./dsl/index');
