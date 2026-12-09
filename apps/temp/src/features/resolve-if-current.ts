export async function resolveIfCurrent<T>(pending: Promise<T>, isCurrent: () => boolean): Promise<T | undefined> {
  const result = await pending;
  return isCurrent() ? result : undefined;
}
