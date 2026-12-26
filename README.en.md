# Tsumugu 紡ぐ

**日常の中で、言葉を紡ぐ。**　Weaving words into everyday life.

[简体中文](README.md)　|　[繁體中文](README.zh-Hant.md)　|　**English**

Click a word in the subtitles of a Japanese video to look it up, then turn it into a card to review. A free Chrome extension with no account and no ads.

**[Download](https://github.com/Aisokuzou/Tsumugu-extension/releases/latest/download/Tsumugu.zip)**　·　[How to install](#install)　·　[All versions](https://github.com/Aisokuzou/Tsumugu-extension/releases)

![Looking up a word in a video](docs/en/lookup.png)

| Reviewing a card | Study statistics |
| --- | --- |
| ![Reviewing a card](docs/en/review.png) | ![Study statistics](docs/en/progress.png) |

## What it does

- **Click to look up**: reading, meaning and pitch accent, with recordings of real speakers
- **Cards in one click**: save the word, sentence, picture and original audio; review them here or send them to Anki on your computer
- **See what you know**: new words get a solid line, words you are learning a dashed one, and known words stay clean
- **Practise line by line**: replay, loop, pause at every sentence, or listen first and read afterwards
- **Not only YouTube**: works with video files and Japanese web pages, and with other video sites you switch on one by one
- **No Japanese subtitles?** Try the speech recognition that runs on your computer

## Install

You need Chrome 116 or newer on a computer. Nothing else has to be installed.

1. [Download `Tsumugu.zip`](https://github.com/Aisokuzou/Tsumugu-extension/releases/latest/download/Tsumugu.zip) and unzip it. You get a folder named `Tsumugu`.
2. Move the folder somewhere you will not delete it.
3. Type `chrome://extensions` in the Chrome address bar and press Enter.
4. Turn on **Developer mode** in the top right corner.
5. Click **Load unpacked** and choose the `Tsumugu` folder (the one that directly contains `manifest.json`).

Keep the folder. If you delete or move it, the extension stops working.

### Update

Download the new version and replace the old `Tsumugu` folder with the new one, keeping the same place and name. Then click the reload button ↻ on Tsumugu in `chrome://extensions`. Your study records are kept.

**Do not click Remove**: that deletes your study records too. You can export a backup in the settings at any time.

## First steps

1. A welcome page opens after installing. You can choose the interface language at its top right. Download the free dictionaries and recordings you want, or skip this.
2. For full English definitions, keep **Japanese–English dictionary** ticked on that page. You can also add it later in the settings.
3. Open a YouTube video that has Japanese subtitles and click a word.
4. To use another video site, open it, click the Tsumugu icon at the top right of the browser, then click **Use on this site**.

## Good to know

- The interface is available in English, Simplified Chinese and Traditional Chinese. It follows your browser at first; change it in **Settings → Appearance and language**.
- The built-in dictionary follows the interface language. The other dictionaries you can download explain words in English, Chinese or Japanese.
- Speech recognition is experimental, needs a recent desktop Chrome, and makes mistakes.
- Pictures and audio may not be available for protected videos.

## Privacy

Your study records, dictionaries and cards stay on your computer. The developer receives none of your data. See the [privacy policy](PRIVACY.md#tsumugu-privacy-policy).

## Feedback

Open an [issue](https://github.com/Aisokuzou/Tsumugu-extension/issues) with the website, your Chrome version and what happened. Please hide personal information in screenshots.

## Build from source

You do not need this for normal use. With Node.js installed, run this and load the `dist` folder it creates:

```bash
node tools/build.mjs
```

## Copyright

Copyright © 2026 Aisokuzou. The source is public for reading; no open-source licence has been chosen yet. Third-party content is used under its own licences, see [LICENSES.txt](LICENSES.txt).

Sample video in the screenshots: [WP25Yuriko](https://commons.wikimedia.org/wiki/File:WP25Yuriko.webm), Wikimedia Foundation, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
