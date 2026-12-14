# REINA 游戏大厅

浏览器里的 3D 掌机，收录四款可独立构建的游戏。游客可直接游玩。登录后，《你画我猜》会用玩家身份关联画廊和收藏。其余游戏保留各自的本地交互与进度。

| 目录 | 内容 | 构建结果 |
| --- | --- | --- |
| `hub-next/` | 掌机、卡带与玩家账号入口 | 原生 HTML、CSS 和 JavaScript，直接提供静态文件 |
| `accounts/` | FastAPI 玩家注册和登录 | Python 服务 |
| `server/` | 画猜联机、房间与作品 | Node.js、SQLite、WebSocket |
| `draw-guess/` | 你画我猜与绘画接龙 | `dist/build/h5/` |
| `ceramics/` | 小陶屋 3D | `dist/` |
| `hana-ikebana/` | 拾花 | `dist/` 及离线 HTML |
| `tidal-range/` | 潮汐试验场 | `dist/index.html` |

## 本地运行

建议使用 Node.js 24、Python 3.11 及独立 Python 环境。在仓库根目录打开 PowerShell 执行以下命令。

```powershell
python -m pip install -r tests/requirements.txt
npm ci
npm --prefix server ci
npm --prefix draw-guess ci --legacy-peer-deps
npm --prefix draw-guess run build:h5
foreach ($project in 'ceramics','hana-ikebana','tidal-range') {
    npm --prefix $project ci
    npm --prefix $project run build
}
python tools/preview.py 18427
```

在浏览器访问 [本地大厅](http://127.0.0.1:18427/)。预览工具每次启动都会生成临时凭据和独立空数据库。关闭预览服务后，临时账号和对局数据不会保留。浏览器里保存的单机进度由浏览器管理。

## 验证

在根目录另开终端。最后两个浏览器测试使用本机 Chrome 和上面的本地预览。

```powershell
python -m unittest discover -s tests
npm test
foreach ($project in 'server','ceramics','hana-ikebana','tidal-range') {
    npm --prefix $project test
}
npm run test:draw
npm run test:account
```

拾花所用公开花材照片的作者与许可列于 [credits.json](hana-ikebana/public/photos/credits.json)。各子项目依赖和素材沿用各自的授权条款。
