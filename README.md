# MHRS Appearance Workshop

本包材质制作部分来自于jostar0326/-

**外观工坊 · 融合版** 是面向《怪物猎人崛起：曙光》的离线 Android 外观编辑工具。支持在手机上预览模型、调整材质与蒙皮，并分别制作 PC / STM 和 Switch / NSW 外观包。目标槽位为女性公会十字 `pl279`。

[下载 APK / Releases](https://github.com/notmoer/MHRS-Appearance-Workshop/releases) · [首发版本](https://github.com/notmoer/MHRS-Appearance-Workshop/releases/tag/v1.0.0-rc1) 

> **[v1.0.0-rc4](https://github.com/notmoer/MHRS-Appearance-Workshop/releases/tag/v1.0.0-rc4) 是未签名测试构建，不能直接安装。** 如需现成的签名包，请选 rc1（不含后续更新）。

## rc4 · 游戏外观解析与骨骼计算

![外观工坊工作台：白色连衣裙的 3D 预览，三个部件均已匹配贴图](docs/images/rc4-workbench.jpg)

图中 `mesh_005.pmx` 是游戏 MESH 的预览代理，包含 70,490 个三角面、155 根骨骼、3 个部件，3 个部件均已关联贴图。此图展示工作台预览，不是游戏运行画面。

1. **导入素材**：选择 PAK、单独的 MESH、保留目录的散件 ZIP，或包含 PAK 的 ZIP。旧工程请重新导入原包。首次打开默认选中面数最多的模型，可在左侧切换部件。
2. **查看贴图**：工坊按 MDF 材质与 TEX 路径关联底色图。缺图、同名冲突或阴影网格不会强行贴图。单独的 MESH 如无配套资源，只能查看几何。
3. **计算骨骼**：进入「外观制作」，选择「当前模型」（默认）或「全部模型」，点击「计算骨骼」并另存 ZIP。计算基于导入的原始数据，不包含工作台后续编辑，不回写 MESH。

导出包含骨骼层级、绑定矩阵、映射、原始八槽权重、LOD0 重算权重和逐模型报告。支持未加密、未压缩或 Deflate 压缩的兼容 PAK，以及可识别的 MDF2.23 / BC7 TEX.28 底色图。预览不等于完整游戏着色效果。

## 之前的修复

- rc2：导入时统一私有 ZIP 副本中的模型和贴图路径，兼容未标记的 UTF-8、GB18030 和 CP932；原包保持不变。检测到旧缓存路径不一致时，请重新导入原包。
- rc3：制作时检查「操作中心」残留权重。仅当该控制骨唯一、权重占比低于 50% 且其余权重均有可靠人体锚点时，才按原比例分配。报告中的 `control_repair` 给出调整及拦截明细。未改变原始 PMX 或放宽制作校验。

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
