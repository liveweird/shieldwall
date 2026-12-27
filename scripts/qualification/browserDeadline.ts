export async function browserCommandDeadline<T>(
  command: Promise<T>,
  operation: string,
  timeoutMs = 10_000,
): Promise<T> {
  let deadline: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      command,
      new Promise<never>((_, reject) => {
        deadline = setTimeout(() => reject(new Error(`Timed out ${operation}.`)), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(deadline);
  }
}
