"""The queue of RunPod Serverless: /run answers at once with a job id and the
job runs on a pool of threads; /status reports IN_QUEUE, IN_PROGRESS,
COMPLETED with the output, or FAILED with an error.

A job id carries the id of the process that made it. The queue lives in
memory, so after a restart an id of the previous process is answered FAILED,
which the caller treats like a crash and submits the job again; an id this
process never made is a 404, like RunPod's."""

import logging
import secrets
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor

from .clip import clip
from .failure import Failure
from .ingest import ingest
from .media import Deadline

log = logging.getLogger('clipper.jobs')

DEFAULT_TIMEOUT_SECONDS = 1200
MAX_TIMEOUT_SECONDS = 3 * 3600


def process(job):
    """Never raises for a bad job: the failure is the result."""
    if not isinstance(job, dict):
        return {
            'version': 1,
            'reference': None,
            'status': 'failed',
            'failure': Failure('INVALID_JOB', 'The input is not a job').as_dict(),
        }

    if job.get('version') != 1:
        failure = Failure('UNSUPPORTED_VERSION', f'Version {job.get("version")} is not supported')
    elif job.get('type') not in ('ingest', 'clip'):
        failure = Failure('INVALID_JOB', 'This worker runs ingest and clip jobs only')
    else:
        timeout = (job.get('limits') or {}).get('timeout_seconds') or DEFAULT_TIMEOUT_SECONDS
        if isinstance(timeout, bool) or not isinstance(timeout, (int, float)) or timeout <= 0:
            timeout = DEFAULT_TIMEOUT_SECONDS
        deadline = Deadline(min(timeout, MAX_TIMEOUT_SECONDS))
        return ingest(job, deadline) if job['type'] == 'ingest' else clip(job, deadline)

    return {
        'version': 1,
        'reference': job.get('reference'),
        'status': 'failed',
        'actions': [],
        'failure': failure.as_dict(),
    }


class _Job:
    def __init__(self):
        self.status = 'IN_QUEUE'
        self.output = None
        self.error = None
        self.finished_at = None


class Jobs:
    def __init__(self, run=process, concurrency=1, keep_seconds=3600):
        self._run_job = run
        self._keep_seconds = keep_seconds
        self._boot = secrets.token_hex(4)
        self._lock = threading.Lock()
        self._jobs = {}
        self._executor = ThreadPoolExecutor(max_workers=concurrency, thread_name_prefix='job')

    def _expire(self):
        now = time.monotonic()
        for job_id, job in list(self._jobs.items()):
            if job.finished_at and now - job.finished_at > self._keep_seconds:
                del self._jobs[job_id]

    def _execute(self, job_id, job, job_input):
        job.status = 'IN_PROGRESS'
        started = time.monotonic()
        try:
            job.output = self._run_job(job_input)
            job.status = 'COMPLETED'
            failure = (job.output or {}).get('failure') if isinstance(job.output, dict) else None
            log.info(
                '%s %s %s in %.1fs%s',
                (job_input or {}).get('type') if isinstance(job_input, dict) else None,
                job_id,
                (job.output or {}).get('status') if isinstance(job.output, dict) else None,
                time.monotonic() - started,
                f' ({failure["code"]}: {failure["message"]})' if failure else '',
            )
        except Exception as err:  # a bug: RunPod's FAILED
            log.exception('Job %s crashed', job_id)
            job.error = f'{type(err).__name__}: {err}'
            job.status = 'FAILED'
        finally:
            job.finished_at = time.monotonic()

    def submit(self, job_input):
        job_id = f'{uuid.uuid4()}-{self._boot}'
        job = _Job()
        with self._lock:
            self._expire()
            self._jobs[job_id] = job
        self._executor.submit(self._execute, job_id, job, job_input)
        return {'id': job_id, 'status': 'IN_QUEUE'}

    def status(self, job_id):
        """(HTTP status, body) of a /status request."""
        with self._lock:
            self._expire()
            job = self._jobs.get(job_id)

        if job is None:
            if not job_id.endswith(f'-{self._boot}'):
                return 200, {
                    'id': job_id,
                    'status': 'FAILED',
                    'error': 'The worker restarted before the job finished',
                }
            return 404, {'error': 'request does not exist'}

        body = {'id': job_id, 'status': job.status}
        if job.status == 'COMPLETED':
            body['output'] = job.output
        elif job.status == 'FAILED':
            body['error'] = job.error
        return 200, body
