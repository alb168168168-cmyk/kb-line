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
- `IDS`：LINE ID 列表，现为 `["@641fvehp"]`（官方号）。个人号如需 `~id` 形式请写成 `"~xxxx"`（页面显示时去掉 ~）。
- `CLICK_ENDPOINT`：现为空 = 不轮换，始终用 IDS[0]。填入后，**点击按钮**（或点复制）时调用。
- `CLICK_TIMEOUT_MS`：等服务器返回的最长时间，默认 1500 毫秒，超时就用当前 ID 直接跳，不卡用户。

## 服务端要做什么（分流系统负责人）
1. 提供一个接口（HTTPS），页面点击时发 `POST <CLICK_ENDPOINT>?sid=<随机会话号>&c=<广告标记，可空>`。
2. 接口返回 JSON：`{"id":"@xxxx"}`（官方号带 @，个人号如 `~xxxx` 或不带前缀均可；只允许字母数字 . _ - 和开头的 ~ @，2–40 位）。
3. **只在这个接口被调用（=点击）时才计数**，页面打开不计数。
4. 规则：每个个人号分满 6 人（6 次点击）后换下一个；4 个个人号都满了后，之后都返回官方号 @641fvehp。
5. 同一个 `sid` 重复请求必须返回同一个 ID 且不重复计数（页面一次访问只会请求一次，但网络重试可能重复）。
6. 允许跨域：`Access-Control-Allow-Origin` 设为落地页域名（或 *），允许 POST；响应加 `Cache-Control: no-store`。
7. 接口失败/超时：页面自动用 IDS[0] 跳转并发 sendBeacon 补报，不会卡住用户。
8. 页面拿到 ID 后会更新按钮链接和显示的 ID，并存在 sessionStorage，同一次访问再点不再计数。

## 测试
`test/run.js`（puppeteer-core + 系统 Chrome）：iPhone/Android 的 FB 内置浏览器 UA 下检查按钮链接、提示、复制；并用本地模拟接口验证「打开不计数、点击才计数」。截图：`screenshot_ios.png`、`screenshot_android.png`。
