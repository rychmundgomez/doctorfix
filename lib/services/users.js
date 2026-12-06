// User accounts (administrators only). Passwords are hashed with PBKDF2 and never returned.
import { ROLES } from '../constants.js';
import { ApiError, nowIso, uid } from '../helpers.js';
import { v } from '../validation.js';
import { hashPassword, verifyPassword } from '../auth.js';
import { audit } from './core.js';

const pub = ({ __row, passwordHash, failedAttempts, ...u }) => ({ ...u, locked: !!u.lockedUntil && Date.parse(u.lockedUntil) > Date.now() });

export async function list(ctx) {
  return { items: (await ctx.db.read('USERS')).map(pub), builtIn: { username: ctx.cfg.adminUsername } };
}

export async function create(ctx, data) {
  const username = v.str(data.username, 'Username', { required: true, max: 40 }).toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw new ApiError(400, 'Username may only use letters, numbers, dot, dash and underscore (3+ characters)');
  if (username === ctx.cfg.adminUsername || (await ctx.db.read('USERS')).some((u) => u.username === username)) throw new ApiError(409, 'That username is taken');
  const role = v.oneOf(data.role, ROLES, 'Role');
  const technicianId = role === 'technician' ? v.id(data.technicianId, 'Technician profile') : '';
  if (technicianId && !(await ctx.db.find('TECHNICIANS', technicianId))) throw new ApiError(400, 'Technician profile not found');
  const rec = {
    id: uid('usr'), username, name: v.str(data.name, 'Full name', { required: true, max: 100 }), role, passwordHash: await hashPassword(v.password(data.password)),
    technicianId, active: 'yes', failedAttempts: 0, lockedUntil: '', passwordChangedAt: nowIso(), createdAt: nowIso(), lastLoginAt: '',
  };
  await ctx.db.append('USERS', [rec]);
  await audit(ctx, 'user.create', 'user', rec.id, `Created ${role} account ${username}`);
  return { data: pub(rec), message: 'User created' };
}

export async function update(ctx, data) {
  const id = v.id(data.id, 'User');
  const cur = await ctx.db.find('USERS', id);
  if (!cur) throw new ApiError(404, 'User not found');
  const role = v.oneOf(data.role, ROLES, 'Role');
  const patch = { name: v.str(data.name, 'Full name', { required: true, max: 100 }), role, technicianId: role === 'technician' ? v.id(data.technicianId, 'Technician profile') : '', active: v.bool(data.active) ? 'yes' : 'no' };
  if (data.unlock) { patch.failedAttempts = 0; patch.lockedUntil = ''; }
  if (data.password) { patch.passwordHash = await hashPassword(v.password(data.password)); patch.passwordChangedAt = nowIso(); }
  const rec = await ctx.db.update('USERS', id, patch);
  await audit(ctx, 'user.update', 'user', id, `Updated account ${cur.username}${data.password ? ' (password reset)' : ''}${patch.active === 'no' ? ' (disabled)' : ''}`);
  return { data: pub(rec), message: 'User updated' };
}

export async function changePassword(ctx, data) {
  if (ctx.user.builtIn) throw new ApiError(400, 'The built-in administrator password is changed in Cloudflare (ADMIN_PASSWORD_HASH).');
  const cur = await ctx.db.find('USERS', ctx.user.id);
  if (!cur || !(await verifyPassword(String(data.current || ''), cur.passwordHash))) throw new ApiError(400, 'Your current password is not correct');
  await ctx.db.update('USERS', cur.id, { passwordHash: await hashPassword(v.password(data.password, 'New password')), passwordChangedAt: nowIso() });
  await audit(ctx, 'auth.changePassword', 'user', cur.id, 'Changed own password');
  return { data: { signOut: true }, message: 'Password changed. Please sign in again.' };
}
