"""Speech to text with faster-whisper, answered in the shape the app stores a
Deepgram transcription in.

A transcription can outlast the request that asked for it, so requests only
wait a few seconds (202 while it runs) and asking again for the same file
joins the transcription that is running. A finished one is kept for a while
for the retry that comes after a timeout; a failed one is dropped, so asking
again starts over. One that nobody has asked about for a few minutes (the
clipping failed or was given up) stops, so it does not hold up the next."""

import logging
import os
import threading
import time
from concurrent.futures import ThreadPoolExecutor

log = logging.getLogger('clipper.transcribe')


class Abandoned(Exception):
    pass


class Whisper:
    """The model is loaded on the first transcription and kept."""

    def __init__(self, model, compute_type='int8', cpu_threads=0, beam_size=1):
        self._name = model
        self._compute_type = compute_type
        self._cpu_threads = cpu_threads
        self._beam_size = beam_size
        self._model = None

    def _load(self):
        if self._model is None:
            from faster_whisper import WhisperModel

            log.info('Loading the %s speech model', self._name)
            self._model = WhisperModel(
                self._name,
                device='cpu',
                compute_type=self._compute_type,
                cpu_threads=self._cpu_threads,
            )
        return self._model

    def __call__(self, path, abandoned=lambda: False):
        segments, info = self._load().transcribe(
            path,
            beam_size=self._beam_size,
            word_timestamps=True,
            # silence is skipped instead of being heard as words
            vad_filter=True,
        )
        transcript = {
            'version': 1,
            'language': info.language or 'en',
            'origin': 'transcribed',
            'word_level': True,
            'segments': [],
            'words': [],
        }
        # the segments are transcribed one by one as they are read
        for segment in segments:
            if abandoned():
                raise Abandoned('Nobody is waiting for this transcription any more')
            text = segment.text.strip()
            if not text:
                continue
            transcript['segments'].append(
                {'start': round(segment.start, 3), 'end': round(segment.end, 3), 'text': text}
            )
            for word in segment.words or []:
                if word.word.strip():
                    transcript['words'].append(
                        {
                            'text': word.word.strip(),
                            'start': round(word.start, 3),
                            'end': round(word.end, 3),
                        }
                    )
        return transcript


class _Transcription:
    def __init__(self):
        self.done = threading.Event()
        self.result = None
        self.error = None
        self.abandoned = False
        self.finished_at = None
        self.asked_at = time.monotonic()


class Transcriptions:
    def __init__(self, transcribe, hold_seconds=20, keep_seconds=3600, abandon_seconds=300):
        self._transcribe = transcribe
        self._hold_seconds = hold_seconds
        self._keep_seconds = keep_seconds
        self._abandon_seconds = abandon_seconds
        self._lock = threading.Lock()
        self._running = {}
        # one model, so one transcription at a time
        self._executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix='transcribe')

    def _run(self, path, transcription):
        started = time.monotonic()

        def abandoned():
            return time.monotonic() - transcription.asked_at > self._abandon_seconds

        try:
            transcription.result = self._transcribe(path, abandoned)
            log.info(
                'Transcribed %s in %.1fs', os.path.basename(path), time.monotonic() - started
            )
        except Abandoned as err:
            log.info('Stopped transcribing %s: %s', os.path.basename(path), err)
            transcription.abandoned = True
            transcription.error = str(err)
        except Exception as err:  # reported to the caller, who can ask again
            log.exception('Could not transcribe %s', os.path.basename(path))
            transcription.error = f'{type(err).__name__}: {err}'
        finally:
            transcription.finished_at = time.monotonic()
            transcription.done.set()

    def _expire(self):
        now = time.monotonic()
        for key, transcription in list(self._running.items()):
            if transcription.finished_at and now - transcription.finished_at > self._keep_seconds:
                del self._running[key]

    def request(self, path):
        """(HTTP status, body): 200 with the transcript, 202 while it runs, or
        500 with the error of a transcription that failed."""
        stat = os.stat(path)
        # a file written again under the same name is transcribed again
        key = (path, stat.st_size, stat.st_mtime_ns)
        with self._lock:
            self._expire()
            transcription = self._running.get(key)
            if transcription is None or transcription.abandoned:
                transcription = _Transcription()
                self._running[key] = transcription
                self._executor.submit(self._run, path, transcription)
            transcription.asked_at = time.monotonic()

        if not transcription.done.wait(self._hold_seconds):
            return 202, {'status': 'transcribing'}

        if transcription.error:
            with self._lock:
                if self._running.get(key) is transcription:
                    del self._running[key]
            return 500, {'error': transcription.error}

        return 200, transcription.result
