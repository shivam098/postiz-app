"""ffmpeg end to end: the ingest and clip jobs on a generated video."""

import os
import shutil
import unittest

from clipper.clip import clip
from clipper.ingest import ingest
from clipper.media import Deadline

from .helpers import ffprobe, gray_frame, make_video, scratch_directory, stream, top_level_atoms


@unittest.skipUnless(shutil.which('ffmpeg'), 'needs ffmpeg')
class MediaTest(unittest.TestCase):
    def setUp(self):
        self.root = scratch_directory(self)
        os.environ['UPLOAD_DIRECTORY'] = self.root
        self.addCleanup(os.environ.pop, 'UPLOAD_DIRECTORY', None)
        os.makedirs(os.path.join(self.root, '2026', '12', '11'))
        self.source = os.path.join(self.root, '2026', '12', '11', 'talk.mp4')
        make_video(self.source, 8)

    def path(self, key):
        return os.path.join(self.root, key)

    def ingest(self, **job):
        return ingest(
            {
                'version': 1,
                'type': 'ingest',
                'reference': 'clipping-1',
                'source': {'url': 'local:///2026/12/11/talk.mp4', 'via': 'direct'},
                **job,
            },
            Deadline(120),
        )

    def test_ingest_stores_the_audio_of_the_whole_video(self):
        result = self.ingest(audio={'url': 'local:///clipping-1-audio.ogg', 'unless_transcript': False})
        self.assertEqual(result['status'], 'completed', result)
        self.assertAlmostEqual(result['source']['duration_seconds'], 8, delta=0.1)
        self.assertIsNone(result['source']['trim'])
        self.assertIsNone(result['transcript'])
        self.assertIsNone(result['video'])
        self.assertEqual(result['audio']['bytes'], os.path.getsize(self.path('clipping-1-audio.ogg')))

        audio = stream(ffprobe(self.path('clipping-1-audio.ogg')), 'audio')
        self.assertEqual((audio['codec_name'], audio['channels']), ('opus', 1))

    def test_ingest_cuts_a_window(self):
        result = self.ingest(
            source={
                'url': 'local:///2026/12/11/talk.mp4',
                'via': 'direct',
                'max_height': 360,
                'start_seconds': 2,
                'end_seconds': 6,
            },
            video={'url': 'local:///clip-1-source.mp4'},
        )
        self.assertEqual(result['status'], 'completed', result)
        # whole seconds stay whole: the app stores the start as an integer
        self.assertEqual(result['source']['trim'], {'start_seconds': 2, 'end_seconds': 6})
        self.assertIsInstance(result['source']['trim']['start_seconds'], int)
        self.assertAlmostEqual(result['video']['duration_seconds'], 4, delta=0.1)

        info = ffprobe(self.path('clip-1-source.mp4'))
        self.assertEqual(stream(info, 'video')['height'], 360)
        self.assertIsNotNone(stream(info, 'audio'))
        atoms = top_level_atoms(self.path('clip-1-source.mp4'))
        self.assertLess(atoms.index('moov'), atoms.index('mdat'))

    def test_ingest_failures(self):
        silent = os.path.join(self.root, 'silent.mp4')
        make_video(silent, 2, audio=False)
        result = ingest(
            {
                'version': 1,
                'type': 'ingest',
                'reference': 'r',
                'source': {'url': 'local:///silent.mp4', 'via': 'direct'},
                'audio': {'url': 'local:///silent-audio.ogg'},
            },
            Deadline(60),
        )
        # no audio is not a failure: the app tells the customer
        self.assertEqual((result['status'], result['audio']), ('completed', None))

        cases = [
            ({'source': {'url': 'https://youtu.be/x', 'via': 'oxylabs'}}, 'INVALID_JOB', False),
            ({'source': {'url': 'local:///../x.mp4', 'via': 'direct'}}, 'SOURCE_HOST_NOT_ALLOWED', False),
            ({'source': {'url': 'local:///missing.mp4'}}, 'DOWNLOAD_FAILED', False),
            ({'limits': {'max_duration_seconds': 5}}, 'DURATION_TOO_LONG', False),
            ({'limits': {'max_input_bytes': 10}}, 'INPUT_TOO_LARGE', False),
            ({'audio': {'url': 'local:///../outside.ogg'}}, 'INVALID_JOB', False),
        ]
        for job, code, retryable in cases:
            with self.subTest(code=code):
                result = self.ingest(**{'audio': {'url': 'local:///a.ogg'}, **job})
                self.assertEqual(result['status'], 'failed')
                self.assertEqual(result['failure']['code'], code)
                self.assertEqual(result['failure']['retryable'], retryable)

        too_long = self.ingest(audio={'url': 'local:///a.ogg'}, limits={'max_duration_seconds': 5})
        # the real length is reported so the app can tell it
        self.assertAlmostEqual(too_long['source']['duration_seconds'], 8, delta=0.1)

    def clip(self, clips, fit='blur', captions=None):
        return clip(
            {
                'version': 1,
                'type': 'clip',
                'reference': 'clip-1',
                'source': {'url': 'local:///2026/12/11/talk.mp4'},
                'clips': clips,
                'frame': {'width': 1080, 'height': 1920, 'fit': fit},
                **({'captions': captions} if captions else {}),
            },
            Deadline(300),
        )

    def test_clip_renders_a_vertical_video_with_captions(self):
        words = [
            {'text': 'Captions', 'start': 2.2, 'end': 2.8},
            {'text': 'burned', 'start': 2.9, 'end': 3.4},
            {'text': 'in.', 'start': 3.5, 'end': 4.6},
        ]
        result = self.clip(
            [
                {
                    'reference': 'clip-1',
                    'start_seconds': 2,
                    'end_seconds': 5,
                    'output': {'url': 'local:///clip-1.mp4'},
                    'thumbnail': {'url': 'local:///clip-1.jpg', 'timestamp_seconds': 0},
                }
            ],
            captions={'words': words},
        )
        self.assertEqual(result['status'], 'completed', result)
        rendered = result['clips'][0]
        self.assertEqual(rendered['output']['bytes'], os.path.getsize(self.path('clip-1.mp4')))
        self.assertAlmostEqual(rendered['output']['duration_seconds'], 3, delta=0.1)
        self.assertEqual(rendered['thumbnail']['bytes'], os.path.getsize(self.path('clip-1.jpg')))
        with open(self.path('clip-1.jpg'), 'rb') as file:
            self.assertEqual(file.read(2), b'\xff\xd8')

        info = ffprobe(self.path('clip-1.mp4'))
        video, audio = stream(info, 'video'), stream(info, 'audio')
        self.assertEqual(
            (video['codec_name'], video['width'], video['height'], video['pix_fmt']),
            ('h264', 1080, 1920, 'yuv420p'),
        )
        self.assertEqual(audio['codec_name'], 'aac')
        atoms = top_level_atoms(self.path('clip-1.mp4'))
        self.assertLess(atoms.index('moov'), atoms.index('mdat'))

        # the same cut without captions differs where the captions are drawn
        plain = self.clip(
            [
                {
                    'reference': 'clip-2',
                    'start_seconds': 2,
                    'end_seconds': 5,
                    'output': {'url': 'local:///clip-2.mp4'},
                }
            ]
        )
        self.assertEqual(plain['status'], 'completed', plain)
        self.assertIsNone(plain['clips'][0]['thumbnail'])
        region = '1080:300:0:1350'
        with_captions = gray_frame(self.path('clip-1.mp4'), 1.0, region)
        without = gray_frame(self.path('clip-2.mp4'), 1.0, region)
        changed = sum(1 for a, b in zip(with_captions, without) if abs(a - b) > 40)
        self.assertGreater(changed, 2000)

    def test_crop_and_partial_results(self):
        result = self.clip(
            [
                {
                    'reference': 'good',
                    'start_seconds': 0,
                    'end_seconds': 2,
                    'output': {'url': 'local:///good.mp4'},
                },
                {
                    'reference': 'bad',
                    'start_seconds': 2,
                    'end_seconds': 4,
                    'output': {'url': 'local:///../bad.mp4'},
                },
            ],
            fit='crop',
        )
        self.assertEqual(result['status'], 'partial', result)
        good, bad = result['clips']
        self.assertEqual((good['reference'], good['status']), ('good', 'completed'))
        self.assertEqual((bad['reference'], bad['status']), ('bad', 'failed'))
        self.assertEqual(bad['failure']['code'], 'INVALID_JOB')
        video = stream(ffprobe(self.path('good.mp4')), 'video')
        self.assertEqual((video['width'], video['height']), (1080, 1920))

        failed = self.clip(
            [{'reference': 'bad', 'start_seconds': 9, 'end_seconds': 12, 'output': {'url': 'local:///x.mp4'}}]
        )
        self.assertEqual(failed['status'], 'failed')
        self.assertEqual(failed['failure']['code'], 'INVALID_JOB')


if __name__ == '__main__':
    unittest.main()
