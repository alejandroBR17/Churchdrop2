import {deploymentEnvironment} from '../server/deployment.mjs';
import {createAccessHandler} from '../server/access.mjs';
const handler = createAccessHandler({environment: deploymentEnvironment(process.env)});
export const GET = handler;
export const POST = handler;
export const DELETE = handler;
