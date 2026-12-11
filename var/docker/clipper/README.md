# Local clipping worker

Turns videos of the Postiz media library into captioned vertical clips on your own computer, in place of the hosted media service (RunPod), Deepgram, Oxylabs and R2. Setup for users is in [SELF-HOST.md](../../../SELF-HOST.md).

- **RunPod protocol** for the `ingest` and `clip` jobs of `libraries/nestjs-libraries/src/upload/clipping.processor.interface.ts`: `POST /v2/{endpoint}/run` with `{ "input": job }` answers `{ id, status: "IN_QUEUE" }`, and `GET /v2/{endpoint}/status/{id}` answers `IN_QUEUE`, `IN_PROGRESS`, `COMPLETED` with the result in `output`, or `FAILED`. The `/v2` prefix is optional and the job's `type` decides what runs. A failure of the job itself is a `COMPLETED` job with `status: "failed"` and a `failure` block. Jobs live in memory: an id from before a restart answers `FAILED`, so the app submits the job again.
- **Ingest** reads sources with `via: "direct"` only. It stores the audio (mono Opus, 16 kHz) and cuts a window (`start_seconds`, `end_seconds`, reported back in `source.trim`) into a faststart MP4, scaled down to `max_height`.
- **Clip** renders each cut at `frame.width` x `frame.height`: `blur` puts the whole picture over a blurred copy of itself, `crop` fills the frame around `focus_x`/`focus_y`. Caption words are grouped into short lines and burned in from an ASS file, the spoken word in `highlight_color`. A thumbnail is taken from the rendered clip.
- **`POST /transcribe`** with `{ "url" }` answers the transcript in the shape the app stores Deepgram's in (`ClippingTranscript`), using faster-whisper with word timestamps. A request waits up to 20 seconds and answers `202` while the transcription runs; asking again joins it, and a transcription nobody has asked about for 5 minutes stops.
- **Files** are named by `local:///<path inside the upload directory>` URLs, which `LocalStorage` hands out where cloud storage hands out presigned URLs. Anything that resolves outside `UPLOAD_DIRECTORY`, symbolic links included, is refused, and outputs replace their file only once complete.

| Variable | Default | |
|---|---|---|
| `UPLOAD_DIRECTORY` | `/uploads` | The media volume of the app |
| `PORT` | `8000` | |
| `WORKER_CONCURRENCY` | `1` | Jobs at a time; ffmpeg uses every core already |
| `WHISPER_MODEL` | `small` | Build argument: the model is downloaded into the image |
| `WHISPER_BEAM_SIZE` | `1` | 5 is a little more accurate and about twice as slow |
| `WHISPER_COMPUTE_TYPE` / `WHISPER_CPU_THREADS` | `int8` / all cores | |
| `CLIPPER_API_KEY` | empty | When set, every route but `/health` needs it as a bearer token (the app sends `RUNPOD_API_KEY`) |

```sh
docker build -t postiz-clipper var/docker/clipper
docker run --rm postiz-clipper python -m unittest
# a video of the upload directory through a running worker: audio, transcript, window, clip
docker compose exec clipper python tests/e2e.py 2026/12/11/video.mp4 --start 5 --end 35
```

For a backend running outside Docker, start the worker on the same directory with `docker run -p 127.0.0.1:18000:8000 -v "$UPLOAD_DIRECTORY:/uploads" postiz-clipper` and set `RUNPOD_API_URL=http://localhost:18000/v2` and `LOCAL_CLIPPER_URL=http://localhost:18000`.
