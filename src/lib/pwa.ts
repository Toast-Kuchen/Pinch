let updater: ((reload?: boolean) => Promise<void>) | null = null;
export const setUpdater = (f: (reload?: boolean) => Promise<void>): void => {
  updater = f;
};
export const applyUpdate = (): void => {
  void updater?.(true);
};
