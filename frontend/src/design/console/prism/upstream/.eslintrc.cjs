// The original renderers intentionally ignore failures when a canvas context has already gone away.
module.exports = {
  overrides: [{
    files: ['ripple-core.js', 'dual-mascot-rig.js'],
    rules: { 'no-empty': ['error', { allowEmptyCatch: true }] }
  }]
}
