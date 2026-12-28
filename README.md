# Portfolio Backend

![Cloudflare Workers](https://img.shields.io/badge/Cloudflare%20Workers-F38020?style=for-the-badge&logo=cloudflare&logoColor=white)
![Hono](https://img.shields.io/badge/Hono-E36002?style=for-the-badge&logo=hono&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Cloudflare D1](https://img.shields.io/badge/Cloudflare%20D1-F38020?style=for-the-badge&logo=cloudflare&logoColor=white)
![JWT](https://img.shields.io/badge/JWT-000000?style=for-the-badge&logo=jsonwebtokens&logoColor=white)

這個專案是個人作品集與後台管理系統的 API 層，採用 Cloudflare Workers + Hono + D1 + R2 架構，提供履歷資料、文章資料、圖片上傳、權限管理與 cookie-based JWT 驗證等功能。

## 目前架構

- Runtime: Cloudflare Workers
- Framework: Hono
- Database: Cloudflare D1 (SQLite)
- Object storage: Cloudflare R2
- Auth: HttpOnly cookie-based JWT + auth middleware guard
- Language: TypeScript
- Modules: auth / resume / users / roles / permissions / articles / upload

## 專案結構

```text
portfolio-backend/
├── docs/                                  # API 規格與資料定義文件
│   └── API_SPEC.md                       # 後端路由、請求/回應範例與錯誤碼說明
├── migrations/                            # 既有 D1 資料庫的升級 SQL
├── scripts/                               # 開發輔助腳本
│   └── gen-seed-user.mjs                 # 產生管理員種子帳號雜湊與 SQL
├── src/                                   # Worker 專案主程式碼
│   ├── constants/                         # 共用常數
│   │   └── permissions.ts                 # RBAC 權限字串定義
│   ├── middleware/                        # 全域與路由級中介層
│   │   ├── authGuard.ts                   # HttpOnly cookie JWT 驗證守衛
│   │   ├── csrfGuard.ts                   # 寫入請求的 CSRF 驗證
│   │   ├── loginRate.ts                   # 登入端點的來源 IP 速率限制
│   │   └── permissionGuard.ts             # 權限驗證守衛
│   ├── modules/                           # 功能模組
│   │   ├── articles/                      # 文章 / 作品 CRUD
│   │   │   ├── articles.controller.ts     # 文章控制器
│   │   │   ├── articles.route.ts          # 文章路由定義
│   │   │   └── articles.service.ts        # 文章查詢與操作邏輯
│   │   ├── auth/                          # 認證模組
│   │   │   ├── auth.controller.ts         # 登入 / logout / me 控制器
│   │   │   ├── auth.route.ts              # `/api/auth` 路由
│   │   │   └── auth.service.ts            # 登入、JWT、使用者驗證邏輯
│   │   ├── permissions/                   # 權限查詢模組
│   │   │   ├── permissions.controller.ts  # 權限控制器
│   │   │   ├── permissions.route.ts       # 權限路由
│   │   │   └── permissions.service.ts     # 權限資料查詢
│   │   ├── resume/                        # 履歷 CRUD 模組
│   │   │   ├── resume.controller.ts       # 履歷讀寫控制器
│   │   │   ├── resume.route.ts            # `/api/resume` 路由
│   │   │   └── resume.service.ts          # 履歷資料庫邏輯
│   │   ├── upload/                        # R2 圖片上傳與讀取模組
│   │   │   ├── upload.controller.ts        # multipart 請求與圖片回應控制器
│   │   │   ├── upload.route.ts             # `/api/upload` 路由
│   │   │   └── upload.service.ts           # R2 物件讀寫邏輯
│   │   ├── roles/                         # 角色管理模組
│   │   │   ├── roles.controller.ts        # 角色控制器
│   │   │   ├── roles.route.ts             # 角色路由
│   │   │   └── roles.service.ts           # 角色 CRUD 邏輯
│   │   ├── users/                         # 使用者管理模組
│   │   │   ├── users.controller.ts        # 使用者控制器
│   │   │   ├── users.route.ts             # 使用者路由
│   │   │   └── users.service.ts           # 使用者 CRUD 邏輯
│   │   └── ...
│   ├── testing/                           # 測試共用工具（SQLite 模擬 D1、登入請求）
│   ├── utils/                             # 共用工具函式
│   │   ├── adminGuard.ts                  # 避免移除自己或最後一位管理員的權限
│   │   ├── crypto.ts                      # 密碼與雜湊工具
│   │   ├── isHttpUrl.ts                   # 網址格式檢查
│   │   ├── logger.ts                      # 統一錯誤記錄
│   │   ├── loginSource.ts                 # 登入限流與鎖定共用的來源識別
│   │   ├── parseJsonBody.ts               # JSON 請求內容解析
│   │   ├── response.ts                    # 統一成功/錯誤回應
│   │   └── safeJsonParse.ts               # 安全 JSON 解析
│   ├── index.ts                           # Hono app 入口與全域 CORS 設定
│   ├── types.ts                           # Cloudflare bindings 與 AppEnv 定義
│   └── ...
├── .gitignore                             # Git 忽略規則
├── .node-version                          # 本機與 Cloudflare 建置使用的 Node.js 版本
├── .dev.vars                              # 本機環境變數（未提交）
├── package.json                           # 專案腳本與依賴
├── README.md                              # 專案說明文件
├── schema.sql                             # D1 資料表結構
├── seed.sql                               # 初始資料與種子資料
├── tsconfig.json                          # TypeScript 設定
├── wrangler.jsonc                         # Cloudflare Worker / D1 設定
├── package-lock.json                      # 依賴鎖定檔
└── ...
```

## 目前已實作功能

- 使用者登入、HttpOnly cookie JWT 認證與登出
- 取得當前登入者資訊
- 履歷讀取與更新
- 使用者 / 角色 / 權限 CRUD
- 文章與作品內容 CRUD，支持分頁、類型/標籤/時間區間過濾與分類/標籤聚合統計
- 文章圖片集 `galleryImages`，每張圖片可設定 `label` 與 `sort_order`
- 公開文章列表與 slug 查詢
- 圖片上傳至 R2 與公開圖片讀取端點
- RBAC 權限 guard
- 登入安全防護：來源 IP 速率限制與登入鎖定
- 統一 API 回應格式、CORS 與 CSRF 設定

## 本機開發

### 1. 安裝依賴

需要 Node.js 22.19 以上（Wrangler 的最低需求）；`.node-version` 指定 24，Cloudflare Workers Builds 也會依此選用版本。

```bash
npm install
```

### 2. 建立資料表

```bash
npx wrangler d1 execute portfolio-db --local --file=./schema.sql
```

### 3. 匯入種子資料

```bash
npx wrangler d1 execute portfolio-db --local --file=./seed.sql
```

### 4. 設定環境變數

建立 `.dev.vars`：

```bash
JWT_SECRET=your-local-secret
ALLOWED_ORIGINS=http://localhost:4200
JWT_ISSUER=hotailin-portfolio-backend
JWT_AUDIENCE=hotailin-portfolio-frontend
CDN_URL=http://localhost:8787/api/upload
```

`ALLOWED_ORIGINS` 可用逗號分隔多個來源。`CDN_URL` 是上傳成功後回傳的圖片網址前綴；本機建議設定為 API 的公開讀取路由。正式環境可設定為綁定 R2 的自訂網域，或設為 `https://api.hotailin.com/api/upload` 使用 Worker 讀取端點。不要把 `JWT_SECRET` 寫入 `wrangler.jsonc` 或提交 `.dev.vars`。

本機 Wrangler 開發使用 `.dev.vars` 中的本機來源與網址；部署環境則使用 `wrangler.jsonc` 的 `vars` 或 Cloudflare Dashboard 設定。請分別確認各環境的 `ALLOWED_ORIGINS` 都包含實際前端來源，且 `CDN_URL` 指向可公開讀取上傳物件的網址前綴。

### 5. 建立本機登入帳號

`seed.sql` 不會建立使用者，第一次啟動前請先產生密碼雜湊：

```bash
npm run gen:seed-user
```

將指令輸出的使用者 `INSERT` SQL 與角色綁定 SQL 貼入 `seed.sql` 的對應位置，或另存為 SQL 檔後執行：

```bash
npx wrangler d1 execute portfolio-db --local --file=./seed-user.sql
```

### 6. 啟動開發伺服器

```bash
npm run dev
```

預設本地地址：

```text
http://localhost:8787
```

## 部署到 Cloudflare

每次部署前都會先執行測試（`wrangler.jsonc` 的 `build.command`），沒通過就不會部署；推送到 `main` 的自動部署也一樣。

第一次部署或資料庫尚未初始化時，依序執行：

```bash
npx wrangler secret put JWT_SECRET
npx wrangler d1 execute portfolio-db --remote --file=./schema.sql
npx wrangler d1 execute portfolio-db --remote --file=./seed.sql
npm run deploy
```

遠端 D1 的 seed 同樣不會建立使用者；請先用 `npm run gen:seed-user` 產生 SQL，再以 `--remote` 執行。正式環境請確認 `ALLOWED_ORIGINS` 已包含實際前端網址。

部署前也必須先建立 `wrangler.jsonc` 所指定的 R2 bucket，並將正式 `CDN_URL` 設為可公開取得 `images/...` 物件的網址前綴。

後續版本若修改資料表，請新增可重複追蹤的 migration SQL，並先在本機 D1 驗證，再執行遠端 D1 指令。不要直接覆蓋既有資料庫。

既有資料庫升級到含 `login_attempts` 的版本時，**必須先執行 migration 再部署**，否則登入會回傳 500。推送到 `main` 會自動部署，因此正式環境要在推送前執行。先在本機驗證：

```bash
npx wrangler d1 execute portfolio-db --local --file=./migrations/0001_add_login_attempts.sql
```

確認無誤後再套用到正式環境：

```bash
npx wrangler d1 execute portfolio-db --remote --file=./migrations/0001_add_login_attempts.sql
```

`0002_normalize_published_at.sql` 把舊文章的發布時間統一成同一種格式，否則日期篩選會漏掉文章。請在**部署新版後**執行，避免舊版程式又寫入舊格式；重複執行不會改變已轉換的資料：

```bash
npx wrangler d1 execute portfolio-db --local --file=./migrations/0002_normalize_published_at.sql
```

```bash
npx wrangler d1 execute portfolio-db --remote --file=./migrations/0002_normalize_published_at.sql
```

### 登入安全防護

- **登入效期**：登入後 12 小時。
- **管理員保護**：不能刪除或停用自己的帳號；修改使用者或角色後，如果自己會失去管理權限，或不再有啟用中的管理員（同時具備 `users:write` 與 `roles:write`），變更會全部取消並回傳 `409 CONFLICT`。
- **對外網址**：`wrangler.jsonc` 已關閉 `workers.dev` 與預覽網址，只透過自訂網域提供服務。
- **來源 IP 速率限制**：`POST /api/auth/login` 使用 Cloudflare Rate Limiting binding，依 `cf-connecting-ip` 辨識來源 IP（IPv6 取 /64 網段），每個來源每 60 秒最多 5 次；超過限制回傳 HTTP `429` 與 `TOO_MANY_REQUESTS`。無法取得來源 IP 時使用 `unknown-ip` 作為 key。
- **登入鎖定**：同一來源對同一個啟用中的帳號連續登入失敗 5 次後，該來源鎖定 15 分鐘；其他來源仍可登入，避免他人故意輸錯密碼把帳號擁有者鎖在外面。鎖定期間回傳 HTTP `423`、錯誤碼 `ACCOUNT_LOCKED` 與剩餘分鐘數；鎖定到期或成功登入後重新計數。
- **資料表**：失敗紀錄儲存在 `login_attempts`；`users.failed_login_attempts` 與 `users.locked_until` 已不再使用。停用帳號或不存在的 email 會回傳一般 `401 UNAUTHORIZED`，不會建立失敗紀錄。

正式環境仍應在 Cloudflare Dashboard 確認 Rate Limiting binding、WAF 與告警設定。

## 可用腳本

| 指令 | 說明 |
| --- | --- |
| `npm run dev` | 啟動 Cloudflare Workers 本地伺服器 |
| `npm run deploy` | 部署到 Cloudflare Workers |
| `npm run cf-typegen` | 產生 Cloudflare bindings 型別 |
| `npm run gen:seed-user` | 產生種子帳號用雜湊值與 SQL |
| `npm run typecheck` | 執行 TypeScript 型別檢查 |
| `npm test` | 執行 Vitest 回歸測試 |

## API 概覽

| 方法 | 路徑 | 說明 |
| --- | --- | --- |
| `GET` | `/` | 健康檢查 |
| `POST` | `/api/auth/login` | 登入並設定 HttpOnly auth cookie 與 CSRF cookie |
| `POST` | `/api/auth/logout` | 清除 auth cookie 與 CSRF cookie |
| `GET` | `/api/auth/me` | 取得當前登入者資訊 |
| `GET` | `/api/resume/:lang` | 依語系取得履歷內容 |
| `PUT` | `/api/resume` | 更新履歷內容 |
| `GET` | `/api/users` | 取得使用者列表 |
| `GET` | `/api/users/:id` | 取得單一使用者 |
| `POST` | `/api/users` | 建立使用者 |
| `PUT` | `/api/users/:id` | 更新使用者 |
| `DELETE` | `/api/users/:id` | 刪除使用者 |
| `GET` | `/api/roles` | 取得角色列表 |
| `GET` | `/api/roles/:id` | 取得單一角色 |
| `POST` | `/api/roles` | 建立角色 |
| `PUT` | `/api/roles/:id` | 更新角色 |
| `DELETE` | `/api/roles/:id` | 刪除角色 |
| `GET` | `/api/permissions` | 取得權限列表 |
| `GET` | `/api/articles` | 取得文章 / 作品列表；`is_published` 省略時預設為 `1`，具 `articles:write` 可查詢 `0`、`1`、`false`、`true`、`all`（支持分頁） |
| `GET` | `/api/articles/:slug` | 公開讀取已發布文章；可選 cookie 認證，具 `articles:write` 可讀草稿 |
| `POST` | `/api/articles` | 建立文章 / 作品 |
| `PUT` | `/api/articles/:id` | 更新文章 / 作品 |
| `DELETE` | `/api/articles/:id` | 刪除文章 / 作品 |
| `POST` | `/api/upload` | 上傳圖片；使用 `multipart/form-data` 並以 `image` 傳送檔案 |
| `GET` | `/api/upload/images/:yearMonth/:filename` | 取得上傳圖片 |

## 權限模型

目前採用 `resource:action` 的 RBAC 字串，例如：

- `resume:update`
- `users:read`
- `users:write`
- `users:delete`
- `roles:read`
- `roles:write`
- `roles:delete`
- `articles:write`
- `articles:delete`
- `permissions:read`

`permissionGuard` 會在各個 route 上檢查需求權限，並在未授權時攔截請求。

## API 文件

### 完整 API 規格

更完整的路由、回應格式、分頁資訊與錯誤碼請見：

- [docs/API_SPEC.md](./docs/API_SPEC.md)

## 注意事項

- 此專案只負責後端 API，不處理前端渲染。
- CORS 依 `ALLOWED_ORIGINS` 白名單限制來源。
- 不要將 `.dev.vars` 或實際機密提交至版本控制。
- `npm run deploy` 只部署 Worker，不會自動執行 D1 schema 或 seed。
- `GET /api/articles` 與 `GET /api/articles/:slug` 可匿名讀取已發布內容；帶有效 auth cookie 且具備 `articles:write` 權限時，可查詢草稿。文章列表的 `is_published` 可使用 `0`、`1`、`false`、`true`、`all`，省略時預設為 `1`；無此權限時固定為 `1`。若請求帶有無效 auth cookie，optional auth 仍會回傳 `401`。
- `POST /api/upload` 需要登入、`articles:write` 權限與 `X-CSRF-Token`；請使用 `multipart/form-data`，圖片檔案欄位名稱固定為 `image`。上傳成功後會回傳圖片 `url`。
- 受保護 API 使用 `portfolio_auth` HttpOnly cookie；除了 login／logout 外，前端寫入請求也必須帶 `X-CSRF-Token`，其值需等於 `portfolio_csrf` cookie。不要把 JWT 讀入 `localStorage` 或手動放入 `Authorization` header。

