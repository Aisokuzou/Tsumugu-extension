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

[简体中文](README.md)　|　**繁體中文**　|　[English](README.en.md)

看日語影片時，點一下字幕裡的詞就能查，還能做成卡片複習。免費的 Chrome 擴充功能，沒有帳號，沒有廣告。

**[下載安裝檔](https://github.com/Aisokuzou/Tsumugu-extension/releases/latest/download/Tsumugu.zip)**　·　[安裝步驟](#安裝)　·　[所有版本](https://github.com/Aisokuzou/Tsumugu-extension/releases)

![在影片裡點詞查詢](docs/lookup.png)

| 複習卡片 | 學習數據 |
| --- | --- |
| ![複習卡片](docs/review.png) | ![學習數據](docs/progress.png) |

## 能做什麼

- **點詞就查**：讀音、釋義、聲調，還能聽真人發音
- **一鍵製卡**：把詞、整句、畫面和原聲存成卡片，用內建複習功能，或加入電腦上的 Anki
- **看得出學到哪了**：生詞標實線，學習中的詞標虛線，已掌握的詞不打擾你
- **一句一句練**：重播、循環、每句自動暫停，也可以先聽再看字幕
- **不只 YouTube**：支援本機影片、日語網頁，其他影片網站由你逐一開啟
- **沒有日語字幕時**：可以試用本機語音辨識

## 安裝

需要電腦版 Chrome 116 或更新版本。不用安裝其他軟體。

1. [下載 `Tsumugu.zip`](https://github.com/Aisokuzou/Tsumugu-extension/releases/latest/download/Tsumugu.zip) 並解壓縮，得到 `Tsumugu` 資料夾。
2. 把資料夾放到一個不會刪掉的地方。
3. 在 Chrome 網址列輸入 `chrome://extensions` 並按 Enter。
4. 打開右上角的「開發人員模式」。
5. 點「載入未封裝項目」，選擇 `Tsumugu` 資料夾（裡面直接能看到 `manifest.json` 的那一層）。

安裝後請一直留著這個資料夾，刪掉或移動後擴充功能就不能用了。

### 更新

下載新版，用新的 `Tsumugu` 資料夾取代舊的，位置和名稱不變，再到 `chrome://extensions` 點 Tsumugu 的重新載入按鈕 ↻。學習記錄會保留。

**不要點「移除」**，否則學習記錄會一起刪掉。可以在設定裡隨時匯出備份。

## 第一次使用

1. 安裝後會打開「开始使用」頁。依需要下載免費的詞典和真人發音，也可以跳過。
2. 打開一個有日語字幕的 YouTube 影片。
3. 點字幕裡的詞，就能看到釋義。
4. 想在別的影片網站使用：打開那個網站，點瀏覽器右上角的 Tsumugu 圖示，再點「在这个网站使用」。

## 使用前請知道

- 介面目前只有簡體中文。釋義以簡體中文為主，也可以下載日英和日日詞典。
- 語音辨識是試用功能，需要較新的桌面版 Chrome，會有聽錯的地方。
- 受保護的影片可能無法截圖或錄音。

## 隱私

學習記錄、詞典和卡片都儲存在你的電腦上。開發者收不到你的任何資料。詳見[隱私政策](PRIVACY.md)（簡體中文和英文）。

## 回饋

請在 [Issues](https://github.com/Aisokuzou/Tsumugu-extension/issues) 寫明網站、Chrome 版本和出現的問題。截圖前請遮住個人資訊。

## 從原始碼建置

一般使用不需要這一步。需要 Node.js，執行後選擇產生的 `dist` 資料夾載入：

```bash
node tools/build.mjs
```

## 版權

Copyright © 2026 Aisokuzou. 原始碼公開供檢視，尚未採用開源授權條款。第三方內容依各自的授權條款使用，見 [LICENSES.txt](LICENSES.txt)。

截圖中的示範影片：[WP25Yuriko](https://commons.wikimedia.org/wiki/File:WP25Yuriko.webm)，Wikimedia Foundation，[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)。
