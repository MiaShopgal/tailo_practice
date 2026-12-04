# 臺灣台語推薦用字 700 字詞

`moe700.json` 取自 [howmay-w/taigi700](https://github.com/howmay-w/taigi700) 的 `moe700.js`（2026-12-04）。

- 詞彙：教育部[臺灣台語推薦用字 700 字詞](https://language.moe.gov.tw/uploads/files/17576672831025.pdf)
- 欄位：`no` 編號、`word` 漢字、`read` 讀音（括號為可省略的部分）、`read2` 又音、`mean` 華語解釋、`sample` 例、`audioId` 音檔
- 音檔：`audioId` 為教育部臺灣台語常用詞辭典的音檔檔名；`custom/N` 為建中補錄，同樣放在 `https://static.kiantiong.com/sutiau/`；`null` 表示沒有音檔

由 `scripts/build_textbook_lists.py` 轉成網站詞表 `website/data/lists/moe700.js`。

## 音檔核對與補錄

建置時會用教育部辭典核對每個辭典音檔的讀音：

- 讀音不符、但辭典有同漢字同讀音的音檔：自動改用辭典的（例如 24 後日 āu-ji̍t 原本用成 āu--ji̍t 的音檔）
- 辭典也沒有：列進 `補錄音檔.csv`，補錄前不出題

處理方式擇一：

- 改用別的詞：在「取代」欄填辭典詞目網址（`https://sutian.moe.edu.tw/zh-hant/su/<id>/`），改用該詞目的漢字、台羅與音檔（例如 42 微 → 稀微 hi-bî）
- 補錄：錄好的檔案放到 `https://static.kiantiong.com/sutiau/custom/N.mp3`，在 `補錄音檔.csv` 該列的「音檔」欄填 `custom/N`，重跑 `python3 scripts/build_textbook_lists.py`。

已填的「音檔」「取代」重跑時都會保留。
