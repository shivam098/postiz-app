"""Local clipping worker for Postiz.

Speaks the RunPod Serverless protocol for the ingest and clip jobs of the media
service (POST /v2/{endpoint}/run, GET /v2/{endpoint}/status/{id}) and transcribes
with faster-whisper (POST /transcribe). Files are exchanged through the upload
directory it shares with the app, named by local:/// URLs.
"""
