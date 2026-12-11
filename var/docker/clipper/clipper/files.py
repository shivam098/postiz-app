"""local:/// URLs name a file inside the upload directory the worker shares
with the app, which hands them out where cloud storage hands out presigned
URLs. Nothing outside that directory can ever be read or written."""

import os
import tempfile
from contextlib import contextmanager, suppress
from urllib.parse import unquote, urlsplit


def upload_root():
    return os.path.realpath(os.environ.get('UPLOAD_DIRECTORY', '/uploads'))


def resolve(url, root=None):
    """The path a local:/// URL names. Raises ValueError for any other URL and
    for a path that leaves the upload directory, symbolic links included."""
    if not isinstance(url, str):
        raise ValueError('The URL is not a string')

    parts = urlsplit(url)
    if parts.scheme != 'local' or parts.netloc or parts.query or parts.fragment:
        raise ValueError('Only local:/// URLs of the upload directory are accepted')

    relative = unquote(parts.path).lstrip('/')
    if not relative or '\x00' in relative:
        raise ValueError('The URL names no file')

    base = os.path.realpath(root) if root else upload_root()
    path = os.path.realpath(os.path.join(base, relative))
    if not path.startswith(base + os.sep):
        raise ValueError('The URL leaves the upload directory')

    return path


@contextmanager
def output_file(path):
    """A scratch file next to path that replaces it only once the block
    succeeds, so the app never reads a half written file."""
    directory = os.path.dirname(path)
    os.makedirs(directory, exist_ok=True)
    descriptor, scratch = tempfile.mkstemp(
        dir=directory, prefix='.clipper-', suffix=os.path.splitext(path)[1]
    )
    os.close(descriptor)
    try:
        yield scratch
        # the web server of the app runs as another user
        os.chmod(scratch, 0o644)
        os.replace(scratch, path)
    except BaseException:
        with suppress(FileNotFoundError):
            os.unlink(scratch)
        raise
