# Portfolio Backend API Specifications

本文件整理目前實際的 API 實作，供前端或測試人員直接參照。內容以實際路由、控制器與權限檢查邏輯為準，不包含未落地的假設功能。

## 1. 基本資訊

- Base URL: http://localhost:8787
- API Prefix: /api
- Content-Type: application/json
- Authentication: `portfolio_auth` HttpOnly cookie containing the JWT
- CSRF: unsafe requests must send `X-CSRF-Token` matching the `portfolio_csrf` cookie
- JWT Algorithm: HS256
- CORS: 依 `wrangler.jsonc` 的 `ALLOWED_ORIGINS` 白名單設定

## 2. 統一回應格式

### 2.1 成功回應

```json
{
  "success": true,
  "message": "操作成功",
  "data": {}
}
```

### 2.2 錯誤回應

```json
{
  "success": false,
  "code": "BAD_REQUEST",
  "message": "錯誤描述"
}
```

### 2.3 錯誤碼

- `BAD_REQUEST`: 缺少必要欄位、參數不合法
- `UNAUTHORIZED`: 未登入、Token 缺失、Token 無效或過期
- `FORBIDDEN`: 已登入但權限不足，或帳號被停用
- `TOO_MANY_REQUESTS`: 登入來源 IP 超過速率限制（HTTP 429）
- `ACCOUNT_LOCKED`: 登入失敗達到上限，該來源暫時無法登入此帳號
- `CSRF_FAILED`: 寫入請求缺少或帶有不相符的 CSRF token
- `NOT_FOUND`: 查無資料
- `CONFLICT`: 和現有資料衝突（例如 email / role name 重複），或變更會移除自己或最後一位管理員的管理權限
- `INTERNAL_ERROR`: 伺服器內部錯誤

登入端點另有兩層保護：Cloudflare Rate Limiting 依來源 IP 每 60 秒最多 5 次，超過限制回傳 HTTP 429 與 `TOO_MANY_REQUESTS`；同一來源對同一個啟用中的帳號連續登入失敗 5 次後，該來源鎖定 15 分鐘，鎖定期間回傳 HTTP 423 與 `ACCOUNT_LOCKED`，其他來源不受影響。來源以 IP 計算，IPv6 取 /64 網段。

## 3. 認證與授權

### 3.1 Cookie 認證

登入成功後，後端會設定兩個 cookie，效期皆為登入後 12 小時。HTTPS 使用 `Secure; SameSite=None`，HTTP 本機開發使用 `SameSite=Lax`；`portfolio_auth` 設為 HttpOnly，`portfolio_csrf` 可由前端讀取：

```http
Set-Cookie: portfolio_auth=<jwt>; HttpOnly; Path=/; Max-Age=43200
Set-Cookie: portfolio_csrf=<random-value>; Path=/; Max-Age=43200
```

所有受保護的 API 都由瀏覽器自動帶上 `portfolio_auth`。前端不應讀取 JWT、將 JWT 存入 `localStorage`，或自行建立 `Authorization` header。

`portfolio_csrf` 不含登入憑證。除了 login／logout 外，目前所有 `POST`、`PUT`、`DELETE` 寫入請求都必須額外帶上：

```http
X-CSRF-Token: <portfolio_csrf cookie value>
```

`portfolio_csrf` cookie 與 `X-CSRF-Token` 不存在或內容不一致時，回傳 `403 CSRF_FAILED`。

### 3.2 權限列表

目前系統定義的權限如下：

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

### 3.3 權限檢查規則

- `permissionGuard` 會接收一個或多個權限
- 只要符合其中任一權限即可放行
- 例：`permissionGuard(PERMISSIONS.USERS_READ, PERMISSIONS.USERS_WRITE)` 表示 `users:read` 或 `users:write` 都可存取

## 4. 角色與預設資料

預設角色：

- `SUPER_ADMIN`: 擁有全部權限
- `USER_ADMIN`: 擁有 `users:*`, `roles:*`, `permissions:read`
- `CONTENT_EDITOR`: 擁有 `resume:update`

預設權限對應：

- `resume:update`: 更新履歷內容
- `users:read`: 讀取使用者
- `users:write`: 建立 / 更新使用者
- `users:delete`: 刪除使用者
- `roles:read`: 讀取角色
- `roles:write`: 建立 / 更新角色
- `roles:delete`: 刪除角色
- `articles:write`: 建立 / 更新文章
- `articles:delete`: 刪除文章
- `permissions:read`: 讀取權限列表

## 5. 端點總表

| Method | Path | Auth | Required Permission | 說明 |
| --- | --- | --- | --- | --- |
| GET | `/` | No | No | 健康檢查 |
| POST | `/api/auth/login` | No | No | 登入並設定 auth／CSRF cookies |
| POST | `/api/auth/logout` | No | No | 清除 auth／CSRF cookies |
| GET | `/api/auth/me` | Yes | Any logged-in user | 取得目前登入者資料 |
| GET | `/api/resume/:lang` | No | No | 依語系取得履歷 |
| PUT | `/api/resume` | Yes | `resume:update` | 更新履歷 |
| GET | `/api/users` | Yes | `users:read` 或 `users:write` | 取得全部使用者 |
| GET | `/api/users/:id` | Yes | `users:read` 或 `users:write` | 取得單一使用者 |
| POST | `/api/users` | Yes | `users:write` | 建立使用者 |
| PUT | `/api/users/:id` | Yes | `users:write` | 更新使用者 |
| DELETE | `/api/users/:id` | Yes | `users:delete` | 刪除使用者 |
| GET | `/api/roles` | Yes | `roles:read` 或 `roles:write` | 取得全部角色 |
| GET | `/api/roles/:id` | Yes | `roles:read` 或 `roles:write` | 取得單一角色 |
| POST | `/api/roles` | Yes | `roles:write` | 建立角色 |
| PUT | `/api/roles/:id` | Yes | `roles:write` | 更新角色 |
| DELETE | `/api/roles/:id` | Yes | `roles:delete` | 刪除角色 |
| GET | `/api/permissions` | Yes | `permissions:read` | 取得權限列表 |
| GET | `/api/articles` | Optional | `articles:write`（可選） | 取得文章列表；無權限時僅回傳已發布文章 |
| GET | `/api/articles/:slug` | Optional | `articles:write`（可選） | 根據 slug 取得單篇文章；無權限時僅回傳已發布文章 |
| POST | `/api/articles` | Yes | `articles:write` | 新增文章 |
| PUT | `/api/articles/:id` | Yes | `articles:write` | 更新文章 |
| DELETE | `/api/articles/:id` | Yes | `articles:delete` | 刪除文章 |
| POST | `/api/upload` | Yes | `articles:write` | 上傳圖片，multipart 欄位為 `image` |
| GET | `/api/upload/images/:yearMonth/:filename` | No | No | 取得上傳圖片 |

