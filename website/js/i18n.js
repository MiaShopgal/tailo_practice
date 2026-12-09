// 介面語系。
//
// 每個條目有 zh（中文）和 tai（台文）。請只改 tai 的字串。
// tai 留空（''）時，畫面顯示同一條的 zh，所以可以逐句補，沒寫到的不會變成空白。
// {name} 這類大括號是程式代入的數字或詞，請原樣留著。
// 句子裡的 HTML 標籤（例如 <span class="roman">）也請留著，只改標籤外面的文字。
// 語言名稱「中文」「台文」兩條已填好，按鈕才不會是空的；要改寫法可以直接改。
(function () {
  'use strict';

  const SETTINGS_KEY = 'lian-tailo:settings';

  const STRINGS = {
    'brand.short': { zh: '練台羅', tai: '練台羅' },
    'brand.title': { zh: '練台羅 Liān Tâi-lô', tai: '練台羅 Liān Tâi-lô' },
    'lang.zh': { zh: '中文', tai: '中文' },
    'lang.tai': { zh: '台文', tai: '台文' },

    'home.subtitle': { zh: '一起練習基本功', tai: '共基本工夫練予在' },
    'home.mistakes': { zh: '錯題本', tai: '簿仔紙' },
    'home.mistakes.count': { zh: '簿仔紙，{n} 題', tai: '簿仔紙，{n} 條' },
    'mistakes.typingAnalysis': { zh: '打字錯誤分析', tai: '練拍字錯誤分析' },
    'mistakes.practice.title': { zh: '加強練習', tai: '加強練習' },
    'mistakes.practice.unit': { zh: '加強練習・{name}（{n} 題）', tai: '加強練習・{name}（{n} 條）' },
    'mistakes.practice.empty': { zh: '這個練習單元目前沒有錯題。', tai: '這个練習單元目前無寫毋著的題目。' },
    'analysis.title': { zh: '打字錯誤分析｜練台羅', tai: '練拍字錯誤分析｜練台羅' },
    'analysis.heading': { zh: '打字錯誤分析', tai: '練拍字錯誤分析' },
    'analysis.intro': { zh: '雙音節詞的第一音節比對變調，末音節比對本調。連字符與空白視為相同的音節分隔符。', tai: '雙音節的詞，頭一音節比對變調，尾一音節比對本調。連字符佮空白當做仝款的音節分隔符。' },
    'analysis.total': { zh: '{n} 筆錯誤紀錄', tai: '{n} 筆寫毋著的紀錄' },
    'analysis.category.sandhi': { zh: '變調錯誤', tai: '變調寫毋著' },
    'analysis.category.tone': { zh: '聲調錯誤', tai: '聲調寫毋著' },
    'analysis.category.spelling': { zh: '聲母／韻母拼寫錯誤', tai: '聲母／韻母拼寫寫毋著' },
    'analysis.category.coda': { zh: '鼻音韻尾錯誤', tai: '鼻音韻尾寫毋著' },
    'analysis.category.enteringTone': { zh: '入聲韻尾錯誤', tai: '入聲韻尾寫毋著' },
    'analysis.category.all': { zh: '所有類別', tai: '全部類別' },
    'analysis.filter': { zh: '錯誤類別', tai: '錯誤類別' },
    'analysis.search': { zh: '搜尋漢字或台羅', tai: '搜尋漢字佮台羅' },
    'analysis.search.placeholder': { zh: '搜尋', tai: '搜尋' },
    'analysis.table.hanzi': { zh: '漢字', tai: '漢字' },
    'analysis.table.target': { zh: '正確台羅', tai: '正確台羅' },
    'analysis.table.answer': { zh: '你的答案', tai: '你的答案' },
    'analysis.table.note': { zh: '錯誤類別／簡註', tai: '錯誤類別／簡註' },
    'analysis.table.attempts': { zh: '錯誤次數', tai: '寫毋著幾改' },
    'analysis.attempts': { zh: '{n} 次', tai: '{n} 改' },
    'analysis.card.target': { zh: '正確台羅', tai: '正確台羅' },
    'analysis.card.answer': { zh: '你的答案', tai: '你的答案' },
    'analysis.card.note': { zh: '錯誤類別／簡註', tai: '錯誤類別／簡註' },
    'analysis.empty': { zh: '目前沒有台羅打字錯誤紀錄。', tai: '目前猶未有台羅打字錯誤紀錄。' },
    'analysis.practice': { zh: '去練習', tai: '去練習' },
    'home.settings': { zh: '練習設定', tai: '練習設定' },
    'tab.practice': { zh: '練習', tai: '練習' },
    'tab.learn': { zh: '教材', tai: '教材' },
    'aria.tabbar': { zh: '主選單', tai: '主選單' },
    'home.start': { zh: '開始{name}，{level}', tai: '開始{name}，{level}' },
    'sync.signIn': { zh: 'Google 同步', tai: 'Google 同步' },
    'sync.signOut': { zh: '登出', tai: '登出' },
    'sync.status.setup': { zh: '雲端同步尚未設定', tai: '雲端同步猶未設定' },
    'sync.status.signedOut': { zh: '登入即可同步錯題本', tai: '登入就會當同步寫毋著的題目' },
    'sync.status.connecting': { zh: '正在同步錯題本', tai: '咧同步寫毋著的題目' },
    'sync.status.synced': { zh: '已連結 Google 帳戶', tai: '已經連結 Google 帳戶' },
    'sync.status.offline': { zh: '離線中，重新連線後同步', tai: '離線中，連紲了後會同步' },
    'sync.status.retry': { zh: '同步暫時失敗，重新連線後重試', tai: '同步暫時失敗，連紲了後閣試' },
    'sync.status.error': { zh: '無法啟動雲端同步', tai: '無法度啟動雲端同步' },
    'sync.switch.confirm': { zh: '這台裝置已有錯題歷史。要將它合併到這個 Google 帳戶嗎？', tai: '這台裝置有寫毋著的題目歷史，敢愛共伊合併到這个 Google 帳戶？' },
    'sync.switch.cancelled': { zh: '已取消切換帳戶；裝置上的錯題仍保留', tai: '已取消切換帳戶；裝置內底的題目猶原佇咧' },

    'group.spell': { zh: '練拼寫', tai: '練拼寫' },
    'group.tone': { zh: '標聲調', tai: '標聲調' },
    'group.pitch': { zh: '選音值', tai: '選音值' },
    'group.type': { zh: '練打字', tai: '練拍字' },

    'desc.spell': { zh: '聽音檔，選出聲母、韻母和聲調', tai: '聽音檔，揀對應的聲母、韻母和聲調' },
    'desc.tone': { zh: '聽音檔，在正確的字母上方畫出調符', tai: '聽音檔，佇正確的字母頂頭畫調符' },
    'desc.pitch': { zh: '看常用詞，選出正確的音值圖', tai: '看常用詞，揀正確的音值圖' },
    'desc.type': { zh: '聽音檔，打出對應的台羅', tai: '聽音檔，拍出對應的台羅' },

    'level.spell.part': { zh: '聲母／韻母', tai: '聲母／韻母' },
    'level.spell.iv': { zh: '聲母＋韻母', tai: '聲母＋韻母' },
    'level.spell.ivt': { zh: '聲＋韻＋聲調', tai: '聲＋韻＋聲調' },
    'level.spell.part.short': { zh: '補缺', tai: '塌空' },
    'level.spell.iv.short': { zh: '聲韻', tai: '聲韻' },
    'level.spell.ivt.short': { zh: '聲韻調', tai: '聲韻調' },
    'level.base': { zh: '本調（單音節）', tai: '本調（單音節）' },
    'level.sandhi': { zh: '本調＋變調（雙音節）', tai: '本調＋變調（雙音節）' },
    'aria.level.spell': { zh: '拼寫難度', tai: '拼寫難度' },
    'aria.level.tone': { zh: '畫聲調難度', tai: '畫聲調難度' },
    'aria.level.pitch': { zh: '選音值難度', tai: '選音值難度' },
    'aria.level.type': { zh: '打字難度', tai: '拍字難度' },

    'page.spell.part': { zh: '選聲母／韻母', tai: '揀聲母／韻母' },
    'page.spell.iv': { zh: '聲韻拼寫', tai: '聲韻拼寫' },
    'page.spell.ivt': { zh: '聲韻調拼寫', tai: '聲韻調拼寫' },
    'page.tone.1': { zh: '畫出單音節聲調', tai: '畫出單音節聲調' },
    'page.tone.2': { zh: '畫出雙音節聲調', tai: '畫出雙音節聲調' },
    'page.pitch.1': { zh: '選單音節音值', tai: '選單音節音值' },
    'page.pitch.2': { zh: '選雙音節音值', tai: '選雙音節音值' },
    'page.type.1': { zh: '練打字｜單音節', tai: '練拍字｜單音節' },
    'page.type.2': { zh: '練打字｜雙音節', tai: '練拍字｜雙音節' },
    'page.doc': { zh: '{title}｜{brand}', tai: '{title}｜{brand}' },

    'settings.lang': { zh: '介面語言', tai: '介面語言' },
    'settings.theme': { zh: '外觀', tai: '外觀' },
    'settings.theme.system': { zh: '系統', tai: '系統' },
    'settings.theme.light': { zh: '淺色', tai: '淺色' },
    'settings.theme.dark': { zh: '深色', tai: '深色' },
    'settings.count': { zh: '每次練習題數', tai: '逐改練習題目數' },
    'settings.hanji': { zh: '題目顯示漢字', tai: '題目顯示漢字' },
    'settings.hanji.desc': { zh: '題目是否顯示對應漢字', tai: '題目敢愛顯示對應漢字' },
    'settings.sync': { zh: '登入同步紀錄', tai: '登入同步紀錄' },
    'settings.sync.desc': { zh: '用 Google 帳號登入，同步你的學習進度', tai: '用 Google 口座登入，同步你的學習進度' },
    'settings.sync.out': { zh: '登出', tai: '登出' },
    'settings.sync.as': { zh: '已用 {name} 登入，紀錄會自動同步', tai: '已經用 {name} 登入，紀錄會自動同步' },
    'sync.conflict.title': { zh: '要保留哪一份紀錄？', tai: '欲保留佗一个紀錄？' },
    'sync.conflict.lead': { zh: '這台裝置和你的帳號裡各有一份練習紀錄。', tai: '這台設備佮你的口座有無仝的練習紀錄' },
    'sync.conflict.local': { zh: '這台裝置：{m} 題錯題、{w} 個語詞的作答紀錄', tai: '這台設備：{m} 條簿仔紙紀錄、{w} 个語詞的回答紀錄' },
    'sync.conflict.cloud': { zh: '帳號：{m} 題錯題、{w} 個語詞的作答紀錄', tai: '口座：{m} 條簿仔紙紀錄、{w} 个語詞的回答紀錄' },
    'sync.conflict.merge': { zh: '合併兩份紀錄', tai: '合併兩个紀錄' },
    'sync.conflict.useCloud': { zh: '只留帳號的紀錄', tai: '干焦留口座的紀錄' },
    'sync.conflict.useLocal': { zh: '只留這台裝置的紀錄', tai: '干焦留這台設備的紀錄' },
    'sync.conflict.note': { zh: '只留其中一份時，另一份會被刪除，無法復原。', tai: '若是干焦欲留一爿，另外一个會刣掉，袂當後悔喔。' },
    'settings.install': { zh: '安裝到主畫面', tai: '安裝去主畫面' },
    'settings.install.desc': { zh: '加到手機主畫面，像 App 一樣打開', tai: '共網頁加起去主畫面，會得通像 App 咧操作' },
    'settings.install.ready': { zh: '加到主畫面，像 App 一樣打開', tai: '加入主畫面，親像 App 咧操作' },
    'credit.author': { zh: '網頁作者：', tai: '網頁作者：' },
    'credit.source': { zh: '專案原始碼：', tai: '專案原始碼：' },

    'install.title': { zh: '安裝到主畫面', tai: '安裝去主畫面' },
    'install.lead': { zh: '加到主畫面後，不用再開瀏覽器就能練習。', tai: '加起去主畫面了後，毋免閣開瀏覽器就通練習。' },
    'install.lead.prompt': { zh: '可以把它加到主畫面，之後不用再開瀏覽器。', tai: '會當共網頁加入去主畫面，以後毋免閣開瀏覽器。' },
    'install.lead.ios': { zh: '用 Safari 打開這個網頁，照下面三步加到主畫面。', tai: '用 Safari 拍開這个網頁，照下跤三步加起去主畫面。' },
    'install.lead.other': { zh: '用 Chrome 或系統瀏覽器打開，照下面步驟加到主畫面。', tai: '用 Chrome 抑是系統瀏覽器拍開，照下跤指示加起去主畫面。' },
    'install.ios.1': { zh: '點畫面底部的分享按鈕', tai: '揤畫面下跤的分享揤鈕' },
    'install.ios.2': { zh: '選「加入主畫面」', tai: '點「加入主畫面」' },
    'install.ios.3': { zh: '按右上角的「加入」', tai: '揤正手爿頂面的「加入」' },
    'install.other.1': { zh: '點瀏覽器右上角的選單', tai: '揤瀏覽器正手爿頂面的選單' },
    'install.other.2': { zh: '選「加到主畫面」或「安裝應用程式」', tai: '揤「加到主畫面」抑是「安裝應用程式」' },
    'install.other.3': { zh: '確認名稱後按「安裝」或「新增」', tai: '確認名稱了後揤「安裝」抑是「新增」' },
    'install.action': { zh: '安裝', tai: '安裝' },
    'install.done': { zh: '知道了', tai: '知影矣' },

    'nav.home': { zh: '回首頁', tai: '轉去頭頁' },
    'nav.back': { zh: '返回', tai: '轉去' },
    'nav.help': { zh: '聲調說明', tai: '聲調說明' },
    'action.play': { zh: '播放音檔', tai: '放送音檔' },
    'action.play.this': { zh: '播放這個音', tai: '放這个音' },
    'action.play.short': { zh: '播放', tai: '放送' },
    'action.next': { zh: '下一題', tai: '後一條' },
    'action.again': { zh: '再練一輪', tai: '閣練一回' },
    'action.clear': { zh: '重畫', tai: '重畫' },
    'action.submit': { zh: '確定', tai: '確定' },
    'aria.stage': { zh: '作答區', tai: '作答區' },
    'aria.type': { zh: '台羅拼音', tai: '台羅拼音' },
    'aria.help.tabs': { zh: '聲調說明分頁', tai: '聲調說明分頁' },

    'quiz.progress': { zh: '第 {i} / {n} 題', tai: '第 {i} / {n} 條' },
    'quiz.score': { zh: '答對 {n}', tai: '正確 {n}' },
    'quiz.correct': { zh: '答對了', tai: '正確' },
    'quiz.tap': { zh: '點一下喇叭播放音檔', tai: '揤喇叭放送音檔' },
    'quiz.audio.fail': { zh: '音檔載入失敗，請確認網路連線', tai: '音檔載入失敗，請閣確認你的網路' },
    'quiz.review.title': { zh: '這輪答錯的題目（已加入簿仔紙）', tai: '這回寫毋著的題目（已經記錄佇簿仔紙）' },
    'quiz.yours': { zh: '你的答案：{answer}', tai: '你的答案：{answer}' },
    'quiz.result.perfect': { zh: '全部答對，真厲害！', tai: '全部攏正確，gâu呢！' },
    'quiz.result.great': { zh: '表現很好，繼續保持', tai: '表現真好，愛繼續保持' },
    'quiz.result.ok': { zh: '不錯，再練幾輪會更熟', tai: '袂䆀，繼續練會愈熟手' },
    'quiz.result.more': { zh: '多練幾次，慢慢就會抓到聲調', tai: '加練習加進步' },

    'part.i': { zh: '聲母', tai: '聲母' },
    'part.r': { zh: '韻母', tai: '韻母' },
    'part.t': { zh: '聲調', tai: '聲調' },
    'tone.nth': { zh: '第 {n} 調', tai: '第 {n} 調' },
    'toneName.1': { zh: '陰平', tai: '陰平' },
    'toneName.2': { zh: '陰上', tai: '陰上' },
    'toneName.3': { zh: '陰去', tai: '陰去' },
    'toneName.4': { zh: '陰入', tai: '陰入' },
    'toneName.5': { zh: '陽平', tai: '陽平' },
    'toneName.7': { zh: '陽去', tai: '陽去' },
    'toneName.8': { zh: '陽入', tai: '陽入' },
    'pitch.high': { zh: '高促', tai: '高促' },
    'pitch.low': { zh: '低促', tai: '低促' },
    'pitch.mid': { zh: '中促', tai: '中促' },
    'pitch.correct': { zh: '正解', tai: '答案' },
    'pitch.yours': { zh: '你選', tai: '你揀' },
    'note.tone8': { zh: '第八調各地腔調不同，音檔以高降調為範例', tai: '第八調無仝所在腔口無仝，音檔以高降調做例' },
    'note.exception.sv': { zh: '主謂結構的詞是變調規則的例外，前字讀本調', tai: '主謂構詞變調例外，頭前字讀本調' },
    'note.sandhi5': { zh: '第五調變調漳腔 5→7、泉腔 5→3，音檔以漳腔為範例', tai: '第五調變調漳腔 5→7、泉腔 5→3，音檔以漳腔做例' },

    'spell.noInitial': { zh: '無聲母', tai: '無聲母' },
    'spell.none': { zh: '（無）', tai: '（無）' },
    'spell.meta': { zh: '聲母 {i}，韻母 {r}', tai: '聲母 {i}，韻母 {r}' },
    'spell.meta.tone': { zh: '聲母 {i}，韻母 {r}，第 {n} 調', tai: '聲母 {i}，韻母 {r}，第 {n} 調' },
    'spell.yours': { zh: '你的拼法：{answer}', tai: '你的拼寫：{answer}' },
    'spell.wrong': { zh: '{parts}不正確', tai: '{parts}毋著' },
    'spell.status.part': { zh: '聽音檔，選出缺少的{name}', tai: '聽音檔，揀出欠缺的{name}' },
    'spell.status.step': { zh: '第 {n} 步：選出{name}', tai: '第 {n} 步：揀{name}' },
    'spell.status.review': { zh: '確認拼法後按「確定」。點聲母或韻母可以回去改', tai: '確認拼寫了後揤「確定」。揤聲母抑是韻母會當閣修改' },

    'type.hint': { zh: '可以輸入正式調號（hóo）或數字調號（hoo2）。\n連字符、空白可以省略', tai: '會當拍正式調號（hóo）抑是數字調號（hoo2）。\n連字符佮空白會當省略' },
    'type.placeholder': { zh: '輸入答案', tai: '輸入答案' },
    'type.wrong': { zh: '拼寫不正確', tai: '拼寫毋著' },

    'pitch.status.one': { zh: '選出這個音節的音值', tai: '揀這个音節的音值' },
    'pitch.status.word': { zh: '選出這個詞實際唸的音值', tai: '揀這个詞實際唸的音值' },
    'pitch.wrong': { zh: '音值不正確', tai: '音值毋著' },
    'pitch.wrong.second': { zh: '前字變調正確，後字不正確', tai: '頭前變調正確，後壁毋著' },
    'pitch.wrong.need': { zh: '前字要變調', tai: '頭前愛變調' },
    'pitch.wrong.first': { zh: '前字變調不正確', tai: '頭前變調毋著' },
    'pitch.wrong.exception': { zh: '這個詞前字讀本調', tai: '這个詞頭前字讀本調' },
    'pitch.wrong.both': { zh: '前字和後字都不正確', tai: '頭前後壁攏毋著' },
    'pitch.meta.aSandhi': { zh: '前字仔前變調 {rule}', tai: '前字仔前變調 {rule}' },
    'pitch.meta.exception': { zh: '前字讀本調，後字第 {n} 調', tai: '前字讀本調，後字第 {n} 調' },
    'pitch.meta.sandhi': { zh: '前字變調 {rule}，後字第 {n} 調', tai: '頭前變調 {rule}，後字是第 {n} 調' },
    'pitch.choice': { zh: '選項 {n}', tai: '選項 {n}' },

    'mark.hint': { zh: '在韻母上方畫出調符。不用調符就留白，按「確定」送出。', tai: '咧韻母頂懸畫調符。毋免調符就留空白，揤「確定」送出。' },
    'mark.unknown': { zh: '認不出這個符號，請再畫一次', tai: '這个符號認袂出來，請重畫一改' },
    'mark.ready.one': { zh: '按「確定」送出，或直接重畫', tai: '揤「確定」送出，抑是直接重畫' },
    'mark.ready.two': { zh: '畫好了就按「確定」，可以再修改', tai: '畫好了後揤「確定」，會當閣修改' },
    'mark.none': { zh: '無調符', tai: '無調符' },
    'mark.meta': { zh: '第 {tones} 調', tai: '第 {tones} 調' },
    'mark.meta.yours': { zh: '第 {tones} 調　你的答案：{answer}', tai: '第 {tones} 調　你的答案：{answer}' },
    'mark.both': { zh: '兩個音節都不正確', tai: '兩个音節攏毋著' },
    'mark.syl': { zh: '這個音節', tai: '這个音節' },
    'mark.syl.n': { zh: '第 {n} 個音節', tai: '第 {n} 个音節' },
    'mark.noNeed': { zh: '{subject}不用標調符', tai: '{subject}毋免標調符' },
    'mark.need': { zh: '{subject}需要標調符', tai: '{subject}愛標調符' },
    'mark.bad.place': { zh: '調符正確，位置不正確', tai: '調符著，位置毋著' },
    'mark.bad.mark': { zh: '位置正確，調符不正確', tai: '位置著，調符毋著' },
    'mark.bad.both': { zh: '調符和位置都不正確', tai: '調符佮位置攏毋著' },
    'mark.bad.place.s': { zh: '{subject}：調符正確，位置不正確', tai: '{subject}：調符著，位置毋著' },
    'mark.bad.mark.s': { zh: '{subject}：位置正確，調符不正確', tai: '{subject}：位置著，調符毋著' },
    'mark.bad.both.s': { zh: '{subject}：調符和位置都不正確', tai: '{subject}：調符佮位置攏毋著' },

    'help.tab.tone': { zh: '聲調', tai: '聲調' },
    'help.tab.mark': { zh: '調符的位置', tai: '調符的位置' },
    'help.tab.sandhi': { zh: '變調規則', tai: '變調規則' },
    'help.tone.lead': { zh: '點例字可以聽本調。音值圖由上到下是音高由高到低（五度標音的 5 到 1），線尾的圓圈表示入聲短促收尾。{note}。', tai: '揤例字會當聽本調。音值圖愈頂面音愈懸，愈下跤音愈低（五度標音的 5 - 1），線尾圓箍仔表示入聲的促音韻尾。{note}。' },
    'help.listen': { zh: '聽第 {n} 調，{hanji}，{s}', tai: '聽第 {n} 調，{hanji}，{s}' },
    'help.mark.h1': { zh: 'oo、ng 標在前面的字母', tai: 'oo、ng 標佇頭前的字母' },
    'help.mark.p1': { zh: '<span class="roman">oo</span> 標在第一個 <span class="roman">o</span>，<span class="roman">ng</span> 標在 <span class="roman">n</span>。成音節的 <span class="roman">m</span> 調符標在 <span class="roman">m</span>。', tai: '<span class="roman">oo</span> 標佇第一个 <span class="roman">o</span>，<span class="roman">ng</span> 標佇 <span class="roman">n</span>。做韻母的 <span class="roman">m</span> 調符標佇 <span class="roman">m</span>。' },
    'help.mark.h2': { zh: '複元音標在主要元音', tai: '複元音標佇主要元音' },
    'help.mark.p2': { zh: '主要元音是響度較大、嘴型較開的那個。有 <span class="roman">a</span> 就標 <span class="roman">a</span>；沒有就標 <span class="roman">o</span> 或 <span class="roman">e</span>；再沒有才標 <span class="roman">i</span> 或 <span class="roman">u</span>。',
       tai: '主要元音是響度較大、嘴型較開的彼个。有 <span class="roman">a</span> 就標 <span class="roman">a</span>；無就標佇 <span class="roman">o</span> 抑是 <span class="roman">e</span>；閣來是 <span class="roman">i</span> 抑是 <span class="roman">u</span>。' },
    'help.mark.h3': { zh: 'iu、ui 標在後面的字母', tai: 'iu、ui 標佇後壁的字母' },
    'help.mark.p3': { zh: '<span class="roman">iu</span> 和 <span class="roman">ui</span> ，調符標在後面那個字母。', tai: '<span class="roman">iu</span> 佮 <span class="roman">ui</span> ，調符標佇後壁的字母。' },
    'help.mark.plain': { zh: '第 1 調以及第 4 調（<span class="roman">-p、-t、-k、-h</span> 結尾）不標調符。例如 <span class="roman">ka</span>、<span class="roman">kah</span>、<span class="roman">kak</span>。',
       tai: '第 1 調閣有第 4 調（<span class="roman">-p、-t、-k、-h</span> 結尾）毋免標調符。像 <span class="roman">ka</span>、<span class="roman">kah</span>、<span class="roman">kak</span>。' },
    'help.sandhi.lead': { zh: '箭頭指向變調後的調。例詞的前字讀變調音，後字讀本調音。', 
      tai: '箭頭代表變調後的調值。例詞的頭前字讀變調音，後壁字讀本調音。' },
    'help.sandhi.tail': { zh: '第五調變調漳腔 5→7、泉腔 5→3。第 4、8 調收 <span class="roman">-h</span> 會拉長變舒聲；收 <span class="roman">-p、-t、-k</span> 仍是促音，第 4 調變高促音，第 8 調變低促音。', 
      tai: '第五調變調漳腔 5→7、泉腔 5→3。第 4、8 調收 <span class="roman">-h</span> 會搝長變舒聲；收 <span class="roman">-p、-t、-k</span> 猶是促音，第 4 調變高促音，第 8 調變低促音。' },
    'help.tab.aSandhi': { zh: '仔前變調', tai: '仔前變調' },
    'help.aSandhi.lead': { zh: '在「仔」的前面的音節有特殊的變調規則，第 3 4 7 8 調和一般變調不一樣，比較下方的字詞：', tai: '佇「仔」頭前的音節有特殊的變調規則，第 3 4 7 8 調佮一般變調無仝，比較下跤的字詞：' },
    'aSandhi.col.a': { zh: '仔前 {name}', tai: '仔前 {name}' },
    'aSandhi.col.general': { zh: '一般 {name}', tai: '一般 {name}' },
    'sandhi.changed': { zh: '變調 {name}', tai: '變調 {name}' },
    'sandhi.base': { zh: '本調 {name}', tai: '本調 {name}' },
    'sandhi.missing': { zh: '無音檔', tai: '無音檔' },
    'sandhi.note.h': { zh: '-h', tai: '-h' },
    'sandhi.note.notH': { zh: '非 -h', tai: '非 -h' },
    'sandhi.note.chiang': { zh: '漳', tai: '漳' },
    'sandhi.note.chuan': { zh: '泉', tai: '泉 ' },
    'sandhi.chart.aria': { zh: '變調記憶圖。循環是 1 → 7 → 3 → 2 → 1。第 5 調漳腔變 7、泉腔變 3。第 4 調收 -h 變 2，否則變高促。第 8 調收 -h 變 3，否則變低促。', 
      tai: '變調記憶圖。循環是 1 → 7 → 3 → 2 → 1。第 5 調漳腔變 7、泉腔變 3。第 4 調收 -h 變 2，其他變高促音。第 8 調收 -h 變 3，其他變低促音。' },

    'mistakes.title': { zh: '簿仔紙', tai: '簿仔紙' },
    'mistakes.empty.title': { zh: '目前沒有錯題', tai: '目前無寫毋著的題目' },
    'mistakes.empty.text': { zh: '練習時答錯的題目會自動收進這裡', tai: '寫毋著的題目會自動收入來遮' },
    'mistakes.go': { zh: '去練習', tai: '去練習' },
    'mistakes.fixed.hint': { zh: '「已複習」表示這題答錯後，有再次寫正確了', tai: '「有複習矣」代表這條寫毋著了後，有閣再寫正確矣' },
    'mistakes.clear': { zh: '清空錯題', tai: '共簿仔紙拭予白' },
    'mistakes.clear.all': { zh: '清空簿仔紙', tai: '共簿仔紙拭予白' },
    'mistakes.clear.scope': { zh: '清空{scope}', tai: '共{scope}攏挕捒' },
    'mistakes.clear.confirm': { zh: '確定要清空{scope}嗎？', tai: '欲共{scope}攏挕捒？' },
    'mistakes.all': { zh: '全部', tai: '全部' },
    'mistakes.all.scope': { zh: '所有錯題', tai: '全部寫毋著的題目' },
    'mistakes.scope.named': { zh: '「{name}」的錯題', tai: '「{name}」的簿仔紙' },
    'mistakes.filters': { zh: '練習', tai: '練習' },
    'mistakes.levels': { zh: '{name}的分類', tai: '{name}的分類' },
    'mistakes.remove': { zh: '移出簿仔紙', tai: '攏挕捒簿仔紙' },
    'mistakes.times': { zh: '錯 {n} 次，{date}', tai: '寫毋著 {n} 改，{date}' },
    'mistakes.fixed': { zh: '已複習', tai: '有複習矣' },
    'date.today': { zh: '今天', tai: '今仔日' },

    'tab.words': { zh: '語詞', tai: '語詞' },
    'words.loading': { zh: '載入題庫中…', tai: '當咧掠題目…' },
    'words.load.fail': { zh: '題庫載入失敗，請檢查網路後再試一次', tai: '題目載入失敗，請檢查你的網路' },
    'words.bank.aria': { zh: '題庫', tai: '題庫' },
    'words.bank.single': { zh: '單音節', tai: '單音節' },
    'words.bank.double': { zh: '雙音節', tai: '雙音節' },
    'words.practiced': { zh: '已經練習 {n} / {total} 個詞', tai: '已經練習 {n} / {total} 个詞' },
    'words.filter': { zh: '依學習狀況篩選', tai: '照學習狀況篩選' },
    'words.filter.empty': { zh: '這個分類目前沒有詞', tai: '這類目前猶無任何詞' },
    'words.status.mastered': { zh: '熟練', tai: '熟手' },
    'words.status.learning': { zh: '學習中', tai: '咧學習' },
    'words.status.weak': { zh: '待加強', tai: '愛複習' },
    'words.status.none': { zh: '未練習', tai: '猶未接觸' },
    'words.status.hint': { zh: '只要練習正確三次以上就會變成「熟練」喔！', tai: '只要練習正確三改以上就會變做「熟手」喔！' },
    'words.group.rule': { zh: '變調 {rule}', tai: '變調 {rule}' },
    'words.group.count': { zh: '{done} / {total}', tai: '' },
    'words.tile.aria': { zh: '{hanji} {roman}，{status}', tai: '' },
    'words.stat.total': { zh: '練習次數', tai: '練習幾擺' },
    'words.stat.ok': { zh: '答對次數', tai: '回答正確' },
    'words.stat.rate': { zh: '正確率', tai: '正確率' },
    'words.units': { zh: '練習紀錄', tai: '練習紀錄' },
    'words.unit.line': { zh: '練 {n} 次，答對 {ok} 次', tai: '練 {n} 改，正確 {ok} 改' },
    'words.last.ok': { zh: '最近答對', tai: '最近正確' },
    'words.last.wrong': { zh: '最近答錯', tai: '最近寫毋著' },
    'words.log': { zh: '最近作答', tai: '頂改作答' },
    'words.log.empty': { zh: '還沒有紀錄', tai: '猶未有紀錄' },
    'words.legacy': { zh: '部分次數來自簿仔紙的舊紀錄，只算到答錯過的題目，可能比實際少', tai: '統計是對改版了後開始算，可能比實際閣較少' },
    'words.dict': { zh: '看辭典', tai: '看辭典' },

    'wordlist.title': { zh: '選擇詞表', tai: '揀詞表' },
    'wordlist.pop': { zh: '流行歌常用詞', tai: '流行歌常用詞' },
    'wordlist.pop.desc': { zh: '源自臺語歌真正正字歌詞網的資料', tai: '源自臺語歌真正正字歌詞網的資料' },
    'wordlist.pop.mono': { zh: '單音節詞彙', tai: '單音節詞彙' },
    'wordlist.pop.mono.desc': { zh: '單音節練習', tai: '單音節練習' },
    'wordlist.pop.di': { zh: '雙音節詞彙', tai: '雙音節詞彙' },
    'wordlist.pop.di.desc': { zh: '一般變調', tai: '一般變調' },
    'wordlist.pop.a': { zh: '仔前變調', tai: '仔前變調' },
    'wordlist.pop.a.desc': { zh: '「仔」前的變調', tai: '「仔」前的變調' },
    'wordlist.summary.none.pop': { zh: '請至少選一個詞表', tai: '請至少揀一个詞表' },
    'wordlist.stage.es': { zh: '國小', tai: '國校仔' },
    'wordlist.stage.jh': { zh: '國中', tai: '國中' },
    'wordlist.stage.moe': { zh: '教育部', tai: '教育部' },
    'wordlist.list.desc': { zh: '{books} 冊，{n} 個詞', tai: '{books} 冊，{n} 个詞' },
    'wordlist.unverified': { zh: '（尚未校對）', tai: '(猶未校對)' },
    'wordlist.list.desc.group': { zh: '教育部 700 推薦用字表 {n} 個詞', tai: '教育部 700 推薦用字表 {n} 个詞' },
    'wordlist.lessons': { zh: '選擇單元', tai: '揀單元' },
    'wordlist.book': { zh: '第 {n} 冊', tai: '第 {n} 冊' },
    'wordlist.book.picked': { zh: '{n} 課', tai: '{n} 課' },
    'wordlist.book.all': { zh: '全選', tai: '全選' },
    'wordlist.book.clear': { zh: '取消全選', tai: '取消全選' },
    'wordlist.summary.pop': { zh: '', tai: '' },
    'wordlist.summary': { zh: '已選 {lessons} 課，共 {n} 個詞', tai: '攏總 {lessons} 課，{n} 个詞' },
    'wordlist.summary.none': { zh: '請至少選一個單元', tai: '請至少揀一个單元' },
    'wordlist.share': { zh: '複製連結', tai: '複製連結' },
    'wordlist.share.done': { zh: '已複製', tai: '已複製' },
    'wordlist.done': { zh: '完成', tai: '完成' },
    'wordlist.value.one': { zh: '第 {book} 冊 {lesson}', tai: '第 {book} 冊 {lesson}' },
    'wordlist.value.book': { zh: '第 {book} 冊，{n} 課', tai: '第 {book} 冊，{n} 課' },
    'wordlist.value.many': { zh: '{n} 課', tai: '{n} 課' },
    'wordlist.card.empty': { zh: '目前詞表沒有適合這項練習的詞', tai: '目前詞表無適合這个練習的詞' },
    'wordlist.value.named': { zh: '{book}，{n} 組', tai: '{book}，{n} 組' },
    'wordlist.value.many.group': { zh: '{n} 組', tai: '{n} 組' },
    'wordlist.book.picked.group': { zh: '已選 {n} 組', tai: '已經揀 {n} 組' },
    'wordlist.lessons.group': { zh: '選擇範圍', tai: '揀範圍' },
    'wordlist.summary.group': { zh: '已選 {lessons} 組，共 {n} 個詞', tai: '攏總 {lessons} 組， {n} 个詞' },
    'wordlist.summary.none.group': { zh: '請至少選一組', tai: '請至少揀一組' },
    'quiz.empty.title': { zh: '沒有題目', tai: '無題目' },
    'quiz.empty.text': { zh: '「{name}」選的課目裡沒有適合這項練習的詞，請回首頁換模式', tai: '「{name}」選的課目內底無適合這項練習的詞，請轉去頭前換一个模式' },
  };

  function lang() {
    try {
      const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {};
      return saved.lang === 'tai' ? 'tai' : 'zh';
    } catch (e) {
      return 'zh';
    }
  }

  function t(key, vars) {
    const entry = STRINGS[key];
    let text = entry ? ((entry[lang()] || '').trim() ? entry[lang()] : entry.zh) : key;
    if (vars) {
      Object.keys(vars).forEach((name) => {
        text = text.split('{' + name + '}').join(String(vars[name]));
      });
    }
    return text;
  }

  function apply(root) {
    const scope = root || document;
    if (scope === document || scope === document.documentElement) {
      document.documentElement.lang = lang() === 'tai' ? 'nan-Latn' : 'zh-Hant';
    }
    scope.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = t(el.getAttribute('data-i18n'));
    });
    scope.querySelectorAll('[data-i18n-html]').forEach((el) => {
      el.innerHTML = t(el.getAttribute('data-i18n-html'));
    });
    scope.querySelectorAll('[data-i18n-aria]').forEach((el) => {
      el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria')));
    });
    scope.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      el.setAttribute('placeholder', t(el.getAttribute('data-i18n-placeholder')));
    });
  }

  function pitchLabel(pitch) {
    const map = (window.LianTailo && window.LianTailo.PITCH_NAME) || {};
    const n = map[pitch];
    if (n === '高促') return t('pitch.high');
    if (n === '低促') return t('pitch.low');
    if (n === '中促') return t('pitch.mid');
    if (n) return t('tone.nth', { n });
    return String(pitch);
  }

  function sandhiNote(note) {
    if (note === '-h') return t('sandhi.note.h');
    if (note === '非 -h') return t('sandhi.note.notH');
    if (note === '漳') return t('sandhi.note.chiang');
    if (note === '泉') return t('sandhi.note.chuan');
    if (note === '高促') return t('pitch.high');
    if (note === '低促') return t('pitch.low');
    if (note === '中促') return t('pitch.mid');
    return note || '';
  }

  window.LianTailo = Object.assign(window.LianTailo || {}, {
    t, i18n: { lang, apply, STRINGS }, pitchLabel, sandhiNote,
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => apply());
  else apply();
})();
