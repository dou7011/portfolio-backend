// 文章模組的控制器，負責處理文章相關的 HTTP 請求，並呼叫對應的服務層邏輯。
import { Context } from 'hono';
import type { AppEnv } from '../../types';
import { PERMISSIONS } from '../../constants/permissions';
import { logger } from '../../utils/logger';
import { fail, ok } from '../../utils/response';
import { parseJsonBody } from '../../utils/parseJsonBody';
import { isOptionalHttpUrl } from '../../utils/isHttpUrl';
import {
  getArticlesService,
  getArticleBySlugService,
  incrementArticleViewCountService,
  createArticleService,
  updateArticleService,
  deleteArticleService,
  type ArticlePayload,
  type PublishStatus
} from './articles.service';

const PUBLISH_STATUS_BY_QUERY = new Map<string, PublishStatus>([
  ['0', 'draft'],
  ['false', 'draft'],
  ['1', 'published'],
  ['true', 'published'],
  ['all', 'all']
]);

// published_at 以字串比較大小，查詢條件必須和儲存格式一致 (YYYY-MM-DDTHH:MM:SS.sssZ)
const toStoredTime = (value?: string) => (value ? new Date(value).toISOString() : undefined);

/**
 * 取得已發布的文章/作品列表，支持分頁
 */
export const getArticlesController = async (c: Context<AppEnv>) => {
  try {
    const user = c.get('user');
    const canViewDrafts = user?.permissions.includes(PERMISSIONS.ARTICLE_WRITE) ?? false;

    const type = c.req.query('type');
    const tag = c.req.query('tag');

    // 無查看草稿權限時強制只查詢已發布文章；有權限時仍預設只查詢已發布文章，all 才包含草稿。
    const publishedQuery = c.req.query('is_published');
    let status: PublishStatus = 'published';
    if (canViewDrafts && publishedQuery !== undefined) {
      const requestedStatus = PUBLISH_STATUS_BY_QUERY.get(publishedQuery);
      if (!requestedStatus) {
        return fail(c, 400, 'BAD_REQUEST', 'is_published 必須為 0、1、false、true 或 all');
      }
      status = requestedStatus;
    }

    // 解析 pageSize 參數（每頁文章數，預設 10，最多 100）
    const pageSizeQuery = c.req.query('pageSize');
    const pageSize = pageSizeQuery ? Math.min(Math.max(parseInt(pageSizeQuery, 10), 1), 100) : 10;

    // 解析 page 參數（第幾頁，預設 1）
    const pageQuery = c.req.query('page');
    const page = pageQuery ? Math.max(parseInt(pageQuery, 10), 1) : 1;

    const startTime = c.req.query('startTime');
    const endTime = c.req.query('endTime');
    if ((startTime && Number.isNaN(Date.parse(startTime))) || (endTime && Number.isNaN(Date.parse(endTime)))) {
      return fail(c, 400, 'BAD_REQUEST', 'startTime 與 endTime 必須為有效的 ISO 8601 時間');
    }
    if (startTime && endTime && new Date(startTime) > new Date(endTime)) {
      return fail(c, 400, 'BAD_REQUEST', 'startTime 不可晚於 endTime');
    }

    const offset = (page - 1) * pageSize;

    const db = c.env.DB;
    const result = await getArticlesService(db, {
      type,
      tag,
      status,
      limit: pageSize,
      offset,
      startTime: toStoredTime(startTime),
      endTime: toStoredTime(endTime)
    });

    return ok(c, { data: result });
  } catch (error: any) {
    logger.error('getArticlesController', error);
    return fail(c, 500, 'INTERNAL_ERROR', '伺服器錯誤，無法取得資料');
  }
};

/**
 * 透過 slug 取得單篇文章詳細內容
 */
export const getArticleBySlugController = async (c: Context<AppEnv>) => {
  try {
    const slug = c.req.param('slug');
    if (!slug) {
      return fail(c, 400, 'BAD_REQUEST', '缺少必要的文章識別碼 (slug)');
    }
    const db = c.env.DB;

    const user = c.get('user');
    const canViewDrafts = user?.permissions.includes(PERMISSIONS.ARTICLE_WRITE) ?? false;
    const article = await getArticleBySlugService(db, slug, canViewDrafts);

    if (!article) {
      return fail(c, 404, 'NOT_FOUND', '找不到該文章或專案');
    }

    return ok(c, { data: article });
  } catch (error: any) {
    logger.error('getArticleBySlugController', error);
    return fail(c, 500, 'INTERNAL_ERROR', '伺服器錯誤，無法取得資料');
  }
};

/**
 * 記錄一次有效閱讀（前端確認停留夠久或已讀到底才會呼叫），瀏覽次數 +1
 */
export const recordArticleViewController = async (c: Context<AppEnv>) => {
  try {
    const slug = c.req.param('slug');
    if (!slug) {
      return fail(c, 400, 'BAD_REQUEST', '缺少必要的文章識別碼 (slug)');
    }

    const updated = await incrementArticleViewCountService(c.env.DB, slug);
    if (!updated) {
      return fail(c, 404, 'NOT_FOUND', '找不到該文章或專案');
    }

    return ok(c, { data: null });
  } catch (error: any) {
    logger.error('recordArticleViewController', error);
    return fail(c, 500, 'INTERNAL_ERROR', '伺服器錯誤，無法記錄瀏覽次數');
  }
};

