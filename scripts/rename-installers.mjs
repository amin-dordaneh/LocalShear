import fs from "node:fs";
import path from "node:path";

const nsisDir = path.resolve("src-tauri/target/release/bundle/nsis");
const msiDir = path.resolve("src-tauri/target/release/bundle/msi");
const apkRoot = path.resolve("src-tauri/gen/android/app/build/outputs/apk");
const apkOutDir = path.resolve("src-tauri/target/release/bundle/apk");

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

function findApks(dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...findApks(full));
    } else if (entry.isFile() && entry.name.endsWith(".apk")) {
      results.push(full);
    }
  }
  return results;
}

copyToUnversioned(nsisDir, /^LocalShear_.*_x64-setup\.exe$/, "LocalShear_x64-setup.exe");
copyToUnversioned(msiDir, /^LocalShear_.*_x64.*\.msi$/, "LocalShear_x64.msi");

const apks = findApks(apkRoot)
  .filter((p) => !p.endsWith("LocalShear-android.apk"))
  .sort((a, b) => {
    const score = (p) =>
      (p.includes("release") ? 4 : 0) +
      (!p.includes("unsigned") ? 2 : 0) +
      (p.includes("universal") ? 1 : 0);
    return score(b) - score(a);
  });

if (apks.length > 0) {
  fs.mkdirSync(apkOutDir, { recursive: true });
  const dst = path.join(apkOutDir, "LocalShear-android.apk");
  fs.copyFileSync(apks[0], dst);
  console.log(`Created unversioned Android APK: ${dst} (from ${apks[0]})`);
}
