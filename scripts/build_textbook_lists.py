"""把出版社提供的課本詞表轉成統一格式，比對教育部辭典找音檔，產出覆蓋率報告與待錄音清單。

來源（data/課本詞表/，已列入 .gitignore，不上傳）：
- 全華國中閩南語第一～四冊 補充詞語列表（docx，每課一個表格：詞語、台羅拼音、解釋、例句）
- 康軒台語常用詞彙編（pdf，第一～十二冊，每課一個主題：語詞、臺羅拼音、華語）
  pdf 抽出的台羅有亂碼（tsia̍h → tsich）、i̍ e̍ 調號遺失、不寫連字符，由 repair_pdf_rom 與
  normalize_kangxuan（以辭典詞目與例句建立的詞庫斷詞）修正
- data/課本詞表/康軒台羅人工修正.csv：康軒台羅的人工審核結果，優先於自動修正
- data/kautian.ods：教育部辭典

輸出（data/課本詞表/產出/，同樣不上傳；每次執行都會覆蓋，人工修改請寫進上面的人工修正檔）：
- lists/<詞表id>.json：各詞表的詞，含冊、課、主題、漢字、台羅、音檔或待錄音檔名
- 覆蓋率報告.md
- 待錄音清單.csv：辭典沒有可用音檔的詞，同音的只列一次
- 康軒台羅修正.csv（全部修正紀錄）、康軒台羅待審核.csv（需要人工確認的）

用法：python3 scripts/build_textbook_lists.py
"""

import csv
import itertools
import json
import re
import subprocess
import unicodedata as ud
import zipfile
from collections import Counter, OrderedDict, defaultdict
from pathlib import Path
from xml.etree import ElementTree as ET

import pandas as pd

from build_tone_data import (
    CITATION_TONES, a_sandhi_of, apply_exception, load_sandhi_exceptions, load_sandhi_overrides,
    parse_syllable, sandhi_of,
)

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "課本詞表"
OUT = SRC / "產出"
WEB_OUT = ROOT / "website" / "data" / "lists"  # 網站用的詞表（只有漢字、台羅、音檔編號與課名，可公開）
KAUTIAN_ODS = ROOT / "data" / "kautian.ods"
REC_DIR = "website/audio/rec"  # 自己錄的音檔放這裡
# 康軒台羅的人工審核結果：把產出的「康軒台羅待審核.csv」填好後放到這裡。
# 列在檔案裡就算審核過：「確認台羅」有填就用填的，空白表示接受建議；「確認漢字」有填就改漢字
MANUAL_CSV = SRC / "康軒台羅人工修正.csv"


def load_manual():
    if not MANUAL_CSV.exists():
        return {}
    with open(MANUAL_CSV, encoding="utf-8-sig") as f:
        return {(str(r["冊"]).strip(), r["課"].strip(), r["漢字"].strip()): r for r in csv.DictReader(f)}

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
CN_NUM = {c: i for i, c in enumerate("一二三四五六七八九十", 1)}
TONE_MARKS = {"́": 2, "̀": 3, "̂": 5, "̌": 6, "̄": 7, "̍": 8, "̋": 9}


def nfc(s) -> str:
    return ud.normalize("NFC", str(s or "")).strip()


def cn_number(s: str) -> int:
    """一～十二 的國字數字。"""
    if s == "十":
        return 10
    if s.startswith("十"):
        return 10 + CN_NUM[s[1]]
    if s.endswith("十"):
        return CN_NUM[s[0]] * 10
    return CN_NUM[s]


def rom_key(s: str) -> str:
    """比對用：小寫、詞內空白改連字符、去掉標點。"""
    s = nfc(s).lower()
    s = re.sub(r"[.,!?;:“”\"'（）()]", "", s)
    s = re.sub(r"[\s．・]+", "-", s.strip())
    return s


def toneless(s: str) -> str:
    base = "".join(ch for ch in ud.normalize("NFD", s.lower()) if not ud.combining(ch))
    return re.sub(r"[^a-z]", "", base)


def audio_name(rom: str) -> str:
    """台羅轉成錄音檔名：數字調、ASCII，所有音節以 - 相連（不分詞內詞間），輕聲保留 -- 並記 0 調。
    例：tshiâng-tshiâng-kún → tshiang5-tshiang5-kun2；thâu khak thiànn → thau5-khak4-thiann3；kín--leh → kin2--leh0"""
    words = []
    for word in re.split(r"[\s/．・]+", nfc(rom).lower()):
        out = ""
        for i, part in enumerate(re.split(r"(--?)", word)):
            if part in ("-", "--"):
                out += part
                continue
            nfd = ud.normalize("NFD", part)
            tone = None
            base = ""
            for ch in nfd:
                if ud.combining(ch):
                    tone = TONE_MARKS.get(ch, tone)
                elif ch.isalpha():
                    base += ch
            if not base:
                continue
            if out.endswith("--"):
                tone = 0
            elif tone is None:
                tone = 4 if base[-1] in "ptkh" else 1
            out += f"{base}{tone}"
        if out:
            words.append(out)
    return "-".join(words)


# ---------- 辭典 ----------

def load_dictionary():
    sheets = pd.read_excel(KAUTIAN_ODS, engine="odf", sheet_name=["詞目", "異用字", "又唸作", "俗唸作", "例句"])
    lexicon, proper = build_lexicon(sheets)
    # 所有詞目（含沒有音檔的）的 (漢字, 台羅) → 詞目 id，給非辭典音檔的詞連到辭典用
    # 以及詞目 id → {漢字, 台羅, 音檔}（700 字表用網址指定取代的詞目時查）
    dict_ids, entry_by_id = {}, {}
    for row in sheets["詞目"].itertuples():
        hj = re.sub(r"【.*?】", "", str(row.漢字)).strip()
        roms = re.sub(r"【.*?】", "", str(row.羅馬字)).split("/")
        for r in roms:
            dict_ids.setdefault((hj, rom_key(r)), int(row.詞目id))
        audio = row.羅馬字音檔檔名 if isinstance(row.羅馬字音檔檔名, str) else None
        entry_by_id[int(row.詞目id)] = {"h": hj, "s": nfc(roms[0]), "a": audio}
    entries = sheets["詞目"]
    entries = entries[entries["羅馬字音檔檔名"].notna()].copy()
    entries["hj"] = entries["漢字"].fillna("").astype(str).str.replace(r"【.*?】", "", regex=True).str.strip()
    # 斜線取左邊（主音讀，有音檔的那個）
    entries["rom"] = entries["羅馬字"].fillna("").astype(str).map(
        lambda s: nfc(re.sub(r"【.*?】", "", s).split("/")[0]))
    entries["key"] = entries["rom"].map(rom_key)
    entries["audio"] = entries["羅馬字音檔檔名"].astype(str)

    by_hanji = defaultdict(list)
    by_key = defaultdict(list)
    by_id = {}
    for row in entries.itertuples():
        e = {"id": int(row.詞目id), "h": row.hj, "s": row.rom, "key": row.key, "a": row.audio}
        by_hanji[row.hj].append(e)
        by_key[row.key].append(e)
        by_id[e["id"]] = e
    for row in sheets["異用字"].itertuples():
        e = by_id.get(int(row.詞目id))
        if e and isinstance(row.異用字, str):
            by_hanji[row.異用字.strip()].append(e)
    # 又唸作、俗唸作：辭典承認的其他讀法，但沒有音檔
    other_reading = set()
    for name in ("又唸作", "俗唸作"):
        for row in sheets[name].itertuples():
            if isinstance(row.羅馬字, str):
                other_reading.add((str(row.漢字).strip(), rom_key(row.羅馬字)))
    return by_hanji, by_key, other_reading, lexicon, proper, dict_ids, entry_by_id