## 6. 資料型別

### 6.1 AuthUser

```json
{
  "id": 1,
  "email": "admin@example.com",
  "roles": ["SUPER_ADMIN"],
  "permissions": ["resume:update", "users:read"]
}
```

### 6.2 User

```json
{
  "id": 1,
  "email": "dou7011@gmail.com",
  "is_active": 1,
  "created_at": "2026-06-02 09:00:00",
  "roles": [
    {
      "id": 1,
      "name": "SUPER_ADMIN"
    }
  ]
}
```

### 6.3 Role

```json
{
  "id": 1,
  "name": "SUPER_ADMIN",
  "description": "超級管理員，擁有全部後台權限",
  "permissions": [
    {
      "id": 1,
      "action": "resume:update"
    }
  ]
}
```

### 6.4 Permission

```json
{
  "id": 1,
  "action": "resume:update",
  "description": "更新履歷資料"
}
```

### 6.5 Resume

```json
{
  "id": 1,
  "lang": "zh",
  "title": "林和泰的個人履歷",
  "email": "dou7011@gmail.com",
  "github": "https://github.com/dou7011",
  "summary": "我是林和泰...",
  "skills": [
    {
      "category": "程式語言",
      "items": ["Python", "TypeScript"]
    }
  ],
  "experience": [
    {
      "company": "公司名稱",
      "title": "職稱",
      "startDate": "2023/09",
      "endDate": "2026/09",
      "description": "工作內容"
    }
  ],
  "education": [
    {
      "school": "學校名稱",
      "degree": "學位",
      "startDate": "2022/09",
      "endDate": "2026/06"
    }
  ],
  "certifications": [
    {
      "name": "證照名稱",
      "credentialId": "ABC-123",
      "description": "說明"
    }
  ],
  "projects": [
    {
      "name": "專案名稱",
      "description": "專案描述",
      "techStack": ["Vue.js", "TypeScript"],
      "githubUrl": "https://github.com/your-account/project",
      "demoUrl": ""
    }
  ],
  "updated_at": "2026-06-02 09:00:00"
}
```

欄位說明：

- `email`、`github`：選填，用於履歷頁展示聯絡方式；未設定時為 `null` 或空字串
- `projects`：作品集項目陣列，`techStack` 為字串陣列，`githubUrl`、`demoUrl` 選填

### 6.6 Article

```json
{
  "id": 1,
  "slug": "my-article",
  "title": "My Article",
  "type": "article",
  "cover_image": "https://example.com/image.jpg",
  "excerpt": "Article summary...",
  "content": "Full article content...",
  "tags": ["tag1", "tag2"],
  "github_url": "https://github.com/...",
  "demo_url": "https://demo.com/...",
  "view_count": 100,
  "is_published": 1,
  "published_at": "2026-01-01T00:00:00.000Z",
  "created_at": "2026-01-01 00:00:00",
  "updated_at": "2026-01-01 00:00:00",
  "galleryImages": [
    {
      "url": "https://example.com/screenshots/dashboard.png",
      "label": "管理後台首頁",
      "sort_order": 0
    }
  ]
}
```

注意：request 的 `is_published` 必須是 boolean；response 的 SQLite 整數欄位以 `0` 或 `1` 回傳，`id` 為數字。單篇查詢另外包含 `galleryImages`。`published_at` 一律為 UTC 的 `YYYY-MM-DDTHH:MM:SS.sssZ`，草稿為 `null`；`created_at` 與 `updated_at` 為 SQLite 的 `YYYY-MM-DD HH:MM:SS`（UTC）；列表項目不包含 `content`、`created_at` 或 `updated_at`。

### 6.7 Pagination & Aggregations

```json
{
  "pagination": {
    "totalFiltered": 50,
    "limit": 10,
    "offset": 0,
    "page": 1,
    "totalPages": 5
  },
  "aggregations": {
    "categories": [
      {
        "name": "blog",
        "count": 3
      },
      {
        "name": "portfolio",
        "count": 2
      }
    ],
    "tags": [
      {
        "name": "Frontend",
        "count": 5
      }
    ]
  }
}
```

欄位說明：

- `totalFiltered`: 符合目前所有篩選條件的總記錄數
- `limit`: 本次請求的每頁記錄數
- `offset`: 資料庫 OFFSET 值
- `page`: 當前頁碼
- `totalPages`: 總頁數
- `aggregations.totalCategories`: 套用發布狀態與時間條件後的文章總數，並非分類數量
- `aggregations.totalTags`: 套用發布狀態、時間與 type 條件後的標籤資料列總數，並非去重後標籤數量
- `aggregations.categories`: 套用發布狀態與時間條件的分類聚合；不受 `type`、`tag` 篩選影響；僅回傳至少有一篇符合條件文章的分類，不會補 `count: 0`
- `aggregations.tags`: 套用發布狀態、時間與 `type` 條件的標籤聚合；不受 `tag` 篩選影響，不補 `count: 0`

## 7. A. 健康檢查

### GET /

- 認證：無
- 權限：無

成功回應：

```text
Portfolio Backend 運作正常！
```

## 8. B. Auth

### 8.1 POST /api/auth/login

- 認證：無
- 權限：無

Request body:

```json
{
  "email": "dou7011@gmail.com",
  "password": "your-password"
}
```

成功回應：

```json
{
  "success": true,
  "message": "登入成功",
  "data": {
    "csrfToken": "<random-value>"
  }
}
```

成功時也會回傳 `Set-Cookie`，設定 `portfolio_auth`（`HttpOnly`）與 `portfolio_csrf` cookie。前端跨 origin 呼叫時必須使用 credentials。
前端應使用登入回應中的 `csrfToken`；`GET /api/auth/me` 的回應也會提供目前的 `csrfToken`，方便既有登入狀態初始化。

可能錯誤：

- `400 BAD_REQUEST`: 缺少 email 或 password
- `401 UNAUTHORIZED`: 帳號或密碼錯誤
- `423 ACCOUNT_LOCKED`: 此來源對該帳號的登入已鎖定，訊息包含剩餘鎖定分鐘數
- `500 INTERNAL_ERROR`: 系統錯誤
- `429 TOO_MANY_REQUESTS`: 短時間內登入嘗試過多

### 8.2 POST /api/auth/logout

- 認證：可選；有 cookie 時會清除登入狀態
- 權限：無
- CSRF：logout 不要求 CSRF token，讓缺少 CSRF cookie 的使用者仍能清除登入 cookie

成功回應：

```json
{
  "success": true,
  "message": "已登出",
  "data": null
}
```

### 8.3 GET /api/auth/me

- 認證: 必須帶 `portfolio_auth` cookie
- 權限: 任意已登入使用者

