import fs from "node:fs";
import path from "node:path";

const nsisDir = path.resolve("src-tauri/target/release/bundle/nsis");
const msiDir = path.resolve("src-tauri/target/release/bundle/msi");

function copyToUnversioned(dir, pattern, targetName) {
  if (!fs.existsSync(dir)) return;
  const files = fs.readdirSync(dir);
  const match = files.find((f) => pattern.test(f));
  if (!match) return;
  const src = path.join(dir, match);
  const dst = path.join(dir, targetName);
  fs.copyFileSync(src, dst);
  console.log(`Created unversioned bundle: ${dst}`);
}

copyToUnversioned(nsisDir, /^LocalShear_.*_x64-setup\.exe$/, "LocalShear_x64-setup.exe");
copyToUnversioned(msiDir, /^LocalShear_.*_x64.*\.msi$/, "LocalShear_x64.msi");