# ---------- 康軒台羅正規化：補連字符、還原 pdf 弄丟的第 8 調 ----------
# 康軒的台羅每個音節都用空白隔開，不寫連字符；pdf 又把 i̍、e̍ 的調號弄丟（tsi̍t → tsit）。
# 用辭典詞目與例句建立「漢字＋台羅」詞庫，把課本的詞切成詞庫裡的詞，照詞庫的寫法補連字符與調號。

CJK_RE = re.compile(r"[㐀-鿿豈-﫿\U00020000-\U0003ffff]")
ROM_PUNCT_RE = re.compile(r"[^\w\s\-̀-ͯ]")


def rom_tokens(rom: str, keep_case=False):
    """台羅拆成 (音節, 分隔)：輕聲音節前面加 --；分隔為 '-'（詞內）、' '（詞間）或 ''（輕聲前）。"""
    s = nfc(ROM_PUNCT_RE.sub(" ", ud.normalize("NFD", str(rom))))
    if not keep_case:
        s = s.lower()
    syls, seps = [], []
    for word in s.split():
        first, light = True, False
        for part in re.split(r"(--|-)", word):
            if part in ("-", "--"):
                light = part == "--"
                continue
            if not part:
                continue
            if syls:
                seps.append("" if light else (" " if first else "-"))
            syls.append(("--" if light else "") + part)
            first, light = False, False
    return syls, seps


def join_rom(syls, seps) -> str:
    out = syls[0] if syls else ""
    for sep, syl in zip(seps, syls[1:]):
        out += ("" if syl.startswith("--") else sep) + syl
    return out


def strip_light(syl: str) -> str:
    return syl[2:] if syl.startswith("--") else syl


def lost_8th(syl: str) -> bool:
    """pdf 會把 i̍、e̍ 的調號弄丟：沒有調符、收 -p -t -k -h、調符該標在 e 或 i 上的音節，可能其實是第 8 調。"""
    base = strip_light(syl)
    if not base or base[-1] not in "ptkh" or any(ud.combining(c) for c in ud.normalize("NFD", base)):
        return False
    return "a" not in base and "o" not in base and ("e" in base or "i" in base)


def syl_match(src: str, cand: str) -> bool:
    s, c = strip_light(src), strip_light(cand)
    if s == c:
        return True
    return lost_8th(src) and toneless(s) == toneless(c) and "̍" in ud.normalize("NFD", c)


def build_lexicon(sheets):
    """回傳 (詞庫, 專有名詞)。
    詞庫：漢字 → {(音節, 分隔): 出現次數}，來源是詞目、又唸作、俗唸作，以及例句逐詞對齊的結果。
    專有名詞：在詞目或例句（句首除外）裡，台羅大多以大寫開頭的詞，例如 臺灣 Tâi-uân、基隆 Ke-lâng。"""
    lex = defaultdict(Counter)
    upper, lower = Counter(), Counter()

    def note_case(h, first_syl):
        if len(h) >= 2 and first_syl[:1].isalpha():
            (upper if first_syl[0].isupper() else lower)[h] += 1

    def add(h, syls, seps):
        if syls and len(syls) == len(h) and all(CJK_RE.fullmatch(ch) for ch in h):
            lex[h][(tuple(syls), tuple(seps))] += 1

    for name in ("詞目", "又唸作", "俗唸作"):
        for row in sheets[name].itertuples():
            h = re.sub(r"【.*?】", "", str(row.漢字)).strip()
            if not isinstance(row.羅馬字, str):
                continue
            for r in re.sub(r"【.*?】", "", row.羅馬字).split("/"):
                add(h, *rom_tokens(r))
                if name == "詞目" and " " not in r.strip() and not re.search(r"[.,!?]$", r.strip()):
                    note_case(h, nfc(r))

    # 例句：漢字（去標點）與台羅音節數相同時，依台羅的空白把句子切成詞
    for row in sheets["例句"].itertuples():
        if not isinstance(row.羅馬字, str) or re.search(r"[A-Za-z]", str(row.漢字)):
            continue
        h = "".join(CJK_RE.findall(str(row.漢字)))
        syls, seps = rom_tokens(row.羅馬字)
        if len(syls) != len(h):
            continue
        raw = rom_tokens(row.羅馬字, keep_case=True)[0]
        start = 0
        for i in range(len(syls)):
            if i == len(syls) - 1 or seps[i] != "-":
                add(h[start:i + 1], syls[start:i + 1], seps[start:i])
                if start > 0:  # 句首一律大寫，不能拿來判斷
                    note_case(h[start:i + 1], raw[start])
                start = i + 1
    proper = {h for h in upper if upper[h] > lower[h]}
    for h, rom in KNOWN_PLACES.items():
        add(h, *rom_tokens(rom))
        proper.add(h)
    return lex, proper


def capitalize_proper(h: str, rom: str, proper, place=False) -> str:
    """專有名詞照台羅規則首字大寫：詞（以空白分開）的漢字以專有名詞開頭就大寫；place 表示整個項目是地名。"""
    core = "".join(CJK_RE.findall(h))
    out, pos, first = [], 0, True
    for tok in re.split(r"([\s,．.!?]+)", rom):
        if not tok or not re.search(r"[^\W\d_]", tok):
            out.append(tok)
            continue
        n = len(rom_tokens(tok)[0])
        wh = core[pos:pos + n]
        pos += n
        cap = (place and first) or any(wh[:k] in proper for k in range(2, len(wh) + 1))
        if cap:
            tok = tok[0].upper() + tok[1:]
        out.append(tok)
        first = False
    return "".join(out)


