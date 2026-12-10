import { chmodSync, closeSync, existsSync, lstatSync, openSync } from "node:fs";

const localEnvironmentFiles = [".env.openai", ".env"];

for (const fileName of localEnvironmentFiles) {
  const file = new URL(`../../${fileName}`, import.meta.url);
  if (!existsSync(file)) {
    const descriptor = openSync(file, "wx", 0o600);
    closeSync(descriptor);
  }
  const fileInfo = lstatSync(file);
  if (!fileInfo.isFile() || fileInfo.isSymbolicLink()) {
    throw new Error(`${fileName} must be a regular file, not a symlink.`);
  }
  chmodSync(file, 0o600);
}

console.log(
  "Local environment files are ready; existing values were preserved.",
);
