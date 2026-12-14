# TP Financials 部署与维护

[返回项目介绍](../README.md) · [线上看板](https://go.liquora.ai/tp/)

生产环境使用 Nginx、systemd、Python 3、requests 和 flock。部署文件位于 [deploy](../deploy/)。

1. 在 `/opt/tp` 下保留 `dashboard/`、`report_fetcher/config.py`、`refresh.py`、`manual.py` 和 `deploy/`。创建 www-data 可写的 `state/`，首次部署时复制 `dashboard/data.js` 到 `state/data.js`。升级时保留线上快照。
2. 将 `tp-refresh.service`、`tp-refresh.timer`、`tp-manual.socket` 和 `tp-manual@.service` 安装到 `/etc/systemd/system/`。执行 `systemctl daemon-reload`，首次部署运行 `systemctl start tp-refresh.service`，检查日志后执行 `systemctl enable --now tp-refresh.timer tp-manual.socket`。修改已有定时器后执行 `systemctl restart tp-refresh.timer`。
3. 备份现有站点配置，在 go.liquora.ai 的 HTTPS server 内添加 `include /opt/tp/deploy/tp.conf;`。执行 `nginx -t`，通过后平滑重载并验证 `/tp/`、`/tp/data.js` 及手动刷新。
4. 用 `systemctl list-timers tp-refresh.timer` 检查下次执行时间。自动刷新在北京时间 5 月 2 日、9 月 2 日和 11 月 2 日 09:00 运行。

手动刷新由同源 POST 请求 `/tp/refresh` 触发。systemd 按需启动处理进程，手动和定时任务共用文件锁。全站每小时最多手动尝试一次，间隔内返回 HTTP 429 和 Retry-After。校验通过后原子替换快照。

失败时检查 `journalctl -u tp-refresh.service` 和 `journalctl -u 'tp-manual@*'`。需要补录时执行 `systemctl start tp-refresh.service`。

如需撤下整个看板，恢复原站点配置，确认 `nginx -t` 通过后平滑重载，再执行 `systemctl disable --now tp-refresh.timer tp-manual.socket`。

## 公告栏

在 /opt/tp 安装 announcements.py、VERSION、dashboard/announcements.js 和新版首页。需要 requests 及 poppler-utils 提供的 pdftotext。首次部署用仓库的 dashboard/announcements.json 初始化 www-data 可写的 state/announcements.json。线上 dashboard/announcements.json 是指向 ../state/announcements.json 的软链接，升级保留链接和快照。

将 deploy/tp-announcements.service 和 deploy/tp-announcements.timer 安装到 /etc/systemd/system/ 后执行以下命令。

```sh
systemctl daemon-reload
systemctl start tp-announcements.service
systemctl enable --now tp-announcements.timer
systemctl list-timers tp-announcements.timer
```

独立任务每天北京时间 22 点检查东方财富公告列表，以展示时间回溯两个自然月，按公司代码与公告编号去重。复用已生成摘要，新公告从 PDF 提取关键句，无法提取时使用标题概述。列表请求失败或缺少窗口内已收录记录时保留上次快照，使用 journalctl -u tp-announcements.service 排查。停用时执行 systemctl disable --now tp-announcements.timer。