def segment_rom(h: str, src_syls, lex, guess_words=True):
    """把課本的詞切成詞庫裡的詞，段數最少者優先。
    回傳 (候選寫法清單, 段數, 詞庫查不到的音節)；「仔」一律用連字符接在前一段後面。"""
    n = len(src_syls)
    MISS = 16  # 詞庫查不到的單一音節，成本比一般段（10）高
    best = [None] * (n + 1)  # 每個位置：(最低成本, 達到此成本的切法清單)
    best[0] = (0, [()])
    for i in range(n):
        if best[i] is None:
            continue
        cost_i, paths = best[i]
        for j in range(i + 1, min(n, i + 10) + 1):
            opts = set()
            for (fs, fseps), _ in lex.get(h[i:j], {}).items():
                if all(syl_match(a, b) for a, b in zip(src_syls[i:j], fs)):
                    out = tuple(("--" if a.startswith("--") else "") + strip_light(b) for a, b in zip(src_syls[i:j], fs))
                    seps = tuple(x if x in ("-", " ") else "-" for x in fseps)
                    opts.add((out, seps, 10))
            if not opts and j == i + 1:
                opts.add(((src_syls[i],), (), MISS))
            for out, seps, c in opts:
                cost = cost_i + c
                seg = (h[i:j], out, seps, c == MISS)
                extended = [segs + (seg,) for segs in paths]
                if best[j] is None or cost < best[j][0]:
                    best[j] = (cost, extended[:30])
                elif cost == best[j][0]:
                    best[j] = (cost, (best[j][1] + extended)[:30])
    results = OrderedDict()
    missing = set()
    nsegs = n
    guessed = False  # 有沒有用「連續單音節視為一個詞」的推測
    for segs in best[n][1]:
        # 段與段之間預設空白；「仔」接前一段；課本列的是詞彙，連續 2～3 個詞庫外的單音節段視為一個詞
        joins = []
        k = 1
        while k < len(segs):
            joins.append("-" if segs[k][0] == "仔" else " ")
            k += 1
        single = [len(seg[1]) == 1 and not seg[1][0].startswith("--") and seg[0] != "仔" for seg in segs]
        k = 0
        while k < len(segs):
            if not single[k]:
                k += 1
                continue
            end = k
            while end + 1 < len(segs) and single[end + 1]:
                end += 1
            if guess_words and 2 <= end - k + 1 <= 3:
                guessed = True
                for x in range(k, end):
                    joins[x] = "-"
            k = end + 1
        syls, seps = [], []
        for k, (hj, out, inner, miss) in enumerate(segs):
            if k:
                seps.append(joins[k - 1])
            syls.extend(out)
            seps.extend(inner)
            if miss:
                missing.add(out[0])
        results[join_rom(syls, seps)] = True
        nsegs = min(nsegs, 1 + joins.count(" "))
    return list(results), nsegs, missing, guessed


def expand_readings(rom: str, nchars: int):
    """展開斜線記的又音，回傳所有完整讀法，第一個是主要讀法。斜線有兩種用法：
    - 整個詞的不同讀法：「suh ling/suh ni」「ti-hueh-kué/tu-huih-ké」（斜線兩邊的音節數都等於字數）
    - 只標不同的那個音節：「tshenn/tshinn-lìng-lìng」＝ tshenn-lìng-lìng、tshinn-lìng-lìng"""
    rom = rom.strip()
    if "/" not in rom:
        return [rom] if rom else []
    parts = [p.strip() for p in rom.split("/") if p.strip()]
    if all(len(rom_tokens(p)[0]) == nchars for p in parts):
        return parts
    pieces = re.split(r"([\s\-]+)", rom)
    options = [[x for x in p.split("/") if x] or [""] if "/" in p else [p] for p in pieces]
    return ["".join(c).strip() for c in itertools.product(*options)]


def split_word_readings(rom: str, hanjis):
    """「搝大索／拔大索 khiú/giú tuā soh/pueh tuā soh」：台羅的斜線同時用來分隔詞與標又音，
    抽出來都是半形，只能從結構判斷。試所有切法，挑每個詞的音節數都不少於字數、且最多詞剛好等於字數的。
    回傳每個詞的讀法清單（第一個是主要讀法），找不到合理切法時回傳 None。"""
    slashes = [i for i, c in enumerate(rom) if c == "/"]
    best = None
    for cut in itertools.combinations(slashes, len(hanjis) - 1):
        bounds = [-1, *cut, len(rom)]
        groups = [rom[a + 1:b].strip() for a, b in zip(bounds, bounds[1:])]
        score, ok, readings = 0, True, []
        for g, h in zip(groups, hanjis):
            n = len(CJK_RE.findall(h))
            rs = expand_readings(g, n)
            counts = {len(rom_tokens(r)[0]) for r in rs}
            if not rs or min(counts) < n:
                ok = False
                break
            score += (counts == {n}) - (len(counts) > 1)
            readings.append(rs)
        if ok and (best is None or score > best[0]):
            best = (score, readings)
    return best[1] if best else None


def normalize_kangxuan(h: str, src: str, lex, sentence=None):
    """回傳 (台羅, 狀態, 說明, 其他候選)。
    狀態 auto：整個詞在辭典或例句出現過；suggest：依詞庫切成幾段，斷詞是推測的；review：需人工審核。"""
    if not src:
        return "", "review", "pdf 沒有台羅", []
    if sentence is None:
        sentence = bool(re.search(r"[，。！？]", h))  # 語句不套用「連續單音節推測為一個詞」
    # 「西螺．豆油」、語句的「，」：兩邊分開處理再接回
    for h_sep, r_sep, joiner in (("．", "．", "．"), ("，", ",", ", ")):
        h_parts = [x for x in h.split(h_sep) if x.strip()]
        r_parts = [x for x in src.split(r_sep) if x.strip()]
        if len(h_parts) > 1 and len(h_parts) == len(r_parts):
            results = [normalize_kangxuan(hp, rp, lex, sentence) for hp, rp in zip(h_parts, r_parts)]
            status = "review" if any(r[1] == "review" for r in results) else (
                "suggest" if any(r[1] == "suggest" for r in results) else "auto")
            notes = "；".join(dict.fromkeys(r[2] for r in results if r[2]))
            return joiner.join(r[0] for r in results), status, notes, []
    core = "".join(CJK_RE.findall(h))  # 句子的「。」等標點不算
    syls, _ = rom_tokens(src)
    if len(syls) != len(core):
        rom = join_rom(syls, ["-"] * (len(syls) - 1))
        why = "台羅音節比漢字多（pdf 可能缺字）" if len(syls) > len(core) else "台羅音節比漢字少（pdf 台羅可能被截斷）"
        return rom, "review", why, []
    cands, nsegs, missing, guessed = segment_rom(core, syls, lex, guess_words=not sentence)
    reasons = []
    if len(cands) > 1:
        reasons.append("有多種斷詞或讀法")
    if missing:
        reasons.append("詞庫查無：" + "、".join(sorted(missing)))
        unsure = [x for x in missing if lost_8th(x)]
        if unsure:
            reasons.append("第 4 或第 8 調無法判斷：" + "、".join(sorted(unsure)))
    if reasons:
        return cands[0], "review", "；".join(reasons), cands[1:]
    if guessed:
        return cands[0], "suggest", "辭典與例句沒有這個詞，連續單音節推測為一個詞", []
    if nsegs > 1:
        return cands[0], "suggest", "辭典與例句沒有整個詞，依詞庫斷詞", []
    return cands[0], "auto", "", []


# ---------- 全華（docx） ----------

def cell_text(el) -> str:
    return "".join(t.text or "" for t in el.iter(W + "t")).strip()


def tone_vowel(base: str) -> int:
    """台羅調號該標的位置：a > oo/o > e > 兩個 i/u 時標後面那個 > i/u > 成音節 m/n（ng 標在 n）。"""
    low = base.lower()
    for v in "aoe":
        if v in low:
            return low.index(v)
    iu = [i for i, ch in enumerate(low) if ch in "iu"]
    if iu:
        return iu[-1]
    for i, ch in enumerate(low):
        if ch in "mn":
            return i
    return -1


