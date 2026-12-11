# Local clipping worker for Postiz: ffmpeg cuts and captions the clips,
# faster-whisper transcribes. It shares the upload volume with the app and
# publishes no port. See SELF-HOST.md
FROM python:3.12-slim-trixie

# Montserrat for the captions, Noto for the scripts it does not cover
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg fonts-montserrat fonts-noto-core \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# The speech model is part of the image, so nothing is downloaded at run time.
# Another size (tiny, base, small, medium) is picked with --build-arg
ARG WHISPER_MODEL=small
ENV HF_HOME=/opt/models WHISPER_MODEL=${WHISPER_MODEL}
RUN python -c "import os; from faster_whisper.utils import download_model; download_model(os.environ['WHISPER_MODEL'])"

ENV HF_HUB_OFFLINE=1 PYTHONUNBUFFERED=1 UPLOAD_DIRECTORY=/uploads PORT=8000
COPY clipper ./clipper
# python -m unittest, and tests/e2e.py against the running worker
COPY tests ./tests

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
    CMD python -c "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:%s/health' % os.environ['PORT'], timeout=4)"
CMD ["python", "-m", "clipper"]
