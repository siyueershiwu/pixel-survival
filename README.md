# 像素生存 / Pixel Survival

一款用 **HTML5 Canvas + 原生 JavaScript** 写的像素风生存养成小游戏。  
无任何外部依赖,无构建步骤,双击 `index.html` 即可运行。

![preview](https://placeholder.invalid/0x0) <!-- 上传后可换成截图 -->

## 玩法

- **WASD / 方向键** 移动角色
- 武器(**像素小刀** / **激光枪**)全自动攻击,无需按键
- 击杀怪物积累经验,**升级** 时四选一强化
- 拾取回血道具(绿色十字)补充生命
- BOSS 级怪物(**冰棘 Lv6** / **熔岩巨像 Lv7**)有全屏 HP 条
- 生命归零则游戏结束

## 运行

### 直接打开
浏览器(推荐 Chrome / Edge / Firefox)**双击 `index.html`** 即可游玩。

### 本地起服务(可选,推荐)
部分浏览器对 `file://` 协议有限制,推荐用本地 HTTP 服务:

```bash
# Python 3
python -m http.server 8000

# Node (如已装 http-server)
npx http-server -p 8000
```

然后访问 <http://localhost:8000>。

## 怪物图鉴

| 等级 | 名字 | 颜色 | 特点 | 出现条件 |
|---|---|---|---|---|
| Lv1 | 小史莱姆 | 绿 | 近战,血薄 | Lv 1+ |
| Lv2 | 粉团子 | 粉 | 近战,稍硬 | Lv 4+ |
| Lv3 | 黄蜂 | 黄 | 远程 1 弹道 | Lv 7+ |
| Lv4 | 紫灵 | 紫 | 远程 3 弹道 | Lv 10+ |
| Lv5 | 暖焰 | 橙 | 远程 8 弹道 | Lv 13+ |
| Lv6 | 冰棘 | 青 | 远程 6 弹道,BOSS(≤3) | Lv 16+ |
| Lv7 | 熔岩巨像 | 红 | 远程 12 弹道,BOSS(≤1) | Lv 19+ |

## 数值系统

- **阶梯刷新**:玩家每 3 级解锁更高一级怪,1-N 全部已开放等级都会出现
- **数量上限**:Lv5 起 30 只;Lv15→Lv20 每级 +4,封顶 50
- **经验曲线**:`xpForLevel(lv) = 20 * 1.5^(lv-1) + lv*2`,随等级陡升
- **回血道具**:10-20 秒刷新一个,存在 10 秒后自动消失
- **满血时吃道具不增加血量**(B 上限锁死)

## 文件结构

```
pixel-web-games/
├── index.html      # 页面骨架 + HUD + 模态框
├── style.css       # 暖调卡通像素风样式
├── game.js         # 全部游戏逻辑 (IIFE 闭包)
├── README.md       # 本文件
├── LICENSE         # MIT
└── .gitignore      # 排除本地配置 / 测试产物
```

- `index.html` 内联 favicon,无外部 CDN
- `game.js` 单文件 1100 行,内含 7 个怪物配置 + 完整游戏循环
- 颜色使用**暖调卡通**色板(奶油 / 桃 / 橙 / 棕),无暗黑风格

## 调试 API(高级)

`game.js` 在 `window.__game` 暴露了一系列调试钩子(不推荐玩家使用,设计时为 e2e 测试准备):

```js
window.__game.setGodMode(true)         // 无敌
window.__game.setSilent(true)          // 关闭自动攻击
window.__game.setLevel(20)             // 跳到指定等级
window.__game.forceLevelUp()           // 立即升级
window.__game.spawnPickupAtPlayer()    // 在玩家身上生成回血道具
window.__game.clearPickups()           // 清空所有道具
window.__game.monsterCount             // 当前怪数
window.__game.monsterLevels            // 各等级怪分布 { 1: 12, 2: 3, ... }
window.__game.player                   // 玩家状态浅拷贝
```

## License

MIT