def fix_mark_position(rom: str) -> str:
    """原檔偶有調號打在子音上（如 sit̍），移回該標的母音（si̍t）。"""
    def fix(m):
        syl = m.group(0)
        marks = [ch for ch in syl if ud.combining(ch)]
        base = "".join(ch for ch in syl if not ud.combining(ch))
        if len(marks) != 1 or re.search(r"[aeiouAEIOUmnMN]" + marks[0], syl):
            return syl
        i = tone_vowel(base)
        return syl if i < 0 else base[:i + 1] + marks[0] + base[i + 1:]
    return nfc(re.sub(r"[A-Za-z̀-ͯ]+", fix, ud.normalize("NFD", rom)))


def parse_quanhua(path: Path, book: int):
    body = ET.fromstring(zipfile.ZipFile(path).read("word/document.xml")).find(W + "body")
    # 依出現順序編號；「主題教學」也算一個單元。原檔第一冊有兩個「第一課」，照原文標示
    lesson, label, title = 0, "", ""
    words = []
    for el in body:
        if el.tag == W + "p":
            m = re.match(r"(第.+?課|主題教學)[\s　]*(.*)", cell_text(el))
            if m:
                lesson, label, title = lesson + 1, m.group(1), m.group(2).strip()
        elif el.tag == W + "tbl":
            for tr in el.findall(W + "tr"):
                cells = [cell_text(tc) for tc in tr.findall(W + "tc")]
                if len(cells) < 3 or cells[1] in ("詞語", ""):
                    continue
                readings = expand_readings(fix_mark_position(cells[2]),len(CJK_RE.findall(cells[1])))
                words.append({
                    "book": book, "lesson": lesson, "lessonName": label, "topic": title,
                    "h": cells[1].strip(), "s": readings[0] if readings else "",
                    "alt": readings[1:], "gloss": cells[3] if len(cells) > 3 else "",
                    "example": cells[4] if len(cells) > 4 else "",
                    "romTrusted": True,
                })
    return words


# ---------- 康軒（pdf） ----------

ITEM_RE = re.compile(r"^\s*(?:(\d{1,2})\s+)?(\d{1,2})\s+(?=[^A-Za-z]*[㐀-鿿\U00020000-\U0003ffff])([^A-Za-z].*)$")
LATIN = "A-Za-z\u00c0-\u024f"  # 台羅開頭可能是帶調字母（à、ê）
ROM_LINE_RE = re.compile(rf"^\s*(?:\d{{1,2}})?\s+(\(?[{LATIN}].*)$")
# 語句的前半句：沒有項目編號，漢字在語詞欄、後面接台羅
PREFIX_RE = re.compile(rf"^\s+(?=[^{LATIN}\d\s]*[\u3400-\u9fff])([^{LATIN}\d]+?)\s{{2,}}(\(?[{LATIN}].*)$")
GLOSS_COL = 30  # pdf 版面中華語欄大約從這一欄開始
PLACE_TOPICS = ("縣市", "舊地名")  # 這些主題的詞都是地名
# 辭典與例句查不出是地名的，手動補上（台羅用小寫，大寫由程式處理）
KNOWN_PLACES = {"東港": "tang-káng", "鹽水": "kiâm-tsuí"}


def repair_pdf_rom(rom: str) -> str:
    """pdf 字型把部分帶調字母抽成別的字：c＝a̍、L＝n̂，音節中間的 s＝n̄、l＝o̍（ts 的 s 除外）。"""
    def fix(m):
        syl = m.group(0)
        out = ""
        for i, ch in enumerate(syl):
            if ch == "c":
                out += "a̍"
            elif ch == "L":
                out += "n̂"
            elif ch == "s" and i > 0 and syl[i - 1] != "t":
                out += "n̄"
            elif ch == "l" and i > 0:
                out += "o̍"
            elif ch == "p" and 0 < i < len(syl) - 1 and syl[i + 1] != "h":
                out += "u̍"
            else:
                out += ch
        return out
    return nfc(re.sub(r"[A-Za-z̀-ͯ]+", fix, ud.normalize("NFD", rom)))


def drop_optional(s: str) -> str:
    """「齒抿 ( 仔 )」「khí bín (á)」的括號是可省略的部分，題目用省略後的形式。"""
    return re.sub(r"\s+", " ", re.sub(r"[（(][^）)]*[）)]", "", s)).strip()