成功回應：

```json
{
  "success": true,
  "data": {
    "id": 1,
    "email": "dou7011@gmail.com",
    "roles": ["SUPER_ADMIN"],
    "permissions": [
      "resume:update",
      "users:read",
      "users:write",
      "users:delete",
      "roles:read",
      "roles:write",
      "roles:delete",
      "articles:write",
      "articles:delete",
      "permissions:read"
    ],
    "csrfToken": "<portfolio_csrf cookie value>"
  }
}
```

`csrfToken` 會在 CSRF cookie 存在時回傳；若 cookie 不存在，回應中會省略此欄位。

可能錯誤：

- `401 UNAUTHORIZED`: 未提供 Token / Token 無效 / 帳號不存在
- `403 FORBIDDEN`: 帳號已停用

## 9. C. Resume

### 9.1 GET /api/resume/:lang

- 認證: 無
- 權限: 無

Path params:

- `lang`: 必填，僅接受 `zh` 或 `en`

成功回應：

```json
{
  "success": true,
  "data": {
    "id": 1,
    "lang": "zh",
    "title": "林和泰的個人履歷",
    "email": "dou7011@gmail.com",
    "github": "https://github.com/dou7011",
    "summary": "我是林和泰...",
    "skills": [],
    "experience": [],
    "education": [],
    "certifications": [],
    "projects": [],
    "updated_at": "2026-06-02 09:00:00"
  }
}
```

可能錯誤：

- `400 BAD_REQUEST`: `lang` 非 `zh` 或 `en`
- `404 NOT_FOUND`: 找不到對應語言資料
- `500 INTERNAL_ERROR`: 伺服器錯誤

### 9.2 PUT /api/resume

- 認證: 必須帶 `portfolio_auth` cookie；寫入請求另需 `X-CSRF-Token`
- 權限: `resume:update`

Request headers:

```http
Cookie: portfolio_auth=<jwt-token>; portfolio_csrf=<csrf-token>
X-CSRF-Token: <csrf-token>
Content-Type: application/json
```

Request body:

```json
{
  "lang": "zh",
  "title": "林和泰的個人履歷",
  "email": "dou7011@gmail.com",
  "github": "https://github.com/dou7011",
  "summary": "新的簡介",
  "skills": [
    {
      "category": "程式語言",
      "items": ["Python", "TypeScript"]
    }
  ],
  "experience": [
    {
      "company": "公司名稱",
      "title": "職稱",
      "startDate": "2023/09",
      "endDate": "2026/09",
      "description": "工作內容"
    }
  ],
  "education": [
    {
      "school": "學校名稱",
      "degree": "學位",
      "startDate": "2022/09",
      "endDate": "2026/06"
    }
  ],
  "certifications": [
    {
      "name": "Azure AZ-900",
      "credentialId": "ABC-123",
      "description": "Azure Fundamentals"
    }
  ],
  "projects": [
    {
      "name": "IT AuthService",
      "description": "基於 Vue.js 與 TypeScript 打造的企業級前端認證模組",
      "techStack": ["Vue.js", "TypeScript", "NestJS", "Cloudflare D1"],
      "githubUrl": "https://github.com/your-account/it-auth-service",
      "demoUrl": ""
    }
  ]
}
```

成功回應：

```json
{
  "success": true,
  "message": "履歷更新成功"
}
```

可能錯誤：

- `400 BAD_REQUEST`: `lang` 缺失或不合法
- `401 UNAUTHORIZED`: 未登入或 Token 無效
- `403 FORBIDDEN`: 權限不足或帳號停用
- `500 INTERNAL_ERROR`: 伺服器錯誤

## 10. D. Users

### 10.1 GET /api/users

- 認證: 必須帶 `portfolio_auth` cookie
- 權限: `users:read` 或 `users:write`

成功回應：

```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "email": "dou7011@gmail.com",
      "is_active": 1,
      "created_at": "2026-06-02 09:00:00",
      "roles": [
        {
          "id": 1,
          "name": "SUPER_ADMIN"
        }
      ]
    }
  ]
}
```

可能錯誤：

- `401 UNAUTHORIZED`
- `403 FORBIDDEN`
- `500 INTERNAL_ERROR`

### 10.2 GET /api/users/:id

- 認證: 必須帶 `portfolio_auth` cookie
- 權限: `users:read` 或 `users:write`

Path params:

- `id`: 使用者 ID

成功回應：

```json
{
  "success": true,
  "data": {
    "id": 1,
    "email": "dou7011@gmail.com",
    "is_active": 1,
    "created_at": "2026-06-02 09:00:00",
    "roles": [
      {
        "id": 1,
        "name": "SUPER_ADMIN"
      }
    ]
  }
}
```

可能錯誤：

- `400 BAD_REQUEST`: 缺少 `id`
- `401 UNAUTHORIZED`
- `403 FORBIDDEN`
- `404 NOT_FOUND`: 查無使用者
- `500 INTERNAL_ERROR`

### 10.3 POST /api/users

- 認證: 必須帶 `portfolio_auth` cookie；另需 `X-CSRF-Token`
- 權限: `users:write`

Request body:

```json
{
  "email": "new-user@example.com",
  "password": "user-password",
  "isActive": 1,
  "roleIds": [2, 3]
}
```

欄位說明：

- `email`: 必填，需符合 email 格式且唯一
- `password`: 必填，至少 8 字元
- `isActive`: 必填，`1` 或 `0`
- `roleIds`: 可選，正整數角色 ID 陣列

成功回應 `201 Created`：

```json
{
  "success": true,
  "message": "使用者建立與角色指派成功！"
}
```

可能錯誤：

- `400 BAD_REQUEST`: 缺少 `email`、`password` 或 `isActive`
- `401 UNAUTHORIZED`
- `403 FORBIDDEN`
- `409 CONFLICT`: email 已存在
- `500 INTERNAL_ERROR`

### 10.4 PUT /api/users/:id

- 認證: 必須帶 `portfolio_auth` cookie；另需 `X-CSRF-Token`
- 權限: `users:write`

Request body:

```json
{
  "isActive": 1,
  "password": "new-password",
  "roleIds": [1, 2]
}
```

欄位說明：

- `isActive`: 必填，`1` 或 `0`
- `password`: 可選；若提供，至少 8 字元
- `roleIds`: 可選，若有值會全量覆寫使用者角色綁定

成功回應：

```json
{
  "success": true,
  "message": "使用者與角色更新成功！"
}
```

可能錯誤：

- `400 BAD_REQUEST`: 缺少 `isActive`
- `401 UNAUTHORIZED`
- `403 FORBIDDEN`
- `404 NOT_FOUND`: 查無使用者
- `409 CONFLICT`: 停用自己、移除自己的管理權限，或變更後沒有任何啟用中的管理員
- `500 INTERNAL_ERROR`

