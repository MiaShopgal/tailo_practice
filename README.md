# 練台羅

台語台羅練習網頁。聽音檔練習拼寫、標聲調、選音值、打字。

- **詞表**：可以選流行歌常用詞、課本詞表或教育部推薦用字 700 字表出題（見下方「詞表」）。
- **語詞**：依目前的詞表，列出每個詞的練習狀況（熟練、學習中、待加強、未練習）。
- **教材**：聲調、調符的位置、變調規則、仔前變調的說明與例詞音檔。
- **簿仔紙**：練習答錯的題目會收進這裡，方便複習。

網頁作者：[Tân Kiàn-tiong](https://kiantiong.com/)  
專案：https://github.com/luke871016/tailo_practice

## 錯題同步

可選擇以 Google 帳戶同步錯題本；Firebase 設定步驟與 Firestore 規則見 [`docs/firebase-sync.md`](docs/firebase-sync.md)。

## 授權

本專案的**程式**（`website/` 的網頁與腳本、`scripts/` 的建置程式）以 [創用 CC 姓名標示 4.0（CC BY 4.0）](https://creativecommons.org/licenses/by/4.0/deed.zh-hant) 授權。

轉載或改作程式時，請標示作者 Tân Kiàn-tiong，並附上本專案連結。

聲音檔、詞頻資料與詞表內容不是這份授權的範圍，使用時請另依各來源的規定。

## 聲音檔

練習讀音取自教育部《臺灣台語常用詞辭典》的羅馬字音檔（檔名如 `22106(1)`）。網頁從 `https://static.kiantiong.com/sutiau/` 載入對應的 mp3。

辭典沒有合適音檔的詞，由陳建中補錄，放在同一處的 `custom/` 資料夾（檔名如 `custom/1`）。

變調說明裡泉腔「紅茶」的例字，使用陳建中自行錄製的音檔 `website/audio/ang-te-tshuan.wav`。

## 詞表

首頁和「語詞」分頁上方可以切換出題的詞表。

也可以用網址參數指定詞表，打開首頁時會套用並記住（詞表選單裡的「複製連結」可以產生目前選擇的網址）：

- `?list=kangxuan&lessons=1-1,1-2`：康軒第 1 冊第 1、2 課
- `?list=kangxuan&lessons=1,2-3`：只寫冊號代表整冊
- `?list=pop&lessons=di,a`：流行歌常用詞的子表（`mono` 單音節詞彙、`di` 雙音節詞彙、`a` 仔前變調）

詞表 id 為 `pop`、`kangxuan`、`quanhua`、`moe700`。

### 流行歌常用詞

出題順序依台語歌詞詞頻，
資料來源為[台語歌真正正字歌詞網](https://taigilyrics.kiantiong.com/)。建置時讀取 `data/hanji_tailo_word_freq.csv`，再對上教育部辭典詞目 `data/kautian.ods`（工作表「詞目」），取得羅馬字、漢字與音檔檔名。

分成三個子表，可以複選，預設選前兩個：

- **單音節詞彙**：單音節練習的題目
- **雙音節詞彙**：雙音節練習的題目（一般變調）
- **仔前變調**：「仔」前面的音節照仔前變調規則變調的雙音節詞

題庫由 `scripts/build_tone_data.py` 產生，輸出在 `website/data/`。雙音節變調可再套用 `data/sandhi_overrides.csv` 的人工檢查結果；變調例外詞（例如主謂結構前字讀本調的「地動」）列在 `data/sandhi_exceptions.csv`，「例外」欄填類型（目前有「主謂」），選音值作答後會顯示該類型的註記。

### 課本詞表

依學習階段分組，可以選冊、課出題：

- **國小**：康軒版台語常用詞彙編（第一～十二冊）
- **國中**：全華版國中閩南語補充詞語（第一～四冊）

由 `scripts/build_textbook_lists.py` 轉換出版社的原始檔，比對教育部辭典取得音檔，只收有音檔的詞。原始檔與中間產出放在 `data/課本詞表/`，不上傳；網站用的詞表（只有漢字、台羅、音檔編號與課名）輸出在 `website/data/lists/`。

### 臺灣台語推薦用字 700 字表

教育部[臺灣台語推薦用字 700 字詞](https://language.moe.gov.tw/uploads/files/17576672831025.pdf)，資料取自 [howmay-w/taigi700](https://github.com/howmay-w/taigi700)。依編號每 100 字一段、每 25 字一組。音檔核對與補錄方式見 [`data/taigi700/README.md`](data/taigi700/README.md)。
