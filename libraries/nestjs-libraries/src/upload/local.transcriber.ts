import {
  ClippingTranscript,
  ITranscriber,
} from './clipping.processor.interface';
import { timer } from '@gitroom/helpers/utils/timer';

// The transcriber of the local clipping worker (var/docker/clipper):
// faster-whisper on a file of the upload directory it shares with the app,
// answered in the shape Deepgram's answer is stored in. The worker holds each
// request for a few seconds and answers 202 while it is still transcribing;
// asking again joins the same transcription, so an activity retried after a
// timeout picks it up where it is instead of starting over. The worker also
// runs the RunPod jobs, so it takes the same key
export class LocalTranscriber implements ITranscriber {
  constructor(
    private _url: string,
    private _apiKey: string,
    // the workflow waits about 45 minutes in all, and a laptop transcribes
    // about three times faster than the video plays
    public maxSourceMinutes = 90
  ) {}

  async transcribeUrl(url: string): Promise<ClippingTranscript> {
    // shorter than the activity, so a timed out attempt is not still waiting
    const deadline = Date.now() + 14 * 60 * 1000;
    while (Date.now() < deadline) {
      const response = await fetch(
        `${this._url.replace(/\/+$/, '')}/transcribe`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this._apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ url }),
          signal: AbortSignal.timeout(60000),
        }
      );

      if (response.status === 202) {
        await timer(1000);
        continue;
      }

      if (!response.ok) {
        throw new Error(
          `Local transcriber ${response.status}: ${(
            await response.text()
          ).slice(0, 500)}`
        );
      }

      return response.json();
    }

    throw new Error('The local transcriber is still transcribing');
  }
}