### 10.5 DELETE /api/users/:id

- 認證: 必須帶 `portfolio_auth` cookie；另需 `X-CSRF-Token`
- 權限: `users:delete`

成功回應：

```json
{
  "success": true,
  "message": "使用者已成功移除！"
}
```

可能錯誤：

- `400 BAD_REQUEST`: 缺少 `id`
- `401 UNAUTHORIZED`
- `403 FORBIDDEN`
- `404 NOT_FOUND`: 查無使用者
- `409 CONFLICT`: 刪除自己目前登入的帳號，或刪除後沒有任何啟用中的管理員
- `500 INTERNAL_ERROR`

## 11. E. Roles

### 11.1 GET /api/roles

- 認證: 必須帶 `portfolio_auth` cookie
- 權限: `roles:read` 或 `roles:write`

成功回應：

```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "name": "SUPER_ADMIN",
      "description": "超級管理員，擁有全部後台權限",
      "permissions": [
        {
          "id": 1,
          "action": "resume:update"
        }
      ]
    }
  ]
}
```

### 11.2 GET /api/roles/:id

- 認證: 必須帶 `portfolio_auth` cookie
- 權限: `roles:read` 或 `roles:write`

成功回應：

```json
{
  "success": true,
  "data": {
    "id": 1,
    "name": "SUPER_ADMIN",
    "description": "超級管理員，擁有全部後台權限",
    "permissions": [
      {
        "id": 1,
        "action": "resume:update"
      }
    ]
  }
}
```

可能錯誤：

- `400 BAD_REQUEST`: 缺少 `id`
- `401 UNAUTHORIZED`
- `403 FORBIDDEN`
- `404 NOT_FOUND`: 查無角色
- `500 INTERNAL_ERROR`

### 11.3 POST /api/roles

- 認證: 必須帶 `portfolio_auth` cookie；另需 `X-CSRF-Token`
- 權限: `roles:write`

Request body:

```json
{
  "name": "CONTENT_EDITOR",
  "description": "內容編輯者",
  "permissionIds": [1]
}
```

欄位說明：

- `name`: 必填，角色名稱需唯一
- `description`: 可選
- `permissionIds`: 可選，正整數權限 ID 陣列

成功回應 `201 Created`：

```json
{
  "success": true,
  "message": "角色建立與權限指派成功！"
}
```

可能錯誤：

- `400 BAD_REQUEST`: 缺少 `name`
- `401 UNAUTHORIZED`
- `403 FORBIDDEN`
- `409 CONFLICT`: 角色名稱已存在
- `500 INTERNAL_ERROR`

### 11.4 PUT /api/roles/:id

- 認證: 必須帶 `portfolio_auth` cookie；另需 `X-CSRF-Token`
- 權限: `roles:write`

Request body:

```json
{
  "name": "USER_ADMIN",
  "description": "帳號與 RBAC 管理者",
  "permissionIds": [2, 3, 4, 5, 6, 7, 8]
}
```

欄位說明：`name` 必填且不可為空白；`description` 可選；`permissionIds` 可選，若提供須為正整數陣列，並會全量覆寫該角色的權限綁定。

成功回應：

```json
{
  "success": true,
  "message": "角色更新與權限指派成功！"
}
```

可能錯誤：

- `400 BAD_REQUEST`: 缺少 `id` 或 `name`
- `401 UNAUTHORIZED`
- `403 FORBIDDEN`
- `404 NOT_FOUND`: 查無角色
- `409 CONFLICT`: 名稱與其他角色衝突
- `409 CONFLICT`: 變更會移除自己的管理權限，或變更後沒有任何啟用中的管理員
- `500 INTERNAL_ERROR`

### 11.5 DELETE /api/roles/:id

- 認證: 必須帶 `portfolio_auth` cookie；另需 `X-CSRF-Token`
- 權限: `roles:delete`

成功回應：

```json
{
  "success": true,
  "message": "角色已成功移除！"
}
```

可能錯誤：

- `400 BAD_REQUEST`: 缺少 `id`
- `401 UNAUTHORIZED`
- `403 FORBIDDEN`
- `404 NOT_FOUND`: 查無角色
- `409 CONFLICT`: 刪除會移除自己的管理權限，或刪除後沒有任何啟用中的管理員
- `500 INTERNAL_ERROR`

## 12. G. Articles

### 12.1 GET /api/articles

取得文章列表，支持分頁、類型、標籤、發布狀態與發布時間區間過濾，並回傳分類與標籤聚合統計。

- 認證: 可選；帶有效 `portfolio_auth` cookie 時會依使用者權限決定是否可查詢草稿
- 權限: `articles:write`（可選）

Query Parameters:

- `page`: 可選，頁碼，預設 `1`
- `pageSize`: 可選，每頁文章數，預設 `10`，範圍 `1` 至 `100`
- `type`: 可選，文章類型過濾 (例如：`blog`, `project`)
- `tag`: 可選，標籤名稱過濾 (例如：`Frontend`, `Vue.js`)
- `is_published`: 可選，發布狀態，可使用 `0`、`1`、`false`、`true` 或 `all`（已發布與草稿）
- `startTime`: 可選，發布時間下限（含），ISO 8601 格式，可帶時區，例如 `2026-01-01T00:00:00Z`、`2026-01-01T00:00:00+08:00`
- `endTime`: 可選，發布時間上限（含），ISO 8601 格式，例如 `2026-12-31T23:59:59Z`

未登入或沒有 `articles:write` 權限時，`is_published` 固定為 `1`，不會驗證該參數；具備權限時可使用 `is_published=0` 查詢草稿、`is_published=1` 查詢已發布或 `is_published=all` 查詢全部，省略時預設為 `1`。結果依發布時間由新到舊排序；包含草稿時，尚未發布的文章排在最前面。有權限且傳入其他值會回傳 `400 BAD_REQUEST`。其他 query 參數採寬鬆解析：`type` 沒有固定值域；`tag` 透過 `article_tags`/`tags` 關聯表精確比對標籤名稱（區分大小寫，非 LIKE 模糊比對）；`page`、`pageSize` 以整數前綴解析，請傳入有效正整數，非數字值沒有明確的 `400` 驗證。

沒有 cookie 時可匿名查詢已發布內容；若帶有無效或過期 cookie，optional auth 會回傳 `401 UNAUTHORIZED`，不會降級成匿名請求。

範例：
- `GET /api/articles?page=1&pageSize=10&type=blog&tag=Vue.js`
- `GET /api/articles?is_published=false`（需具備 `articles:write` 才能查詢草稿）
- `GET /api/articles?is_published=all`（需具備 `articles:write` 才會包含草稿）
- `GET /api/articles?startTime=2026-01-01T00:00:00Z&endTime=2026-12-31T23:59:59Z`

