"""Captions that follow the voice: an .srt file and a styled .ass (word highlight) that is burned into the video."""
from __future__ import annotations

PUNCT = ('.', ',', ';', ':', '!', '?', '…')


def chunk_words(words: list, max_words: int = 8, max_chars: int = 64) -> list:
    """words: [(text, start, end)] -> list of blocks (lists of words), split at punctuation when possible."""
    blocks, cur, chars = [], [], 0
    for w in words:
        cur.append(w)
        chars += len(w[0]) + 1
        hard = w[0].endswith(('.', '!', '?', '…'))
        soft = w[0].endswith((',', ';', ':')) and len(cur) >= 4
        if hard or soft or len(cur) >= max_words or chars >= max_chars:
            blocks.append(cur)
            cur, chars = [], 0
    if cur:
        if blocks and len(cur) <= 2 and len(blocks[-1]) + len(cur) <= max_words + 2:
            blocks[-1].extend(cur)
        else:
            blocks.append(cur)
    return blocks


def build_blocks(sentences: list) -> list:
    """sentences: [{'words': [(w, s, e)]}] with absolute times -> [{'start','end','words'}]."""
    out = []
    for s in sentences:
        for blk in chunk_words(s['words']):
            out.append({'start': blk[0][1], 'end': blk[-1][2], 'words': blk})
    # a caption stays up until just before the next one, never overlapping it
    for a, b in zip(out, out[1:]):
        limit = b['start'] - 0.02
        if limit > a['end']:
            a['end'] = min(a['end'] + 0.25, limit)
    return out


def _srt_time(t: float) -> str:
    ms = int(round(t * 1000))
    return f'{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}'


def to_srt(blocks: list) -> str:
    lines = []
    for i, b in enumerate(blocks, 1):
        text = ' '.join(w[0] for w in b['words'])
        lines += [str(i), f"{_srt_time(b['start'])} --> {_srt_time(max(b['end'], b['start'] + 0.3))}", text, '']
    return '\n'.join(lines)


def _ass_time(t: float) -> str:
    cs = int(round(t * 100))
    return f'{cs // 360000}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}'


def to_ass(blocks: list, *, width: int, height: int, form: str, lower_thirds: list = (), font: str = 'Inter',
           margin_v: int | None = None, boxed: bool = True, size: int | None = None) -> str:
    phone = form == 'phone'
    size = size or (50 if phone else 48)
    margin_v = margin_v if margin_v is not None else (60 if phone else 64)
    margin_lr = 90 if phone else 260
    lt_size = 40 if phone else 32
    header = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {width}
PlayResY: {height}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Box,{font},{size},&HFF000000,&HFF000000,&HB0140A06,&HB0140A06,-1,0,0,0,100,100,0,0,3,16,0,2,{margin_lr},{margin_lr},{margin_v},1
Style: Cap,{font},{size},&H00F0D067,&H00FFFFFF,{'&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,2' if boxed else '&H00200E06,&H80000000,-1,0,0,0,100,100,0,0,1,6,3'},2,{margin_lr},{margin_lr},{margin_v},1
Style: LT,{font},{lt_size},&H00FFFFFF,&H00FFFFFF,&H307A5026,&H307A5026,-1,0,0,0,100,100,0,0,3,16,0,7,{70 if phone else 80},60,{90 if phone else 56},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    rows = []
    for b in blocks:
        parts = []
        for w, s, e in b['words']:
            parts.append(f'{{\\kf{max(1, int(round((e - s) * 100)))}}}{w.replace("{", "(").replace("}", ")")}')
        plain = ' '.join(w[0] for w in b['words']).replace('{', '(').replace('}', ')')
        span = f"{_ass_time(b['start'])},{_ass_time(max(b['end'], b['start'] + 0.3))}"
        # layer 0 draws only the dark box (its text is transparent); layer 1 draws the highlighted words on top
        if boxed:
            rows.append(f"Dialogue: 0,{span},Box,,0,0,0,,{{\\fad(120,120)}}{plain}")
        rows.append(f"Dialogue: 1,{span},Cap,,0,0,0,,{{\\fad(120,120)}}{' '.join(parts)}")
    for start, end, number, title in lower_thirds:
        rows.append(f"Dialogue: 0,{_ass_time(start)},{_ass_time(end)},LT,,0,0,0,,{{\\fad(350,350)}}{number:02d}   {title}")
    return header + '\n'.join(rows) + '\n'
