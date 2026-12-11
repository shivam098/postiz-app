"""ffmpeg and ffprobe, always as argument lists, killed when the job runs out
of time."""

import json
import os
import subprocess
import time
from typing import NamedTuple

from .failure import Failure

FFMPEG = os.environ.get('FFMPEG_BIN', 'ffmpeg')
FFPROBE = os.environ.get('FFPROBE_BIN', 'ffprobe')


class Deadline:
    def __init__(self, seconds):
        self._at = time.monotonic() + seconds

    def left(self):
        left = self._at - time.monotonic()
        if left <= 0:
            raise Failure('TIMEOUT', 'The job ran out of time', retryable=True)
        return left


class Probe(NamedTuple):
    duration: float
    has_video: bool
    has_audio: bool
    # after the rotation of the file is applied
    width: int
    height: int
    fps: float


def tail(stderr):
    return (stderr or b'')[-4096:].decode('utf-8', 'replace') or None


def run(args, deadline):
    command = [FFMPEG, '-y', '-nostdin', '-hide_banner', '-loglevel', 'error', *args]
    try:
        completed = subprocess.run(
            command,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            timeout=deadline.left(),
        )
    except subprocess.TimeoutExpired as err:
        raise Failure(
            'TIMEOUT', 'ffmpeg ran out of time', retryable=True, stderr_tail=tail(err.stderr)
        ) from None

    if completed.returncode != 0:
        raise Failure(
            'ENCODE_FAILED',
            f'ffmpeg exited with status {completed.returncode}',
            stderr_tail=tail(completed.stderr),
        )


def _rate(value):
    try:
        numerator, denominator = (value or '0/0').split('/')
        return float(numerator) / float(denominator) if float(denominator) else 0.0
    except ValueError:
        return 0.0


def _rotation(stream):
    for data in stream.get('side_data_list') or []:
        if 'rotation' in data:
            return int(float(data['rotation']))
    return int(float((stream.get('tags') or {}).get('rotate') or 0))


def probe(path, deadline):
    try:
        completed = subprocess.run(
            [FFPROBE, '-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', path],
            capture_output=True,
            timeout=min(120, deadline.left()),
        )
    except subprocess.TimeoutExpired:
        raise Failure('PROBE_FAILED', 'ffprobe ran out of time') from None

    if completed.returncode != 0:
        raise Failure(
            'PROBE_FAILED', 'ffprobe could not read the file', stderr_tail=tail(completed.stderr)
        )

    data = json.loads(completed.stdout or b'{}')
    streams = data.get('streams') or []
    # a cover picture is a video stream too, and never the one to cut
    video = next(
        (
            stream
            for stream in streams
            if stream.get('codec_type') == 'video'
            and not (stream.get('disposition') or {}).get('attached_pic')
        ),
        None,
    )
    audio = next((stream for stream in streams if stream.get('codec_type') == 'audio'), None)

    duration = float((data.get('format') or {}).get('duration') or 0) or float(
        (video or audio or {}).get('duration') or 0
    )
    if duration <= 0:
        raise Failure('PROBE_FAILED', 'The file has no duration')

    width, height = int((video or {}).get('width') or 0), int((video or {}).get('height') or 0)
    if video and abs(_rotation(video)) % 180 == 90:
        width, height = height, width

    return Probe(
        duration=duration,
        has_video=video is not None,
        has_audio=audio is not None,
        width=width,
        height=height,
        fps=_rate((video or {}).get('avg_frame_rate')),
    )
