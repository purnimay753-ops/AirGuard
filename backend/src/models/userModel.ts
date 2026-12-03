import { query, withTransaction } from '../config/db';

export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  display_name: string | null;
  created_at: Date;
  last_login_at: Date | null;
}

/** The shape we are allowed to send to clients (no password hash). */
export interface PublicUser {
  id: string;
  email: string;
  displayName: string | null;
  createdAt: string;
  isDemo: boolean;
}

export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    createdAt: row.created_at.toISOString(),
    isDemo: row.email.toLowerCase() === 'demo@airguard.invalid',
  };
}

export async function findUserByEmail(email: string): Promise<UserRow | null> {
  const { rows } = await query<UserRow>('SELECT * FROM users WHERE email = $1', [email]);
  return rows[0] ?? null;
}

export async function findUserById(id: string): Promise<UserRow | null> {
  const { rows } = await query<UserRow>('SELECT * FROM users WHERE id = $1', [id]);
  return rows[0] ?? null;
}

/**
 * Creates the user and their default settings atomically.
 * Default location is Bhopal if it exists (seeded), otherwise none.
 */
export async function createUser(email: string, passwordHash: string, displayName: string | null): Promise<UserRow> {
  return withTransaction(async (client) => {
    const { rows } = await client.query<UserRow>(
      `INSERT INTO users (email, password_hash, display_name)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [email, passwordHash, displayName],
    );
    const user = rows[0];
    await client.query(
      `INSERT INTO user_settings (user_id, default_location_id)
       VALUES ($1, (SELECT id FROM locations WHERE name = 'Bhopal' ORDER BY id LIMIT 1))`,
      [user.id],
    );
    return user;
  });
}

export async function updateLastLogin(id: string): Promise<void> {
  await query('UPDATE users SET last_login_at = now() WHERE id = $1', [id]);
}

/** ON DELETE CASCADE removes settings, health profile, predictions and alerts. */
export async function deleteUser(id: string): Promise<void> {
  await query('DELETE FROM users WHERE id = $1', [id]);
}
