/** Small files share metadata latency; large transfers keep the connection to themselves. */
export const SMALL_UPLOAD_LIMIT = 8 * 1024 * 1024;
export async function runUploadQueue<T extends {size:number}>(
  files:readonly T[], upload:(file:T,index:number)=>Promise<void>, signal?:AbortSignal,
):Promise<{completed:Set<T>; error?:unknown}> {
  const completed=new Set<T>();
  let error:unknown;
  let failed=false;
  let index = 0;
  const canStart = () => index < files.length && !failed && !signal?.aborted;
  async function takeNext() {
    const current = index++;
    const file = files[current];
    try {
      await upload(file, current);
      completed.add(file);
    } catch (cause) {
      if (!failed) error = cause;
      failed = true;
    }
  }
  async function uploadSmallFiles() {
    while (canStart() && files[index].size <= SMALL_UPLOAD_LIMIT) await takeNext();
  }
  while (canStart()) {
    if (!(files[index].size <= SMALL_UPLOAD_LIMIT)) await takeNext();
    // Refill either slot as it opens. Both must finish before a large file starts.
    else await Promise.all([uploadSmallFiles(), uploadSmallFiles()]);
  }
  return {completed,...(failed?{error}: {})};
}
