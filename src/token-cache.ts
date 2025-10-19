import { Database } from "bun:sqlite";
import { join } from "path";

const DB_PATH = join(process.cwd(), ".token-cache.db");

/**
 * Simple SQLite-based token cache
 */
class TokenCache {
  private db: Database;

  constructor() {
    this.db = new Database(DB_PATH);
    this.initialize();
  }

  private initialize() {
    // Create table if it doesn't exist
    this.db.run(`
      CREATE TABLE IF NOT EXISTS tokens (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER
      )
    `);
  }

  /**
   * Store a token in the cache
   */
  set(key: string, value: string, ttlDays: number = 365): void {
    const now = Date.now();
    const expiresAt = now + ttlDays * 24 * 60 * 60 * 1000;

    this.db.run(
      `
      INSERT OR REPLACE INTO tokens (key, value, created_at, expires_at)
      VALUES (?, ?, ?, ?)
    `,
      [key, value, now, expiresAt],
    );
  }

  /**
   * Get a token from the cache
   * Returns null if not found or expired
   */
  get(key: string): string | null {
    const row = this.db
      .query<{ value: string; expires_at: number }, string>(
        `
      SELECT value, expires_at FROM tokens WHERE key = ?
    `,
      )
      .get(key);

    if (!row) {
      return null;
    }

    // Check if expired
    if (row.expires_at && Date.now() > row.expires_at) {
      this.delete(key);
      return null;
    }

    return row.value;
  }

  /**
   * Delete a token from the cache
   */
  delete(key: string): void {
    this.db.run("DELETE FROM tokens WHERE key = ?", [key]);
  }

  /**
   * Clear all expired tokens
   */
  cleanup(): void {
    const now = Date.now();
    this.db.run("DELETE FROM tokens WHERE expires_at < ?", [now]);
  }

  /**
   * Close the database connection
   */
  close(): void {
    this.db.close();
  }
}

// Export a singleton instance
export const tokenCache = new TokenCache();
