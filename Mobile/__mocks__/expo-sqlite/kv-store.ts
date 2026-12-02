const values = new Map<string, string>();

export const Storage = {
  getItemSync: (key: string) => values.get(key) ?? null,
  setItemSync(key: string, value: string | ((previous: string | null) => string)) {
    values.set(key, typeof value === "string" ? value : value(values.get(key) ?? null));
  },
  getAllKeysSync: () => [...values.keys()],
  removeItemSync: (key: string) => values.delete(key),
};
