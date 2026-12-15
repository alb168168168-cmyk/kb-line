# Kubpay LINE 落地页 v2（FB 内置浏览器可靠唤起 LINE）

单文件 `index.html`，无外部依赖，泰文，黑金。替换原 `/go/h` 的 302 跳转。

## 行为
- 绿色大按钮「เปิด LINE เพิ่มเพื่อน」：iOS 用 `https://line.me/R/ti/p/<ID>`；Android 用
  `intent://ti/p/<ID>#Intent;scheme=line;package=jp.naver.line.android;S.browser_fallback_url=<编码后的 https://line.me/R/ti/p/<ID>>;end`。
  按 UA 判断；ID 里的 @ 已编码为 %40。
- 按钮下显示分配到的 LINE ID + 一键复制（Clipboard API，失败用 execCommand 兜底，成功显示「คัดลอกแล้ว」）。
- UA 含 FBAN/FBAV/FB_IAB/FBIOS/Instagram/Line 时，显著显示「เปิดไม่ได้ กดมุมขวาบน แล้วเลือกเปิดในเบราว์เซอร์」。
- 页面里有注释掉的 Meta Pixel Contact 事件占位（`track()` 里）。

## 配置（index.html 里的 CONFIG）
- `IDS`：现为 `["@641fvehp"]`。IDS[0] 是兜底 ID（接口为空、失败或超时都用它）。
- `CLICK_ENDPOINT`：现为空 = 不轮换。填入如 `https://<域名>/api/next-line` 后，**点按钮**（或这次访问还没分到 ID 时点复制）才调用。
- `CLICK_TIMEOUT_MS`：默认 1500 毫秒，超时直接用 @641fvehp 跳转，不卡用户。
- 页面地址参数 `?src=fb1` / `?src=fb2` 原样传给接口；没有就传 `fb`。

## 服务端要做什么（分流系统负责人）
1. 接口：`GET /api/next-line?src=fb1|fb2`（页面还会带 `&sid=<随机会话号>`，可忽略，也可用来去重）。
2. 返回 JSON：`{"line_id":"@xxx 或 xxx","url":"https://line.me/..."}`。
   - `line_id`：页面显示和复制用。官方号带 @；个人号可写 `xxx` 或 `~xxx`（页面拼链接时自动补 ~，显示时去掉 ~）。只能是字母、数字和 . _ -，长度 2–40 位。
   - `url`：可选。iOS 和其他系统优先用它（必须以 `https://line.me/` 开头）；Android 一律由 line_id 拼成 intent:// 链接。
   - 旧格式 `{"id":"..."}` 也认。
3. **只在接口被调用时计数**（= 用户点了按钮），页面打开不调用、不计数。
4. 每个个人号分满 6 次后换下一个；4 个个人号都满后一律返回官方号 `@641fvehp`。
5. 跨域：`Access-Control-Allow-Origin: https://alb168168168-cmyk.github.io`（或 `*`），响应头加 `Cache-Control: no-store`。
6. 接口失败或超时（1.5 秒）不影响用户：页面自动用 @641fvehp 跳转（这种情况可能已计数，属正常误差）。
7. 页面拿到 ID 后存在本次会话里，同一次访问再点不会再调用。

## 测试
`test/run.js`（puppeteer-core + 系统 Chrome）：iPhone/Android 的 FB 内置浏览器 UA 下检查按钮链接、提示、复制；并用本地模拟接口验证「打开不计数、点击才计数」。截图：`screenshot_ios.png`、`screenshot_android.png`。
