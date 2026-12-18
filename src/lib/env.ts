export function readEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

export function requireEnv(name: string): string {
  const value = readEnv(name);
  if (!value) {
    throw new Error(
      `Missing required environment variable ${name}. Copy .env.example to .env.local and fill it in.`,
    );
  }
  return value;
}

export function isDbConfigured(): boolean {
  return Boolean(readEnv("MONGODB_URI"));
}

export const SESSION_COOKIE = "saathi_session";
export const SESSION_TTL_DAYS = 7;
