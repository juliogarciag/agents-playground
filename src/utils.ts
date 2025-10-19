export function requireEnvVar(envVar: string | undefined): string {
  if (!envVar) {
    throw new Error(`Environment variable ${envVar} is not set`);
  }
  return envVar;
}
