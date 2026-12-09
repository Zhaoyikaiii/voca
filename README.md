# Voca

Raycast 风格的原生桌面打字背单词客户端，基于 [Native Shell (NSH)](https://nsh.dev/docs/) 构建（TSX 界面层 + Rust `ext/voca-native` 核心引擎）。

## 目录结构

```text
App.tsx                       浮窗宿主、托盘菜单、全局快捷键、视图切换与底部动作栏
App.test.tsx                  11 项 NSH 无头端到端交互测试
src/
├── store.ts                  打字状态机、IME 防护、新词三步微循环、FSRS 覆盖与剪贴板收录
├── sound.ts                  Sound 预解码按键音/升调完成音与 AudioPlayer 离线发音缓存
├── settings.ts               Storage 轻量配置持久化与静默时段判断
├── theme.ts / types.ts       深浅色自适应主题与练习模式定义
└── components/
    ├── PracticeStage.tsx     逐字符槽位、弹簧光标、错键抖动、FSRS 评分条与词条内联编辑
    ├── FeedbackCanvas.tsx    WGSL 径向光效（带 Canvas 回退）与里程碑粒子反馈
    ├── CommandPalette.tsx    Mod+K 原生虚拟化命令面板与跨词书检索
    ├── StatsView.tsx         Plot 热力图/WPM/掌握度图表、ANSI 键盘热图与弱点特训
    ├── ImportExportView.tsx  词书管理、JSON/CSV/Markdown/.apkg 导入与备份导出
    └── SettingsView.tsx      全局快捷键冲突提示、音效/动效、缓存清理与提醒设置
ext/voca-native/              Rust SQLite WAL 持久层、FSRS-5 调度、导入导出与弱点分析
assets/                       应用图标、托盘图标与 7 个预解码 WAV 音效
```

## 常用快捷键

- 全局唤起 / 收起：macOS `⌘⇧K`、Windows `Alt+Shift+K`（可在设置页自定义）
- 命令面板：`⌘K` / `Ctrl+K`
- 置顶钉住 / 自动收起切换：`⌘P` / `Ctrl+P`
- 发音重播 / 切换英美音：`Tab` / `Shift+Tab`
- 提示字母 / 跳过 / 清空输入：`⌥H`（或 `⌘/`）/ `⌘Enter` / `⌘Backspace`
- 收藏生词 / 剪贴板速收：`⌘D` / `⌘⇧V`
- 视图切换：`⌘1` 练习、`⌘2` 统计、`⌘3` 词书、`⌘,` 设置、`Esc` 返回或收起浮窗

## 开发、测试与打包

```sh
nsh run                       # 启动当前平台原生桌面窗口
nsh check                     # 检查 Rust native_module 与 TypeScript 类型
nsh test                      # 运行 Rust 单元测试 + 11 项无头 E2E 测试
nsh build --release           # 构建发布版 JS/字节码与资源
nsh package --target macos    # 打包 .nsh/out/Voca.app
```
