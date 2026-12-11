"""Word-timed captions as an ASS subtitle file for ffmpeg's ass filter.

Words are grouped into short lines (at most max_words words and max_chars
characters, and always broken on a pause or at the end of a sentence). With a
highlight colour every word gets an event of its own in which it is coloured,
so the spoken word lights up; without one, every line is a single event."""

import re

DEFAULT_STYLE = {
    'font': 'Montserrat',
    'highlight_color': '#FFE600',
    'position': 'bottom',
    'max_words': 4,
    'max_chars': 18,
    'uppercase': False,
}
# a pause this long starts a new line
PAUSE_SECONDS = 0.8
# how long a line stays up after its last word, unless the next one starts
HOLD_SECONDS = 0.4
SENTENCE_END = ('.', '!', '?', '…', '。', '！', '？', '؟', '।')
COLOR = re.compile(r'^#([0-9a-fA-F]{6})$')


def style_of(style):
    merged = dict(DEFAULT_STYLE)
    for key, value in (style or {}).items():
        if key in DEFAULT_STYLE and (value is not None or key == 'highlight_color'):
            merged[key] = value
    if merged['position'] not in ('top', 'middle', 'bottom'):
        merged['position'] = DEFAULT_STYLE['position']
    for key in ('max_words', 'max_chars'):
        if isinstance(merged[key], bool) or not isinstance(merged[key], int) or merged[key] < 1:
            merged[key] = DEFAULT_STYLE[key]
    if not isinstance(merged['font'], str) or not merged['font'].strip():
        merged['font'] = DEFAULT_STYLE['font']
    return merged


def clean(text):
    """Transcript text can never become ASS override tags or line breaks."""
    text = str(text).replace('\\', '\uff3c').replace('{', '\uff5b').replace('}', '\uff5d')
    return ' '.join(text.split())


def words_between(words, start, end):
    """The words spoken inside [start, end], on the clip's own timeline."""
    clip = []
    for word in words:
        text = clean(word['text'])
        if not text or word['end'] <= start or word['start'] >= end:
            continue
        word_start = max(0.0, word['start'] - start)
        word_end = min(end - start, max(word['end'] - start, word_start + 0.05))
        clip.append({'text': text, 'start': word_start, 'end': word_end})
    return sorted(clip, key=lambda word: word['start'])


def lines_of(words, max_words, max_chars):
    lines, line = [], []
    for word in words:
        if line:
            previous = line[-1]
            length = len(' '.join(item['text'] for item in line)) + 1 + len(word['text'])
            if (
                len(line) >= max_words
                or length > max_chars
                or word['start'] - previous['end'] > PAUSE_SECONDS
                or previous['text'].endswith(SENTENCE_END)
            ):
                lines.append(line)
                line = []
        line.append(word)
    if line:
        lines.append(line)
    return lines


def timestamp(seconds):
    centiseconds = max(0, int(round(seconds * 100)))
    hours, rest = divmod(centiseconds, 360000)
    minutes, rest = divmod(rest, 6000)
    return f'{hours}:{minutes:02d}:{rest // 100:02d}.{rest % 100:02d}'


def ass_color(hex_color):
    """#RRGGBB as the &HBBGGRR& of an ASS override, None when it is not a colour."""
    match = COLOR.match(hex_color or '')
    if not match:
        return None
    red, green, blue = match.group(1)[0:2], match.group(1)[2:4], match.group(1)[4:6]
    return f'&H{(blue + green + red).upper()}&'


def build_ass(words, style, width, height, duration):
    """The ASS file of the captions of one clip; words are on its timeline."""
    style = style_of(style)
    highlight = ass_color(style['highlight_color'])
    size = round(height * 0.041)
    alignment, margin = {
        'top': (8, round(height * 0.15)),
        'middle': (5, 0),
        # above the buttons and the caption the platforms lay over the bottom
        'bottom': (2, round(height * 0.22)),
    }[style['position']]

    def text_of(line, active=None):
        parts = []
        for index, word in enumerate(line):
            text = clean(word['text'])
            text = text.upper() if style['uppercase'] else text
            parts.append(f'{{\\c{highlight}}}{text}{{\\r}}' if index == active else text)
        return ' '.join(parts)

    events = []
    lines = lines_of(words, style['max_words'], style['max_chars'])
    for number, line in enumerate(lines):
        next_start = lines[number + 1][0]['start'] if number + 1 < len(lines) else duration
        # never on screen together with the next line
        line_end = min(line[-1]['end'] + HOLD_SECONDS, next_start, duration)
        if not highlight:
            if line_end > line[0]['start']:
                events.append((line[0]['start'], line_end, text_of(line)))
            continue
        for index, word in enumerate(line):
            event_end = line[index + 1]['start'] if index + 1 < len(line) else line_end
            if event_end > word['start']:
                events.append((word['start'], event_end, text_of(line, index)))

    font = clean(style['font']).replace(',', ' ')
    header = '\n'.join(
        [
            '[Script Info]',
            'ScriptType: v4.00+',
            f'PlayResX: {width}',
            f'PlayResY: {height}',
            'WrapStyle: 0',
            'ScaledBorderAndShadow: yes',
            'YCbCr Matrix: TV.709',
            '',
            '[V4+ Styles]',
            'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, '
            'BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, '
            'BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
            f'Style: Caption,{font},{size},&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,'
            f'-1,0,0,0,100,100,0,0,1,{max(2, round(size * 0.08))},{max(1, round(size * 0.04))},'
            f'{alignment},{round(width * 0.06)},{round(width * 0.06)},{margin},1',
            '',
            '[Events]',
            'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
        ]
    )
    dialogue = [
        f'Dialogue: 0,{timestamp(start)},{timestamp(end)},Caption,,0,0,0,,{text}'
        for start, end, text in events
    ]
    return header + '\n' + '\n'.join(dialogue) + '\n'
