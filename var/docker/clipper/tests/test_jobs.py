import threading
import time
import unittest

from clipper.jobs import Jobs, process


def wait_for(jobs, job_id, statuses=('COMPLETED', 'FAILED')):
    for _ in range(200):
        code, body = jobs.status(job_id)
        if body.get('status') in statuses:
            return code, body
        time.sleep(0.01)
    raise AssertionError(f'{job_id} never finished')


class JobsTest(unittest.TestCase):
    def test_runs_a_job_and_reports_its_output(self):
        release = threading.Event()

        def run(job):
            release.wait(5)
            return {'status': 'completed', 'reference': job['reference']}

        jobs = Jobs(run)
        submitted = jobs.submit({'reference': 'clip-1'})
        self.assertEqual(submitted['status'], 'IN_QUEUE')
        self.assertIn(jobs.status(submitted['id'])[1]['status'], ('IN_QUEUE', 'IN_PROGRESS'))

        release.set()
        code, body = wait_for(jobs, submitted['id'])
        self.assertEqual(code, 200)
        self.assertEqual(
            body,
            {
                'id': submitted['id'],
                'status': 'COMPLETED',
                'output': {'status': 'completed', 'reference': 'clip-1'},
            },
        )

    def test_a_crash_is_failed(self):
        def run(job):
            raise RuntimeError('boom')

        jobs = Jobs(run)
        code, body = wait_for(jobs, jobs.submit({})['id'])
        self.assertEqual((code, body['status']), (200, 'FAILED'))
        self.assertIn('boom', body['error'])

    def test_unknown_ids(self):
        jobs = Jobs(lambda job: {})
        job_id = jobs.submit({})['id']
        boot = job_id.rsplit('-', 1)[1]

        # never made by this process: like RunPod
        self.assertEqual(jobs.status(f'00000000-0000-0000-0000-000000000000-{boot}')[0], 404)
        # made before a restart: the caller submits it again
        code, body = jobs.status('00000000-0000-0000-0000-000000000000-deadbeef')
        self.assertEqual((code, body['status']), (200, 'FAILED'))

    def test_finished_jobs_expire(self):
        jobs = Jobs(lambda job: {}, keep_seconds=0)
        job_id = jobs.submit({})['id']
        for _ in range(200):
            if jobs.status(job_id)[0] == 404:
                return
            time.sleep(0.01)
        raise AssertionError('The finished job was kept')


class ProcessTest(unittest.TestCase):
    def test_refuses_what_it_does_not_run(self):
        self.assertEqual(
            process({'version': 2, 'type': 'ingest', 'reference': 'r'})['failure']['code'],
            'UNSUPPORTED_VERSION',
        )
        refused = process({'version': 1, 'type': 'video', 'reference': 'media-1'})
        self.assertEqual(refused['status'], 'failed')
        self.assertEqual(refused['reference'], 'media-1')
        self.assertEqual(refused['failure']['code'], 'INVALID_JOB')
        self.assertEqual(process('nonsense')['failure']['code'], 'INVALID_JOB')


if __name__ == '__main__':
    unittest.main()
