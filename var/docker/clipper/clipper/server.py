"""The HTTP API: RunPod's /run and /status for the ingest and clip jobs (with
or without the /v2 prefix of RunPod's URLs), /transcribe and /health.

With CLIPPER_API_KEY set every route but /health asks for it as a bearer
token; the worker publishes no port, so the network is what keeps it private."""

import hmac
import json
import logging
import os
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from .files import resolve

log = logging.getLogger('clipper.server')

MAX_BODY_BYTES = 32 * 1024 * 1024
RUN = re.compile(r'^(?:/v2)?/(?P<endpoint>[\w-]+)/run$')
STATUS = re.compile(r'^(?:/v2)?/(?P<endpoint>[\w-]+)/status/(?P<id>[\w-]+)$')


def make_handler(jobs, transcriptions, api_key=None):
    class Handler(BaseHTTPRequestHandler):
        server_version = 'postiz-clipper'
        protocol_version = 'HTTP/1.1'

        def log_message(self, format, *args):
            log.debug('%s %s', self.address_string(), format % args)

        def _send(self, status, body):
            data = json.dumps(body).encode('utf-8')
            self.send_response(status)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def _authorized(self):
            if not api_key:
                return True
            given = self.headers.get('Authorization') or ''
            return hmac.compare_digest(given.encode('utf-8'), f'Bearer {api_key}'.encode('utf-8'))

        def _body(self):
            length = int(self.headers.get('Content-Length') or 0)
            if length <= 0 or length > MAX_BODY_BYTES:
                raise ValueError('The body is missing or too large')
            return json.loads(self.rfile.read(length))

        def _path(self):
            return self.path.split('?', 1)[0]

        def do_GET(self):
            path = self._path()
            if path == '/health':
                return self._send(200, {'status': 'ok'})
            if not self._authorized():
                return self._send(401, {'error': 'Unauthorized'})

            match = STATUS.match(path)
            if not match:
                return self._send(404, {'error': 'Not found'})
            return self._send(*jobs.status(match.group('id')))

        def do_POST(self):
            path = self._path()
            if not self._authorized():
                # the body is never read, so the connection can't be reused
                self.close_connection = True
                return self._send(401, {'error': 'Unauthorized'})

            try:
                body = self._body()
            except (ValueError, UnicodeDecodeError):
                self.close_connection = True
                return self._send(400, {'error': 'The body is not a JSON object'})

            if RUN.match(path):
                if not isinstance(body, dict) or 'input' not in body:
                    return self._send(400, {'error': 'The job goes in "input"'})
                return self._send(200, jobs.submit(body['input']))

            if path == '/transcribe':
                try:
                    file = resolve((body or {}).get('url') if isinstance(body, dict) else None)
                except ValueError as err:
                    return self._send(400, {'error': str(err)})
                if not os.path.isfile(file):
                    return self._send(404, {'error': 'The file is not in the upload directory'})
                return self._send(*transcriptions.request(file))

            return self._send(404, {'error': 'Not found'})

    return Handler


def make_server(jobs, transcriptions, port, api_key=None, host='0.0.0.0'):
    server = ThreadingHTTPServer((host, port), make_handler(jobs, transcriptions, api_key))
    server.daemon_threads = True
    return server
