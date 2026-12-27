import { Hono } from 'hono';
import {
  CreateListSchema,
  CreateSavedFilterSchema,
  TitleStatePatchSchema,
  UserPreferencesPatchSchema,
  FilterASTSchema,
} from '@watchindex/shared';
import type { AppVariables, Env } from '../env.js';
import { rowToUserProfile } from '../auth.js';
import { hydrateTitleSummaries } from '../hydration.js';

export const userRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

userRoutes.get('/me', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const membersRes = await db.execute(
    'SELECT user_id, display_name, email, role, default_country, theme_mode, color_palette, archival_plates_only FROM users ORDER BY display_name ASC',
  );
  return c.json({
    profile: user,
    household: membersRes.rows.map((r) => rowToUserProfile(r as unknown as Record<string, unknown>)),
  });
});

userRoutes.patch('/me', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = UserPreferencesPatchSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid preferences update', details: parsed.error.flatten() }, 400);
  }
  const patch = parsed.data;
  const sets: string[] = [];
  const args: Array<string | number> = [];

  if (patch.displayName !== undefined) {
    sets.push('display_name = ?');
    args.push(patch.displayName);
  }
  if (patch.defaultCountry !== undefined) {
    sets.push('default_country = ?');
    args.push(patch.defaultCountry);
  }
  if (patch.themeMode !== undefined) {
    sets.push('theme_mode = ?');
    args.push(patch.themeMode);
  }
  if (patch.colorPalette !== undefined) {
    sets.push('color_palette = ?');
    args.push(patch.colorPalette);
  }
  if (patch.archivalPlatesOnly !== undefined) {
    sets.push('archival_plates_only = ?');
    args.push(patch.archivalPlatesOnly ? 1 : 0);
  }

  if (sets.length) {
    args.push(user.userId);
    await db.execute({ sql: `UPDATE users SET ${sets.join(', ')} WHERE user_id = ?`, args });
  }

  const updated = await db.execute({
    sql: 'SELECT user_id, email, display_name, role, default_country, theme_mode, color_palette, archival_plates_only FROM users WHERE user_id = ?',
    args: [user.userId],
  });
  return c.json({ profile: rowToUserProfile(updated.rows[0] as unknown as Record<string, unknown>) });
});

userRoutes.patch('/me/titles/:uid', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const uid = Number(c.req.param('uid'));
  if (!Number.isInteger(uid) || uid <= 0) {
    return c.json({ error: 'Invalid title uid' }, 400);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = TitleStatePatchSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid title state payload', details: parsed.error.flatten() }, 400);
  }

  const existing = await db.execute({
    sql: 'SELECT status, rating, is_favorite, progress_ep, note FROM user_title_state WHERE user_id = ? AND uid = ?',
    args: [user.userId, uid],
  });
  const cur = existing.rows[0] as unknown as Record<string, unknown> | undefined;

  const status = parsed.data.status !== undefined ? parsed.data.status : (cur?.status ? String(cur.status) : null);
  const rating = parsed.data.rating !== undefined ? parsed.data.rating : (cur?.rating !== null && cur?.rating !== undefined ? Number(cur.rating) : null);
  const isFavorite = parsed.data.isFavorite !== undefined ? (parsed.data.isFavorite ? 1 : 0) : Number(cur?.is_favorite ?? 0);
  const progressEp = parsed.data.progressEp !== undefined ? parsed.data.progressEp : (cur?.progress_ep !== null && cur?.progress_ep !== undefined ? Number(cur.progress_ep) : null);
  const note = parsed.data.note !== undefined ? parsed.data.note : (cur?.note ? String(cur.note) : null);

  await db.execute({
    sql: `INSERT INTO user_title_state (user_id, uid, status, rating, is_favorite, progress_ep, note, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
          ON CONFLICT(user_id, uid) DO UPDATE SET
            status = excluded.status,
            rating = excluded.rating,
            is_favorite = excluded.is_favorite,
            progress_ep = excluded.progress_ep,
            note = excluded.note,
            updated_at = CURRENT_TIMESTAMP`,
    args: [user.userId, uid, status, rating, isFavorite, progressEp, note],
  });

  return c.json({
    state: {
      uid,
      status,
      rating,
      isFavorite: isFavorite === 1,
      progressEp,
      note,
    },
  });
});

// Lists & Smart Shelves
userRoutes.get('/lists', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const membersRes = await db.execute('SELECT COUNT(*) AS cnt FROM users');
  const householdSize = Math.max(1, Number(membersRes.rows[0]?.cnt ?? 1));

  const listsRes = await db.execute({
    sql: `SELECT l.list_id, l.owner_id, u.display_name AS owner_name, l.name, l.description, l.visibility, l.created_at, l.updated_at
          FROM lists l
          JOIN users u ON u.user_id = l.owner_id
          WHERE l.visibility = 'shared' OR l.owner_id = ?
          ORDER BY l.updated_at DESC, l.name ASC`,
    args: [user.userId],
  });

  const lists = [];
  for (const l of listsRes.rows) {
    const itemsRes = await db.execute({
      sql: `SELECT t.* FROM list_items li JOIN titles t ON t.uid = li.uid WHERE li.list_id = ? ORDER BY li.position ASC, li.added_at DESC`,
      args: [String(l.list_id)],
    });
    const items = await hydrateTitleSummaries(
      db,
      itemsRes.rows as unknown as Array<Record<string, unknown>>,
      user.defaultCountry,
      user.userId,
      householdSize,
    );
    lists.push({
      listId: String(l.list_id),
      ownerId: String(l.owner_id),
      ownerName: String(l.owner_name),
      name: String(l.name),
      description: String(l.description ?? ''),
      visibility: String(l.visibility) as 'shared' | 'private',
      itemCount: items.length,
      items,
      updatedAt: String(l.updated_at),
    });
  }
  return c.json({ lists });
});

