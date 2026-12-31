module.exports = {
  // Retain import directives until webpack has assigned the native package.
  comments: true,
  presets: [['taro', { framework: 'vue3', ts: true, 'dynamic-import-node': false }]]
}
