-- 登入失敗紀錄改以「帳號 + 來源」計算，避免他人把帳號擁有者鎖在外面。
-- 部署使用此資料表的 Worker 之前必須先執行。
CREATE TABLE IF NOT EXISTS login_attempts (
    user_id INTEGER NOT NULL,
    source TEXT NOT NULL,                     -- 來源 IP；IPv6 取 /64 網段
    failed_count INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,              -- Unix 秒；到期後重新計數
    PRIMARY KEY (user_id, source),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
