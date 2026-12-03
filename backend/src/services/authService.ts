import bcrypt from 'bcryptjs';
import jwt, { JwtPayload, SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';
import {
  createUser,
  deleteUser,
  findUserByEmail,
  findUserById,
  PublicUser,
  toPublicUser,
  updateLastLogin,
} from '../models/userModel';
import { AppError } from '../utils/AppError';
import { LoginInput, RegisterInput } from '../validators/authSchemas';
import { getOrCreateDemoUser, isDemoEmail } from './demoAccountService';

export interface AuthResult {
  user: PublicUser;
  token: string;
  expiresIn: string;
}

// Used to keep login timing similar whether or not the email exists,
// so attackers cannot discover registered emails by measuring response time.
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser-not-a-real-password', 10);

function signAccessToken(userId: string, email: string): string {
  const options: SignOptions = {
    subject: userId,
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
    algorithm: 'HS256',
  };
  return jwt.sign({ email }, env.JWT_SECRET, options);
}

export function verifyAccessToken(token: string): { id: string; email: string } {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] }) as JwtPayload;
    if (typeof payload.sub !== 'string' || typeof payload.email !== 'string') {
      throw AppError.unauthorized('Invalid session. Please log in again.', 'INVALID_TOKEN');
    }
    return { id: payload.sub, email: payload.email };
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err instanceof jwt.TokenExpiredError) {
      throw AppError.unauthorized('Your session has expired. Please log in again.', 'TOKEN_EXPIRED');
    }
    throw AppError.unauthorized('Invalid session. Please log in again.', 'INVALID_TOKEN');
  }
}

export async function register(input: RegisterInput): Promise<AuthResult> {
  if (isDemoEmail(input.email)) throw AppError.conflict('This email address is reserved', 'EMAIL_RESERVED');
  if (await findUserByEmail(input.email)) {
    throw AppError.conflict('An account with this email already exists', 'EMAIL_TAKEN');
  }
  const passwordHash = await bcrypt.hash(input.password, env.BCRYPT_ROUNDS);
  try {
    const user = await createUser(input.email, passwordHash, input.displayName ?? null);
    return { user: toPublicUser(user), token: signAccessToken(user.id, user.email), expiresIn: env.JWT_EXPIRES_IN };
  } catch (err) {
    // Two simultaneous registrations with the same email: unique violation.
    if ((err as { code?: string }).code === '23505') {
      throw AppError.conflict('An account with this email already exists', 'EMAIL_TAKEN');
    }
    throw err;
  }
}

export async function login(input: LoginInput): Promise<AuthResult> {
  const user = await findUserByEmail(input.email);
  const passwordOk = await bcrypt.compare(input.password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !passwordOk) {
    // Same message for both cases: do not reveal which part was wrong.
    throw AppError.unauthorized('Incorrect email or password', 'INVALID_CREDENTIALS');
  }
  await updateLastLogin(user.id);
  return { user: toPublicUser(user), token: signAccessToken(user.id, user.email), expiresIn: env.JWT_EXPIRES_IN };
}

/** Log in to the shared demo account (created and seeded on first use). */
export async function loginDemo(): Promise<AuthResult> {
  const user = await getOrCreateDemoUser();
  await updateLastLogin(user.id);
  return { user: toPublicUser(user), token: signAccessToken(user.id, user.email), expiresIn: env.JWT_EXPIRES_IN };
}

export async function getCurrentUser(userId: string): Promise<PublicUser> {
  const user = await findUserById(userId);
  if (!user) throw AppError.unauthorized('Account no longer exists', 'ACCOUNT_NOT_FOUND');
  return toPublicUser(user);
}

export async function deleteAccount(userId: string, password: string): Promise<void> {
  const user = await findUserById(userId);
  if (!user) throw AppError.unauthorized('Account no longer exists', 'ACCOUNT_NOT_FOUND');
  if (!(await bcrypt.compare(password, user.password_hash))) {
    throw AppError.unauthorized('Password is incorrect', 'INVALID_CREDENTIALS');
  }
  await deleteUser(userId);
}
