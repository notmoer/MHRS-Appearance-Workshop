# MHRS Appearance Workshop

本包材质制作部分来自于jostar0326/-

**开发者：** [notmoer](https://github.com/notmoer)、[jostar0326](https://github.com/jostar0326)

**外观工坊 · 融合版** 是面向《怪物猎人崛起：曙光》的离线 Android 外观编辑工具。支持在手机上预览模型、调整材质与蒙皮，并分别制作 PC / STM 和 Switch / NSW 外观包。目标槽位为女性公会十字 `pl279`。

[下载 APK / Releases](https://github.com/notmoer/MHRS-Appearance-Workshop/releases) · [首发版本](https://github.com/notmoer/MHRS-Appearance-Workshop/releases/tag/v1.0.0-rc1) 

> **[v1.0.0-rc4](https://github.com/notmoer/MHRS-Appearance-Workshop/releases/tag/v1.0.0-rc4) 是未签名测试构建，不能直接安装。** 如需现成的签名包，请选 rc1（不含后续更新）。

## 简易使用教程

![外观工坊：导入外观后，在工作台查看模型与贴图](docs/images/rc4-workbench.jpg)

### 1. 导入素材

打开「工作台」，点右上角 **导入素材**。

- **制作新外观**：把 PMX 模型和贴图按原来的目录结构打成 ZIP，再导入。
- **查看已有模组**：直接导入 PAK，或把 MESH、MDF 和 TEX 按原目录一起打成 ZIP。只导入 MESH 时，模型可能没有贴图。

### 2. 预览和调整

在左侧「模型文件」中选择要查看的部件，点 **全屏** 放大预览。单指拖动旋转，双指缩放。想调整姿势、材质或权重，可以直接在顶部搜索功能名称，点选结果跳转。

### 3. 选择要导出的内容

**制作可用于游戏的外观包**：进入「外观制作」，选择 **NS** 或 **PC**。第一次建议选「静态」和「快速」，点 **开始制作**。完成后进入「结果导出」，查看报告并保存 PAK 或散件 ZIP。

**只提取游戏模型的骨骼和权重**：导入游戏外观后，进入「外观制作」，选择「当前模型」或「全部模型」，点 **计算骨骼**，再保存 ZIP。计算使用导入时的原始模型，不包含后续编辑，也不会修改原模型。

> 提示：想保留当前编辑进度，请点工作台右上角的 **工程 ZIP**。它用于下次继续编辑，不是可直接安装的游戏外观包。

## 使用

1. 在 Android 8.0+ 的 ARM64 设备上安装已签名 APK。使用支持 WebGL 的 Android System WebView，建议横屏操作。
2. 导入模型及贴图工程，在工作台查看模型、网格、材质和骨架。编辑前请备份原文件。
3. 用顶部搜索跳转到姿势对齐、区域笔刷、物理骨查询、选区权重修复等入口。右上角「编辑排版」可切换三套配色。
4. 选择目标平台、物理方式和质量，查看制作报告后再导出。离线检查不等于游戏内验证。本工具不会帮你安装模组。

## 版本约定

首发 `v1.0.0-rc1` 对应已有签名构建 `studio.zhapi.fusion`，Android 内部版本 `7.0.0-rc.7` / `7000700`。发布时仅调整下载文件名，不改变安装包字节。已安装该版的用户无需重复安装。

GitHub 标签从 `v1.0.0-rc1` 到 `v1.0.0-rc9`，第十版为 `v2.0.0`，不使用 `rc10`。后续 Android `versionCode` 需持续递增。

## 从源码构建

仓库包含 Java、WebView 前端、Python 后端、原生近邻搜索源码和离线运行依赖。无需旧版 APK。当前构建脚本已按 Linux ARM64 环境编排。

- JDK 17、Node.js 22+、Python 3.12、Bash、GNU coreutils、AArch64 GCC。
- 通过环境变量 `ANDROID_SDK_ROOT` 提供 Android SDK，安装 platforms 33 / 35 及 build-tools 35.0.0；确保 `aapt2`、`zipalign` 位于 PATH。其他 CPU 架构构建时将 `CC` 设为 AArch64 交叉编译器。

```bash
mkdir -p lab
node tests/selection.js
node tests/repair6.js
node tests/finder7.js
python3 -B tests/test_pack.py
python3 -B tests/test_zipnames.py
python3 -B tests/test_control279.py
bash build.sh
```

构建输出为独立 `build.*/aligned.apk`，未签名。自行安装需使用自己的 Android 签名；不同证书无法覆盖官方发布包。不要把签名材料提交到仓库。`deps/SHA256SUMS` 用于校验构建依赖，不是 APK 校验清单。

## 许可

本项目代码使用 **GNU GPL v3.0 only**，不提供担保。独立社区工具，与 Capcom 无隶属或背书关系。第三方依赖及游戏素材保留各自权利，详见 [第三方说明](THIRD_PARTY_NOTICES.md)。

---

An offline Android workbench for MH Rise: Sunbreak appearance mods, targeting the female Guild Cross slot (`pl279`). Download the signed ARM64 APK from Releases. The first public tag `v1.0.0-rc1` maps to the existing Android build `7.0.0-rc.7`. Build from this tag with `bash build.sh` for an unsigned APK. No in-game validation is implied.
