# Distribution notes / 分发说明

2027-01-01：将外观工坊·融合版 Android 工程整理为 MHRS Appearance Workshop 的首个公开源码版本。构建流程改为直接编译本仓库源码和归档资源，分离签名及运行时；应用逻辑和引擎以 Android 7.0.0-rc.7 的内容为准。

* 项目代码适用 [GPL-3.0-only](LICENSE)。保留 MHRS Universal Skin Builder 的 [PC 声明](backend/engine_data/pc/NOTICE)、[PC 依赖说明](backend/engine_data/pc/THIRD_PARTY_NOTICES)、[Switch 声明](backend/engine_data/switch/NOTICE) 和 [Switch 依赖说明](backend/engine_data/switch/THIRD_PARTY_NOTICES)。原声明中有关模板与依赖未随包提供的描述针对原引擎独立版。
* 本 Android 版本包含两端 `template/`、骨架测量数据、预览用 pl279 参考网格等独立资源。工具许可证不授予游戏资产、第三方模型、纹理或商标的所有权或额外分发许可。游戏相关权利归各自权利人。
* Three.js 依 MIT 许可随附，见 [原文](assets/THREE-LICENSE.txt)。
* [Chaquopy](https://github.com/chaquo/chaquopy) 16.1.0 Java 桥与 ARM64 运行时（MIT），[CPython](https://www.python.org/downloads/) 3.12（PSF），[NumPy](https://numpy.org/) 1.26.2（BSD），[Pillow](https://python-pillow.org/) 11.0.0（HPND）及其第三方组件保留各自许可。`deps/python-arm64.zip` 为运行时依赖，不含本项目的 Python 应用代码或游戏转换引擎；原始发行包内的许可文件随依赖保留。
* 相关运行库包括 OpenBLAS、FreeType、libpng、libjpeg、libc++、libgfortran、OpenSSL 和 SQLite。上述库不是本项目自行开发的模块。对应上游运行时构建说明见 [Chaquopy 源码](https://github.com/chaquo/chaquopy/tree/16.1.0)。
