"""Ingest jobs: the audio of a video for its transcription, or a window of it
for the clips. This worker reads files of the upload directory only (via
"direct"); fetching from YouTube is the hosted media service's business."""

import os

from . import media
from .failure import Failure
from .files import output_file, resolve


def _number(value, name):
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value < 0:
        raise Failure('INVALID_JOB', f'{name} must be a positive number')
    return value


def _output_path(block, name):
    if block is None:
        return None
    if not isinstance(block, dict):
        raise Failure('INVALID_JOB', f'{name} must be an object')
    try:
        return resolve(block.get('url'))
    except ValueError as err:
        raise Failure('INVALID_JOB', f'{name}.url: {err}') from None


def source_path(source):
    try:
        path = resolve(source.get('url'))
    except ValueError as err:
        raise Failure('SOURCE_HOST_NOT_ALLOWED', f'source.url: {err}') from None

    if not os.path.isfile(path):
        raise Failure('DOWNLOAD_FAILED', 'The source is not a file of the upload directory')

    return path


def _extract_audio(path, window, audio, target, deadline):
    # mono Opus at 24 kbps is about 11 MB an hour, and 16 kHz is what the
    # speech model listens to
    bitrate = int(_number(audio.get('bitrate_kbps'), 'audio.bitrate_kbps') or 24)
    sample_rate = int(_number(audio.get('sample_rate'), 'audio.sample_rate') or 16000)
    media.run(
        [
            *window,
            '-i', path,
            '-map', '0:a:0', '-vn', '-sn', '-dn',
            '-ac', '1', '-ar', str(sample_rate),
            '-c:a', 'libopus', '-b:a', f'{bitrate}k', '-application', 'voip',
            '-f', 'ogg', target,
        ],
        deadline,
    )


def _extract_video(path, window, info, max_height, target, deadline):
    filters = ['setsar=1', 'format=yuv420p']
    # never upscale, and keep the sides even for H.264
    if max_height and info.height > max_height:
        filters.insert(0, f'scale=-2:{int(max_height) // 2 * 2}')
    media.run(
        [
            *window,
            '-i', path,
            '-map', '0:V:0', '-map', '0:a:0?',
            '-vf', ','.join(filters),
            # the clip job encodes it once more, so this copy stays close to lossless
            '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-profile:v', 'high',
            '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
            '-movflags', '+faststart',
            '-f', 'mp4', target,
        ],
        deadline,
    )


def ingest(job, deadline):
    result = {
        'version': 1,
        'reference': job.get('reference'),
        'status': 'failed',
        'source': None,
        'video': None,
        'audio': None,
        'transcript': None,
        'failure': None,
    }
    try:
        source = job.get('source')
        if not isinstance(job.get('reference'), str) or not isinstance(source, dict):
            raise Failure('INVALID_JOB', 'reference and source are required')

        via = source.get('via') or 'direct'
        if via != 'direct':
            raise Failure(
                'INVALID_JOB',
                f'This worker only reads files of the media library (via "direct"), not "{via}"',
            )

        video_path = _output_path(job.get('video'), 'video')
        audio_path = _output_path(job.get('audio'), 'audio')
        if not video_path and not audio_path and not job.get('transcript'):
            raise Failure('INVALID_JOB', 'At least one of video, audio and transcript is required')

        limits = job.get('limits') or {}
        max_bytes = _number(limits.get('max_input_bytes'), 'limits.max_input_bytes')
        max_duration = _number(limits.get('max_duration_seconds'), 'limits.max_duration_seconds')
        start = _number(source.get('start_seconds'), 'source.start_seconds')
        end = _number(source.get('end_seconds'), 'source.end_seconds')
        max_height = _number(source.get('max_height'), 'source.max_height')

        path = source_path(source)
        if max_bytes and os.path.getsize(path) > max_bytes:
            raise Failure('INPUT_TOO_LARGE', 'The source is larger than limits.max_input_bytes')

        info = media.probe(path, deadline)
        result['source'] = {
            'title': None,
            'description': None,
            'uploader': None,
            'thumbnail_url': None,
            'duration_seconds': info.duration,
            'trim': None,
        }
        if max_duration and info.duration > max_duration:
            raise Failure('DURATION_TOO_LONG', 'The source is longer than limits.max_duration_seconds')

        # a window is cut exactly, so it is reported as asked
        window = []
        if start is not None or end is not None:
            start = start or 0
            end = info.duration if end is None else min(end, info.duration)
            if end - start < 0.5:
                raise Failure('INVALID_JOB', 'The window ends before it starts')
            window = ['-ss', f'{start:.3f}', '-t', f'{end - start:.3f}']
            result['source']['trim'] = {'start_seconds': start, 'end_seconds': end}

        # a file has no captions of its own to fetch, so the audio is always
        # stored when it is asked for (transcript and unless_transcript change nothing)
        if audio_path and info.has_audio:
            with output_file(audio_path) as scratch:
                _extract_audio(path, window, job['audio'], scratch, deadline)
                written = media.probe(scratch, deadline)
            result['audio'] = {
                'bytes': os.path.getsize(audio_path),
                'duration_seconds': written.duration,
            }

        if video_path:
            if not info.has_video:
                raise Failure('UNSUPPORTED_INPUT', 'The source has no video')
            with output_file(video_path) as scratch:
                _extract_video(path, window, info, max_height, scratch, deadline)
                written = media.probe(scratch, deadline)
            result['video'] = {
                'bytes': os.path.getsize(video_path),
                'duration_seconds': written.duration,
            }

        result['status'] = 'completed'
    except Failure as failure:
        result['failure'] = failure.as_dict()
    except OSError as err:
        result['failure'] = Failure('INTERNAL', str(err), retryable=True).as_dict()

    return result
