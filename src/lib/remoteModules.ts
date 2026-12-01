// Loads the entry modules of micro-frontends: each URL once per page, with a timeout. A failed
// load is forgotten, so the next mount tries again.

const LOAD_TIMEOUT_MS = 10_000;
const modules = new Map<string, Promise<unknown>>();

export const importRemote = (src: string): Promise<unknown> => import(/* @vite-ignore */ src);

export const loadRemote = (src: string, load: (src: string) => Promise<unknown> = importRemote) => {
  let pending = modules.get(src);
  if (!pending) {
    pending = Promise.race([
      load(src),
      new Promise((_, reject) => setTimeout(() => reject(new Error(`Timed out loading ${src}`)), LOAD_TIMEOUT_MS)),
    ]);
    pending.catch(() => modules.delete(src));
    modules.set(src, pending);
  }
  return pending;
};

export const forgetRemotes = () => modules.clear();
