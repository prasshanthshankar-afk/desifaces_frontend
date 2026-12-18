// Bridge the legacy callable/callback glob API used by RN 0.83 build tools
// to the patched glob release. No filesystem traversal is implemented here.
const modern = require("glob-secure");
function order(paths, options) {
  return options?.nosort ? paths : paths.sort((a, b) => String(a).localeCompare(String(b), "en"));
}
function compat(pattern, options, callback) {
  if (typeof options === "function") { callback = options; options = {}; }
  options ||= {};
  const result = modern.glob(pattern, options).then(paths => order(paths, options));
  if (typeof callback === "function") {
    result.then(paths => callback(null, paths), error => callback(error));
    return;
  }
  return result;
}
Object.assign(compat, modern, {
  glob: compat,
  default: compat,
  sync: (pattern, options = {}) => order(modern.globSync(pattern, options), options),
});
module.exports = compat;
