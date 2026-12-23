const nexa = require('@nexa/config/eslint');

module.exports = [...nexa, { ignores: ['contract/**'] }];