成功回應 `200 OK`：

```json
{
  "success": true,
  "data": {
    "data": [
      {
        "id": 1,
        "slug": "my-article",
        "title": "My Article",
        "type": "blog",
        "cover_image": "https://example.com/image.jpg",
        "excerpt": "Article summary...",
        "tags": ["Frontend", "Vue.js"],
        "view_count": 100,
        "is_published": 1,
        "published_at": "2026-01-01T00:00:00.000Z"
      }
    ],
    "pagination": {
      "totalFiltered": 50,
      "limit": 10,
      "offset": 0,
      "page": 1,
      "totalPages": 5
    },
    "aggregations": {
      "totalCategories": 50,
      "totalTags": 78,
      "categories": [
        {
          "name": "blog",
          "count": 3
        }
      ],
      "tags": [
        {
          "name": "Frontend",
          "count": 5
        }
      ]
    }
  }
}
```

回應欄位說明：
- `data`: 符合條件的文章列表陣列
- `pagination`: 分頁資訊（包含 `totalFiltered`, `limit`, `offset`, `page`, `totalPages`）
- `aggregations.totalCategories`: 套用發布狀態與時間條件後的文章總數，並非分類數量
- `aggregations.totalTags`: 套用發布狀態、時間與 `type` 條件後的標籤資料列總數，並非去重後標籤數量
- `aggregations.categories`: 套用發布狀態與時間條件的分類聚合；不受 `type`、`tag` 篩選影響；僅回傳至少有一篇符合條件文章的分類，不會補 `count: 0`
- `aggregations.tags`: 套用發布狀態、時間與 `type` 條件的標籤聚合；不受 `tag` 篩選影響；僅回傳至少有一篇符合條件文章的標籤，不會補 `count: 0`

可能錯誤：

- `400 BAD_REQUEST`: `startTime` 或 `endTime` 格式無效（非 ISO 8601 格式），或 `startTime` 晚於 `endTime`
- `500 INTERNAL_ERROR`: 伺服器內部錯誤

### 12.2 GET /api/articles/:slug

根據 slug 取得單篇文章詳細內容。

- 認證: 可選；帶有效 `portfolio_auth` cookie 時會依使用者權限決定是否可查詢草稿
- 權限: `articles:write`（可選），用於查看未發布文章

沒有 cookie 時可匿名查詢已發布內容；若帶有無效或過期 cookie，optional auth 會回傳 `401 UNAUTHORIZED`，不會降級成匿名請求。

未登入或沒有 `articles:write` 權限時，只能取得 `is_published=1` 的文章；具備 `articles:write` 權限時，可取得同 slug 的草稿文章。

Path Params:

- `slug`: 必填，文章的 slug

成功回應 `200 OK`：

```json
{
  "success": true,
  "data": {
    "id": 1,
    "slug": "my-article",
    "title": "My Article",
    "type": "article",
    "cover_image": "https://example.com/image.jpg",
    "excerpt": "Article summary...",
    "content": "Full article content...",
    "tags": ["tag1", "tag2"],
    "github_url": "https://github.com/...",
    "demo_url": "https://demo.com/...",
    "view_count": 100,
    "is_published": 1,
    "published_at": "2026-01-01T00:00:00.000Z",
    "created_at": "2026-01-01 00:00:00",
    "updated_at": "2026-01-01 00:00:00",
    "galleryImages": [
      {
        "url": "https://example.com/screenshots/dashboard.png",
        "label": "管理後台首頁",
        "sort_order": 0
      }
    ]
  }
}
```

可能錯誤：

- `404 NOT_FOUND`: 找不到該文章
- `500 INTERNAL_ERROR`: 伺服器錯誤

### 12.3 POST /api/articles

新增文章（需要認證和權限）。

- 認證: 必須帶 `portfolio_auth` cookie；另需 `X-CSRF-Token`
- 權限: `articles:write`

Request body：

```json
{
  "slug": "my-new-article",
  "title": "My New Article",
  "type": "article",
  "content": "Article content...",
  "cover_image": "https://example.com/image.jpg",
  "excerpt": "Short summary...",
  "tags": ["tag1", "tag2"],
  "github_url": "https://github.com/...",
  "demo_url": "https://demo.com/...",
  "is_published": true,
  "galleryImages": [
    {
      "url": "https://example.com/screenshots/dashboard.png",
      "label": "管理後台首頁",
      "sort_order": 0
    },
    {
      "url": "https://example.com/screenshots/editor.png",
      "label": "文章編輯畫面",
      "sort_order": 1
    }
  ]
}
```

欄位說明：

- `slug`: 必填，唯一識別符；限小寫英數字與單一連字號分隔，最多 100 字元
- `title`: 必填，非空白，最多 200 字元
- `type`: 必填，非空白，最多 50 字元
- `content`: 必填，非空白，最多 100,000 字元
- `cover_image`: 可選，封面圖片 URL
- `excerpt`: 可選，文章摘要
- `tags`: 可選，最多 10 個非空標籤，每個最多 50 字元
- `github_url`: 可選，最多 255 字元
- `demo_url`: 可選，最多 255 字元
- `is_published`: 可選，是否發布，預設 false
- `cover_image`: 最多 255 字元；`excerpt` 最多 2,000 字元
- `galleryImages`: 可選，文章底部圖片集；每項必須有非空 `url`（最多 2048 字元），`label` 可省略（最多 200 字元），`sort_order` 可省略但若提供必須是非負整數；未提供排序時依陣列索引排序。查詢結果依 `sort_order` 遞增，相同值依建立順序排列

建立成功的 `data` 會包含 `galleryImages` 陣列，元素格式為 `{ "url": "...", "label": "...", "sort_order": 0 }`。

成功回應 `200 OK`：

```json
{
  "success": true,
  "message": "文章建立成功",
  "data": {
    "id": 1,
    "slug": "my-new-article",
    "title": "My New Article",
    "type": "article",
    "content": "Article content...",
    "galleryImages": [
      {
        "url": "https://example.com/screenshots/dashboard.png",
        "label": "管理後台首頁",
        "sort_order": 0
      }
    ],
    "is_published": 1,
    "created_at": "2026-01-01 00:00:00"
  }
}
```

可能錯誤：

- `400 BAD_REQUEST`: JSON 無效或欄位格式/長度不符合限制（必填欄位為 `slug`、`title`、`type`、`content`）
- `401 UNAUTHORIZED`: 未提供 Token
- `403 FORBIDDEN`: 無 `articles:write` 權限
- `409 CONFLICT`: slug 已存在
- `500 INTERNAL_ERROR`: 伺服器錯誤

### 12.4 PUT /api/articles/:id

