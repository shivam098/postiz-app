import json
import os
import shutil
import struct
import subprocess
import tempfile


def scratch_directory(test):
    """A directory removed when the test is done; the upload directory of the
    tests. TMPDIR decides where it lives."""
    path = os.path.realpath(tempfile.mkdtemp(prefix='clipper-test-'))
    test.addCleanup(shutil.rmtree, path, True)
    return path


def make_video(path, seconds, width=1280, height=720, audio=True):
    """A moving test picture, with a tone when audio is asked for."""
    inputs = ['-f', 'lavfi', '-i', f'testsrc2=size={width}x{height}:rate=30:duration={seconds}']
    if audio:
        inputs += ['-f', 'lavfi', '-i', f'sine=frequency=440:sample_rate=48000:duration={seconds}']
    subprocess.run(
        [
            'ffmpeg', '-y', '-nostdin', '-hide_banner', '-loglevel', 'error',
            *inputs,
            '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
            *(['-c:a', 'aac'] if audio else []),
            '-shortest', path,
        ],
        check=True,
    )


def ffprobe(path):
    completed = subprocess.run(
        ['ffprobe', '-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', path],
        check=True,
        capture_output=True,
    )
    return json.loads(completed.stdout)


def stream(info, kind):
    return next((item for item in info['streams'] if item['codec_type'] == kind), None)


def top_level_atoms(path):
    atoms = []
    with open(path, 'rb') as file:
        while True:
            header = file.read(8)
            if len(header) < 8:
                return atoms
            size, kind = struct.unpack('>I4s', header)
            atoms.append(kind.decode('latin-1'))
            if size == 1:
                size = struct.unpack('>Q', file.read(8))[0] - 8
            if size < 8:
                return atoms
            file.seek(size - 8, os.SEEK_CUR)


def gray_frame(path, at, crop):
    """The gray pixels of a crop (w:h:x:y) of the frame at `at` seconds."""
    completed = subprocess.run(
        [
            'ffmpeg', '-nostdin', '-hide_banner', '-loglevel', 'error',
            '-ss', str(at), '-i', path, '-frames:v', '1',
            '-vf', f'crop={crop},format=gray', '-f', 'rawvideo', '-',
        ],
        check=True,
        capture_output=True,
    )
    return completed.stdout
