const { expoBabelConfig } = require("@vvedantb/config");

module.exports = (api) => ({
  ...expoBabelConfig(api),
  plugins: [[require("../../scripts/mobile-icons.cjs"), { appDir: __dirname }]],
});