userRoutes.post('/lists', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = CreateListSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid list payload', details: parsed.error.flatten() }, 400);
  }
  const listId = makeId('lst');
  await db.execute({
    sql: `INSERT INTO lists (list_id, owner_id, name, description, visibility) VALUES (?, ?, ?, ?, ?)`,
    args: [listId, user.userId, parsed.data.name, parsed.data.description, parsed.data.visibility],
  });
  let pos = 0;
  for (const uid of parsed.data.uids) {
    await db.execute({
      sql: 'INSERT OR IGNORE INTO list_items (list_id, uid, position) VALUES (?, ?, ?)',
      args: [listId, uid, pos++],
    });
  }
  return c.json({ listId }, 201);
});

userRoutes.post('/lists/:id/items', async (c) => {
  const db = c.get('db');
  const listId = c.req.param('id');
  const body = (await c.req.json().catch(() => ({}))) as { uid?: number };
  const uid = Number(body.uid);
  if (!Number.isInteger(uid) || uid <= 0) {
    return c.json({ error: 'Invalid title uid' }, 400);
  }
  const posRes = await db.execute({ sql: 'SELECT COALESCE(MAX(position), -1) + 1 AS next_pos FROM list_items WHERE list_id = ?', args: [listId] });
  const nextPos = Number(posRes.rows[0]?.next_pos ?? 0);
  await db.execute({
    sql: 'INSERT OR IGNORE INTO list_items (list_id, uid, position) VALUES (?, ?, ?)',
    args: [listId, uid, nextPos],
  });
  await db.execute({ sql: 'UPDATE lists SET updated_at = CURRENT_TIMESTAMP WHERE list_id = ?', args: [listId] });
  return c.json({ ok: true, listId, uid });
});

userRoutes.delete('/lists/:id/items/:uid', async (c) => {
  const db = c.get('db');
  const listId = c.req.param('id');
  const uid = Number(c.req.param('uid'));
  await db.execute({ sql: 'DELETE FROM list_items WHERE list_id = ? AND uid = ?', args: [listId, uid] });
  return c.json({ ok: true });
});

userRoutes.delete('/lists/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const listId = c.req.param('id');
  await db.execute({
    sql: 'DELETE FROM lists WHERE list_id = ? AND (owner_id = ? OR ? = \'admin\')',
    args: [listId, user.userId, user.role],
  });
  return c.json({ ok: true });
});

// Smart Shelves (saved filter ASTs)
userRoutes.get('/saved-filters', async (c) => {
  const db = c.get('db');
  const res = await db.execute(
    `SELECT sf.filter_id, sf.user_id, u.display_name AS owner_name, sf.name, sf.description, sf.query_ast_json, sf.is_pinned, sf.created_at
     FROM saved_filters sf
     JOIN users u ON u.user_id = sf.user_id
     ORDER BY sf.is_pinned DESC, sf.created_at DESC`,
  );
  return c.json({
    savedFilters: res.rows.map((r) => {
      let queryAst = FilterASTSchema.parse({});
      try {
        queryAst = FilterASTSchema.parse(JSON.parse(String(r.query_ast_json)));
      } catch {
        // default
      }
      return {
        filterId: String(r.filter_id),
        userId: String(r.user_id),
        ownerName: String(r.owner_name),
        name: String(r.name),
        description: String(r.description ?? ''),
        queryAst,
        isPinned: Number(r.is_pinned ?? 0) === 1,
        createdAt: String(r.created_at),
      };
    }),
  });
});

userRoutes.post('/saved-filters', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = CreateSavedFilterSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid smart shelf payload', details: parsed.error.flatten() }, 400);
  }
  const filterId = makeId('shf');
  await db.execute({
    sql: `INSERT INTO saved_filters (filter_id, user_id, name, description, query_ast_json, is_pinned)
          VALUES (?, ?, ?, ?, ?, ?)`,
    args: [filterId, user.userId, parsed.data.name, parsed.data.description, JSON.stringify(parsed.data.queryAst), parsed.data.isPinned ? 1 : 0],
  });
  return c.json({ filterId }, 201);
});

userRoutes.delete('/saved-filters/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const filterId = c.req.param('id');
  await db.execute({
    sql: 'DELETE FROM saved_filters WHERE filter_id = ? AND (user_id = ? OR ? = \'admin\')',
    args: [filterId, user.userId, user.role],
  });
  return c.json({ ok: true });
});
