class Failure(Exception):
    """A failure a job reports inside its result, in the failure block of the
    media service: the job itself completes, so the caller reads the code."""

    def __init__(self, code, message, retryable=False, stderr_tail=None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.retryable = retryable
        self.stderr_tail = stderr_tail

    def as_dict(self):
        return {
            'code': self.code,
            'message': self.message,
            'retryable': self.retryable,
            'stderr_tail': self.stderr_tail,
        }
