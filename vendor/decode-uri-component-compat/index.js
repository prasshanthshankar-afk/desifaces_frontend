// query-string 7 expects a CommonJS callable; the patched decoder is ESM.
const decoder = require("decode-uri-component-secure");
module.exports = decoder.default || decoder;
