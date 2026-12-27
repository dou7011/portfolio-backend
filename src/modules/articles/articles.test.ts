import { beforeEach, describe, expect, it } from 'vitest';
import { readSql, type TestDb } from '../../testing/createTestDb';
import { OWNER_ID, createSeededDb, sendRequest } from '../../testing/testApi';
import articlesApp from './articles.route';

const STORED_FORMAT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

describe('articles', () => {
  let db: TestDb;

  const write = (method: string, path: string, body: object) =>
    sendRequest(articlesApp, db, path, { userId: OWNER_ID, method, body });
  const slugs = async (path: string, userId?: number) => {
    const response = await sendRequest(articlesApp, db, path, { userId });
    const json = (await response.json()) as { data: { data: { slug: string }[] } };
    return json.data.data.map((article) => article.slug);
  };
  const addArticle = (slug: string, publishedAt: string | null) =>
    db.sqlite
      .prepare('INSERT INTO articles (slug, title, content, is_published, published_at) VALUES (?, ?, ?, ?, ?)')
      .run(slug, slug, 'content', publishedAt ? 1 : 0, publishedAt);
  const publishedAt = (slug: string) =>
    db.sqlite.prepare('SELECT published_at FROM articles WHERE slug = ?').get(slug).published_at;

  beforeEach(() => {
    db = createSeededDb();
    db.sqlite.exec('DELETE FROM articles');
  });

  it('finds and sorts every article of a day after the date format migration', async () => {
    addArticle('late', '2026-09-29 05:55:58');
    addArticle('middle', '2026-09-29T03:28:35.199Z');
    addArticle('early', '2026-09-29 02:49:41');
    addArticle('next-day', '2026-09-30 07:29:58');
    const migration = readSql('migrations/0002_normalize_published_at.sql');
    db.sqlite.exec(migration);
    db.sqlite.exec(migration); // 重複執行不應再改變資料

    const day = 'startTime=2026-09-29T00:00:00.000Z&endTime=2026-09-29T23:59:59.999Z';
    expect(await slugs(`/?${day}`)).toEqual(['late', 'middle', 'early']);
    expect(publishedAt('late')).toBe('2026-09-29T05:55:58.000Z');
    expect(publishedAt('middle')).toBe('2026-09-29T03:28:35.199Z');
  });

  it('accepts time ranges with a timezone offset', async () => {
    addArticle('taipei-midnight', '2026-09-28T16:00:00.000Z');
    addArticle('previous-day', '2026-09-28T15:59:59.999Z');
    const range = new URLSearchParams({
      startTime: '2026-09-29T00:00:00+08:00',
      endTime: '2026-09-29T23:59:59+08:00'
    });
    expect(await slugs(`/?${range}`)).toEqual(['taipei-midnight']);
  });

  it('stores the same date format when creating and when publishing later', async () => {
    const body = { slug: 'created', title: 't', type: 'blog', content: 'c', is_published: true };
    await write('POST', '/', body);
    expect(publishedAt('created')).toMatch(STORED_FORMAT);

    addArticle('draft', null);
    const { id } = db.sqlite.prepare("SELECT id FROM articles WHERE slug = 'draft'").get();
    const update = { ...body, slug: 'draft' };
    expect((await write('PUT', `/${id}`, update)).status).toBe(200);
    const firstPublishedAt = publishedAt('draft');
    expect(firstPublishedAt).toMatch(STORED_FORMAT);

    await write('PUT', `/${id}`, update);
    expect(publishedAt('draft')).toBe(firstPublishedAt);
    expect((await write('PUT', '/999', update)).status).toBe(404);
  });

  it('lists drafts first for editors, and never for visitors', async () => {
    addArticle('published', '2026-09-29T00:00:00.000Z');
    addArticle('draft', null);
    expect(await slugs('/?is_published=all', OWNER_ID)).toEqual(['draft', 'published']);
    expect(await slugs('/?is_published=false', OWNER_ID)).toEqual(['draft']);
    expect(await slugs('/', OWNER_ID)).toEqual(['published']);
    expect(await slugs('/?is_published=all')).toEqual(['published']);
    expect(await slugs('/?is_published=0')).toEqual(['published']);

    const invalid = await sendRequest(articlesApp, db, '/?is_published=maybe', { userId: OWNER_ID });
    expect(invalid.status).toBe(400);
  });
});
