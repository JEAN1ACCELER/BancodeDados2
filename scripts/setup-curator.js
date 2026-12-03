const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const envPath = process.env.DOTENV_CONFIG_PATH || path.join(__dirname, "..", ".env");
const current = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : "";
const tokenMatch = current.match(/^CURATOR_TOKEN=(.*)$/m);
const currentToken = tokenMatch?.[1].trim();

if (currentToken && !currentToken.startsWith("replace-with-")) {
  console.log("CURATOR_TOKEN already exists; no changes made.");
  process.exit(0);
}

const token = crypto.randomBytes(32).toString("hex");
const tokenLine = `CURATOR_TOKEN=${token}`;
const next = tokenMatch
  ? current.replace(/^CURATOR_TOKEN=.*$/m, tokenLine)
  : `${current.trimEnd()}${current.trimEnd() ? "\n" : ""}${tokenLine}\n`;

fs.writeFileSync(envPath, next, { mode: 0o600 });
console.log("A new CURATOR_TOKEN was saved locally; its value was not printed.");