更新文章（需要認證和權限）。

- 認證: 必須帶 `portfolio_auth` cookie；另需 `X-CSRF-Token`
- 權限: `articles:write`

Path Params:

- `id`: 必填，文章 ID

Request body：

```json
{
  "slug": "updated-article",
  "title": "Updated Article",
  "type": "article",
  "content": "Updated content...",
  "is_published": true,
  "galleryImages": [
    {
      "url": "https://example.com/screenshots/dashboard.png",
      "label": "管理後台首頁",
      "sort_order": 0
    }
  ]
}
```

欄位說明：目前實作要求送出完整文章 payload；缺少 `slug`、`title`、`type` 或 `content` 會回傳 `400 BAD_REQUEST`。缺少的選填文章欄位會被寫成 `NULL`，缺少 `is_published` 會被視為 `false`；省略 `tags` 會清空原標籤。`galleryImages` 若省略會保留現有圖片；傳入 `[]` 會清空圖片集；傳入陣列會取代原有圖片。每項的 `label`、`sort_order` 規則與 POST 相同，省略 `sort_order` 時依陣列索引排序。

更新成功時會回傳完整的文章資料與資料庫目前保存的 `galleryImages`；SQLite 的布林欄位實際以 `0` 或 `1` 回傳，`tags` 會回傳陣列。

成功回應 `200 OK`：

```json
{
  "success": true,
  "message": "文章更新成功",
  "data": {
    "id": 1,
    "slug": "updated-article",
    "title": "Updated Article",
    "type": "article",
    "cover_image": null,
    "excerpt": null,
    "content": "Updated content...",
    "github_url": null,
    "demo_url": null,
    "tags": [],
    "galleryImages": [
      {
        "url": "https://example.com/screenshots/dashboard.png",
        "label": "管理後台首頁",
        "sort_order": 0
      }
    ],
    "is_published": 1,
    "published_at": "2026-01-01T12:00:00.000Z",
    "created_at": "2026-01-01 00:00:00",
    "updated_at": "2026-01-01 12:00:00"
  }
}
```

可能錯誤：

- `400 BAD_REQUEST`: 缺少文章 ID
- `401 UNAUTHORIZED`: 未提供 Token
- `403 FORBIDDEN`: 無 `articles:write` 權限
- `404 NOT_FOUND`: 找不到該文章
- `500 INTERNAL_ERROR`: 更新重複的 `slug` 目前可能落入此錯誤，尚未轉成 `409 CONFLICT`
- `500 INTERNAL_ERROR`: 伺服器錯誤

### 12.5 DELETE /api/articles/:id

刪除文章（需要認證和權限）。

- 認證: 必須帶 `portfolio_auth` cookie；另需 `X-CSRF-Token`
- 權限: `articles:delete`

Path Params:

- `id`: 必填，文章 ID

成功回應 `200 OK`：

```json
{
  "success": true,
  "message": "文章已成功刪除"
}
```

可能錯誤：

- `400 BAD_REQUEST`: 缺少文章 ID
- `401 UNAUTHORIZED`: 未提供 Token
- `403 FORBIDDEN`: 無 `articles:delete` 權限
- `404 NOT_FOUND`: 找不到該文章
- `500 INTERNAL_ERROR`: 伺服器錯誤

## 13. F. Permissions

### 13.1 GET /api/permissions

- 認證: 必須帶 `portfolio_auth` cookie
- 權限: `permissions:read`

成功回應：

```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "action": "resume:update",
      "description": "更新履歷資料"
    }
  ]
}
```

可能錯誤：

- `401 UNAUTHORIZED`
- `403 FORBIDDEN`
- `500 INTERNAL_ERROR`

### 13.2 Upload

#### POST /api/upload

- 認證：必須帶 `portfolio_auth` cookie；另需 `X-CSRF-Token`
- 權限：`articles:write`
- Content-Type：`multipart/form-data`
- 必填檔案欄位：`image`

檔案會存入 R2，成功回應為 `200 OK`，`data.url` 為 `${CDN_URL}/images/YYYYMM/<id>.<副檔名>`：

```json
{
  "success": true,
  "data": {
    "url": "https://cdn.example.com/images/202609/a1b2c3d4.png"
  }
}
```

目前 controller 未驗證檔案 MIME type、大小或內容；呼叫端應自行限制上傳內容。缺少有效檔案回傳 `400 BAD_REQUEST`；CSRF 驗證失敗回傳 `403 CSRF_FAILED`；缺少 `articles:write` 回傳 `403 FORBIDDEN`；R2 寫入失敗回傳 `500 INTERNAL_ERROR`。

#### GET /api/upload/images/:yearMonth/:filename

- 認證：無；權限：無
- 成功時直接回傳圖片 binary 與物件 HTTP metadata，不使用統一 JSON envelope
- 查無圖片時回傳 `404`

## 14. 前端串接提醒

- 除了公開端點以外，其餘 API 都需要由瀏覽器帶上 `portfolio_auth` cookie；除了 login／logout 外，所有寫入請求還需要 `X-CSRF-Token`。
- JSON request body 請附帶 `Content-Type: application/json`；`POST /api/upload` 使用 `multipart/form-data`，由瀏覽器自行設定 boundary。
- 使用者 API 的 request body 使用 `isActive`，response 則是 `is_active`。
- 角色與權限綁定請使用 `roleIds` 與 `permissionIds`。
- 當前後端沒有 refresh token 與 Swagger/OpenAPI 文件；已提供 `POST /api/auth/logout`。
- Articles API 支持分頁，`page` 和 `pageSize` 參數可用於控制分頁。

## 15. 範例串接

### 登入

```bash
curl -X POST http://localhost:8787/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"dou7011@gmail.com","password":"your-password"}'
```

### 取得目前登入者資訊

```bash
curl http://localhost:8787/api/auth/me \
  -b 'portfolio_auth=<jwt-token>'
```

### 取得履歷

```bash
curl http://localhost:8787/api/resume/zh
```

### 取得已發布文章列表（分頁）

```bash
curl "http://localhost:8787/api/articles?page=1&pageSize=10&type=article"
```

### 取得單篇文章

```bash
curl http://localhost:8787/api/articles/my-article
```

### 新增文章

```bash
curl -X POST http://localhost:8787/api/articles \
  -b 'portfolio_auth=<jwt-token>; portfolio_csrf=<csrf-token>' \
  -H 'X-CSRF-Token: <csrf-token>' \
  -H 'Content-Type: application/json' \
  -d '{
    "slug": "my-article",
    "title": "My Article",
    "type": "article",
    "content": "Article content...",
    "is_published": true
  }'
```

### 更新履歷

