// Linux equivalent of register-native-host.ps1. Chrome may start without
// the user's interactive PATH (notably when Node is installed through nvm).
import { mkdirSync, writeFileSync, chmodSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (process.platform !== "linux") throw new Error("Linux uniquement.");
const home = homedir();
const config = process.env.XDG_CONFIG_HOME || join(home, ".config");
const data = process.env.XDG_DATA_HOME || join(home, ".local", "share");
const hostDir = resolve(data, "subjap", "native-host");
const launcher = join(hostDir, "subjap-updater");
const host = fileURLToPath(new URL("native-host.mjs", import.meta.url));
const dirs = [process.execPath, ...process.argv.slice(2)].map((file) => dirname(resolve(file)));
const quote = (value) => "'" + value.replaceAll("'", "'\\''") + "'";
const script = [
  "#!/bin/sh",
  `export PATH=${quote([...new Set(dirs)].join(":"))}:"$PATH"`,
  `exec ${quote(process.execPath)} ${quote(host)} "$@"`,
  "",
].join("\n");
mkdirSync(hostDir, { recursive: true, mode: 0o700 });
writeFileSync(launcher, script, { mode: 0o700 });
chmodSync(launcher, 0o700);

const manifest = {
  name: "com.subjap.updater",
  description: "Met à jour SubJap (git pull + build)",
  path: launcher,
  type: "stdio",
  allowed_origins: ["chrome-extension://cahpadjckhokgbglcanpijmloignnecd/"],
};
for (const browser of ["google-chrome", "chromium", "microsoft-edge"]) {
  const dir = join(config, browser, "NativeMessagingHosts");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, manifest.name + ".json"), JSON.stringify(manifest, null, 2));
}