def parse_kangxuan(path: Path):
    text = subprocess.run(["pdftotext", "-layout", str(path), "-"], capture_output=True, text=True, check=True).stdout
    lines = text.splitlines()

    # 目次：「1 阿妹仔真古錐 - 臉」，每列三冊並排
    topics = {}
    toc_books = []
    for line in lines:
        if re.match(r"^第.+冊$", line.strip()):
            break
        heads = re.findall(r"第(.+?)冊\s+P\.\d+", line)
        if heads:
            toc_books = [cn_number(h) for h in heads]
            continue
        found = re.findall(r"(\d+)\s+(.+?)\s+-\s+(.+?)(?=\s{2,}\d+\s|\s*$)", line)
        for col, (n, lesson_title, topic) in enumerate(found):
            if col < len(toc_books):
                topics[(toc_books[col], int(n))] = (lesson_title.strip(), topic.strip())

    words = []
    book, lesson, last_item = 0, 0, 0
    pending_rom = ""  # 台羅太長時會排在語詞的上一行
    prefix = None  # 語句的前半句排在有項目編號那一行的上一行：(漢字, 台羅, 華語)
    gloss_head = []  # 華語欄換行的片段，還沒遇到句號前先存著
    last = None
    for line in lines:
        m = re.match(r"^第(.+)冊\s*$", line.strip())
        if m and not line.startswith(" "):
            book, lesson, last_item, prefix, gloss_head, last = cn_number(m.group(1)), 0, 0, None, [], None
            continue
        if not book:
            continue
        m = ITEM_RE.match(line)
        if m and m.start(3) > GLOSS_COL:
            m = None  # 「5   …   一起減塑。」：開頭是課次、後面只有華語
        if not m:
            stripped = line.strip()
            indent = len(line) - len(line.lstrip())
            body = re.sub(r"^\d+\s+", "", stripped)
            p = PREFIX_RE.match(line)
            if p and indent < GLOSS_COL:
                cols = re.split(r"\s{2,}", p.group(2).strip())
                prefix = (p.group(1).strip(), cols[0], cols[1] if len(cols) > 1 else "")
                pending_rom = ""
            elif body and CJK_RE.search(body) and not re.search(f"[{LATIN}]", body) and \
                    (indent >= GLOSS_COL or stripped != body):
                # 華語欄的換行片段：句號結尾的接到上一筆，其餘留給下一筆
                gloss_head.append(re.sub(r"\s+", "", body))
                if body.endswith("。") and last is not None and last.get("_open"):
                    last["gloss"] += "".join(gloss_head)
                    gloss_head = []
                    last["_open"] = False
            else:
                r = ROM_LINE_RE.match(line)
                pending_rom = r.group(1).strip() if r else ""
            continue
        item = int(m.group(2))
        if item <= last_item or lesson == 0:
            lesson += 1
        last_item = item
        # 語詞欄可能有空白（「齒抿 ( 仔 )」「盤仔／   仔」），以「兩個以上空白＋拉丁字母」切出台羅欄
        parts = re.split(rf"\s{{2,}}(?=\(?\s*[{LATIN}])", m.group(3).strip(), maxsplit=1)
        cols = re.split(r"\s{2,}", parts[0].strip())
        rest = re.split(r"\s{2,}", parts[1].strip()) if len(parts) > 1 else []
        if rest:
            hanji, rom, gloss = "".join(cols).replace(" ", ""), rest[0], rest[-1] if len(rest) > 1 else ""
        else:
            # 台羅在上一行：這一行只剩語詞和華語
            hanji, rom, gloss = cols[0].replace(" ", ""), pending_rom, cols[-1] if len(cols) > 1 else ""
        pending_rom = ""
        sentence = prefix is not None
        if prefix:
            hanji = prefix[0] + hanji
            rom = f"{prefix[1]}, {rom}" if prefix[0].endswith("，") else f"{prefix[1]} {rom}"
            gloss = prefix[2] + gloss
            prefix = None
        if gloss_head:
            gloss = "".join(gloss_head) + gloss
            gloss_head = []
        title, topic = topics.get((book, lesson), ("", ""))
        hanjis = [drop_optional(h) for h in hanji.split("／")]
        roms = [drop_optional(repair_pdf_rom(r)) for r in rom.split("/")] if rom else []
        if not all(hanjis):
            print("漢字缺字，略過：", book, lesson, hanji, rom)
            roms = [r for h, r in zip(hanjis, roms) if h] if len(roms) == len(hanjis) else roms
            hanjis = [h for h in hanjis if h]
        alts = []
        word_alts = None  # 每個詞各自的又音
        if len(hanjis) == 1 and len(roms) > 1:
            # 「苗栗縣 biâu/miâu lik kuān」：斜線記又音，展開成完整讀法，第一個當主要讀法
            roms = expand_readings(drop_optional(repair_pdf_rom(rom)), len(CJK_RE.findall(hanjis[0])))
            alts = roms[1:]
        elif len(hanjis) > 1 and len(roms) > len(hanjis):
            # 斜線比詞多：有些斜線是又音，要先判斷哪幾個是分隔詞的
            readings = split_word_readings(drop_optional(repair_pdf_rom(rom)), hanjis)
            if readings:
                roms = [rs[0] for rs in readings]
                word_alts = [rs[1:] for rs in readings]
        glosses = None  # 拆開的詞條各自的華語
        places = [any(k in topic for k in PLACE_TOPICS)] * len(hanjis)
        if len(hanjis) == 1 and "．" in hanjis[0] and roms:
            # 「金山．番薯」「西螺．豆油」：地名與物產拆成兩個詞條
            h_parts, r_parts = hanjis[0].split("．"), roms[0].split("．")
            if len(h_parts) == len(r_parts):
                hanjis, roms, alts = h_parts, r_parts, []
                places = [True] + [False] * (len(h_parts) - 1)
                g_parts = gloss.split("．")
                glosses = g_parts if len(g_parts) == len(h_parts) else None
        # 「多謝／勞力」配「to siā/lóo la̍t」：兩個詞各自一筆
        for i, h in enumerate(hanjis):
            last = {
                "book": book, "lesson": lesson, "lessonName": f"第{lesson}課",
                "topic": f"{title}—{topic}" if topic else title,
                "h": h, "s": roms[i] if i < len(roms) else (roms[0] if roms and len(hanjis) == 1 else ""),
                "alt": word_alts[i] if word_alts else alts, "gloss": glosses[i] if glosses else gloss,
                "example": "", "romTrusted": False,
                "_open": bool(gloss) and not gloss.endswith("。"), "place": places[i] if i < len(places) else False,
            }
            words.append(last)
    for w in words:
        w.pop("_open", None)
    return words


# ---------- 比對 ----------

def match(word, by_hanji, by_key, other_reading):
    """回傳 (類別, 辭典詞目或 None)。
    exact 漢字台羅都相同；rom 台羅相同、用字不同；hanji 課本沒有台羅、以漢字找到（康軒）；
    glyph 漢字缺字、以台羅找到（康軒）；reading 辭典有這個詞但讀音不同；none／missing 辭典沒有"""
    key = rom_key(word["s"])
    cands = by_hanji.get(word["h"], [])
    if not word["romTrusted"]:
        # 康軒（台羅已正規化）：音節比漢字多表示 pdf 抽不出罕用字（例如 𠢕早 只剩「早」），改用台羅找辭典
        if key and len(re.split(r"-+", key)) > len(word["h"]):
            if by_key.get(key):
                return "glyph", by_key[key][0]
            return "missing", None
        if not key and cands:
            return "hanji", cands[0]
    for e in cands:
        if e["key"] == key:
            return "exact", e
    for alt in word["alt"]:
        for e in cands:
            if e["key"] == rom_key(alt):
                return "exact", e
    if by_key.get(key):
        return "rom", by_key[key][0]
    if cands or (word["h"], key) in other_reading:
        return "reading", cands[0] if cands else None
    return "none", None


LISTS = [
    *[{"id": f"quanhua-{n}", "publisher": "全華", "name": f"全華國中閩南語 第{c}冊", "book": n, "web": "quanhua"}
      for n, c in [(1, "一"), (2, "二"), (3, "三"), (4, "四")]],
    {"id": "kangxuan", "publisher": "康軒", "name": "康軒台語常用詞彙編", "web": "kangxuan"},
]

# 網站的詞表：依學習階段分組，新增出版社時在這裡加一筆，LISTS 的 web 對到這裡的 id
# unit：選單裡怎麼稱呼一個單位（lesson 課、group 組）
# unverified：詞表還沒校對完，選單名稱旁會標示（尚未校對）
WEB_STAGES = [{"id": "moe", "name": "教育部"}, {"id": "es", "name": "國小"}, {"id": "jh", "name": "國中"}]
WEB_LISTS = [
    {"id": "moe700", "stage": "moe", "publisher": "教育部", "name": "臺灣台語推薦用字700字表", "unit": "group"},
    {"id": "kangxuan", "stage": "es", "publisher": "康軒", "name": "康軒版", "unverified": True},
    {"id": "quanhua", "stage": "jh", "publisher": "全華", "name": "全華版", "unverified": True},
]

CATEGORY_TEXT = OrderedDict([
    ("exact", "漢字、台羅都對得上"),
    ("rom", "台羅相同、用字不同"),
    ("hanji", "以漢字對到（康軒，採用辭典台羅）"),
    ("glyph", "漢字缺字、以台羅對到（康軒，採用辭典漢字）"),
    ("reading", "辭典有此詞但讀音不同"),
    ("none", "辭典沒有"),
    ("missing", "漢字缺字且辭典沒有（康軒）"),
])
HAS_AUDIO = {"exact", "rom", "hanji", "glyph"}
STATUS_TEXT = {"review": "需審核", "suggest": "斷詞建議", "auto": "自動修正", "manual": "人工確認"}


