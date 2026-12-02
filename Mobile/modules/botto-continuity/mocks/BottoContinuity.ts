let connection: string | null = null;

export async function loadConnection() {
  return connection;
}

export async function saveConnection(value: string) {
  connection = value;
}

export async function clearConnection() {
  connection = null;
}

export async function importLegacyData() {
  return JSON.stringify({ settings: {}, drafts: [] });
}
