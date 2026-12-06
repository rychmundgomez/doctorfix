// User accounts. Secrets are hashed with PBKDF2 and never returned.
// Each account signs in with either a password (8 to 12 characters) or a PIN (4 to 6 digits).
import { ROLES } from '../constants.js';
import { ApiError, nowIso, uid } from '../helpers.js';
import { v } from '../validation.js';
import { hashPassword, verifyPassword, envAdminRow } from '../auth.js';
import { audit } from './core.js';
import { driveOn, driveSave } from '../drive.js';

const pub = ({ __row, passwordHash, failedAttempts, ...u }) => ({ ...u, credentialType: u.credentialType === 'pin' ? 'pin' : 'password', locked: !!u.lockedUntil && Date.parse(u.lockedUntil) > Date.now() });
const BUILT_IN = 'env-admin';

// The built-in administrator lives in environment variables. The first time it is edited in Settings it is copied into the
// USERS sheet (same password), so its name, password and PIN can be managed like any other account.
async function materialiseAdmin(ctx) {
  const rows = await ctx.db.read('USERS');
  const found = envAdminRow(rows, ctx.cfg);
  if (found) return found;
  const rec = { id: uid('usr'), username: ctx.cfg.adminUsername, name: 'Administrator', role: 'admin', passwordHash: ctx.cfg.adminPasswordHash, technicianId: '', active: 'yes', failedAttempts: 0, lockedUntil: '', passwordChangedAt: '', createdAt: nowIso(), lastLoginAt: '', credentialType: 'password' };
  await ctx.db.append('USERS', [rec]);
  return rec;
}

export async function list(ctx) {
  const items = (await ctx.db.read('USERS')).map(pub);
  if (ctx.cfg.adminUsername && !envAdminRow(items, ctx.cfg)) {
    items.unshift({ id: BUILT_IN, username: ctx.cfg.adminUsername, name: 'Administrator', role: 'admin', technicianId: '', active: 'yes', credentialType: 'password', locked: false, lastLoginAt: '', builtIn: true });
  }
  return { items };
}

export async function create(ctx, data) {
  const username = v.str(data.username, 'Username', { required: true, max: 40 }).toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw new ApiError(400, 'Username may only use letters, numbers, dot, dash and underscore (3+ characters)');
  if (username === ctx.cfg.adminUsername || (await ctx.db.read('USERS')).some((u) => u.username === username)) throw new ApiError(409, 'That username is taken');
  const role = v.oneOf(data.role, ROLES, 'Role');
  const technicianId = role === 'technician' ? v.id(data.technicianId, 'Technician profile') : '';
  if (technicianId && !(await ctx.db.find('TECHNICIANS', technicianId))) throw new ApiError(400, 'Technician profile not found');
  const type = v.credentialType(data.credentialType);
  const rec = {
    id: uid('usr'), username, name: v.str(data.name, 'Full name', { required: true, max: 100 }), role, passwordHash: await hashPassword(v.secret(data.secret ?? data.password, type)),
    technicianId, active: 'yes', failedAttempts: 0, lockedUntil: '', passwordChangedAt: nowIso(), createdAt: nowIso(), lastLoginAt: '', credentialType: type,
  };
  await ctx.db.append('USERS', [rec]);
  await audit(ctx, 'user.create', 'user', rec.id, `Created ${role} account ${username}`);
  return { data: pub(rec), message: 'User created' };
}

