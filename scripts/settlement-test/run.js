const path = require("path");
const jiti = require("jiti")(__dirname, { alias: { "@app": path.resolve(__dirname, "../../app") } });
const uri = process.env.MONGODB_URI || "mongodb://localhost:27017/cashwise_settlement_test";
process.env.MONGODB_URI = uri;
const cmd = process.argv[2] || "seed";
const mod = jiti(cmd === "seed" ? "./seed.ts" : "./verify.ts");
(cmd === "seed" ? mod.seed(uri) : mod.verify())
  .then((code) => process.exit(typeof code === "number" ? code : 0))
  .catch((e) => { console.error(e); process.exit(1); });
