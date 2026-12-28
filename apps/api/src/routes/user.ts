import { Hono } from 'hono';
import {
  CreateListSchema,
  CreateSavedFilterSchema,
  FilterASTSchema,
  TitleStatePatchSchema,
  UpdateSavedFilterSchema,
  UserPreferencesPatchSchema,
} from '@watchindex/shared';
import type { AppVariables, Env } from '../env.js';
import { USER_SELECT_COLS, rowToUserProfile } from '../auth.js';
import { hydrateTitleSummaries } from '../hydration.js';
import { buildFilterQuery } from '../sql-builder.js';

export const userRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

// Strict individual profile only — never lists other users.
userRoutes.get('/me', async (c) => {
  const user = c.get('user');
  return c.json({ profile: user });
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
  if (patch.archivalPlatesOnly !== undefined) {
    sets.push('archival_plates_only = ?');
    args.push(patch.archivalPlatesOnly ? 1 : 0);
  }
  if (patch.themePrefs) {
    if (patch.themePrefs.accent !== undefined) {
      sets.push('theme_accent = ?');
      args.push(patch.themePrefs.accent);
    }
    if (patch.themePrefs.page !== undefined) {
      sets.push('theme_page = ?');
      args.push(patch.themePrefs.page);
    }
    if (patch.themePrefs.adaptive !== undefined) {
      sets.push('theme_adaptive = ?');
      args.push(patch.themePrefs.adaptive ? 1 : 0);
    }
    if (patch.themePrefs.strength !== undefined) {
      sets.push('theme_strength = ?');
      args.push(Math.min(100, Math.max(0, Math.round(patch.themePrefs.strength))));
    }
    if (patch.themePrefs.imageColor !== undefined) {
      sets.push('theme_image_color = ?');
      args.push(patch.themePrefs.imageColor);
    }
  }

  if (sets.length) {
    args.push(user.userId);
    await db.execute({ sql: `UPDATE users SET ${sets.join(', ')} WHERE user_id = ?`, args });
  }

  const updated = await db.execute({
    sql: `SELECT ${USER_SELECT_COLS} FROM users WHERE user_id = ?`,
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

  const status = parsed.data.status !== undefined ? parsed.data.status : cur?.status ? String(cur.status) : null;
  const rating =
    parsed.data.rating !== undefined
      ? parsed.data.rating
      : cur?.rating !== null && cur?.rating !== undefined
        ? Number(cur.rating)
        : null;
  const isFavorite =
    parsed.data.isFavorite !== undefined ? (parsed.data.isFavorite ? 1 : 0) : Number(cur?.is_favorite ?? 0);
  const progressEp =
    parsed.data.progressEp !== undefined
      ? parsed.data.progressEp
      : cur?.progress_ep !== null && cur?.progress_ep !== undefined
        ? Number(cur.progress_ep)
        : null;
  const note = parsed.data.note !== undefined ? parsed.data.note : cur?.note ? String(cur.note) : null;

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

// Strictly private personal Lists (owner_id = requesting user ONLY)
userRoutes.get('/lists', async (c) => {
  const db = c.get('db');
  const user = c.get('user');

  const listsRes = await db.execute({
    sql: `SELECT list_id, owner_id, name, description, created_at, updated_at
          FROM lists
          WHERE owner_id = ?
          ORDER BY updated_at DESC, name ASC`,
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
    );
    lists.push({
      listId: String(l.list_id),
      ownerId: String(l.owner_id),
      name: String(l.name),
      description: String(l.description ?? ''),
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
    sql: `INSERT INTO lists (list_id, owner_id, name, description, visibility) VALUES (?, ?, ?, ?, 'private')`,
    args: [listId, user.userId, parsed.data.name, parsed.data.description],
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
  const user = c.get('user');
  const listId = c.req.param('id');
  const body = (await c.req.json().catch(() => ({}))) as { uid?: number };
  const uid = Number(body.uid);
  if (!Number.isInteger(uid) || uid <= 0) {
    return c.json({ error: 'Invalid title uid' }, 400);
  }
  const owns = await db.execute({
    sql: 'SELECT list_id FROM lists WHERE list_id = ? AND owner_id = ? LIMIT 1',
    args: [listId, user.userId],
  });
  if (!owns.rows.length) {
    return c.json({ error: 'List not found' }, 404);
  }
  const posRes = await db.execute({
    sql: 'SELECT COALESCE(MAX(position), -1) + 1 AS next_pos FROM list_items WHERE list_id = ?',
    args: [listId],
  });
  const nextPos = Number(posRes.rows[0]?.next_pos ?? 0);
  await db.execute({
    sql: 'INSERT OR IGNORE INTO list_items (list_id, uid, position) VALUES (?, ?, ?)',
    args: [listId, uid, nextPos],
  });
  await db.execute({
    sql: 'UPDATE lists SET updated_at = CURRENT_TIMESTAMP WHERE list_id = ? AND owner_id = ?',
    args: [listId, user.userId],
  });
  return c.json({ ok: true, listId, uid });
});

userRoutes.delete('/lists/:id/items/:uid', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const listId = c.req.param('id');
  const uid = Number(c.req.param('uid'));
  const owns = await db.execute({
    sql: 'SELECT list_id FROM lists WHERE list_id = ? AND owner_id = ? LIMIT 1',
    args: [listId, user.userId],
  });
  if (!owns.rows.length) {
    return c.json({ error: 'List not found' }, 404);
  }
  await db.execute({ sql: 'DELETE FROM list_items WHERE list_id = ? AND uid = ?', args: [listId, uid] });
  return c.json({ ok: true });
});

userRoutes.delete('/lists/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const listId = c.req.param('id');
  const res = await db.execute({
    sql: 'DELETE FROM lists WHERE list_id = ? AND owner_id = ?',
    args: [listId, user.userId],
  });
  if ((res.rowsAffected ?? 0) === 0) {
    return c.json({ error: 'List not found' }, 404);
  }
  return c.json({ ok: true });
});

// Strictly private Smart Shelves (user_id = requesting user ONLY, with live matching count)
userRoutes.get('/saved-filters', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const res = await db.execute({
    sql: `SELECT filter_id, user_id, name, description, query_ast_json, is_pinned, created_at
          FROM saved_filters
          WHERE user_id = ?
          ORDER BY is_pinned DESC, created_at DESC`,
    args: [user.userId],
  });

  const parsedRows = res.rows.map((r) => {
    let queryAst = FilterASTSchema.parse({});
    try {
      queryAst = FilterASTSchema.parse(JSON.parse(String(r.query_ast_json)));
    } catch {
      // fall back to default AST if legacy row is unreadable
    }
    return {
      filterId: String(r.filter_id),
      userId: String(r.user_id),
      name: String(r.name),
      description: String(r.description ?? ''),
      queryAst,
      isPinned: Number(r.is_pinned ?? 0) === 1,
      createdAt: String(r.created_at),
    };
  });

  const counts: number[] = [];
  if (parsedRows.length) {
    const countQueries = parsedRows.map((sf) => {
      const built = buildFilterQuery(sf.queryAst, user.userId);
      return {
        sql: `SELECT COUNT(*) AS total FROM titles t ${built.whereSql}`,
        args: built.args,
      };
    });
    const batchRes = await db.batch(countQueries, 'read');
    for (const br of batchRes) {
      counts.push(Number(br.rows[0]?.total ?? 0));
    }
  }

  return c.json({
    savedFilters: parsedRows.map((sf, idx) => ({
      ...sf,
      count: counts[idx] ?? 0,
    })),
  });
});

userRoutes.get('/saved-filters/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const filterId = c.req.param('id');
  const res = await db.execute({
    sql: `SELECT filter_id, user_id, name, description, query_ast_json, is_pinned, created_at
          FROM saved_filters
          WHERE filter_id = ? AND user_id = ?
          LIMIT 1`,
    args: [filterId, user.userId],
  });
  if (!res.rows.length) {
    return c.json({ error: 'Smart shelf not found' }, 404);
  }
  const r = res.rows[0];
  let queryAst = FilterASTSchema.parse({});
  try {
    queryAst = FilterASTSchema.parse(JSON.parse(String(r.query_ast_json)));
  } catch {
    // default
  }
  const built = buildFilterQuery(queryAst, user.userId);
  const countRes = await db.execute({
    sql: `SELECT COUNT(*) AS total FROM titles t ${built.whereSql}`,
    args: built.args,
  });

  return c.json({
    savedFilter: {
      filterId: String(r.filter_id),
      userId: String(r.user_id),
      name: String(r.name),
      description: String(r.description ?? ''),
      queryAst,
      isPinned: Number(r.is_pinned ?? 0) === 1,
      createdAt: String(r.created_at),
      count: Number(countRes.rows[0]?.total ?? 0),
    },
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
    args: [
      filterId,
      user.userId,
      parsed.data.name,
      parsed.data.description,
      JSON.stringify(parsed.data.queryAst),
      parsed.data.isPinned ? 1 : 0,
    ],
  });
  return c.json({ filterId }, 201);
});

userRoutes.patch('/saved-filters/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const filterId = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = UpdateSavedFilterSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid smart shelf update', details: parsed.error.flatten() }, 400);
  }
  const owns = await db.execute({
    sql: 'SELECT filter_id FROM saved_filters WHERE filter_id = ? AND user_id = ? LIMIT 1',
    args: [filterId, user.userId],
  });
  if (!owns.rows.length) {
    return c.json({ error: 'Smart shelf not found' }, 404);
  }

  const sets: string[] = [];
  const args: Array<string | number> = [];
  if (parsed.data.name !== undefined) {
    sets.push('name = ?');
    args.push(parsed.data.name);
  }
  if (parsed.data.description !== undefined) {
    sets.push('description = ?');
    args.push(parsed.data.description);
  }
  if (parsed.data.queryAst !== undefined) {
    sets.push('query_ast_json = ?');
    args.push(JSON.stringify(parsed.data.queryAst));
  }
  if (parsed.data.isPinned !== undefined) {
    sets.push('is_pinned = ?');
    args.push(parsed.data.isPinned ? 1 : 0);
  }
  if (sets.length) {
    args.push(filterId, user.userId);
    await db.execute({
      sql: `UPDATE saved_filters SET ${sets.join(', ')} WHERE filter_id = ? AND user_id = ?`,
      args,
    });
  }
  return c.json({ ok: true, filterId });
});

userRoutes.delete('/saved-filters/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const filterId = c.req.param('id');
  const res = await db.execute({
    sql: 'DELETE FROM saved_filters WHERE filter_id = ? AND user_id = ?',
    args: [filterId, user.userId],
  });
  if ((res.rowsAffected ?? 0) === 0) {
    return c.json({ error: 'Smart shelf not found' }, 404);
  }
  return c.json({ ok: true });
});
