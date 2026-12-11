"""Clip jobs: cuts of one source turned into vertical videos with burned-in
captions, each written as soon as it is rendered."""

import os
import re
import tempfile

from . import media
from .captions import build_ass, words_between
from .failure import Failure
from .files import output_file, resolve
from .ingest import source_path

MAX_CLIPS = 50
# the subtitles path goes into the filter graph unquoted
SAFE_PATH = re.compile(r'^[\w/.-]+$')


def _fraction(value, name, default=0.5):
    if value is None:
        return default
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 <= value <= 1:
        raise Failure('INVALID_JOB', f'{name} must be between 0 and 1')
    return float(value)


def _frame(frame):
    if not isinstance(frame, dict):
        raise Failure('INVALID_JOB', 'frame is required')
    width, height = frame.get('width'), frame.get('height')
    for name, value in (('frame.width', width), ('frame.height', height)):
        if isinstance(value, bool) or not isinstance(value, int) or not 16 <= value <= 4096:
            raise Failure('INVALID_JOB', f'{name} must be a whole number of pixels')
    if frame.get('fit') not in ('crop', 'blur'):
        raise Failure('INVALID_JOB', 'frame.fit must be "crop" or "blur"')
    return {
        # H.264 needs even sides
        'width': width // 2 * 2,
        'height': height // 2 * 2,
        'fit': frame['fit'],
        'focus_x': _fraction(frame.get('focus_x'), 'frame.focus_x'),
        'focus_y': _fraction(frame.get('focus_y'), 'frame.focus_y'),
    }


def _words(captions):
    if captions is None:
        return []
    words = captions.get('words') if isinstance(captions, dict) else None
    if not isinstance(words, list):
        raise Failure('INVALID_JOB', 'captions.words must be a list')
    for word in words:
        if (
            not isinstance(word, dict)
            or not isinstance(word.get('text'), str)
            or not all(
                isinstance(word.get(key), (int, float)) and not isinstance(word.get(key), bool)
                for key in ('start', 'end')
            )
        ):
            raise Failure('INVALID_JOB', 'Every caption word needs text, start and end')
    return words


def _picture(frame, focus_x, ass_path):
    """The filter graph from the source to the [v] of the vertical canvas."""
    width, height = frame['width'], frame['height']
    if frame['fit'] == 'crop':
        graph = (
            f'[0:V:0]scale={width}:{height}:force_original_aspect_ratio=increase,'
            f'crop={width}:{height}:(iw-ow)*{focus_x}:(ih-oh)*{frame["focus_y"]},setsar=1'
        )
    else:
        # the whole picture over a blurred, quarter resolution copy of itself
        small_width, small_height = width // 4 // 2 * 2, height // 4 // 2 * 2
        graph = (
            f'[0:V:0]split=2[background][picture];'
            f'[background]scale={small_width}:{small_height}:force_original_aspect_ratio=increase,'
            f'crop={small_width}:{small_height},boxblur=20:2,scale={width}:{height},setsar=1[blurred];'
            f'[picture]scale={width}:{height}:force_original_aspect_ratio=decrease:'
            f'force_divisible_by=2,setsar=1[fitted];'
            f'[blurred][fitted]overlay=(W-w)/2:(H-h)/2'
        )
    if ass_path:
        graph += f',ass=filename={ass_path}'
    return graph + ',format=yuv420p[v]'


def _thumbnail(clip, rendered, duration, deadline):
    """Taken from the rendered clip. A thumbnail that fails is reported as
    missing and never fails the clip."""
    thumbnail = clip.get('thumbnail')
    if not isinstance(thumbnail, dict):
        return None
    try:
        path = resolve(thumbnail.get('url'))
        at = thumbnail.get('timestamp_seconds') or 0
        at = min(max(0.0, float(at)), max(0.0, duration - 0.1))
        with output_file(path) as scratch:
            media.run(
                ['-ss', f'{at:.3f}', '-i', rendered, '-frames:v', '1', '-q:v', '3',
                 '-f', 'image2', '-c:v', 'mjpeg', scratch],
                deadline,
            )
        return {'bytes': os.path.getsize(path)}
    except (Failure, ValueError, TypeError, OSError):
        return None


