# 飞熊羽毛球

面向业余羽毛球爱好者与俱乐部群主的同城球局报名微信小程序。原生 WXML / WXSS / JavaScript 开发，后端基于 **WorkBuddy Cloud Service**（PostgreSQL + PostgREST 风格查询 + RLS 行级权限 + RPC + 云存储 + 微信授权登录），不依赖自建服务器，也不使用微信原生 `wx.cloud` 云开发。

![](generated-images/screenshot.png)

小程序二维码：

![](generated-images/qrcode.png)

> 品牌口号：业余球友的同城球局接龙平台。  
>
> **上架版本说明（不采集地理位置）**：本版本不获取、不保存用户的任何地理位置信息，不使用 `wx.getLocation`、`wx.chooseLocation`、`wx.openLocation`，`app.json` 中也没有 `requiredPrivateInfos` 与 `permission` 声明。首页按城市、关键词与日期筛选并按开场时间排序；发布活动时手动填写球馆名称与详细地址（不存经纬度）；详情页展示文字地址并支持一键复制，可粘贴到第三方地图 App 自行导航。

---

## 目录

- [核心功能](#核心功能)
- [角色与业务流程](#角色与业务流程)
- [技术栈与架构](#技术栈与架构)
- [目录结构](#目录结构)
- [页面与组件说明](#页面与组件说明)
- [数据库与后端接口](#数据库与后端接口)
- [快速开始](#快速开始)
- [后端配置与二次开发](#后端配置与二次开发)
- [构建、测试与发布](#构建测试与发布)
- [开源发布前必看](#开源发布前必看)
- [常见问题 FAQ](#常见问题-faq)
- [路线图与许可证](#路线图与许可证)

---

## 核心功能

### 球友端

- **找球局**：首页按城市、关键词（活动名、俱乐部名、球馆名）、日期与快捷条件筛选，默认按开场时间排序，支持下拉刷新。
- **看详情**：查看活动时间、费用、水平要求、场地信息、已报名名单和候补队列，封面图支持大图预览。
- **球馆地址**：详情页展示球馆名称与文字地址，点击「复制地址」写入剪贴板，可粘贴到高德 / 百度等第三方地图 App 搜索导航（小程序不调用任何地图定位接口）。
- **报名与候补**：满员后自动进入候补队列并生成候补序号；报名结果页直接展示群主收款微信号。
- **取消规则**：
  - 候补球友可随时自助退出；
  - 距开场 **24 小时以上**的正式报名可自助取消，释放名额后候补按序递补；
  - 距开场不足 24 小时关闭自助取消，引导联系群主后台处理。
- **报名记录与退款对账**：查看个人全部报名状态、线下付款状态、取消记录；对已线下转账的退款可查看对账金额并联系群主。
- **个人资料**：微信授权登录后维护头像、昵称、羽毛球等级（新手入门至教练/专业级共 7 档）、城市与个人简介。
- **活动分享**：活动详情支持生成微信会话分享卡片（`onShareAppMessage`）。

### 群主 / 俱乐部管理端

- **先建俱乐部，再发活动**：用户只有先创建俱乐部才能成为群主并发布活动；活动归属所选俱乐部。
- **俱乐部资料**：名称、城市、简介、Logo、联系微信号；Logo 上传至云存储。
- **活动发帖**：
  - 设置标题、封面、球馆（从球馆库选择，或手动填写球馆名称与详细地址新建）、起止时间、人数、预缴费用（元，内部以“分”存储）、水平要求、备注说明；
  - 自动带出俱乐部的收款微信号，单场活动可覆盖；
  - 收费活动未填写收款微信号时会弹窗提醒补填。
- **报名管理后台**：
  - 查看正式报名、候补与已取消名单（含球友昵称、等级、备注、报名与收款状态）；
  - 手动确认 / 撤销“线下已收款”（仅收费活动，免费活动禁止标记收款）；
  - 取消单个报名或整场取消活动；
  - **线下退款待办**：展示需要线下退还的款项，线下转账后点击标记“已退还”完成销账。

### 线下资金模式（重要产品决策）

本项目 **不接微信支付、不代收资金、不支持收款码图片**，只展示群主的个人微信号：

1. 球友复制群主微信号，在微信里搜索添加、备注并转账；
2. 群主在后台确认“已收款”（状态 `paid`）；
3. 取消报名只释放名额、触发候补递补并生成退款对账记录，**平台不会自动打款**；
4. 若球友确实已线下转账，需自行联系群主退回；群主线下退完后在后台标记“已退还”。

这样设计可以避免小程序支付资质、虚拟支付类目、商户号进件、iOS Apple 支付限制以及资金池退款余额不足等问题。相应地，**线上状态以群主手工标记为准，存在一定信任成本**，仅适合熟人或同城小圈子球局，不适合完全陌生人平台直接规模化运营。

---

## 角色与业务流程

| 角色 | 前置条件 | 能做什么 |
| --- | --- | --- |
| 游客 / 未登录用户 | 无需登录 | 浏览首页活动列表、搜索筛选、查看活动详情、查看并复制球馆地址 |
| 已登录球友 | 绑定有效 AppID 并完成微信登录 | 报名 / 候补、自助取消（满足时间规则）、上传头像、编辑资料、查看个人报名与退款对账 |
| 群主 | 已登录，且是某俱乐部的 `owner_id` | 维护俱乐部、发布活动、管理报名、标记线下收款、取消单人 / 整场、标记线下退款已退还 |

> 权限不仅在前端隐藏按钮：数据库启用了 RLS（Row Level Security）策略、列级授权和带 `owner_id` 校验的 `SECURITY DEFINER` RPC。非群主直接调用管理 RPC 会被数据库拒绝。

---

## 技术栈与架构

- **小程序端**：原生小程序框架（无 Taro / uni-app），`WXML + WXSS + JavaScript + JSON`。
- **运行特性**：开启 `style: "v2"`、`lazyCodeLoading: "requiredComponents"`，未写死基础库版本。
- **后端服务**：WorkBuddy Cloud Service，通过 `@tencent-ai/workbuddy-cloud-sdk/miniprogram` 访问：
  - `cloud.auth`：会话查询与微信登录（`wx.login` 拿 code 后调用 `cloud.auth.signInWithWechat(code, appid)`）；
  - `cloud.database`：链式查询 `.from(...).select(...)`、插入 / 更新，以及 `.rpc(name, params)` 调用数据库函数；
  - `cloud.storage`：图片上传、单张 / 批量签名 URL 读取（缓存 25 分钟，有效期 30 分钟）。
- **第三方依赖**（位于 `miniprogram/package.json`，均可从公网 npm registry 安装）：
  - `@tencent-ai/workbuddy-cloud-sdk`（构建的小程序包内含云端所需模块）
  - `@tencent-ai/workbuddy-analytics`（埋点初始化失败不影响主业务）
  - 开发依赖 `miniprogram-ci`（脚本手动构建 `miniprogram_npm`）
- **包体积控制**：主包当前估算约 **0.58 MB**（含构建后的 `miniprogram_npm`），低于微信小程序 2MB 主包上限。

### 技术方案选型说明

本项目架构概括为一句话：**前端使用原生 WXML / WXSS / JavaScript；后端交给托管的 WorkBuddy Cloud Service（PostgreSQL + PostgREST 风格查询 + RLS 行级权限 + RPC + 云存储 + 微信授权登录），既不依赖自建服务器，也不使用微信原生 `wx.cloud` 云开发。**

#### 1. 这句话怎么理解？

- **「原生 WXML / WXSS / JavaScript 开发」只约束前端**：页面结构、样式和业务交互使用小程序原生能力编写（`Page({...})`），不使用 Taro、uni-app 等跨端框架。前端写法与后端选型相互独立，三种后端方案下页面代码完全相同。
- **「后端基于 WorkBuddy Cloud Service」说明数据与后端能力交给谁托管**：
  - **PostgreSQL**：关系型数据库，存 `clubs`、`venues`、`activities`、`registrations`、`profiles`、`refunds` 等二维表，支持外键关联与事务；
  - **PostgREST 风格查询**：前端通过 `cloud.database.from('activities').select(...)` 链式查询增删改查与多表关联，无需手写 SQL 接口；
  - **RLS 行级权限**：权限边界落在数据库层（如公开活动人人可读、用户只能改自己的资料、群主只能管理自己俱乐部的报名），即使请求参数被篡改也无法越权；
  - **RPC**：复杂事务逻辑写成数据库函数（如报名占坑与候补递补 `enroll_activity`、昵称唯一校验与资料保存 `upsert_my_profile`、取消报名 `cancel_my_registration` 等），在单个数据库事务中原子执行，避免并发超卖与重复提交；
  - **云存储**：头像、俱乐部 Logo、活动封面统一存云端对象存储，展示时换签名 URL 读取；
  - **微信授权登录**：`wx.login()` 获取临时 `code`，调用 `cloud.auth.signInWithWechat(code, appid)` 换取 WorkBuddy 会话令牌，后续请求凭令牌识别用户身份。
- **「不依赖自建服务器，也不使用 `wx.cloud`」排除另外两条常见路线**：小程序后端不只有“买云服务器自己写后端”或“微信云开发”两种选择；本项目走第三条路——现成的第三方托管后端（BaaS）。

#### 2. 三种后端技术方案架构对比

![小程序三种后端技术方案架构对比](docs/architecture-options.svg)

| 对比维度 | 方案一：WorkBuddy Cloud Service（本项目采用） | 方案二：微信原生 `wx.cloud` 云开发 | 方案三：自建服务器后端 |
|---|---|---|---|
| **前端写法** | 原生 WXML/WXSS/JS | 原生 WXML/WXSS/JS | 原生 WXML/WXSS/JS |
| **通信方式** | 标准 HTTPS 请求，用 WorkBuddy SDK | 微信私有通道 `wx.cloud.*` | 标准 HTTPS 请求（`wx.request`） |
| **域名要求** | 需配 `request` 合法域名（平台域名已完成备案与证书配置） | **免配域名、免备案**，微信内部直接通 | 需自有域名，**必须完成 ICP 备案**，自行申请 SSL 证书并配置 Nginx 转发，加入小程序合法域名 |
| **数据库类型** | **PostgreSQL（关系型）**，表结构明确、支持外键与多表关联 | **文档型数据库（NoSQL）**，集合 + JSON 文档，复杂关联能力较弱 | 自行安装 MySQL / PostgreSQL / Redis 等（或另购云数据库） |
| **权限控制** | **RLS 行级权限**（SQL 策略精确到行，数据库自动兜底） | 数据库安全规则（JSON 规则） | **自己在后端接口代码中写鉴权与归属校验**（如 JWT + 逐接口权限判断，漏判即越权） |
| **业务逻辑位置** | 数据库函数（RPC / PL/pgSQL）+ 云接口，如报名事务、昵称防重 | Node.js 云函数，通过 `wx.cloud.callFunction` 调用 | 用 Java / Go / Node.js / Python 编写完整后端服务（Spring Boot / Go / NestJS / Django 等） |
| **微信登录** | `wx.login` 拿 code → WorkBuddy 接口换会话 token | 云函数内 `cloud.getWXContext()` 直接获取 `openid` | 服务端自行调用微信 `code2session` 换 `openid/session_key`，自行签发与维护 JWT/Session |
| **文件/图片存储** | 内置云存储 + 签名 URL | 内置云存储，微信生态内读取方便 | 需自购对象存储（COS/OSS）或管理服务器磁盘，自行实现上传、签名与清理 |
| **基础设施运维** | **平台负责**：服务器、数据库升级、备份、扩容 | **微信负责**：云函数环境与数据库运维 | **全部自己负责**：环境安装、进程守护（PM2/systemd/Docker）、安全补丁、定时备份、监控报警、故障抢修 |
| **成本结构** | 按套餐/用量付费，无需另购服务器 | 资源包 / 按量计费（有免费额度） | 服务器 + 域名 +（可选云数据库/对象存储）持续付费，**人力维护时间成本最高** |
| **定制自由度与平台绑定** | 高（SQL/RPC/事务能力强），接口遵循 WorkBuddy 规范 | 中（受云函数规格、超时与配额约束），深度绑定微信生态 | **最高**，代码与数据完全自有，可任意扩展中间件与外部系统 |
| **适合场景** | 中小团队/个人项目，希望快速上线且需要强关系数据库、事务与精细权限 | 个人开发者、轻量工具型小程序，追求最快上手与免域名备案 | 有专业后端与运维团队、业务逻辑极复杂、需要深度定制或已有自建基础设施 |

#### 3. 为什么选择方案一（选型结论）

- **业务匹配度高**：球局报名是典型的**关系型 + 强事务**场景（俱乐部—活动—球馆多表关联、正式名额与候补递补、防超卖、昵称全局唯一），PostgreSQL + RPC 事务 + RLS 能在数据库层一次性保证正确性与安全性。
- **无需自建运维与备案**：相比方案三，省去了购买服务器、ICP 备案（通常 1～3 周）、HTTPS 证书、Nginx 配置、后端鉴权体系搭建和日常运维；相比方案二，避免了文档型数据库在多表关联与复杂事务上的短板，并保留了通用 PostgreSQL 的可迁移性。
- **唯一需要注意的代价**：前端走标准 HTTPS 请求，必须在小程序后台配置 `request` 合法域名（详见下文「域名白名单与合法域名校验」）。
- **何时考虑换其他方案**：若项目只做极轻量的信息展示且想完全免域名配置，可考虑方案二；若未来发展成有专职后端团队、复杂计费结算或强自研系统集成的平台，再评估迁移到方案三（届时前端 WXML/WXSS 基本不变，主要重写数据访问层与后端接口逻辑）。

---

## 目录结构

仓库采用标准微信小程序工程布局：仓库根目录放 `project.config.json` 和脚本，小程序源码放在 `miniprogram/` 子目录中。这样做也能避免把前端源码目录误判为 Node.js Web 服务项目。

```text
wx-mini-program/
├── project.config.json              # 微信开发者工具工程配置（miniprogramRoot 指向 miniprogram/）
├── README.md                        # 本说明文档
├── .wbapp_*.privacy.json            # WorkBuddy 平台隐私接口用途清单
├── scripts/
│   ├── build-npm.js                 # 调用 miniprogram-ci 手动构建 npm 包
│   └── validate-project.js          # 静态检查、npm 产物加载探针、隐私与包体积校验
├── generated-images/                # Logo 设计原图与预览图（非运行必需，开源可选保留）
├── docs/
│   └── architecture-options.svg     # README 中的三种后端技术方案架构对比图
└── miniprogram/                     # 小程序根目录（代码、资源、npm 依赖都在这里）
    ├── app.js                       # 全局会话缓存、个人资料缓存、埋点初始化
    ├── app.json                     # 页面路由、tabBar、基础窗口配置（无位置权限声明）
    ├── app.wxss                     # 全局样式与设计变量
    ├── package.json                 # npm 脚本与依赖声明
    ├── package-lock.json            # 锁定依赖版本（建议提交 Git）
    ├── miniprogram_npm/             # npm 构建产物（由 build-npm.js 生成）
    ├── node_modules/                # npm 安装目录（不应提交 Git）
    ├── assets/
    │   ├── brand-logo.png            # 内嵌品牌 Logo（240x240）
    │   └── tabbar/                  # 底部 tabBar 图标（普通 + 选中态）
    ├── components/
    │   ├── login-banner/            # 未登录提示与跳转登录横幅
    │   └── offline-pay-card/        # 微信号展示与“一键复制”组件
    ├── pages/                       # 10 个业务页面（见下节）
    └── utils/
        ├── cloud-config.js          # 云环境 endpoint 与客户端 publishableKey
        ├── cloud.js                 # 初始化 WorkBuddy Cloud 客户端单例
        ├── auth.js                  # wx.login、微信授权登录、登出、读取我的资料
        ├── storage.js               # 图片上传（8MB 上限）与签名 URL 缓存解析
        ├── format.js                # 日期（兼容 iOS）、金额、相对时间等格式化
        ├── city.js                  # 城市列表与城市关键词匹配
        ├── content-check.js         # 用户发布文本的本地敏感词与违规引流过滤
        ├── offline-pay.js           # 线下收款 / 退款状态文案与取消确认文案
        └── workbuddy-cloud-diagnostics.js  # 云请求诊断封装
```

---

## 页面与组件说明

底部 `tabBar` 共 4 项：找球局、报名记录、俱乐部、我的。全局共 10 个页面：

| 页面路径 | 类型 | 说明 |
| --- | --- | --- |
| `pages/index/index` | tabBar | 找球局首页：暖橙/珊瑚色顶部横幅、城市选择、搜索、日期/快捷筛选、按开场时间排序、活动卡片列表 |
| `pages/records/records` | tabBar | 报名记录与“退款对账”两个标签；支持退出候补 / 取消报名、查看微信号、联系群主 |
| `pages/manage/manage` | tabBar | 我的俱乐部：我创建的俱乐部列表与名下发布的活动入口 |
| `pages/profile/profile` | tabBar | 我的：未登录品牌卡片与规则说明；登录后展示个人资料入口、菜单、关于与登出 |
| `pages/detail/detail` | 普通页 | 活动详情：名单、候补队列、球馆文字地址与复制地址、分享、报名/取消入口 |
| `pages/enroll/enroll` | 普通页 | 报名确认与结果页：填写备注，展示群主收款微信号及复制组件 |
| `pages/club-edit/club-edit` | 普通页 | 新建 / 编辑俱乐部资料与联系微信号 |
| `pages/activity-edit/activity-edit` | 普通页 | 发布活动：选择俱乐部、选择常用球馆或手动填写球馆名称与地址、上传封面、填写费用和微信号 |
| `pages/activity-admin/activity-admin` | 普通页 | 群主报名管理：确认收款、取消单人、整场取消、线下退款待办销账 |
| `pages/edit-profile/edit-profile` | 普通页 | 编辑个人头像、昵称、等级、城市与简介 |

自定义组件：

- `login-banner`：提示登录身份用途并提供登录入口；只负责引导，具体微信登录逻辑在 `utils/auth.js`。
- `offline-pay-card`：接收属性 `wechat`、`amountText`，点击“一键复制”写入剪贴板（`wx.setClipboardData`）。不包含收款码、图片预览或支付跳转。

---

## 数据库与后端接口

### 表结构概览

数据库共 6 张核心表和 1 个统计视图：

| 对象 | 作用 | 主要字段（非完整 DDL） |
| --- | --- | --- |
| `profiles` | 用户资料 | `owner_id`（关联认证用户）、`nickname`、`avatar_path`、`level`、`city`、`bio`、`updated_at` |
| `clubs` | 俱乐部 | `id`、`name`、`owner_id`、`city`、`intro`、`logo_path`、`contact_wechat`、`created_at` |
| `venues` | 球馆地点 | `id`、`name`、`address`、`district`（仅文字信息，不存经纬度） |
| `activities` | 羽毛球活动 | `id`、`club_id`、`owner_id`、`venue_id`、`title`、`cover_path`、`description`、`start_time`、`end_time`、`capacity`、`fee_cents`、`pay_wechat`、`level_requirement`、`status`、`is_demo` |
| `registrations` | 报名与候补记录 | `id`、`activity_id`、`user_id`、`user_nickname`、`user_avatar`、`user_level`、`status`、`waitlist_no`、`amount_cents`、`pay_status`、`note` |
| `refunds` | 线下退款对账单 | `id`、`registration_id`、`activity_id`、`user_id`、`amount_cents`、`reason`、`status`（`pending_offline` / `offline_done`）、`remark`、`created_at` |
| `activity_seat_stats`（视图） | 活动人数聚合 | `activity_id`、`confirmed_count`、`waitlist_count`（首页、报名页、俱乐部页按此视图统计名额） |

常用枚举值：

- 活动 `status`：`published`（报名中）、`cancelled`（已取消）。
- 报名 `status`：`confirmed`（正式报名）、`waitlist`（候补中）、`cancelled`（已取消）。
- 报名 `pay_status`：`free`、`unpaid`、`paid`、`refund_pending`、`refunded`、`unpaid_closed`。
- 退款 `refunds.status`：`pending_offline`（待群主线下退还）、`offline_done`（已线下退还）。

### 前端调用的 RPC

以下写操作全部在数据库端事务函数中完成，避免并发超员、越权改单和状态不一致：

| RPC 名称 | 参数 | 权限与业务规则 |
| --- | --- | --- |
| `enroll_activity` | `p_activity_id`, `p_note` | 已登录用户报名；有名额则 `confirmed`，满员则 `waitlist`；校验活动可报名状态 |
| `cancel_my_registration` | `p_registration_id` | 本人取消；候补随时可退，正式报名要求距开始 >= 24 小时；触发候补递补与线下退款对账 |
| `owner_cancel_registration` | `p_registration_id` | 仅活动所属群主；取消单人并触发候补递补，不受 24 小时自助取消限制 |
| `cancel_activity` | `p_activity_id` | 仅活动所属群主；整场置为 `cancelled`，取消活动下仍有效的报名并生成线下退款对账 |
| `owner_set_offline_pay` | `p_registration_id`, `p_paid` | 仅活动所属群主；在 `paid` 与 `unpaid` 间切换；免费活动拒绝标记收款 |
| `owner_mark_refund_offline_done` | `p_refund_id` | 仅活动所属群主；退款单置 `offline_done`，对应报名 `pay_status` 置 `refunded` |
| `upsert_my_profile` | `p_nickname`, `p_avatar_path`, `p_level`, `p_city`, `p_bio` | 登录用户新增或更新自己的 `profiles` 记录 |

所有 `owner_*` RPC 均已撤销 `PUBLIC` / `anon` 执行权限，只授权 `authenticated` 并在函数内部核对俱乐部的 `owner_id`。修改数据库权限时请保留这一约束，不要把群主 RPC 开放给匿名角色。

### 开源部署后端的现实约束（请先读）

仓库已包含完整建库迁移脚本 `database/schema.sql`（含 6 张表、1 个统计视图、索引、RLS 策略、最小权限 GRANT 与 7 个 `SECURITY DEFINER` RPC）。当前 `miniprogram/utils/cloud-config.js` 指向当前 WorkBuddy 应用 `wbapp_kOyAuxy7R5Pcefx35oTiRx` 的云环境。如果你要 fork 后部署到自己的后端：

1. **直接沿用仓库里的 `cloud-config.js`**：连的是作者当前的应用环境，建议替换为自己的环境以避免数据混用。
2. **迁移到自己的后端（推荐给 fork 用户）**：
   - 如果你继续使用 **WorkBuddy Cloud Service**：在 WorkBuddy 中创建属于自己的小程序后端应用，通过 `exec_sql`（`mode: migrate`，逐条执行）应用 `database/schema.sql` 补齐 schema，再把该应用激活后返回的 `endpoint` 和 `publishableKey` 写入 `miniprogram/utils/cloud-config.js`，并同步更新隐私清单及 `validate-project.js` 中的 `wbAppId`。
   - 如果你想换成 **自建 Supabase / PostgreSQL**：前端使用了 `@tencent-ai/workbuddy-cloud-sdk` 的接口封装与 `cloud.auth.signInWithWechat(code, appid)` 微信登录，换成纯 Supabase 需要改写 `utils/cloud.js`、`utils/auth.js`、`utils/storage.js` 并自行实现微信 code 换 session 的服务端逻辑，工作量不小。更省事的路径是继续用 WorkBuddy Cloud，或只把数据接口层替换成你自己的 HTTPS API。

---

## 快速开始

### 1. 环境准备

- **微信开发者工具**：稳定版（Stable Build），并开启服务端口（设置 → 安全设置）以便需要时通过 CLI 编译。
- **Node.js >= 18**（`@tencent-ai/workbuddy-cloud-sdk` 声明要求 Node >= 18，建议使用 Node 20 LTS）。
- **小程序 AppID**：
  - 只想看界面：`touristappid`（仓库默认值）即可导入。
  - 想测试微信登录、真机预览、上传图片或发布：需要你自己的已注册微信小程序 AppID，且该 AppID 需绑定到你自己的 WorkBuddy 后端应用。

### 2. 克隆与安装依赖

```bash
git clone https://github.com/<你的用户名>/<你的仓库名>.git
cd <你的仓库名>/miniprogram
npm ci
```

构建小程序 npm 包（生成 `miniprogram/miniprogram_npm`）：

```bash
# 当前目录仍在 miniprogram/ 下
npm run build:npm
```

也可以在仓库根目录执行：

```bash
node scripts/build-npm.js
```

> 构建脚本使用 `miniprogram-ci.packNpmManually` 输出到 `miniprogram/miniprogram_npm`，如果 `node_modules` 未安装或构建警告数大于 0，脚本会以非零状态码退出。

### 3. 导入微信开发者工具

1. 打开微信开发者工具 → 导入项目。
2. **目录选择仓库根目录**（包含 `project.config.json` 的那一层，不是 `miniprogram/`）。
3. AppID 填写你自己的 AppID，或先保留 `touristappid` 体验游客浏览。
4. 编译运行。

如果提示找不到 `@tencent-ai/workbuddy-cloud-sdk/miniprogram` 等模块：

- 确认已经执行了 `npm ci` 和 `npm run build:npm`；
- 检查 `miniprogram/miniprogram_npm/` 是否存在；
- 或在开发者工具菜单选择 **工具 → 构建 npm** 后重新编译。

### 4. 运行本地校验脚本

无需打开微信开发者工具即可做一轮静态与模块加载检查：

```bash
# 方式一：仓库根目录
node scripts/validate-project.js

# 方式二：miniprogram/ 目录下（test 与 validate 都指向同一脚本）
cd miniprogram && npm test
```

校验内容包含：

- 10 个页面的四件套文件（`.js/.wxml/.wxss/.json`）与组件引用完整性；
- `tabBar` 图标与页面路由一致性、`lazyCodeLoading` 配置；
- JS 语法、`require` 相对路径、禁用浏览器 API（`window/document/localStorage/直接 fetch`）检查；
- WXML 标签配对与非法模板表达式（如箭头函数、`String()`、`.map()`、函数调用）检查；
- `miniprogram_npm` 构建产物可加载性、10 个 `Page` 与 2 个 `Component` 的注册探针；
- WorkBuddy 隐私用途清单完整性与主包 2MB 体积上限检查。

> 注意：`validate-project.js` 第 204 行左右写死了 `wbAppId`（当前为 `wbapp_kOyAuxy7R5Pcefx35oTiRx`），用于查找 `.<wbAppId>.privacy.json` 隐私文件。如果你在 WorkBuddy 中切换了绑定的新应用，需要同步修改这里的 `wbAppId`，并保留对应的隐私清单文件。

### 5. 域名白名单与合法域名校验

`project.config.json` 默认开启了 `"urlCheck": true`。小程序线上版必须在 **微信公众平台 → 开发 → 开发管理 → 开发设置 → 服务器域名** 中配置 HTTPS 合法域名：

- **request 合法域名**：WorkBuddy API 地址，例如 `https://mp-api.app.workbuddy.host`（以你自己云环境 `cloud-config.js` 的 `endpoint` 为准）。
- **uploadFile / downloadFile 合法域名**：若云存储上传和签名下载使用了独立存储域名，也须一并加入（可在真机调试或开发者工具 Network 面板确认实际请求域名）。

在开发阶段，也可以在开发者工具「详情 → 本地设置」临时勾选 **不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书** 来联调，但**发布前必须配好白名单，不能依赖这个选项上线**。

### 6. 微信登录与预览面板联调

微信登录链路为：

```text
wx.login() 获取临时 code
  → 读取 wx.getAccountInfoSync().miniProgram.appId
  → cloud.auth.signInWithWechat(code, appid) 换取 WorkBuddy 会话
```

必须满足：

- 运行时 AppID 不能是 `touristappid`（代码中显式拦截并给出提示）；
- 该小程序 AppID 已在 WorkBuddy 应用中完成绑定，WorkBuddy 侧能完成微信 code 换 openid（在 WorkBuddy 项目预览面板的 **分享 / Share** 入口绑定有效 AppID，由平台写入小程序 AppSecret）；
- 使用「预览」生成二维码，在手机微信客户端内测试登录最准确（模拟器微信授权行为与真机不完全一致）。

---

## 后端配置与二次开发

### 修改云环境

编辑 `miniprogram/utils/cloud-config.js`：

```js
module.exports = {
  endpoint: 'https://mp-api.app.workbuddy.host',
  publishableKey: '你的客户端 publishableKey',
};
```

- 这里的 `publishableKey`（`wbpk_...`）属于**公开给客户端的密钥**，本来就打包在小程序代码里，安全性依赖 RLS 和 RPC 权限控制，而不是靠隐藏它。
- **绝对不要**把 `service_role` / secret 管理员密钥、AppSecret、`miniprogram-ci` 上传代码私钥放进前端代码或 Git 仓库。

### 更换品牌名和 Logo

品牌名 `飞熊羽毛球` 分散在以下位置，改名时需要一起搜索替换：

- `miniprogram/app.json`：`navigationBarTitleText`
- `miniprogram/app.js`：`globalData.appName`
- `miniprogram/pages/index/index.json` 与 `index.wxml`：页面标题与品牌名
- `miniprogram/pages/profile/profile.js`、`profile.wxml`：关于文案与品牌说明
- `miniprogram/pages/detail/detail.js`：分享标题 `【飞熊羽毛球】...`
- `project.config.json`：`projectname`、`description`
- 代码内的小程序名/包名标识：`miniprogram/package.json`

Logo 文件为 `miniprogram/assets/brand-logo.png`（240×240 PNG，用于首页与「我的」页卡片）。若要替换微信后台的“小程序头像”，请在微信公众平台后台上传 **小于 2MB** 的图片（仓库 `generated-images/` 中有 1024×1024、约 753KB 的版本）。

### 主题色

- 首页顶部横幅已改为暖橙/珊瑚色：渐变定义在 `miniprogram/pages/index/index.wxss` 的 `.hero`，首页导航栏颜色在 `pages/index/index.json`（`#E85D3F`）。
- 全局导航栏、底部 `tabBar` 选中色、部分页面按钮/标签仍沿用初版绿色（如 `#0B6B4F`、`#D8F34E`，见 `app.json` 和 `app.wxss`）。若希望全站统一暖橙色系，需要同步调整 `app.json`、`app.wxss` 和各页面 WXSS。

### 上传与存储规则

- 允许扩展名：`jpg`、`jpeg`、`png`、`webp`；单张图片最大 **8MB**（`utils/storage.js` 校验）。
- 上传目录：
  - 共享目录（`cloud.storage.sharedPath`）：活动封面 `activity-covers/`、俱乐部 Logo `club-logos/`；
  - 用户私有目录（`cloud.storage.userPath`）：个人头像 `avatars/`。
- 数据库保存的是对象存储路径（`cover_path`、`logo_path`、`avatar_path`），展示时通过 `resolveSignedUrls` 换取签名 URL 渲染。替换存储实现时请同时修改读写两端。

### 球馆地址与第三方导航

- 小程序不采集位置、不存球馆经纬度，`venues` 表只保存球馆名称、详细地址与行政区；`database/schema.sql` 已不含坐标列。从旧版本升级的线上库如果仍保留 `latitude` / `longitude` 列，代码不会读取或写入，可忽略或自行执行 `ALTER TABLE public.venues DROP COLUMN ...` 清理。
- 首页不再做距离计算与距离排序，改为城市 + 关键词 + 日期筛选，并按开场时间排序。
- 详情页点击「复制地址」调用 `wx.setClipboardData` 写入球馆文字地址，用户可粘贴到高德 / 百度 / 腾讯地图等第三方 App 中搜索并导航；`wx.setClipboardData` 属于剪贴板隐私接口，需在隐私保护指引中声明（已包含在剪贴板用途中）。
- 第三方导航的路线与到达时间以地图 App 实际规划为准。

---

## 构建、测试与发布

### 日常开发推荐流程

```bash
cd miniprogram
npm ci
npm run build:npm
npm test
```

改完页面后，在开发者工具里重新编译并至少检查：

- 首页搜索、城市选择、日期与快捷筛选；
- 登录态切换（`getApp().resetSession()` / `resetProfile()` 缓存清理）；
- 一个群主账号发布活动，另一个普通账号报名、满员候补、取消递补；
- 群主确认收款后取消，检查是否生成 `pending_offline` 对账记录，并在标记退还后正确销账。

### 发布上线清单

当前正式 AppID 为 `wx29cc3554089aa70c`（已写入 `project.config.json`），云后端为 `wbapp_kOyAuxy7R5Pcefx35oTiRx`。备案通过后按下面顺序完成：

1. **request 合法域名**：在微信公众平台「开发管理 → 开发设置 → 服务器域名」把 `https://mp-api.app.workbuddy.host` 加入 request 合法域名。云 SDK 走 `wx.request`，不配置会在体验版/正式版报 `url not in domain list`，登录与所有数据请求都会失败。
2. **用户隐私保护指引**（设置 → 服务内容声明）：如实填写相册选图、头像昵称（`UserInfo`）、剪贴板、用户发布内容等用途（当前版本已不用位置接口，无需声明位置信息）。根目录 `.wbapp_*.privacy.json` 是 WorkBuddy 侧用途清单，不能替代微信后台配置。
3. **服务类目与微信认证**：添加与业务匹配的类目（运动健身 / 工具等），确认账号已完成微信认证；含球局、俱乐部等用户发布内容时，审核可能要求 UGC / 社交类目资质。
4. **位置相关配置**：当前版本不调用任何位置 / 地图接口（无 `wx.getLocation`、`wx.chooseLocation`、`wx.openLocation`），`app.json` 无 `requiredPrivateInfos` 与 `permission` 声明，因此无需在「开发管理 → 接口设置」申请地理位置接口，隐私指引中也无需声明位置信息。首页按城市、关键词与日期筛选并按开场时间排序；发布活动时手动填写球馆名称与地址；详情页可复制地址跳转第三方地图 App。
5. **AppID 绑定云应用**：在 WorkBuddy 小程序应用卡片预览右上角点「分享」→「绑定已有小程序」扫码授权，再发体验版验证登录；云登录用 `wx.login` 的 code + 当前 AppID 换取会话，未绑定会登录失败。
6. **云数据库**：6 张表与 RLS 已开启；上线前按需清理 `is_demo` 演示数据。
7. **内容安全**：提交前已用 `miniprogram/utils/content-check.js` 做本地敏感词与违规引流拦截（活动名/说明、俱乐部名/简介、昵称/简介、报名备注）。本地词库无法替代微信机器审核，正式规模化运营建议在服务端接入 `security.msgSecCheck` / `mediaCheckAsync`。
8. 上传前执行 `npm run build:npm && npm test`，确认主包小于 2MB（当前约 0.58 MB），再在 WorkBuddy 预览面板或小程序后台提交体验版 / 正式版审核。

> 涉及在线支付功能的扩展：当前代码库已删除 `utils/payment.js` 和全部在线支付参数。若未来要接回在线支付，必须由服务端统一下单并校验支付回调，不能靠前端点击把 `pay_status` 改成 `paid`；同时还要评估虚拟支付类目、商户号资质、iOS 支付通道及原路退款资金链路。

---

## 开源发布前必看

当前工程目录 **尚未执行 `git init`**。推送到 GitHub 前，建议按下面的清单整理。

### 1. 先加 `.gitignore`

建议在根目录创建 `.gitignore`（下面给出可直接复制的模板）：

```gitignore
# macOS / IDE
.DS_Store
.idea/
.vscode/

# 依赖与构建产物
miniprogram/node_modules/
node_modules/

# WorkBuddy 本地工作区与平台生成文件（含本地记忆、应用映射等）
.workbuddy/
*.genie
*.miora

# 环境变量、私钥与上传密钥
.env
.env.*
*.key
private*.key

# 可选：Logo 生成中间产物（需要保留设计原图时可不忽略）
# generated-images/
```

关于 `miniprogram/miniprogram_npm/`：

- **不提交**（追加 `miniprogram/miniprogram_npm/` 到 `.gitignore`）：仓库更干净，贡献者克隆后必须先 `npm ci && npm run build:npm`，否则 `npm test` 会因缺少构建产物而失败。
- **提交**：别人下载源码后在开发者工具里能更快跑起来，但每次升级依赖都要重新构建并提交。

`miniprogram/package-lock.json` **建议提交**以锁定版本。根目录的 `.wbapp_*.privacy.json` 不含密钥，且被 `validate-project.js` 校验，**建议保留提交**。

### 2. 检查敏感信息与个人数据

推送前执行一次检查（或全局搜索关键词）：

- 是否包含管理员 `service_role`、AppSecret、私钥文件；
- 是否包含真实用户的手机号、微信号、昵称或头像路径（数据库不在 Git 里，但如果导出过 SQL/CSV 测试数据需要脱敏）；
- `.workbuddy/memory/` 等本地工作日志不要上传到公开仓库；
- `cloud-config.js` 中的 `wbpk_...` 是客户端公开配置，不是管理员密钥，但它指向作者当前云实例。公开前请确认该实例的 RLS 已正确限制写入，或替换成专门的演示环境。

### 3. 首次初始化并推送

```bash
git init
git add .
git status          # 提交前务必检查暂存区里没有 node_modules、密钥和本地缓存
git commit -m "Initial commit: Feixiong Badminton mini program"
git branch -M main
git remote add origin https://github.com/<你的用户名>/<你的仓库名>.git
git push -u origin main
```

### 4. 上线运营风险提醒（也建议写进 GitHub About / Issues 须知）

- **UGC 内容安全**：当前代码未接入微信文本/图片内容安全检测（如 `security.msgSecCheck`、`security.mediaCheckAsync`）。公开上线前建议对活动标题、简介、昵称等接入内容安全审核，并按平台要求设置类目与投诉入口。
- **线下交易纠纷**：平台不经手资金、不校验真实到账，仅做信息撮合与对账标记，应在用户规则中明确提示球友核验群主身份、谨慎私下转账。
- **球馆地址与导航**：小程序不采集、不保存经纬度，球馆地址由群主手动填写，可能不准确；复制到第三方地图 App 后的路线与到达时间以地图实际规划为准。

---

## 常见问题 FAQ

**1. 导入后点登录提示「当前为游客 AppID，无法完成微信授权登录」？**  
这是代码里主动做的检查。在 `project.config.json` 换成已绑定 WorkBuddy 云环境的真实小程序 AppID，并在 WorkBuddy 预览面板「分享 / Share」中完成 AppID 绑定后重试。

**2. 编译报 `module '@tencent-ai/workbuddy-cloud-sdk/miniprogram.js' is not defined` 或找不到模块？**  
通常是 `miniprogram/miniprogram_npm` 未生成或不在正确位置。进入 `miniprogram/` 执行 `npm ci && npm run build:npm`，然后重启开发者工具编译。

**3. 为什么没有距离排序、地图选点和导航按钮？**  
当前上架版本不采集用户地理位置，已移除定位、地图选点、地图标记与坐标存储，也因此不需要申请地理位置接口权限。首页改按城市、关键词与日期筛选并按开场时间排序；发布活动时手动填写球馆名称和详细地址；活动详情页提供「复制地址」，粘贴到地图 App 即可查看路线。

**4. 上传图片报「图片大小不能超过 8MB」或上传失败？**  
先确认已登录（上传接口要求存在 `session.user`）。再检查图片是否超过 8MB、云存储桶权限是否允许登录用户写入、真机/正式版是否配置了存储域名白名单。

**5. 调用群主接口报 `permission denied` 或「不是该俱乐部群主」？**  
说明权限拦截正常生效。确认当前登录会话所属用户是该活动所属 `clubs.owner_id`；不要用普通球友账号测试群主后台。

**6. 为什么取消报名后钱没有自动退回？**  
这是当前版本的明确设计：平台不走微信支付，只记录 `pending_offline` 退款待办并释放名额。球友已私下转账的，由群主在微信转账退还给球友后手动点击「标记已退还」。

**7. 运行 `npm test` 提示找不到隐私清单文件？**  
根目录需要存在 `.<wbAppId>.privacy.json`。如果你换了新 WorkBuddy 应用或重命名了隐私文件，请同步修改 `scripts/validate-project.js` 中的 `wbAppId` 常量。

---

## 路线图与许可证

后续适合补充的方向：

- 将完整数据库 DDL、RLS 策略与 RPC 导出为版本化迁移文件（如 `database/migrations/`），让 fork 一键重建后端；
- 接入微信文本与图片内容安全检测；
- 全站视觉统一为暖橙/珊瑚色系（目前首页已改，其余页面部分仍为绿色）；
- 增加群二维码以外的社群沉淀方式（如活动群公告文本、开赛前提醒订阅消息）；
- 抽离品牌配置与主题变量，方便 fork 一键换名换色。

许可证：MIT
