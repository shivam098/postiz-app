import json
import os
import threading
import time
import unittest
import urllib.error
import urllib.request

from clipper.jobs import Jobs
from clipper.server import make_server

from .helpers import scratch_directory


class FakeTranscriptions:
    def __init__(self):
        self.paths = []

    def request(self, path):
        self.paths.append(path)
        return 200, {'version': 1, 'language': 'en', 'words': [], 'segments': []}


class ServerTest(unittest.TestCase):
    api_key = None

    def setUp(self):
        self.root = scratch_directory(self)
        os.environ['UPLOAD_DIRECTORY'] = self.root
        self.addCleanup(os.environ.pop, 'UPLOAD_DIRECTORY', None)
        self.transcriptions = FakeTranscriptions()
        self.jobs = Jobs(lambda job: {'version': 1, 'status': 'completed', 'reference': job['reference']})
        server = make_server(self.jobs, self.transcriptions, 0, self.api_key, host='127.0.0.1')
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        self.base = f'http://127.0.0.1:{server.server_address[1]}'

    def call(self, method, path, body=None, raw=None, token=None):
        data = raw if raw is not None else json.dumps(body).encode() if body is not None else None
        request = urllib.request.Request(self.base + path, data=data, method=method)
        request.add_header('Content-Type', 'application/json')
        if token:
            request.add_header('Authorization', f'Bearer {token}')
        try:
            with urllib.request.urlopen(request, timeout=5) as response:
                return response.status, json.loads(response.read())
        except urllib.error.HTTPError as err:
            return err.code, json.loads(err.read())


class RunPodProtocolTest(ServerTest):
    def test_run_and_status_like_runpod(self):
        for prefix in ('/v2', ''):
            code, submitted = self.call('POST', f'{prefix}/ingest/run', {'input': {'reference': 'r1'}})
            self.assertEqual((code, submitted['status']), (200, 'IN_QUEUE'))
            for _ in range(100):
                code, status = self.call('GET', f'{prefix}/ingest/status/{submitted["id"]}')
                if status['status'] == 'COMPLETED':
                    break
                time.sleep(0.01)
            self.assertEqual(code, 200)
            self.assertEqual(status['output'], {'version': 1, 'status': 'completed', 'reference': 'r1'})

    def test_bad_requests(self):
        self.assertEqual(self.call('GET', '/health'), (200, {'status': 'ok'}))
        self.assertEqual(self.call('POST', '/v2/clip/run', {'job': {}})[0], 400)
        self.assertEqual(self.call('POST', '/v2/clip/run', raw=b'{not json')[0], 400)
        self.assertEqual(self.call('GET', '/v2/clip/status/unknown')[0], 200)
        self.assertEqual(self.call('GET', '/nothing')[0], 404)

    def test_transcribes_files_of_the_upload_directory_only(self):
        with open(os.path.join(self.root, 'audio.ogg'), 'wb') as file:
            file.write(b'audio')

        code, body = self.call('POST', '/transcribe', {'url': 'local:///audio.ogg'})
        self.assertEqual((code, body['language']), (200, 'en'))
        self.assertEqual(self.transcriptions.paths, [os.path.join(self.root, 'audio.ogg')])

        self.assertEqual(self.call('POST', '/transcribe', {'url': 'local:///missing.ogg'})[0], 404)
        self.assertEqual(self.call('POST', '/transcribe', {'url': 'local:///../etc/passwd'})[0], 400)
        self.assertEqual(self.call('POST', '/transcribe', {'url': 'https://example.com/a.ogg'})[0], 400)
        self.assertEqual(len(self.transcriptions.paths), 1)


class ApiKeyTest(ServerTest):
    api_key = 'secret-key'

    def test_every_route_but_health_needs_the_key(self):
        self.assertEqual(self.call('GET', '/health')[0], 200)
        self.assertEqual(self.call('POST', '/v2/clip/run', {'input': {'reference': 'r'}})[0], 401)
        self.assertEqual(
            self.call('POST', '/v2/clip/run', {'input': {'reference': 'r'}}, token='wrong')[0], 401
        )
        self.assertEqual(self.call('GET', '/v2/clip/status/x', token='wrong')[0], 401)
        self.assertEqual(
            self.call('POST', '/v2/clip/run', {'input': {'reference': 'r'}}, token='secret-key')[0],
            200,
        )


if __name__ == '__main__':
    unittest.main()