```bash
curl -X PUT http://localhost:8787/api/resume \
  -b 'portfolio_auth=<jwt-token>; portfolio_csrf=<csrf-token>' \
  -H 'X-CSRF-Token: <csrf-token>' \
  -H 'Content-Type: application/json' \
  -d '{
    "lang": "zh",
    "title": "我的履歷",
    "summary": "簡介",
    "skills": [],
    "experience": [],
    "education": [],
    "certifications": []
  }'
```

### 登出

```bash
curl -X POST http://localhost:8787/api/auth/logout \
  -b 'portfolio_auth=<jwt-token>; portfolio_csrf=<csrf-token>' \
  -H 'X-CSRF-Token: <csrf-token>'
```

## 附錄：歷史版補充說明

以下內容是早期文件保留的補充範例，與前方章節重複。若欄位、狀態碼或行為描述不一致，請以前方端點總表、文章章節與目前 `src/` 實作為準；維護新內容時請更新前方章節，不要在此附錄新增契約。

> 注意：本附錄中的舊 Bearer Token 範例僅供歷史追溯，已不適用於目前實作。目前認證請依第 3 節使用 `portfolio_auth` HttpOnly cookie，寫入請求依 CSRF 規則帶 `X-CSRF-Token`。

### 6.3 Resume

#### GET /api/resume/:lang

- 認證: 無
- 權限: 無

Path Params:

- `lang`: 必填，只接受 `zh` 或 `en`

成功回應 `200 OK`

```json
{
  "success": true,
  "data": {
    "id": 1,
    "lang": "zh",
    "title": "林和泰的個人履歷",
    "summary": "我是林和泰...",
    "skills": [
      {
        "category": "程式語言",
        "items": ["Python", "JavaScript", "TypeScript"]
      }
    ],
    "experience": [],
    "education": [],
    "certifications": [],
    "updated_at": "2026-06-02 09:00:00"
  }
}
```

可能錯誤:

- `400 BAD_REQUEST`: `lang` 非 `zh` 或 `en`
- `404 NOT_FOUND`: 找不到對應語系資料
- `500 INTERNAL_ERROR`: 伺服器錯誤

#### PUT /api/resume

- 認證: `portfolio_auth` cookie；寫入請求另需 `X-CSRF-Token`
- 權限: `resume:update`

Request Headers:

```http
Cookie: portfolio_auth=<jwt-token>
X-CSRF-Token: <csrf-token>
Content-Type: application/json
```

Request Body:

```json
{
  "lang": "zh",
  "title": "林和泰的個人履歷",
  "summary": "新的履歷摘要",
  "skills": [
    {
      "category": "程式語言",
      "items": ["Python", "TypeScript"]
    }
  ],
  "experience": [
    {
      "company": "公司名暫不公開",
      "title": "實習生",
      "startDate": "2023/09",
      "endDate": "2026/09",
      "description": "工作內容"
    }
  ],
  "education": [
    {
      "school": "國立勤益科技大學",
      "degree": "資訊工程系學士",
      "startDate": "2022/09",
      "endDate": "2026/06"
    }
  ],
  "certifications": [
    {
      "name": "Microsoft Azure AZ-900",
      "credentialId": "H558-0163",
      "description": "Microsoft Azure Fundamentals"
    }
  ]
}
```

欄位說明:

- `lang`: 必填，只接受 `zh` 或 `en`
- `title`: 建議必填，資料表為 `NOT NULL`
- `summary`: 可選
- `skills`: 可選，陣列
- `experience`: 可選，陣列
- `education`: 可選，陣列
- `certifications`: 可選，陣列

成功回應 `200 OK`

```json
{
  "success": true,
  "message": "履歷更新成功"
}
```

可能錯誤:

- `400 BAD_REQUEST`: `lang` 缺失或不合法
- `401 UNAUTHORIZED`: 未登入或 Token 無效
- `403 FORBIDDEN`: 權限不足或帳號停用
- `500 INTERNAL_ERROR`: 伺服器錯誤

### 6.4 Users

#### GET /api/users

- 認證: `portfolio_auth` cookie
- 權限: `users:read` 或 `users:write`
- Query: 無

成功回應 `200 OK`

```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "email": "dou7011@gmail.com",
      "is_active": 1,
      "created_at": "2026-06-02 09:00:00",
      "roles": [
        {
          "id": 1,
          "name": "SUPER_ADMIN"
        }
      ]
    }
  ]
}
```

備註:

- 目前沒有分頁、搜尋、排序 query 參數

可能錯誤:

- `401 UNAUTHORIZED`
- `403 FORBIDDEN`
- `500 INTERNAL_ERROR`

#### GET /api/users/:id

- 認證: `portfolio_auth` cookie
- 權限: `users:read` 或 `users:write`

Path Params:

- `id`: 使用者 ID

成功回應 `200 OK`

```json
{
  "success": true,
  "data": {
    "id": 1,
    "email": "dou7011@gmail.com",
    "is_active": 1,
    "created_at": "2026-06-02 09:00:00",
    "roles": [
      {
        "id": 1,
        "name": "SUPER_ADMIN"
      }
    ]
  }
}
```

可能錯誤:

- `400 BAD_REQUEST`: 缺少 `id`
- `401 UNAUTHORIZED`
- `403 FORBIDDEN`
- `404 NOT_FOUND`: 查無使用者
- `500 INTERNAL_ERROR`

#### POST /api/users

- 認證: `portfolio_auth` cookie；另需 `X-CSRF-Token`
- 權限: `users:write`

Request Body:

```json
{
  "email": "new-user@example.com",
  "password": "user-password",
  "isActive": 1,
  "roleIds": [2, 3]
}
```

欄位說明:

- `email`: 必填，需唯一
- `password`: 必填
- `isActive`: 必填，`1` 或 `0`
- `roleIds`: 可選，角色 ID 陣列；若有傳入會直接建立綁定

成功回應 `201 Created`

```json
{
  "success": true,
  "message": "使用者建立與角色指派成功！"
}
```

可能錯誤:

- `400 BAD_REQUEST`: 缺少必填欄位
- `401 UNAUTHORIZED`
- `403 FORBIDDEN`
- `409 CONFLICT`: `email` 已存在
- `500 INTERNAL_ERROR`

#### PUT /api/users/:id

- 認證: `portfolio_auth` cookie；另需 `X-CSRF-Token`
- 權限: `users:write`

Path Params:

- `id`: 使用者 ID

Request Body:

```json
{
  "isActive": 1,
  "password": "optional-new-password",
  "roleIds": [1, 2]
}
```

欄位說明:

- `isActive`: 必填，`1` 或 `0`
- `password`: 可選；有傳且非空字串時才更新密碼
- `roleIds`: 可選；如果有傳陣列，會全量覆寫該使用者的角色綁定

成功回應 `200 OK`