def main():
    by_hanji, by_key, other_reading, lexicon, proper, dict_ids, entry_by_id = load_dictionary()
    manual = load_manual()
    (OUT / "lists").mkdir(parents=True, exist_ok=True)

    quanhua_files = {int(cn_number(re.search(r"第(.)冊", p.name).group(1))): p for p in SRC.glob("全華*.docx")}
    kangxuan_pdf = next(SRC.glob("*康軒*.pdf"))

    report = ["# 課本詞表音檔覆蓋率報告", "",
              "由 `scripts/build_textbook_lists.py` 產生。「可用音檔」＝前四類，其餘需要自己錄音。", ""]
    summary = [["詞表", "詞數", *CATEGORY_TEXT.values(), "可用音檔"], ["---"] * (len(CATEGORY_TEXT) + 3)]
    recordings = OrderedDict()
    detail = []
    rom_review = []  # 康軒台羅修正紀錄
    web_words = defaultdict(list)

    for meta in LISTS:
        if meta["publisher"] == "全華":
            words = parse_quanhua(quanhua_files[meta["book"]], meta["book"])
        else:
            words = parse_kangxuan(kangxuan_pdf)
        counts = {k: 0 for k in CATEGORY_TEXT}
        out = []
        for w in words:
            if not w["romTrusted"]:
                w["sourceRom"] = w["s"]
                w["sourceHanji"] = w["h"]
                w["s"], w["romStatus"], w["romNote"], w["romCands"] = normalize_kangxuan(w["h"], w["s"], lexicon)
                w["alt"] = [normalize_kangxuan(w["h"], a, lexicon)[0] for a in w["alt"]]
                if w.get("place") and w["s"] and "--" not in w["s"]:
                    # 地名是一個詞：「馬來西亞 má lâi se a」→ Má-lâi-se-a
                    w["s"] = "-".join(re.split(r"[\s\-]+", w["s"].strip()))
                w["s"] = capitalize_proper(w["h"], w["s"], proper, w.get("place"))
                w["alt"] = [capitalize_proper(w["h"], a, proper, w.get("place")) for a in w["alt"]]
                fix = manual.get((str(w["book"]), w["lessonName"], w["h"]))
                if fix is not None:
                    w["s"] = nfc(fix.get("確認台羅") or "") or w["s"]
                    w["h"] = (fix.get("確認漢字") or "").strip() or w["h"]
                    w["romStatus"], w["romNote"], w["romCands"] = "manual", (fix.get("備註") or "").strip(), []
            cat, e = match(w, by_hanji, by_key, other_reading)
            counts[cat] += 1
            item = {k: w[k] for k in ("book", "lesson", "lessonName", "topic", "h", "s", "alt", "gloss", "example")}
            item["match"] = cat
            if cat in HAS_AUDIO:
                item["a"] = e["a"]
                item["dictId"] = e["id"]
                if not w["romTrusted"]:
                    item["s"] = e["s"]
                    if cat == "hanji":
                        w["romNote"] = f"pdf 沒有台羅，暫用辭典的 {e['s']}"
                    elif w["romStatus"] not in ("auto", "manual"):
                        # 辭典有完全相同的詞目，以辭典寫法為準
                        w["romStatus"], w["romNote"], w["romCands"] = "auto", "辭典詞目", []
                if cat == "glyph":
                    item["sourceHanji"] = w["h"]
                    item["h"] = e["h"]
            else:
                rom = w["s"]
                fname = audio_name(rom) if rom else ""
                item["a"] = None
                item["rec"] = fname
                if e:
                    item["dictId"] = e["id"]
                    item["dictRom"] = e["s"]
                key = fname or f"?{w['h']}"
                rec = recordings.setdefault(key, {
                    "檔名": f"{fname}.mp3" if fname else "",
                    "漢字": w["h"], "台羅": rom,
                    "原因": CATEGORY_TEXT[cat] + (f"（辭典讀 {e['s']}）" if cat == "reading" and e else ""),
                    "台羅待確認": "是：" + w["romNote"] if w.get("romStatus") == "review" else "",
                    "出現於": [],
                })
                rec["出現於"].append(f"{meta['name']} 第{w['book']}冊{w['lessonName']}" if meta["publisher"] == "康軒"
                                    else f"{meta['name']} {w['lessonName']}")
            if not w["romTrusted"]:
                item.update(sourceRom=w["sourceRom"], romStatus=w["romStatus"])
                if w["romNote"]:
                    item["romNote"] = w["romNote"]
                if w["romCands"]:
                    item["romCands"] = w["romCands"]
                rom_review.append({
                    "狀態": STATUS_TEXT[w["romStatus"]],
                    "冊": w["book"], "課": w["lessonName"], "主題": w["topic"], "漢字": w["sourceHanji"],
                    "辭典漢字": item["h"] if item["h"] != w["sourceHanji"] else "",
                    "pdf 台羅（已修亂碼）": w["sourceRom"], "修正後台羅": item["s"],
                    "其他候選": "／".join(w["romCands"]), "說明": w["romNote"],
                    "辭典": CATEGORY_TEXT[cat],
                })
            out.append(item)
            if cat not in HAS_AUDIO:
                detail.append((meta["name"], w, cat, e))

        n = len(out)
        ok = sum(counts[k] for k in HAS_AUDIO)
        summary.append([meta["name"], str(n), *[str(counts[k]) for k in CATEGORY_TEXT],
                        f"{ok}（{ok / n:.0%}）" if n else "0"])
        lessons = sorted({(w["book"], w["lesson"]) for w in out})
        (OUT / "lists" / f"{meta['id']}.json").write_text(json.dumps({
            "id": meta["id"], "name": meta["name"], "publisher": meta["publisher"],
            "lessons": len(lessons), "words": out,
        }, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"{meta['name']}: {n} 詞，{len(lessons)} 課，可用音檔 {ok}")
        web_words[meta["web"]].extend(out)

    report += ["## 總覽", ""] + ["| " + " | ".join(r) + " |" for r in summary]
    rom_tally = Counter(r["狀態"] for r in rom_review)
    report += ["", "## 康軒台羅修正", "",
               "康軒的台羅每個音節都用空白隔開、不寫連字符，pdf 又把 i̍、e̍ 的調號弄丟。"
               "腳本用辭典詞目、又唸作、俗唸作與例句（逐詞對齊）建立詞庫，把每個詞切成詞庫裡的詞，照詞庫補連字符與第 8 調。", "",
               *[f"- **{k}**：{rom_tally[k]}" for k in ("自動修正", "斷詞建議", "需審核", "人工確認")], "",
               "- 自動修正：整個詞在辭典或例句出現過，照辭典寫法。",
               "- 斷詞建議：辭典與例句沒有整個詞，依詞庫切分，或把連續 2～3 個單音節推測為一個詞。",
               "- 需審核：有多種切法、詞庫查不到某個音節，或台羅與漢字字數對不上。",
               "", "審核方式：打開 `康軒台羅待審核.csv`，需要改的在「確認台羅」（或「確認漢字」）填正確寫法，"
               f"建議正確的留空即可；存成 `{MANUAL_CSV.relative_to(ROOT)}` 後重跑腳本。列在該檔的詞都視為已審核。"]
    report += ["", "## 類別說明", "",
               "- **漢字、台羅都對得上**：直接用辭典音檔。",
               "- **台羅相同、用字不同**：課本用字跟辭典不同（例如異用字），讀音一樣，可以用辭典音檔。",
               "- **以漢字對到**：康軒 pdf 的台羅抽取後有亂碼，改用漢字比對，台羅改採辭典寫法；建議抽查。",
               "- **辭典有此詞但讀音不同**：課本採用的讀音跟辭典主音讀不同（例如另一種腔口），辭典音檔不能用。",
               "- **漢字缺字、以台羅對到**：pdf 抽不出罕用字（例如 𠢕早 只剩「早」），用台羅找回辭典的詞目與漢字。",
               "- **辭典沒有**：多為片語、句子或辭典未收的詞。",
               "- **漢字缺字且辭典沒有**：pdf 漢字不完整，清單裡的漢字需要對照紙本補上。",
               "", f"## 需要錄音的詞（{len(recordings)} 個不同讀音）", "",
               "完整清單見 `待錄音清單.csv`，同一個讀音只列一次。", "",
               f"錄好的檔案放在 `{REC_DIR}/`，檔名照清單的「檔名」欄（數字調、ASCII，例如 `tsa2-pang1-tshia1.mp3`）。",
               "「台羅待確認」標「是」的列來自康軒 pdf，台羅已自動修正亂碼，錄音前請對照紙本；台羅改了，檔名也要跟著改。", ""]
    by_list = defaultdict(list)
    for name, w, cat, e in detail:
        by_list[name].append(f"- {w['h']} {w['s']}　{CATEGORY_TEXT[cat]}" + (f"（辭典：{e['h']} {e['s']}）" if e else ""))
    for name, rows in by_list.items():
        report += [f"### {name}（{len(rows)}）", ""] + rows + [""]
    (OUT / "覆蓋率報告.md").write_text("\n".join(report), encoding="utf-8")

    with open(OUT / "待錄音清單.csv", "w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["檔名", "漢字", "台羅", "原因", "台羅待確認", "出現於"])
        for rec in recordings.values():
            writer.writerow([rec["檔名"], rec["漢字"], rec["台羅"], rec["原因"], rec["台羅待確認"], "；".join(rec["出現於"])])
    review_cols = ["狀態", "冊", "課", "主題", "漢字", "辭典漢字", "pdf 台羅（已修亂碼）", "修正後台羅", "其他候選", "說明", "辭典"]
    order = {"需審核": 0, "斷詞建議": 1, "自動修正": 2, "人工確認": 3}
    rom_review.sort(key=lambda r: (order[r["狀態"]], r["冊"]))
    with open(OUT / "康軒台羅修正.csv", "w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=review_cols)
        writer.writeheader()
        writer.writerows(rom_review)
    # 待審核：只列需審核與斷詞建議，附空白欄位給人填
    todo_cols = ["狀態", "冊", "課", "主題", "漢字", "pdf 台羅（已修亂碼）", "修正後台羅", "其他候選", "說明",
                 "確認台羅", "確認漢字", "備註"]
    with open(OUT / "康軒台羅待審核.csv", "w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=todo_cols, extrasaction="ignore")
        writer.writeheader()
        for r in rom_review:
            if r["狀態"] in ("需審核", "斷詞建議"):
                writer.writerow(dict(r, 確認台羅="", 確認漢字="", 備註=""))
    web_words["moe700"] = load_moe700(dict_ids, by_hanji, entry_by_id)
    export_web(web_words)
    tally = Counter(r["狀態"] for r in rom_review)
    print("康軒台羅：" + "，".join(f"{k} {tally[k]}" for k in order))
    print(f"待錄音：{len(recordings)} 個；輸出在 {OUT.relative_to(ROOT)}")


# ---------- 網站詞表 ----------

def web_item(w, overrides, exceptions):
    """轉成練習頁的題目格式（同 tone-syllables.js）；沒有音檔或拆不出音節的回傳 None。
    雙音節、無輕聲的詞另外算前字變調（sd、rule），供「選音值」使用，人工檢查結果沿用 sandhi_overrides.csv，
    變調例外詞（sandhi_exceptions.csv）前字讀本調並帶 ex。"""
    if not w.get("a") or not w["s"] or re.search(r"[，。,.!?]", w["h"] + w["s"]):
        return None

    def parts_of(rom):
        syls = [strip_light(x) for x in rom_tokens(rom)[0]]
        parts = [parse_syllable(nfc(x)) for x in syls]
        return None if not parts or any(p is None for p in parts) else parts

    p = parts_of(w["s"])
    if not p:
        return None
    item = {"s": w["s"], "h": w["h"], "a": w["a"], "p": p, "k": f"{w['book']}-{w['lesson']}"}
    if w.get("dictId") and not re.fullmatch(r"\d+\(\d+\)", str(w["a"])):
        item["d"] = w["dictId"]  # 音檔不是辭典的（自己補錄），另外記辭典詞目 id
    alts = [x for x in (parts_of(a) for a in w.get("alt", [])) if x]
    if alts:
        item["pa"] = alts
    if len(p) == 2 and " " not in w["s"] and "--" not in w["s"] and p[1][2] in CITATION_TONES:
        (_, final1, tone1, _), (_, final2, _, _) = p
        rule = (a_sandhi_of if final2 == "a" and w["h"].endswith("仔") else sandhi_of)(tone1, final1)
        action, pitch, _ = overrides.get(w["a"], (None, None, ""))
        if rule and w["a"] in exceptions:
            apply_exception(item, exceptions[w["a"]], tone1, rule)
        elif rule and action != "排除":
            item.update(sd=pitch if action == "修改" else rule[0], rule=rule[1])
            if rule[1].startswith("仔前"):
                item["ia"] = 1
    return item


MOE700_JSON = ROOT / "data" / "taigi700" / "moe700.json"
# 欠缺音檔的清單，處理方式擇一填寫後重跑：
# 「音檔」欄：補錄的檔名（例如 custom/7，放在 static.kiantiong.com/sutiau/）
# 「取代」欄：辭典詞目網址（https://sutian.moe.edu.tw/zh-hant/su/<id>/），改用該詞目的漢字、台羅與音檔
MOE700_MISSING_CSV = ROOT / "data" / "taigi700" / "補錄音檔.csv"
MOE700_BOOK, MOE700_GROUP = 100, 25  # 依官方編號每 100 號一段、每 25 號一組


def check_moe700_audio(x, h, readings, by_hanji, audio_entry):
    """核對辭典音檔的讀音。不符時改用辭典裡同漢字、同讀音的音檔；辭典也沒有就回傳 None（要補錄）。
    回傳 (音檔, 說明)。"""
    a = x.get("audioId")
    keys = [rom_key(r) for r in readings]
    if not a:
        return a, ""
    if str(a).startswith("custom/"):
        # 補錄的是一般讀法；辭典有完全同漢字、同讀音（含輕聲）的音檔時以辭典為準，例如 遐的 hia--ê
        for cand in by_hanji.get(h, []):
            if cand["key"] == keys[0]:
                return cand["a"], f"補錄音檔 {a} 改用辭典 {cand['h']} {cand['s']} 的 {cand['a']}"
        return a, ""
    e = audio_entry.get(a)
    if e and e["key"] in keys:
        return a, ""
    # 主要讀法優先
    for k in keys:
        for cand in by_hanji.get(h, []):
            if cand["key"] == k:
                return cand["a"], f"音檔 {a} 是 {e['h']} {e['s']}，改用辭典 {cand['h']} {cand['s']} 的 {cand['a']}" if e else f"改用 {cand['a']}"
    return None, f"原音檔 {a} 是辭典的 {e['h']} {e['s']}，讀音不符" if e else f"原音檔 {a} 不在辭典"


def load_moe700_missing():
    if not MOE700_MISSING_CSV.exists():
        return {}
    with open(MOE700_MISSING_CSV, encoding="utf-8-sig") as f:
        return {int(r["編號"]): r for r in csv.DictReader(f) if r.get("編號")}


def load_moe700(dict_ids, by_hanji, entry_by_id):
    """臺灣台語推薦用字 700 字詞（data/taigi700/）。括號是可省略的部分：省略後的當主要讀法，
    完整的與 read2 的又音都算對。辭典音檔的讀音不符時照辭典修正；沒有音檔的列進補錄清單，補上前先不收。"""
    audio_entry = {e["a"]: e for es in by_hanji.values() for e in es}
    filled = load_moe700_missing()
    words, missing, fixes = [], [], []
    for x in json.loads(MOE700_JSON.read_text(encoding="utf-8")):
        no = x["no"]
        book = (no - 1) // MOE700_BOOK + 1
        group = (no - 1) % MOE700_BOOK // MOE700_GROUP + 1
        lo = (book - 1) * MOE700_BOOK + (group - 1) * MOE700_GROUP + 1
        readings = []
        for r in x["read"] + x.get("read2", []):
            for v in (drop_optional(r), nfc(re.sub(r"[()（）]", "", r))):
                v = nfc(v)
                if v and v not in readings:
                    readings.append(v)
        h = drop_optional(x["word"])
        row = filled.get(no, {})
        m = re.search(r"/su/(\d+)", row.get("取代") or "")
        replaced = entry_by_id.get(int(m.group(1))) if m else None
        if m and not replaced:
            print(f"700 字表：{no} {x['word']} 的取代詞目 {m.group(1)} 不在辭典，略過")
        if replaced and replaced["a"]:
            # 用指定的辭典詞目取代原條目（例如 微 → 稀微）
            fixes.append(f"{no} {x['word']} {readings[0]}：取代為 {replaced['h']} {replaced['s']}（{replaced['a']}）")
            missing.append(dict(row, 編號=no))
            words.append({
                "book": book, "bookName": f"{(book - 1) * MOE700_BOOK + 1}～{book * MOE700_BOOK}",
                "lesson": group, "lessonName": f"{lo}～{lo + MOE700_GROUP - 1}", "topic": "",
                "h": replaced["h"], "s": replaced["s"], "alt": [], "a": replaced["a"],
                "dictId": int(m.group(1)), "no": no,
            })
            continue
        audio, note = check_moe700_audio(x, h, readings, by_hanji, audio_entry)
        if audio and note:
            fixes.append(f"{no} {x['word']} {readings[0]}：{note}")
        if not audio:
            recorded = (row.get("音檔") or "").strip()
            missing.append({"編號": no, "漢字": x["word"], "台羅": "／".join(x["read"]),
                            "又音": "／".join(x.get("read2", [])), "華語": x.get("mean", ""),
                            "原因": note or "沒有音檔", "音檔": recorded, "取代": (row.get("取代") or "").strip()})
            if not recorded:
                continue
            audio = recorded
        words.append({
            "book": book, "bookName": f"{(book - 1) * MOE700_BOOK + 1}～{book * MOE700_BOOK}",
            "lesson": group, "lessonName": f"{lo}～{lo + MOE700_GROUP - 1}", "topic": "",
            "h": h, "s": readings[0], "alt": readings[1:], "a": audio,
            "dictId": dict_ids.get((h, rom_key(readings[0]))), "no": no,
        })
    # 每組的主題：第一個字～最後一個字
    by_group = defaultdict(list)
    for w in words:
        by_group[(w["book"], w["lesson"])].append(w)
    for ws in by_group.values():
        for w in ws:
            w["topic"] = f"{ws[0]['h']}～{ws[-1]['h']}"
    with open(MOE700_MISSING_CSV, "w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=["編號", "漢字", "台羅", "又音", "華語", "原因", "音檔", "取代"],
                                extrasaction="ignore")
        writer.writeheader()
        writer.writerows(missing)
    for line in fixes:
        print("700 字表音檔修正：", line)
    todo = sum(1 for m in missing if not m.get("音檔") and not m.get("取代"))
    print(f"700 字表：{len(words)} 詞有音檔（共 700），待補錄 {todo} → {MOE700_MISSING_CSV.relative_to(ROOT)}")
    return words


def export_web(web_words):
    """輸出 website/data/lists/：index.js（各詞表的冊、課與題數）與每個詞表一個檔。只收有音檔的詞。"""
    WEB_OUT.mkdir(parents=True, exist_ok=True)
    overrides = load_sandhi_overrides()
    exceptions = load_sandhi_exceptions()
    index = {"stages": WEB_STAGES, "lists": []}
    for meta in WEB_LISTS:
        items, seen = [], set()
        lessons = OrderedDict()
        for w in web_words.get(meta["id"], []):
            item = web_item(w, overrides, exceptions)
            # 同一個音檔可能對到同一個詞的不同寫法（例如 遐的 hia--ê、hia ê），台羅不同就都留著
            if not item or (item["k"], item["a"], item["s"]) in seen:
                continue
            seen.add((item["k"], item["a"], item["s"]))
            items.append(item)
            lesson = lessons.setdefault((w["book"], w["lesson"]), {
                "k": item["k"], "name": w["lessonName"], "topic": w["topic"],
                "n": {"single": 0, "word": 0, "phrase": 0, "pair": 0}})
            n = len(item["p"])
            kind = lesson["n"]
            if n == 1:
                kind["single"] += 1
            if 2 <= n <= 4 and " " not in item["s"]:
                kind["word"] += 1
            if 2 <= n <= 6:
                kind["phrase"] += 1
            if "sd" in item:
                kind["pair"] += 1
        books = OrderedDict()
        for (book, _), lesson in lessons.items():
            books.setdefault(book, {"book": book, "lessons": []})["lessons"].append(lesson)
        for w in web_words.get(meta["id"], []):
            if w.get("bookName") and w["book"] in books:
                books[w["book"]]["name"] = w["bookName"]
        index["lists"].append(dict(meta, books=list(books.values()), total=len(items)))
        body = json.dumps(items, ensure_ascii=False, separators=(",", ":"))
        (WEB_OUT / f"{meta['id']}.js").write_text(
            "// 由 scripts/build_textbook_lists.py 產生，請勿手動修改\n"
            "window.WORD_LISTS = window.WORD_LISTS || {};\n"
            f"window.WORD_LISTS[{json.dumps(meta['id'])}] = {body};\n", encoding="utf-8")
        print(f"網站詞表 {meta['name']}：{len(items)} 詞，{len(lessons)} 課")
    (WEB_OUT / "index.js").write_text(
        "// 由 scripts/build_textbook_lists.py 產生，請勿手動修改\n"
        f"window.WORD_LIST_INDEX = {json.dumps(index, ensure_ascii=False, separators=(',', ':'))};\n",
        encoding="utf-8")


if __name__ == "__main__":
    main()
