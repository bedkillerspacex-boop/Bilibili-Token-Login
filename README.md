# Bilibili Token Login

一个独立的浏览器扩展（Manifest V3），用于管理多个 Bilibili Token 账号、查看 Cookie 过期时间，并支持一键切换登录。

## 功能特性

- **多账号管理**：支持导入单个或多个 Token `.json` 文件、直接粘贴 JSON、拖拽导入，以及导出备份。
- **AlwaysWin 小号获取（v1.0.2）**：支持接入 `https://alwayswin.firebounce.today/cookie/api` 直接在弹窗内查询库存与 QQ/IP 双额度并一键获取小号，支持可选 `checkLive` 发号前测活（消耗 2 倍额度），同时支持网页领取时自动捕获入库。
- **Cookie 过期时间监控**：自动解析 `SESSDATA` 及各 Cookie 的过期时间，显示精确到期时间与剩余天数，支持按「有效 / 即将过期（7天内）/ 已过期」筛选。
- **一键切换登录**：通过 `chrome.cookies` 直接写入 `HttpOnly` / `Secure` Cookie 到 `.bilibili.com`、`.biligame.com`、`.bilibili.cn`、`.huasheng.cn`，并可自动刷新已打开的 Bilibili 标签页。
- **当前登录态检测**：实时读取浏览器中当前的 Bilibili `SESSDATA` 状态，支持一键清除 Cookie 退出登录。
- **Cookie 详情查看与复制**：展开查看每条 Cookie 的属性与到期时间，或一键复制标准 Cookie 字符串。

## 安装方式（Chrome / Edge）

1. 打开浏览器扩展管理页面：`chrome://extensions` 或 `edge://extensions`
2. 开启右上角的 **开发者模式**
3. 点击 **加载已解压的扩展程序**
4. 选择本目录 `Bilibili-Token-Login`
