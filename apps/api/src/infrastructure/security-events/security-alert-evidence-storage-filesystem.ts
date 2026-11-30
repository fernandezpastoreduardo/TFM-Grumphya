import { lstat, mkdir, open, readdir, unlink } from "node:fs/promises";
import { dirname, join } from "node:path";

const LOCK_RETRY_MS = 20;
const LOCK_TIMEOUT_MS = 1_000;
const LOCK_RETRY_ATTEMPTS = LOCK_TIMEOUT_MS / LOCK_RETRY_MS;
const STALE_LOCK_INTERVAL_MS = 60_000;

export async function ensureSecureDirectory(path: string): Promise<void> {
  await mkdir(path, { recursive: true, mode: 0o700 });
  const metadata = await lstat(path);
  const currentUid =
    typeof process.getuid === "function" ? process.getuid() : undefined;
  if (
    !metadata.isDirectory() ||
    metadata.isSymbolicLink() ||
    (metadata.mode & 0o777) !== 0o700 ||
    (currentUid !== undefined && metadata.uid !== currentUid)
  ) {
    throw new Error("Security evidence directory permissions are unsafe.");
  }
}

async function removeStaleLock(path: string, nowMs: number): Promise<void> {
  let original;
  try {
    original = await lstat(path);
  } catch (error: unknown) {
    if (isNodeError(error, "ENOENT")) return;
    throw error;
  }
  assertSafeLockMetadata(original);
  if (nowMs - original.mtimeMs < STALE_LOCK_INTERVAL_MS) return;
  const current = await lstat(path).catch((error: unknown) => {
    if (isNodeError(error, "ENOENT")) return undefined;
    throw error;
  });
  if (!current) return;
  assertSafeLockMetadata(current);
  if (
    current.dev !== original.dev ||
    current.ino !== original.ino ||
    current.mtimeMs !== original.mtimeMs ||
    nowMs - current.mtimeMs < STALE_LOCK_INTERVAL_MS
  ) {
    return;
  }
  await unlink(path);
}

export async function removeStaleRewriteFiles(
  directory: string,
  nowMs: number,
): Promise<number> {
  const temporaryNames = await readdir(directory);
  const staleNames = temporaryNames.filter((name) =>
    /^\.security-evidence-[0-9a-f-]{36}\.tmp$/iu.test(name),
  );
  let removedCount = 0;
  for (const name of staleNames) {
    const path = join(directory, name);
    let original;
    try {
      original = await lstat(path);
    } catch (error: unknown) {
      if (isNodeError(error, "ENOENT")) continue;
      throw error;
    }
    assertSafeRewriteMetadata(original);
    if (nowMs - original.mtimeMs < STALE_LOCK_INTERVAL_MS) continue;
    const current = await lstat(path).catch((error: unknown) => {
      if (isNodeError(error, "ENOENT")) return undefined;
      throw error;
    });
    if (!current) continue;
    assertSafeRewriteMetadata(current);
    if (
      current.dev !== original.dev ||
      current.ino !== original.ino ||
      current.mtimeMs !== original.mtimeMs ||
      nowMs - current.mtimeMs < STALE_LOCK_INTERVAL_MS
    ) {
      continue;
    }
    await unlink(path);
    removedCount += 1;
  }
  return removedCount;
}

function assertSafeLockMetadata(
  metadata: Awaited<ReturnType<typeof lstat>>,
): void {
  const currentUid =
    typeof process.getuid === "function" ? process.getuid() : undefined;
  if (
    !metadata.isFile() ||
    metadata.isSymbolicLink() ||
    Number(metadata.nlink) !== 1 ||
    (Number(metadata.mode) & 0o077) !== 0 ||
    (currentUid !== undefined && metadata.uid !== currentUid)
  ) {
    throw new Error("Security evidence lock permissions are unsafe.");
  }
}

function assertSafeRewriteMetadata(
  metadata: Awaited<ReturnType<typeof lstat>>,
): void {
  const currentUid =
    typeof process.getuid === "function" ? process.getuid() : undefined;
  if (
    !metadata.isFile() ||
    metadata.isSymbolicLink() ||
    Number(metadata.nlink) !== 1 ||
    (Number(metadata.mode) & 0o777) !== 0o600 ||
    (currentUid !== undefined && metadata.uid !== currentUid)
  ) {
    throw new Error("Security evidence temporary file permissions are unsafe.");
  }
}

export async function assertSecureFile(path: string): Promise<void> {
  const metadata = await lstat(path);
  const currentUid =
    typeof process.getuid === "function" ? process.getuid() : undefined;
  if (
    !metadata.isFile() ||
    metadata.isSymbolicLink() ||
    (metadata.mode & 0o777) !== 0o600 ||
    (currentUid !== undefined && metadata.uid !== currentUid)
  ) {
    throw new Error("Security evidence file permissions are unsafe.");
  }
}

export async function syncDirectory(path: string): Promise<void> {
  const directory = await open(path, "r");
  try {
    await directory.sync();
  } finally {
    await directory.close();
  }
}

export function isNodeError(
  error: unknown,
  code: string,
): error is NodeJS.ErrnoException {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === code
  );
}

export async function withSecurityAlertEvidenceLock<Result>(
  filePath: string,
  now: () => number,
  operation: () => Promise<Result>,
): Promise<Result> {
  await ensureSecureDirectory(dirname(filePath));
  const lockPath = `${filePath}.lock`;
  let lock;
  for (let attempt = 0; attempt < LOCK_RETRY_ATTEMPTS; attempt += 1) {
    try {
      lock = await open(lockPath, "wx", 0o600);
      break;
    } catch (error: unknown) {
      if (!isNodeError(error, "EEXIST")) throw error;
      await removeStaleLock(lockPath, now());
      await new Promise((resolve) => setTimeout(resolve, LOCK_RETRY_MS));
    }
  }
  if (!lock) throw new Error("Security evidence journal is busy.");
  try {
    return await operation();
  } finally {
    await lock.close();
    await unlink(lockPath).catch((error: unknown) => {
      if (!isNodeError(error, "ENOENT")) throw error;
    });
  }
}
