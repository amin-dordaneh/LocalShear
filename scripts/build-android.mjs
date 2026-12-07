import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Android NDK's .cmd clang wrapper on Windows breaks when CARGO_TARGET_DIR has spaces.
const targetDir = path.join(os.tmpdir(), "localshear-android-target");

const env = {
  ...process.env,
  CARGO_TARGET_DIR: targetDir,
};

const jdk21 = "C:\\Program Files\\Eclipse Adoptium\\jdk-21.0.13.9-hotspot";
if (fs.existsSync(jdk21)) {
  env.JAVA_HOME = jdk21;
  env.PATH = `${path.join(jdk21, "bin")}${path.delimiter}${env.PATH ?? ""}`;
}

execSync("npx tauri android build --apk --target aarch64", {
  stdio: "inherit",
  env,
});

execSync("node scripts/rename-installers.mjs", { stdio: "inherit" });
