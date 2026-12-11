import os
import threading
import time
import unittest
from concurrent.futures import ThreadPoolExecutor

from clipper.transcribe import Abandoned, Transcriptions

from .helpers import scratch_directory


class TranscriptionsTest(unittest.TestCase):
    def setUp(self):
        self.path = os.path.join(scratch_directory(self), 'audio.ogg')
        with open(self.path, 'wb') as file:
            file.write(b'audio')
        self.calls = []
        self.broken = False
        self.release = threading.Event()

    def transcribe(self, path, abandoned):
        self.calls.append(path)
        self.release.wait(5)
        if self.broken:
            raise RuntimeError('model crashed')
        return {'version': 1, 'words': [], 'segments': [], 'language': 'en'}

    def test_requests_join_the_running_transcription(self):
        transcriptions = Transcriptions(self.transcribe, hold_seconds=0.05)
        self.assertEqual(transcriptions.request(self.path), (202, {'status': 'transcribing'}))

        with ThreadPoolExecutor(2) as pool:
            waiting = [pool.submit(transcriptions.request, self.path) for _ in range(2)]
            self.release.set()
            answers = [future.result() for future in waiting]

        self.assertTrue(all(code in (200, 202) for code, _ in answers))
        codes = [transcriptions.request(self.path)[0] for _ in range(3)]
        self.assertEqual(codes[-1], 200)
        self.assertEqual(self.calls, [self.path])

    def test_a_failure_is_reported_once_and_not_kept(self):
        self.broken = True
        self.release.set()
        transcriptions = Transcriptions(self.transcribe, hold_seconds=2)
        code, body = transcriptions.request(self.path)
        self.assertEqual(code, 500)
        self.assertIn('model crashed', body['error'])

        self.broken = False
        self.assertEqual(transcriptions.request(self.path)[0], 200)
        self.assertEqual(len(self.calls), 2)

    def test_stops_when_nobody_asks_any_more(self):
        stopped = threading.Event()

        def transcribe(path, abandoned):
            self.calls.append(path)
            while not abandoned():
                time.sleep(0.01)
            stopped.set()
            raise Abandoned('nobody waits')

        transcriptions = Transcriptions(transcribe, hold_seconds=0.01, abandon_seconds=0.1)
        self.assertEqual(transcriptions.request(self.path)[0], 202)
        self.assertTrue(stopped.wait(5))
        time.sleep(0.05)

        # asking again later starts over instead of answering the abandoned one
        self.assertEqual(transcriptions.request(self.path)[0], 202)
        self.assertEqual(len(self.calls), 2)

    def test_a_rewritten_file_is_transcribed_again(self):
        self.release.set()
        transcriptions = Transcriptions(self.transcribe, hold_seconds=2)
        self.assertEqual(transcriptions.request(self.path)[0], 200)
        with open(self.path, 'wb') as file:
            file.write(b'other audio')
        self.assertEqual(transcriptions.request(self.path)[0], 200)
        self.assertEqual(len(self.calls), 2)


if __name__ == '__main__':
    unittest.main()
