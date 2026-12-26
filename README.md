# Tsumugu 紡ぐ

<table>
<tr>
<td><b>日常の中で、言葉を紡ぐ。</b></td>
<td>
Weaving words into everyday life.<br>
在日常里，编织语言。<br>
在日常裡，編織語言。
</td>
</tr>
</table>

**简体中文**　|　[繁體中文](README.zh-Hant.md)　|　[English](README.en.md)

看日语视频时，点一下字幕里的词就能查，还能做成卡片复习。免费的 Chrome 扩展，没有账号，没有广告。

**[下载安装包](https://github.com/Aisokuzou/Tsumugu-extension/releases/latest/download/Tsumugu.zip)**　·　[安装步骤](#安装)　·　[所有版本](https://github.com/Aisokuzou/Tsumugu-extension/releases)

![在视频里点词查询](docs/lookup.png)

| 复习卡片 | 学习数据 |
| --- | --- |
| ![复习卡片](docs/review.png) | ![学习数据](docs/progress.png) |

## 能做什么

- **点词就查**：读音、释义、声调，还能听真人发音
- **一键制卡**：把词、整句、画面和原声存成卡片，用内置复习功能，或加入电脑上的 Anki
- **看得出学到哪了**：生词标实线，学习中的词标虚线，已掌握的词不打扰你
- **一句一句练**：重播、循环、每句自动暂停，也可以先听再看字幕
- **不只 YouTube**：支持本地视频、日语网页，其他视频网站由你逐个开启
- **没有日语字幕时**：可以试用本机语音识别

## 安装

需要电脑版 Chrome 116 或更新版本。不用安装其他软件。

1. [下载 `Tsumugu.zip`](https://github.com/Aisokuzou/Tsumugu-extension/releases/latest/download/Tsumugu.zip) 并解压，得到 `Tsumugu` 文件夹。
2. 把文件夹放到一个不会删掉的地方。
3. 在 Chrome 地址栏输入 `chrome://extensions` 并回车。
4. 打开右上角的「开发者模式」。
5. 点「加载已解压的扩展程序」，选择 `Tsumugu` 文件夹（里面直接能看到 `manifest.json` 的那一层）。

安装后请一直留着这个文件夹，删掉或移动后插件就不能用了。

### 更新

下载新版，用新的 `Tsumugu` 文件夹替换旧的，位置和名字不变，再到 `chrome://extensions` 点 Tsumugu 的刷新按钮 ↻。学习记录会保留。

**不要点「移除」**，否则学习记录会一起删掉。可以在设置里随时导出备份。

## 第一次使用

1. 安装后会打开「开始使用」页。按需要下载免费的词典和真人发音，也可以跳过。
2. 打开一个有日语字幕的 YouTube 视频。
3. 点字幕里的词，就能看到释义。
4. 想在别的视频网站使用：打开那个网站，点浏览器右上角的 Tsumugu 图标，再点「在这个网站使用」。

## 使用前请知道

- 界面目前只有简体中文。释义以中文为主，也可以下载日英和日日词典。
- 语音识别是试用功能，需要较新的桌面版 Chrome，会有听错的地方。
- 受保护的视频可能无法截图或录音。

## 隐私

学习记录、词典和卡片都保存在你的电脑上。开发者收不到你的任何数据。详见[隐私政策](PRIVACY.md)。

## 反馈

请在 [Issues](https://github.com/Aisokuzou/Tsumugu-extension/issues) 写明网站、Chrome 版本和出现的问题。截图前请遮住个人信息。

## 从源码构建

普通使用不需要这一步。需要 Node.js，运行后选择生成的 `dist` 文件夹加载：

```bash
node tools/build.mjs
```

## 版权

Copyright © 2026 Aisokuzou. 源码公开供查看，尚未采用开源许可证。第三方内容按各自的许可证使用，见 [LICENSES.txt](LICENSES.txt)。

截图中的示例视频：[WP25Yuriko](https://commons.wikimedia.org/wiki/File:WP25Yuriko.webm)，Wikimedia Foundation，[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)。
