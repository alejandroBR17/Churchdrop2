import {deploymentEnvironment} from '../server/deployment.mjs';
import {createMediaHandler} from '../server/mediaApi.mjs';
const handler = createMediaHandler({environment: deploymentEnvironment(process.env)});
export const GET = handler;
export const POST = handler;
