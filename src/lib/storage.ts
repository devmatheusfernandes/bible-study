import { Files } from 'files-sdk';
import { neon } from 'files-sdk/neon';

// Reads AWS_ENDPOINT_URL_S3 / AWS_REGION / AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY
// from the environment. The bucket "uploads" is declared in neon.ts.
export const files = new Files({ adapter: neon({ bucket: 'uploads' }) });