// Administrators edit any account, including their own: name, role, status, and a reset password or PIN.
export async function update(ctx, data) {
  const id = v.id(data.id, 'User');
  const cur = id === BUILT_IN ? await materialiseAdmin(ctx) : await ctx.db.find('USERS', id);
  if (!cur) throw new ApiError(404, 'User not found');
  const isMe = cur.id === ctx.user.id;
  const username = data.username === undefined ? cur.username : v.str(data.username, 'Username', { required: true, max: 40 }).toLowerCase();
  if (username !== cur.username) {
    if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw new ApiError(400, 'Username may only use letters, numbers, dot, dash and underscore (3+ characters)');
    if (((await ctx.db.read('USERS')).some((u) => u.username === username && u.id !== cur.id)) || (username === ctx.cfg.adminUsername && cur.isEnvAdmin !== 'yes' && cur.username !== ctx.cfg.adminUsername)) throw new ApiError(409, 'That username is taken');
  }
  const role = v.oneOf(data.role, ROLES, 'Role');
  const active = v.bool(data.active);
  if (isMe && (role !== 'admin' || !active)) throw new ApiError(400, 'You cannot remove your own admin access or disable your own account');
  const patch = { username, name: v.str(data.name, 'Full name', { required: true, max: 100 }), role, technicianId: role === 'technician' ? v.id(data.technicianId, 'Technician profile') : '', active: active ? 'yes' : 'no' };
  if (cur.username === ctx.cfg.adminUsername) patch.isEnvAdmin = 'yes';
  if (data.unlock) { patch.failedAttempts = 0; patch.lockedUntil = ''; }
  const secret = data.secret ?? data.password;
  const reset = !!secret;
  if (reset) {
    const type = v.credentialType(data.credentialType);
    patch.passwordHash = await hashPassword(v.secret(secret, type, type === 'pin' ? 'PIN' : 'Password'));
    patch.credentialType = type;
    patch.passwordChangedAt = nowIso();
    patch.failedAttempts = 0;
    patch.lockedUntil = '';
  }
  const rec = await ctx.db.update('USERS', cur.id, patch);
  await audit(ctx, 'user.update', 'user', cur.id, `Updated account ${cur.username}${username !== cur.username ? ` (renamed to ${username})` : ''}${reset ? ` (${patch.credentialType} reset)` : ''}${patch.active === 'no' ? ' (disabled)' : ''}`);
  return { data: { ...pub(rec), signOut: isMe && (reset || username !== cur.username) }, message: isMe && reset ? 'Saved. Please sign in again.' : 'User saved' };
}

// Anyone can change their own password or PIN, and switch between the two. The current one is required.
export async function changeCredential(ctx, data) {
  let cur;
  if (ctx.user.id === BUILT_IN) {
    if (!(await verifyPassword(String(data.current || ''), ctx.cfg.adminPasswordHash))) throw new ApiError(400, 'Your current password or PIN is not correct');
    cur = await materialiseAdmin(ctx);
  } else {
    cur = await ctx.db.find('USERS', ctx.user.id);
    if (!cur || !(await verifyPassword(String(data.current || ''), cur.passwordHash))) throw new ApiError(400, 'Your current password or PIN is not correct');
  }
  const type = v.credentialType(data.type);
  await ctx.db.update('USERS', cur.id, { passwordHash: await hashPassword(v.secret(data.secret, type, type === 'pin' ? 'New PIN' : 'New password')), credentialType: type, passwordChangedAt: nowIso() });
  await audit(ctx, 'auth.changeCredential', 'user', cur.id, `Changed own ${type}`);
  return { data: { signOut: true }, message: `${type === 'pin' ? 'PIN' : 'Password'} changed. Please sign in again.` };
}

// Profile photo. Everyone sets their own; admins can set or clear anyone's (data.id).
export async function setAvatar(ctx, data) {
  const avatar = v.avatar(data.avatar);
  const target = data.id && data.id !== ctx.user.id ? data.id : ctx.user.id;
  if (target !== ctx.user.id && ctx.user.role !== 'admin') throw new ApiError(403, 'Only an administrator can change another person\'s photo');
  const cur = target === BUILT_IN ? await materialiseAdmin(ctx) : await ctx.db.find('USERS', target);
  if (!cur) throw new ApiError(404, 'User not found');
  const rec = await ctx.db.update('USERS', cur.id, { avatar });
  if (avatar && driveOn(ctx.cfg)) { try { await driveSave(ctx.cfg, { folder: 'Profile pictures', name: `${cur.username}-${Date.now()}.jpg`, dataUrl: avatar }); } catch { /* the photo is saved in the sheet either way */ } }
  await audit(ctx, 'user.avatar', 'user', cur.id, `${avatar ? 'Set' : 'Removed'} profile photo for ${cur.username}`);
  return { data: pub(rec), message: avatar ? 'Photo saved' : 'Photo removed' };
}
