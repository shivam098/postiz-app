import os
import stat
import unittest

from clipper.files import output_file, resolve

from .helpers import scratch_directory


class ResolveTest(unittest.TestCase):
    def setUp(self):
        self.root = scratch_directory(self)

    def test_names_a_file_of_the_upload_directory(self):
        self.assertEqual(
            resolve('local:///clip-1.mp4', self.root), os.path.join(self.root, 'clip-1.mp4')
        )
        self.assertEqual(
            resolve('local:///2026/12/11/a%20b.mp4', self.root),
            os.path.join(self.root, '2026', '12', '11', 'a b.mp4'),
        )
        # an absolute path is still read inside the directory
        self.assertEqual(
            resolve('local:////etc/passwd', self.root), os.path.join(self.root, 'etc', 'passwd')
        )

    def test_refuses_any_other_url(self):
        for url in [
            'local:///../secret',
            'local:///%2e%2e/secret',
            'local:///a/../../secret',
            'local://host/a.mp4',
            'local:///a.mp4?download=1',
            'local:///a.mp4#start',
            'file:///uploads/a.mp4',
            'https://example.com/a.mp4',
            'local:///',
            'local:///a%00.mp4',
            None,
            42,
        ]:
            with self.subTest(url=url), self.assertRaises(ValueError):
                resolve(url, self.root)

    def test_refuses_a_link_out_of_the_directory(self):
        outside = scratch_directory(self)
        os.symlink(outside, os.path.join(self.root, 'link'))
        with self.assertRaises(ValueError):
            resolve('local:///link/a.mp4', self.root)


class OutputFileTest(unittest.TestCase):
    def setUp(self):
        self.root = scratch_directory(self)

    def test_replaces_the_file_once_written(self):
        path = os.path.join(self.root, 'nested', 'clip.mp4')
        with output_file(path) as scratch:
            self.assertNotEqual(scratch, path)
            self.assertEqual(os.path.dirname(scratch), os.path.dirname(path))
            with open(scratch, 'w') as file:
                file.write('rendered')
            self.assertFalse(os.path.exists(path))

        with open(path) as file:
            self.assertEqual(file.read(), 'rendered')
        # readable by the web server of the app
        self.assertEqual(stat.S_IMODE(os.stat(path).st_mode), 0o644)
        self.assertEqual(os.listdir(os.path.dirname(path)), ['clip.mp4'])

    def test_keeps_the_old_file_when_writing_fails(self):
        path = os.path.join(self.root, 'clip.mp4')
        with open(path, 'w') as file:
            file.write('old')

        with self.assertRaises(RuntimeError), output_file(path) as scratch:
            with open(scratch, 'w') as file:
                file.write('half')
            raise RuntimeError('ffmpeg failed')

        with open(path) as file:
            self.assertEqual(file.read(), 'old')
        self.assertEqual(os.listdir(self.root), ['clip.mp4'])


if __name__ == '__main__':
    unittest.main()
