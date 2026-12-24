// Shared entry point for npm run update and the browser's native host.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const commands = {
  win32: ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "scripts/update.ps1"],
  linux: ["bash", "scripts/update.sh"],
};
const command = commands[process.platform];
if (!command) {
  console.log("::subjap-error Mise à jour disponible sous Windows et Linux uniquement.");
  process.exit(1);
}
const [program, ...args] = command;
const result = spawnSync(program, args, {
  cwd: fileURLToPath(new URL("../", import.meta.url)),
  stdio: "inherit",
  windowsHide: true,
});
if (result.error) console.log(`::subjap-error Impossible de lancer ${program} : ${result.error.message}`);
process.exitCode = result.status ?? 1;
