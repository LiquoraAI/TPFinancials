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