/**
 * 新增文章 (需權限)
 */
export const createArticleController = async (c: Context<AppEnv>) => {
  const body = await parseJsonBody<Partial<ArticlePayload>>(c);
  if (!body) {
    return fail(c, 400, 'BAD_REQUEST', '請提供有效的 JSON 請求內容');
  }

  if (!isValidArticlePayload(body)) {
    return fail(c, 400, 'BAD_REQUEST', '文章欄位格式或長度不正確');
  }

  try {
    const db = c.env.DB;
    const newArticle = await createArticleService(db, body as ArticlePayload);

    return ok(c, { message: '文章建立成功', data: newArticle });
  } catch (error: any) {
    logger.error('createArticleController', error);
    if (error.message?.includes('UNIQUE constraint failed')) {
      return fail(c, 409, 'CONFLICT', '這個 slug 已經被使用過了，請換一個');
    }
    return fail(c, 500, 'INTERNAL_ERROR', '建立文章失敗');
  }
};

/**
 * 更新文章 (需權限)
 */
export const updateArticleController = async (c: Context<AppEnv>) => {
  try {
    const id = c.req.param('id');
    if (!id) return fail(c, 400, 'BAD_REQUEST', '缺少要更新的文章 ID');

    const body = await parseJsonBody<Partial<ArticlePayload>>(c);
    if (!body) {
      return fail(c, 400, 'BAD_REQUEST', '請提供有效的 JSON 請求內容');
    }

    if (!isValidArticlePayload(body)) {
      return fail(c, 400, 'BAD_REQUEST', '文章欄位格式或長度不正確');
    }

    const db = c.env.DB;
    const updatedArticle = await updateArticleService(db, id, body as ArticlePayload);

    if (!updatedArticle) {
      return fail(c, 404, 'NOT_FOUND', '找不到該文章');
    }

    return ok(c, { message: '文章更新成功', data: updatedArticle });
  } catch (error: any) {
    logger.error('updateArticleController', error);
    if (error.message?.includes('UNIQUE constraint failed')) {
      return fail(c, 409, 'CONFLICT', '這個 slug 已經被其他文章使用過了，請換一個');
    }
    return fail(c, 500, 'INTERNAL_ERROR', '更新文章失敗');
  }
};

const isValidArticlePayload = (body: Partial<ArticlePayload>): body is ArticlePayload => {
  const hasValidOptionalString = (value: unknown, maxLength: number) =>
    value === undefined || (typeof value === 'string' && value.length <= maxLength);

  return (
    typeof body.slug === 'string' &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(body.slug) &&
    body.slug.length <= 100 &&
    typeof body.title === 'string' &&
    body.title.trim().length > 0 &&
    body.title.length <= 200 &&
    typeof body.type === 'string' &&
    body.type.trim().length > 0 &&
    body.type.length <= 50 &&
    typeof body.content === 'string' &&
    body.content.trim().length > 0 &&
    body.content.length <= 100_000 &&
    hasValidOptionalString(body.cover_image, 255) &&
    hasValidOptionalString(body.excerpt, 2_000) &&
    hasValidOptionalString(body.github_url, 255) &&
    isOptionalHttpUrl(body.github_url) &&
    hasValidOptionalString(body.demo_url, 255) &&
    isOptionalHttpUrl(body.demo_url) &&
    (body.is_published === undefined || typeof body.is_published === 'boolean') &&
    (body.tags === undefined ||
      (Array.isArray(body.tags) &&
        body.tags.length <= 10 &&
        body.tags.every(tag => typeof tag === 'string' && tag.trim().length > 0 && tag.trim().length <= 50))) &&
    (body.galleryImages === undefined ||
      (Array.isArray(body.galleryImages) &&
        body.galleryImages.every(
          image =>
            image !== null &&
            typeof image === 'object' &&
            typeof image.url === 'string' &&
            image.url.trim().length > 0 &&
            image.url.length <= 2_048 &&
            (image.label === undefined || (typeof image.label === 'string' && image.label.length <= 200)) &&
            (image.sort_order === undefined || (Number.isInteger(image.sort_order) && image.sort_order >= 0))
        )))
  );
};

/**
 * 刪除文章 (需權限)
 */
export const deleteArticleController = async (c: Context<AppEnv>) => {
  try {
    const id = c.req.param('id');

    if (!id) {
      return fail(c, 400, 'BAD_REQUEST', '缺少要刪除的文章 ID');
    }

    const db = c.env.DB;
    const deletedRecord = await deleteArticleService(db, id);

    if (!deletedRecord) {
      return fail(c, 404, 'NOT_FOUND', '找不到該文章，可能已被刪除');
    }

    return ok(c, { message: '文章已成功刪除' });
  } catch (error: any) {
    logger.error('deleteArticleController', error);
    return fail(c, 500, 'INTERNAL_ERROR', '刪除文章失敗');
  }
};