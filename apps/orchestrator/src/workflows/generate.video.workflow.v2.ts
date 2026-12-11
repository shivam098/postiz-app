import { proxyActivities } from '@temporalio/workflow';
import { VideoActivity } from '@gitroom/orchestrator/activities/video.activity';
import type { VideoDto } from '@gitroom/nestjs-libraries/dtos/videos/video.dto';

// Generating a video consumes a credit, so a failed attempt is never retried.
// A generator running on the user's own computer can take hours, far longer
// than the 40 minutes of the first version
const { generateVideo } = proxyActivities<VideoActivity>({
  startToCloseTimeout: '8 hour',
  taskQueue: 'main',
  retry: {
    maximumAttempts: 1,
  },
});

export async function generateVideoWorkflowV2({
  organizationId,
  body,
}: {
  organizationId: string;
  body: VideoDto;
}) {
  return generateVideo(organizationId, body);
}
