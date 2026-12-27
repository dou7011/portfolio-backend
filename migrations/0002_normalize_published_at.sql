-- 統一 articles.published_at 的格式為 YYYY-MM-DDTHH:MM:SS.sssZ。
-- 舊版更新文章時寫入 'YYYY-MM-DD HH:MM:SS'，和新增文章時的格式不同，
-- 字串比較會讓日期篩選漏掉文章、同一天的排序也不正確。兩種格式都是 UTC，不改變實際時間。
UPDATE articles
SET published_at = strftime('%Y-%m-%dT%H:%M:%fZ', published_at)
WHERE published_at <> strftime('%Y-%m-%dT%H:%M:%fZ', published_at);
