"""Runs a video of the upload directory through a running worker the way the
app does: its audio, the transcription of the audio, a window of the video,
and a captioned vertical clip cut from the window. Every answer is printed.

    docker compose exec clipper python tests/e2e.py 2026/12/11/talk.mp4 --start 5 --end 35

Writes e2e-audio.ogg, e2e-source.mp4, e2e-clip.mp4 and e2e-clip.jpg at the top
of the upload directory."""

import argparse
import json
import math
import os
import sys
import time
import urllib.error
import urllib.request

WINDOW_PADDING = 2


def call(base, path, body=None):
    request = urllib.request.Request(
        base + path,
        data=json.dumps(body).encode() if body is not None else None,
        method='POST' if body is not None else 'GET',
        headers={'Content-Type': 'application/json'},
    )
    if os.environ.get('CLIPPER_API_KEY'):
        request.add_header('Authorization', f'Bearer {os.environ["CLIPPER_API_KEY"]}')
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return response.status, json.loads(response.read())
    except urllib.error.HTTPError as err:
        return err.code, json.loads(err.read())


def run_job(base, endpoint, job):
    started = time.monotonic()
    _, submitted = call(base, f'/v2/{endpoint}/run', {'input': job})
    while True:
        time.sleep(2)
        _, answer = call(base, f'/v2/{endpoint}/status/{submitted["id"]}')
        if answer['status'] in ('COMPLETED', 'FAILED'):
            print(f'{endpoint} job {answer["status"]} in {time.monotonic() - started:.1f}s')
            print(json.dumps(answer.get('output') or answer, indent=2))
            return answer.get('output') or {}


def transcribe(base, url):
    started = time.monotonic()
    while True:
        code, answer = call(base, '/transcribe', {'url': url})
        if code != 202:
            print(f'transcription answered {code} in {time.monotonic() - started:.1f}s')
            return answer


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('source', help='path of the video inside the upload directory')
    parser.add_argument('--start', type=float, default=0)
    parser.add_argument('--end', type=float, default=30)
    parser.add_argument('--fit', choices=('blur', 'crop'), default='blur')
    parser.add_argument('--base', default=f'http://127.0.0.1:{os.environ.get("PORT", "8000")}')
    args = parser.parse_args()

    analysed = run_job(
        args.base,
        'ingest',
        {
            'version': 1,
            'type': 'ingest',
            'reference': 'e2e',
            'source': {'url': f'local:///{args.source}', 'via': 'direct'},
            'audio': {'url': 'local:///e2e-audio.ogg', 'unless_transcript': False},
            'limits': {'max_duration_seconds': 3 * 3600},
        },
    )
    if analysed.get('status') != 'completed' or not analysed.get('audio'):
        return 1
    duration = analysed['source']['duration_seconds']

    transcript = transcribe(args.base, 'local:///e2e-audio.ogg')
    if 'words' not in transcript:
        print(transcript)
        return 1
    print(
        f'language {transcript["language"]}, {len(transcript["segments"])} segments, '
        f'{len(transcript["words"])} words'
    )
    for segment in transcript['segments'][:5]:
        print(f'  [{segment["start"]:.1f} - {segment["end"]:.1f}] {segment["text"]}')

    end = min(args.end, duration)
    fetched = run_job(
        args.base,
        'ingest',
        {
            'version': 1,
            'type': 'ingest',
            'reference': 'e2e-window',
            'source': {
                'url': f'local:///{args.source}',
                'via': 'direct',
                'max_height': 1080 if args.fit == 'crop' else 720,
                'start_seconds': max(0, math.floor(args.start) - WINDOW_PADDING),
                'end_seconds': min(duration, math.ceil(end) + WINDOW_PADDING),
            },
            'video': {'url': 'local:///e2e-source.mp4'},
        },
    )
    if fetched.get('status') != 'completed':
        return 1
    trim = fetched['source']['trim']['start_seconds']

    words = [
        {'text': word['text'], 'start': word['start'] - trim, 'end': word['end'] - trim}
        for word in transcript['words']
        if word['end'] > args.start and word['start'] < end
    ]
    rendered = run_job(
        args.base,
        'clip',
        {
            'version': 1,
            'type': 'clip',
            'reference': 'e2e-clip',
            'source': {'url': 'local:///e2e-source.mp4'},
            'clips': [
                {
                    'reference': 'e2e-clip',
                    'start_seconds': args.start - trim,
                    'end_seconds': end - trim,
                    'output': {'url': 'local:///e2e-clip.mp4'},
                    'thumbnail': {'url': 'local:///e2e-clip.jpg', 'timestamp_seconds': 0},
                }
            ],
            'frame': {'width': 1080, 'height': 1920, 'fit': args.fit},
            **({'captions': {'words': words}} if words else {}),
        },
    )
    return 0 if rendered.get('status') == 'completed' else 1


if __name__ == '__main__':
    sys.exit(main())
