# Tsumugu 紡ぐ

看日语视频时，点一下字幕里的词就能查，还能做成卡片复习。Chrome 扩展。

![在视频里点词查询](docs/lookup.png)

## 能做什么

- 点词查看读音、释义和声调，听真人发音
- 把词、整句、画面和原声做成卡片，用内置复习功能，或加入电脑上的 Anki
- 重播或循环一句，每句自动暂停
- 支持 YouTube、本地视频和日语网页；其他视频网站由你逐个开启
- 没有日语字幕时，可以试用本机语音识别

没有账号，没有广告。学习记录保存在你的电脑上。见[隐私政策](PRIVACY.md)。

## 从源码安装

需要 Node.js 和 Chrome 116 或更新版本。

```bash
node tools/build.mjs
```

然后在 `chrome://extensions` 打开「开发者模式」，点「加载已解压的扩展程序」，选择生成的 `dist` 文件夹。

## 反馈

请在 [Issues](https://github.com/Aisokuzou/Tsumugu-extension/issues) 写明网站、Chrome 版本和出现的问题。截图前请遮住个人信息。

## 版权

Copyright © 2026 Aisokuzou. 源码公开供查看，尚未采用开源许可证。第三方内容按各自的许可证使用，见 [LICENSES.txt](LICENSES.txt)。

截图中的示例视频：[WP25Yuriko](https://commons.wikimedia.org/wiki/File:WP25Yuriko.webm)，Wikimedia Foundation，[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)。