def _render(path, info, clip, frame, words, style, max_seconds, deadline):
    if not isinstance(clip, dict) or not isinstance(clip.get('output'), dict):
        raise Failure('INVALID_JOB', 'Every clip needs an output')
    try:
        output = resolve(clip['output'].get('url'))
    except ValueError as err:
        raise Failure('INVALID_JOB', f'output.url: {err}') from None

    start, end = clip.get('start_seconds'), clip.get('end_seconds')
    if any(isinstance(value, bool) or not isinstance(value, (int, float)) for value in (start, end)):
        raise Failure('INVALID_JOB', 'start_seconds and end_seconds are required')
    start, end = max(0.0, float(start)), min(float(end), info.duration)
    if end - start < 0.1:
        raise Failure('INVALID_JOB', 'The clip ends before it starts')
    if max_seconds and end - start > max_seconds:
        raise Failure('INVALID_JOB', 'The clip is longer than limits.max_clip_seconds')

    focus_x = _fraction(clip.get('focus_x'), 'focus_x', frame['focus_x'])
    # source frame rates above 60 are capped, lower ones are kept
    fps = ['-fpsmax', '60']
    with tempfile.TemporaryDirectory(prefix='clipper-') as work:
        ass_path = None
        clip_words = words_between(words, start, end)
        if clip_words:
            ass_path = os.path.join(work, 'captions.ass')
            if not SAFE_PATH.match(ass_path):
                raise Failure('INTERNAL', 'The scratch directory has an unusable path', retryable=True)
            with open(ass_path, 'w', encoding='utf-8') as file:
                file.write(build_ass(clip_words, style, frame['width'], frame['height'], end - start))

        with output_file(output) as scratch:
            media.run(
                [
                    '-ss', f'{start:.3f}', '-t', f'{end - start:.3f}', '-i', path,
                    '-filter_complex', _picture(frame, focus_x, ass_path),
                    '-map', '[v]', '-map', '0:a:0?',
                    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-profile:v', 'high',
                    *fps,
                    '-c:a', 'aac', '-b:a', '128k', '-ar', '48000',
                    '-movflags', '+faststart',
                    '-f', 'mp4', scratch,
                ],
                deadline,
            )
            rendered = media.probe(scratch, deadline)
            thumbnail = _thumbnail(clip, scratch, rendered.duration, deadline)

    return {
        'reference': clip.get('reference'),
        'status': 'completed',
        'output': {'bytes': os.path.getsize(output), 'duration_seconds': rendered.duration},
        'thumbnail': thumbnail,
        'failure': None,
    }


def clip(job, deadline):
    reference = job.get('reference')
    clips = job.get('clips')
    try:
        if not isinstance(reference, str) or not isinstance(job.get('source'), dict):
            raise Failure('INVALID_JOB', 'reference and source are required')
        if not isinstance(clips, list) or not 1 <= len(clips) <= MAX_CLIPS:
            raise Failure('INVALID_JOB', f'clips must hold 1 to {MAX_CLIPS} clips')
        frame = _frame(job.get('frame'))
        words = _words(job.get('captions'))
        style = (job.get('captions') or {}).get('style')
        limits = job.get('limits') or {}
        max_seconds = limits.get('max_clip_seconds')
        max_bytes = limits.get('max_input_bytes')

        path = source_path(job['source'])
        if isinstance(max_bytes, (int, float)) and os.path.getsize(path) > max_bytes:
            raise Failure('INPUT_TOO_LARGE', 'The source is larger than limits.max_input_bytes')
        info = media.probe(path, deadline)
        if not info.has_video:
            raise Failure('UNSUPPORTED_INPUT', 'The source has no video')
    except (Failure, OSError) as err:
        failure = err if isinstance(err, Failure) else Failure('INTERNAL', str(err), retryable=True)
        return {
            'version': 1,
            'reference': reference,
            'status': 'failed',
            'clips': [],
            'failure': failure.as_dict(),
        }

    results = []
    out_of_time = None
    for item in clips:
        try:
            if out_of_time:
                raise out_of_time
            results.append(
                _render(path, info, item, frame, words, style, max_seconds, deadline)
            )
        except (Failure, OSError) as err:
            failure = err if isinstance(err, Failure) else Failure('INTERNAL', str(err), retryable=True)
            # the clips already written stay; the rest are worth another try
            if failure.code == 'TIMEOUT':
                out_of_time = failure
            results.append(
                {
                    'reference': item.get('reference') if isinstance(item, dict) else None,
                    'status': 'failed',
                    'output': None,
                    'thumbnail': None,
                    'failure': failure.as_dict(),
                }
            )

    completed = [result for result in results if result['status'] == 'completed']
    return {
        'version': 1,
        'reference': reference,
        'status': 'completed'
        if len(completed) == len(results)
        else 'partial'
        if completed
        else 'failed',
        'clips': results,
        'failure': None if completed else results[0]['failure'],
    }