```json
{
  "success": true,
  "message": "使用者與角色更新成功！"
}
```

可能錯誤:

- `400 BAD_REQUEST`: 缺少 `id` 或 `isActive`
- `401 UNAUTHORIZED`
- `403 FORBIDDEN`
- `409 CONFLICT`: 停用自己、移除自己的管理權限，或變更後沒有任何啟用中的管理員
- `500 INTERNAL_ERROR`

#### DELETE /api/users/:id

- 認證: `portfolio_auth` cookie；另需 `X-CSRF-Token`
- 權限: `users:delete`

Path Params:

- `id`: 使用者 ID

成功回應 `200 OK`

```json
{
  "success": true,
  "message": "使用者已成功移除！"
}
```

備註:

- 刪除使用者後，`user_roles` 會跟著資料庫外鍵 `ON DELETE CASCADE` 一併清除

可能錯誤:

- `400 BAD_REQUEST`: 缺少 `id`
- `401 UNAUTHORIZED`
- `403 FORBIDDEN`
- `409 CONFLICT`: 刪除自己目前登入的帳號，或刪除後沒有任何啟用中的管理員
- `500 INTERNAL_ERROR`

### 6.5 Roles

#### GET /api/roles

- 認證: `portfolio_auth` cookie
- 權限: `roles:read` 或 `roles:write`

成功回應 `200 OK`

```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "name": "SUPER_ADMIN",
      "description": "超級管理員，擁有全部後台權限",
      "permissions": [
        {
          "id": 1,
          "action": "resume:update"
        }
      ]
    }
  ]
}
```

可能錯誤:

- `401 UNAUTHORIZED`
- `403 FORBIDDEN`
- `500 INTERNAL_ERROR`

#### GET /api/roles/:id

- 認證: `portfolio_auth` cookie
- 權限: `roles:read` 或 `roles:write`

Path Params:

- `id`: 角色 ID

成功回應 `200 OK`

```json
{
  "success": true,
  "data": {
    "id": 1,
    "name": "SUPER_ADMIN",
    "description": "超級管理員，擁有全部後台權限",
    "permissions": [
      {
        "id": 1,
        "action": "resume:update"
      }
    ]
  }
}
```

可能錯誤:

- `400 BAD_REQUEST`: 缺少 `id`
- `401 UNAUTHORIZED`
- `403 FORBIDDEN`
- `404 NOT_FOUND`: 查無角色
- `500 INTERNAL_ERROR`

#### POST /api/roles

- 認證: `portfolio_auth` cookie；另需 `X-CSRF-Token`
- 權限: `roles:write`

Request Body:

```json
{
  "name": "CONTENT_EDITOR",
  "description": "內容編輯者",
  "permissionIds": [1]
}
```

欄位說明:

- `name`: 必填，角色名稱，需唯一
- `description`: 可選
- `permissionIds`: 可選，權限 ID 陣列

成功回應 `201 Created`

```json
{
  "success": true,
  "message": "角色建立與權限指派成功！"
}
```

可能錯誤:

- `400 BAD_REQUEST`: 缺少 `name`
- `401 UNAUTHORIZED`
- `403 FORBIDDEN`
- `409 CONFLICT`: 角色名稱已存在
- `500 INTERNAL_ERROR`

#### PUT /api/roles/:id

- 認證: `portfolio_auth` cookie；另需 `X-CSRF-Token`
- 權限: `roles:write`

Path Params:

- `id`: 角色 ID

Request Body:

```json
{
  "name": "USER_ADMIN",
  "description": "帳號與 RBAC 管理者",
  "permissionIds": [2, 3, 4, 5, 6, 7, 8]
}
```

欄位說明:

- `name`: 必填
- `description`: 可選
- `permissionIds`: 可選；如果有傳陣列，會全量覆寫該角色的權限綁定

成功回應 `200 OK`

```json
{
  "success": true,
  "message": "角色更新與權限指派成功！"
}
```

可能錯誤:

- `400 BAD_REQUEST`: 缺少 `id` 或 `name`
- `401 UNAUTHORIZED`
- `403 FORBIDDEN`
- `409 CONFLICT`: 名稱與其他角色衝突
- `409 CONFLICT`: 變更會移除自己的管理權限，或變更後沒有任何啟用中的管理員
- `500 INTERNAL_ERROR`

#### DELETE /api/roles/:id

- 認證: `portfolio_auth` cookie；另需 `X-CSRF-Token`
- 權限: `roles:delete`

Path Params:

- `id`: 角色 ID

成功回應 `200 OK`

```json
{
  "success": true,
  "message": "角色已成功移除！"
}
```

備註:

- 刪除角色後，`user_roles` 與 `role_permissions` 會因外鍵 `ON DELETE CASCADE` 自動清除

可能錯誤:

- `400 BAD_REQUEST`: 缺少 `id`
- `401 UNAUTHORIZED`
- `403 FORBIDDEN`
- `409 CONFLICT`: 刪除會移除自己的管理權限，或刪除後沒有任何啟用中的管理員
- `500 INTERNAL_ERROR`

### 6.6 Permissions

#### GET /api/permissions

- 認證: `portfolio_auth` cookie
- 權限: `permissions:read`

成功回應 `200 OK`

```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "action": "resume:update",
      "description": "更新履歷資料"
    }
  ]
}
```

可能錯誤:

- `401 UNAUTHORIZED`
- `403 FORBIDDEN`
- `500 INTERNAL_ERROR`

## 7. 前端串接注意事項

## 7.1 Header 規則

- 除了公開端點以外，其餘 API 都需要 `portfolio_auth` cookie；除了 login／logout 外，所有寫入請求還需要 `X-CSRF-Token`
- 有 request body 的請求要帶 `Content-Type: application/json`

### 7.2 欄位命名不一致處

- 使用者 API 的啟用狀態，request body 用 `isActive`，response 用 `is_active`
- 履歷資料內部欄位大多採前端常見 camelCase，例如 `startDate`, `endDate`, `credentialId`
- 角色與權限綁定採 `roleIds`, `permissionIds`

### 7.3 後端目前未提供的能力

- 沒有 refresh token 機制
- 已提供 `POST /api/auth/logout`，但沒有 refresh token 機制
- 沒有分頁、搜尋、排序 query
- 沒有集中式 schema validation；各 controller 僅驗證其實際實作的欄位與條件
- 沒有 OpenAPI / Swagger 文件

### 7.4 建議前端型別

```ts
type ApiSuccess<T> = {
  success: true
  message?: string
  data?: T
}

type ApiError = {
  success: false
  code: 'BAD_REQUEST' | 'UNAUTHORIZED' | 'FORBIDDEN' | 'NOT_FOUND' | 'CONFLICT' | 'INTERNAL_ERROR'
  message: string
}
```