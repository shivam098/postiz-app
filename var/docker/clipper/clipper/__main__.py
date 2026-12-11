import logging
import os
import signal
import sys

from .jobs import Jobs
from .server import make_server
from .transcribe import Transcriptions, Whisper


def main():
    logging.basicConfig(
        level=os.environ.get('LOG_LEVEL', 'INFO').upper(),
        format='%(asctime)s %(levelname)s %(name)s %(message)s',
    )
    jobs = Jobs(concurrency=int(os.environ.get('WORKER_CONCURRENCY') or 1))
    transcriptions = Transcriptions(
        Whisper(
            os.environ.get('WHISPER_MODEL') or 'small',
            compute_type=os.environ.get('WHISPER_COMPUTE_TYPE') or 'int8',
            cpu_threads=int(os.environ.get('WHISPER_CPU_THREADS') or os.cpu_count() or 4),
            # greedy decoding transcribes about twice as fast as a beam of 5
            beam_size=int(os.environ.get('WHISPER_BEAM_SIZE') or 1),
        )
    )
    port = int(os.environ.get('PORT') or 8000)
    server = make_server(jobs, transcriptions, port, os.environ.get('CLIPPER_API_KEY') or None)
    # PID 1 in a container ignores SIGTERM unless it is handled
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    logging.getLogger('clipper').info('Listening on port %s', port)
    server.serve_forever()


if __name__ == '__main__':
    main()
