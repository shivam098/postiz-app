import re
import unittest

from clipper.captions import (
    ass_color,
    build_ass,
    clean,
    lines_of,
    style_of,
    timestamp,
    words_between,
)


def words(*items):
    return [{'text': text, 'start': start, 'end': end} for text, start, end in items]


def dialogue(ass):
    """(start, end, text) of every event."""
    events = []
    for line in ass.splitlines():
        if line.startswith('Dialogue:'):
            parts = line.split(',', 9)
            events.append((parts[1], parts[2], parts[9]))
    return events


def seconds(value):
    hours, minutes, rest = value.split(':')
    return int(hours) * 3600 + int(minutes) * 60 + float(rest)


class LinesTest(unittest.TestCase):
    def texts(self, lines):
        return [' '.join(word['text'] for word in line) for line in lines]

    def test_breaks_on_words_and_characters(self):
        spoken = words(
            ('one', 0, 0.2), ('two', 0.2, 0.4), ('three', 0.4, 0.6), ('four', 0.6, 0.8),
            ('five', 0.8, 1.0), ('extraordinary', 1.0, 1.5), ('words', 1.5, 1.7),
        )
        self.assertEqual(
            self.texts(lines_of(spoken, 4, 18)),
            ['one two three four', 'five extraordinary', 'words'],
        )

    def test_breaks_on_a_pause_and_a_sentence_end(self):
        spoken = words(
            ('Hello', 0, 0.3), ('there.', 0.3, 0.6), ('Next', 0.7, 0.9), ('line', 2.0, 2.2),
        )
        self.assertEqual(self.texts(lines_of(spoken, 4, 18)), ['Hello there.', 'Next', 'line'])

    def test_a_long_word_still_gets_a_line(self):
        spoken = words(('Pneumonoultramicroscopic', 0, 1), ('yes', 1, 1.2))
        self.assertEqual(self.texts(lines_of(spoken, 4, 18)), ['Pneumonoultramicroscopic', 'yes'])


class WordsBetweenTest(unittest.TestCase):
    def test_moves_the_words_to_the_clip_timeline(self):
        spoken = words(('before', 1, 2), ('inside', 10.5, 11), ('edge', 19.8, 20.5), ('after', 21, 22))
        self.assertEqual(
            words_between(spoken, 10, 20),
            [
                {'text': 'inside', 'start': 0.5, 'end': 1.0},
                {'text': 'edge', 'start': 9.8, 'end': 10.0},
            ],
        )

    def test_drops_empty_words(self):
        self.assertEqual(words_between(words(('  ', 0, 1)), 0, 5), [])


class AssTest(unittest.TestCase):
    def test_highlights_every_spoken_word_in_turn(self):
        ass = build_ass(
            words(('Hello', 0.5, 0.9), ('world', 1.0, 1.4)), {}, 1080, 1920, 10
        )
        self.assertIn('PlayResX: 1080', ass)
        self.assertIn('PlayResY: 1920', ass)
        self.assertIn('Style: Caption,Montserrat,', ass)
        events = dialogue(ass)
        self.assertEqual(
            events,
            [
                ('0:00:00.50', '0:00:01.00', '{\\c&H00E6FF&}Hello{\\r} world'),
                ('0:00:01.00', '0:00:01.80', 'Hello {\\c&H00E6FF&}world{\\r}'),
            ],
        )

    def test_plain_lines_without_a_highlight(self):
        ass = build_ass(
            words(('Hello', 0.5, 0.9), ('world.', 1.0, 1.4), ('Bye', 1.5, 1.8)),
            {'highlight_color': None, 'uppercase': True, 'position': 'top'},
            1080,
            1920,
            1.9,
        )
        self.assertEqual(
            dialogue(ass),
            [('0:00:00.50', '0:00:01.50', 'HELLO WORLD.'), ('0:00:01.50', '0:00:01.90', 'BYE')],
        )
        # top centre
        self.assertRegex(ass, r'Style: Caption,[^\n]*,8,\d+,\d+,\d+,1\n')

    def test_lines_never_overlap(self):
        spoken = words(*[(f'w{index}', index * 0.3, index * 0.3 + 0.25) for index in range(40)])
        events = dialogue(build_ass(spoken, {}, 1080, 1920, 12))
        for (_, end, _), (start, _, _) in zip(events, events[1:]):
            self.assertLessEqual(seconds(end), seconds(start))

    def test_text_cannot_inject_tags(self):
        ass = build_ass(words(('{\\fs200}big\\N', 0, 1)), {'highlight_color': None}, 1080, 1920, 2)
        text = dialogue(ass)[0][2]
        self.assertNotIn('{', text)
        self.assertNotIn('\\', text)

    def test_style_falls_back_on_bad_values(self):
        style = style_of(
            {'font': '', 'position': 'left', 'max_words': 0, 'max_chars': 'x', 'unknown': 1}
        )
        self.assertEqual(style['font'], 'Montserrat')
        self.assertEqual(style['position'], 'bottom')
        self.assertEqual(style['max_words'], 4)
        self.assertEqual(style['max_chars'], 18)
        self.assertNotIn('unknown', style)
        self.assertIsNone(style_of({'highlight_color': None})['highlight_color'])


class FormatTest(unittest.TestCase):
    def test_colours_and_times(self):
        self.assertEqual(ass_color('#FFE600'), '&H00E6FF&')
        self.assertEqual(ass_color('#12ab9C'), '&H9CAB12&')
        self.assertIsNone(ass_color('yellow'))
        self.assertIsNone(ass_color(None))
        self.assertEqual(timestamp(3723.456), '1:02:03.46')
        self.assertEqual(timestamp(-1), '0:00:00.00')
        self.assertEqual(clean(' a \n b {c} '), 'a b \uff5bc\uff5d')
        self.assertTrue(re.match(r'^\d:\d{2}:\d{2}\.\d{2}$', timestamp(59.999)))


if __name__ == '__main__':
    unittest.main()
